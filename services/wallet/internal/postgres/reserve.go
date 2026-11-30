package postgres

import (
	"context"
	"errors"
	"math"

	"github.com/finelai/test-task-sportbook/services/wallet/internal/app"
	"github.com/finelai/test-task-sportbook/services/wallet/internal/postgres/db"
	"github.com/jackc/pgx/v5"
)

func (s *Store) Reserve(ctx context.Context, bet, player string, amount int64) (app.ReserveResult, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	queries := db.New(tx)
	// A bet ID is globally unique, including when competing players use it.
	if err = queries.LockBet(ctx, bet); err != nil {
		return 0, err
	}
	previous, err := queries.GetReserve(ctx, bet)
	if err == nil {
		if previous.PlayerID != player || previous.Amount != amount {
			return app.ParameterConflict, nil
		}
		if previous.Result == "reserved" {
			return app.Reserved, nil
		}
		return app.InsufficientFunds, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return 0, err
	}
	if err = queries.EnsureWallet(ctx, player); err != nil {
		return 0, err
	}
	wallet, err := queries.LockWallet(ctx, player)
	if err != nil {
		return 0, err
	}
	result := app.InsufficientFunds
	stored := "insufficient_funds"
	if wallet.Available >= amount {
		if amount <= 0 || wallet.Reserved > math.MaxInt64-amount {
			return 0, errors.New("invalid wallet balance")
		}
		if err = queries.ReserveWalletAmount(ctx, db.ReserveWalletAmountParams{PlayerID: player, Amount: amount}); err != nil {
			return 0, err
		}
		if err = queries.InsertReserveJournal(ctx, db.InsertReserveJournalParams{PlayerID: player, Amount: amount}); err != nil {
			return 0, err
		}
		result = app.Reserved
		stored = "reserved"
	}
	if err = queries.InsertReserve(ctx, db.InsertReserveParams{BetID: bet, PlayerID: player, Amount: amount, Result: stored}); err != nil {
		return 0, err
	}
	if err = tx.Commit(ctx); err != nil {
		return 0, err
	}
	return result, nil
}
