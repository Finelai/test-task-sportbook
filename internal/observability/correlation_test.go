package observability

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"google.golang.org/grpc"
	"google.golang.org/grpc/metadata"
)

func TestCorrelationHTTPAndGRPC(t *testing.T) {
	var incoming string
	h := HTTPLogging(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { incoming = RequestID(r.Context()); w.WriteHeader(200) }))
	req := httptest.NewRequest("GET", "/test", nil)
	req.Header.Set("X-Request-ID", "request-123")
	h.ServeHTTP(httptest.NewRecorder(), req)
	if incoming != "request-123" {
		t.Fatalf("request ID = %q", incoming)
	}
	ctx := WithBetID(WithRequestID(context.Background(), incoming), "bet-123")
	interceptor := UnaryClientLogging("line")
	err := interceptor(ctx, "/line.Service/Confirm", nil, nil, nil, func(ctx context.Context, _ string, _, _ any, _ *grpc.ClientConn, _ ...grpc.CallOption) error {
		md, ok := metadata.FromOutgoingContext(ctx)
		if !ok || md.Get("x-request-id")[0] != "request-123" || md.Get("x-bet-id")[0] != "bet-123" {
			t.Errorf("outgoing metadata: %v", md)
		}
		incomingCtx := metadata.NewIncomingContext(context.Background(), md)
		_, e := UnaryServerLogging()(incomingCtx, nil, &grpc.UnaryServerInfo{FullMethod: "/line.Service/Confirm"}, func(ctx context.Context, _ any) (any, error) {
			if RequestID(ctx) != "request-123" || BetID(ctx) != "bet-123" {
				t.Errorf("server context missing identifiers")
			}
			return nil, nil
		})
		return e
	})
	if err != nil {
		t.Fatal(err)
	}
}
func TestInvalidRequestIDIsReplaced(t *testing.T) {
	var id string
	h := HTTPLogging(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { id = RequestID(r.Context()) }))
	req := httptest.NewRequest("GET", "/", nil)
	req.Header.Set("X-Request-ID", "bad id / secret")
	h.ServeHTTP(httptest.NewRecorder(), req)
	if id == "" || id == "bad id / secret" {
		t.Fatalf("invalid replacement %q", id)
	}
}
