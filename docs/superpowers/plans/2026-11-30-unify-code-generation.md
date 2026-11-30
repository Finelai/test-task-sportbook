# Единая генерация кода для Line, Wallet и Bets

> Выполнять по одному этапу в порядке ниже. Для реализации в текущем checkout использовать `superpowers:executing-plans`. Чекбоксы отражают выполненную работу.

**Цель** — все три Go-сервиса используют одну схему организации SQL и генерации, а локальная проверка сгенерированных файлов совпадает с проверкой в CI.

**Ветка** — `chore/generation-unify-codegen` от `feat/observability`. Scope коммитов — `generation`.

**Архитектура** — каждый сервис владеет своими `migrations/`, `queries/`, `sqlc.yaml` и `internal/postgres/db/`. Goose применяет миграции, sqlc генерирует типизированный Go-код, pgx выполняет запросы, а `store.go` управляет транзакциями и преобразует результаты. Make предоставляет отдельные команды для SQL, Protobuf и OpenAPI и одну общую команду генерации.

**Основание** — согласованный подход к генерации и [спецификация спортсбука](../specs/2026-11-25-mini-sportsbook-design.md). Текущее поведение Wallet описано в [плане Wallet](2026-11-25-task-4-wallet.md) и [README сервиса](../../../services/wallet/README.md).

## Условия выполнения

- Схема разворачивается с нуля через Goose на пустой PostgreSQL. Контракты HTTP и gRPC и сигнатуры хранилищ остаются действующими. Денежные суммы в Go и PostgreSQL хранятся в минимальных единицах.
- Использовать существующую версию sqlc `v1.30.0` и конфигурацию `pgx/v5`. Закоммитить результаты генерации вместе с соответствующим SQL после одобрения коммита.
- Использовать именованные параметры для неоднозначных аргументов. В адаптере сохранить преобразования UUID, nullable-значений, дат и сумм, а также обработку `pgx.ErrNoRows`. Проверки готовности могут обращаться к pgx напрямую, как в Line и Bets.
- Запускать существующие целевые тесты до и после переноса каждой операции. После этапа показать изменения и результаты, дождаться ручной приёмки и отдельного разрешения на коммит.
- Каждый ручной сценарий Wallet запускать на пустой PostgreSQL в отдельном проекте Compose со свободным портом 8080. Создавать тестовые данные внутри сценария. Пример запуска из корня — `docker compose -p wallet-generation-balance up -d --build --wait`. После сценария удалить его временный стенд и тома командой `docker compose -p wallet-generation-balance down --volumes`. HTTP проверять в Swagger на `http://localhost:8080/docs/`, для gRPC брать из README Wallet команды отдельных вызовов и подставлять контейнер запущенного проекта.

## Карта файлов

| Файлы | Назначение |
| --- | --- |
| `Makefile`, `.github/workflows/check.yml` | Локальные команды генерации, проверяемые каталоги и вызов проверки в CI |
| `services/wallet/sqlc.yaml`, `services/wallet/queries/wallet.sql`, `services/wallet/internal/postgres/db/` | Конфигурация, именованные запросы и результат генерации Wallet |
| `services/wallet/internal/postgres/store.go`, `services/wallet/integration/` | Переключение операций на сгенерированные методы и проверки сохранённого поведения |
| `apps/web/package.json`, `apps/web/package-lock.json`, `README.md`, `services/wallet/README.md` | Перенос установки Buf из зависимостей SPA и описание команд |

## Этап 1. Подключить генерацию Line

**Коммит после приёмки** — `build(generation): include line in sqlc generation`.

- [x] Добавить `generate-sql` в Makefile. Использовать один закреплённый бинарник с `-f services/line/sqlc.yaml` и `-f services/bets/sqlc.yaml`. Вызвать эту цель из `make generate`.
- [x] Добавить `services/line/internal/postgres/db/` в существующую проверку изменённых и новых файлов в CI.
- [x] Запустить `make generate-sql` и `go test ./services/line/... ./services/bets/...`. Проверить, что повторная генерация даёт тот же результат и при неизменном SQL каталоги Line и Bets совпадают с Git.
- [x] Передать на ручную приёмку `make generate-sql` и `git status --short -- services/line/internal/postgres/db/ services/bets/internal/postgres/db/`. На чистом checkout вывод второй команды пустой.

## Этап 2. Перенести чтение баланса Wallet

**Коммит после приёмки** — `refactor(generation): generate wallet balance query`.

- [x] Добавить `services/wallet/sqlc.yaml` по образцу Line и Bets. Добавить Wallet в `generate-sql` и его выходной каталог в проверку CI.
- [x] В `queries/wallet.sql` добавить `GetOrCreateBalance :one` с существующим UPSERT. В `Store.Balance` вызвать сгенерированный метод и вернуть `(available, reserved, error)`.
- [x] Выполнить `make generate-sql` и `go test -tags=integration -count=1 ./services/wallet/integration -run '^TestInitialBalance$'`. Тест должен подтвердить начальный баланс.
- [x] В Swagger свежего стенда дважды выполнить `GET /api/v1/wallet`. Ожидаются `200` и остатки `available: "0.00"`, `reserved: "0.00"` в обоих ответах.

## Этап 3. Перенести историю операций Wallet

**Коммит после приёмки** — `refactor(generation): generate wallet operations query`.

- [x] Вынести запрос `Store.Operations` в `ListOperations :many`. Сохранить фильтр игрока, порядок по внутреннему ID, сопоставление типов `credit` и `debit` и UUID-курсор. Сохранить пустой список для пустого результата и представление времени в HTTP.
- [x] Выполнить `make generate-sql` и `go test -tags=integration -count=1 ./services/wallet/integration -run '^TestWalletOperations(BigID)?$'`. Проверяются пагинация и большие внутренние ID на тестовых данных.
- [x] В Swagger проверить пустую историю на свежем стенде. Создать два пополнения на `10.00` и `2.00` с ключами `generation-history-1` и `generation-history-2`. Запросить `GET /api/v1/wallet/operations?limit=1`, затем повторить запрос с полученным `nextCursor` в параметре `cursor`. Ожидаются две разные операции `credit` в порядке `2.00`, `10.00`.

## Этап 4. Перенести пополнение Wallet

**Коммит после приёмки** — `refactor(generation): generate wallet credit queries`.

- [x] Перенести в `queries/wallet.sql` запросы `Store.Credit` и выполнять их через `db.New(tx)`. Сохранить блокировку кошелька до проверки ключа, защиту от переполнения и атомарную запись остатков, журнала и результата пополнения.
- [x] Выполнить `make generate-sql` и `go test -tags=integration -count=1 ./services/wallet/integration -run '^(TestCreditIdempotent|TestCreditOverflowWithReserved|TestInvalidAmount)$'`.
- [x] В Swagger свежего стенда дважды отправить `POST /api/v1/wallet/credits` с ключом `generation-credit-1` и `{"amount":"10.00"}`. Оба ответа должны вернуть одинаковый `operationId` и остатки `10.00 / 0.00`. Повтор с `11.00` и тем же ключом должен вернуть `409`.

## Этап 5. Перенести резервирование Wallet

**Коммит после приёмки** — `refactor(generation): generate wallet reserve queries`.

- [x] Перенести запросы `Store.Reserve` в SQL и выполнять их через `db.New(tx)`, переиспользуя совпадающие запросы этапа 4. Взять advisory lock по `bet_id` до чтения результата и блокировки кошелька. Сохранить результат отказа при недостатке средств и атомарность записи резерва, остатков и журнала.
- [x] Выполнить `make generate-sql` и `go test -tags=integration -count=1 ./services/wallet/integration -run '^(TestConcurrentReserve|TestConcurrentSameBetDifferentPlayers|TestReserveInvalid)$'`.
- [x] Пополнить свежий кошелёк на `10.00`. По README вызвать `Reserve` с `betId: "manual-bet-1"`, `playerId: "player-1"`, `amountMinor: "300"`. Повторить вызов и получить `RESERVED` оба раза. Повтор с `amountMinor: "400"` даёт `PARAMETER_CONFLICT`. В Swagger остатки равны `7.00 / 3.00`.

## Этап 6. Перенести списание резерва Wallet

**Коммит после приёмки** — `refactor(generation): generate wallet capture queries`.

- [x] Перенести запросы `Store.Capture` в SQL и использовать `db.New(tx)`. Сохранить порядок блокировок: advisory lock по `bet_id`, строка кошелька, строка резерва. Переход в `captured`, изменение остатков и запись журнала выполняются в одной транзакции.
- [x] Выполнить `make generate-sql` и `go test -tags=integration -count=1 ./services/wallet/integration -run '^(TestCaptureIdempotent|TestCaptureInvalidAndRejected|TestWalletCreditReserveCaptureFlow)$'`.
- [x] На свежем стенде повторить первое пополнение и резерв этапа 5. Дважды вызвать `Capture` для `manual-bet-1` и `player-1` по README. Оба ответа — `CAPTURED`. В Swagger остатки `7.00 / 0.00`, в истории одна запись `debit` на `3.00`.

## Этап 7. Перенести освобождение резерва Wallet

**Коммит после приёмки** — `refactor(generation): generate wallet release queries`.

- [x] Перенести запросы `Store.Release` в SQL и использовать `db.New(tx)`. Сохранить порядок блокировок этапа 6. Переход в `released`, возврат в доступный остаток и запись журнала выполняются в одной транзакции.
- [x] Выполнить `make generate-sql` и полный набор `go test -tags=integration -count=1 ./services/wallet/...`, включая тесты состояний резерва и истории.
- [x] На свежем стенде воспроизвести пополнение и списание этапа 6. Создать `manual-bet-2` на `2.00` по README, дважды вызвать `Release` и получить `RELEASED` оба раза. Остатки в Swagger — `7.00 / 0.00`. `Release` для списанного `manual-bet-1` даёт `ALREADY_CAPTURED`, а `Capture` для освобождённого `manual-bet-2` даёт `ALREADY_RELEASED`.

## Этап 8. Разделить генерацию контрактов и унифицировать проверку CI

**Коммит после приёмки** — `build(generation): unify contract generation and ci check`.

- [ ] Вынести Protobuf в `generate-proto`. Устанавливать закреплённый Buf `v1.50.0` отдельно от SPA по [официальной инструкции](https://buf.build/docs/cli/installation/), используя платформу и архитектуру машины. Подключить установку к цели Make и удалить `@bufbuild/buf` из манифеста и lock-файла SPA. Сохранить существующие версии плагинов Protobuf и пути вывода.
- [ ] Вынести TypeScript из OpenAPI в `generate-openapi`, сохранив текущий генератор, его закреплённую версию, форматирование Prettier и путь вывода. Сделать `generate` общей целью для `generate-sql`, `generate-proto` и `generate-openapi`.
- [ ] Добавить `make check-generated`. Цель запускает генерацию и завершается с ошибкой, если `git status --porcelain --untracked-files=all` показывает изменения в `contracts/generated/`, `apps/web/src/shared/api/generated/` или `internal/postgres/db/` любого из трёх сервисов. Заменить разрозненные шаги CI вызовом этой цели.
- [ ] Обновить корневой README и README Wallet. Указать, какие команды требуют установки npm-зависимостей и какие каталоги содержат артефакты.
- [ ] Проверить на чистом снимке ветки, что `make generate-proto` работает до установки npm-зависимостей. Затем выполнить `npm ci --prefix apps/web`, `make check-generated`, `make lint`, `make test` и `make test-integration`. В отдельном временном снимке проверить отказ `check-generated` при появлении нового файла в проверяемом каталоге.
- [ ] Для ручной приёмки повторить `make check-generated` на чистом снимке итоговых изменений. Ожидается код выхода 0. В Swagger проверить чтение линии и баланса Wallet. Через `grpcurl` повторить сценарий этапа 7, чтобы проверить обновлённую сборку с gRPC-контрактами.
