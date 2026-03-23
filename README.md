# Betweiss

Betweiss is now wired for a PocketBase-backed first milestone: auth, persisted wallets, bets, wagers, daily claims, creator rewards, settlement burn, and seed refunds.

## Frontend

Install dependencies and run the Svelte app:

```sh
pnpm install
pnpm dev
```

Set the PocketBase base URL in `.env` if you aren't using the default local server:

```sh
PUBLIC_POCKETBASE_URL=http://127.0.0.1:8090
```

## PocketBase

This repo includes PocketBase bootstrap files under [pocketbase/pb_migrations](./pocketbase/pb_migrations/20260320_000001_betweiss.js) and [pocketbase/pb_hooks](./pocketbase/pb_hooks/main.pb.js), plus a Docker-based dev server.

Start PocketBase locally with Docker:

```sh
pnpm pocketbase:up
```

Or directly:

```sh
docker compose up --build pocketbase
```

PocketBase will be available at [http://127.0.0.1:8090](http://127.0.0.1:8090) and the admin UI at [http://127.0.0.1:8090/_/](http://127.0.0.1:8090/_/).

The local Docker Compose file now publishes port `8090` to your host and runs `migrate up` before starting PocketBase, so the frontend can talk to the backend immediately.

The Docker setup:

- persists data in `./pocketbase/pb_data`
- mounts `pb_hooks` live into the container
- mounts `pb_migrations` live into the container

Stop it with:

```sh
pnpm pocketbase:down
```

The server-side routes added in `pb_hooks/main.pb.js` are:

- `POST /api/betweiss/claim-daily-drip`
- `POST /api/betweiss/create-bet`
- `POST /api/betweiss/place-wager`
- `POST /api/betweiss/settle-bet`

## Verification

Frontend integration currently passes:

```sh
pnpm check
```

## Coolify

For a one-go Coolify deployment, use [`docker-compose.coolify.yml`](./docker-compose.coolify.yml) as a Docker Compose application from your private Git repo.

This stack:

- builds the SvelteKit frontend as a static site
- serves it through nginx
- runs PocketBase in the same Coolify application
- proxies `/api`, `/_/`, and `/pb_public` from nginx to PocketBase
- can be locked down to specific client IPs in `docker/nginx.conf`

That means you can use a single public domain for both the UI and PocketBase API/admin.

After creating the app in Coolify:

1. choose the repository and set the compose file path to `docker-compose.coolify.yml`
2. attach your public domain to the `frontend` service
3. keep the `pocketbase` service internal only
4. add your Git webhook in Coolify so pushes trigger redeploys

The included nginx config currently allows only `203.0.113.10` and `203.0.113.11`. All other client IPs receive `403 Forbidden`.

The frontend will use `PUBLIC_POCKETBASE_URL` if you set it, otherwise it will default to the same origin as the site.
