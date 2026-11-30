//go:build integration

package integration

import (
	"context"
	"net/http/httptest"
	"strings"
	"testing"

	walletv1 "github.com/finelai/test-task-sportbook/contracts/generated/wallet/v1"
	"github.com/finelai/test-task-sportbook/internal/observability"
	"github.com/finelai/test-task-sportbook/services/wallet/internal/httpapi"
	"github.com/finelai/test-task-sportbook/services/wallet/internal/rpc"
)

func TestWalletBusinessMetrics(t *testing.T) {
	f := newCreditFixture(t)
	metrics := observability.NewWallet()
	h := httpapi.NewWithObserver(f.store, metrics)
	s := rpc.NewWithObserver(f.store, metrics)
	ctx := context.Background()
	for i := 0; i < 2; i++ {
		if r := credit(h, "same-key", "10.00"); r.Code != 201 {
			t.Fatalf("credit: %d %s", r.Code, r.Body.String())
		}
	}
	req := &walletv1.ReserveRequest{BetId: "same-bet", PlayerId: "player-1", AmountMinor: 300}
	for i := 0; i < 2; i++ {
		r, e := s.Reserve(ctx, req)
		if e != nil || r.GetResult() != walletv1.ReserveResult_RESERVED {
			t.Fatalf("reserve: %v %v", r, e)
		}
	}
	if r, e := s.Reserve(ctx, &walletv1.ReserveRequest{BetId: "no-money", PlayerId: "player-1", AmountMinor: 100000}); e != nil || r.GetResult() != walletv1.ReserveResult_INSUFFICIENT_FUNDS {
		t.Fatalf("insufficient: %v %v", r, e)
	}
	conflict, e := s.Reserve(ctx, &walletv1.ReserveRequest{BetId: "same-bet", PlayerId: "player-1", AmountMinor: 301})
	if e != nil || conflict.GetResult() != walletv1.ReserveResult_PARAMETER_CONFLICT {
		t.Fatalf("parameter conflict: %v %v", conflict, e)
	}
	if _, e := s.Reserve(ctx, &walletv1.ReserveRequest{}); e == nil {
		t.Fatal("invalid reserve must fail")
	}
	if r := credit(h, "bad", "0"); r.Code != 400 {
		t.Fatalf("invalid credit: %d", r.Code)
	}
	f.store.Close()
	if r := credit(h, "db-down", "1.00"); r.Code != 503 {
		t.Fatalf("db credit: %d", r.Code)
	}
	if _, e := s.Reserve(ctx, &walletv1.ReserveRequest{BetId: "db-down", PlayerId: "player-1", AmountMinor: 1}); e == nil {
		t.Fatal("DB reserve must fail")
	}
	w := httptest.NewRecorder()
	metrics.Handler().ServeHTTP(w, httptest.NewRequest("GET", "/metrics", nil))
	out := w.Body.String()
	for _, want := range []string{`wallet_credit_calls_total{result="success"} 2`, `wallet_credit_calls_total{result="error"} 2`, `wallet_reserve_calls_total{result="reserved"} 2`, `wallet_reserve_calls_total{result="insufficient_funds"} 1`, `wallet_reserve_calls_total{result="error"} 3`} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q: %s", want, out)
		}
	}
	for _, id := range []string{"same-key", "same-bet", "player-1"} {
		if strings.Contains(out, id) {
			t.Errorf("identifier leaked: %s", id)
		}
	}
}
