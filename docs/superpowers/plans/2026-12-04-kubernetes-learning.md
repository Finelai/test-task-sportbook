# Практический план обучения Kubernetes на mini-sportsbook

**Результат** — ты разворачиваешь проект с чистого клона, проверяешь ставку через SPA и Swagger, восстанавливаешь работу после сбоя и показываешь, где наблюдать состояние приложения и кластера.

**Ветка** — `feat/k8s-learning` от локального `master` (`7a6a139`). Scope коммитов — `k8s`, например `feat(k8s): deploy line service`.

**Как занимаемся** — по одной новой задаче за этап. Я показываю механизм и даю команды с ожидаемым результатом. Ты применяешь их руками, сверяешь вывод и объясняешь, какой объект Kubernetes обеспечил результат. Я проверяю изменения точечно. После твоей ручной приёмки переходим дальше. Каждый коммит делаем после отдельного явного согласия.

## Стенд и инструменты

- Локальный одноузловой кластер `kind` с Docker, имя `sportsbook`, контекст `kind-sportsbook`, namespace `sportsbook`. Узел kind работает в контейнере. Можно загрузить четыре собственных образа через `kind load docker-image` и обойтись без реестра. Зафиксируем рабочие версии kind, kubectl и образа узла после первого запуска. [Документация kind](https://kind.sigs.k8s.io/docs/user/quick-start/)
- Сначала обычные YAML-манифесты и `kubectl`. Kustomize добавим после сквозного запуска, когда станет понятно, какие настройки нужны локальному стенду. Helm пригодится при упаковке для нескольких окружений, а внешний шлюз и TLS — при публикации. Эти темы оставим для отдельного продолжения. [Документация Kustomize](https://kubernetes.io/docs/tasks/manage-kubernetes-objects/kustomization/)
- Docker Compose остаётся самостоятельным способом запуска. Для Kubernetes создаём отдельный том и учебные пароли, используем другие порты на хосте. Команды с kubectl явно указывают учебный контекст, а команды для приложения также указывают namespace.

## Что переносим из Compose

| Компонент | Ресурсы Kubernetes и чему они учат |
| --- | --- |
| PostgreSQL | StatefulSet, PVC, headless Service для StatefulSet и ClusterIP Service `postgres:5432` для приложений. Учимся отделять жизненный цикл Pod от данных. |
| Line, Wallet, Bets | Deployment на сервис. Сохраняем имена `line-bets`, `wallet-bets` и `bets` для Service. Line использует HTTP 8081 и gRPC 9092, Wallet — HTTP 8082 и gRPC 9093, Bets — HTTP 8083. |
| SPA/Nginx и Swagger UI | Два Deployment и два ClusterIP Service. На хосте открываем только web через port-forward на `127.0.0.1:18080`. Nginx маршрутизирует SPA, Swagger, API и SSE. |
| Prometheus и Grafana | Дополнительный этап после сквозной проверки. Переиспользуем имеющиеся метрики и панели сервисов. |

## Этап 1. Создать кластер и научиться читать его состояние

- [ ] Проверить `docker info`, `kubectl version --client` и `kind version`. Если kind отсутствует, установить его. Создать кластер командой `kind create cluster --name sportsbook --wait 120s`.
- [ ] Создать `infra/k8s/namespace.yaml` и применить его через `kubectl --context kind-sportsbook apply -f infra/k8s/namespace.yaml`. Посмотреть `get nodes`, `get pods -A` и `describe node`. Разобрать, где живут control plane, CoreDNS и workloads.
- [ ] **Ручная приёмка.** Узел `Ready`, CoreDNS готов, namespace `sportsbook` существует. Покажи, как перед применением манифеста убедиться, что команда обращается к учебному кластеру.

## Этап 2. Запустить PostgreSQL с постоянным томом

- [ ] В `infra/k8s/postgres.yaml` описать один StatefulSet, PVC и оба Service. Взять версию PostgreSQL из `compose.yaml`. Подключить существующий `infra/postgres/init.sh` и оба SQL-файла через ConfigMap, сохранив пути, на которые ссылается скрипт. Создать учебный Secret из локальных значений и брать из него пароли. Сохранить в Git команды создания Secret, значения хранить локально.
- [ ] Настроить readiness PostgreSQL по TCP, чтобы временный сервер инициализации из контейнерного entrypoint не считался готовым для сервисов. Через `psql` проверить результат bootstrap. Разобрать, что init-скрипты запускаются при создании пустого каталога данных, а Go-сервисы применяют свои миграции при старте.
- [ ] **Ручная приёмка.** Убедись, что PVC `Bound` и что созданы БД `line`, `wallet` и `bets` с отдельными ролями. Запиши контрольную строку в отдельной учебной таблице, удали Pod `postgres-0`, дождись готовности нового Pod и прочитай ту же строку. Сравни UID Pod и имя PVC до и после.

## Этап 3. Развернуть Line и получить поток обновлений

- [ ] Собрать образ из `services/line/Dockerfile` с тегом `sportsbook-line:dev-1`, загрузить его через `kind load docker-image sportsbook-line:dev-1 --name sportsbook`. В `infra/k8s/line.yaml` описать Deployment, ClusterIP Service и ConfigMap с настройками Line. DSN взять из Secret. Использовать `imagePullPolicy: IfNotPresent` и новые теги для новых сборок.
- [ ] Настроить startup и liveness по `/healthz`, readiness по `/readyz`. Показать различие между запущенным процессом и готовностью обслуживать запросы. Начать с одной реплики, поскольку запуск Line поднимает генераторы событий.
- [ ] **Ручная приёмка.** После `rollout status deployment/line-bets` проверь, что у Service есть готовый EndpointSlice. Выполни `kubectl --context kind-sportsbook -n sportsbook port-forward svc/line-bets 18081:8081`, затем `curl -N http://127.0.0.1:18081/api/v1/line/events`. Ожидаются `snapshot` и последующие `match_updated`. После пересоздания Pod запусти port-forward заново и убедись, что новое подключение снова начинается со `snapshot`.

## Этап 4. Подключить Wallet по gRPC

- [ ] Собрать и загрузить `sportsbook-wallet:dev-1`. В `infra/k8s/wallet.yaml` описать Deployment с теми же типами проверок и Service `wallet-bets` с именованными портами HTTP и gRPC. Разобрать, как DNS-имя Service указывает на готовые Pod и чем отличаются `port` и `targetPort`.
- [ ] **Ручная приёмка.** Выполни `kubectl --context kind-sportsbook -n sportsbook port-forward svc/wallet-bets 19093:9093`. Проверь `Reserve` на отдельном игроке без пополнения. Ожидается ответ `INSUFFICIENT_FUNDS` от Wallet. Контракт передаём в grpcurl из репозитория.

```sh
grpcurl -plaintext -import-path contracts/proto -proto wallet/v1/wallet.proto \
  -d '{"betId":"00000000-0000-4000-8000-000000000001","playerId":"k8s-no-funds","amountMinor":"100"}' \
  127.0.0.1:19093 wallet.v1.WalletService/Reserve
```

## Этап 5. Запустить Bets со связями внутри кластера

- [ ] Собрать и загрузить `sportsbook-bets:dev-1`. В `infra/k8s/bets.yaml` задать HTTP-порт 8083, проверки состояния, DSN из Secret и адреса зависимостей `line-bets:9092` и `wallet-bets:9093`. Показать, как проверить имена и порты из временного Pod и почему готовность Bets через `/readyz` сама по себе ещё не подтверждает сквозной вызов Wallet.
- [ ] **Ручная приёмка.** Deployment Bets готов, его Service имеет EndpointSlice, из учебного namespace разрешаются имена Line и Wallet и доступны их gRPC-порты. В логах Bets нет ошибок его собственной миграции. Работу цепочки gRPC проверим ставкой после подключения Swagger.

## Этап 6. Подключить Nginx и Swagger UI

- [ ] В `infra/k8s/web.yaml` и `infra/k8s/swagger-ui.yaml` развернуть существующие образы. В `infra/k8s/nginx.conf` адаптировать маршруты из `infra/nginx/app.conf`. Использовать статические ссылки на ClusterIP Service вместо DNS-резолвера Docker `127.0.0.11`. Подключить конфигурацию и `contracts/openapi/v1.yaml` через ConfigMap. Сохранить SPA fallback, проксирование Swagger и отключённую буферизацию SSE.
- [ ] **Ручная приёмка.** Запусти `kubectl --context kind-sportsbook -n sportsbook port-forward svc/web 18080:8080`. Открой SPA и `http://127.0.0.1:18080/docs/`. Выполни в Swagger **Try it out → Execute** для `GET /api/v1/line` и получи `200` с матчами. Повтори `curl -N` из этапа 3 через `http://127.0.0.1:18080/api/v1/line/events` и проверь поступление событий по мере обновления линии.

## Этап 7. Провести ставку через все сервисы и проверить сохранность данных

- [ ] В Swagger запиши начальный баланс `B` из `GET /api/v1/wallet`, затем пополни кошелёк на `10.00` через `POST /api/v1/wallet/credits` с новым `Idempotency-Key`. В `GET /api/v1/line` найди открытый матч и его исход. Вызови `POST /api/v1/line/offers` с его `matchId` и `outcome`.
- [ ] Сразу используй фактические `offerId` и `odds` из ответа для `POST /api/v1/bets` с суммой `3.00` и новым ключом идемпотентности. Ожидается `202` и `betId`. В `GET /api/v1/bets/{betId}` дождись `accepted`. При истёкшем предложении или движении рынка возьми свежее предложение. Если первый запрос уже вернул `betId`, сначала выясни его статус.
- [ ] **Ручная приёмка.** При отсутствии других операций баланс равен `B + 7.00`, резерв возвращается к начальному значению. Повтор исходного запроса ставки с тем же ключом и телом возвращает тот же `betId`; второго списания нет. Пересоздай Pod Bets, Wallet и PostgreSQL по одному, дождись готовности и проверь ту же ставку и баланс. Убедись, что ставка отображается и в SPA.

## Этап 8. Отладить неудачное обновление и выполнить откат

- [ ] Добавить начальные CPU/memory requests и limits на основе пробного запуска. На stateless Swagger UI проверить штатное обновление и масштабирование до двух реплик, затем вернуть одну. Сравнить состояние Deployment, ReplicaSet, Pod и EndpointSlice.
- [ ] Запустить учебный rollout Swagger UI с заведомо отсутствующим тегом. Найти причину по `kubectl describe pod`, событиям и `rollout status --timeout=30s`. Выполнить `rollout undo deployment/swagger-ui`. Для сравнения на Wallet временно подставить ошибочный адрес БД в настройку учебного Deployment и посмотреть `logs --previous` у аварийного Pod, затем восстановить версию из манифеста. Пароли и данные PostgreSQL для упражнения сохраняются.
- [ ] **Ручная приёмка.** По выводу команд объясни разницу между `ImagePullBackOff` и `CrashLoopBackOff`. После восстановления Swagger и Wallet готовы. Повтори чтение баланса через Swagger.

## Этап 9. Собрать воспроизводимый запуск через Kustomize

- [ ] Собрать ранее применявшиеся ресурсы в `infra/k8s/kustomization.yaml`, runtime-конфигурацию и OpenAPI подключить через `configMapGenerator`. В `infra/k8s/overlays/kind/kustomization.yaml` описать локальные теги образов и отдельные настройки стенда. Оставить создание Secret явным шагом и описать полный запуск в `infra/k8s/README.md`.
- [ ] Проверить `kubectl kustomize infra/k8s/overlays/kind`, затем выполнить server-side dry run после создания namespace. Разобрать, какие именно имена ConfigMap сгенерировались, где появились ссылки на них и как изменение конфигурации инициирует замену Pod.
- [ ] **Ручная приёмка.** Повтори установку по README в новом учебном кластере с отдельным именем, контекстом и портом port-forward. Проверь готовность ресурсов, SSE и одну ставку. Порядок запуска должен работать и при создании пустого PVC. Сохранность данных проверим отдельными тестами в конце обучения.

## Этап 10. Добавить наблюдаемость

- [ ] Развернуть Prometheus и Grafana поверх готового стенда через отдельный набор манифестов. Взять адреса целей и панели сервисов из `infra/prometheus` и `infra/grafana`. На этом этапе достаточно метрик приложения из Prometheus; импорт отчётов сборки и качества остаётся отдельной задачей.
- [ ] **Ручная приёмка.** Через port-forward открой Grafana, проверь `up` для Line, Wallet и Bets. Создай ставку или вызови API и найди изменение соответствующего HTTP/gRPC-счётчика на панели после очередного сбора. Покажи, где ты будешь искать причину проблемы: события и логи Pod для сбоя запуска, метрики приложения для ошибок при обработке запросов.

## Итоговое упражнение

Самостоятельно повтори три действия по документации: запусти стенд из чистого клона, проведи ставку и восстанови Swagger после проблемного rollout. Для самопроверки объясни путь HTTP и SSE от браузера, путь gRPC от Bets к Line и Wallet, разницу между readiness и liveness и причину сохранения баланса после пересоздания PostgreSQL. [Документация проверок состояния](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/) · [Документация StatefulSet](https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/)
