package observability

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/felixge/httpsnoop"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promhttp"
	"google.golang.org/grpc"
	"google.golang.org/grpc/status"
)

type Metrics struct {
	registry       *prometheus.Registry
	httpTotal      *prometheus.CounterVec
	httpDuration   *prometheus.HistogramVec
	serverTotal    *prometheus.CounterVec
	serverDuration *prometheus.HistogramVec
	clientTotal    *prometheus.CounterVec
	clientDuration *prometheus.HistogramVec
}

func New() *Metrics {
	m := &Metrics{registry: prometheus.NewRegistry()}
	m.httpTotal = prometheus.NewCounterVec(prometheus.CounterOpts{Name: "http_requests_total", Help: "Total completed HTTP requests, excluding health checks, metrics and SSE."}, []string{"method", "route", "status"})
	m.httpDuration = prometheus.NewHistogramVec(prometheus.HistogramOpts{Name: "http_request_duration_seconds", Help: "Duration of completed HTTP requests in seconds, excluding health checks, metrics and SSE."}, []string{"method", "route", "status"})
	m.serverTotal = prometheus.NewCounterVec(prometheus.CounterOpts{Name: "grpc_server_requests_total", Help: "Total completed server-side gRPC requests."}, []string{"method", "code"})
	m.serverDuration = prometheus.NewHistogramVec(prometheus.HistogramOpts{Name: "grpc_server_request_duration_seconds", Help: "Duration of server-side gRPC requests in seconds."}, []string{"method", "code"})
	m.clientTotal = prometheus.NewCounterVec(prometheus.CounterOpts{Name: "grpc_client_requests_total", Help: "Total completed client-side gRPC requests."}, []string{"target", "method", "code"})
	m.clientDuration = prometheus.NewHistogramVec(prometheus.HistogramOpts{Name: "grpc_client_request_duration_seconds", Help: "Duration of client-side gRPC requests in seconds."}, []string{"target", "method", "code"})
	m.registry.MustRegister(m.httpTotal, m.httpDuration, m.serverTotal, m.serverDuration, m.clientTotal, m.clientDuration)
	return m
}
func (m *Metrics) Handler() http.Handler {
	return promhttp.HandlerFor(m.registry, promhttp.HandlerOpts{})
}
func (m *Metrics) HTTP(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/metrics" {
			m.Handler().ServeHTTP(w, r)
			return
		}
		if r.URL.Path == "/healthz" || r.URL.Path == "/readyz" || r.URL.Path == "/api/v1/line/events" {
			next.ServeHTTP(w, r)
			return
		}
		measured := httpsnoop.CaptureMetrics(next, w, r)
		route := r.Pattern
		if _, p, ok := strings.Cut(route, " "); ok {
			route = p
		}
		if route == "" {
			route = "unmatched"
		}
		method := r.Method
		switch method {
		case http.MethodGet, http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete, http.MethodHead, http.MethodOptions:
		default:
			method = "OTHER"
		}
		labels := []string{method, route, strconv.Itoa(measured.Code)}
		m.httpTotal.WithLabelValues(labels...).Inc()
		m.httpDuration.WithLabelValues(labels...).Observe(measured.Duration.Seconds())
	})
}
func (m *Metrics) UnaryServerInterceptor() grpc.UnaryServerInterceptor {
	return func(ctx context.Context, req any, info *grpc.UnaryServerInfo, handler grpc.UnaryHandler) (any, error) {
		start := time.Now()
		result, err := handler(ctx, req)
		labels := []string{info.FullMethod, status.Code(err).String()}
		m.serverTotal.WithLabelValues(labels...).Inc()
		m.serverDuration.WithLabelValues(labels...).Observe(time.Since(start).Seconds())
		return result, err
	}
}
func (m *Metrics) UnaryClientInterceptor(target string) grpc.UnaryClientInterceptor {
	return func(ctx context.Context, method string, req, reply any, cc *grpc.ClientConn, invoker grpc.UnaryInvoker, opts ...grpc.CallOption) error {
		start := time.Now()
		err := invoker(ctx, method, req, reply, cc, opts...)
		labels := []string{target, method, status.Code(err).String()}
		m.clientTotal.WithLabelValues(labels...).Inc()
		m.clientDuration.WithLabelValues(labels...).Observe(time.Since(start).Seconds())
		return err
	}
}
