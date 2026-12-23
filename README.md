# Betweiss

An office prediction market with play tokens. Anyone can open a bet, everyone else backs a side, and the odds move with every wager. No real money involved.

![A market with two sides, their share of the pool and the current payout](docs/screenshots/market.png)

## How it works

- **Tokens:** new players start with a small wallet and can claim a daily drip. Claiming on consecutive days builds a streak.
- **Bets:** the creator writes the question and its two sides, sets a closing time and seeds the pool. Creators can't bet on their own market, and can exclude people who already know the answer.
- **Odds:** payouts follow the pool. The smaller a side's share, the more it pays.
- **Settling:** after closing time the creator picks the winning side. 10% of the pool is burned and the rest is shared among the winners. A bet that no longer makes sense can be cancelled and refunded.
- **Leaderboard:** a monthly ranking of tokens earned, with past months to look back on.

| Home | Leaderboard |
| --- | --- |
| ![Home page with wallet and streak](docs/screenshots/home.png) | ![Monthly leaderboard](docs/screenshots/leaderboard.png) |

The screenshots show made-up people and bets.

## Built with

- [SvelteKit](https://svelte.dev) (Svelte 5, TypeScript), built as a static site
- [Tailwind CSS](https://tailwindcss.com) and [Bits UI](https://bits-ui.com)
- [PocketBase](https://pocketbase.io) for accounts, data and the game rules

## Architecture

```mermaid
flowchart LR
    browser["Browser<br/>SvelteKit app"]
    subgraph stack["Docker Compose stack"]
        nginx["nginx<br/>IP allowlist"]
        files["Static frontend"]
        subgraph pb["PocketBase"]
            api["Collections API<br/>sign-up, login, reads"]
            hooks["Game routes<br/>pb_hooks"]
            db[("SQLite")]
        end
    end
    browser --> nginx
    nginx -->|"/"| files
    nginx -->|"/api/"| api
    nginx -->|"/api/betweiss/"| hooks
    api --> db
    hooks --> db
```

There is no separate application server. The frontend is a static build that talks to PocketBase, and nginx puts both behind one domain. In local development the browser talks to PocketBase directly.

**Reads** go straight to the PocketBase collections, and access rules decide who sees what. Bets and wagers can be read without an account, daily claims only by their owner.

**Game moves** never write to a collection from the browser. Bets, wagers and claims are read-only for clients, so every move goes through a route in [`pocketbase/pb_hooks/main.pb.js`](pocketbase/pb_hooks/main.pb.js), which checks the rules and updates wallets in one transaction:

| Route under `/api/betweiss` | What it does |
| --- | --- |
| `POST /claim-daily-drip` | Pays the daily tokens and keeps the streak |
| `POST /create-bet` | Opens a bet and seeds its pool |
| `POST /place-wager` | Backs one side of a bet |
| `POST /settle-bet` | Picks the winner, burns 10% and pays out |
| `POST /cancel-bet` | Cancels a bet and refunds the players |
| `GET /leaderboard/monthly` | Ranks players for one month |
| `GET /leaderboard/months` | Lists the past months to look back on |

**Data** lives in five collections: `users` (account, wallet and streak), `bets`, `bet_options` (the two sides and their totals), `wagers` and `daily_claims`.

| Path | Contents |
| --- | --- |
| `src/routes` | Pages |
| `src/lib/backend.ts` | All calls to PocketBase |
| `src/lib/market.ts` | Types, game constants and odds |
| `src/lib/components` | Bet card and UI components |
| `pocketbase/pb_hooks` | Game rules on the server |
| `pocketbase/pb_migrations` | Database schema and access rules |
| `docker` | nginx config and IP allowlist |

## Run it locally

You need Node 22, pnpm and Docker.

```sh
pnpm install
pnpm pocketbase:up
```

Then, in a second terminal:

```sh
pnpm dev
```

The app runs at <http://localhost:5173>, PocketBase at <http://127.0.0.1:8090> with its admin UI at <http://127.0.0.1:8090/_/>. Migrations are applied on start, and data is stored in `pocketbase/pb_data`.

To use another PocketBase server, copy `.env.example` to `.env` and change `PUBLIC_POCKETBASE_URL`.

`pnpm check` runs the type checks. `pnpm pocketbase:down` stops PocketBase.

## Deploy

[`docker-compose.coolify.yml`](docker-compose.coolify.yml) runs the whole stack, for example on [Coolify](https://coolify.io): nginx serves the frontend and passes `/api` and `/_/` on to PocketBase, so one domain is enough. Attach the domain to the `frontend` service and keep `pocketbase` internal.

Set `ALLOWED_IPS` to the addresses that may open the site, such as `203.0.113.10, 198.51.100.0/24`, or to `all`. The stack doesn't start without it.

## License

[MIT](LICENSE)
