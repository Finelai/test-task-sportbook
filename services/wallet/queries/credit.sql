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
