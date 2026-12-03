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

# The job reads this secret on every run; it is created manually (see spilo-db/README.md).
# Check the keys exist (names only - values are never read) so a missing key fails
# the deploy instead of every nightly run.
KEYS=$(oc get secret mals-backup-notify -n "${NAMESPACE}" -o go-template='{{range $k, $v := .data}}{{$k}} {{end}}') \
  || { echo "Secret mals-backup-notify is missing in ${NAMESPACE}; create it first"; exit 1; }
for KEY in NOTIFY_API_KEY NOTIFY_RECIPIENTS NOTIFY_TEMPLATE_ID; do
  if [[ " ${KEYS} " != *" ${KEY} "* ]]; then
    echo "Secret mals-backup-notify in ${NAMESPACE} has no ${KEY} key; add it first"
    exit 1
  fi
done

helm upgrade --install mals-backup-notify . \
  --namespace "${NAMESPACE}" \
  --values "values-${TARGET}.yaml" \
  --wait --timeout 5m

helm history mals-backup-notify --namespace "${NAMESPACE}" --max 3
