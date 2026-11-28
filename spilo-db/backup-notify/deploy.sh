#!/usr/bin/env bash
# Deploys the backup notification CronJob to the current OpenShift project.
# Used by the GitHub Actions deployer (.github/workflows/.deployer.yml) and for
# manual deploys. Usage: deploy.sh dev|test|prod
set -euo pipefail

TARGET=${1:?usage: deploy.sh dev|test|prod}
cd "$(dirname "$0")"

# Refuse to deploy one environment's values into another namespace
NAMESPACE=$(oc project -q)
if [[ "${NAMESPACE}" != *-${TARGET} ]]; then
  echo "Namespace ${NAMESPACE} does not match target ${TARGET}; aborting"
  exit 1
fi

# The job reads this secret on every run; it is created manually (see spilo-db/README.md)
oc get secret mals-backup-notify -n "${NAMESPACE}" -o name >/dev/null \
  || { echo "Secret mals-backup-notify is missing in ${NAMESPACE}; create it first"; exit 1; }

helm upgrade --install mals-backup-notify . \
  --namespace "${NAMESPACE}" \
  --values "values-${TARGET}.yaml" \
  --wait --timeout 5m

helm history mals-backup-notify --namespace "${NAMESPACE}" --max 3
