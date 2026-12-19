// The weather patterns of the day shown, and the past days most like it (user 2026-12-11: "yes do the pattern tags and
// analog finder"). The build measures both (export_pattern_tags.py -> archive/patterns.json): a tag means the day's
// numbers match its pattern card's (cases.js PATTERNS); "most like it" are the Past-year days whose 500 mb height and
// sea-level pressure anomalies around the region correlate best with this day's, one per event, in the same season.
// Pure, no imports: node --test loads it.

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const REGION_NAMES = { pnw: "Pacific Northwest", hi: "Hawaiʻi" };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const dayName = (iso) => { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return `${d} ${MON[m - 1]} ${y}`; };

// The row for what's shown: a Past-year date -> that day; a forecast time (ms) -> the forecast's 00 UTC day within 12 h
// of it, or before the forecast's first day the newest archive day (today's analysis). {row, when} or null.
export function patternRow(P, { date = null, t = null } = {}) {
  if (!P) return null;
  if (date) { const row = P.days?.[date]; return row ? { row, when: `On ${dayName(date)} (GFS analysis, 00 UTC)` } : null; }
  if (t == null) return null;
  const fc = (P.forecast ?? []).map((f) => ({ f, dt: Math.abs(Date.parse(f.valid) - t) })).sort((a, b) => a.dt - b.dt)[0];
  if (fc && fc.dt <= 12 * 3600e3) return { row: fc.f, when: `The GFS forecast for 00 UTC ${dayName(fc.f.valid)} (the day nearest the time shown)` };
  const first = (P.forecast ?? []).reduce((m, f) => Math.min(m, Date.parse(f.valid)), Infinity);
  const last = Object.keys(P.days ?? {}).sort().at(-1);
  if (last && t < first) return { row: P.days[last], when: `Today's GFS analysis (00 UTC ${dayName(last)})`, date: last };
  return null;
}

// The box's HTML for one row: per region, the tags as buttons (data-pat, the rule as their title) and the analogs as
// links (data-likedate). patterns: cases.js PATTERNS (labels); rules: patterns.json "rules".
export function patternsHtml(r, patterns, rules, { link = "this day" } = {}) {
  if (!r) return "";
  const { row, when } = r;
  let html = `<p class="idx-what">${when}.</p>`;
  for (const reg of ["pnw", "hi"]) {
    const tags = (row.t ?? []).filter((t) => rules?.[t]?.region === reg && patterns?.[t]);
    const chips = tags.length ? tags.map((t) => `<button class="mini pat-chip" data-pat="${t}" title="${esc(`The numbers match the card: ${rules[t].rule}. Click for the card and its cases.`)}">${esc(patterns[t].label)}</button>`).join(" ")
      : `<span class="muted-note">none of the cards' numbers</span>`;
    const like = (row.like?.[reg] ?? []).map(([d, c]) => `<a href="#" data-likedate="${d}" title="Correlation of the 500 mb height and pressure anomalies around the ${REGION_NAMES[reg]}: ${c.toFixed(2)}">${dayName(d)}</a> <span class="muted-note">${c.toFixed(2)}</span>`);
    html += `<div class="pat-row"><b>${REGION_NAMES[reg]}</b> ${chips}`
      + (like.length ? `<p class="pat-like">Past days most like ${link}: ${like.join(" · ")}</p>` : "") + `</div>`;
  }
  return html + `<p class="idx-what">A pattern is listed when the day's numbers match its card's (hover for the rule). "Most like" compares the
    pattern of 500 mb heights and sea-level pressure against normal around each region with every Past-year day of the same season
    (1 = the same pattern; 0.6 or more is a good match), one day per event. Click a day to open it.
    <a href="guide.html#patterns" target="_blank" rel="noopener">How it's measured</a></p>`;
}
