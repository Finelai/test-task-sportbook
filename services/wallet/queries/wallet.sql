-- name: GetOrCreateBalance :one
INSERT INTO wallets (player_id)
VALUES ($1)
ON CONFLICT (player_id) DO UPDATE SET player_id = EXCLUDED.player_id
RETURNING available, reserved;
