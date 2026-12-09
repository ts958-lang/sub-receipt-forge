/* ---------- helpers ---------- */
export const ALC = /\b(beer|ale|ipa|lager|stout|pilsner|wine|pinot|cabernet|merlot|chardonnay|sauvignon|ros[eé]|prosecco|champagne|cocktail|margarita|martini|mojito|whiske?y|bourbon|vodka|gin|rum|tequila|mezcal|sake|spritz|negroni|old fashioned|sangria|cider|shot|bubbly|mimosa|bellini)\b/i;
export const fmt = c => (c < 0 ? "-" : "") + "$" + (Math.abs(c) / 100).toFixed(2);
export const toC = v => { const n = parseFloat(String(v).replace(/[$,]/g, "")); return isFinite(n) ? Math.round(n * 100) : 0; };
export const num = v => { const n = parseFloat(v); return isFinite(n) && n > 0 ? n : 1; };
export const lineC = it => Math.round(it.qty * it.unit);
export const sumA = a => a.reduce((x, y) => x + y, 0);

/* Largest-remainder allocation: parts always sum to exactly `total` cents. */
export function alloc(total, weights) {
  const s = sumA(weights);
  if (!s || !total) return weights.map(() => 0);
  const raw = weights.map(w => total * w / s), fl = raw.map(Math.floor);
  let rem = total - sumA(fl);
  raw.map((r, i) => [r - fl[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, i]) => { if (rem-- > 0) fl[i]++; });
  return fl;
}


/* ---------- math ---------- */
export function calc(S) {
  const ids = S.people.map(p => p.id), per = {};
  S.people.forEach(p => per[p.id] = { p, lines: [], sub: 0, alc: 0 });
  let itemsSub = 0, unassigned = 0;
  S.items.forEach(it => {
    const line = lineC(it); itemsSub += line;
    const who = it.assigned.filter(id => per[id]);
    if (!who.length) { unassigned += line; return; }
    alloc(line, who.map(() => 1)).forEach((share, k) => {
      const d = per[who[k]]; d.sub += share; if (it.alcohol) d.alc += share;
      d.lines.push({ name: it.name || "(unnamed)", qty: it.qty, line, share, n: who.length, alc: it.alcohol });
    });
  });
  const subs = ids.map(id => per[id].sub), taxA = alloc(S.tax, subs), tipA = alloc(S.tip, subs);
  ids.forEach((id, k) => {
    const d = per[id]; d.tax = taxA[k]; d.tip = tipA[k]; d.total = d.sub + d.tax + d.tip;
    const ratio = d.sub ? d.alc / d.sub : 0;
    d.alcAll = d.alc + Math.round(d.tax * ratio) + Math.round(d.tip * ratio);
    d.reimb = d.total - d.alcAll;
  });
  const master = itemsSub + S.tax + S.tip, got = sumA(ids.map(id => per[id].total));
  return { list: ids.map(id => per[id]), itemsSub, unassigned, master, got, ok: got === master && unassigned === 0 && ids.length > 0 };
}

