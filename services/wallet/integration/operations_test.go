//go:build integration

package integration

import (
	"context"
	"encoding/json"
	"github.com/finelai/test-task-sportbook/services/wallet/internal/httpapi"
	"github.com/finelai/test-task-sportbook/services/wallet/internal/postgres"
	"github.com/finelai/test-task-sportbook/services/wallet/migrations"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
	"github.com/testcontainers/testcontainers-go"
	"github.com/testcontainers/testcontainers-go/wait"
	"net/http/httptest"
	"testing"
	"time"
)

func TestWalletOperations(t *testing.T) {
	f := newCreditFixture(t)
	h := httpapi.New(f.store)
	ctx := context.Background()
	get := func(q string) (int, map[string]any) {
		t.Helper()
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", "/api/v1/wallet/operations"+q, nil))
		var body map[string]any
		if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
			t.Fatalf("%d %s: %v", w.Code, w.Body.String(), err)
		}
		return w.Code, body
	}
	status, empty := get("")
	if status != 200 || len(empty["items"].([]any)) != 0 || empty["nextCursor"] != nil {
		t.Fatalf("empty %d %v", status, empty)
	}
	firstCredit := credit(h, "once", "10.00")
	repeatCredit := credit(h, "once", "10.00")
	if firstCredit.Code != 201 || repeatCredit.Code != 201 || firstCredit.Body.String() != repeatCredit.Body.String() {
		t.Fatal("credit failed")
	}
	_, err := f.conn.Exec(ctx, `INSERT INTO wallets(player_id) VALUES ('other'); INSERT INTO wallet_journal(player_id,operation,amount,created_at) VALUES ('player-1','reserve',300,'2026-01-01T00:00:00Z'),('player-1','release',300,'2026-01-01T00:00:00Z'),('player-1','capture',200,'2026-01-01T00:00:00Z'),('player-1','capture',300,'2026-01-01T00:00:00Z'),('other','credit',100,'2026-01-01T00:00:00Z')`)
	if err != nil {
		t.Fatal(err)
	}
	status, first := get("?limit=1")
	if status != 200 || len(first["items"].([]any)) != 1 || first["nextCursor"] == nil {
		t.Fatalf("first %d %v", status, first)
	}
	item := first["items"].([]any)[0].(map[string]any)
	if _, err := uuid.Parse(item["id"].(string)); err != nil || first["nextCursor"] != item["id"] {
		t.Fatalf("invalid UUID cursor: %v", first)
	}
	if item["type"] != "debit" || item["amount"] != "3.00" || item["createdAt"] != "2026-01-01T00:00:00Z" {
		t.Fatalf("item %v", item)
	}
	status, second := get("?limit=1&cursor=" + first["nextCursor"].(string))
	if status != 200 || len(second["items"].([]any)) != 1 || second["nextCursor"] == nil {
		t.Fatalf("second %d %v", status, second)
	}
	secondItem := second["items"].([]any)[0].(map[string]any)
	if secondItem["type"] != "debit" || secondItem["amount"] != "2.00" || secondItem["id"] == item["id"] {
		t.Fatal(second)
	}
	status, third := get("?limit=1&cursor=" + second["nextCursor"].(string))
	if status != 200 || third["nextCursor"] != nil || len(third["items"].([]any)) != 1 || third["items"].([]any)[0].(map[string]any)["type"] != "credit" {
		t.Fatal(third)
	}
	for _, q := range []string{"?limit=0", "?limit=51", "?limit=x", "?cursor=0", "?cursor=-1", "?cursor=9223372036854775808", "?cursor=abc", "?cursor=01", "?limit=1&limit=2"} {
		if status, body := get(q); status != 400 {
			t.Errorf("%s %d %v", q, status, body)
		}
	}
	f.store.Close()
	if status, body := get(""); status != 503 {
		t.Fatalf("unavailable %d %v", status, body)
	}
}

func TestWalletOperationsBigID(t *testing.T) {
	f := newCreditFixture(t)
	ctx := context.Background()
	_, err := f.conn.Exec(ctx, `INSERT INTO wallets(player_id) VALUES ('player-1'); INSERT INTO wallet_journal(id,player_id,operation,amount) OVERRIDING SYSTEM VALUE VALUES (9007199254740993,'player-1','credit',100),(9007199254740992,'player-1','capture',50)`)
	if err != nil {
		t.Fatal(err)
	}
	h := httpapi.New(f.store)
	get := func(query string) map[string]any {
		t.Helper()
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", "/api/v1/wallet/operations"+query, nil))
		var body map[string]any
		if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil || w.Code != 200 {
			t.Fatalf("%d %s %v", w.Code, w.Body.String(), err)
		}
		return body
	}
	first := get("?limit=1")
	cursor, ok := first["nextCursor"].(string)
	if !ok {
		t.Fatal(first)
	}
	if _, err := uuid.Parse(cursor); err != nil {
		t.Fatal(err)
	}
	second := get("?limit=1&cursor=" + cursor)
	if second["items"].([]any)[0].(map[string]any)["amount"] != "0.50" {
		t.Fatal(second)
	}
	for _, q := range []string{"?limit=1", "?limit=50"} {
		_ = get(q)
	}
}

func TestWalletOperationsMigrationPreservesHistory(t *testing.T) {
	ctx := context.Background()
	c, err := testcontainers.GenericContainer(ctx, testcontainers.GenericContainerRequest{ContainerRequest: testcontainers.ContainerRequest{Image: "postgres:17.7-alpine", Env: map[string]string{"POSTGRES_PASSWORD": "test", "POSTGRES_DB": "wallet"}, ExposedPorts: []string{"5432/tcp"}, WaitingFor: wait.ForLog("database system is ready to accept connections").WithOccurrence(2).WithStartupTimeout(time.Minute)}, Started: true})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = c.Terminate(ctx) })
	host, err := c.Host(ctx)
	if err != nil {
		t.Fatal(err)
	}
	port, err := c.MappedPort(ctx, "5432")
	if err != nil {
		t.Fatal(err)
	}
	url := "postgres://postgres:test@" + host + ":" + port.Port() + "/wallet?sslmode=disable"
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	db := stdlib.OpenDBFromPool(pool)
	defer func() { _ = db.Close() }()
	provider, err := goose.NewProvider(goose.DialectPostgres, db, migrations.Files)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = provider.UpTo(ctx, 4); err != nil {
		t.Fatal(err)
	}
	_, err = pool.Exec(ctx, `INSERT INTO wallets(player_id) VALUES('player-1'); INSERT INTO wallet_journal(player_id,operation,amount) VALUES('player-1','credit',100)`)
	if err != nil {
		t.Fatal(err)
	}
	store, err := postgres.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	if err = store.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	first, err := store.Operations(ctx, "player-1", "", 10)
	if err != nil || len(first) != 1 {
		t.Fatalf("history %+v %v", first, err)
	}
	if _, err = uuid.Parse(first[0].ID); err != nil {
		t.Fatal(err)
	}
	again, err := store.Operations(ctx, "player-1", "", 10)
	if err != nil || len(again) != 1 || again[0].ID != first[0].ID {
		t.Fatalf("unstable ID %+v %v", again, err)
	}
}
