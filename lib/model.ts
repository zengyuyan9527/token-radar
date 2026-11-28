// Token Radar's model: a sealed snapshot in, a ranked board out.
//
// The board ranks every pre-token protocol the snapshot's own watchlist rule
// keeps (the floor, never a ceiling): the 40 watchlist protocols plus every
// other pre-token protocol below the floor that is not a wrapped, staked or
// bridged product of a token that already trades. A protocol is pre-token
// when its record carries no token (no market cap, no CoinGecko id, no
// symbol); the live-token protocols are kept apart and shown with the
// market's own values, never mixed into the ranking.
//
// Implied value is an expected value, fitted from the snapshot's own live
// protocols, never from a hand-kept list of names:
//
//   FDV     = exp(a + b * ln(TVL) + categoryShift)
//             a and b are the least-squares fit of ln(market cap) on ln(TVL)
//             over the live protocols that record a market cap; the
//             category shift is the median residual of the protocol's
//             category, shrunk toward zero (alpha = 8 protocols).
//   growth  = 1 + clamp(change_7d, -60, 120) / 100 * 0.5
//   odds    = P(launch): the share of protocols that record a token,
//             by the protocol's category and age bucket, shrunk up the
//             ladder cell -> category -> age -> whole snapshot (alpha = 10).
//   implied = max(1, round(FDV * growth * odds))
//
// The farm plan is derived from the protocol's own record (category,
// chains, TVL, age) and carries its economics: the capital it needs, the
// gas it burns, the hours it takes, the expected airdrop value of one
// farmer, and the net dollars per hour, with a FARM / THIN / SKIP verdict.
// The economics assume a launch airdrops 5% of its value to farmers and
// that the farmer base grows with TVL at about $10,000 of TVL per farmer;
// both assumptions are stated on the dashboard, and the arithmetic is
// shown for every protocol, so a reader can re-derive the verdict.
//
// Validation is computed here, from this snapshot, at run time: the fit
// and the odds are re-derived leaving one live protocol out at a time,
// and the predicted market cap is scored against the real one. The
// dashboard states the result, including the flat 0.25x TVL baseline it
// beats. Nothing about the model is hardcoded to this snapshot's names.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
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

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  shift_alpha: number;
  odds_alpha: number;
  airdrop_frac: number;
  farmer_tvl_usd: number;
  farm_threshold_usd_h: number;
  thin_threshold_usd_h: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  shift_alpha: 8,
  odds_alpha: 10,
  airdrop_frac: 0.05,
  farmer_tvl_usd: 10_000,
  farm_threshold_usd_h: 25,
  thin_threshold_usd_h: 8,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-2';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** One step of a farm plan: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** The farm economics of one protocol, all in the dashboard's own arithmetic. */
export interface FarmEconomics {
  capital_usd: number;
  hold_days: number;
  gas_usd: number;
  hours: number;
  ev_usd: number;
  net_usd: number;
  per_hour_usd: number;
  verdict: 'FARM' | 'THIN' | 'SKIP';
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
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
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  fdv_usd: number;
  launch_odds: number;
  growth_multiplier: number;
  farm: FarmEconomics;
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  implied_value_usd: number;
  fdv_usd: number;
  launch_odds: number;
  growth_multiplier: number;
  verdict: 'FARM' | 'THIN' | 'SKIP';
  per_hour_usd: number;
  ev_usd: number;
  gas_usd: number;
  hours: number;
  capital_usd: number;
  hold_days: number;
  watchlist: boolean;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** A pre-token protocol the board does not rank, and why. */
export interface ExcludedRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  reason: string;
}

/** The leave-one-out validation the program computes from this snapshot. */
export interface Validation {
  live_fit_n: number;
  loglog_intercept: number;
  loglog_slope: number;
  loglog_r2: number;
  median_abs_err_pct: number;
  within2_pct: number;
  within5_pct: number;
  within10_pct: number;
  fdv_median_abs_err_pct: number;
  fdv_within2_pct: number;
  baseline_median_abs_err_pct: number;
  baseline_within2_pct: number;
}

/** Everything the dashboard needs: the board, the live set, the excluded set, the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  excluded_size: number;
  total_protocols: number;
  validation: Validation;
  rows: RadarRow[];
  live: LiveRow[];
  excluded: ExcludedRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round2 = (n: number): number => Math.round(n * 100) / 100;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The age bucket a protocol's age falls in; unknown when it has no listing date. */
export function ageBucket(age: number | null): string {
  if (age === null) return 'unknown';
  if (age < 180) return '<180d';
  if (age < 365) return '180-365d';
  if (age < 730) return '365-730d';
  return '730d+';
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** Exchange names a protocol may not begin with: an exchange's own product. */
const EXCHANGE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
/** Whole words that mark a wrapped or staked product of a token that trades. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
/** Categories the watchlist rule treats as a wrapped, staked or bridged product. */
const WRAPPED_CATEGORY = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, and not a wrapped, staked or bridged product of a token that trades. */
export function isRankable(p: SnapshotProtocol): boolean {
  return (
    isPreToken(p) &&
    !WRAPPED_CATEGORY.has(p.category ?? '') &&
    !VERSIONED.test(p.name) &&
    !WRAPPED_WORD.test(p.name) &&
    !EXCHANGE.test(p.name)
  );
}

/** Why a pre-token protocol is not ranked, or null when it is rankable. */
export function exclusionReason(p: SnapshotProtocol): string | null {
  if (!isPreToken(p)) return null;
  if (WRAPPED_CATEGORY.has(p.category ?? '')) return `Category ${p.category} is a wrapped, staked or bridged product of a token that already trades.`;
  if (VERSIONED.test(p.name)) return 'Its name ends in a version marker, so it is a pool of another protocol.';
  if (WRAPPED_WORD.test(p.name)) return 'Its name marks it as a wrapped or staked product of a token that already trades.';
  if (EXCHANGE.test(p.name)) return 'Its name begins with an exchange, so it is that exchange\u2019s own product.';
  return null;
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

// ---------------------------------------------------------------- the value fit

/** The live protocols a fit may learn from: a token recorded, a positive market cap and TVL. */
export function fitSet(protocols: SnapshotProtocol[]): SnapshotProtocol[] {
  return protocols.filter((p) => !isPreToken(p) && typeof p.mcap_usd === 'number' && p.mcap_usd > 0 && p.tvl_usd > 0);
}

/** Least squares of ln(market cap) on ln(TVL), with the share of variance it explains. */
export function fitLogLog(rows: SnapshotProtocol[]): { intercept: number; slope: number; r2: number } {
  const xs = rows.map((p) => Math.log(p.tvl_usd));
  const ys = rows.map((p) => Math.log(p.mcap_usd as number));
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    sxx += (xs[i]! - mx) ** 2;
    syy += (ys[i]! - my) ** 2;
  }
  const slope = sxx === 0 ? 0 : sxy / sxx;
  const intercept = my - slope * mx;
  return { intercept, slope, r2: sxx === 0 || syy === 0 ? 0 : (sxy * sxy) / (sxx * syy) };
}

/** Each category's median residual from the fit, shrunk toward zero by its count. */
export function categoryShifts(rows: SnapshotProtocol[], fit: { intercept: number; slope: number }, alpha: number): Record<string, number> {
  const residuals: Record<string, number[]> = {};
  for (const p of rows) {
    const c = p.category ?? '(none)';
    const r = Math.log(p.mcap_usd as number) - (fit.intercept + fit.slope * Math.log(p.tvl_usd));
    (residuals[c] ??= []).push(r);
  }
  const out: Record<string, number> = {};
  for (const [c, v] of Object.entries(residuals)) {
    v.sort((a, b) => a - b);
    const median = v[Math.floor(v.length / 2)]!;
    out[c] = (v.length * median) / (v.length + alpha);
  }
  return out;
}

// ---------------------------------------------------------------- launch odds

/** The launch record, counted three ways: by category, by age bucket, by both. */
export interface OddsTables {
  byCategory: Record<string, { live: number; pre: number }>;
  byAge: Record<string, { live: number; pre: number }>;
  byCell: Record<string, { live: number; pre: number }>;
  globalLive: number;
  globalPre: number;
}

export function oddsTables(protocols: SnapshotProtocol[], asOf: string): OddsTables {
  const t: OddsTables = { byCategory: {}, byAge: {}, byCell: {}, globalLive: 0, globalPre: 0 };
  for (const p of protocols) {
    const c = p.category ?? '(none)';
    const b = ageBucket(ageDays(asOf, p.listed_at));
    const pre = isPreToken(p);
    if (pre) {
      t.globalPre++;
    } else {
      t.globalLive++;
    }
    const cat = (t.byCategory[c] ??= { live: 0, pre: 0 });
    const age = (t.byAge[b] ??= { live: 0, pre: 0 });
    const cell = (t.byCell[`${c}|${b}`] ??= { live: 0, pre: 0 });
    if (pre) {
      cat.pre++;
      age.pre++;
      cell.pre++;
    } else {
      cat.live++;
      age.live++;
      cell.live++;
    }
  }
  return t;
}

/** A count's share of live protocols, shrunk toward `prior` with `alpha` pseudo-protocols. */
function shrunk(live: number, pre: number, prior: number, alpha: number): number {
  return (live + alpha * prior) / (live + pre + alpha);
}

/** P(launch) for a protocol of this category and age: cell, then category, then age, then the whole snapshot. */
export function launchOdds(category: string | null, age: number | null, tables: OddsTables, alpha: number): number {
  const c = category ?? '(none)';
  const b = ageBucket(age);
  const global = tables.globalLive / (tables.globalLive + tables.globalPre);
  const ageCell = tables.byAge[b] ?? { live: 0, pre: 0 };
  const ageOdds = shrunk(ageCell.live, ageCell.pre, global, alpha);
  const catCell = tables.byCategory[c] ?? { live: 0, pre: 0 };
  const catOdds = shrunk(catCell.live, catCell.pre, ageOdds, alpha);
  const cell = tables.byCell[`${c}|${b}`] ?? { live: 0, pre: 0 };
  return shrunk(cell.live, cell.pre, catOdds, alpha);
}

// ---------------------------------------------------------------- the score

/** The growth factor from a protocol's seven-day TVL change, clamped. */
export function growthMultiplier(change7d: number | null, model: ModelConstants): number {
  const g = change7d === null ? 0 : Math.min(model.growth_cap, Math.max(model.growth_floor, change7d));
  return 1 + (g / 100) * model.growth_weight;
}

/** A protocol's fully diluted value if it launched, from the fit and its category. */
export function fdvValue(p: SnapshotProtocol, fit: { intercept: number; slope: number }, shifts: Record<string, number>): number {
  const shift = shifts[p.category ?? '(none)'] ?? 0;
  return Math.exp(fit.intercept + fit.slope * Math.log(p.tvl_usd) + shift);
}

/** A protocol's implied value and its parts, under the fitted model. */
export function impliedValue(
  p: SnapshotProtocol,
  asOf: string,
  fit: { intercept: number; slope: number },
  shifts: Record<string, number>,
  tables: OddsTables,
  model: ModelConstants,
): { implied: number; fdv: number; odds: number; growthMult: number; age: number | null } {
  const age = ageDays(asOf, p.listed_at);
  const fdv = fdvValue(p, fit, shifts);
  const growthMult = growthMultiplier(p.change_7d, model);
  const odds = launchOdds(p.category, age, tables, model.odds_alpha);
  const implied = Math.max(1, Math.round(fdv * growthMult * odds));
  return { implied, fdv, odds, growthMult, age };
}

// ---------------------------------------------------------------- the farm plan

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/**
 * A protocol's farm plan and its economics. The plan is derived from the
 * protocol's own record (category, chains, TVL, age), never from a
 * hand-written list of names. The economics assume a launch airdrops 5%
 * of its value to farmers and the farmer base grows with TVL at about
 * $10,000 of TVL per farmer; the capital is deployed, not spent, and the
 * gas is the cost.
 */
export function farmPlan(p: SnapshotProtocol, age: number | null, implied: number, model: ModelConstants): { steps: FarmStep[]; economics: FarmEconomics } {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const weeks = hold / 7;
  const action = actionFor(p, capital, chain);
  const steps: FarmStep[] = [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '15 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $5 of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
  const gas = 8 + 2 * weeks;
  const hours = (45 + 10 * weeks) / 60;
  const ev = (implied * model.airdrop_frac * model.farmer_tvl_usd) / p.tvl_usd;
  const net = ev - gas;
  const perHour = net / hours;
  const verdict = perHour >= model.farm_threshold_usd_h ? 'FARM' : perHour >= model.thin_threshold_usd_h ? 'THIN' : 'SKIP';
  return {
    steps,
    economics: {
      capital_usd: capital,
      hold_days: hold,
      gas_usd: round2(gas),
      hours: round2(hours),
      ev_usd: round2(ev),
      net_usd: round2(net),
      per_hour_usd: round2(perHour),
      verdict,
    },
  };
}

// ---------------------------------------------------------------- validation

/** The median of a sorted array of numbers. */
function median(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Leave-one-out validation, computed from this snapshot: the fit, the
 * shifts and the odds are re-derived without each live protocol, and the
 * predicted market cap is scored against the real one. The flat 0.25x TVL
 * rule is scored the same way, so the dashboard can say what the fit adds.
 */
export function validateModel(snapshot: Snapshot, model: ModelConstants): Validation {
  const live = fitSet(snapshot.protocols);
  const errs: number[] = [];
  const ratios: number[] = [];
  const fdvErrs: number[] = [];
  const fdvRatios: number[] = [];
  const baseErrs: number[] = [];
  const baseRatios: number[] = [];
  for (const p of live) {
    const rest = live.filter((q) => q.slug !== p.slug);
    const fit = fitLogLog(rest);
    const shifts = categoryShifts(rest, fit, model.shift_alpha);
    const others = snapshot.protocols.filter((q) => q.slug !== p.slug);
    const tables = oddsTables(others, snapshot.as_of);
    const age = ageDays(snapshot.as_of, p.listed_at);
    const fdv = fdvValue(p, fit, shifts);
    const growth = growthMultiplier(p.change_7d, model);
    const odds = launchOdds(p.category, age, tables, model.odds_alpha);
    const implied = Math.max(1, Math.round(fdv * growth * odds));
    const actual = p.mcap_usd as number;
    errs.push(Math.abs(implied - actual) / actual);
    ratios.push(implied / actual);
    fdvErrs.push(Math.abs(fdv * growth - actual) / actual);
    fdvRatios.push((fdv * growth) / actual);
    const base = p.tvl_usd * 0.25 * growth;
    baseErrs.push(Math.abs(base - actual) / actual);
    baseRatios.push(base / actual);
  }
  const fullFit = fitLogLog(live);
  const pct = (rs: number[], lo: number, hi: number): number => (rs.filter((r) => r >= lo && r <= hi).length / rs.length) * 100;
  return {
    live_fit_n: live.length,
    loglog_intercept: round4(fullFit.intercept),
    loglog_slope: round4(fullFit.slope),
    loglog_r2: round4(fullFit.r2),
    median_abs_err_pct: round2(median([...errs].sort((a, b) => a - b)) * 100),
    within2_pct: round2(pct(ratios, 0.5, 2)),
    within5_pct: round2(pct(ratios, 0.2, 5)),
    within10_pct: round2(pct(ratios, 0.1, 10)),
    fdv_median_abs_err_pct: round2(median([...fdvErrs].sort((a, b) => a - b)) * 100),
    fdv_within2_pct: round2(pct(fdvRatios, 0.5, 2)),
    baseline_median_abs_err_pct: round2(median([...baseErrs].sort((a, b) => a - b)) * 100),
    baseline_within2_pct: round2(pct(baseRatios, 0.5, 2)),
  };
}

// ---------------------------------------------------------------- the board

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }
  const live = fitSet(snapshot.protocols);
  const fit = fitLogLog(live);
  const shifts = categoryShifts(live, fit, model.shift_alpha);
  const tables = oddsTables(snapshot.protocols, snapshot.as_of);
  const scored = [...chosen.values()].map((p) => {
    const { implied, fdv, odds, growthMult, age } = impliedValue(p, snapshot.as_of, fit, shifts, tables, model);
    return { p, implied, fdv, odds, growthMult, age };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => {
    const { steps, economics } = farmPlan(s.p, s.age, s.implied, model);
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token',
      age_days: s.age,
      implied_value_usd: s.implied,
      fdv_usd: Math.round(s.fdv),
      launch_odds: round4(s.odds),
      growth_multiplier: round4(s.growthMult),
      farm: economics,
      farm_steps: steps.map(stepText),
    };
  });
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** The pre-token protocols the board does not rank, with the reason each is set aside. */
export function excludedRows(snapshot: Snapshot): ExcludedRow[] {
  return snapshot.protocols
    .filter((p) => isPreToken(p) && !isRankable(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      reason: exclusionReason(p) ?? 'Not ranked.',
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow, watchlist: boolean): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    fdv_usd: row.fdv_usd,
    launch_odds: row.launch_odds,
    growth_multiplier: row.growth_multiplier,
    verdict: row.farm.verdict,
    per_hour_usd: row.farm.per_hour_usd,
    ev_usd: row.farm.ev_usd,
    gas_usd: row.farm.gas_usd,
    hours: row.farm.hours,
    capital_usd: row.farm.capital_usd,
    hold_days: row.farm.hold_days,
    watchlist,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const excluded = excludedRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const validation = validateModel(snapshot, model);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: snapshot.protocols.filter((p) => !isPreToken(p)).length,
    excluded_size: excluded.length,
    total_protocols: snapshot.protocols.length,
    validation,
    rows: board.map((r) => radarRow(r, snapshot.watchlist.includes(r.slug))),
    live,
    excluded,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
