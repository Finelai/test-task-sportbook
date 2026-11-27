-- +goose Up
ALTER TABLE bets ADD COLUMN creation_order bigint GENERATED ALWAYS AS IDENTITY;
CREATE INDEX bets_player_creation_order ON bets (player_id, creation_order DESC);

-- +goose Down
DROP INDEX bets_player_creation_order;
ALTER TABLE bets DROP COLUMN creation_order;
