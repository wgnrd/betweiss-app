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

The browser never writes bets or wagers directly. Those collections are read-only for clients, and every move goes through a server route in [`pocketbase/pb_hooks/main.pb.js`](pocketbase/pb_hooks/main.pb.js) that checks the rules and updates wallets in one transaction.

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
