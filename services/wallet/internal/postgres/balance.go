package postgres

import (
	"context"

	"github.com/finelai/test-task-sportbook/services/wallet/internal/postgres/db"
)

func (s *Store) Balance(ctx context.Context, player string) (int64, int64, error) {
	balance, err := db.New(s.pool).GetOrCreateBalance(ctx, player)
	return balance.Available, balance.Reserved, err
}
