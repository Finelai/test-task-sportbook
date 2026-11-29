package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/finelai/test-task-sportbook/internal/observability"
)

func TestMetricsExposure(t *testing.T) {
	metrics := observability.New()
	h := metrics.HTTP(New(fakeStore{}))
	for _, path := range []string{"/api/v1/wallet", "/unknown/private-id"} {
		h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, path, nil))
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	body := rec.Body.String()
	for _, v := range []string{`route="/api/v1/wallet",status="200"`, `route="unmatched",status="404"`, `http_request_duration_seconds_count`} {
		if !strings.Contains(body, v) {
			t.Errorf("missing %s", v)
		}
	}
	if strings.Contains(body, "private-id") {
		t.Error("request ID exposed in metrics")
	}
}
