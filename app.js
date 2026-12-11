const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const RENT_PER_TOKEN_ACCOUNT_SOL = 0.00203928;
const COINGECKO_ONCHAIN_TRENDING = "https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?page=1";

const RPC_POOLS = {
  mainnet: [
    "https://api.mainnet-beta.solana.com",
    "https://solana-rpc.publicnode.com"
  ],
  devnet: [
    "https://api.devnet.solana.com"
  ]
};

const state = {
  tokens: [],
  pools: [],
  wallet: "",
  network: "mainnet",
  logs: []
};

const el = (id) => document.getElementById(id);

function logTelemetry(msg) {
  const ts = new Date().toLocaleTimeString("en-GB", { hour12: false });
  state.logs.unshift(`[${ts}] ${msg}`);
  state.logs = state.logs.slice(0, 30);
  el("rpcLog").textContent = state.logs.join("\n");
}

function showBanner(type, text) {
  el("errorBanner").classList.add("hidden");
  el("infoBanner").classList.add("hidden");
  if (!text) return;
  const box = el(type === "error" ? "errorBanner" : "infoBanner");
  box.textContent = text;
  box.classList.remove("hidden");
}

function isValidBase58(addr) {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
}

function shortAddr(s) {
  if (!s || s.length < 12) return s || "";
  return `${s.slice(0, 6)}...${s.slice(-6)}`;
}

function fmtUsd(n) {
  const num = Number(n || 0);
  if (num >= 1e6) return `$${(num / 1e6).toFixed(2)}M`;
  if (num >= 1e3) return `$${(num / 1e3).toFixed(1)}K`;
  if (num >= 1) return `$${num.toFixed(2)}`;
  if (num > 0) return `$${num.toPrecision(3)}`;
  return "$0.00";
}

function scorePoolRisk(pool) {
  let score = 0;
  const reasons = [];
  if (pool.liquidity < 25000) { score += 45; reasons.push("Thin Liq"); }
  else if (pool.liquidity < 100000) { score += 20; reasons.push("Mid Liq"); }

  const volRatio = pool.liquidity > 0 ? pool.volume24h / pool.liquidity : 10;
  if (volRatio > 15) { score += 25; reasons.push("High Churn"); }

  if (Math.abs(pool.change24h) > 60) { score += 20; reasons.push("Extreme Vol"); }

  const totalTx = pool.buys + pool.sells;
  if (totalTx > 0 && pool.sells / totalTx > 0.65) { score += 15; reasons.push("Sell Pressure"); }

  if (score >= 55) return { level: "High", cls: "tag-err", score, label: `High (${score})` };
  if (score >= 25) return { level: "Medium", cls: "tag-reclaim", score, label: `Medium (${score})` };
  return { level: "Low", cls: "tag-active", score, label: `Low (${score})` };
}

function renderPools(pools, isDemo = false) {
  state.pools = pools;
  el("exportPoolsBtn").disabled = pools.length === 0;
  const tbody = el("poolsTableBody");

  if (!pools.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty-cell">No pools returned.</td></tr>';
    return;
  }

  const totalLiq = pools.reduce((acc, p) => acc + p.liquidity, 0);
  const totalVol = pools.reduce((acc, p) => acc + p.volume24h, 0);
  const highRiskCount = pools.filter((p) => p.risk.level === "High").length;

  el("cgPoolCount").textContent = String(pools.length);
  el("cgSourceSub").textContent = isDemo ? "Demo Snapshot · Data by CoinGecko API" : "Live · Data by CoinGecko API";
  el("cgAvgLiq").textContent = fmtUsd(totalLiq / pools.length);
  el("cgTotalVol").textContent = fmtUsd(totalVol);
  el("cgHighRisk").textContent = String(highRiskCount);

  tbody.innerHTML = pools
    .map((p) => {
      const chgColor = p.change24h >= 0 ? "var(--accent)" : "var(--danger)";
      const chgSign = p.change24h >= 0 ? "+" : "";
      return `
        <tr>
          <td><strong>${p.name}</strong><div class="muted mono">${shortAddr(p.address)}</div></td>
          <td class="mono">${fmtUsd(p.priceUsd)}</td>
          <td class="mono" style="color:${chgColor}; font-weight:700;">${chgSign}${p.change24h.toFixed(2)}%</td>
          <td class="mono">${fmtUsd(p.liquidity)}</td>
          <td class="mono">${fmtUsd(p.volume24h)}</td>
          <td class="mono"><span style="color:var(--accent)">${p.buys}</span> / <span style="color:var(--danger)">${p.sells}</span></td>
          <td><span class="tag ${p.risk.cls}">${p.risk.label}</span></td>
        </tr>`;
    })
    .join("");
}

async function fetchCoinGeckoPools() {
  const btn = el("refreshPoolsBtn");
  btn.disabled = true;
  btn.textContent = "Loading...";
  const start = performance.now();
  try {
    logTelemetry("GET Solana trending_pools -> CoinGecko Onchain API");
    const res = await fetch(COINGECKO_ONCHAIN_TRENDING, {
      headers: { Accept: "application/json" }
    });
    const ms = Math.round(performance.now() - start);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const raw = (json.data || []).slice(0, 12);
    const parsed = raw.map((item) => {
      const a = item.attributes || {};
      const tx24 = a.transactions?.h24 || {};
      const p = {
        name: a.name || "Unknown Pool",
        address: a.address || "",
        priceUsd: Number(a.base_token_price_usd || 0),
        change24h: Number(a.price_change_percentage?.h24 || 0),
        liquidity: Number(a.reserve_in_usd || 0),
        volume24h: Number(a.volume_usd?.h24 || 0),
        buys: Number(tx24.buys || 0),
        sells: Number(tx24.sells || 0)
      };
      p.risk = scorePoolRisk(p);
      return p;
    });
    logTelemetry(`OK CoinGecko Onchain API (${parsed.length} Solana pools in ${ms}ms)`);
    renderPools(parsed, false);
  } catch (err) {
    logTelemetry(`CoinGecko live fetch failed (${err.message}); loading cached snapshot.`);
    loadDemoPools();
  } finally {
    btn.disabled = false;
    btn.textContent = "Refresh Live Pools";
  }
}

function loadDemoPools() {
  const sample = [
    { name: "SOL / USDC", address: "58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2", priceUsd: 186.42, change24h: 4.18, liquidity: 42800000, volume24h: 118500000, buys: 14210, sells: 13190 },
    { name: "JUP / SOL", address: "C1MgLjobfoNkKzaE4kL3rC2jX8wN9qP7vR4sT6yU1wX", priceUsd: 1.14, change24h: 9.65, liquidity: 3150000, volume24h: 8920000, buys: 4320, sells: 3810 },
    { name: "BONK / SOL", address: "8QaXeHBrShJTdtN1rWHbp3p2s8K7vR2mN4qL9xC5vB", priceUsd: 0.0000312, change24h: -12.4, liquidity: 1840000, volume24h: 6410000, buys: 2890, sells: 3540 },
    { name: "PYTH / USDC", address: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", priceUsd: 0.468, change24h: 2.31, liquidity: 690000, volume24h: 1420000, buys: 812, sells: 745 },
    { name: "NEONCAT / SOL", address: "9xK7vP2mR8tY4wL1zC3bF6hJ8kM2nQ9pS4vX7yA1cD", priceUsd: 0.00482, change24h: 142.5, liquidity: 18400, volume24h: 512000, buys: 1640, sells: 1120 },
    { name: "AIFORGE / SOL", address: "7mB9cV2nX8zK4jH9gF1dS6aP5oI3uY7tR2eW9qA4sD", priceUsd: 0.0195, change24h: -68.2, liquidity: 12100, volume24h: 294000, buys: 420, sells: 1185 }
  ].map((p) => ({ ...p, risk: scorePoolRisk(p) }));
  renderPools(sample, true);
}

async function rpcCallWithFallback(method, params) {
  const custom = el("customRpcInput").value.trim();
  const network = el("networkSelect").value;
  const endpoints = custom ? [custom, ...RPC_POOLS[network]] : [...RPC_POOLS[network]];

  let lastErr = null;
  for (const url of endpoints) {
    const start = performance.now();
    try {
      logTelemetry(`POST ${method} -> ${new URL(url).hostname}`);
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })
      });

      const ms = Math.round(performance.now() - start);
      if (res.status === 429 || res.status === 403) {
        logTelemetry(`HTTP ${res.status} rate-limited on ${new URL(url).hostname} (${ms}ms) — failing over`);
        lastErr = new Error(`RPC ${new URL(url).hostname} returned HTTP ${res.status}`);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.error) throw new Error(json.error.message || JSON.stringify(json.error));
      logTelemetry(`OK ${method} in ${ms}ms via ${new URL(url).hostname}`);
      return { result: json.result, endpoint: new URL(url).hostname, ms };
    } catch (err) {
      lastErr = err;
      logTelemetry(`ERR on ${url}: ${err.message}`);
    }
  }
  throw lastErr || new Error("All RPC endpoints failed.");
}

function renderTokens() {
  const onlyEmpty = el("onlyEmptyToggle").checked;
  const list = onlyEmpty ? state.tokens.filter((t) => t.isEmpty) : state.tokens;
  const tbody = el("tokenTableBody");

  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="empty-cell">${
      onlyEmpty ? "No empty zero-balance token accounts found." : "No SPL token accounts found for this address."
    }</td></tr>`;
    return;
  }

  tbody.innerHTML = list
    .map(
      (t) => `
      <tr>
        <td class="mono" title="${t.mint}">${shortAddr(t.mint)}</td>
        <td class="mono">${t.uiAmountString}</td>
        <td>${
          t.isEmpty
            ? '<span class="tag tag-reclaim">Empty · Reclaimable</span>'
            : '<span class="tag tag-active">Active</span>'
        }</td>
        <td class="mono">${t.isEmpty ? RENT_PER_TOKEN_ACCOUNT_SOL.toFixed(5) + " SOL" : "—"}</td>
      </tr>`
    )
    .join("");
}

function renderSignatures(sigs, network) {
  const box = el("txList");
  if (!sigs || !sigs.length) {
    box.innerHTML = '<div class="empty-cell">No recent signatures returned.</div>';
    return;
  }
  const clusterQuery = network === "devnet" ? "?cluster=devnet" : "";
  box.innerHTML = sigs
    .map((s) => {
      const timeStr = s.blockTime
        ? new Date(s.blockTime * 1000).toLocaleString("en-GB", { hour12: false })
        : "Pending";
      const badge = s.err
        ? '<span class="tag tag-err">Failed</span>'
        : '<span class="tag tag-active">Confirmed</span>';
      return `
        <div class="tx-item">
          <div>
            <a class="mono" href="https://solscan.io/tx/${s.signature}${clusterQuery}" target="_blank" rel="noopener">${shortAddr(s.signature)}</a>
            <div class="muted">${timeStr}</div>
          </div>
          ${badge}
        </div>`;
    })
    .join("");
}

function applyResults({ wallet, network, lamports, tokens, signatures, endpoint, ms, isDemo = false }) {
  state.wallet = wallet;
  state.network = network;
  state.tokens = tokens;

  const sol = lamports / 1e9;
  const emptyAccounts = tokens.filter((t) => t.isEmpty);
  const reclaimable = emptyAccounts.length * RENT_PER_TOKEN_ACCOUNT_SOL;

  el("solBalance").textContent = `${sol.toFixed(4)} SOL`;
  el("lamportsSub").textContent = `Lamports: ${lamports.toLocaleString()}`;
  el("reclaimableSol").textContent = `${reclaimable.toFixed(5)} SOL`;
  el("emptyCountSub").textContent = `${emptyAccounts.length} zero-balance SPL token accounts`;
  el("totalTokens").textContent = String(tokens.length);
  el("activeTokensSub").textContent = `Active (non-zero): ${tokens.length - emptyAccounts.length}`;
  el("rpcLatency").textContent = isDemo ? "Offline Demo" : `${ms} ms`;
  el("rpcEndpointSub").textContent = isDemo ? "Cached sample snapshot" : `via ${endpoint}`;
  el("rpcBadge").textContent = isDemo ? "Demo Snapshot" : `${network.toUpperCase()} · ${ms}ms`;
  el("exportCsvBtn").disabled = tokens.length === 0;

  renderTokens();
  renderSignatures(signatures, network);
}

async function scanWallet() {
  const wallet = el("walletInput").value.trim();
  const network = el("networkSelect").value;
  if (!isValidBase58(wallet)) {
    showBanner("error", "Please enter a valid Base58 Solana wallet address (32–44 characters).");
    return;
  }

  showBanner(null, "");
  el("scanBtn").disabled = true;
  el("scanBtn").textContent = "Scanning...";
  el("rpcBadge").textContent = "Querying RPC...";

  try {
    const bal = await rpcCallWithFallback("getBalance", [wallet, { commitment: "confirmed" }]);
    const tok = await rpcCallWithFallback("getParsedTokenAccountsByOwner", [
      wallet,
      { programId: TOKEN_PROGRAM_ID },
      { encoding: "jsonParsed" }
    ]);
    const sig = await rpcCallWithFallback("getSignaturesForAddress", [wallet, { limit: 10 }]);

    const parsedTokens = (tok.result?.value || []).map((item) => {
      const info = item.account?.data?.parsed?.info || {};
      const amt = info.tokenAmount || {};
      const num = Number(amt.uiAmount || 0);
      return {
        pubkey: item.pubkey,
        mint: info.mint || "Unknown",
        uiAmountString: amt.uiAmountString ?? String(num),
        isEmpty: num === 0
      };
    });

    parsedTokens.sort((a, b) => Number(b.isEmpty) - Number(a.isEmpty));

    applyResults({
      wallet,
      network,
      lamports: bal.result?.value ?? 0,
      tokens: parsedTokens,
      signatures: sig.result || [],
      endpoint: bal.endpoint,
      ms: bal.ms
    });
    showBanner(
      "info",
      `Scan complete on ${network}. Found ${parsedTokens.filter((t) => t.isEmpty).length} empty token accounts locking ${(
        parsedTokens.filter((t) => t.isEmpty).length * RENT_PER_TOKEN_ACCOUNT_SOL
      ).toFixed(5)} SOL.`
    );
  } catch (err) {
    showBanner(
      "error",
      `RPC query failed (${err.message}). Public Solana RPCs frequently rate-limit browsers with HTTP 429/403 — paste a free Helius/QuickNode RPC URL above, or click "Load Offline Demo Snapshot".`
    );
    el("rpcBadge").textContent = "RPC Rate-Limited";
  } finally {
    el("scanBtn").disabled = false;
    el("scanBtn").textContent = "Scan Wallet";
  }
}

function loadDemoSnapshot() {
  const sampleWallet = "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY";
  el("walletInput").value = sampleWallet;
  logTelemetry("Loaded offline demo snapshot (CoinGecko pools + Solana wallet rent).");
  loadDemoPools();
  applyResults({
    wallet: sampleWallet,
    network: "mainnet",
    lamports: 14825000000,
    tokens: [
      { pubkey: "Acc1", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", uiAmountString: "0", isEmpty: true },
      { pubkey: "Acc2", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", uiAmountString: "0", isEmpty: true },
      { pubkey: "Acc3", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", uiAmountString: "0", isEmpty: true },
      { pubkey: "Acc4", mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", uiAmountString: "0", isEmpty: true },
      { pubkey: "Acc5", mint: "So11111111111111111111111111111111111111112", uiAmountString: "1.25", isEmpty: false },
      { pubkey: "Acc6", mint: "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", uiAmountString: "4.82", isEmpty: false }
    ],
    signatures: [
      { signature: "5xK9vN8qP2mR7tY4wL1zC3bF6hJ8kM2nQ9pS4vX7yA1cD", blockTime: Math.floor(Date.now() / 1000) - 420, err: null },
      { signature: "3mB7cV2nX8zK4jH9gF1dS6aP5oI3uY7tR2eW9qA4sD8f", blockTime: Math.floor(Date.now() / 1000) - 1950, err: null },
      { signature: "2wQ8eR5tY1uI6oP3aS9dF4gH7jK2lZ8xC5vB1nM6qW3e", blockTime: Math.floor(Date.now() / 1000) - 5400, err: { InstructionError: [0, "Custom"] } }
    ],
    endpoint: "offline-demo",
    ms: 0,
    isDemo: true
  });
  showBanner("info", "Showing Demo Snapshot — 6 Solana long-tail pools scored + 4 empty token accounts locking 0.00816 SOL.");
}

function downloadCsv(filename, rows) {
  const csv = rows.map((r) => r.join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}

el("exportCsvBtn").addEventListener("click", () => {
  const rows = [["AccountPubkey", "TokenMint", "Balance", "IsEmpty", "EstimatedReclaimableSOL"]];
  for (const t of state.tokens) {
    rows.push([t.pubkey, t.mint, t.uiAmountString, t.isEmpty ? "YES" : "NO", t.isEmpty ? RENT_PER_TOKEN_ACCOUNT_SOL.toFixed(6) : "0"]);
  }
  downloadCsv(`solpulse_wallet_${shortAddr(state.wallet)}.csv`, rows);
});

el("exportPoolsBtn").addEventListener("click", () => {
  const rows = [["PoolName", "Address", "PriceUSD", "Change24hPct", "LiquidityUSD", "Volume24hUSD", "Buys24h", "Sells24h", "RiskLevel", "RiskScore"]];
  for (const p of state.pools) {
    rows.push([`"${p.name}"`, p.address, p.priceUsd, p.change24h, p.liquidity, p.volume24h, p.buys, p.sells, p.risk.level, p.risk.score]);
  }
  downloadCsv("solpulse_longtail_pools.csv", rows);
});

el("refreshPoolsBtn").addEventListener("click", fetchCoinGeckoPools);
el("scanBtn").addEventListener("click", scanWallet);
el("walletInput").addEventListener("keydown", (e) => { if (e.key === "Enter") scanWallet(); });
el("onlyEmptyToggle").addEventListener("change", renderTokens);
el("demoModeBtn").addEventListener("click", loadDemoSnapshot);

document.querySelectorAll(".chip[data-raw]").forEach((btn) => {
  btn.addEventListener("click", () => {
    el("walletInput").value = btn.dataset.raw;
    scanWallet();
  });
});

// Auto-load trending Solana pools on startup (with seamless fallback)
if (window.location.search.includes("demo=1")) {
  loadDemoSnapshot();
} else {
  fetchCoinGeckoPools();
}
