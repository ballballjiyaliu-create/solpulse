# SolPulse — Solana Long-Tail Token Risk & Wallet Rent Intelligence

> **Data by CoinGecko API** · Built for **Long Tail: A CoinGecko API Hackathon on Solana** & **Superteam Vietnam Build Station**

**SolPulse** is a 100% client-side, read-only analytics & diagnostic web app for Solana long-tail traders and builders. Zero backend servers, zero hardcoded API keys, and zero private-key requests.

## Core Features
1. **Live Solana Long-Tail Pool Risk Scanner (CoinGecko Onchain API)**
   - Pulls live trending Solana DEX pools via CoinGecko's Onchain API (`api.geckoterminal.com/api/v2/networks/solana/trending_pools`).
   - Computes a transparent heuristic **Risk Score (Low / Medium / High)** based on USD liquidity depth, 24h volume-to-liquidity churn ratio, 24h volatility, and buy/sell transaction imbalance.
   - Exports the full scored pool table to CSV in one click.
2. **Solana Wallet Rent Reclaim Auditor**
   - Queries `getBalance`, `getParsedTokenAccountsByOwner`, and `getSignaturesForAddress`.
   - Flags every zero-balance SPL token account still locking `~0.00203928 SOL` in rent and totals exact reclaimable SOL.
3. **Browser-Resilient RPC Failover**
   - Public Solana browser RPC endpoints frequently return `HTTP 429/403`. SolPulse implements automatic multi-endpoint failover, live latency logging, optional user-supplied RPC/CoinGecko API key inputs (browser-only, never committed to Git), and an offline demo snapshot mode.

## Attribution & Security
- Market & onchain pool data powered by **CoinGecko API** (`Data by CoinGecko API` visibly credited in header, cards, and footer).
- No API keys are committed anywhere in this repository.

## Run Locally
Open `index.html` directly in any browser, or run:
```bash
python3 -m http.server 8080
```
