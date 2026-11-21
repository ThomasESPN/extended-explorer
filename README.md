# Extended Explorer

A terminal-style explorer for the Extended perpetuals engine settled on Arc. It replaces the original
[Arc Explorer](https://explorer.arc.extended.exchange/) UI while keeping all of its data, and adds live
market data from the Extended exchange: charts with depth, volume and liquidation overlays, live order books,
wallet views with live PnL, and browser-local watchlists.

This is an independent community project. It is not affiliated with or endorsed by Extended.

## Run locally

Requires Node 18 or later.

```bash
npm install
npm run dev          # http://localhost:5173
```

Self-hosted production build:

```bash
npm run build
npm start            # http://localhost:8080 (PORT=… to change)
```

## Deploy on Vercel

Import the repository in Vercel; `vercel.json` sets the build and the proxy, so no setting is needed.
Every push to the default branch redeploys.

## How data is fetched

Neither the explorer API nor the Extended REST API sends CORS headers, so the browser reaches both through a proxy:

| Browser path | Upstream |
| --- | --- |
| `/api/*` | `https://explorer.arc.extended.exchange/api/*` (proven state) |
| `/ext/*` | `https://api.starknet.extended.exchange/*` (markets, candles, funding) |
| `/owners?ids=…` | Batch lookup of position owners, built on `/api/positions/:id` (`owners.mjs`) |

The proxy is set up in three places: `vite.config.ts` for `dev` and `preview`, `server.mjs` for a self-hosted
build (no dependencies), and `vercel.json` with `api/owners.js` on Vercel.

The browser connects to the Extended WebSocket (`wss://api.starknet.extended.exchange/stream.extended.exchange/v1/…`)
directly, for order books, trades, candles and mark prices.

## Pages

| Route | Contents |
| --- | --- |
| `/` Arena | Headline band, closest to the edge, just happened, liquidations, liquidation walls, whales, max leverage, biggest bets, movers, funding extremes, crowd |
| `/markets` | Every asset (perps, spot collateral, vault shares) with oracle price, 24h, funding, OI, holders, and live last price and volume |
| `/market/:ordinal`, `/trade` | Terminal: market list, live candlesticks (last/mark/index, 1m to 1D), order book, trades, live stats and funding countdown. Tabs underneath: explorer data (liquidation map, proven price/funding/OI/holders history, Extended funding rate), largest positions, configuration with risk tiers, config history |
| `/position/:id` | Live value, risk, health and leverage, open positions (entry, mark, liquidation price, PnL, funding), exposure, balances, balance-over-time chart, activity, membership-proof download |
| `/wallet/:address` | Every position owned by an EVM address or Stark key, merged: live equity, risk and health, open positions with filters, net exposure, collateral, activity. Wallets can be nicknamed and added to watchlists |
| `/watchlists` | Wallet watchlists and nicknames, saved in the browser (localStorage) with JSON export/import. Nicknames replace addresses everywhere on the site and are searchable |
| `/settlements`, `/settlement/:idx` | Throughput chart, paginated list; proof roots, effects, balance changes, config changes |
| `/protocol` | Status banner, totals, history charts (OI, equity, insurance, open positions, vault, at-risk), clocks/governance, vault, migration, indexer, custody |
| `/risk`, `/changes`, `/verify` | At-risk positions, governance change log, verification guide |

Search (`/` or `Ctrl/⌘+K`) accepts a market name, a position or settlement number, an EVM address, a Stark key or a tx hash.

Figures from the explorer API are proven state as of the latest settlement. Figures marked “live” come from the
Extended API and are not part of the proven state. Entry prices, live equity and liquidation prices are estimates
derived from proven balances, settlement prices, risk tiers and the live mark.

## Stack

Vite, React 18, TypeScript, TanStack Query, and [TradingView Lightweight Charts™](https://www.tradingview.com/lightweight-charts/).

- `src/api/explorer.ts`: explorer API types and hooks
- `src/api/extended.ts`: Extended REST and WebSocket hooks, plus market-name mapping (`BTC-6` → `BTC-USD`)
- `src/api/book.ts`, `src/api/marks.ts`: live order books and mark prices over WebSocket
- `src/lib/positionRows.ts`: entry, liquidation and live account estimates
- `src/lib/wallets.ts`: nicknames and watchlists (localStorage)

## License

[MIT](LICENSE)
