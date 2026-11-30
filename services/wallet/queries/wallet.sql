-- name: GetOrCreateBalance :one
INSERT INTO wallets (player_id)
VALUES ($1)
ON CONFLICT (player_id) DO UPDATE SET player_id = EXCLUDED.player_id
RETURNING available, reserved;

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

-- name: EnsureWallet :exec
INSERT INTO wallets (player_id) VALUES (sqlc.arg(player_id)) ON CONFLICT DO NOTHING;

-- name: LockWallet :one
SELECT available, reserved FROM wallets WHERE player_id = sqlc.arg(player_id) FOR UPDATE;

-- name: GetCredit :one
SELECT amount, operation_id, available, reserved FROM wallet_credits
WHERE player_id = sqlc.arg(player_id) AND idempotency_key = sqlc.arg(idempotency_key);

-- name: SetAvailable :exec
UPDATE wallets SET available = sqlc.arg(available) WHERE player_id = sqlc.arg(player_id);

-- name: InsertCreditJournal :exec
INSERT INTO wallet_journal (player_id, operation, amount) VALUES (sqlc.arg(player_id), 'credit', sqlc.arg(amount));

-- name: InsertCredit :exec
INSERT INTO wallet_credits (player_id, idempotency_key, amount, operation_id, available, reserved)
VALUES (sqlc.arg(player_id), sqlc.arg(idempotency_key), sqlc.arg(amount), sqlc.arg(operation_id), sqlc.arg(available), sqlc.arg(reserved));

-- name: LockBet :exec
SELECT pg_advisory_xact_lock(hashtextextended(sqlc.arg(bet_id)::text, 0));

-- name: GetReserve :one
SELECT player_id, amount, result FROM wallet_reserves WHERE bet_id = sqlc.arg(bet_id);

-- name: ReserveWalletAmount :exec
UPDATE wallets SET available = available - sqlc.arg(amount), reserved = reserved + sqlc.arg(amount)
WHERE player_id = sqlc.arg(player_id);

-- name: InsertReserveJournal :exec
INSERT INTO wallet_journal (player_id, operation, amount) VALUES (sqlc.arg(player_id), 'reserve', sqlc.arg(amount));

-- name: InsertReserve :exec
INSERT INTO wallet_reserves (bet_id, player_id, amount, result, state)
VALUES (sqlc.arg(bet_id), sqlc.arg(player_id), sqlc.arg(amount), sqlc.arg(result),
        CASE WHEN sqlc.arg(result)::text = 'reserved' THEN 'reserved' ELSE NULL END);

-- name: LockReserve :one
SELECT amount, state FROM wallet_reserves WHERE bet_id = sqlc.arg(bet_id) FOR UPDATE;

-- name: CaptureWalletAmount :exec
UPDATE wallets SET reserved = reserved - sqlc.arg(amount) WHERE player_id = sqlc.arg(player_id);

-- name: MarkReserveCaptured :exec
UPDATE wallet_reserves SET state = 'captured' WHERE bet_id = sqlc.arg(bet_id);

-- name: InsertCaptureJournal :exec
INSERT INTO wallet_journal (player_id, operation, amount) VALUES (sqlc.arg(player_id), 'capture', sqlc.arg(amount));

-- name: ReleaseWalletAmount :exec
UPDATE wallets SET reserved = reserved - sqlc.arg(amount), available = available + sqlc.arg(amount)
WHERE player_id = sqlc.arg(player_id);

-- name: MarkReserveReleased :exec
UPDATE wallet_reserves SET state = 'released' WHERE bet_id = sqlc.arg(bet_id);

-- name: InsertReleaseJournal :exec
INSERT INTO wallet_journal (player_id, operation, amount) VALUES (sqlc.arg(player_id), 'release', sqlc.arg(amount));
