# Inkbloom server deployment

The public site is built only in GitHub Actions and published as
`ghcr.io/self-command/inkbloom:latest`. The server never runs `pnpm build`.

## Host layout

- Compose project: `/opt/inkbloom`
- Container: `inkbloom`
- Container listener: `127.0.0.1:18088`
- Studio: `inkbloom-studio` on `127.0.0.1:18089`
- Studio authentication: `inkbloom-studio-auth` on `127.0.0.1:18090`
- Host reverse proxy: Nginx at `blog.spacedo.org`
- TLS: existing Let's Encrypt certificate under
  `/etc/letsencrypt/live/blog.spacedo.org/`

The private writing studio is available at `/studio/write/`. Nginx checks the
authentication service before proxying any Studio page, Vite asset, or
`/__studio` API request. The internal ports stay bound to loopback.

Create `/opt/inkbloom/.env` from `deploy/.env.example`, set a strong password
and a 64-character random session secret, then keep the file at mode `0600`.
The Studio workspace is the persistent Git checkout at
`/opt/inkbloom/workspace`; its deploy key is mounted only into the Studio
container.

## Update

```bash
cd /opt/inkbloom
docker compose pull
docker compose up -d
```

The compose services use `pull_policy: missing` so a restart does not
unexpectedly download a multi-gigabyte Studio image. Run `docker compose pull`
explicitly during a planned update and keep at least 8 GB free first.

## Health

```bash
docker inspect --format '{{.State.Health.Status}}' inkbloom
docker inspect --format '{{.State.Health.Status}}' inkbloom-studio
docker inspect --format '{{.State.Health.Status}}' inkbloom-studio-auth
curl -fsS http://127.0.0.1:18088/healthz
curl -fsSI https://blog.spacedo.org/
curl -fsSI https://blog.spacedo.org/studio/write/
```
