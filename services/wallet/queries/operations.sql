-- name: ListOperations :many
SELECT journal.public_id::text, CASE journal.operation WHEN 'capture' THEN 'debit' ELSE 'credit' END AS operation_type, journal.amount, journal.created_at
FROM wallet_journal AS journal
WHERE journal.player_id = sqlc.arg(player_id)
  AND journal.operation IN ('credit', 'capture')
  AND (sqlc.arg(cursor)::text = '' OR journal.id < COALESCE((
    SELECT id FROM wallet_journal
    WHERE public_id = NULLIF(sqlc.arg(cursor)::text, '')::uuid
      AND player_id = sqlc.arg(player_id)
      AND operation IN ('credit', 'capture')
  ), 0))
ORDER BY id DESC
LIMIT sqlc.arg(page_limit);
