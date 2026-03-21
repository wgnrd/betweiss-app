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
