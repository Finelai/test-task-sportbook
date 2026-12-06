# Учебный Kubernetes-стенд

Перед созданием PostgreSQL подготовьте локальный файл
`infra/k8s/.env.postgres` с ключами:

```dotenv
POSTGRES_PASSWORD=
LINE_DB_PASSWORD=
WALLET_DB_PASSWORD=
BETS_DB_PASSWORD=
BUILD_METRICS_DB_PASSWORD=
GRAFANA_DB_PASSWORD=
```

Заполните значения учебными паролями. Файл `.env.postgres` игнорируется Git.

Создайте ConfigMap и Secret в заранее созданном namespace `sportsbook`:

```sh
kubectl --context kind-sportsbook -n sportsbook create configmap postgres-init \
  --from-file=10-sportsbook.sh=infra/postgres/init.sh \
  --from-file=002-build-metrics.sql=infra/postgres/002_build_metrics.sql \
  --from-file=003-test-quality.sql=infra/postgres/003_test_quality.sql

kubectl --context kind-sportsbook -n sportsbook create secret generic postgres-credentials \
  --from-env-file=infra/k8s/.env.postgres
```

Команды выполняются из корня репозитория.
