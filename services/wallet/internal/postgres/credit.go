package postgres

import (
	"context"
	"errors"
	"math"

	"github.com/finelai/test-task-sportbook/services/wallet/internal/app"
	"github.com/finelai/test-task-sportbook/services/wallet/internal/postgres/db"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (s *Store) Credit(ctx context.Context, player, key string, amount int64) (app.CreditResult, error) {
	var result app.CreditResult
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	queries := db.New(tx)
	if err = queries.EnsureWallet(ctx, player); err != nil {
		return result, err
	}
	wallet, err := queries.LockWallet(ctx, player)
	if err != nil {
		return result, err
	}
	previous, err := queries.GetCredit(ctx, db.GetCreditParams{PlayerID: player, IdempotencyKey: key})
	if err == nil {
		if previous.Amount != amount {
			return app.CreditResult{}, app.ErrConflict
		}
		return app.CreditResult{OperationID: previous.OperationID, Available: previous.Available, Reserved: previous.Reserved}, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return result, err
	}
	if amount <= 0 || wallet.Reserved > math.MaxInt64-wallet.Available || amount > math.MaxInt64-wallet.Available-wallet.Reserved {
		return result, app.ErrInvalidAmount
	}
	result = app.CreditResult{OperationID: uuid.NewString(), Available: wallet.Available + amount, Reserved: wallet.Reserved}
	if err = queries.SetAvailable(ctx, db.SetAvailableParams{PlayerID: player, Available: result.Available}); err != nil {
		return result, err
	}
	if err = queries.InsertCreditJournal(ctx, db.InsertCreditJournalParams{PlayerID: player, Amount: amount}); err != nil {
		return result, err
	}
	if err = queries.InsertCredit(ctx, db.InsertCreditParams{PlayerID: player, IdempotencyKey: key, Amount: amount, OperationID: result.OperationID, Available: result.Available, Reserved: result.Reserved}); err != nil {
		return result, err
	}
	if err = tx.Commit(ctx); err != nil {
		return app.CreditResult{}, err
	}
	return result, nil
}
