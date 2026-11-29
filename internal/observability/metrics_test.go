package observability

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

func TestMetricsExposure(t *testing.T) {
	m := New()
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/v1/bets/{betId}", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNotFound) })
	mux.HandleFunc("GET /api/v1/bets", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusOK) })
	h := m.HTTP(mux)
	for _, path := range []string{"/api/v1/bets", "/api/v1/bets/private-id", "/unmatched/private-id", "/healthz", "/metrics"} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	}
	interceptor := m.UnaryServerInterceptor()
	for _, err := range []error{nil, status.Error(codes.InvalidArgument, "bad")} {
		_, _ = interceptor(context.Background(), nil, &grpc.UnaryServerInfo{FullMethod: "/line.v1.LineService/ConfirmOffer"}, func(context.Context, any) (any, error) { return nil, err })
	}
	client := m.UnaryClientInterceptor("line")
	_ = client(context.Background(), "/line.v1.LineService/ConfirmOffer", nil, nil, nil, func(context.Context, string, any, any, *grpc.ClientConn, ...grpc.CallOption) error { return nil })
	for _, target := range []string{"line", "wallet"} {
		interceptor := m.UnaryClientInterceptor(target)
		_ = interceptor(context.Background(), "/wallet.v1.WalletService/Reserve", nil, nil, nil, func(context.Context, string, any, any, *grpc.ClientConn, ...grpc.CallOption) error {
			return status.Error(codes.Unavailable, "down")
		})
	}
	rec := httptest.NewRecorder()
	m.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	body, _ := io.ReadAll(rec.Result().Body)
	output := string(body)
	for _, want := range []string{`http_requests_total{method="GET",route="/api/v1/bets",status="200"} 1`, `http_requests_total{method="GET",route="/api/v1/bets/{betId}",status="404"} 1`, `http_request_duration_seconds_count`, `grpc_server_requests_total`, `grpc_server_request_duration_seconds_count`, `grpc_client_requests_total`, `grpc_client_request_duration_seconds_count`, `code="InvalidArgument"`, `code="Unavailable"`, `target="wallet"`} {
		if !strings.Contains(output, want) {
			t.Errorf("missing %q in metrics:\n%s", want, output)
		}
	}
	for _, unwanted := range []string{"private-id", `route="/healthz"`, `route="/metrics"`} {
		if strings.Contains(output, unwanted) {
			t.Errorf("unexpected %q in metrics", unwanted)
		}
	}
}

func TestStreamingDoesNotBlockOtherMetrics(t *testing.T) {
	m := New()
	started := make(chan struct{})
	release := make(chan struct{})
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/v1/line/events", func(w http.ResponseWriter, r *http.Request) {
		flusher, ok := w.(http.Flusher)
		if !ok {
			t.Error("streaming writer lost http.Flusher")
			return
		}
		_, _ = w.Write([]byte("event: snapshot\n\n"))
		flusher.Flush()
		close(started)
		<-release
	})
	mux.HandleFunc("GET /api/v1/line", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusOK) })
	server := httptest.NewServer(m.HTTP(mux))
	defer server.Close()
	done := make(chan struct{})
	go func() {
		defer close(done)
		r, err := http.Get(server.URL + "/api/v1/line/events")
		if err == nil {
			_ = r.Body.Close()
		}
	}()
	<-started
	r, err := http.Get(server.URL + "/api/v1/line")
	if err != nil {
		t.Fatal(err)
	}
	_ = r.Body.Close()
	metrics, err := http.Get(server.URL + "/metrics")
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(metrics.Body)
	_ = metrics.Body.Close()
	if !strings.Contains(string(b), `http_requests_total{method="GET",route="/api/v1/line",status="200"} 1`) {
		t.Errorf("missing concurrent request metric: %s", b)
	}
	if strings.Contains(string(b), "/api/v1/line/events") {
		t.Error("SSE included in completed requests")
	}
	close(release)
	<-done
}

func TestLineSourceMetricsStartAbsentAndPreserveLastSuccess(t *testing.T) {
	m := NewLine()
	read := func() string {
		w := httptest.NewRecorder()
		m.Handler().ServeHTTP(w, httptest.NewRequest("GET", "/metrics", nil))
		return w.Body.String()
	}
	if strings.Contains(read(), `source="0"`) || strings.Contains(read(), `source="1"`) {
		t.Fatal("unobserved sources must not have timestamps")
	}
	m.SourceUpdated(0, time.Unix(100, 0))
	m.SourceUpdated(1, time.Unix(200, 0))
	m.SourceUpdated(2, time.Unix(300, 0))
	out := read()
	for _, want := range []string{`line_source_last_success_timestamp_seconds{source="0"} 100`, `line_source_last_success_timestamp_seconds{source="1"} 200`} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %s in %s", want, out)
		}
	}
	if strings.Contains(out, `source="2"`) {
		t.Fatal("unexpected source label")
	}
	// No source-0 update occurs while its producer is stopped: its timestamp stays 100.
	m.SourceUpdated(1, time.Unix(250, 0))
	out = read()
	if !strings.Contains(out, `line_source_last_success_timestamp_seconds{source="0"} 100`) || !strings.Contains(out, `line_source_last_success_timestamp_seconds{source="1"} 250`) {
		t.Fatal(out)
	}
}
