package httpapi

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/finelai/test-task-sportbook/internal/observability"
	"github.com/finelai/test-task-sportbook/services/line/internal/app"
)

func TestMetricsExposure(t *testing.T) {
	db := &store{}
	service := app.New(db)
	for i := 0; i < 2; i++ {
		if err := service.Generate(context.Background(), i, time.Now(), int64(i+1)); err != nil {
			t.Fatal(err)
		}
	}
	metrics := observability.New()
	h := metrics.HTTP(New(service, db))
	for _, path := range []string{"/api/v1/line", "/unknown/private-id"} {
		h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, path, nil))
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	body := rec.Body.String()
	for _, v := range []string{`route="/api/v1/line",status="200"`, `route="unmatched",status="404"`, `http_request_duration_seconds_count`} {
		if !strings.Contains(body, v) {
			t.Errorf("missing %s", v)
		}
	}
	if strings.Contains(body, "private-id") {
		t.Error("request ID exposed in metrics")
	}
}

func TestSSEGaugeTracksCancellation(t *testing.T) {
	db := &store{}
	service := app.New(db)
	for i := 0; i < 2; i++ {
		if err := service.Generate(context.Background(), i, time.Now(), int64(i+1)); err != nil {
			t.Fatal(err)
		}
	}
	metrics := observability.NewLine()
	server := httptest.NewServer(observability.HTTPLogging(metrics.HTTP(NewWithObserver(service, db, metrics))))
	defer server.Close()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, server.URL+"/api/v1/line/events", nil)
	if err != nil {
		t.Fatal(err)
	}
	response, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	read := func() string {
		rec := httptest.NewRecorder()
		metrics.Handler().ServeHTTP(rec, httptest.NewRequest("GET", "/metrics", nil))
		return rec.Body.String()
	}
	if !strings.Contains(read(), "line_sse_connections 1") {
		t.Fatal("active stream not counted")
	}
	cancel()
	deadline := time.Now().Add(time.Second)
	for time.Now().Before(deadline) {
		if strings.Contains(read(), "line_sse_connections 0") {
			return
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatalf("stream remained active: %s", read())
}
