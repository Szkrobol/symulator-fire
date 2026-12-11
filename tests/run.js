/**
 * Testy logiki finansowej. Zero zależności: `node tests/run.js`.
 * Wynik: kod wyjścia 1, jeśli cokolwiek nie przejdzie.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  DOMYSLNE,
  futureValue,
  monthlyRate,
  monteCarlo,
  nominalRate,
  payoutLasts,
  payoutPlan,
  payoutSensitivity,
  prepareInput,
  realRate,
  simulate,
  solveMissingMonthly,
  taxRates,
  toNumber,
} from '../src/finance.js';

const here = dirname(fileURLToPath(import.meta.url));
let passed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ok    ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.log(`  FAIL  ${name}\n        ${error.message}`);
  }
}

function close(actual, expected, tolerance, label = '') {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label} oczekiwano ${expected}, otrzymano ${actual} (różnica ${Math.abs(actual - expected)})`,
  );
}

const baseInput = (overrides = {}) => prepareInput({ ...DOMYSLNE, ...overrides });

console.log('\n1. Arkusz kontrolny (tests/przypadki.md)');

/** Parsuje tabelę z pliku markdown — liczby w formacie polskim (spacja, przecinek). */
function parseControlSheet() {
  const text = readFileSync(join(here, 'przypadki.md'), 'utf8');
  const rows = [];
  for (const line of text.split('\n')) {
    if (!line.trim().startsWith('|')) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.length < 7) continue;
    if (!/^\d+$/.test(cells[0])) continue;
    const num = (cell) => {
      const clean = cell.replace(/%/g, '').replace(/\s|\u00a0/g, '').replace(',', '.');
      const value = Number(clean);
      assert.ok(Number.isFinite(value), `nie da się sparsować liczby "${cell}"`);
      return value;
    };
    rows.push({
      id: num(cells[0]),
      capitalStart: num(cells[1]),
      monthly: num(cells[2]),
      growth: num(cells[3]) / 100,
      annual: num(cells[4]) / 100,
      years: num(cells[5]),
      expected: num(cells[6]),
    });
  }
  return rows;
}

const sheet = parseControlSheet();

test('arkusz ma 5 przypadków', () => {
  assert.equal(sheet.length, 5, `znaleziono ${sheet.length}`);
});

for (const row of sheet) {
  test(`przypadek ${row.id}: wzór zgadza się z arkuszem`, () => {
    const value = futureValue({
      capitalStart: row.capitalStart,
      monthlyContribution: row.monthly,
      contributionGrowthAnnual: row.growth,
      annualReturn: row.annual,
      years: row.years,
    });
    close(value, row.expected, 0.01, `przypadek ${row.id}:`);
  });
}

test('przypadek 5 to wariant r == g (brak dzielenia przez zero)', () => {
  const value = futureValue({
    capitalStart: 20000,
    monthlyContribution: 1000,
    contributionGrowthAnnual: 0.06,
    annualReturn: 0.06,
    years: 15,
  });
  assert.ok(Number.isFinite(value));
  close(value, 477222.04, 0.01);
});

console.log('\n2. Wzór = pętla miesięczna (silnik symulacji)');

for (const row of sheet) {
  test(`przypadek ${row.id}: simulate() daje tę samą wartość co wzór`, () => {
    const prepared = baseInput({
      capitalStart: row.capitalStart,
      monthly: row.monthly,
      monthlyGrowth: row.growth,
      annualReturn: row.annual,
      years: row.years,
      taxMode: 'none',
    });
    const result = simulate(prepared);
    const last = result.rows[result.rows.length - 1];
    close(last.value, row.expected, 0.01, `przypadek ${row.id}:`);
  });
}

test('symulacja ma years+1 wierszy i kończy się na ostatnim roku', () => {
  const result = simulate(baseInput({ years: 12 }));
  assert.equal(result.rows.length, 13);
  assert.equal(result.rows[0].year, 0);
  assert.equal(result.rows[12].year, 12);
});

test('kapitał rośnie monotonicznie przy dodatniej stopie', () => {
  const rows = simulate(baseInput({ years: 25, monthly: 1000 })).rows;
  for (let i = 1; i < rows.length; i += 1) {
    assert.ok(rows[i].value >= rows[i - 1].value, `rok ${rows[i].year}`);
  }
});

console.log('\n3. Stopy: nominalna, realna, inflacja');

test('realRate i nominalRate są odwrotne', () => {
  const real = realRate(0.07, 0.03);
  close(nominalRate(real, 0.03), 0.07, 1e-12);
});

test('tryb "realna" przelicza stopę nominalną spójnie', () => {
  const prepared = baseInput({ returnMode: 'real', annualReturn: 0.04, inflation: 0.025 });
  close(prepared.realReturn, 0.04, 1e-12);
  close(prepared.nominalReturn, nominalRate(0.04, 0.025), 1e-12);
});

test('wartość realna = nominalna / (1+inflacja)^rok', () => {
  const result = simulate(baseInput({ years: 10, inflation: 0.03 }));
  const row = result.rows[7];
  close(row.valueReal, row.value / Math.pow(1.03, 7), 1e-6);
});

test('stopa miesięczna odpowiada rocznej', () => {
  close(Math.pow(1 + monthlyRate(0.06), 12) - 1, 0.06, 1e-12);
});

console.log('\n4. Podatek: od zysku, nie od kapitału');

test('Belka liczy się od zysku (19% z wartości minus wpłaty)', () => {
  const prepared = baseInput({ capitalStart: 10000, monthly: 0, years: 1, annualReturn: 0.1 });
  const row = simulate(prepared).rows[1];
  close(row.gains, 1000, 1e-6);
  close(row.tax, 190, 1e-6);
  close(row.tax, row.gains * 0.19, 1e-9);
  assert.ok(Math.abs(row.tax - row.value * 0.19) > 1000, 'podatek nie może być liczony od kapitału');
});

test('podatek rośnie tylko od zysku, wpłaty go nie tworzą', () => {
  const prepared = baseInput({ capitalStart: 0, monthly: 1000, years: 1, annualReturn: 0 });
  const row = simulate(prepared).rows[1];
  close(row.tax, 0, 1e-9);
});

test('tryb "none" nie nalicza podatku', () => {
  const prepared = baseInput({ taxMode: 'none', years: 10 });
  close(simulate(prepared).summary.tax, 0, 1e-9);
  assert.equal(taxRates('none').payout, 0);
});

test('IKE w limicie: zero podatku od zysków', () => {
  const prepared = baseInput({ taxMode: 'ike', monthly: 500, years: 10, annualLimit: 28260 });
  const summary = simulate(prepared).summary;
  close(summary.tax, 0, 1e-9);
  assert.equal(summary.limitExceeded, false);
});

test('IKE powyżej limitu: Belka od nadwyżki, nie od całości', () => {
  const prepared = baseInput({ taxMode: 'ike', monthly: 3000, years: 5, annualLimit: 12000 });
  const summary = simulate(prepared).summary;
  assert.ok(summary.tax > 0, 'nadwyżka ponad limit musi być opodatkowana');
  assert.ok(summary.limitExceeded);
  assert.ok(summary.tax < summary.gains * 0.19, 'podatek nie może dotyczyć całego zysku');
  const share = summary.limitExceededYears.reduce((sum, item) => sum + item.excess, 0);
  assert.ok(share > 0);
});

test('IKZE: brak podatku w akumulacji, 10% przy wypłacie', () => {
  const prepared = baseInput({ taxMode: 'ikze', years: 15 });
  const summary = simulate(prepared).summary;
  close(summary.tax, 0, 1e-9);
  assert.equal(taxRates('ikze').payout, 0.1);
});

console.log('\n5. Cel i brakująca wpłata');

test('cel (FIRE number) = wydatki roczne / stopa wypłaty', () => {
  const prepared = baseInput({ targetExpenses: 5000, swr: 0.04 });
  close(simulate(prepared).summary.fireNumber, 5000 * 12 / 0.04, 1e-9);
});

test('rok osiągnięcia celu jest pierwszym rokiem z kapitałem realnym >= cel', () => {
  const result = simulate(baseInput({ capitalStart: 100000, monthly: 2000, years: 30, targetExpenses: 4000, swr: 0.04 }));
  const { reachedYear, fireNumber } = result.summary;
  assert.ok(reachedYear !== null, 'cel powinien zostać osiągnięty');
  assert.ok(result.rows[reachedYear].netReal >= fireNumber);
  if (reachedYear > 0) assert.ok(result.rows[reachedYear - 1].netReal < fireNumber);
});

test('solver brakującej wpłaty trafia w cel (tolerancja 1 zł)', () => {
  const prepared = baseInput({ capitalStart: 20000, monthly: 500, years: 15, targetExpenses: 6000, swr: 0.04 });
  const target = simulate(prepared).summary.fireNumber;
  const extra = solveMissingMonthly(prepared, target);
  assert.ok(extra > 0, 'przy zbyt małej wpłacie solver musi coś dorzucić');
  const after = simulate({ ...prepared, monthly: prepared.monthly + extra }).summary.netRealEnd;
  assert.ok(after >= target - 1, `po dodaniu ${extra} kapitał ${after} < cel ${target}`);
  assert.ok(after <= target + 1, `solver przestrzelił: ${after} vs ${target}`);
});

test('solver zwraca 0, gdy cel już jest osiągnięty', () => {
  const prepared = baseInput({ capitalStart: 5e6, monthly: 0, targetExpenses: 3000, swr: 0.04 });
  assert.equal(solveMissingMonthly(prepared, simulate(prepared).summary.fireNumber), 0);
});

test('cel nieosiągalny w horyzoncie daje reachedYear = null', () => {
  const prepared = baseInput({ capitalStart: 0, monthly: 100, years: 3, targetExpenses: 8000, swr: 0.04 });
  assert.equal(simulate(prepared).summary.reachedYear, null);
});

console.log('\n6. Monte Carlo');

test('to samo ziarno = identyczne wyniki', () => {
  const prepared = baseInput({ years: 20 });
  const a = monteCarlo(prepared, { seed: 7, paths: 200 });
  const b = monteCarlo(prepared, { seed: 7, paths: 200 });
  assert.deepEqual(a.bands.map((band) => band.p50), b.bands.map((band) => band.p50));
  assert.equal(a.successRate, b.successRate);
});

test('inne ziarno = inne wyniki', () => {
  const prepared = baseInput({ years: 20 });
  const a = monteCarlo(prepared, { seed: 7, paths: 200 });
  const b = monteCarlo(prepared, { seed: 99, paths: 200 });
  assert.notEqual(a.bands[a.bands.length - 1].p50, b.bands[b.bands.length - 1].p50);
});

test('percentyle są uporządkowane, a rozrzut rośnie z czasem', () => {
  const result = monteCarlo(baseInput({ years: 20 }), { seed: 3, paths: 300 });
  for (const band of result.bands) {
    assert.ok(band.p10 <= band.p50 && band.p50 <= band.p90, `rok ${band.year}`);
  }
  const first = result.bands[0];
  const last = result.bands[result.bands.length - 1];
  assert.ok(last.p90 - last.p10 > first.p90 - first.p10, 'rozrzut powinien rosnąć');
});

test('1000 ścieżek × 40 lat kończy się poniżej 2 s', () => {
  const prepared = baseInput({ years: 40 });
  const start = performance.now();
  monteCarlo(prepared, { paths: 1000, seed: 42 });
  const elapsed = performance.now() - start;
  console.log(`        czas: ${elapsed.toFixed(0)} ms`);
  assert.ok(elapsed < 2000, `Monte Carlo trwało ${elapsed.toFixed(0)} ms`);
});

test('sigma = 0 daje wynik bliski symulacji deterministycznej', () => {
  const prepared = baseInput({ years: 15, taxMode: 'none' });
  const mc = monteCarlo(prepared, { paths: 100, sigma: 0, seed: 1 });
  const deterministic = simulate(prepared).summary.netRealEnd;
  close(mc.finalP50, deterministic, Math.abs(deterministic) * 1e-6);
});

console.log('\n7. Faza wypłaty');

test('reguła 4% przy stopie realnej 4% przeżywa 35 lat', () => {
  // Wypłata na początku roku, więc 4% przy 4% realnie to nie perpetuum,
  // a bardzo długi okres: 0.96 * 1.04 = 0.9984 kapitału rocznie.
  const capital = 1_000_000;
  const plan = payoutPlan({ capital, monthlyWithdrawal: (capital * 0.04) / 12, realReturn: 0.04, years: 35 });
  assert.equal(plan.depletedYear, null);
  const lasts = payoutLasts({ capital, monthlyNet: (capital * 0.04) / 12, realReturn: 0.04 });
  assert.ok(lasts > 60, `kapitał powinien przetrwać dziesiątki lat, przetrwał ${lasts}`);
});

test('za wysoka wypłata wyczerpuje kapitał', () => {
  const capital = 1_000_000;
  const plan = payoutPlan({ capital, monthlyWithdrawal: 12000, realReturn: 0.02, years: 40 });
  assert.ok(plan.depletedYear !== null && plan.depletedYear < 15, `wyczerpanie: ${plan.depletedYear}`);
});

test('wyższa stopa realna wydłuża życie kapitału', () => {
  const capital = 1_000_000;
  const a = payoutLasts({ capital, monthlyNet: 5000, realReturn: 0.01 });
  const b = payoutLasts({ capital, monthlyNet: 5000, realReturn: 0.03 });
  assert.ok(b > a, `${b} powinno być większe niż ${a}`);
});

test('bezpieczna stopa wypłaty dąży do 4%/1.04 przy nieskończonym horyzoncie', () => {
  const capital = 1_000_000;
  const krotki = payoutPlan({ capital, monthlyWithdrawal: 3333, realReturn: 0.04, years: 40 });
  assert.ok(krotki.sustainableRate > 0.045 && krotki.sustainableRate < 0.055, `40 lat: ${krotki.sustainableRate}`);
  const dlugi = payoutPlan({ capital, monthlyWithdrawal: 3333, realReturn: 0.04, years: 190 });
  close(dlugi.sustainableRate, 0.04 / 1.04, 0.002, 'horyzont 190 lat:');
});

test('podatek IKZE 10% obniża wypłatę netto', () => {
  const capital = 1_000_000;
  const bez = payoutLasts({ capital, monthlyNet: 4000, realReturn: 0.02, payoutTaxRate: 0 });
  const z = payoutLasts({ capital, monthlyNet: 4000, realReturn: 0.02, payoutTaxRate: 0.1 });
  assert.ok(z < bez, `IKZE powinno skrócić: ${z} vs ${bez}`);
});

test('tabela wrażliwości rośnie wraz ze stopą', () => {
  const table = payoutSensitivity({ capital: 1_000_000, monthlyWithdrawal: 5000 });
  for (let i = 1; i < table.length; i += 1) {
    assert.ok(table[i].lasts >= table[i - 1].lasts, `stopa ${table[i].realReturn}`);
  }
});

console.log('\n8. Wejście i przypadki brzegowe');

test('toNumber czyta przecinek i spacje', () => {
  assert.equal(toNumber('1 234,5'), 1234.5);
  assert.equal(toNumber('7'), 7);
  assert.equal(toNumber('', 3), 3);
  assert.equal(toNumber('abc', 5), 5);
});

test('horyzont jest przycinany do 1..60 lat', () => {
  assert.equal(prepareInput({ years: 0 }).years, 1);
  assert.equal(prepareInput({ years: 999 }).years, 60);
});

test('zero lat i zero wpłat nie wywraca symulacji', () => {
  const result = simulate(prepareInput({ years: 1, monthly: 0, capitalStart: 0 }));
  assert.equal(result.summary.capitalNominal, 0);
  assert.equal(result.summary.reachedYear, null);
});

test('stopa 0% i inflacja 0%: kapitał = suma wpłat', () => {
  const prepared = baseInput({ capitalStart: 0, monthly: 1000, monthlyGrowth: 0, annualReturn: 0, inflation: 0, years: 10, taxMode: 'none' });
  close(simulate(prepared).summary.capitalNominal, 120000, 1e-6);
});

test('ujemna stopa realna obniża wartość realną', () => {
  const prepared = baseInput({ capitalStart: 100000, monthly: 0, annualReturn: 0.02, inflation: 0.05, years: 10 });
  const summary = simulate(prepared).summary;
  assert.ok(summary.capitalReal < 100000);
});

console.log(`\n${failures.length === 0 ? 'WSZYSTKO OK' : 'BŁĘDY'}: ${passed} przeszło, ${failures.length} nie przeszło\n`);
if (failures.length > 0) {
  for (const { name, error } of failures) console.error(`- ${name}: ${error.message}`);
  process.exit(1);
}
