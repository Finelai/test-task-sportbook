# Учебный Kubernetes-стенд

## Проверенные версии инструментов

| Инструмент | Версия |
| --- | --- |
| kind | v0.33.0 |
| Kubernetes | v1.37.0 |
| kubectl | v1.36.1 |
| Kustomize, встроенный в kubectl | v5.8.1 |
| Metrics Server | v0.9.1 |
| kubelet-csr-approver | v1.2.16 |

Образ узла Kubernetes закреплён с digest в `infra/k8s/kind.yaml`.
Манифест Metrics Server закреплён по версии в
`infra/k8s/metrics-server/kustomization.yaml`.

## Создание кластера и Metrics Server

Команды выполняются из корня репозитория. Они создают кластер `sportsbook`;
создание кластера меняет текущий контекст kubectl. Для кластера с другим
именем нужно отдельно адаптировать имя узла в overlay CSR approver.

```sh
kind create cluster --name sportsbook --config infra/k8s/kind.yaml --wait 120s
```

Overlay CSR approver рассчитан на узел `sportsbook-control-plane` и подсети
`172.20.0.0/16,fc00:f853:ccd:e793::/64`. Перед установкой сравните их с
текущими адресами узла и подсетями сети Docker `kind`; при отличиях скорректируйте
`infra/k8s/csr-approver/overlays/kind/kustomization.yaml`:

```sh
kubectl --context kind-sportsbook get csr
kubectl --context kind-sportsbook get node sportsbook-control-plane -o jsonpath='{.status.addresses}'
docker network inspect kind --format '{{range .IPAM.Config}}{{println .Subnet}}{{end}}'
```

Установите контроллер, который проверяет и автоматически одобряет подходящие
серверные CSR kubelet, и проверьте его готовность:

```sh
kubectl --context kind-sportsbook apply -k infra/k8s/csr-approver/overlays/kind
kubectl --context kind-sportsbook -n kube-system rollout status deployment/kubelet-csr-approver --timeout=90s
kubectl --context kind-sportsbook get csr
```

Подходящий серверный запрос ожидается в состоянии `Approved,Issued`. Контроллер
использует DNS и заданные ограничения; они не заменяют независимую проверку
принадлежности адресов в рабочем окружении. Полная ротация серверного сертификата
kubelet и ротация CA в этом сценарии пока не проверены.

Установите Metrics Server и проверьте его работу:

```sh
kubectl --context kind-sportsbook apply -k infra/k8s/metrics-server
kubectl --context kind-sportsbook -n kube-system rollout status deployment/metrics-server --timeout=90s
kubectl --context kind-sportsbook top nodes
```

## PostgreSQL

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
