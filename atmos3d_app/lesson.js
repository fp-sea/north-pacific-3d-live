// "Today's lesson" (write_lesson_llm.py; lesson.json): the build's local language models write a short walkthrough of
// today's weather for the Pacific Northwest and Hawaiʻi from the build's own data, every number checked against it.
// This module only turns the lesson into the Explore card and its map views: each view names one of a fixed set of
// maps (VIEW_SPECS, the same names the writer was given) and one of the lesson's own times.
export const VIEW_SPECS = {
  aloft: { focus: "p500", context: ["sfc"], fill: "height_anom", hl: ["sfc", "p500"] },
  pressure: { focus: "sfc", context: ["p500"], fill: "mslp", particles: true, hl: ["sfc"] },
  wind: { focus: "sfc", context: [], fill: "wind", barbs: true },
  moisture: { focus: "sfc", context: [], fill: "water_vapour" },
  rain: { focus: "sfc", context: [], fill: "precip" },
  air_mass: { focus: "p850", context: ["sfc"], fill: "temp_anom" },
  jet: { focus: "p250", context: ["sfc"], fill: "wind", particles: true },
};
const BASE = { particles: false, barbs: false, satellite: false, view: "domain" };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// The map settings for view i of a region's lesson, or null when the view or its time is unknown.
export function lessonSpec(l, i, look) {
  const v = l?.views?.[i], t = l?.times?.find((x) => x.label === v?.time), s = VIEW_SPECS[v?.view];
  if (!v || !t || !s) return null;
  return { ...BASE, ...s, time: "at", at: new Date(t.at).toISOString(), look };
}

// The card: the title, the story, the views (one button each), the idea, what's uncertain, and how it was written.
export function lessonCard(l, vi) {
  const views = (l.views ?? []).map((v, i) => `<button class="mini${i === vi ? " on" : ""}" data-lsv="${i}">${i + 1}. ${esc(v.time)}</button>`).join(" ");
  const v = l.views?.[vi];
  return `<b>${esc(l.title)}</b><span class="lesson-story">${esc(l.story)}</span>`
    + `<span class="afd-feats">Look at it on the map: ${views}</span>`
    + (v ? `<span class="lesson-view">${esc(v.say)}</span>` : "")
    + `<span class="lesson-idea"><b>The idea: ${esc(l.concept?.name)}.</b> ${esc(l.concept?.text)}${l.concept?.today ? ` <i>Today:</i> ${esc(l.concept.today)}` : ""}</span>`
    + `<span class="lesson-idea"><b>Less certain.</b> ${esc(l.uncertain)}</span>`
    + `<span class="muted afd-how">Written by local AI models on the build machine from this site's own model data and the NWS discussion `
    + `(written by ${esc(l.models?.written)}, reviewed by ${esc(l.models?.reviewed)}); every number was checked by code against the data before publishing. `
    + `It can still be wrong: it's a learning aid, not a forecast. The guide explains how it's made.</span>`;
}
