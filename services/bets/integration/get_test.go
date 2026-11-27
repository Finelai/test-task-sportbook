//go:build integration

package integration

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/finelai/test-task-sportbook/services/bets/internal/httpapi"
	"github.com/finelai/test-task-sportbook/services/bets/internal/postgres"
	"github.com/finelai/test-task-sportbook/services/bets/migrations"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
	"github.com/testcontainers/testcontainers-go"
	"github.com/testcontainers/testcontainers-go/wait"
)

func TestGetBet(t *testing.T) {
	ctx := context.Background()
	c, err := testcontainers.GenericContainer(ctx, testcontainers.GenericContainerRequest{ContainerRequest: testcontainers.ContainerRequest{Image: "postgres:17.7-alpine", Env: map[string]string{"POSTGRES_PASSWORD": "test", "POSTGRES_DB": "bets"}, ExposedPorts: []string{"5432/tcp"}, WaitingFor: wait.ForLog("database system is ready to accept connections").WithOccurrence(2).WithStartupTimeout(time.Minute)}, Started: true})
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
	url := "postgres://postgres:test@" + host + ":" + port.Port() + "/bets?sslmode=disable"
	store, err := postgres.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	if err = store.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	db, err := pgx.Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close(ctx) }()
	bet, err := store.Submit(ctx, "get-key", "offer", 400, 395)
	if err != nil {
		t.Fatal(err)
	}
	handler := httpapi.New(store)
	get := func(id string) (int, map[string]string) {
		t.Helper()
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/bets/"+id, nil))
		var result map[string]string
		if e := json.Unmarshal(rec.Body.Bytes(), &result); e != nil {
			t.Fatalf("decode %d %q: %v", rec.Code, rec.Body.String(), e)
		}
		return rec.Code, result
	}
	for _, tc := range []struct{ status, reason string }{{"pending", ""}, {"accepted", ""}, {"rejected", "insufficient_funds"}} {
		if _, err = db.Exec(ctx, `UPDATE bets SET status=$2,reason=$3 WHERE id=$1`, bet.ID, tc.status, tc.reason); err != nil {
			t.Fatal(err)
		}
		code, body := get(bet.ID)
		if code != 200 || body["betId"] != bet.ID || body["status"] != tc.status || body["amount"] != "4.00" || body["odds"] != "3.95" || body["reason"] != tc.reason {
			t.Fatalf("status=%d body=%v", code, body)
		}
		if tc.reason == "" {
			if _, ok := body["reason"]; ok {
				t.Fatalf("unexpected reason: %v", body)
			}
		}
	}
	if _, err = db.Exec(ctx, `INSERT INTO bets(id,player_id,idempotency_key,offer_id,amount,odds) VALUES ('other-bet','other-player','key','offer',100,200)`); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"not-found", "other-bet"} {
		code, body := get(id)
		if code != 404 || body["code"] != "not_found" {
			t.Fatalf("id=%s status=%d body=%v", id, code, body)
		}
	}
	store.Close()
	code, body := get(bet.ID)
	if code != 503 || body["code"] != "unavailable" {
		t.Fatalf("unavailable status=%d body=%v", code, body)
	}
}

func TestListBets(t *testing.T) {
	ctx := context.Background()
	c, err := testcontainers.GenericContainer(ctx, testcontainers.GenericContainerRequest{ContainerRequest: testcontainers.ContainerRequest{Image: "postgres:17.7-alpine", Env: map[string]string{"POSTGRES_PASSWORD": "test", "POSTGRES_DB": "bets"}, ExposedPorts: []string{"5432/tcp"}, WaitingFor: wait.ForLog("database system is ready to accept connections").WithOccurrence(2).WithStartupTimeout(time.Minute)}, Started: true})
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
	url := "postgres://postgres:test@" + host + ":" + port.Port() + "/bets?sslmode=disable"
	store, err := postgres.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	if err = store.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	db, err := pgx.Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close(ctx) }()
	handler := httpapi.New(store)
	get := func(query string) (int, map[string]any) {
		t.Helper()
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest("GET", "/api/v1/bets"+query, nil))
		var body map[string]any
		if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
			t.Fatalf("status %d: %q: %v", w.Code, w.Body.String(), err)
		}
		return w.Code, body
	}
	code, empty := get("")
	if code != 200 || len(empty["items"].([]any)) != 0 || empty["nextCursor"] != nil {
		t.Fatalf("empty: %d %v", code, empty)
	}
	ids := []string{"00000000-0000-0000-0000-000000000001", "00000000-0000-0000-0000-000000000002", "00000000-0000-0000-0000-000000000003"}
	for i, id := range ids {
		status := "pending"
		reason := ""
		match := ""
		outcome := ""
		if i == 1 {
			status = "accepted"
			match = "match-1"
			outcome = "HOME"
		}
		if i == 2 {
			status = "rejected"
			reason = "insufficient_funds"
		}
		_, err = db.Exec(ctx, `INSERT INTO bets(id,player_id,idempotency_key,offer_id,amount,odds,status,reason,match_id,outcome) VALUES($1,'player-1',$1,'offer',300,210,$2,$3,$4,$5)`, id, status, reason, match, outcome)
		if err != nil {
			t.Fatal(err)
		}
	}
	_, err = db.Exec(ctx, `INSERT INTO bets(id,player_id,idempotency_key,offer_id,amount,odds) VALUES('00000000-0000-0000-0000-000000000004','other-player','other','offer',100,200)`)
	if err != nil {
		t.Fatal(err)
	}
	code, first := get("?limit=2")
	if code != 200 {
		t.Fatalf("first: %d %v", code, first)
	}
	items := first["items"].([]any)
	if len(items) != 2 || first["nextCursor"] != ids[1] {
		t.Fatalf("first: %v", first)
	}
	a := items[0].(map[string]any)
	b := items[1].(map[string]any)
	if a["betId"] != ids[2] || a["matchId"] != nil || a["outcome"] != nil || a["amount"] != "3.00" || a["createdAt"] == nil || a["reason"] != "insufficient_funds" || b["betId"] != ids[1] || b["matchId"] != "match-1" || b["outcome"] != "HOME" {
		t.Fatalf("items: %v", items)
	}
	code, second := get("?limit=2&cursor=" + ids[1])
	if code != 200 || len(second["items"].([]any)) != 1 || second["nextCursor"] != nil {
		t.Fatalf("second: %d %v", code, second)
	}
	pending := second["items"].([]any)[0].(map[string]any)
	if pending["betId"] != ids[0] || pending["status"] != "pending" {
		t.Fatalf("pending: %v", pending)
	}
	for _, q := range []string{"?limit=0", "?limit=51", "?limit=x", "?limit=", "?cursor=bad", "?cursor=", "?limit=1&limit=2", "?cursor=" + ids[0] + "&cursor=" + ids[1]} {
		if code, body := get(q); code != 400 {
			t.Errorf("%s: %d %v", q, code, body)
		}
	}
	for _, q := range []string{"?limit=1", "?limit=50"} {
		if code, body := get(q); code != 200 {
			t.Errorf("%s: %d %v", q, code, body)
		}
	}
	store.Close()
	if code, body := get(""); code != 503 {
		t.Fatalf("unavailable: %d %v", code, body)
	}
}

func TestCreatedAtMigrationRequiresEmptyBets(t *testing.T) {
	ctx := context.Background()
	c, err := testcontainers.GenericContainer(ctx, testcontainers.GenericContainerRequest{ContainerRequest: testcontainers.ContainerRequest{Image: "postgres:17.7-alpine", Env: map[string]string{"POSTGRES_PASSWORD": "test", "POSTGRES_DB": "bets"}, ExposedPorts: []string{"5432/tcp"}, WaitingFor: wait.ForLog("database system is ready to accept connections").WithOccurrence(2).WithStartupTimeout(time.Minute)}, Started: true})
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
	url := "postgres://postgres:test@" + host + ":" + port.Port() + "/bets?sslmode=disable"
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
	if _, err = provider.UpTo(ctx, 2); err != nil {
		t.Fatal(err)
	}
	_, err = pool.Exec(ctx, `INSERT INTO bets (id,player_id,idempotency_key,offer_id,amount,odds) VALUES ('00000000-0000-0000-0000-000000000010','player-1','old','offer',100,200)`)
	if err != nil {
		t.Fatal(err)
	}
	store, err := postgres.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	if err = store.Migrate(ctx); err == nil {
		t.Fatal("migration must reject bets without known creation time")
	}
	if _, err = pool.Exec(ctx, `DELETE FROM bets`); err != nil {
		t.Fatal(err)
	}
	if err = store.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	fresh, err := store.Submit(ctx, "new", "offer", 300, 210)
	if err != nil {
		t.Fatal(err)
	}
	rows, err := store.List(ctx, "", 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 1 || rows[0].ID != fresh.ID || rows[0].CreatedAt.IsZero() {
		t.Fatalf("missing creation time: %+v", rows)
	}
}
