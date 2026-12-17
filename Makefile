GOLANGCI_LINT_VERSION := v2.15.0
GOLANGCI_LINT := .bin/golangci-lint-$(GOLANGCI_LINT_VERSION)
export GOTOOLCHAIN ?= go$(shell cat .go-version)

.PHONY: lint lint-go lint-web generate generate-sql generate-proto generate-openapi check-generated test test-coverage test-quality test-mutation test-integration test-e2e install-hooks test-hooks import-perf-report import-quality-report build

install-hooks:
	git config --local core.hooksPath .githooks

test-hooks:
	sh tools/git-hooks/test-commit-msg.sh
	sh tools/git-hooks/test-branch-name.sh

lint: lint-go lint-web

lint-go: $(GOLANGCI_LINT)
	@unformatted="$$(git ls-files -z -c -o --exclude-standard -- '*.go' | xargs -0 sh -c 'for file do [ ! -f "$$file" ] || gofmt -l "$$file" || exit; done' sh)" || exit $$?; \
	if [ -n "$$unformatted" ]; then printf 'Run gofmt on:\n%s\n' "$$unformatted"; exit 1; fi
	$(GOLANGCI_LINT) run

$(GOLANGCI_LINT):
	mkdir -p .bin
	GOBIN="$(CURDIR)/.bin" go install github.com/golangci/golangci-lint/v2/cmd/golangci-lint@$(GOLANGCI_LINT_VERSION)
	mv .bin/golangci-lint "$@"

lint-web:
	npm --prefix apps/web run typecheck
	npm --prefix apps/web run lint
	npm --prefix apps/web run format:check

PROTOC_GEN_GO := .bin/protoc-gen-go-v1.36.12
PROTOC_GEN_GO_GRPC := .bin/protoc-gen-go-grpc-v1.5.1
SQLC := .bin/sqlc-v1.30.0
BUF := .bin/buf-v1.50.0

$(PROTOC_GEN_GO):
	mkdir -p .bin
	GOBIN="$(CURDIR)/.bin" go install google.golang.org/protobuf/cmd/protoc-gen-go@v1.36.12
	mv .bin/protoc-gen-go $@

$(PROTOC_GEN_GO_GRPC):
	mkdir -p .bin
	GOBIN="$(CURDIR)/.bin" go install google.golang.org/grpc/cmd/protoc-gen-go-grpc@v1.5.1
	mv .bin/protoc-gen-go-grpc $@

$(SQLC):
	mkdir -p .bin
	GOBIN="$(CURDIR)/.bin" go install github.com/sqlc-dev/sqlc/cmd/sqlc@v1.30.0
	mv .bin/sqlc $@

$(BUF):
	mkdir -p .bin
	@tmp="$@.tmp"; trap 'rm -f "$$tmp"' EXIT HUP INT TERM; \
	curl --fail --location --silent --show-error "https://github.com/bufbuild/buf/releases/download/v1.50.0/buf-$$(uname -s)-$$(uname -m)" -o "$$tmp" && \
	chmod +x "$$tmp" && mv "$$tmp" "$@"

generate-sql: $(SQLC)
	$(SQLC) generate -f services/line/sqlc.yaml
	$(SQLC) generate -f services/bets/sqlc.yaml
	$(SQLC) generate -f services/wallet/sqlc.yaml

generate-proto: $(BUF) $(PROTOC_GEN_GO) $(PROTOC_GEN_GO_GRPC)
	cd contracts/proto && ../../$(BUF) generate

generate-openapi:
	npm --prefix apps/web exec -- openapi-typescript contracts/openapi/v1.yaml -o apps/web/src/shared/api/generated/openapi.ts
	npm --prefix apps/web exec -- prettier --write apps/web/src/shared/api/generated/openapi.ts

generate: generate-sql generate-proto generate-openapi

check-generated: generate
	@status="$$(git status --porcelain --untracked-files=all -- contracts/generated/ apps/web/src/shared/api/generated/ services/line/internal/postgres/db/ services/bets/internal/postgres/db/ services/wallet/internal/postgres/db/)" || exit $$?; \
	if [ -n "$$status" ]; then printf 'Generated files are out of date:\n%s\n' "$$status"; exit 1; fi

test:
	go test ./...
	npm --prefix apps/web test
	npm --prefix apps/web run test:unit

test-coverage:
	sh tools/test-quality/coverage.sh

test-quality:
	sh tools/test-quality/run.sh all
	$(MAKE) import-quality-report REPORT="$${QUALITY_REPORT_PATH:-artifacts/test-quality/report.json}"

test-mutation:
	sh tools/test-quality/run.sh mutation

test-integration:
	go test -tags=integration -count=1 ./...

test-e2e:
	docker compose build
	npm --prefix apps/web run test:e2e

# REPORT points to a local JSON report; the importer runs inside the Compose network.
import-perf-report:
	@test -n "$(REPORT)" || { echo 'Set REPORT to the path of a JSON report' >&2; exit 1; }
	@test -f "$(REPORT)" || { echo 'Report file does not exist' >&2; exit 1; }
	docker compose --profile tools run --rm -T --build perf-import - < "$(REPORT)"

import-quality-report:
	@test -n "$(REPORT)" || { echo 'Set REPORT to the path of a JSON report' >&2; exit 1; }
	@test -f "$(REPORT)" || { echo 'Report file does not exist' >&2; exit 1; }
	docker compose --profile tools run --rm -T --build quality-import - < "$(REPORT)"

build:
	sh tools/perf/build.sh
	sh tools/test-quality/run.sh all
	$(MAKE) import-quality-report REPORT="$${QUALITY_REPORT_PATH:-artifacts/test-quality/report.json}"
