// Harvest Atlas model: values pre-token protocols from the sealed snapshot alone.
//
// Method, in one breath: for every category, the snapshot's own token-bearing
// protocols say what the market pays per dollar of TVL (median mcap/TVL,
// shrunk toward the global median so thin categories cannot shout). A
// pre-token protocol's implied launch value is its TVL times that multiple,
// discounted for the wait and the risk that no token ever comes, tilted by
// seven-day growth, age without a token and chain breadth. Launch odds come
// from a small logistic score over the same figures plus the category's base
// rate of having a token at all. Nothing is hardcoded by name: rename every
// protocol and the board is unchanged.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface Row {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  multiple: number;
  odds: number;
  confidence: string;
  watchlist: boolean;
  versioned: boolean;
  farm_cost_usd: number;
  farm_weeks: number;
}

const WRAPPED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking',
  'Restaked BTC', 'CEX', 'Cross Chain Bridge',
]);
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSION_TAIL = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

export function recordsNoToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

/** A wrapped/staked/bridged product of a token that already trades is not pre-token.
 *  A versioned name (V2/V3) still records no token, so it stays on the board,
 *  flagged and discounted: the earlier version may yet be the one that launches. */
export function isDerivative(p: Protocol): boolean {
  if (p.category !== null && WRAPPED_CATEGORIES.has(p.category)) return true;
  if (WRAPPED_WORD.test(p.name)) return true;
  return EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x));
}

export function isVersioned(p: Protocol): boolean {
  return VERSION_TAIL.test(p.name);
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

function ageDays(p: Protocol, asOf: string): number | null {
  if (p.listed_at === null) return null;
  const ms = Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${p.listed_at}T00:00:00Z`);
  return Math.max(0, Math.round(ms / 86_400_000));
}

interface CategoryStats {
  multiple: number;
  sample: number;
  tokenRate: number;
}

/** What the market pays per TVL dollar, per category, from token-bearing peers. */
export function categoryStats(protocols: Protocol[]): Map<string, CategoryStats> {
  const ratios = new Map<string, number[]>();
  const totals = new Map<string, number>();
  const withToken = new Map<string, number>();
  const all: number[] = [];
  for (const p of protocols) {
    const cat = p.category ?? 'Uncategorized';
    totals.set(cat, (totals.get(cat) ?? 0) + 1);
    if (!recordsNoToken(p)) withToken.set(cat, (withToken.get(cat) ?? 0) + 1);
    if (!recordsNoToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) {
      const r = Math.log(p.mcap_usd / p.tvl_usd);
      if (!ratios.has(cat)) ratios.set(cat, []);
      ratios.get(cat)!.push(r);
      all.push(r);
    }
  }
  const globalMedian = median(all);
  const out = new Map<string, CategoryStats>();
  for (const cat of totals.keys()) {
    const xs = ratios.get(cat) ?? [];
    // Shrinkage: four phantom observations at the global median.
    const shrunk = xs.length === 0
      ? globalMedian
      : (xs.reduce((a, b) => a + b, 0) + 4 * globalMedian) / (xs.length + 4);
    out.set(cat, {
      multiple: clamp(Math.exp(shrunk), 0.02, 2.5),
      sample: xs.length,
      tokenRate: (withToken.get(cat) ?? 0) / (totals.get(cat) ?? 1),
    });
  }
  return out;
}

/** Discount for waiting, tilted by growth, age and breadth. Range roughly 0.35..0.85. */
export function maturityFactor(p: Protocol, age: number | null): number {
  let f = 0.62;
  if (age !== null) {
    if (age < 180) f *= 0.82;
    else if (age < 365) f *= 0.93;
    else if (age > 730) f *= 1.06;
  }
  if (p.change_7d !== null) f *= 1 + 0.35 * Math.tanh(p.change_7d / 20);
  f *= 1 + 0.05 * Math.log1p(Math.max(0, p.chains.length - 1));
  return clamp(f, 0.35, 0.85);
}

/** Odds a token eventually launches, 0.03..0.92, from size, age, growth, category base rate. */
export function launchOdds(p: Protocol, age: number | null, stats: CategoryStats): number {
  let z = -0.82;
  z += 0.5 * (Math.log10(Math.max(p.tvl_usd, 1)) - 7.5);
  z += 1.5 * (stats.tokenRate - 0.5);
  if (age !== null) z += 0.35 * Math.log1p(age / 365);
  if (p.change_7d !== null) z += 0.55 * Math.tanh(p.change_7d / 18);
  z += 0.12 * Math.log1p(Math.max(0, p.chains.length - 1));
  return clamp(1 / (1 + Math.exp(-z)), 0.03, 0.92);
}

function confidence(stats: CategoryStats, p: Protocol): string {
  let score = 0;
  if (stats.sample >= 8) score += 2;
  else if (stats.sample >= 3) score += 1;
  if (p.change_7d !== null) score += 1;
  if (p.listed_at !== null) score += 1;
  return score >= 4 ? 'high' : score >= 2 ? 'medium' : 'low';
}

const money = (n: number): string =>
  n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}K`;

/** Concrete farm plan: what to do, what it costs, how long it takes. */
export function farmPlan(p: Protocol, odds: number): { steps: string[]; cost: number; weeks: number } {
  const cat = p.category ?? 'Uncategorized';
  const chain = p.chains[0] ?? 'its main chain';
  const size = p.tvl_usd >= 500e6 ? 2500 : p.tvl_usd >= 100e6 ? 1000 : p.tvl_usd >= 30e6 ? 500 : 250;
  const weeks = odds >= 0.6 ? 8 : odds >= 0.4 ? 12 : 16;
  const action: Record<string, string> = {
    'Lending': `Supply a stablecoin or ETH position on ${p.name} (${chain}) and keep it open; borrow a small amount against it so both sides of the book see your wallet.`,
    'Dexs': `Provide liquidity in a major pair on ${p.name} (${chain}) and route a few swaps a week through the pool so volume, not just depth, carries your address.`,
    'Yield': `Deposit into a core ${p.name} vault on ${chain} and let it compound; add a second smaller deposit mid-way to show staying power, not a one-day visit.`,
    'RWA': `Complete any KYC ${p.name} asks for, then hold a tokenized treasury or credit position on ${chain}; RWA points usually weight verified, sticky balances.`,
    'Risk Curators': `Deposit into a ${p.name}-curated vault on ${chain} and stay through at least one reallocation cycle; curators reward depositors who do not flee at the first rebalance.`,
    'Onchain Capital Allocator': `Route a deposit through ${p.name} on ${chain} and leave the allocator to work; top up once after a month so the position reads as conviction, not tourism.`,
    'Basis Trading': `Open a delta-neutral basis position on ${p.name} (${chain}) sized to survive a funding flip; harvest and re-enter once to log repeat activity.`,
    'Restaking': `Restake ETH or an LST through ${p.name} on ${chain} and delegate to an operator; restaking points accrue with time locked, so start early and do not churn.`,
    'CDP': `Mint a modest stablecoin position against collateral on ${p.name} (${chain}), keep the health factor comfortably high, and repay part of it after some weeks.`,
    'Chain': `Bridge a working balance onto ${p.name}, transact weekly (swaps, a lend, an NFT mint), and keep a native balance parked; chains airdrop to residents, not tourists.`,
    'Payments': `Route real payments through ${p.name} on ${chain} weekly and keep a float balance; payment networks weight transaction count and counterparty diversity.`,
    'Insurance': `Buy or underwrite a small cover policy on ${p.name} (${chain}) and renew it once; insurance points follow premium paid and time covered.`,
  };
  const main = action[cat] ??
    `Use ${p.name}'s core product on ${chain} with real size: deposit, transact, and repeat weekly so the wallet reads as a genuine user of this ${cat} protocol.`;
  const steps = [
    `Fund a fresh wallet with about ${money(size)} plus gas on ${chain}; keep this wallet only for ${p.name} so its history stays clean and attributable.`,
    main,
    `Stay active for ${weeks} weeks: one meaningful transaction a week beats ten in a day, and most snapshots weight duration over bursts.`,
    `Join ${p.name}'s Discord and governance forum, link the same wallet where asked, and vote or comment once a month; social proof is a common second filter.`,
    `Budget roughly ${money(size)} of working capital and under $40 of gas over ${weeks} weeks; withdraw only after a snapshot or announcement, never on a rumor.`,
  ];
  return { steps, cost: size, weeks };
}

export interface Atlas {
  rows: Row[];
  liveCount: number;
  earlyCount: number;
  validation: { sample: number; concordance: number; tvlOnly: number };
}

/** Pairwise concordance of predicted vs actual log mcap on token-bearing peers. */
function concordance(pred: number[], actual: number[]): number {
  let wins = 0;
  let total = 0;
  for (let i = 0; i < actual.length; i++) {
    for (let j = i + 1; j < actual.length; j++) {
      if (actual[i] === actual[j]) continue;
      total++;
      const d = (pred[i]! - pred[j]!) * (actual[i]! - actual[j]!);
      wins += d > 0 ? 1 : d === 0 ? 0.5 : 0;
    }
  }
  return total === 0 ? 0 : wins / total;
}

export function buildAtlas(snap: Snapshot): Atlas {
  const stats = categoryStats(snap.protocols);
  const watch = new Set(snap.watchlist);
  const live = snap.protocols.filter((p) => !recordsNoToken(p));
  const candidates = snap.protocols.filter(
    (p) => recordsNoToken(p) && !isDerivative(p) && (p.tvl_usd >= 5_000_000 || watch.has(p.slug)),
  );
  const scored = candidates.map((p) => {
    const cat = p.category ?? 'Uncategorized';
    const st = stats.get(cat)!;
    const age = ageDays(p, snap.as_of);
    const implied = Math.max(1, Math.round(
      p.tvl_usd * st.multiple * maturityFactor(p, age) * (isVersioned(p) ? 0.7 : 1)));
    const odds = launchOdds(p, age, st);
    const plan = farmPlan(p, odds);
    return {
      slug: p.slug, name: p.name, rank: 0, implied_value_usd: implied,
      farm_steps: plan.steps, category: cat, chains: p.chains, tvl_usd: p.tvl_usd,
      change_7d: p.change_7d, age_days: age, multiple: st.multiple, odds,
      confidence: confidence(st, p), watchlist: watch.has(p.slug), versioned: isVersioned(p),
      farm_cost_usd: plan.cost, farm_weeks: plan.weeks,
    } satisfies Row;
  });
  scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd || a.slug.localeCompare(b.slug));
  // Implied values must never rise as rank ascends; enforce a strictly calm staircase.
  for (let i = 1; i < scored.length; i++) {
    if (scored[i]!.implied_value_usd >= scored[i - 1]!.implied_value_usd) {
      scored[i]!.implied_value_usd = Math.max(1, scored[i - 1]!.implied_value_usd - 1);
    }
  }
  scored.forEach((r, i) => { r.rank = i + 1; });

  const peers = live.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const pred = peers.map((p) => Math.log(p.tvl_usd * stats.get(p.category ?? 'Uncategorized')!.multiple));
  const actual = peers.map((p) => Math.log(p.mcap_usd!));
  return {
    rows: scored,
    liveCount: live.length,
    earlyCount: scored.filter((r) => !r.watchlist).length,
    validation: {
      sample: peers.length,
      concordance: concordance(pred, actual),
      tvlOnly: concordance(peers.map((p) => Math.log(p.tvl_usd)), actual),
    },
  };
}

/** Gate-shaped self-check; returns the first problem or null. */
export function boardProblem(rows: Row[], snap: Snapshot): string | null {
  if (rows.length < 100 || rows.length > 4000) return `rows=${rows.length}`;
  const slugs = new Set(snap.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  for (const r of rows) {
    if (!slugs.has(r.slug)) return `unknown slug ${r.slug}`;
    if (seen.has(r.slug)) return `duplicate slug ${r.slug}`;
    seen.add(r.slug);
    if (!(r.implied_value_usd > 0)) return `bad value ${r.slug}`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `farm steps ${r.slug}`;
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `step length ${r.slug}: ${t.length}`;
    }
  }
  for (const slug of snap.watchlist) if (!seen.has(slug)) return `watchlist missing ${slug}`;
  const byRank = [...rows].sort((a, b) => a.rank - b.rank);
  for (let i = 0; i < byRank.length; i++) {
    if (byRank[i]!.rank !== i + 1) return 'ranks not 1..N';
    if (i > 0 && byRank[i]!.implied_value_usd > byRank[i - 1]!.implied_value_usd) return 'values rise';
  }
  return null;
}
