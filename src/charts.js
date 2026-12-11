/**
 * Własny renderer wykresów na canvas. Zero zależności, zero CDN.
 * Obsługuje serie liniowe, pasma percentyli, linię celu i podpowiedź po najechaniu.
 */

const PAD = { left: 66, right: 14, top: 14, bottom: 30 };

function cssVar(name, fallback) {
  if (typeof getComputedStyle !== 'function') return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

/** Canvas nie rozumie `var(--x)` — zamieniamy na konkretny kolor. */
export function resolveColor(value, fallback = '#888888') {
  if (typeof value !== 'string') return fallback;
  const match = value.trim().match(/^var\(\s*(--[a-zA-Z0-9-]+)\s*\)$/);
  if (!match) return value;
  return cssVar(match[1], fallback);
}

/** Ładne maksimum osi Y (1, 2, 2.5, 5, 10 × 10^n). */
export function niceMax(value) {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const base = Math.pow(10, exponent);
  const norm = value / base;
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  return step * base;
}

/** Formatowanie osi: zł w skali (tys. / mln). */
export function formatAxis(value) {
  const abs = Math.abs(value);
  if (abs >= 1e6) return `${(value / 1e6).toLocaleString('pl-PL', { maximumFractionDigits: 1 })} mln`;
  if (abs >= 1e3) return `${Math.round(value / 1e3).toLocaleString('pl-PL')} tys.`;
  return Math.round(value).toLocaleString('pl-PL');
}

/** Pełny format złotych. */
export function formatPLN(value, digits = 0) {
  return `${Number(value).toLocaleString('pl-PL', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })} zł`;
}

function roundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, h / 2, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Rysuje wykres.
 * spec = {
 *   labels: string[],
 *   series: [{ name, values, color, fill?, dashed?, width? }],
 *   bands: [{ lower, upper, color }],
 *   target: { value, label },
 *   formatValue?: (v) => string,
 *   height?: number,
 *   interactive?: boolean
 * }
 */
export function drawChart(canvas, spec) {
  if (!canvas || !canvas.getContext) return;
  const state = canvas.__chartState || {};
  canvas.__chartState = { spec, hover: state.hover ?? null };

  const render = () => {
    const { spec: current, hover } = canvas.__chartState;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(240, Math.round(rect.width || 320));
    const height = Math.max(160, Math.round(rect.height || 260));
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const labels = current.labels || [];
    const series = (current.series || []).filter((item) => item.values && item.values.length);
    const bands = current.bands || [];
    if (!labels.length || !series.length) return;

    const pad = width < 420 ? { ...PAD, left: 54, right: 10 } : PAD;
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    let max = 0;
    for (const item of series) for (const v of item.values) if (Number.isFinite(v)) max = Math.max(max, v);
    for (const band of bands) for (const v of band.upper) if (Number.isFinite(v)) max = Math.max(max, v);
    if (current.target && Number.isFinite(current.target.value)) max = Math.max(max, current.target.value);
    max = niceMax(max * 1.06) || 1;

    const colors = {
      grid: cssVar('--border', '#24313f'),
      text: cssVar('--muted', '#94a3b8'),
      surface: cssVar('--surface', '#141d27'),
      textStrong: cssVar('--text', '#e6edf3'),
    };

    const xAt = (index) =>
      labels.length === 1 ? pad.left + plotW / 2 : pad.left + (index * plotW) / (labels.length - 1);
    const yAt = (value) => pad.top + plotH - (Math.max(0, value) / max) * plotH;

    // Siatka i etykiety osi Y
    ctx.font = '11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    const steps = 4;
    for (let i = 0; i <= steps; i += 1) {
      const value = (max / steps) * i;
      const y = yAt(value);
      ctx.strokeStyle = colors.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, y + 0.5);
      ctx.lineTo(width - pad.right, y + 0.5);
      ctx.stroke();
      ctx.fillStyle = colors.text;
      ctx.fillText(formatAxis(value), pad.left - 8, y);
    }

    // Pasma (np. percentyle 10-90)
    for (const band of bands) {
      ctx.beginPath();
      band.upper.forEach((value, index) => {
        const x = xAt(index);
        const y = yAt(value);
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      for (let index = band.lower.length - 1; index >= 0; index -= 1) {
        ctx.lineTo(xAt(index), yAt(band.lower[index]));
      }
      ctx.closePath();
      ctx.fillStyle = resolveColor(band.color, 'rgba(79,140,255,.16)');
      ctx.fill();
    }

    // Linia celu
    if (current.target && Number.isFinite(current.target.value)) {
      const y = yAt(current.target.value);
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = cssVar('--warn', '#f0b429');
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = cssVar('--warn', '#f0b429');
      ctx.textAlign = 'left';
      ctx.font = '11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
      const label = current.target.label || 'cel';
      const textWidth = ctx.measureText(label).width;
      ctx.fillStyle = colors.surface;
      roundedRect(ctx, pad.left + 4, y - 15, textWidth + 10, 15, 4);
      ctx.fill();
      ctx.fillStyle = cssVar('--warn', '#f0b429');
      ctx.fillText(label, pad.left + 9, y - 7.5);
    }

    // Serie
    for (const item of series) {
      if (item.fill) {
        ctx.beginPath();
        item.values.forEach((value, index) => {
          const x = xAt(index);
          const y = yAt(value);
          if (index === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.lineTo(xAt(item.values.length - 1), yAt(0));
        ctx.lineTo(xAt(0), yAt(0));
        ctx.closePath();
        ctx.fillStyle = resolveColor(item.fill, 'rgba(79,140,255,.1)');
        ctx.fill();
      }
      ctx.save();
      if (item.dashed) ctx.setLineDash([6, 4]);
      ctx.strokeStyle = resolveColor(item.color, '#4f8cff');
      ctx.lineWidth = item.width || 2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      item.values.forEach((value, index) => {
        const x = xAt(index);
        const y = yAt(value);
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Etykiety osi X
    ctx.fillStyle = colors.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const maxLabels = width < 420 ? 4 : 7;
    const stride = Math.max(1, Math.ceil(labels.length / maxLabels));
    labels.forEach((label, index) => {
      if (index % stride !== 0 && index !== labels.length - 1) return;
      const x = xAt(index);
      const text = String(label);
      const w = ctx.measureText(text).width;
      ctx.fillText(text, Math.min(width - pad.right - w / 2, Math.max(pad.left + w / 2, x)), height - pad.bottom + 8);
    });

    // Podpowiedź
    if (hover !== null && hover >= 0 && hover < labels.length && current.interactive !== false) {
      const x = xAt(hover);
      ctx.save();
      ctx.strokeStyle = colors.text;
      ctx.globalAlpha = 0.5;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x, pad.top);
      ctx.lineTo(x, pad.top + plotH);
      ctx.stroke();
      ctx.restore();

      const rows = series.map((item) => ({
        name: item.name,
        color: resolveColor(item.color, '#4f8cff'),
        value: item.values[hover],
      }));
      const format = current.formatValue || formatPLN;
      const title = String(labels[hover]);
      ctx.font = '12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
      const lineHeight = 17;
      const boxW = Math.min(
        width - 16,
        Math.max(
          ctx.measureText(title).width,
          ...rows.map((row) => ctx.measureText(`${row.name}: ${format(row.value)}`).width),
        ) + 24,
      );
      const boxH = 14 + rows.length * lineHeight;
      let boxX = x + 12;
      if (boxX + boxW > width - 6) boxX = x - boxW - 12;
      boxX = Math.max(6, boxX);
      const boxY = pad.top + 6;

      ctx.fillStyle = colors.surface;
      ctx.strokeStyle = colors.grid;
      roundedRect(ctx, boxX, boxY, boxW, boxH, 8);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = colors.textStrong;
      ctx.fillText(title, boxX + 10, boxY + 6);
      rows.forEach((row, index) => {
        const y = boxY + 6 + (index + 1) * lineHeight;
        ctx.fillStyle = row.color;
        ctx.beginPath();
        ctx.arc(boxX + 13, y + 6, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = colors.textStrong;
        ctx.fillText(`${row.name}: ${format(row.value)}`, boxX + 22, y);
      });

      series.forEach((item) => {
        ctx.fillStyle = resolveColor(item.color, '#4f8cff');
        ctx.beginPath();
        ctx.arc(x, yAt(item.values[hover]), 3.5, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  };

  render();

  if (!canvas.__chartBound) {
    canvas.__chartBound = true;
    const onMove = (event) => {
      const state2 = canvas.__chartState;
      if (!state2 || state2.spec.interactive === false) return;
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(240, Math.round(rect.width || 320));
      const pad = width < 420 ? { ...PAD, left: 54, right: 10 } : PAD;
      const plotW = width - pad.left - pad.right;
      const x = event.clientX - rect.left;
      const labels = state2.spec.labels || [];
      if (!labels.length) return;
      const ratio = (x - pad.left) / plotW;
      const index = Math.round(ratio * (labels.length - 1));
      const clamped = Math.min(labels.length - 1, Math.max(0, index));
      if (state2.hover !== clamped) {
        canvas.__chartState = { ...state2, hover: clamped };
        canvas.dispatchEvent(new CustomEvent('chart:hover'));
      }
    };
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerleave', () => {
      const state2 = canvas.__chartState;
      if (state2 && state2.hover !== null) {
        canvas.__chartState = { ...state2, hover: null };
        canvas.dispatchEvent(new CustomEvent('chart:hover'));
      }
    });
    canvas.addEventListener('chart:hover', render);
  }
  canvas.__chartRender = render;
}

/** Ponowne rysowanie po zmianie rozmiaru lub motywu. */
export function redrawChart(canvas) {
  if (canvas && canvas.__chartRender) canvas.__chartRender();
}

/** Zapis wykresu jako PNG (pobranie pliku). */
export function downloadCanvasPNG(canvas, filename) {
  if (!canvas) return;
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }, 'image/png');
}
