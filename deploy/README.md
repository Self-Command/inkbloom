# Inkbloom server deployment

The public site is built only in GitHub Actions and published as
`ghcr.io/self-command/inkbloom:latest`. The server never runs `pnpm build`.

## Host layout

- Compose project: `/opt/inkbloom`
- Container: `inkbloom`
- Container listener: `127.0.0.1:18088`
- Host reverse proxy: Nginx at `blog.spacedo.org`
- TLS: existing Let's Encrypt certificate under
  `/etc/letsencrypt/live/blog.spacedo.org/`

## Update

```bash
cd /opt/inkbloom
docker compose pull
docker compose up -d
```

## Health

```bash
docker inspect --format '{{.State.Health.Status}}' inkbloom
curl -fsS http://127.0.0.1:18088/healthz
curl -fsSI https://blog.spacedo.org/
```
