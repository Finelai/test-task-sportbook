package app

import (
	"bytes"
	"context"
	"log/slog"
	"strings"
	"testing"

	linev1 "github.com/finelai/test-task-sportbook/contracts/generated/line/v1"
	"github.com/finelai/test-task-sportbook/internal/observability"
	"google.golang.org/grpc"
)

type correlationLineClient struct{ ctx context.Context }

func (c *correlationLineClient) ConfirmOffer(ctx context.Context, _ *linev1.ConfirmOfferRequest, _ ...grpc.CallOption) (*linev1.ConfirmOfferResponse, error) {
	c.ctx = ctx
	return &linev1.ConfirmOfferResponse{Result: &linev1.ConfirmOfferResponse_Rejected{Rejected: &linev1.RejectedOffer{Reason: linev1.RejectionReason_OFFER_EXPIRED}}}, nil
}
func TestWorkerCorrelationAndRecovery(t *testing.T) {
	var logs bytes.Buffer
	original := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&logs, nil)))
	defer slog.SetDefault(original)
	for _, tc := range []struct{ bet, request string }{{"bet-fresh", "request-fresh"}, {"bet-recovered", ""}} {
		t.Run(tc.bet, func(t *testing.T) {
			logs.Reset()
			if tc.request != "" {
				observability.RememberBet(observability.WithRequestID(context.Background(), tc.request), tc.bet)
			}
			store := &memoryStore{job: Job{ID: tc.bet, Status: "pending", Stage: "confirm_offer"}}
			line := &correlationLineClient{}
			if err := NewWorker(store, line, &walletClient{}, Config{}).ProcessOne(context.Background()); err != nil {
				t.Fatal(err)
			}
			if got := observability.BetID(line.ctx); got != tc.bet {
				t.Errorf("bet ID %q", got)
			}
			if got := observability.RequestID(line.ctx); got != tc.request {
				t.Errorf("request ID %q", got)
			}
			if !strings.Contains(logs.String(), `"bet_id":"`+tc.bet+`"`) {
				t.Errorf("bet ID absent from logs: %s", logs.String())
			}
			if tc.request == "" && strings.Contains(logs.String(), `"request_id"`) {
				t.Errorf("recovered job must not invent an original request ID: %s", logs.String())
			}
		})
	}
}
