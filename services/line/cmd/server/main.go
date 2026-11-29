package main

import (
	"context"
	"fmt"
	"log"
	"math"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	linev1 "github.com/finelai/test-task-sportbook/contracts/generated/line/v1"
	"github.com/finelai/test-task-sportbook/internal/observability"
	"github.com/finelai/test-task-sportbook/services/line/internal/app"
	"github.com/finelai/test-task-sportbook/services/line/internal/httpapi"
	"github.com/finelai/test-task-sportbook/services/line/internal/postgres"
	"github.com/finelai/test-task-sportbook/services/line/internal/rpc"
	"google.golang.org/grpc"
)

func generationInterval(value string) (time.Duration, error) {
	if value == "" {
		return 5 * time.Second, nil
	}
	duration, err := time.ParseDuration(value)
	if err != nil || duration <= 0 {
		return 0, fmt.Errorf("invalid LINE_GENERATION_INTERVAL: %q", value)
	}
	return duration, nil
}

func offerConfig(delta, ttl string) (app.Config, error) {
	config := app.DefaultConfig()
	if ttl != "" {
		duration, err := time.ParseDuration(ttl)
		if err != nil || duration <= 0 {
			return app.Config{}, fmt.Errorf("invalid LINE_OFFER_TTL: %q", ttl)
		}
		config.OfferTTL = duration
	}
	if delta != "" {
		parts := strings.Split(delta, ".")
		if len(parts) > 2 || parts[0] == "" || len(parts[0]) > 17 {
			return app.Config{}, fmt.Errorf("invalid LINE_MAX_ODDS_CHANGE: %q", delta)
		}
		for _, part := range parts {
			if part == "" {
				return app.Config{}, fmt.Errorf("invalid LINE_MAX_ODDS_CHANGE: %q", delta)
			}
			for _, c := range part {
				if c < '0' || c > '9' {
					return app.Config{}, fmt.Errorf("invalid LINE_MAX_ODDS_CHANGE: %q", delta)
				}
			}
		}
		whole, err := strconv.ParseInt(parts[0], 10, 64)
		if err != nil || whole > math.MaxInt64/100 {
			return app.Config{}, fmt.Errorf("invalid LINE_MAX_ODDS_CHANGE: %q", delta)
		}
		fraction := int64(0)
		if len(parts) == 2 {
			if len(parts[1]) > 2 {
				return app.Config{}, fmt.Errorf("invalid LINE_MAX_ODDS_CHANGE: %q", delta)
			}
			fraction, _ = strconv.ParseInt(parts[1]+strings.Repeat("0", 2-len(parts[1])), 10, 64)
		}
		if whole == math.MaxInt64/100 && fraction > math.MaxInt64%100 {
			return app.Config{}, fmt.Errorf("invalid LINE_MAX_ODDS_CHANGE: %q", delta)
		}
		config.MaxOddsDifferenceHundredths = whole*100 + fraction
	}
	return config, nil
}

func main() {
	observability.SetJSONLogger()
	metrics := observability.NewLine()
	interval, err := generationInterval(os.Getenv("LINE_GENERATION_INTERVAL"))
	if err != nil {
		log.Fatal(err)
	}
	config, err := offerConfig(os.Getenv("LINE_MAX_ODDS_CHANGE"), os.Getenv("LINE_OFFER_TTL"))
	if err != nil {
		log.Fatal(err)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	store, err := postgres.Open(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		log.Fatal(err)
	}
	defer store.Close()
	if err = store.Migrate(ctx); err != nil {
		log.Fatal(err)
	}
	service := app.NewWithObserver(store, config, metrics)
	for source := 0; source < 2; source++ {
		if err := service.Generate(ctx, source, time.Now(), time.Now().UnixNano()+int64(source)); err != nil {
			log.Fatal(err)
		}
	}

	for source := 0; source < 2; source++ {
		source := source
		go func() {
			ticker := time.NewTicker(interval)
			defer ticker.Stop()
			for {
				select {
				case <-ctx.Done():
					return
				case now := <-ticker.C:
					if err := service.Generate(ctx, source, now, now.UnixNano()+int64(source)); err != nil && ctx.Err() == nil {
						log.Printf("generate: %v", err)
					}
				}
			}
		}()
	}
	go func() {
		ticker := time.NewTicker(time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case now := <-ticker.C:
				if err := service.Refresh(ctx, now); err != nil && ctx.Err() == nil {
					log.Printf("refresh: %v", err)
				}
			}
		}
	}()

	listener, err := net.Listen("tcp", ":9092")
	if err != nil {
		log.Fatal(err)
	}
	grpcServer := grpc.NewServer(grpc.ChainUnaryInterceptor(observability.UnaryServerLogging(), metrics.UnaryServerInterceptor()))
	linev1.RegisterLineServiceServer(grpcServer, rpc.New(service))
	go func() {
		if err := grpcServer.Serve(listener); err != nil {
			log.Printf("grpc server: %v", err)
			stop()
		}
	}()
	go func() { <-ctx.Done(); grpcServer.Stop() }()
	server := &http.Server{Addr: ":8081", Handler: observability.HTTPLogging(metrics.HTTP(httpapi.NewWithObserver(service, store, metrics))), ReadHeaderTimeout: 5 * time.Second}
	go func() {
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = server.Shutdown(shutdown)
	}()
	if err = server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatal(err)
	}
}
