// Share a view as a link (user request, 2026-09-28): the settings, camera
// and time packed into the URL's #fragment (never sent to a server), and
// read back on load. Pure, no imports: node --test loads it.
//
// Format: "#v=1&k=value&..." -- short keys, numbers rounded, lists joined by
// ".". Unknown keys are ignored and bad values dropped, so an old or edited
// link degrades to "whatever could be read" rather than failing.

const NUM = (x, d = 1) => Number.isFinite(x) ? String(Math.round(x * 10 ** d) / 10 ** d) : null;
// Drawings on the map (user pick 2026-10-09): {type: "arrow" | "circle" | "text", color (0-4), lat, lon,
// lat2/lon2 (arrow tip) | rKm (circle) | text}. One per "~", fields by ",", the text itself URI-encoded
// (and its own "~" too, which encodeURIComponent leaves alone).
const NOTE_TYPES = { arrow: "a", circle: "c", text: "t" };
const encNote = (n) => [NOTE_TYPES[n.type], n.color ?? 0, NUM(n.lat, 2), NUM(n.lon, 2),
  ...(n.type === "arrow" ? [NUM(n.lat2, 2), NUM(n.lon2, 2)] : n.type === "circle" ? [NUM(n.rKm, 0)] : [encodeURIComponent(String(n.text ?? "").slice(0, 80)).replace(/~/g, "%7E")])].join(",");
export const MAX_NOTES = 30;
const LIST = (a) => (a && a.length ? a.join(".") : null);
// The 3-D tab's quantities: the volume, the region, the slice and the horizontal plane all take these
// (one list since 2026-12-12, so a quantity added later is added once; the plane itself shows temperature for the anomalies).
export const QTYS = ["speed", "rh", "tanom", "ghanom", "w", "temp", "theta", "vort", "div", "ti", "stab", "ri", "thetae", "grad", "fgen"];
// The hemisphere's layers, in the link's order (storms added 2026-12-12; older links stop at polar).
export const NH_LAYERS = ["z500", "jet", "mslp", "particles", "relief", "block", "polar", "storms"];

// state -> "v=1&..." (without the #).
export function encodeState(s) {
  const kv = {
    v: "1", q: s.question, m: s.model, t: s.time ? s.time.replace(/[-:]/g, "").slice(0, 13) : null,
    c: s.camera ? s.camera.map((x) => NUM(x, 1)).join(",") : null, g: s.globe ? "1" : null,
    f: s.focus, x: LIST(s.context), fi: s.fill, l2: s.lines2 && s.lines2 !== "none" ? s.lines2 : null, p: s.particles ? "1" : "0", sp: s.surfaceParticles !== "wind" ? s.surfaceParticles : null,
    fl: s.flow ? "1" : null, df: s.diff ? "1" : null, dp: s.diffPair || null, rd: s.regionDiff ? "1" : null, fln: s.focusLines === false ? "0" : null,
    b: s.barbs ? "1" : null, hl: LIST(s.hl), r: s.relief && s.relief !== 1 ? NUM(s.relief, 1) : null, vx: NUM(s.vex, 0),
    s: s.satellite ? "1" : "0", se: s.satEnhance ? "1" : null, o: s.chart || null, oo: s.chartOpacity < 1 ? NUM(s.chartOpacity, 2) : null,
    sl: s.slice ? [s.slice.mode, NUM(s.slice.pos, 1), NUM(s.slice.turn, 0), NUM(s.slice.thick, 0), s.slice.qty, s.slice.lines, ...(s.slice.arrows ? ["a"] : [])].join(",") : null,
    vo: s.volume ? [s.volume.qty, NUM(s.volume.thr, 1), s.volume.window ? "w" : "", ...(s.volume.mode === "all" ? ["a"] : [])].join(",") : null,
    // The 3-D tab's region quantity (what the fill, particles and plane show).
    rq: s.regionQty && s.regionQty !== "speed" ? s.regionQty : null,
    u: s.hUnit === "ft" ? "ft" : null, wu: s.waveUnit === "ft" ? "ft" : null,
    // Map and lat/lon lines on the surface (default: the top level); the background, only when it isn't the
    // automatic one (light grey with the colour fill on, dark otherwise; the caller passes null then).
    mp: s.mapAt === "sfc" ? "sfc" : null, bg: ["space", "light", "white"].includes(s.background) ? s.background : null,
    // The region of interest: shape, bottom, thickness (+ a wall's line and width).
    rg: s.region && s.region.shape !== "whole" ? [s.region.shape, NUM(s.region.zLo, 2), NUM(s.region.thick, 2),
      ...(s.region.wall ? [s.region.wall.mode, NUM(s.region.wall.pos, 1), NUM(s.region.wall.turn, 0), NUM(s.region.wall.thick, 0)] : []),
      ...(s.region.box ? [NUM(s.region.box.latS, 1), NUM(s.region.box.latN, 1), NUM(s.region.box.lonW, 1), NUM(s.region.box.lonE, 1)] : [])].join(",") : null,
    // The horizontal plane: height (km), quantity, lines.
    hp: s.hplane ? [NUM(s.hplane.zKm, 2), s.hplane.qty, s.hplane.lines].join(",") : null,
    // The 3-D flow lines: count, hours, rise and sink, colour.
    f3: s.flow3d ? [s.flow3d.count, s.flow3d.hours, s.flow3d.vertical, s.flow3d.colorBy].join(",") : null,
    // The Past year view: day, map, value/anomaly, lines, wind level and how it's drawn.
    y: s.year ? [s.year.date.replace(/-/g, ""), s.year.view, s.year.mode, s.year.lines, s.year.wind, s.year.windAs].join(",") : null,
    // A case study and its step (cases.js).
    cs: s.case ? `${s.case.id}.${s.case.step}` : null,
    an: s.notes && s.notes.length ? s.notes.slice(0, MAX_NOTES).map(encNote).join("~") : null,
    sc: s.satChannel === "wv" ? "wv" : null,
    p3: s.p3 ? [NUM(s.p3.zKm, 2), NUM(s.p3.thickKm, 1), s.p3.colorBy, NUM(s.p3.density, 2), ...(s.p3.vertical ? [NUM(s.p3.vertical, 0)] : [])].join(",") : null,
    // The Northern Hemisphere view (hemiview.js): its fill, then 500 mb lines, jet flow lines, isobars, particles (0/1).
    nh: s.scope === "nh" && s.nh ? [s.nh.fill, ...NH_LAYERS.map((k) => (s.nh[k] ? "1" : "0"))].join(",") : null,
    // The hemisphere's question card (hemiquestions.js), and the Cases list filtered to one weather pattern (cases.js PATTERNS).
    hq: s.scope === "nh" && s.hemiQuestion ? s.hemiQuestion : null,
    cp: s.casePattern || null,
    // The ensemble spaghetti (ensemble.js, 2026-12-13): which models ("-" between; "both", the old ECMWF and GEFS,
    // still read), the 500 mb lines (dam, "."), the isobar, lows/highs,
    // trails, means, fill, lows' depth, and 1 when days 8-14 are on (left off otherwise, so older links read the same).
    // the observed winds (obswind.js, 2026-12-13): on or off
    ow: s.obsWind ? (s.obsWindDay ? 2 : 1) : null,
    en: s.ensemble ? [s.ensemble.view, s.ensemble.gh.map((v) => v / 10).join("."), s.ensemble.isobar, s.ensemble.centres,
      s.ensemble.trails ? 1 : 0, { none: 0, each: 1, grand: "g", all: "a" }[s.ensemble.means] ?? 1, s.ensemble.fill, s.ensemble.lowMax || 0, ...(s.ensemble.ext ? [1] : [])].join(",") : null,
  };
  return Object.entries(kv).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
}

const ISO = (t) => (/^\d{8}T\d{4}$/.test(t) ? `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}T${t.slice(9, 11)}:${t.slice(11, 13)}:00Z` : null);
const num = (x) => (x != null && x !== "" && Number.isFinite(Number(x)) ? Number(x) : null);

// "#v=1&..." or "v=1&..." -> state (only the fields that read cleanly), or
// null if it isn't a share link.
//
// The short form "#case=ID" or "#case=ID/STEP" (STEP from 1; user request 2026-12-12: "go directly to a case at the
// start with a link") opens a case study and nothing else: {short: true, case: {id, step}} (step from 0).
export function decodeState(hash) {
  const cm = /^#?case=([a-z0-9-]{1,40})(?:\/(\d{1,2}))?$/.exec(String(hash || ""));
  if (cm) return { short: true, case: { id: cm[1], step: cm[2] ? Math.max(0, Number(cm[2]) - 1) : 0 } };
  const q = new URLSearchParams(String(hash || "").replace(/^#/, ""));
  if (q.get("v") !== "1") return null;
  const s = {};
  const str = (k, re) => { const v = q.get(k); return v != null && re.test(v) ? v : null; };
  s.question = str("q", /^[a-z0-9-]{1,40}$/);
  s.model = str("m", /^[a-z]{2,10}$/);
  s.time = ISO(q.get("t") ?? "");
  const cam = (q.get("c") ?? "").split(",").map(num);
  s.camera = cam.length === 7 && cam.every((x) => x != null) ? cam : null;
  s.globe = q.get("g") === "1";
  s.focus = str("f", /^(sfc|p\d{3,4})$/);
  s.context = (q.get("x") ?? "").split(".").filter((k) => /^(sfc|p\d{3,4})$/.test(k));
  s.fill = str("fi", /^[a-z0-9_]{1,20}$/);          // digits since 2026-12-10 (thick500, dp24)
  s.lines2 = str("l2", /^[a-z0-9_]{1,20}$/) ?? "none";        // the focus level's second lines (2026-12-10)
  s.particles = q.has("p") ? q.get("p") === "1" : null;
  // sp: the Surface section's particles (off / wind / waves). Older links
  // said pw=waves for wave-energy particles.
  const sp = q.get("sp") ?? (q.get("pw") === "waves" ? "waves" : null);
  s.surfaceParticles = ["off", "wind", "waves"].includes(sp) ? sp : "wind";
  s.flow = q.get("fl") === "1";
  s.diff = q.get("df") === "1";
  // dp: which two models "compare" subtracts (backlog: a link with AIFS used to reopen on AIFS − ECMWF, losing AIFS − GFS)
  s.diffPair = str("dp", /^[a-z]{2,10}-[a-z]{2,10}$/);
  s.regionDiff = q.get("rd") === "1";
  s.focusLines = q.get("fln") !== "0";
  s.barbs = q.get("b") === "1";
  s.hl = (q.get("hl") ?? "").split(".").filter((k) => /^(sfc|p\d{3,4})$/.test(k));
  s.relief = num(q.get("r")) ?? 1;
  s.vex = num(q.get("vx"));
  s.satellite = q.has("s") ? q.get("s") === "1" : null;
  s.satEnhance = q.get("se") === "1";
  s.chart = str("o", /^[a-z0-9_]{1,40}$/);
  s.chartOpacity = num(q.get("oo")) ?? 1;
  const sl = (q.get("sl") ?? "").split(",");
  s.slice = (sl.length === 6 || sl.length === 7) && ["ns", "ew"].includes(sl[0]) && num(sl[1]) != null
    ? { mode: sl[0], pos: num(sl[1]), turn: num(sl[2]) ?? 0, thick: num(sl[3]) ?? 0, qty: sl[4], lines: sl[5], arrows: sl[6] === "a" } : null;
  const vo = (q.get("vo") ?? "").split(",");
  s.volume = (vo.length === 3 || vo.length === 4) && QTYS.includes(vo[0]) && num(vo[1]) != null ? { qty: vo[0], thr: num(vo[1]), window: vo[2] === "w", mode: vo[3] === "a" ? "all" : "shape" } : null;
  const rqv = q.get("rq");
  s.regionQty = rqv && [...QTYS, "across", "along"].includes(rqv) ? rqv : null;
  s.hUnit = q.get("u") === "ft" ? "ft" : "km";
  // The region; links from before it existed have none (the page derives it from sl / vo / p3).
  const rg = (q.get("rg") ?? "").split(",");
  // (a box: its south, north, west and east edges after the heights)
  const boxOk = rg[0] === "box" && [3, 4, 5, 6].every((i) => num(rg[i]) != null);
  s.region = (["wall", "layer"].includes(rg[0]) || boxOk) && num(rg[1]) != null && num(rg[2]) != null
    ? { shape: rg[0], zLo: num(rg[1]), thick: num(rg[2]),
        wall: rg[0] === "wall" && ["ns", "ew"].includes(rg[3]) && num(rg[4]) != null ? { mode: rg[3], pos: num(rg[4]), turn: num(rg[5]) ?? 0, thick: num(rg[6]) ?? 0 } : null,
        ...(boxOk ? { box: { latS: num(rg[3]), latN: num(rg[4]), lonW: num(rg[5]), lonE: num(rg[6]) } } : {}) }
    : q.has("rg") ? null : undefined;
  if (s.region === undefined) delete s.region;
  const hpv = (q.get("hp") ?? "").split(",");
  s.hplane = hpv.length === 3 && num(hpv[0]) != null && QTYS.includes(hpv[1]) && ["pressure", "theta", "speed", "none"].includes(hpv[2])
    ? { zKm: num(hpv[0]), qty: hpv[1], lines: hpv[2] } : null;
  const f3 = (q.get("f3") ?? "").split(",");
  s.flow3d = f3.length === 4 && num(f3[0]) != null && num(f3[1]) != null && [0, 1, 5].includes(num(f3[2])) && ["q", "height"].includes(f3[3])
    ? { count: Math.max(50, Math.min(800, num(f3[0]))), hours: num(f3[1]), vertical: num(f3[2]), colorBy: f3[3] } : null;
  const y = (q.get("y") ?? "").split(",");
  s.year = y.length === 6 && /^\d{8}$/.test(y[0]) && /^[a-z0-9]{2,12}$/.test(y[1]) && ["anomaly", "actual"].includes(y[2])
    && ["auto", "isobars", "heights", "none"].includes(y[3]) && ["auto", "none", "10", "500", "250"].includes(y[4]) && ["flow", "barbs", "particles"].includes(y[5])
    ? { date: `${y[0].slice(0, 4)}-${y[0].slice(4, 6)}-${y[0].slice(6, 8)}`, view: y[1], mode: y[2], lines: y[3], wind: y[4], windAs: y[5] } : null;
  s.waveUnit = q.get("wu") === "ft" ? "ft" : "m";
  const cs = str("cs", /^[a-z0-9-]{1,40}\.\d{1,2}$/);
  s.case = cs ? { id: cs.split(".")[0], step: Number(cs.split(".")[1]) } : null;
  s.mapAt = q.get("mp") === "sfc" ? "sfc" : "top";
  s.background = ["space", "light", "white"].includes(q.get("bg")) ? q.get("bg") : null;
  s.notes = (q.get("an") ?? "").split("~").map((t) => {
    const f = t.split(","), [type] = Object.entries(NOTE_TYPES).find(([, k]) => k === f[0]) ?? [];
    const color = num(f[1]), lat = num(f[2]), lon = num(f[3]);
    if (!type || color == null || lat == null || lon == null || Math.abs(lat) > 90) return null;
    const n = { type, color: Math.max(0, Math.min(4, color)), lat, lon };
    if (type === "arrow") { n.lat2 = num(f[4]); n.lon2 = num(f[5]); return n.lat2 != null && n.lon2 != null ? n : null; }
    if (type === "circle") { n.rKm = num(f[4]); return n.rKm > 0 ? n : null; }
    try { n.text = decodeURIComponent(f.slice(4).join(",")).slice(0, 80); } catch { return null; }
    return n.text ? n : null;
  }).filter(Boolean).slice(0, MAX_NOTES);
  s.satChannel = q.get("sc") === "wv" ? "wv" : "ir";
  const p3 = (q.get("p3") ?? "").split(",");
  s.p3 = (p3.length === 4 || p3.length === 5) && num(p3[0]) != null && num(p3[1]) != null && ["height", "speed", "w", "q"].includes(p3[2])
    ? { zKm: num(p3[0]), thickKm: num(p3[1]), colorBy: p3[2], density: num(p3[3]) ?? 1, vertical: [0, 1, 5].includes(num(p3[4])) ? num(p3[4]) : 0 } : null;
  const nh = (q.get("nh") ?? "").split(",");
  // (the fill is checked against the page's own list, hemiview.js NH_FILLS, when it's applied: a fill added later needs no change here)
  if (nh.length >= 5 && nh.length <= NH_LAYERS.length + 1 && /^[a-z0-9]{2,12}$/.test(nh[0]) && nh.slice(1).every((x) => x === "0" || x === "1")) {
    s.scope = "nh";
    s.nh = { fill: nh[0], z500: nh[1] === "1", jet: nh[2] === "1", mslp: nh[3] === "1", particles: nh[4] === "1", relief: nh[5] !== "0", block: nh[6] === "1", polar: nh[7] === "1" };
    if (nh[8] != null) s.nh.storms = nh[8] === "1";            // older links: the storms layer as the page has it
    s.hemiQuestion = str("hq", /^[a-z0-9-]{1,40}$/);
  }
  s.casePattern = str("cp", /^[a-z0-9]{1,20}$/);
  s.obsWind = q.get("ow") === "1" || q.get("ow") === "2";
  s.obsWindDay = q.get("ow") === "2";                                 // the past 24 h, by age
  const en = (q.get("en") ?? "").split(",");
  // 8 parts since lows could be filtered by depth (2026-12-13); 7 before; a 9th, 1, for days 8-14 (2026-12-16)
  s.ensemble = en.length >= 7 && en.length <= 9 && /^(both|(ecmwf|gefs|aifsens)(-(ecmwf|gefs|aifsens)){0,2})$/.test(en[0]) && ["none", "L", "LH"].includes(en[3]) && /^[a-z_]{2,10}$/.test(en[6])
    ? { view: en[0], gh: en[1].split(".").map(Number).filter((v) => Number.isInteger(v) && v > 400 && v < 700).map((v) => v * 10),
        isobar: Number.isInteger(Number(en[2])) ? Number(en[2]) : 0, centres: en[3], trails: en[4] === "1", means: { 0: "none", g: "grand", a: "all" }[en[5]] ?? "each", fill: en[6],
        lowMax: [970, 980, 990, 1000].includes(Number(en[7])) ? Number(en[7]) : 0, ext: en[8] === "1" } : null;
  return s;
}
