package observability

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type blockedPendingStore struct{ entered chan struct{} }

func (s blockedPendingStore) PendingStats(ctx context.Context) (int64, float64, error) {
	close(s.entered)
	<-ctx.Done()
	return 0, 0, ctx.Err()
}
func TestPendingCollectorTimeoutAndConcurrentScrape(t *testing.T) {
	store := blockedPendingStore{entered: make(chan struct{})}
	m := NewBets(store)
	scrape := func() string {
		w := httptest.NewRecorder()
		m.Handler().ServeHTTP(w, httptest.NewRequest("GET", "/metrics", nil))
		return w.Body.String()
	}
	done := make(chan string, 1)
	go func() { done <- scrape() }()
	<-store.entered
	requestDone := make(chan int, 1)
	go func() {
		w := httptest.NewRecorder()
		m.HTTP(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusAccepted) })).ServeHTTP(w, httptest.NewRequest("POST", "/api/v1/bets", nil))
		requestDone <- w.Code
	}()
	select {
	case code := <-requestDone:
		if code != http.StatusAccepted {
			t.Fatalf("request status: %d", code)
		}
	case <-time.After(500 * time.Millisecond):
		t.Fatal("pending scrape blocked HTTP request")
	}
	start := time.Now()
	second := scrape()
	if time.Since(start) > 500*time.Millisecond {
		t.Fatal("concurrent scrape blocked")
	}
	if !strings.Contains(second, "bets_pending_collection_error 1") {
		t.Fatal(second)
	}
	select {
	case first := <-done:
		if !strings.Contains(first, "bets_pending_collection_error 1") || strings.Contains(first, "bets_pending_count ") {
			t.Fatal(first)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("pending query exceeded timeout")
	}
}

type badPendingStore struct{}

func (badPendingStore) PendingStats(context.Context) (int64, float64, error) {
	return 0, 0, errors.New("unavailable")
}
func TestPendingCollectorOmitsFailedValues(t *testing.T) {
	m := NewBets(badPendingStore{})
	w := httptest.NewRecorder()
	m.Handler().ServeHTTP(w, httptest.NewRequest("GET", "/metrics", nil))
	s := w.Body.String()
	if !strings.Contains(s, "bets_pending_collection_error 1") || strings.Contains(s, "bets_pending_count ") {
		t.Fatal(s)
	}
}
