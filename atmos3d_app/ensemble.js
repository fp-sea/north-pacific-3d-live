// The ensembles (export_ensemble.py; user request 2026-12-13): ECMWF ENS (50 members) and GEFS (31), alone or
// together as a grand ensemble, as spaghetti plots. Pure, no imports: node --test loads it.
//
// A step's file (ensemble/<model>/f<HHH>.i16.gz) holds, per field (index "fields" order: mslp, gh500), the members'
// mean as u16 codes, then per field each member's difference from it as i16 codes:
// value = offset + (mean + diff) * res.

// The two models' colours in "both" (red ECMWF, blue GEFS, as on the prototype the user saw, 2026-12-13).
// aifsens (ECMWF's AI ensemble, 2026-12-13) amber: apart from red and blue for colour-blind eyes too (green next to
// red wouldn't be). ENS_MODELS: the order they're listed, drawn and written in a link.
export const MODEL_COLORS = { ecmwf: "#e0524a", gefs: "#3b82d6", aifsens: "#e8a91c" };
export const ENS_MODELS = ["ecmwf", "gefs", "aifsens"];
export const MODEL_NAMES = { ecmwf: "ECMWF", gefs: "GEFS", aifsens: "AIFS ENS" };
// The 500 mb lines on offer (m), and each one's colour when one model is shown: cold to warm, so 546 reads as the
// cold one and 576 as the summer-ridge one. 5640 m (564 dam) is the line forecasters watch most: roughly where the
// jet and the storm track run in the cool season.
export const GH_LINES = [5460, 5520, 5580, 5640, 5700, 5760];
export const GH_LINE_COLORS = { 5460: "#3f6fd8", 5520: "#2b9fb4", 5580: "#3a9e57", 5640: "#e07b22", 5700: "#d0413b", 5760: "#9a3fb4" };
export const ISOBAR_COLOR = "#8a55d8";
export const ISOBARS = [970, 980, 990, 996, 1000, 1004, 1008, 1012, 1016, 1020, 1024, 1028];

// codes: the step file as Uint16Array; returns {members, mslp: [Float32Array per member], gh500: [...], mean: {mslp, gh500}}
// in SI units (Pa, m).
export function decodeStep(codes, fields, members, n) {
  const names = Object.keys(fields);
  const diffs = new Int16Array(codes.buffer, codes.byteOffset + names.length * n * 2, names.length * members.length * n);
  const out = { members, mean: {} };
  names.forEach((name, k) => {
    const { offset, res } = fields[name], mean = codes.subarray(k * n, (k + 1) * n);
    out.mean[name] = Float32Array.from(mean, (c) => offset + c * res);
    out[name] = members.map((_, m) => {
      const a = new Float32Array(n), base = (k * members.length + m) * n;
      for (let p = 0; p < n; p++) a[p] = offset + (mean[p] + diffs[base + p]) * res;
      return a;
    });
  });
  return out;
}

// The step to show for a model at a valid time: the nearest of its steps within half a step (never blended: a
// member's lines between two steps would be invented). {h, file, members} or null. A step is 6 hours to day 7 and
// 12 after (model.planned, the export's schedule, 2026-12-16): half the gap on the side of the time asked for.
export function stepFor(model, validMs, every = 6) {
  if (!model?.steps?.length) return null;
  const h = (validMs - Date.parse(model.init)) / 3600e3;
  let best = null;
  for (const s of model.steps) if (best == null || Math.abs(s - h) < Math.abs(best - h)) best = s;
  if (Math.abs(best - h) > gapAt(model.planned, best, h >= best ? 1 : -1, every) / 2 + 1e-6) return null;
  const all = Array.from({ length: model.members }, (_, i) => i);
  return { h: best, file: model.files[String(best)], members: model.step_members?.[String(best)] ?? null, all };
}

// The planned gap (h) from step s to its neighbour on side dir (+1 later, -1 earlier); `every` without a plan or past
// its ends.
export function gapAt(planned, s, dir, every = 6) {
  const i = planned?.indexOf(s) ?? -1, j = i + dir;
  return i >= 0 && j >= 0 && j < planned.length ? Math.abs(planned[j] - s) : every;
}

// One contour of a field on a regular grid: segments [[fj0, fi0, fj1, fi1], ...] in fractional grid indices
// (marching squares; a saddle cell joins by the cell's mean).
export function contour(v, nlat, nlon, level) {
  const segs = [];
  const at = (a, b) => (level - a) / (b - a);
  for (let j = 0; j < nlat - 1; j++) {
    for (let i = 0; i < nlon - 1; i++) {
      const a = v[j * nlon + i], b = v[j * nlon + i + 1], c = v[(j + 1) * nlon + i + 1], d = v[(j + 1) * nlon + i];
      if (!(Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && Number.isFinite(d))) continue;
      const code = (a >= level ? 8 : 0) | (b >= level ? 4 : 0) | (c >= level ? 2 : 0) | (d >= level ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const top = [j, i + at(a, b)], right = [j + at(b, c), i + 1], bottom = [j + 1, i + at(d, c)], left = [j + at(a, d), i];
      const add = (p, q) => segs.push([p[0], p[1], q[0], q[1]]);
      switch (code) {
        case 1: case 14: add(left, bottom); break;
        case 2: case 13: add(bottom, right); break;
        case 3: case 12: add(left, right); break;
        case 4: case 11: add(top, right); break;
        case 6: case 9: add(top, bottom); break;
        case 7: case 8: add(left, top); break;
        case 5: case 10: {
          const high = (a + b + c + d) / 4 >= level;
          if ((code === 5) === high) { add(left, top); add(bottom, right); } else { add(left, bottom); add(top, right); }
          break;
        }
      }
    }
  }
  return segs;
}

// Point by point over the members: the mean, the spread (standard deviation) and the fraction below a threshold.
export function memberStats(list, thr = null) {
  const n = list[0].length, k = list.length;
  const mean = new Float32Array(n), sd = new Float32Array(n), below = thr == null ? null : new Float32Array(n);
  for (let p = 0; p < n; p++) {
    let s = 0, s2 = 0, b = 0;
    for (let m = 0; m < k; m++) { const x = list[m][p]; s += x; s2 += x * x; if (below && x < thr) b++; }
    mean[p] = s / k; sd[p] = Math.sqrt(Math.max(0, s2 / k - (s / k) ** 2));
    if (below) below[p] = b / k;
  }
  return { mean, sd, below };
}

// The members of several models with each MODEL weighing the same (user decision 2026-12-13): groups is one list of
// members per model. mean: the average of the models' means; sd: the spread about that mean, each model's members
// weighted 1/(models x its members); below: the average of the models' shares below thr. Pooling members instead
// would let ECMWF's two 50-member ensembles, from the same starting states, outvote GEFS 100 to 31.
export function modelStats(groups, thr = null) {
  const st = groups.map((g) => memberStats(g, thr)), k = st.length, n = st[0].mean.length;
  const mean = new Float32Array(n), sd = new Float32Array(n), below = thr == null ? null : new Float32Array(n);
  for (let p = 0; p < n; p++) {
    let m = 0, b = 0;
    for (const s of st) { m += s.mean[p]; if (below) b += s.below[p]; }
    m /= k;
    let v = 0;
    for (const s of st) v += s.sd[p] ** 2 + (s.mean[p] - m) ** 2;
    mean[p] = m; sd[p] = Math.sqrt(v / k);
    if (below) below[p] = b / k;
  }
  return { mean, sd, below };
}

// A model's colour as [r, g, b] 0-1, and a member's line colour: one model, by the line's own colour; several, by model.
export function rgb(css) {
  const x = parseInt(css.slice(1), 16);
  return [((x >> 16) & 255) / 255, ((x >> 8) & 255) / 255, (x & 255) / 255];
}
export function lineColor(multi, model, kind, value) {
  if (multi) return MODEL_COLORS[model];
  return kind === "gh500" ? GH_LINE_COLORS[value] ?? "#e07b22" : ISOBAR_COLOR;
}

// How sure, in words, from the 500 mb spread at a point (m): the bands forecasters use loosely (day 1-2 spreads are
// ~10-20 m, a week out 60-120 m over the Pacific). For the plume's caption, not a verdict.
export function spreadWords(sdM) {
  if (!Number.isFinite(sdM)) return "";
  return sdM < 20 ? "the members agree closely" : sdM < 45 ? "some disagreement" : sdM < 80 ? "wide disagreement" : "very wide disagreement: little skill in the details";
}

// The plume at a place (plumes.json): every member's value over the run's steps, one line each, coloured by model
// (both) or in the model's colour (one), each model's mean thick, a dashed line at the time on screen. Returns an SVG
// string (W x H px), or "" when there's nothing to draw. field: "mslp" (hPa) or "gh500" (m).
export function plumeSvg(plumes, place, field, models, nowMs, { W = 300, H = 150 } = {}) {
  const series = [];
  for (const m of models) {
    const P = plumes?.models?.[m], v = P?.places?.[place]?.[field], init = plumes?.inits?.[m];
    if (!v || !init) continue;
    const t = P.hours.map((h) => Date.parse(init) + h * 3600e3);
    series.push({ m, t, rows: v });
  }
  if (!series.length) return "";
  const all = series.flatMap((s) => s.rows.flat().filter((x) => x != null));
  const t0 = Math.min(...series.map((s) => s.t[0])), t1 = Math.max(...series.map((s) => s.t[s.t.length - 1]));
  let lo = Math.min(...all), hi = Math.max(...all);
  const pad = (hi - lo) * 0.06 || 1; lo -= pad; hi += pad;
  const L = 34, R = 6, T = 6, B = 18;
  const x = (t) => L + ((t - t0) / (t1 - t0 || 1)) * (W - L - R), y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const path = (t, row) => { let d = "", pen = false; row.forEach((v, k) => { if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${x(t[k]).toFixed(1)},${y(v).toFixed(1)}`; pen = true; }); return d; };
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="ens-plume">`];
  // y ticks: 4 round values; x ticks: each day at 00 UTC
  const step = field === "mslp" ? [2, 4, 5, 10, 20].find((s) => (hi - lo) / s <= 5) ?? 20 : [20, 30, 60, 120, 240].find((s) => (hi - lo) / s <= 5) ?? 240;
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step)
    out.push(`<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="#3a4352" stroke-width="0.5"/><text x="${L - 3}" y="${(y(v) + 3).toFixed(1)}" font-size="9" fill="#9aa4b2" text-anchor="end">${field === "gh500" ? v / 10 : v}</text>`);
  for (let d = Math.ceil(t0 / 86400e3) * 86400e3; d <= t1; d += 86400e3)
    out.push(`<line x1="${x(d).toFixed(1)}" x2="${x(d).toFixed(1)}" y1="${T}" y2="${H - B}" stroke="#3a4352" stroke-width="0.5"/><text x="${x(d).toFixed(1)}" y="${H - 5}" font-size="9" fill="#9aa4b2" text-anchor="middle">${new Date(d).getUTCDate()}</text>`);
  const one = series.length === 1;
  for (const s of series) {
    const col = MODEL_COLORS[s.m];
    for (const row of s.rows) out.push(`<path d="${path(s.t, row)}" fill="none" stroke="${col}" stroke-opacity="${one ? 0.45 : 0.35}" stroke-width="0.8"/>`);
  }
  for (const s of series) {
    const mean = s.t.map((_, k) => { const v = s.rows.map((r) => r[k]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; });
    out.push(`<path d="${path(s.t, mean)}" fill="none" stroke="#0b0f14" stroke-width="3.6" stroke-opacity="0.7"/><path d="${path(s.t, mean)}" fill="none" stroke="${MODEL_COLORS[s.m]}" stroke-width="2.2"/>`);
  }
  if (nowMs >= t0 && nowMs <= t1) out.push(`<line x1="${x(nowMs).toFixed(1)}" x2="${x(nowMs).toFixed(1)}" y1="${T}" y2="${H - B}" stroke="#ffffff" stroke-dasharray="3,3" stroke-width="1"/>`);
  out.push("</svg>");
  return out.join("");
}

// The share of members with a value below thr anywhere within km of each point (a "neighbourhood" probability, as
// forecast centres use for storms: two members with the same low 100 km apart both count, where a point-by-point
// chance would split them and read low and patchy). grid: {nlat, nlon, lat0, dlat, dlon}. Returns a Float32Array 0..1.
export function nearBelow(list, thr, grid, km = 300) {
  const { nlat, nlon, lat0, dlat, dlon } = grid, n = nlat * nlon, out = new Float32Array(n);
  if (!list.length) return out;
  const hit = new Uint8Array(n), rj = Math.ceil(km / (111.2 * Math.abs(dlat)));
  for (const f of list) {
    hit.fill(0);
    for (let k = 0; k < n; k++) {
      if (!(f[k] < thr)) continue;
      const j0 = Math.floor(k / nlon), i0 = k % nlon, la0 = (lat0 + j0 * dlat) * Math.PI / 180;
      for (let dj = -rj; dj <= rj; dj++) {
        const j = j0 + dj;
        if (j < 0 || j >= nlat) continue;
        const la = (lat0 + j * dlat) * Math.PI / 180;
        // great-circle distance by the haversine, within the band of columns that can reach km
        const ri = Math.ceil(km / (111.2 * Math.abs(dlon) * Math.max(0.2, Math.cos(la))));
        for (let di = -ri; di <= ri; di++) {
          const i = i0 + di;
          if (i < 0 || i >= nlon) continue;
          const dl = di * dlon * Math.PI / 180, a = Math.sin((la - la0) / 2) ** 2 + Math.cos(la0) * Math.cos(la) * Math.sin(dl / 2) ** 2;
          if (2 * 6371 * Math.asin(Math.sqrt(a)) <= km) hit[j * nlon + i] = 1;
        }
      }
    }
    for (let k = 0; k < n; k++) out[k] += hit[k];
  }
  for (let k = 0; k < n; k++) out[k] /= list.length;
  return out;
}

// One member's storm tracks: its lows at each step ([{h, lat, lon, hPa}], any order) linked step to step, each low to
// the nearest at the next step within maxKm, closest pairs first and each low used once. 800 km in 6 h is about
// 130 km/h, a fast storm; on the 13 Dec 2026 ECMWF members half the lows moved under 224 km a step and three quarters
// under 441, while gaps past ~900 km were a different low (one fading as another formed). A step missing from the run
// ends the tracks there. Returns [[{h, lat, lon, hPa}, ...], ...], each in time order; a low with no link is a track
// of one point. With `planned` (the run's schedule: 12-hourly after day 7) a step links to the planned step before it,
// up to maxKm for each `every` hours of the gap.
export function linkTracks(lows, maxKm = 800, every = 6, planned = null) {
  const R = 6371, rad = Math.PI / 180;
  const km = (a, b) => {
    const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  const byH = new Map();
  for (const p of lows) { if (!byH.has(p.h)) byH.set(p.h, []); byH.get(p.h).push(p); }
  const hours = [...byH.keys()].sort((a, b) => a - b), tracks = [], open = new Map();   // open: low -> its track
  for (const h of hours) {
    const gap = gapAt(planned, h, -1, every), reach = maxKm * Math.max(1, gap / every);
    const now = byH.get(h), prev = byH.get(h - gap) ?? [], pairs = [];
    for (const a of prev) for (const b of now) { const d = km(a, b); if (d <= reach) pairs.push([d, a, b]); }
    pairs.sort((x, y) => x[0] - y[0]);
    const usedA = new Set(), usedB = new Set(), next = new Map();
    for (const [, a, b] of pairs) {
      if (usedA.has(a) || usedB.has(b) || !open.has(a)) continue;
      usedA.add(a); usedB.add(b);
      const t = open.get(a); t.push(b); next.set(b, t);
    }
    for (const b of now) if (!usedB.has(b)) { const t = [b]; tracks.push(t); next.set(b, t); }
    open.clear(); for (const [b, t] of next) open.set(b, t);
  }
  return tracks;
}

// Index of the largest finite value (-1 if none): where the members spread most, the best chance, the widest gap.
export function argMax(a) {
  let k = -1, v = -Infinity;
  for (let i = 0; i < a.length; i++) if (a[i] > v) { v = a[i]; k = i; }
  return k;
}
// The q-quantile (0..1) of a list of numbers, nulls left out, by linear interpolation; NaN if empty.
export function quantile(list, q) {
  const v = list.filter((x) => x != null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return NaN;
  const p = (v.length - 1) * q, i = Math.floor(p);
  return i + 1 < v.length ? v[i] + (v[i + 1] - v[i]) * (p - i) : v[i];
}
