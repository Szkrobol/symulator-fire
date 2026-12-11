/**
 * Symulator FIRE — warstwa UI. Wiąże formularz z logiką z src/finance.js.
 * Bez frameworka, bez zależności. Wszystko liczy się lokalnie.
 */

import {
  DOMYSLNE,
  LIMIT_IKE_2026,
  LIMIT_IKZE_2026,
  monteCarlo,
  payoutPlan,
  payoutSensitivity,
  prepareInput,
  scenarios,
  simulate,
  solveMissingMonthly,
  toNumber,
} from './finance.js';
import { downloadCanvasPNG, drawChart, formatPLN, redrawChart } from './charts.js';

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = 'symulator-fire:scenariusze:v1';

/** Pary: pole liczbowe ↔ suwak. */
const SLIDERS = {
  capitalStart: { min: 0, max: 2000000 },
  monthly: { min: 0, max: 20000 },
  years: { min: 1, max: 60 },
  annualReturn: { min: -5, max: 20 },
  inflation: { min: -2, max: 12 },
  targetExpenses: { min: 0, max: 30000 },
  swr: { min: 1, max: 10 },
  payoutMonthly: { min: 0, max: 30000 },
};

const state = {
  payoutTouched: false,
  limitTouched: false,
  saved: [],
  last: null,
};

/** Polska odmiana: 1 rok, 2-4 lata, 5+ lat (z wyjątkiem 12-14). */
const latForm = (n) => {
  const abs = Math.abs(Math.round(n));
  if (abs === 1) return 'rok';
  const last = abs % 10;
  const tens = abs % 100;
  if (last >= 2 && last <= 4 && !(tens >= 12 && tens <= 14)) return 'lata';
  return 'lat';
};

const pct = (value, digits = 1) =>
  `${(value * 100).toLocaleString('pl-PL', { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;

const yearLabel = (offset) => {
  const base = new Date().getFullYear();
  return offset === null ? '—' : String(base + offset);
};

const clampNumber = (value, min, max) => Math.min(max, Math.max(min, value));

/* ------------------------------------------------------------------ *
 * Odczyt i zapis formularza
 * ------------------------------------------------------------------ */

function readForm() {
  const num = (id) => toNumber($(`in-${id}`).value, 0);
  return {
    capitalStart: num('capitalStart'),
    monthly: num('monthly'),
    monthlyGrowth: num('monthlyGrowth') / 100,
    years: num('years'),
    returnMode: $('in-returnMode').value,
    annualReturn: num('annualReturn') / 100,
    inflation: num('inflation') / 100,
    taxMode: $('in-taxMode').value,
    annualLimit: num('annualLimit'),
    expensesToday: num('expensesToday'),
    targetExpenses: num('targetExpenses'),
    swr: num('swr') / 100,
    payoutYears: num('payoutYears'),
    spread: num('spread') / 100,
    paths: num('paths'),
    sigma: num('sigma') / 100,
    seed: num('seed'),
    payoutMonthly: num('payoutMonthly'),
  };
}

function writeForm(values) {
  const percent = (value) => (Number(value) * 100).toFixed(2).replace(/\.?0+$/, '');
  const map = {
    capitalStart: values.capitalStart,
    monthly: values.monthly,
    monthlyGrowth: percent(values.monthlyGrowth),
    years: values.years,
    annualReturn: percent(values.annualReturn),
    inflation: percent(values.inflation),
    annualLimit: values.annualLimit,
    expensesToday: values.expensesToday,
    targetExpenses: values.targetExpenses,
    swr: percent(values.swr),
    payoutYears: values.payoutYears,
    spread: percent(values.spread),
    paths: values.paths,
    sigma: percent(values.sigma),
    seed: values.seed,
    payoutMonthly: values.payoutMonthly,
  };
  for (const [id, value] of Object.entries(map)) {
    const input = $(`in-${id}`);
    if (input && value !== undefined) input.value = value;
  }
  $('in-returnMode').value = values.returnMode || 'nominal';
  $('in-taxMode').value = values.taxMode || 'belka';
  state.payoutTouched = true;
  state.limitTouched = true;
  syncAllSliders();
  syncConditionalFields();
}

function syncSlider(id) {
  const slider = $(`sl-${id}`);
  const input = $(`in-${id}`);
  if (!slider || !input) return;
  const value = toNumber(input.value, 0);
  slider.value = String(clampNumber(value, Number(slider.min), Number(slider.max)));
}

function syncAllSliders() {
  for (const id of Object.keys(SLIDERS)) syncSlider(id);
}

function syncConditionalFields() {
  const mode = $('in-taxMode').value;
  const limitField = $('field-limit');
  if (limitField) limitField.hidden = !(mode === 'ike' || mode === 'ikze');
}

/* ------------------------------------------------------------------ *
 * Obliczenia
 * ------------------------------------------------------------------ */

function computeAll() {
  const raw = readForm();
  const prepared = prepareInput(raw);
  const sim = simulate(prepared);
  const scen = scenarios(prepared);
  const mc = monteCarlo(prepared);

  const targetRow = sim.summary.reachedYear !== null ? sim.rows[sim.summary.reachedYear] : null;
  const capitalForPayout = targetRow ? targetRow.netReal : sim.summary.capitalNetReal;
  const payout = payoutPlan({
    capital: capitalForPayout,
    monthlyWithdrawal: raw.payoutMonthly,
    realReturn: prepared.realReturn,
    years: prepared.payoutYears,
    payoutTaxRate: sim.rates.payout,
    inflation: prepared.inflation,
  });
  const sensitivity = payoutSensitivity({
    capital: capitalForPayout,
    monthlyWithdrawal: raw.payoutMonthly,
    payoutTaxRate: sim.rates.payout,
    years: prepared.payoutYears,
  });

  const missing = sim.summary.reachedYear === null
    ? solveMissingMonthly(prepared, sim.summary.fireNumber)
    : 0;

  return { raw, prepared, sim, scen, mc, payout, sensitivity, missing, capitalForPayout };
}

/* ------------------------------------------------------------------ *
 * Renderowanie
 * ------------------------------------------------------------------ */

function setKpi(id, text, tone) {
  const el = $(`kpi-${id}`);
  if (!el) return;
  el.textContent = text;
  el.classList.remove('ok', 'warn', 'bad');
  if (tone) el.classList.add(tone);
}

function renderKpis(data) {
  const { sim, mc, missing } = data;
  const summary = sim.summary;

  if (summary.reachedYear === 0) {
    setKpi('rok', 'już dziś', 'ok');
    $('kpi-rok-note').textContent = 'kapitał pokrywa wydatki';
  } else if (summary.reachedYear === null) {
    setKpi('rok', 'poza horyzontem', 'bad');
    $('kpi-rok-note').textContent = `cel nieosiągnięty w ${data.prepared.years} ${latForm(data.prepared.years)}`;
  } else {
    setKpi('rok', `${yearLabel(summary.reachedYear)}`, 'ok');
    $('kpi-rok-note').textContent = `za ${summary.reachedYear} ${latForm(summary.reachedYear)} · kapitał ${formatPLN(summary.fireNumber)}`;
  }

  if (summary.reachedYear !== null) {
    setKpi('brakuje', '0 zł', 'ok');
  } else {
    setKpi('brakuje', `+${formatPLN(Math.ceil(missing))}`, 'warn');
  }

  setKpi('kapital', formatPLN(summary.capitalNetReal), null);
  $('kpi-kapital-note').textContent = `realnie · nominalnie ${formatPLN(summary.capitalNetNominal)}`;

  setKpi('podatek', formatPLN(summary.tax), null);
  $('kpi-podatek-note').textContent = `${summary.taxLabel} · zysk ${formatPLN(summary.gains)}`;

  setKpi('szansa', pct(mc.successRate, 0), mc.successRate >= 0.7 ? 'ok' : mc.successRate >= 0.4 ? 'warn' : 'bad');
  $('kpi-szansa-note').textContent = `${mc.paths} ścieżek · ziarno ${mc.seed}`;
}

function renderSentence(data) {
  const { sim, mc, prepared, missing } = data;
  const summary = sim.summary;
  const el = $('result-sentence');
  if (!el) return;

  const parts = [];
  parts.push(
    `Za ${prepared.years} ${latForm(prepared.years)} kapitał to <strong>${formatPLN(summary.capitalNominal)}</strong> nominalnie, ` +
      `czyli <strong>${formatPLN(summary.capitalNetReal)}</strong> po podatku i inflacji.`,
  );

  if (summary.reachedYear === 0) {
    parts.push(`Cel <strong>${formatPLN(summary.fireNumber)}</strong> masz już dziś.`);
  } else if (summary.reachedYear !== null) {
    parts.push(
      `Cel <strong>${formatPLN(summary.fireNumber)}</strong> (${(summary.fireNumber / Math.max(1, prepared.expensesToday * 12)).toLocaleString('pl-PL', { maximumFractionDigits: 1 })} lat dzisiejszych wydatków) ` +
        `osiągasz w <strong>${yearLabel(summary.reachedYear)}</strong>, za ${summary.reachedYear} ${latForm(summary.reachedYear)}.`,
    );
  } else {
    parts.push(
      `Cel <strong>${formatPLN(summary.fireNumber)}</strong> jest poza horyzontem — żeby zdążyć, ` +
        `brakuje <strong>${formatPLN(Math.ceil(missing))} miesięcznie</strong>.`,
    );
  }

  if (summary.limitExceeded) {
    parts.push(
      `<span class="muted">Wpłaty przekraczają roczny limit ${formatPLN(prepared.annualLimit)}, nadwyżka jest opodatkowana.</span>`,
    );
  }

  parts.push(
    `<span class="muted">W ${pct(mc.successRate, 0)} z ${mc.paths} losowych ścieżek (zmienność ${pct(mc.sigma, 0)}) cel jest osiągnięty.</span>`,
  );

  el.innerHTML = parts.join(' ');
}

function renderCharts(data) {
  const { sim, scen, mc, payout, prepared } = data;
  const rows = sim.rows;
  const labels = rows.map((row) => String(row.year));
  const target = { value: sim.summary.fireNumber, label: `cel ${formatPLN(sim.summary.fireNumber)}` };

  drawChart($('chart-panel'), {
    labels,
    series: [
      { name: 'Nominalnie', values: rows.map((row) => row.value), color: 'var(--chart-1)', fill: 'rgba(79,140,255,.10)' },
      { name: 'Realnie', values: rows.map((row) => row.netReal), color: 'var(--chart-2)' },
      { name: 'Wpłacone', values: rows.map((row) => row.basis), color: 'var(--chart-3)', dashed: true, width: 1.5 },
    ],
    target,
    formatValue: (value) => formatPLN(value),
  });
  $('chart-panel').setAttribute(
    'aria-label',
    `Wykres kapitału w czasie: po ${prepared.years} latach ${formatPLN(sim.summary.capitalNominal)} nominalnie, ` +
      `${formatPLN(sim.summary.capitalNetReal)} realnie. Cel ${formatPLN(sim.summary.fireNumber)}.`,
  );

  drawChart($('chart-projekcja'), {
    labels,
    series: [
      { name: 'Nominalnie', values: rows.map((row) => row.value), color: 'var(--chart-1)', fill: 'rgba(79,140,255,.10)' },
      { name: 'Realnie netto', values: rows.map((row) => row.netReal), color: 'var(--chart-2)' },
      { name: 'Wpłacone', values: rows.map((row) => row.basis), color: 'var(--chart-3)', dashed: true, width: 1.5 },
    ],
    target,
    formatValue: (value) => formatPLN(value),
  });

  drawChart($('chart-scen'), {
    labels,
    series: scen.map((item) => ({
      name: item.name,
      values: item.result.rows.map((row) => row.netReal),
      color:
        item.key === 'pess' ? 'var(--chart-4)' : item.key === 'opt' ? 'var(--chart-2)' : 'var(--chart-1)',
      width: item.key === 'base' ? 2.5 : 1.8,
      dashed: item.key !== 'base',
    })),
    target,
    formatValue: (value) => formatPLN(value),
  });
  $('chart-scen').setAttribute(
    'aria-label',
    scen
      .map((item) => `${item.name}: ${formatPLN(item.capitalNetReal)} realnie`)
      .join(', '),
  );

  drawChart($('chart-mc'), {
    labels: mc.bands.map((band) => String(band.year)),
    bands: [
      {
        lower: mc.bands.map((band) => band.p10),
        upper: mc.bands.map((band) => band.p90),
        color: 'var(--chart-band)',
      },
    ],
    series: [
      { name: 'Mediana', values: mc.bands.map((band) => band.p50), color: 'var(--chart-1)' },
      { name: '10. percentyl', values: mc.bands.map((band) => band.p10), color: 'var(--chart-4)', dashed: true, width: 1.5 },
      { name: '90. percentyl', values: mc.bands.map((band) => band.p90), color: 'var(--chart-2)', dashed: true, width: 1.5 },
    ],
    target,
    formatValue: (value) => formatPLN(value),
  });

  const payoutRows = payout.rows;
  let cumulative = 0;
  const cumulativeSeries = payoutRows.map((row) => {
    cumulative += row.withdrawalNet;
    return cumulative;
  });
  drawChart($('chart-wyplata'), {
    labels: payoutRows.map((row) => String(row.year)),
    series: [
      { name: 'Kapitał', values: payoutRows.map((row) => row.end), color: 'var(--chart-1)', fill: 'rgba(79,140,255,.10)' },
      { name: 'Wypłacone narastająco', values: cumulativeSeries, color: 'var(--chart-3)', dashed: true, width: 1.5 },
    ],
    formatValue: (value) => formatPLN(value),
  });
}

function cell(text, className) {
  const td = document.createElement('td');
  td.textContent = text;
  if (className) td.className = className;
  return td;
}

function renderProjectionTable(sim) {
  const body = $('table-projekcja').querySelector('tbody');
  const fragment = document.createDocumentFragment();
  for (const row of sim.rows) {
    const tr = document.createElement('tr');
    if (row.year === sim.summary.reachedYear) tr.className = 'is-target';
    tr.append(
      cell(String(row.year)),
      cell(formatPLN(row.value)),
      cell(formatPLN(row.basis)),
      cell(formatPLN(row.gains)),
      cell(`−${formatPLN(row.tax)}`, row.tax > 0 ? 'neg' : ''),
      cell(formatPLN(row.net)),
      cell(formatPLN(row.netReal), row.netReal > 0 ? 'pos' : ''),
    );
    fragment.append(tr);
  }
  body.replaceChildren(fragment);
}

function renderScenarioTable(scen) {
  const body = $('table-scen').querySelector('tbody');
  const fragment = document.createDocumentFragment();
  for (const item of scen) {
    const tr = document.createElement('tr');
    tr.append(
      cell(item.name),
      cell(pct(item.nominalReturn)),
      cell(pct(item.realReturn)),
      cell(item.reachedYear === null ? 'poza horyzontem' : yearLabel(item.reachedYear)),
      cell(formatPLN(item.capitalNetReal), item.capitalNetReal > 0 ? 'pos' : ''),
      cell(formatPLN(item.tax)),
    );
    fragment.append(tr);
  }
  body.replaceChildren(fragment);
}

function renderMcSummary(mc) {
  const el = $('mc-summary');
  if (!el) return;
  el.textContent =
    `${mc.paths} ścieżek, ziarno ${mc.seed}, zmienność ${pct(mc.sigma, 0)}. ` +
    `Na koniec: 10. percentyl ${formatPLN(mc.finalP10)}, mediana ${formatPLN(mc.finalP50)}, ` +
    `90. percentyl ${formatPLN(mc.finalP90)}. Cel ${formatPLN(mc.fireNumber)} osiąga ${pct(mc.successRate, 0)} ścieżek.`;
}

function renderPayout(data) {
  const { payout, prepared, sim } = data;
  const sentence = $('payout-sentence');
  const rate = data.capitalForPayout > 0 ? (data.raw.payoutMonthly * 12) / data.capitalForPayout : 0;
  const lastsText =
    payout.depletedYear === null
      ? `Kapitał wystarcza na całe ${prepared.payoutYears} ${latForm(prepared.payoutYears)}.`
      : `Kapitał kończy się w ${payout.depletedYear}. roku wypłaty.`;
  sentence.innerHTML =
    `Start: <strong>${formatPLN(data.capitalForPayout)}</strong> realnie ` +
    `(${sim.summary.reachedYear !== null ? `kapitał z roku celu ${yearLabel(sim.summary.reachedYear)}` : 'kapitał po horyzoncie'}). ` +
    `Wypłata ${formatPLN(data.raw.payoutMonthly)} miesięcznie to ${pct(rate, 1)} kapitału rocznie. ${lastsText} ` +
    `Najwyższa wypłata, która przetrwa ${prepared.payoutYears} ${latForm(prepared.payoutYears)}: <strong>${formatPLN(payout.sustainableMonthly)}</strong> ` +
    `miesięcznie (${pct(payout.sustainableRate, 1)} kapitału).`;

  const body = $('table-wyplata').querySelector('tbody');
  const fragment = document.createDocumentFragment();
  for (const row of data.sensitivity) {
    const tr = document.createElement('tr');
    const lasts = row.lasts === Infinity ? 'bez końca' : `${row.lasts} ${latForm(row.lasts)}`;
    const ocena =
      row.lasts === Infinity || row.lasts >= prepared.payoutYears
        ? 'wystarczy'
        : row.lasts >= prepared.payoutYears * 0.6
          ? 'ryzyko'
          : 'za krótko';
    const td = cell(ocena, ocena === 'wystarczy' ? 'pos' : ocena === 'za krótko' ? 'neg' : '');
    tr.append(cell(pct(row.realReturn)), cell(lasts), td);
    fragment.append(tr);
  }
  body.replaceChildren(fragment);
}

/* ------------------------------------------------------------------ *
 * Eksport
 * ------------------------------------------------------------------ */

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function exportCsv(data) {
  const { sim, prepared } = data;
  const header = [
    'Rok',
    'Kapital nominalnie',
    'Wplacone narastajaco',
    'Zysk',
    'Podatek',
    'Netto',
    'Netto realnie',
    'Inflacja narastajaco',
  ];
  const num = (value) => value.toFixed(2).replace('.', ',');
  const lines = [header.join(';')];
  for (const row of sim.rows) {
    lines.push(
      [
        row.year,
        num(row.value),
        num(row.basis),
        num(row.gains),
        num(row.tax),
        num(row.net),
        num(row.netReal),
        num(row.inflationFactor),
      ].join(';'),
    );
  }
  lines.push('');
  lines.push(`Model;stopa nominalna ${num(prepared.nominalReturn * 100)}%;inflacja ${num(prepared.inflation * 100)}%;podatek ${sim.summary.taxLabel}`);
  lines.push('Zastrzezenie;symulacja, nie porada inwestycyjna');
  download('symulator-fire-projekcja.csv', `\uFEFF${lines.join('\r\n')}`, 'text/csv;charset=utf-8');
}

/* ------------------------------------------------------------------ *
 * Zapisane scenariusze (localStorage)
 * ------------------------------------------------------------------ */

function loadSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    state.saved = Array.isArray(parsed) ? parsed : [];
  } catch {
    state.saved = [];
  }
}

function persistSaved() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.saved));
  } catch {
    /* tryb prywatny: zapis może być zablokowany, symulator działa dalej */
  }
}

function renderSaved() {
  const body = $('table-saved').querySelector('tbody');
  const fragment = document.createDocumentFragment();
  for (const item of state.saved) {
    const tr = document.createElement('tr');
    const name = document.createElement('td');
    name.textContent = item.name;
    const date = document.createElement('td');
    date.textContent = new Date(item.date).toLocaleString('pl-PL', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const actions = document.createElement('td');
    const box = document.createElement('div');
    box.className = 'row-actions';
    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'btn';
    loadBtn.textContent = 'Wczytaj';
    loadBtn.addEventListener('click', () => {
      writeForm(item.values);
      update();
    });
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn';
    delBtn.textContent = 'Usuń';
    delBtn.addEventListener('click', () => {
      state.saved = state.saved.filter((entry) => entry.id !== item.id);
      persistSaved();
      renderSaved();
    });
    box.append(loadBtn, delBtn);
    actions.append(box);
    tr.append(name, date, actions);
    fragment.append(tr);
  }
  body.replaceChildren(fragment);
  $('saved-empty').hidden = state.saved.length > 0;
}

function saveCurrent() {
  const nameInput = $('in-scenName');
  const raw = readForm();
  const name = (nameInput.value || '').trim() || `Scenariusz ${state.saved.length + 1}`;
  state.saved.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.slice(0, 40),
    date: new Date().toISOString(),
    values: raw,
  });
  state.saved = state.saved.slice(0, 20);
  persistSaved();
  renderSaved();
  nameInput.value = '';
}

/* ------------------------------------------------------------------ *
 * Główna pętla
 * ------------------------------------------------------------------ */

function renderAll(data) {
  state.last = data;
  renderKpis(data);
  renderSentence(data);
  renderCharts(data);
  renderProjectionTable(data.sim);
  renderScenarioTable(data.scen);
  renderMcSummary(data.mc);
  renderPayout(data);
}

function update() {
  try {
    const data = computeAll();
    renderAll(data);
  } catch (error) {
    const el = $('result-sentence');
    if (el) el.textContent = 'Nie udało się policzyć — sprawdź, czy pola zawierają liczby.';
    console.error(error);
  }
}

let timer = null;
function scheduleUpdate() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(update, 90);
}

function initTabs() {
  const tabs = Array.from(document.querySelectorAll('.tab'));
  const views = tabs.map((tab) => $(tab.getAttribute('aria-controls')));

  const activate = (index, focus = false) => {
    tabs.forEach((tab, i) => {
      const selected = i === index;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      const view = $(tab.getAttribute('aria-controls'));
      if (view) view.hidden = !selected;
      if (selected && focus) tab.focus();
    });
    // Wykresy rysowane w ukrytym kontenerze mają zły rozmiar — przerysowujemy po pokazaniu.
    requestAnimationFrame(() => {
      views.forEach((view) => {
        if (!view || view.hidden) return;
        view.querySelectorAll('canvas').forEach(redrawChart);
      });
    });
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activate(index));
    tab.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : (index - 1 + tabs.length) % tabs.length;
      activate(next, true);
    });
  });
}

function initFields() {
  for (const [id, range] of Object.entries(SLIDERS)) {
    const input = $(`in-${id}`);
    const slider = $(`sl-${id}`);
    if (!input || !slider) continue;
    slider.min = String(range.min);
    slider.max = String(range.max);
    input.addEventListener('input', () => {
      syncSlider(id);
      scheduleUpdate();
    });
    slider.addEventListener('input', () => {
      input.value = slider.value;
      if (id === 'payoutMonthly') state.payoutTouched = true;
      if (id === 'targetExpenses' && !state.payoutTouched) {
        const payout = $('in-payoutMonthly');
        if (payout) {
          payout.value = slider.value;
          syncSlider('payoutMonthly');
        }
      }
      scheduleUpdate();
    });
  }

  const others = [
    'monthlyGrowth',
    'expensesToday',
    'annualLimit',
    'paths',
    'sigma',
    'seed',
    'payoutYears',
    'spread',
  ];
  for (const id of others) {
    const input = $(`in-${id}`);
    if (!input) continue;
    input.addEventListener('input', () => {
      if (id === 'annualLimit') state.limitTouched = true;
      scheduleUpdate();
    });
  }

  $('in-payoutMonthly').addEventListener('input', () => {
    state.payoutTouched = true;
    syncSlider('payoutMonthly');
    scheduleUpdate();
  });

  $('in-targetExpenses').addEventListener('input', () => {
    if (state.payoutTouched) return;
    const payout = $('in-payoutMonthly');
    if (payout) {
      payout.value = $('in-targetExpenses').value;
      syncSlider('payoutMonthly');
    }
  });

  $('in-returnMode').addEventListener('change', scheduleUpdate);

  $('in-taxMode').addEventListener('change', () => {
    const mode = $('in-taxMode').value;
    if (!state.limitTouched && (mode === 'ike' || mode === 'ikze')) {
      $('in-annualLimit').value = String(mode === 'ikze' ? LIMIT_IKZE_2026 : LIMIT_IKE_2026);
    }
    syncConditionalFields();
    scheduleUpdate();
  });
}

function initButtons() {
  $('btn-csv').addEventListener('click', () => state.last && exportCsv(state.last));
  $('btn-png').addEventListener('click', () => downloadCanvasPNG($('chart-projekcja'), 'symulator-fire-projekcja.png'));
  $('btn-png-scen').addEventListener('click', () => downloadCanvasPNG($('chart-scen'), 'symulator-fire-scenariusze.png'));
  $('btn-png-mc').addEventListener('click', () => downloadCanvasPNG($('chart-mc'), 'symulator-fire-monte-carlo.png'));
  $('btn-png-wyplata').addEventListener('click', () => downloadCanvasPNG($('chart-wyplata'), 'symulator-fire-wyplata.png'));
  $('btn-save').addEventListener('click', saveCurrent);
  $('btn-clear').addEventListener('click', () => {
    state.saved = [];
    persistSaved();
    renderSaved();
  });
  $('btn-reset').addEventListener('click', () => {
    writeForm({
      ...DOMYSLNE,
      annualReturn: DOMYSLNE.annualReturn,
      payoutMonthly: DOMYSLNE.targetExpenses,
    });
    state.payoutTouched = false;
    state.limitTouched = false;
    update();
  });
}

function init() {
  initTabs();
  initFields();
  initButtons();
  loadSaved();
  renderSaved();
  syncAllSliders();
  syncConditionalFields();
  update();

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      document.querySelectorAll('canvas').forEach(redrawChart);
    }, 120);
  });

  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  if (dark.addEventListener) {
    dark.addEventListener('change', () => document.querySelectorAll('canvas').forEach(redrawChart));
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
