# Wallet

Wallet предоставляет `GET /api/v1/wallet` и `POST /api/v1/wallet/credits`. HTTP использует фиксированного игрока `player-1`; при первом чтении кошелёк создаётся с нулевыми остатками. Данные хранятся в собственной базе PostgreSQL.

## Структура сервиса

```text
cmd/server/                 запуск и сборка зависимостей сервиса
internal/app/               типы и правила операций Wallet
internal/httpapi/           HTTP-обработчики баланса, пополнения и истории
internal/rpc/               gRPC-обработчики операций с резервом
internal/postgres/
  store.go                  подключение, миграции и проверка готовности
  balance.go                чтение и создание баланса
  operations.go             история операций
  credit.go                 пополнение
  reserve.go                создание резерва
  capture.go                списание резерва
  release.go                освобождение резерва
  db/                       Go-код, сгенерированный sqlc
queries/                    SQL-запросы, разделённые по операциям
migrations/                 миграции PostgreSQL для Goose
integration/                интеграционные тесты с PostgreSQL
sqlc.yaml                   конфигурация генерации запросов
```

Общие запросы кошелька находятся в `queries/wallet.sql`, а общие запросы блокировки и чтения резерва — в `queries/reserve.sql`. Остальные SQL-файлы соответствуют операциям. Методы `Store` выполняют запросы через `db`; операции изменения данных управляют транзакцией и порядком блокировок. Файлы в `internal/postgres/db/` не редактируются вручную: после изменения SQL или миграций запустите из корня `make generate-sql` и включите результат генерации в изменения.

`make generate-sql` не требует npm-зависимостей и генерирует код SQL для всех трёх сервисов. Для общей проверки `make check-generated` сначала установите зависимости SPA командой `npm ci --prefix apps/web`: проверка также генерирует Protobuf и OpenAPI и проверяет их выходные каталоги. При первой установке генераторов нужен доступ к сети; подробнее команды описаны в корневом README.

Для ручной проверки запустите отдельный проект Compose с новым томом:

```sh
docker compose -p wallet-manual up --build -d
```

Освободите порт 8080. Откройте [Swagger UI](http://localhost:8080/docs/) и выполните `GET /api/v1/wallet` через **Try it out → Execute**. Ожидаемый ответ: `available: "0.00"`, `reserved: "0.00"`. Повторите запрос после `docker compose -p wallet-manual restart wallet-bets`. `GET /api/v1/line` должен возвращать восемь матчей реального сервиса Line. Ставки обрабатывает реальный сервис Bets.

Сохраните проект и том для следующих этапов. Для повторной проверки с чистыми данными используйте другое имя проекта Compose; не удаляйте существующий том.

Проверки:

```sh
go test ./services/wallet/...
go test -tags=integration ./services/wallet/... -count=1
docker compose config -q
```

Интеграционные тесты требуют доступного Docker.

## Проверка пополнения

Пересоберите существующий проект `wallet-manual` той же командой `docker compose -p wallet-manual up --build -d`. В Swagger выполните `POST /api/v1/wallet/credits` с заголовком `Idempotency-Key: manual-credit-1` и телом `{"amount":"10.00"}`. Повтор запроса возвращает тот же `operationId` и баланс `10.00`. Повтор с суммой `11.00` возвращает `409`, а запрос с новым ключом и суммой `1.001` — `400`. Проверьте баланс и восемь матчей Line, затем перезапустите Wallet и убедитесь, что баланс сохранился. Маршрут пополнения направлен в Wallet, ставки обрабатывает реальный сервис Bets.

## Проверка резервирования

Пересоберите существующий стенд командой `docker compose -p wallet-manual up --build -d`. После пополнения на `10.00` выполните:

```sh
docker run --rm --network container:wallet-manual-wallet-bets-1 \
  -v "$PWD/contracts/proto:/protos:ro" fullstorydev/grpcurl:latest \
  -plaintext -import-path /protos -proto wallet/v1/wallet.proto \
  -d '{"betId":"manual-bet-1","playerId":"player-1","amountMinor":"300"}' \
  localhost:9093 wallet.v1.WalletService/Reserve
```

Ожидается `RESERVED`. Повтор вызова сохраняет результат, а баланс в Swagger равен `available: "7.00"`, `reserved: "3.00"`. Повтор с `amountMinor: "400"` возвращает `PARAMETER_CONFLICT`. Сохраните стенд и резерв для следующего этапа. gRPC доступен внутри сети Compose.

## Проверка списания резерва

Пересоберите сохранённый стенд: `docker compose -p wallet-manual up --build -d`. Не удаляйте том: для проверки нужен резерв `manual-bet-1` предыдущего этапа. Из корня репозитория выполните:

```sh
docker run --rm --network container:wallet-manual-wallet-bets-1 \
  -v "$PWD/contracts/proto:/protos:ro" fullstorydev/grpcurl:latest \
  -plaintext -import-path /protos -proto wallet/v1/wallet.proto \
  -d '{"betId":"manual-bet-1","playerId":"player-1"}' \
  localhost:9093 wallet.v1.WalletService/Capture
```

Ответ — `CAPTURED`. Повторите вызов: ответ не изменится. В Swagger проверьте `GET /api/v1/wallet`: `available: "7.00"`, `reserved: "0.00"`. Для отсутствующего или отклонённого резерва Capture возвращает gRPC `NotFound`; неверный идентификатор — `InvalidArgument`.

## Проверка освобождения резерва

Пересоберите сохранённый стенд: `docker compose -p wallet-manual up --build -d`. Из корня репозитория создайте резерв на `2.00`:

```sh
docker run --rm --network container:wallet-manual-wallet-bets-1 \
  -v "$PWD/contracts/proto:/protos:ro" fullstorydev/grpcurl:latest \
  -plaintext -import-path /protos -proto wallet/v1/wallet.proto \
  -d '{"betId":"manual-bet-2","playerId":"player-1","amountMinor":"200"}' \
  localhost:9093 wallet.v1.WalletService/Reserve
```

Ожидается `RESERVED`, баланс — `5.00` и `2.00`. Освободите резерв:

```sh
docker run --rm --network container:wallet-manual-wallet-bets-1 \
  -v "$PWD/contracts/proto:/protos:ro" fullstorydev/grpcurl:latest \
  -plaintext -import-path /protos -proto wallet/v1/wallet.proto \
  -d '{"betId":"manual-bet-2","playerId":"player-1"}' \
  localhost:9093 wallet.v1.WalletService/Release
```

Оба вызова Release возвращают `RELEASED`; баланс — `7.00` и `0.00`. Release для списанного `manual-bet-1` возвращает `ALREADY_CAPTURED`, а Capture для освобождённого `manual-bet-2` — `ALREADY_RELEASED`. Для отсутствующего или отклонённого резерва Release возвращает gRPC `NotFound`. По окончании можно остановить стенд командой `docker compose -p wallet-manual down`; том сохранится.

`GET /api/v1/wallet/operations` возвращает зачисления и окончательные списания
текущего игрока. Параметр `limit` принимает значения от 1 до 50 (по умолчанию
20). Для следующей страницы передайте `nextCursor` в `cursor`. Операции
упорядочены от новых к старым. Публичный ID и cursor — UUID; суммы передаются строками.
