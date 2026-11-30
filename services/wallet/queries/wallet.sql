-- name: GetOrCreateBalance :one
INSERT INTO wallets (player_id)
VALUES ($1)
ON CONFLICT (player_id) DO UPDATE SET player_id = EXCLUDED.player_id
RETURNING available, reserved;

-- name: EnsureWallet :exec
INSERT INTO wallets (player_id) VALUES (sqlc.arg(player_id)) ON CONFLICT DO NOTHING;

-- name: LockWallet :one
SELECT available, reserved FROM wallets WHERE player_id = sqlc.arg(player_id) FOR UPDATE;
