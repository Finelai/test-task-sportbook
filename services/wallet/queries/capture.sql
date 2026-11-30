-- name: CaptureWalletAmount :exec
UPDATE wallets SET reserved = reserved - sqlc.arg(amount) WHERE player_id = sqlc.arg(player_id);

-- name: MarkReserveCaptured :exec
UPDATE wallet_reserves SET state = 'captured' WHERE bet_id = sqlc.arg(bet_id);

-- name: InsertCaptureJournal :exec
INSERT INTO wallet_journal (player_id, operation, amount) VALUES (sqlc.arg(player_id), 'capture', sqlc.arg(amount));
