-- name: ReleaseWalletAmount :exec
UPDATE wallets SET reserved = reserved - sqlc.arg(amount), available = available + sqlc.arg(amount)
WHERE player_id = sqlc.arg(player_id);

-- name: MarkReserveReleased :exec
UPDATE wallet_reserves SET state = 'released' WHERE bet_id = sqlc.arg(bet_id);

-- name: InsertReleaseJournal :exec
INSERT INTO wallet_journal (player_id, operation, amount) VALUES (sqlc.arg(player_id), 'release', sqlc.arg(amount));
