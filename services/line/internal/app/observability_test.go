package app

import (
	"context"
	"errors"
	"testing"
	"time"
)

type sourceObserver struct{ times map[int]time.Time }

func (o *sourceObserver) SourceUpdated(source int, now time.Time) { o.times[source] = now }

type failingStore struct {
	*memoryStore
	fail bool
}

func (s *failingStore) Change(ctx context.Context, f func(*State) error) error {
	if s.fail {
		return errors.New("unavailable")
	}
	return s.memoryStore.Change(ctx, f)
}

func TestSourceFreshnessTracksOnlySuccessfulUpdates(t *testing.T) {
	store := &failingStore{memoryStore: &memoryStore{}}
	observer := &sourceObserver{times: map[int]time.Time{}}
	service := NewWithObserver(store, DefaultConfig(), observer)
	if len(observer.times) != 0 {
		t.Fatal("sources must start without observations")
	}
	first := time.Unix(100, 0)
	second := time.Unix(200, 0)
	if err := service.Generate(context.Background(), 0, first, 1); err != nil {
		t.Fatal(err)
	}
	if err := service.Generate(context.Background(), 1, second, 2); err != nil {
		t.Fatal(err)
	}
	store.fail = true
	if err := service.Generate(context.Background(), 0, second.Add(time.Minute), 3); err == nil {
		t.Fatal("expected store error")
	}
	if !observer.times[0].Equal(first) || !observer.times[1].Equal(second) {
		t.Fatalf("unexpected freshness: %v", observer.times)
	}
}
