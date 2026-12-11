/**
 * Symulator FIRE — logika finansowa.
 *
 * Czyste funkcje: zero DOM, zero zależności, zero `Math.random` w modelu
 * (Monte Carlo ma własny generator z ziarnem). Testy: `node tests/run.js`.
 *
 * Konwencje:
 *  - stopy podawane jako ułamki (0.06 = 6% rocznie),
 *  - kapitał w złotych, wartości nominalne chyba że nazwa mówi `Real`,
 *  - `Real` = w dzisiejszej sile nabywczej (po inflacji).
 */

export const PODATEK_BELKI = 0.19;
export const PODATEK_IKZE = 0.1;

/** Limity wpłat 2026 (IKE 28 260 zł, IKZE 11 304 zł). Sprawdź aktualny rok. */
export const LIMIT_IKE_2026 = 28260;
export const LIMIT_IKZE_2026 = 11304;

export const DOMYSLNE = Object.freeze({
  capitalStart: 50000,
  monthly: 3000,
  monthlyGrowth: 0.03,
  years: 25,
  returnMode: 'nominal',
  annualReturn: 0.06,
  inflation: 0.025,
  taxMode: 'belka',
  annualLimit: LIMIT_IKE_2026,
  expensesToday: 4000,
  targetExpenses: 5000,
  swr: 0.04,
  payoutYears: 35,
  spread: 0.02,
  paths: 1000,
  sigma: 0.15,
  seed: 42,
});

const TAX_MODES = ['belka', 'ike', 'ikze', 'none'];

/* ------------------------------------------------------------------ *
 * Narzędzia liczbowe
 * ------------------------------------------------------------------ */

/** Bezpieczna konwersja wejścia (obsługuje przecinek dziesiętny i spacje). */
export function toNumber(value, fallback = 0) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (value === null || value === undefined) return fallback;
  const raw = String(value).replace(/\s|\u00a0/g, '').replace(',', '.');
  if (raw === '') return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** Efektywna stopa miesięczna odpowiadająca stopie rocznej (procent składany). */
export function monthlyRate(annualRate) {
  return Math.pow(1 + annualRate, 1 / 12) - 1;
}

/** Stopa realna z nominalnej i inflacji (wzór Fishera, dokładny). */
export function realRate(nominalRate, inflation) {
  return (1 + nominalRate) / (1 + inflation) - 1;
}

/** Stopa nominalna z realnej i inflacji. */
export function nominalRate(realR, inflation) {
  return (1 + realR) * (1 + inflation) - 1;
}

/* ------------------------------------------------------------------ *
 * Wzór na rentę (wartość przyszła)
 * ------------------------------------------------------------------ */

/**
 * Wartość przyszła kapitału z wpłatami rosnącymi płynnie o `contributionGrowthAnnual`.
 * Wpłata na koniec miesiąca, kapitalizacja miesięczna, wzrost wpłaty miesięczny
 * o stopę równoważną rocznej.
 *
 *   FV = C0*(1+r)^n + PMT * ((1+r)^n - (1+g)^n) / (r - g)   dla r != g
 *   FV = C0*(1+r)^n + PMT * n * (1+r)^(n-1)                 dla r == g
 *
 * gdzie n = lata*12, r = stopa miesięczna, g = miesięczny wzrost wpłaty.
 */
export function futureValue({
  capitalStart = 0,
  monthlyContribution = 0,
  contributionGrowthAnnual = 0,
  annualReturn = 0,
  years = 0,
} = {}) {
  const months = Math.round(years * 12);
  if (months <= 0) return capitalStart;
  const r = monthlyRate(annualReturn);
  const g = monthlyRate(contributionGrowthAnnual);
  const growth = Math.pow(1 + r, months);
  const capitalPart = capitalStart * growth;
  let contributionPart;
  if (Math.abs(r - g) < 1e-12) {
    contributionPart = monthlyContribution * months * Math.pow(1 + r, months - 1);
  } else {
    contributionPart = (monthlyContribution * (growth - Math.pow(1 + g, months))) / (r - g);
  }
  return capitalPart + contributionPart;
}

/* ------------------------------------------------------------------ *
 * Wejście
 * ------------------------------------------------------------------ */

/** Normalizuje surowe wejście (np. z formularza) do liczb i sensownych zakresów. */
export function prepareInput(raw = {}) {
  const taxMode = TAX_MODES.includes(raw.taxMode) ? raw.taxMode : DOMYSLNE.taxMode;
  const returnMode = raw.returnMode === 'real' ? 'real' : 'nominal';
  const annualReturnInput = clamp(
    toNumber(raw.annualReturn, DOMYSLNE.annualReturn),
    -0.5,
    0.5,
  );
  const inflation = clamp(toNumber(raw.inflation, DOMYSLNE.inflation), -0.2, 0.5);
  const nominal = returnMode === 'real' ? nominalRate(annualReturnInput, inflation) : annualReturnInput;
  const real = returnMode === 'real' ? annualReturnInput : realRate(annualReturnInput, inflation);

  return {
    capitalStart: clamp(toNumber(raw.capitalStart, DOMYSLNE.capitalStart), 0, 1e12),
    monthly: clamp(toNumber(raw.monthly, DOMYSLNE.monthly), 0, 1e7),
    monthlyGrowth: clamp(toNumber(raw.monthlyGrowth, DOMYSLNE.monthlyGrowth), -0.9, 1),
    years: Math.round(clamp(toNumber(raw.years, DOMYSLNE.years), 1, 60)),
    returnMode,
    annualReturnInput,
    inflation,
    nominalReturn: nominal,
    realReturn: real,
    taxMode,
    annualLimit: clamp(
      toNumber(raw.annualLimit, taxMode === 'ikze' ? LIMIT_IKZE_2026 : LIMIT_IKE_2026),
      0,
      1e7,
    ),
    expensesToday: clamp(toNumber(raw.expensesToday, DOMYSLNE.expensesToday), 0, 1e7),
    targetExpenses: clamp(toNumber(raw.targetExpenses, DOMYSLNE.targetExpenses), 0, 1e7),
    swr: clamp(toNumber(raw.swr, DOMYSLNE.swr), 0.005, 0.2),
    payoutYears: Math.round(clamp(toNumber(raw.payoutYears, DOMYSLNE.payoutYears), 1, 60)),
    spread: clamp(toNumber(raw.spread, DOMYSLNE.spread), 0, 0.15),
    paths: Math.round(clamp(toNumber(raw.paths, DOMYSLNE.paths), 100, 5000)),
    sigma: clamp(toNumber(raw.sigma, DOMYSLNE.sigma), 0, 0.6),
    seed: Math.abs(Math.round(toNumber(raw.seed, DOMYSLNE.seed))) || 1,
  };
}

/** Stawki podatkowe dla wybranego trybu. */
export function taxRates(taxMode) {
  switch (taxMode) {
    case 'ike':
      return { accrual: PODATEK_BELKI, payout: 0, label: 'IKE — bez podatku od zysków w limicie' };
    case 'ikze':
      return { accrual: 0, payout: PODATEK_IKZE, label: 'IKZE — 10% podatku przy wypłacie' };
    case 'none':
      return { accrual: 0, payout: 0, label: 'Bez podatku od zysków' };
    case 'belka':
    default:
      return { accrual: PODATEK_BELKI, payout: 0, label: 'Podatek Belki 19% od zysku' };
  }
}

/* ------------------------------------------------------------------ *
 * Projekcja deterministyczna
 * ------------------------------------------------------------------ */

/**
 * Symulacja rok po roku (silnik miesięczny).
 * Zwraca wiersze oraz podsumowanie z celem, podatkiem i rokiem osiągnięcia celu.
 */
export function simulate(input) {
  const p = input && input.nominalReturn !== undefined ? input : prepareInput(input);
  const r = monthlyRate(p.nominalReturn);
  const g = monthlyRate(p.monthlyGrowth);
  const months = p.years * 12;
  const rates = taxRates(p.taxMode);

  let value = p.capitalStart;
  let contribution = p.monthly;
  let basis = p.capitalStart;
  let excessBasis = 0;

  const rows = [
    {
      year: 0,
      value: p.capitalStart,
      basis: p.capitalStart,
      gains: 0,
      tax: 0,
      net: p.capitalStart,
      valueReal: p.capitalStart,
      netReal: p.capitalStart,
      deposited: 0,
      inflationFactor: 1,
    },
  ];

  let limitExceededYears = [];
  let yearContribution = 0;

  for (let m = 1; m <= months; m += 1) {
    value *= 1 + r;
    value += contribution;
    basis += contribution;
    yearContribution += contribution;
    contribution *= 1 + g;

    if (m % 12 === 0) {
      const year = m / 12;
      // Limit wpłat rocznych: nadwyżka nie korzysta z ulgi IKE/IKZE.
      if ((p.taxMode === 'ike' || p.taxMode === 'ikze') && yearContribution > p.annualLimit) {
        excessBasis += yearContribution - p.annualLimit;
        limitExceededYears.push({ year, excess: yearContribution - p.annualLimit });
      }
      yearContribution = 0;

      const gains = Math.max(0, value - basis);
      const excessShare = basis > 0 ? clamp(excessBasis / basis, 0, 1) : 0;
      const tax = rates.accrual * gains * (p.taxMode === 'ike' ? excessShare : 1);
      const factor = Math.pow(1 + p.inflation, year);

      rows.push({
        year,
        value,
        basis,
        gains,
        tax,
        net: value - tax,
        valueReal: value / factor,
        netReal: (value - tax) / factor,
        deposited: basis - p.capitalStart,
        inflationFactor: factor,
      });
    }
  }

  const last = rows[rows.length - 1];
  const fireNumber = p.targetExpenses > 0 ? (p.targetExpenses * 12) / p.swr : 0;
  const reached = rows.find((row) => row.netReal >= fireNumber) || null;

  return {
    input: p,
    rows,
    rates,
    summary: {
      fireNumber,
      reachedYear: reached ? reached.year : null,
      yearsToTarget: reached ? reached.year : null,
      capitalNominal: last.value,
      capitalNetNominal: last.net,
      capitalReal: last.valueReal,
      capitalNetReal: last.netReal,
      netRealEnd: last.netReal,
      deposited: last.deposited,
      gains: last.gains,
      tax: last.tax,
      taxLabel: rates.label,
      monthlyDepositEnd: contribution / (1 + g),
      limitExceeded: limitExceededYears.length > 0,
      limitExceededYears,
      realReturn: p.realReturn,
      nominalReturn: p.nominalReturn,
    },
  };
}

/* ------------------------------------------------------------------ *
 * Ile brakuje do celu
 * ------------------------------------------------------------------ */

/**
 * Dodatkowa stała wpłata miesięczna (bez wzrostu), przy której kapitał realny
 * na koniec horyzontu sięga `targetReal`. 0 = cel już osiągnięty.
 */
export function solveMissingMonthly(prepared, targetReal, { tolerance = 1, max = 1e7 } = {}) {
  if (targetReal <= 0) return 0;
  const at = (extra) =>
    simulate({ ...prepared, monthly: prepared.monthly + extra }).summary.netRealEnd;
  const base = at(0);
  if (base >= targetReal) return 0;

  let low = 0;
  let high = Math.max(50, targetReal / 12 / Math.max(1, prepared.years));
  let guard = 0;
  while (at(high) < targetReal) {
    high *= 2;
    guard += 1;
    if (guard > 40 || high > max) return high;
  }
  // Bisekcja na wyniku, nie na wpłacie: 1 zł wpłaty to tysiące złotych kapitału.
  for (let i = 0; i < 200; i += 1) {
    const mid = (low + high) / 2;
    if (at(mid) >= targetReal) high = mid;
    else low = mid;
    if (at(high) - at(low) < tolerance) break;
  }
  return high;
}

/* ------------------------------------------------------------------ *
 * Scenariusze
 * ------------------------------------------------------------------ */

/** Trzy warianty: pesymistyczny (stopa - spread), bazowy, optymistyczny (+ spread). */
export function scenarios(prepared) {
  const variants = [
    { key: 'pess', name: 'Pesymistyczny', delta: -prepared.spread },
    { key: 'base', name: 'Bazowy', delta: 0 },
    { key: 'opt', name: 'Optymistyczny', delta: prepared.spread },
  ];
  return variants.map((variant) => {
    const nominal = Math.max(-0.95, prepared.nominalReturn + variant.delta);
    const run = simulate({ ...prepared, nominalReturn: nominal, realReturn: realRate(nominal, prepared.inflation) });
    return {
      ...variant,
      nominalReturn: nominal,
      realReturn: realRate(nominal, prepared.inflation),
      result: run,
      reachedYear: run.summary.reachedYear,
      capitalNetReal: run.summary.capitalNetReal,
      capitalNetNominal: run.summary.capitalNetNominal,
      tax: run.summary.tax,
    };
  });
}

/* ------------------------------------------------------------------ *
 * Monte Carlo
 * ------------------------------------------------------------------ */

/** Generator pseudolosowy mulberry32 — deterministyczny dla danego ziarna. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random) {
  let u = 0;
  let v = 0;
  while (u === 0) u = random();
  while (v === 0) v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Parametry rozkładu lognormalnego o zadanej średniej arytmetycznej i odchyleniu. */
export function lognormalParams(meanArithmetic, sigma) {
  const s = Math.max(1e-9, sigma);
  const sigmaLog = Math.sqrt(Math.log(1 + (s / (1 + meanArithmetic)) ** 2));
  const muLog = Math.log(1 + meanArithmetic) - (sigmaLog * sigmaLog) / 2;
  return { muLog, sigmaLog };
}

/**
 * Monte Carlo: `paths` ścieżek, roczne stopy z rozkładu lognormalnego
 * (średnia = oczekiwana stopa nominalna, odchylenie = `sigma`), kapitalizacja
 * miesięczna w obrębie roku. Zwraca percentyle kapitału realnego oraz szansę
 * osiągnięcia celu.
 */
export function monteCarlo(prepared, options = {}) {
  const p = prepared;
  const paths = Math.round(clamp(options.paths ?? p.paths, 100, 5000));
  const sigma = clamp(options.sigma ?? p.sigma, 0, 0.6);
  const seed = Math.abs(Math.round(options.seed ?? p.seed)) || 1;
  const years = p.years;
  const random = mulberry32(seed);
  const { muLog, sigmaLog } = lognormalParams(p.nominalReturn, sigma);
  const g = monthlyRate(p.monthlyGrowth);
  const rates = taxRates(p.taxMode);

  // Baza wpłat i podstawa opodatkowania są deterministyczne (nie zależą od stóp).
  const base = simulate(p);
  const basisByYear = base.rows.map((row) => row.basis);

  const samples = Array.from({ length: years }, () => new Float64Array(paths));
  const fireNumber = base.summary.fireNumber;
  let hits = 0;

  for (let path = 0; path < paths; path += 1) {
    let value = p.capitalStart;
    let contribution = p.monthly;
    for (let year = 0; year < years; year += 1) {
      const annual = Math.exp(muLog + sigmaLog * gaussian(random)) - 1;
      const rm = monthlyRate(annual);
      for (let m = 0; m < 12; m += 1) {
        value *= 1 + rm;
        value += contribution;
        contribution *= 1 + g;
      }
      const basis = basisByYear[year + 1];
      const gains = Math.max(0, value - basis);
      const tax = rates.accrual * gains;
      const factor = Math.pow(1 + p.inflation, year + 1);
      const netReal = (value - tax) / factor;
      samples[year][path] = netReal;
      if (year === years - 1 && netReal >= fireNumber) hits += 1;
    }
  }

  const percentile = (sorted, q) => {
    if (sorted.length === 0) return 0;
    const pos = clamp(q, 0, 1) * (sorted.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    if (lo === hi) return sorted[lo];
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  };

  const bands = Array.from({ length: years }, (_, index) => {
    const sorted = Array.from(samples[index]).sort((a, b) => a - b);
    return {
      year: index + 1,
      p10: percentile(sorted, 0.1),
      p50: percentile(sorted, 0.5),
      p90: percentile(sorted, 0.9),
      mean: sorted.reduce((sum, v) => sum + v, 0) / sorted.length,
    };
  });

  return {
    paths,
    sigma,
    seed,
    bands,
    fireNumber,
    successRate: paths > 0 ? hits / paths : 0,
    finalP10: bands.length ? bands[bands.length - 1].p10 : 0,
    finalP50: bands.length ? bands[bands.length - 1].p50 : 0,
    finalP90: bands.length ? bands[bands.length - 1].p90 : 0,
    expectedAnnual: p.nominalReturn,
  };
}

/* ------------------------------------------------------------------ *
 * Faza wypłaty
 * ------------------------------------------------------------------ */

/**
 * Ile lat przetrwa kapitał przy wypłacie `monthlyNet` (w dzisiejszych złotych),
 * stopie realnej i podatku pobieranym przy każdej wypłacie.
 * Zwraca liczbę lat (Infinity = nigdy się nie wyczerpie).
 */
export function payoutLasts({ capital, monthlyNet, realReturn, payoutTaxRate = 0, maxYears = 200 }) {
  if (monthlyNet <= 0) return Infinity;
  let value = capital;
  const annualGross = (monthlyNet * 12) / (1 - payoutTaxRate);
  for (let year = 1; year <= maxYears; year += 1) {
    if (value <= 0) return year - 1;
    const withdrawal = Math.min(annualGross, value);
    value = (value - withdrawal) * (1 + realReturn);
    if (value <= 0) return year;
  }
  return Infinity;
}

/** Symulacja rok po roku w fazie wypłaty (wartości realne). */
export function payoutPlan({
  capital,
  monthlyWithdrawal,
  realReturn,
  years = 35,
  payoutTaxRate = 0,
  inflation = 0,
}) {
  const rows = [];
  let value = capital;
  let depletedYear = null;
  const annualGross = monthlyWithdrawal > 0 ? (monthlyWithdrawal * 12) / (1 - payoutTaxRate) : 0;

  for (let year = 1; year <= years; year += 1) {
    const start = value;
    const withdrawal = Math.min(annualGross, Math.max(0, value));
    value = (value - withdrawal) * (1 + realReturn);
    const net = withdrawal * (1 - payoutTaxRate);
    if (depletedYear === null && value <= 0 && start > 0) depletedYear = year;
    rows.push({
      year,
      start,
      withdrawalGross: withdrawal,
      withdrawalNet: net,
      end: Math.max(0, value),
      depleted: depletedYear !== null,
      nominalWithdrawal: net * Math.pow(1 + inflation, year - 1),
    });
  }

  // Najwyższa wypłata, która przetrwa cały okres — metodą bisekcji.
  let low = 0;
  let high = Math.max(1, capital / Math.max(1, years) / 12);
  let guard = 0;
  while (payoutLasts({ capital, monthlyNet: high, realReturn, payoutTaxRate }) >= years && guard < 60) {
    high *= 2;
    guard += 1;
  }
  for (let i = 0; i < 80; i += 1) {
    const mid = (low + high) / 2;
    if (payoutLasts({ capital, monthlyNet: mid, realReturn, payoutTaxRate }) >= years) low = mid;
    else high = mid;
  }

  const sustainableMonthly = low;
  return {
    rows,
    capitalStart: capital,
    monthlyWithdrawal,
    annualWithdrawal: monthlyWithdrawal * 12,
    depletedYear,
    lastsYears: depletedYear === null ? Infinity : depletedYear,
    capitalEnd: rows.length ? rows[rows.length - 1].end : capital,
    sustainableMonthly,
    sustainableRate: capital > 0 ? (sustainableMonthly * 12) / capital : 0,
  };
}

/** Tabela wrażliwości: ile lat przetrwa kapitał przy różnych stopach realnych. */
export function payoutSensitivity({ capital, monthlyWithdrawal, payoutTaxRate = 0, years = 35, rates }) {
  const list = rates || [-0.02, 0, 0.01, 0.02, 0.03, 0.04, 0.05, 0.06];
  return list.map((realReturn) => ({
    realReturn,
    lasts: payoutLasts({ capital, monthlyNet: monthlyWithdrawal, realReturn, payoutTaxRate, maxYears: years }),
  }));
}
