[![img](https://img.shields.io/badge/Lifecycle-Experimental-339999)](https://github.com/bcgov/repomountie/blob/master/doc/lifecycle-badges.md)
[![Merge](https://github.com/bcgov/nr-mals/actions/workflows/merge.yml/badge.svg)](https://github.com/bcgov/nr-mals/actions/workflows/merge.yml)

# MALS: Ministry of Agriculture Licencing System

MALS is the single licensing application for BC's Animal Industry Branch. It replaced several separate licensing applications. Ministry staff use it to manage licences, sites, inspections and dairy test results for apiaries, dairy farms, game and fur farms, livestock dealers, slaughterhouses and more, and to generate certificates, renewal notices and reports.


## Contents

- [Environments](#environments)
- [Architecture](#architecture)
- [Database](#database)
- [Backups and notifications](#backups-and-notifications)
- [Deployment (CI/CD)](#deployment-cicd)
- [Local development](#local-development)
- [Testing](#testing)
- [Repository layout](#repository-layout)
- [Contributing, security and licence](#contributing-security-and-licence)

## Environments

MALS runs on the BC Government **OpenShift Silver** cluster, in the `30245e` project set.

| Environment | Namespace | URL |
|---|---|---|
| Production | `30245e-prod` | https://nr-mals-prod-frontend.apps.silver.devops.gov.bc.ca |
| Test | `30245e-test` | https://nr-mals-test-frontend.apps.silver.devops.gov.bc.ca |
| Dev (per pull request) | `30245e-dev` | `https://nr-mals-<PR number>-frontend.apps.silver.devops.gov.bc.ca` |

Dev has no permanent app deployment. Each open pull request gets its own deployment, and the PR shows its link. The backend API is served under `/api` on the same host as the frontend.

## Architecture

```mermaid
flowchart LR
  user[Ministry staff] -->|HTTPS| fe[Frontend<br/>React + Caddy]
  fe -->|/api| be[Backend<br/>Node.js + Express]
  fe -.->|sign-in| sso[BC Gov SSO<br/>Keycloak]
  be --> db[(PostgreSQL 14<br/>Spilo HA cluster)]
  be --> cdogs[CDOGS<br/>document generation]
  db -->|wal-g| s3[(NRS object storage<br/>backups)]
  cron[Backup notification<br/>CronJob] --> s3
  cron --> notify[BC Notify<br/>email]
```

| Component | Technology |
|---|---|
| Frontend | React (Create React App), Redux Toolkit, React Bootstrap with the BC Gov theme; served by Caddy |
| Backend | Node.js 22, Express, Prisma ORM |
| Database | PostgreSQL 14 on a [Spilo](https://github.com/zalando/spilo) (Patroni) high-availability cluster: 3 pods in prod, 2 in dev and test |
| Authentication | BC Gov SSO (Keycloak, `standard` realm via `loginproxy.gov.bc.ca`); access is controlled by MALS user roles |
| Documents | [CDOGS](https://bcgov.github.io/common-service-showcase/services/cdogs.html) (Common Document Generation Service) renders certificates, notices and reports from the templates in `backend/src/static/templates` |
| Backup alerts | [BC Notify](https://notify.digital.gov.bc.ca) sends the nightly backup result by email |
| Hosting | OpenShift Silver; container images in GitHub Container Registry (`ghcr.io/bcgov/nr-mals/*`) |

## Database

- **Engine:** PostgreSQL 14 on a Spilo cluster, deployed with the Helm chart in [spilo-db/openshift](spilo-db/openshift). The StatefulSet in each environment is `mals-<env>-spilo`.
- **Schema:** the app's tables and views are in the `mals_app` schema of the `mals` database. The backend connects as `app_proxy_user` through `DATABASE_URL`.
- **Data access:** the backend uses Prisma (`backend/prisma/schema.prisma`). Run `npx prisma generate` after any database change.
- **Schema changes:** release scripts are in [spilo-db/db-scripts/releases](spilo-db/db-scripts/releases) and are applied manually. There is no migration tool.

See [spilo-db/README.md](spilo-db/README.md) for cluster details and the history of the migration from the older Patroni cluster.

## Backups and notifications

- **Backups:** Spilo uses wal-g to archive write-ahead logs continuously and take a **daily base backup** to NRS object storage (S3). This allows point-in-time recovery.

  | Environment | Base backup | Base backups retained |
  |---|---|---|
  | prod | 1:00 am PST (09:00 UTC) | 15 |
  | test | 1:00 am PST (09:00 UTC) | 5 |
  | dev | 9:45 am PST (17:45 UTC) | 5 |

- **Notifications:** a CronJob, `mals-backup-notify`, checks the backups 30 minutes after each base backup and emails the result through BC Notify on every run:
  - **succeeded:** a base backup finished within the last 2 hours.
  - **FAILED:** there is no recent backup, or the backups could not be read.
- **Recipients, API key and template ID:** all three are in the `mals-backup-notify` secret in each namespace. Changing them takes effect on the next run, with no redeploy.
- **More detail:** the chart, email template and full operating instructions are in [spilo-db/backup-notify](spilo-db/backup-notify) and [spilo-db/README.md](spilo-db/README.md#database-backups).

## Deployment (CI/CD)

GitHub Actions builds and deploys the app with Helm ([charts/app](charts/app)):

| Workflow | Trigger | What it does |
|---|---|---|
| **PR** | Pull request opened or updated | Builds the frontend and backend images, deploys a PR environment in dev, runs tests |
| **Merge** | Merge to `master` | Deploys to **test** (approval required) → runs tests → deploys to **prod** (approval required) → tags the images as `prod` |
| **Scheduled** | Saturdays | Removes stale PR deployments, runs SchemaSpy and ZAP security scans |

The Merge workflow's test and prod deploy jobs also deploy the backup notification CronJob, so one approval covers both. The Spilo database chart itself is deployed manually with Helm (see [spilo-db/README.md](spilo-db/README.md)).

## Local development

Prerequisites: Node.js 22, Docker, and the [OpenShift CLI](https://docs.openshift.com/container-platform/latest/cli_reference/openshift_cli/getting-started-cli.html) (`oc`) with access to the `30245e` namespaces.

1. Port-forward a dev or test database to your machine (see [backend/readme.md](backend/readme.md)):
   ```sh
   oc port-forward <spilo pod> 5436:5432 -n 30245e-dev
   ```
2. Create `backend/.env` with:
   - `DATABASE_URL`, pointing at the port-forwarded database
   - Keycloak: `KEYCLOAK_CLIENT_ID`, `KEYCLOAK_SECRET`
   - CDOGS: `CDOGS_URL`, `CDOGS_OAUTH_URL`, `CDOGS_CLIENT_ID`, `CDOGS_SECRET`
   - `ENVIRONMENT_LABEL`

   Ask the team for the values.
3. Start the app:
   ```sh
   docker compose up
   ```
   The frontend runs on http://localhost:3000 and the backend on http://localhost:3001.

See [HOWTO.md](HOWTO.md) for how-to guides, such as passing runtime configuration to the frontend.

## Testing

| Suite | Location | Command |
|---|---|---|
| Backend unit tests | `backend` | `npm test` (Vitest) |
| Frontend unit tests | `frontend` | `npm test` |
| End-to-end | `frontend/e2e` | Playwright |
| Integration | `tests/integration` | Run by the Merge workflow |
| Load | `tests/load` | k6, run by the Merge workflow |

## Repository layout

```
backend/        Node.js/Express API, Prisma schema, CDOGS document templates
frontend/       React single-page app, served by Caddy
charts/app/     Helm chart for the frontend and backend
spilo-db/       Database: Spilo Helm chart (openshift/), release SQL scripts (db-scripts/),
                backup notification chart (backup-notify/)
patroni-db/     Legacy Patroni database and pg_dump backup templates (retired)
tests/          Integration and load tests
docs/           Architecture decision records
.github/        GitHub Actions workflows
```

## Contributing, security and licence

- Contributing: see [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).
- Security issues: see [SECURITY.md](SECURITY.md).
- Licence: [Apache License 2.0](LICENSE).
