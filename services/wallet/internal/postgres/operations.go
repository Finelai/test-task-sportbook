package postgres

import (
	"context"

	"github.com/finelai/test-task-sportbook/services/wallet/internal/app"
	"github.com/finelai/test-task-sportbook/services/wallet/internal/postgres/db"
)

func (s *Store) Operations(ctx context.Context, player string, cursor string, limit int32) ([]app.Operation, error) {
	rows, err := db.New(s.pool).ListOperations(ctx, db.ListOperationsParams{PlayerID: player, Cursor: cursor, PageLimit: limit})
	if err != nil {
		return nil, err
	}
	result := make([]app.Operation, 0, len(rows))
	for _, row := range rows {
		result = append(result, app.Operation{ID: row.JournalPublicID, Type: row.OperationType, Amount: row.Amount, CreatedAt: row.CreatedAt.Time})
	}
	return result, nil
}
