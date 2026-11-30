package observability

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/felixge/httpsnoop"
	"github.com/google/uuid"
	"google.golang.org/grpc"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
)

type contextKey struct{}
type identifiers struct{ requestID, betID string }

func validID(s string) bool {
	if len(s) == 0 || len(s) > 128 {
		return false
	}
	for _, r := range s {
		switch {
		case r >= 'a' && r <= 'z', r >= 'A' && r <= 'Z', r >= '0' && r <= '9', r == '-', r == '_', r == '.':
		default:
			return false
		}
	}
	return true
}
func ids(ctx context.Context) *identifiers { v, _ := ctx.Value(contextKey{}).(*identifiers); return v }
func RequestID(ctx context.Context) string {
	if v := ids(ctx); v != nil {
		return v.requestID
	}
	return ""
}
func BetID(ctx context.Context) string {
	if v := ids(ctx); v != nil {
		return v.betID
	}
	return ""
}
func WithRequestID(ctx context.Context, id string) context.Context {
	v := identifiers{requestID: id, betID: BetID(ctx)}
	return context.WithValue(ctx, contextKey{}, &v)
}
func WithBetID(ctx context.Context, id string) context.Context {
	v := identifiers{requestID: RequestID(ctx), betID: id}
	return context.WithValue(ctx, contextKey{}, &v)
}
func SetBetID(ctx context.Context, id string) {
	if v := ids(ctx); v != nil {
		v.betID = id
	}
}
func requestID(id string) string {
	if validID(id) {
		return id
	}
	return uuid.NewString()
}
func SetJSONLogger() { slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil))) }
func logAttrs(ctx context.Context) []any {
	var attrs []any
	if id := RequestID(ctx); id != "" {
		attrs = append(attrs, "request_id", id)
	}
	if id := BetID(ctx); id != "" {
		attrs = append(attrs, "bet_id", id)
	}
	return attrs
}
func Log(ctx context.Context, message string, attrs ...any) {
	slog.InfoContext(ctx, message, append(logAttrs(ctx), attrs...)...)
}
func HTTPLogging(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/metrics" || r.URL.Path == "/healthz" || r.URL.Path == "/readyz" {
			next.ServeHTTP(w, r)
			return
		}
		ctx := WithRequestID(r.Context(), requestID(r.Header.Get("X-Request-ID")))
		r = r.WithContext(ctx)
		w.Header().Set("X-Request-ID", RequestID(ctx))
		measured := httpsnoop.CaptureMetrics(next, w, r)
		route := r.Pattern
		if _, p, ok := strings.Cut(route, " "); ok {
			route = p
		}
		if route == "" {
			route = "unmatched"
		}
		Log(ctx, "http request", "method", r.Method, "route", route, "status", measured.Code, "duration_seconds", measured.Duration.Seconds())
	})
}
func UnaryClientLogging(target string) grpc.UnaryClientInterceptor {
	return func(ctx context.Context, method string, req, reply any, cc *grpc.ClientConn, invoke grpc.UnaryInvoker, opts ...grpc.CallOption) error {
		md, _ := metadata.FromOutgoingContext(ctx)
		md = md.Copy()
		if id := RequestID(ctx); validID(id) {
			md.Set("x-request-id", id)
		} else {
			md.Delete("x-request-id")
		}
		if id := BetID(ctx); validID(id) {
			md.Set("x-bet-id", id)
		} else {
			md.Delete("x-bet-id")
		}
		start := time.Now()
		err := invoke(metadata.NewOutgoingContext(ctx, md), method, req, reply, cc, opts...)
		Log(ctx, "grpc client", "target", target, "method", method, "code", status.Code(err).String(), "duration_seconds", time.Since(start).Seconds())
		return err
	}
}
func UnaryServerLogging() grpc.UnaryServerInterceptor {
	return func(ctx context.Context, req any, info *grpc.UnaryServerInfo, handler grpc.UnaryHandler) (any, error) {
		md, _ := metadata.FromIncomingContext(ctx)
		rid := ""
		if v := md.Get("x-request-id"); len(v) == 1 {
			rid = v[0]
		}
		ctx = WithRequestID(ctx, requestID(rid))
		if v := md.Get("x-bet-id"); len(v) == 1 && validID(v[0]) {
			ctx = WithBetID(ctx, v[0])
		}
		start := time.Now()
		result, err := handler(ctx, req)
		Log(ctx, "grpc server", "method", info.FullMethod, "code", status.Code(err).String(), "duration_seconds", time.Since(start).Seconds())
		return result, err
	}
}

type rememberedRequest struct {
	id      string
	expires time.Time
}

var betRequests = struct {
	sync.Mutex
	values map[string]rememberedRequest
}{values: make(map[string]rememberedRequest)}

// RememberBet correlates asynchronous work while the process is alive. The
// bounded cache is optional: bet_id remains available after restarts.
func RememberBet(ctx context.Context, betID string) {
	id := RequestID(ctx)
	if !validID(id) || !validID(betID) {
		return
	}
	now := time.Now()
	betRequests.Lock()
	defer betRequests.Unlock()
	for key, value := range betRequests.values {
		if !value.expires.After(now) {
			delete(betRequests.values, key)
		}
	}
	if len(betRequests.values) >= 4096 {
		var oldestKey string
		var oldest time.Time
		for key, value := range betRequests.values {
			if oldestKey == "" || value.expires.Before(oldest) {
				oldestKey = key
				oldest = value.expires
			}
		}
		delete(betRequests.values, oldestKey)
	}
	betRequests.values[betID] = rememberedRequest{id: id, expires: now.Add(15 * time.Minute)}
}
func BetContext(ctx context.Context, betID string) context.Context {
	ctx = WithBetID(ctx, betID)
	now := time.Now()
	betRequests.Lock()
	value, ok := betRequests.values[betID]
	if ok && !value.expires.After(now) {
		delete(betRequests.values, betID)
		ok = false
	}
	betRequests.Unlock()
	if ok {
		ctx = WithRequestID(ctx, value.id)
	}
	return ctx
}
