-- +goose Up
ALTER TABLE wallet_journal ADD COLUMN public_id uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX wallet_journal_public_id ON wallet_journal (public_id);
CREATE INDEX wallet_journal_history ON wallet_journal (player_id, id DESC) WHERE operation IN ('credit', 'capture');

-- +goose Down
DROP INDEX wallet_journal_history;
DROP INDEX wallet_journal_public_id;
ALTER TABLE wallet_journal DROP COLUMN public_id;
