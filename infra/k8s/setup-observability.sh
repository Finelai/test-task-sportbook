#!/usr/bin/env bash

# Останавливаемся при ошибке, незаданной переменной или ошибке в конвейере.
set -euo pipefail

if [ "$#" -ne 1 ]; then
  printf 'Использование: %s <имя-kind-кластера>\n' "$0" >&2
  exit 1
fi

cluster_name="$1"
context="kind-${cluster_name}"
node_name=$(kind get nodes --name "$cluster_name")

# Учебная конфигурация рассчитана на кластер с одним узлом.
if [ -z "$node_name" ] || [[ "$node_name" == *$'\n'* ]]; then
  printf 'Кластер %s должен существовать и содержать один узел\n' "$cluster_name" >&2
  exit 1
fi

# Получаем подсети Docker-сети kind для настроек CSR approver.
network_subnets=$(docker network inspect kind \
  --format '{{range .IPAM.Config}}{{println .Subnet}}{{end}}' |
  sed '/^$/d' |
  paste -sd ',' -)

# Готовим временный overlay, не изменяя настройки основного кластера.
script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
work_dir=$(mktemp -d "${TMPDIR:-/tmp/}sportsbook-csr.XXXXXX")

cleanup() {
  rm -rf "$work_dir"
}
trap cleanup EXIT

cp -R "$script_dir/csr-approver/base" "$work_dir/base"

cat > "$work_dir/kustomization.yaml" <<EOF
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization

resources:
  - base

patches:
  - target:
      group: apps
      version: v1
      kind: Deployment
      name: kubelet-csr-approver
      namespace: kube-system
    patch: |-
      apiVersion: apps/v1
      kind: Deployment
      metadata:
        name: kubelet-csr-approver
        namespace: kube-system
      spec:
        template:
          spec:
            containers:
              - name: kubelet-csr-approver
                env:
                  - name: PROVIDER_REGEX
                    value: '^${node_name}$'
                  - name: PROVIDER_IP_PREFIXES
                    value: '${network_subnets}'
EOF

# Устанавливаем approver и ждём готовности его контроллера.
printf 'Установка CSR approver в кластер %s\n' "$cluster_name"
kubectl kustomize "$work_dir" > "$work_dir/csr-approver.yaml"
kubectl --context "$context" apply -f "$work_dir/csr-approver.yaml"
kubectl --context "$context" -n kube-system \
  rollout status deployment/kubelet-csr-approver --timeout=90s

# Устанавливаем Metrics Server из закреплённой конфигурации.
printf 'Установка Metrics Server в кластер %s\n' "$cluster_name"
kubectl --context "$context" apply -k "$script_dir/metrics-server"
kubectl --context "$context" -n kube-system \
  rollout status deployment/metrics-server --timeout=90s

printf 'Готово: кластер %s, узел %s\n' "$cluster_name" "$node_name"
