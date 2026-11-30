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
