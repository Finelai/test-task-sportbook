package postgres

import (
	"context"
	"errors"

	"github.com/finelai/test-task-sportbook/services/wallet/internal/app"
	"github.com/finelai/test-task-sportbook/services/wallet/internal/postgres/db"
	"github.com/jackc/pgx/v5"
)

// Capture locks the bet, then the wallet, then the reserve row. Release must use the same order.
func (s *Store) Capture(ctx context.Context, bet, player string) (app.CaptureResult, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	queries := db.New(tx)
	if err = queries.LockBet(ctx, bet); err != nil {
		return 0, err
	}
	previous, err := queries.GetReserve(ctx, bet)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, app.ErrReserveNotFound
	}
	if err != nil {
		return 0, err
	}
	if previous.PlayerID != player {
		return app.CaptureParameterConflict, nil
	}
	if previous.Result != "reserved" {
		return 0, app.ErrReserveNotFound
	}
	wallet, err := queries.LockWallet(ctx, previous.PlayerID)
	if err != nil {
		return 0, err
	}
	reserve, err := queries.LockReserve(ctx, bet)
	if err != nil {
		return 0, err
	}
	if !reserve.State.Valid {
		return 0, errors.New("invalid reserve state")
	}
	switch reserve.State.String {
	case "captured":
		return app.Captured, nil
	case "released":
		return app.AlreadyReleased, nil
	case "reserved":
	default:
		return 0, errors.New("invalid reserve state")
	}
	if wallet.Reserved < reserve.Amount {
		return 0, errors.New("invalid reserved balance")
	}
	if err = queries.CaptureWalletAmount(ctx, db.CaptureWalletAmountParams{PlayerID: previous.PlayerID, Amount: reserve.Amount}); err != nil {
		return 0, err
	}
	if err = queries.MarkReserveCaptured(ctx, bet); err != nil {
		return 0, err
	}
	if err = queries.InsertCaptureJournal(ctx, db.InsertCaptureJournalParams{PlayerID: previous.PlayerID, Amount: reserve.Amount}); err != nil {
		return 0, err
	}
	if err = tx.Commit(ctx); err != nil {
		return 0, err
	}
	return app.Captured, nil
}
