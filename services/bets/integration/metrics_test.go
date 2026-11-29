//go:build integration

package integration

import (
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	linev1 "github.com/finelai/test-task-sportbook/contracts/generated/line/v1"
	walletv1 "github.com/finelai/test-task-sportbook/contracts/generated/wallet/v1"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
)

func TestMetricsExposure(t *testing.T) {
	f := system(t)
	root, err := filepath.Abs("../../..")
	if err != nil {
		t.Fatal(err)
	}
	binary := filepath.Join(t.TempDir(), "bets")
	build := exec.Command("go", "build", "-o", binary, "./services/bets/cmd/server")
	build.Dir = root
	if out, err := build.CombinedOutput(); err != nil {
		t.Fatalf("build: %v %s", err, out)
	}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	addr := listener.Addr().String()
	_ = listener.Close()
	cmd := exec.Command(binary)
	cmd.Env = append(os.Environ(), "DATABASE_URL="+f.dbURL, "LINE_GRPC_ADDR="+f.lineGRPC, "WALLET_GRPC_ADDR="+f.walletGRPC, "BETS_HTTP_ADDR="+addr, "BETS_POLL_INTERVAL=10ms")
	if err = cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = cmd.Process.Kill(); _ = cmd.Wait() })
	bets := "http://" + addr
	get := func(url string) string {
		t.Helper()
		r, err := http.Get(url)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = r.Body.Close() }()
		b, err := io.ReadAll(r.Body)
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}
	ready := false
	for i := 0; i < 100; i++ {
		r, e := http.Get(bets + "/readyz")
		if e == nil {
			_ = r.Body.Close()
			if r.StatusCode == 200 {
				ready = true
				break
			}
		}
		time.Sleep(50 * time.Millisecond)
	}
	if !ready {
		t.Fatal("bets not ready")
	}
	_ = get(f.lineHTTP + "/api/v1/line")
	_ = get(f.lineHTTP + "/missing/private-id")
	_ = get(f.walletHTTP + "/api/v1/wallet")
	_ = get(f.walletHTTP + "/missing/private-id")
	_ = get(bets + "/api/v1/bets")
	_ = get(bets + "/api/v1/bets/private-id")
	dial := func(addr string) *grpc.ClientConn {
		t.Helper()
		c, e := grpc.NewClient(addr, grpc.WithTransportCredentials(insecure.NewCredentials()))
		if e != nil {
			t.Fatal(e)
		}
		t.Cleanup(func() { _ = c.Close() })
		return c
	}
	line := linev1.NewLineServiceClient(dial(f.lineGRPC))
	wallet := walletv1.NewWalletServiceClient(dial(f.walletGRPC))
	_, _ = line.ConfirmOffer(context.Background(), &linev1.ConfirmOfferRequest{})
	_, _ = wallet.Reserve(context.Background(), &walletv1.ReserveRequest{})
	post(t, f.walletHTTP+"/api/v1/wallet/credits", `{"amount":"5.00"}`, "metrics-credit")
	offer := post(t, f.lineHTTP+"/api/v1/line/offers", `{"matchId":"match-1","outcome":"HOME"}`, "")
	post(t, bets+"/api/v1/bets", fmt.Sprintf(`{"offerId":%q,"odds":%q,"amount":"1.00"}`, offer["offerId"], offer["odds"]), "metrics-bet")
	var bm string
	for i := 0; i < 100; i++ {
		bm = get(bets + "/metrics")
		if strings.Contains(bm, `target="wallet"`) {
			break
		}
		time.Sleep(50 * time.Millisecond)
	}
	for name, tc := range map[string]struct {
		body string
		must []string
	}{
		"line":   {get(f.lineHTTP + "/metrics"), []string{`http_requests_total`, `status="200"`, `status="404"`, `http_request_duration_seconds_count`, `grpc_server_requests_total`, `code="OK"`, `code="InvalidArgument"`, `grpc_server_request_duration_seconds_count`}},
		"wallet": {get(f.walletHTTP + "/metrics"), []string{`http_requests_total`, `status="200"`, `status="404"`, `http_request_duration_seconds_count`, `grpc_server_requests_total`, `code="OK"`, `code="InvalidArgument"`, `grpc_server_request_duration_seconds_count`}},
		"bets":   {bm, []string{`http_requests_total`, `status="200"`, `status="404"`, `route="/api/v1/bets/{betId}"`, `http_request_duration_seconds_count`, `grpc_client_requests_total`, `target="line"`, `target="wallet"`, `grpc_client_request_duration_seconds_count`}},
	} {
		for _, want := range tc.must {
			if !strings.Contains(tc.body, want) {
				t.Errorf("%s missing %q: %s", name, want, tc.body)
			}
		}
		if strings.Contains(tc.body, "private-id") {
			t.Errorf("%s leaked id", name)
		}
	}
}
