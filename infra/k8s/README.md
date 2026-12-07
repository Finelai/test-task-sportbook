# Kubernetes-стенд

## Краткий порядок запуска

Инструкция создаёт отдельный кластер `sportsbook-local` и открывает web на
порту `18090`. Выполняйте шаги по порядку; команды и пояснения находятся в
одноимённых разделах ниже.

1. [Собрать образы приложения](#1-образы-приложения).
2. [Создать кластер и загрузить в него образы](#2-кластер).
3. [Настроить сертификат kubelet и установить Metrics Server](#3-сертификат-kubelet-и-metrics-server).
4. [Создать namespace и Secret](#4-namespace-и-secret).
5. [Проверить и применить сборку Kustomize](#5-сборка-и-запуск-приложения).
6. [Проверить приложение, ставку и SSE](#6-ручная-проверка-приложения).

Команды выполняются из корня репозитория и явно указывают контекст
`kind-sportsbook-local`. Если имя
нового кластера или порт заняты, выберите другие и последовательно замените их
в командах.

## Инструменты

Нужны работающий Docker, kind, kubectl и доступ в интернет для образов, сборки
приложений и загрузки закреплённых манифестов. Использовались версии:

| Инструмент | Версия |
| --- | --- |
| kind | v0.33.0 |
| Kubernetes | v1.37.0 |
| kubectl | v1.36.1 |
| Kustomize, встроенный в kubectl | v5.8.1 |
| Metrics Server | v0.9.1 |
| kubelet-csr-approver | v1.2.16 |

Образ узла закреплён с digest в `infra/k8s/kind.yaml`, Metrics Server — в
`infra/k8s/metrics-server/kustomization.yaml`, CSR approver — в его основе.

## 1. Образы приложения

Соберите четыре образа из корня репозитория:

```sh
docker build -f services/line/Dockerfile -t sportsbook-line:dev-1 .
docker build -f services/wallet/Dockerfile -t sportsbook-wallet:dev-1 .
docker build -f services/bets/Dockerfile -t sportsbook-bets:dev-1 .
docker build -f apps/web/Dockerfile -t sportsbook-web:dev-1 .
```

Теги соответствуют настройкам `infra/k8s/overlays/kind/kustomization.yaml`.

## 2. Кластер

```sh
kind create cluster --name sportsbook-local --config infra/k8s/kind.yaml --wait 120s
```

Ожидается готовый control-plane и контекст `kind-sportsbook-local`. Загрузите
четыре локальных образа в узел нового кластера:

```sh
kind load docker-image \
  sportsbook-line:dev-1 sportsbook-wallet:dev-1 \
  sportsbook-bets:dev-1 sportsbook-web:dev-1 \
  --name sportsbook-local
```

## 3. Сертификат kubelet и Metrics Server

Установите CSR approver и Metrics Server в созданный кластер:

```sh
bash infra/k8s/setup-observability.sh sportsbook-local
```

Скрипт рассчитан на одноузловой kind-кластер. Он определяет имя узла и подсети
сети `kind`, создаёт временный overlay с этими настройками, устанавливает
контроллер и Metrics Server и ожидает готовности их Deployment. Временные файлы
удаляются при завершении скрипта.

В `kind.yaml` включён `serverTLSBootstrap`: kubelet запрашивает серверный
сертификат, а CSR approver автоматически проверяет и одобряет подходящие CSR.
При необходимости проверьте состояние запросов и метрик:

```sh
kubectl --context kind-sportsbook-local get csr
kubectl --context kind-sportsbook-local top nodes
```

Серверный запрос ожидается в состоянии `Approved,Issued`.

## 4. Namespace и Secret

Создайте namespace и Secret:

```sh
kubectl --context kind-sportsbook-local apply -f infra/k8s/base/namespace.yaml
```

Подготовьте локальный файл `infra/k8s/.env.local.postgres` с локальными
паролями. Для примера ниже используйте:

```dotenv
POSTGRES_PASSWORD=local-postgres
LINE_DB_PASSWORD=local-line
WALLET_DB_PASSWORD=local-wallet
BETS_DB_PASSWORD=local-bets
BUILD_METRICS_DB_PASSWORD=local-build-metrics
GRAFANA_DB_PASSWORD=local-grafana
```

Создайте ещё три файла с адресами подключения:

`infra/k8s/.env.local.line`:

```dotenv
DATABASE_URL=postgres://line:local-line@postgres:5432/line?sslmode=disable
```

`infra/k8s/.env.local.wallet`:

```dotenv
DATABASE_URL=postgres://wallet:local-wallet@postgres:5432/wallet?sslmode=disable
```

`infra/k8s/.env.local.bets`:

```dotenv
DATABASE_URL=postgres://bets:local-bets@postgres:5432/bets?sslmode=disable
```

Здесь приведены примеры локальных паролей; не используйте их в рабочем окружении. При выборе других
паролей значения в URL должны соответствовать паролям ролей в файле PostgreSQL;
специальные символы в пароле URL нужно кодировать через percent-encoding.
Роли создаются при инициализации пустого каталога PostgreSQL: последующее
изменение файла Secret само по себе не меняет пароли существующих ролей.

Создайте четыре Secret в новом кластере:

```sh
kubectl --context kind-sportsbook-local -n sportsbook create secret generic postgres-credentials \
  --from-env-file=infra/k8s/.env.local.postgres

for service in line wallet bets; do
  kubectl --context kind-sportsbook-local -n sportsbook create secret generic "${service}-database" \
    --from-env-file="infra/k8s/.env.local.${service}"
done
```

## 5. Сборка и запуск приложения

Сначала выполните проверку сервером:

```sh
kubectl --context kind-sportsbook-local apply --dry-run=server -k infra/k8s/overlays/kind
```

Примените сборку:

```sh
kubectl --context kind-sportsbook-local apply -k infra/k8s/overlays/kind
```

Проверьте готовность:

```sh
kubectl --context kind-sportsbook-local -n sportsbook get pods,pvc
kubectl --context kind-sportsbook-local -n sportsbook rollout status statefulset/postgres --timeout=180s
kubectl --context kind-sportsbook-local -n sportsbook rollout status deployment/line-bets --timeout=180s
kubectl --context kind-sportsbook-local -n sportsbook rollout status deployment/wallet-bets --timeout=180s
kubectl --context kind-sportsbook-local -n sportsbook rollout status deployment/bets --timeout=180s
kubectl --context kind-sportsbook-local -n sportsbook rollout status deployment/web --timeout=180s
kubectl --context kind-sportsbook-local -n sportsbook rollout status deployment/swagger-ui --timeout=180s
```

Ожидаются шесть готовых Pod и PVC `postgres-data-postgres-0` в состоянии
`Bound`. При первом запуске сервисы могут перезапуститься, пока PostgreSQL
инициализирует пустой том. Если они не восстановились, изучите их логи и события.

## 6. Ручная проверка приложения

Оставьте эту команду работающей в отдельном терминале:

```sh
kubectl --context kind-sportsbook-local -n sportsbook port-forward --address 127.0.0.1 service/web 18090:8080
```

Откройте SPA на `http://127.0.0.1:18090/` и Swagger UI на
`http://127.0.0.1:18090/docs/`. В Swagger используйте **Try it out → Execute**:

1. В `GET /api/v1/line` получите `200` и найдите открытый матч и исход.
2. В `GET /api/v1/wallet` запишите начальный баланс `B` и резерв.
3. В `POST /api/v1/wallet/credits` передайте новый `Idempotency-Key` и тело
   `{"amount":"10.00"}`. Ожидается `201`.
4. В `POST /api/v1/line/offers` передайте `matchId` и `outcome` выбранного
   открытого матча. Возьмите фактические `offerId` и `odds` из ответа.
5. Сразу отправьте `POST /api/v1/bets` с новым `Idempotency-Key` и телом
   `{"offerId":"<offerId>","odds":"<odds>","amount":"3.00"}`,
   подставив значения из предложения. Ожидается `202` и `betId`.
6. В `GET /api/v1/bets/{betId}` дождитесь статуса `accepted`. Если предложение
   истекло или рынок изменился, получите новое. Если запрос уже вернул `betId`,
   сначала проверьте его статус, прежде чем повторять ставку.
7. При отсутствии других операций проверьте в `GET /api/v1/wallet` баланс
   `B + 7.00` и возврат резерва к начальному значению. Проверьте ставку в SPA.

В другом терминале проверьте SSE:

```sh
curl -N http://127.0.0.1:18090/api/v1/line/events
```

Ожидаются событие `snapshot` и последующие `match_updated`. Остановите `curl`
и port-forward сочетанием Ctrl+C после проверки.
