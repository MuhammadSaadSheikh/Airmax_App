# Deploying AIRMAX on one VPS

Everything runs with Docker Compose from `deploy/`: the API, the admin web,
PostgreSQL, Redis and Caddy (automatic HTTPS). Only Caddy is exposed.

```
internet ─▶ Caddy :443 ─┬─ api.<DOMAIN>   ─▶ api:4000 ─┬─ postgres (TLS)
                        └─ admin.<DOMAIN> ─▶ admin:3000 └─ redis (TLS)
```

Postgres and Redis use TLS even on the private network, because the API
refuses unencrypted database and cache links in production. A private CA for
them is generated on first start (`deploy/scripts/make-certs.sh`) and kept in
the `tls` volume.

## What you need

- A VPS with Ubuntu 24.04, 2 vCPU, 4 GB RAM, 40 GB disk (Hetzner CX22 or
  DigitalOcean 4 GB are enough to start).
- A domain. Create two DNS **A records** pointing at the VPS IP:
  `api.<DOMAIN>` and `admin.<DOMAIN>`.

## First deployment

```bash
# 1. On the VPS: install Docker
curl -fsSL https://get.docker.com | sh

# 2. Get the code
git clone https://github.com/MuhammadSaadSheikh/Airmax_App.git
cd Airmax_App/deploy

# 3. Settings: fill in every empty value
cp .env.example .env
openssl rand -hex 32        # run once per secret / password
nano .env

# 4. Start everything (first build takes several minutes)
docker compose up -d --build
docker compose ps           # api, admin, postgres, redis, caddy: running/healthy

# 5. Create the first administrator (uses ADMIN_BOOTSTRAP_* from .env)
docker compose exec api node scripts/bootstrap-admin.js
```

Then remove `ADMIN_BOOTSTRAP_PASSWORD` from `.env` and run
`docker compose up -d` again so the password is not kept in the container
environment.

Check:

- `https://api.<DOMAIN>/api/v1/health/ready` shows database and redis `up`.
- `https://admin.<DOMAIN>` opens the admin sign-in page.

## Updating

```bash
cd Airmax_App && git pull
cd deploy && docker compose up -d --build
```

The `migrate` service applies new database migrations before the API starts.
For releases that change the database, follow
[database-deployment-runbook.md](database-deployment-runbook.md) first
(backup evidence, approvals), and take a backup:

```bash
docker compose exec postgres pg_dump -U airmax -Fc airmax > airmax-$(date +%F).dump
```

## Mobile app

The production app already points at `https://api.airmax.pk/api/v1`
(`src/config/environment.ts`). If the domain differs, change it there before
building the release app.

## Notes

- Logs: `docker compose logs -f api` (or `admin`, `caddy`).
- `deploy/.env` holds every secret. It is gitignored; keep a copy somewhere
  safe (password manager), never in chat or email.
- The MikroTik router must be reachable from the VPS (for example over a
  WireGuard VPN); set `MIKROTIK_*` in `.env`.
