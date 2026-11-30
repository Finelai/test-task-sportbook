package postgres

import (
	"context"
	"errors"
	"math"

	"github.com/finelai/test-task-sportbook/services/wallet/internal/app"
	"github.com/finelai/test-task-sportbook/services/wallet/internal/postgres/db"
	"github.com/jackc/pgx/v5"
)

// Release locks the bet, wallet and reserve row in the same order as Capture.
func (s *Store) Release(ctx context.Context, bet, player string) (app.ReleaseResult, error) {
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
		return app.ReleaseParameterConflict, nil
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
	case "released":
		return app.Released, nil
	case "captured":
		return app.AlreadyCaptured, nil
	case "reserved":
	default:
		return 0, errors.New("invalid reserve state")
	}
	if wallet.Reserved < reserve.Amount || wallet.Available > math.MaxInt64-reserve.Amount {
		return 0, errors.New("invalid wallet balance")
	}
	if err = queries.ReleaseWalletAmount(ctx, db.ReleaseWalletAmountParams{PlayerID: previous.PlayerID, Amount: reserve.Amount}); err != nil {
		return 0, err
	}
	if err = queries.MarkReserveReleased(ctx, bet); err != nil {
		return 0, err
	}
	if err = queries.InsertReleaseJournal(ctx, db.InsertReleaseJournalParams{PlayerID: previous.PlayerID, Amount: reserve.Amount}); err != nil {
		return 0, err
	}
	if err = tx.Commit(ctx); err != nil {
		return 0, err
	}
	return app.Released, nil
}
