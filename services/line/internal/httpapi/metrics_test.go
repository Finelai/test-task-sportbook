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
