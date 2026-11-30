-- +goose Up
ALTER TABLE bets ADD COLUMN created_at timestamptz NOT NULL;
ALTER TABLE bets ALTER COLUMN created_at SET DEFAULT now();

-- +goose Down
ALTER TABLE bets DROP COLUMN created_at;
