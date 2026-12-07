#!/usr/bin/env bash
# Reference provisioning for ONE environment of ONE project on GCP.
# Prints the gcloud commands by default (dry run). Review, adapt in an ADR,
# then run with APPLY=1. Never commit generated keys; prefer Workload Identity
# Federation for CI instead of service-account keys.
#
#   PROJECT_ID=my-gcp-project SERVICE=acme-portal ENV=staging REGION=asia-southeast1 \
#     ./infrastructure/provision/gcp-bootstrap.sh
set -euo pipefail

: "${PROJECT_ID:?PROJECT_ID required}" "${SERVICE:?SERVICE required}" "${ENV:?ENV required (staging|production)}"
REGION="${REGION:-asia-southeast1}"
AR_REPO="${AR_REPO:-apps}"
SQL_INSTANCE="${SQL_INSTANCE:-${SERVICE}-${ENV}-pg}"

run() { if [[ "${APPLY:-0}" == "1" ]]; then echo "+ $*"; "$@"; else echo "[dry-run] $*"; fi; }

run gcloud services enable run.googleapis.com sqladmin.googleapis.com secretmanager.googleapis.com \
  artifactregistry.googleapis.com cloudbuild.googleapis.com --project "$PROJECT_ID"

run gcloud artifacts repositories create "$AR_REPO" --repository-format=docker \
  --location "$REGION" --project "$PROJECT_ID"

# Separate identities per workload and environment (least privilege).
for sa in api migrate web; do
  run gcloud iam service-accounts create "${SERVICE}-${sa}-${ENV}" --project "$PROJECT_ID" \
    --display-name "${SERVICE} ${sa} (${ENV})"
  [[ "$sa" == "web" ]] && continue  # static frontend needs no DB or secrets
  run gcloud projects add-iam-policy-binding "$PROJECT_ID" \
    --member "serviceAccount:${SERVICE}-${sa}-${ENV}@${PROJECT_ID}.iam.gserviceaccount.com" \
    --role roles/cloudsql.client
done

run gcloud sql instances create "$SQL_INSTANCE" --database-version POSTGRES_17 --region "$REGION" \
  --tier db-custom-1-3840 --backup --enable-point-in-time-recovery --project "$PROJECT_ID"
run gcloud sql databases create app --instance "$SQL_INSTANCE" --project "$PROJECT_ID"

# Secrets are created empty here; values are added by an operator, never committed.
for secret in database-url database-url-migrate session-secret smtp-password; do
  run gcloud secrets create "${SERVICE}-${ENV}-${secret}" --replication-policy automatic --project "$PROJECT_ID"
done
# Each workload may read only the secrets it uses.
grant() { run gcloud secrets add-iam-policy-binding "${SERVICE}-${ENV}-$1" --project "$PROJECT_ID" \
  --member "serviceAccount:${SERVICE}-$2-${ENV}@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role roles/secretmanager.secretAccessor; }
for secret in database-url session-secret smtp-password; do grant "$secret" api; done
for secret in database-url-migrate session-secret; do grant "$secret" migrate; done

echo "Next: create DB users (app = DML only, migrate = DDL), add secret versions,"
echo "configure the HTTPS load balancer (/api -> api service, / -> web service). See docs/deployment.md."
