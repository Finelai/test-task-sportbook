//go:build integration

package integration

import (
	"context"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/finelai/test-task-sportbook/internal/observability"
	"github.com/finelai/test-task-sportbook/services/bets/internal/postgres"
	"github.com/jackc/pgx/v5"
	"github.com/testcontainers/testcontainers-go"
	"github.com/testcontainers/testcontainers-go/wait"
)

func TestPendingBusinessMetrics(t *testing.T) {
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
	if err = store.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	db, err := pgx.Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close(ctx) }()
	scrape := func(m *observability.Metrics) string {
		t.Helper()
		w := httptest.NewRecorder()
		m.Handler().ServeHTTP(w, httptest.NewRequest("GET", "/metrics", nil))
		if w.Code != 200 {
			t.Fatalf("scrape status %d", w.Code)
		}
		return w.Body.String()
	}
	m := observability.NewBets(store)
	out := scrape(m)
	if !strings.Contains(out, "bets_pending_count 0") || !strings.Contains(out, "bets_pending_oldest_age_seconds 0") || !strings.Contains(out, "bets_pending_collection_error 0") {
		t.Fatalf("empty: %s", out)
	}
	_, err = db.Exec(ctx, `INSERT INTO bets(id,player_id,idempotency_key,offer_id,amount,odds,status,created_at) VALUES ('p1','p','k1','o',1,100,'pending',now()-interval '120 seconds'),('p2','p','k2','o',1,100,'pending',now()-interval '60 seconds'),('done','p','k3','o',1,100,'accepted',now()-interval '600 seconds')`)
	if err != nil {
		t.Fatal(err)
	}
	// Keep the controlled pending rows untouched while exercising real process restarts.
	if _, err = db.Exec(ctx, `UPDATE bets SET next_attempt_at=now()+interval '1 hour' WHERE status='pending'`); err != nil {
		t.Fatal(err)
	}
	root, err := filepath.Abs("../../..")
	if err != nil {
		t.Fatal(err)
	}
	binary := filepath.Join(t.TempDir(), "bets")
	build := exec.Command("go", "build", "-o", binary, "./services/bets/cmd/server")
	build.Dir = root
	if data, err := build.CombinedOutput(); err != nil {
		t.Fatalf("build: %v %s", err, data)
	}
	for i := 0; i < 2; i++ {
		listener, err := net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			t.Fatal(err)
		}
		addr := listener.Addr().String()
		_ = listener.Close()
		cmd := exec.Command(binary)
		cmd.Env = append(os.Environ(), "DATABASE_URL="+url, "LINE_GRPC_ADDR=127.0.0.1:1", "WALLET_GRPC_ADDR=127.0.0.1:1", "BETS_HTTP_ADDR="+addr)
		cmd.Stdout = io.Discard
		cmd.Stderr = io.Discard
		if err = cmd.Start(); err != nil {
			t.Fatal(err)
		}
		ready := false
		for attempt := 0; attempt < 200; attempt++ {
			r, e := http.Get("http://" + addr + "/readyz")
			if e == nil {
				_ = r.Body.Close()
				if r.StatusCode == 200 {
					ready = true
					break
				}
			}
			time.Sleep(25 * time.Millisecond)
		}
		if !ready {
			_ = cmd.Process.Kill()
			_ = cmd.Wait()
			t.Fatal("Bets process not ready")
		}
		r, err := http.Get("http://" + addr + "/metrics")
		if err != nil {
			_ = cmd.Process.Kill()
			_ = cmd.Wait()
			t.Fatal(err)
		}
		body, err := io.ReadAll(r.Body)
		_ = r.Body.Close()
		_ = cmd.Process.Kill()
		_ = cmd.Wait()
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(string(body), "bets_pending_count 2") {
			t.Fatalf("after process start %d: %s", i, body)
		}
	}
	store.Close()
	store, err = postgres.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	m = observability.NewBets(store)
	out = scrape(m)
	if !strings.Contains(out, "bets_pending_count 2") {
		t.Fatalf("count: %s", out)
	}
	age := -1.0
	for _, line := range strings.Split(out, "\n") {
		if strings.HasPrefix(line, "bets_pending_oldest_age_seconds ") {
			age, _ = strconv.ParseFloat(strings.TrimPrefix(line, "bets_pending_oldest_age_seconds "), 64)
		}
	}
	var expectedAge float64
	if err = db.QueryRow(ctx, `SELECT EXTRACT(EPOCH FROM (clock_timestamp() - created_at))::double precision FROM bets WHERE id='p1'`).Scan(&expectedAge); err != nil {
		t.Fatal(err)
	}
	if age < 120 || age > expectedAge || expectedAge-age > 2 {
		t.Fatalf("age=%v expected near %v: %s", age, expectedAge, out)
	}
	store.Close()
	out = scrape(m)
	if !strings.Contains(out, "bets_pending_collection_error 1") || strings.Contains(out, "bets_pending_count ") || strings.Contains(out, "bets_pending_oldest_age_seconds ") {
		t.Fatalf("DB error exposed invalid data: %s", out)
	}
}
