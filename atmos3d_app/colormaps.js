// Fill colour scales for the explorer. Each scale is a list of [value, css]
// stops in its display units; `texture()` bakes one into a 256x1 lookup the
// level shader samples, and `cssGradient()` draws the matching legend bar.
import * as THREE from "three";

// ColorBrewer-derived stops (RdYlBu reversed for temperature, BrBG for
// humidity) and a blue-green-yellow-red-purple ramp for wind speed.
const WIND = ["#eef4fa", "#c6dbef", "#9ecae1", "#4292c6", "#41ab5d", "#addd8e", "#fec44f", "#fe9929", "#e31a1c", "#7a0177"];
const TEMP = ["#313695", "#4575b4", "#74add1", "#abd9e9", "#e0f3f8", "#ffffbf", "#fee090", "#fdae61", "#f46d43", "#d73027", "#a50026"];
const RH = ["#8c510a", "#bf812d", "#dfc27d", "#f6e8c3", "#f5f5f5", "#c7eae5", "#80cdc1", "#35978f", "#01665e"];

function spread(colors, min, max) {
  return colors.map((c, i) => [min + (max - min) * (i / (colors.length - 1)), c]);
}

// key -> {label, units, min, max, stops}. Ranges are fixed per quantity and
// level so colours mean the same thing at every forecast step and in both
// models. Temperature ranges follow each level's typical North Pacific span
// (warm-season tropics to cold-season Bering Sea); wind ranges widen with
// height toward the jet stream.
const TEMP_RANGE = { 1000: [-20, 35], 925: [-25, 30], 850: [-30, 25], 700: [-35, 15], 500: [-45, -5], 300: [-60, -30], 250: [-65, -35], 200: [-70, -45] };
const HEIGHT = ["#2d1e5c", "#2c5aa0", "#4c9bd1", "#9fd3e0", "#f3efc6", "#f6c26b", "#e8843a", "#b8401f"];
const GH_RANGE = { 1000: [-300, 400], 925: [400, 1000], 850: [1050, 1650], 700: [2650, 3250], 500: [4900, 6000], 300: [8400, 9800], 250: [9600, 11200], 200: [10800, 12600] };
const WIND_MAX = { 1000: 60, 925: 70, 850: 80, 700: 90, 500: 120, 300: 180, 250: 180, 200: 180 };

export const SCALES = {
  wind10: { label: "10 m wind speed", units: "kt", min: 0, max: 60, stops: spread(WIND, 0, 60) },
  t2m: { label: "2 m temperature", units: "°C", min: -30, max: 35, stops: spread(TEMP, -30, 35) },
  // Sea surface temperature. Land and ice are MISSING in the data; the
  // browser sends them as SEA_MISSING, which lands in the see-through band
  // below -2 C (seawater freezes at about -1.9 C, so no real value is there).
  sst: { label: "sea surface temperature", units: "°C", min: -4, max: 32, ends: [-2, 32],
    stops: [[-4, "#313695", 0], [-2.05, "#313695", 0], ...spread(TEMP, -2, 32)] },
};
export const SEA_MISSING = -1000;
// Section (CT scan) quantities. Wind across the section is diverging: red =
// through it from its left to its right, blue = the other way.
const DIVERGE = ["#053061", "#2166ac", "#4393c3", "#92c5de", "#d1e5f0", "#f7f7f7", "#fddbc7", "#f4a582", "#d6604d", "#b2182b", "#67001f"];
Object.assign(SCALES, {
  sec_speed: { label: "wind speed (slice or plane)", units: "kt", min: 0, max: 180, stops: spread(WIND, 0, 180) },
  sec_across: { label: "wind across the slice (+ from its left)", units: "kt", min: -150, max: 150, stops: spread(DIVERGE, -150, 150) },
  sec_along: { label: "wind along the slice", units: "kt", min: -150, max: 150, stops: spread(DIVERGE, -150, 150) },
  sec_temp: { label: "temperature (slice or plane)", units: "°C", min: -65, max: 35, stops: spread(TEMP, -65, 35) },
  sec_theta: { label: "potential temperature θ (slice or plane)", units: "K", min: 270, max: 370, stops: spread(TEMP, 270, 370) },
  sec_rh: { label: "relative humidity (slice or plane)", units: "%", min: 0, max: 100, stops: spread(RH, 0, 100) },
});
// Context levels as faint sheets: one see-through grey.
SCALES.sheet = { label: "context sheet", units: "", min: 0, max: 1, stops: [[0, "#94a3b8", 0.35], [1, "#94a3b8", 0.35]] };
for (const [lv, [tmin, tmax]] of Object.entries(TEMP_RANGE)) {
  SCALES[`wind${lv}`] = { label: `${lv} mb wind speed`, units: "kt", min: 0, max: WIND_MAX[lv], stops: spread(WIND, 0, WIND_MAX[lv]) };
  SCALES[`t${lv}`] = { label: `${lv} mb temperature`, units: "°C", min: tmin, max: tmax, stops: spread(TEMP, tmin, tmax) };
  SCALES[`rh${lv}`] = { label: `${lv} mb relative humidity`, units: "%", min: 0, max: 100, stops: spread(RH, 0, 100) };
  // Height of the level: low (troughs) blue to high (ridges) orange, the
  // coloured 500 mb chart convention. Ranges span each level's North Pacific
  // extremes (deep Aleutian lows to subtropical ridges).
  SCALES[`gh${lv}`] = { label: `${lv} mb height`, units: "m", min: GH_RANGE[lv][0], max: GH_RANGE[lv][1], stops: spread(HEIGHT, ...GH_RANGE[lv]) };
  // See-through below 70 % RH, so observed satellite cloud shows beside the
  // model's moist air (the "model against the satellite" comparison).
  SCALES[`moist${lv}`] = { label: `${lv} mb moist air (RH ≥ 70 %)`, units: "%", min: 0, max: 100,
    stops: [[0, "#ffffff", 0], [69.9, "#e0f7ff", 0], [70, "#a5f3fc", 0.35], [85, "#22d3ee", 0.65], [100, "#0891b2", 0.9]] };
}

const textures = new Map();

export function texture(key) {
  if (!textures.has(key)) {
    const { stops, min, max } = SCALES[key];
    const data = new Uint8Array(256 * 4);
    const rgb = stops.map(([v, c, a = 1]) => [v, new THREE.Color(c), a]);
    for (let i = 0; i < 256; i++) {
      const v = min + (max - min) * (i / 255);
      let k = 0;
      while (k < rgb.length - 2 && v > rgb[k + 1][0]) k++;
      const [v0, c0, a0] = rgb[k], [v1, c1, a1] = rgb[k + 1];
      const f = Math.min(1, Math.max(0, (v - v0) / (v1 - v0)));
      const c = c0.clone().lerp(c1, f);
      data.set([Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), Math.round((a0 + (a1 - a0) * f) * 255)], i * 4);
    }
    const tex = new THREE.DataTexture(data, 256, 1, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    textures.set(key, tex);
  }
  return textures.get(key);
}

export function cssGradient(key) {
  const { stops, min, max } = SCALES[key];
  const css = (c, a) => (a == null || a >= 1 ? c : `rgba(${[1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).join(",")},${a})`);
  const parts = stops.map(([v, c, a]) => `${css(c, a)} ${(((v - min) / (max - min)) * 100).toFixed(1)}%`);
  return `linear-gradient(to right, ${parts.join(", ")})`;
}

// Anomalies vs 1991-2020 (anomaly.js): diverging, zero white, blue below
// normal and red above. Fixed symmetric ranges per quantity so a colour means
// the same departure at every step. Sea-temperature anomaly keeps SST's
// see-through band for land and ice (SEA_MISSING lands below `ends[0]`;
// real values are clamped into the scale by the browser).
const GHA_RANGE = { 1000: 200, 925: 200, 850: 200, 700: 250, 500: 300, 300: 400, 250: 400, 200: 400 };
for (const lv of Object.keys(GHA_RANGE)) {
  const r = GHA_RANGE[lv], tr = Number(lv) >= 700 ? 12 : 10;
  SCALES[`gha${lv}`] = { label: `${lv} mb height anomaly vs 1991–2020`, units: "m", min: -r, max: r, stops: spread(DIVERGE, -r, r), anomaly: true };
  SCALES[`ta${lv}`] = { label: `${lv} mb temperature anomaly vs 1991–2020`, units: "°C", min: -tr, max: tr, stops: spread(DIVERGE, -tr, tr), anomaly: true };
}
// The hemisphere view's jet (hemiview.js): 250 mb wind speed, see-through below 60 kt (about 30 m/s, where a jet
// stream is usually said to start), so the jet shows as a band and the rest of the map stays clear.
SCALES.nh_jet = { label: "250 mb wind speed (the jet stream, from 60 kt)", units: "kt", min: 0, max: 200, ends: [60, 200],
  stops: [[0, WIND[3], 0], [59.9, WIND[3], 0], ...spread(WIND.slice(3), 60, 200)] };
// The hemisphere's wave-packet fill (panel 2026-10-17): the 250 mb north-south wind, red blowing north, blue blowing
// south. Alternating cells marching east along the jet are a Rossby wave packet; new cells appearing downstream show
// the energy running ahead of the troughs themselves.
SCALES.nh_v = { label: "250 mb north–south wind (red: blowing north, blue: blowing south)", units: "kt", min: -80, max: 80, stops: spread(DIVERGE, -80, 80) };
// The hemisphere's run-to-run change (panel 2026-10-17): this run's 500 mb height minus the run before's at the same
// valid time. No ensemble here, so this is the honest stand-in: where the newer run moved a trough or ridge, the model
// is less sure of it.
SCALES.nh_dgh = { label: "500 mb height: this run minus the run before (m)", units: "m", min: -120, max: 120, stops: spread(DIVERGE, -120, 120) };
// The polar vortex (hemiview.js): the 10 mb height against 1991-2020, about 30 km up. Blue: a deep, strong vortex;
// red: a warm, weak or displaced one (a sudden stratospheric warming shows as red over the pole).
SCALES.nh_gha10 = { label: "10 mb height anomaly vs 1991–2020 (the polar vortex, ~30 km up)", units: "m", min: -800, max: 800, stops: spread(DIVERGE, -800, 800), anomaly: true };
// The ensembles (ensemble.js, 2026-12-13): how far the members spread (standard deviation), and the share of them
// below a threshold. The spreads' ranges are a week-out Pacific's (about 120 m and 15 hPa; on the 14 Dec 2026 run
// the 99th percentile was 123 m and 11 hPa at day 7). See-through where the members agree (under ~8 m / 1 hPa, under
// 2%), fading in to full colour by 24 m / 3 hPa / 10% (user request 2026-12-14: the white low end washed over the
// whole map at 0.6 and hid it, since most of it agrees).
SCALES.ens_sd_gh = { label: "500 mb height: spread of the ensemble members (standard deviation)", units: "m", min: 0, max: 120,
  stops: [[0, "#fff2b2", 0], [8, "#fff2b2", 0], [24, "#fed976", 1], [48, "#fd8d3c", 1], [84, "#e31a1c", 1], [120, "#800026", 1]] };
SCALES.ens_sd_mslp = { label: "sea-level pressure: spread of the ensemble members (standard deviation)", units: "hPa", min: 0, max: 15,
  stops: [[0, "#fff2b2", 0], [1, "#fff2b2", 0], [3, "#fed976", 1], [6, "#fd8d3c", 1], [10.5, "#e31a1c", 1], [15, "#800026", 1]] };
SCALES.ens_prob = { label: "share of the ensemble members", units: "%", min: 0, max: 100,
  stops: [[0, "#deebf7", 0], [2, "#deebf7", 0], [10, "#c6dbef", 1], [30, "#9ecae1", 1], [50, "#4292c6", 1], [70, "#2171b5", 1], [90, "#08306b", 1], [100, "#041a3d", 1]] };
SCALES.mslpa = { label: "sea-level pressure anomaly vs 1991–2020", units: "hPa", min: -25, max: 25, stops: spread(DIVERGE, -25, 25), anomaly: true };
SCALES.ssta = { label: "model sea temperature anomaly vs 1991–2020", units: "°C", min: -4.4, max: 4, ends: [-4, 4], anomaly: true,
  stops: [[-4.4, "#053061", 0], [-4.02, "#053061", 0], ...spread(DIVERGE, -4, 4)] };
// Significant wave height (the mean of the highest third of waves), 0-12 m;
// land and ice (SEA_MISSING) see-through like sea temperature.
const WAVE = ["#f7fbff", "#c6dbef", "#6baed6", "#2171b5", "#41ab5d", "#fec44f", "#fe9929", "#e31a1c", "#99000d", "#54278f"];
SCALES.hs = { label: "significant wave height", units: "m", min: -0.6, max: 12, ends: [0, 12],
  stops: [[-0.6, "#f7fbff", 0], [-0.05, "#f7fbff", 0], ...spread(WAVE, 0, 12)] };
// Peak / primary wave period, 0-20 s: short wind sea pale, long swell dark
// purple (a 16 s swell is old and has come a long way). Land see-through.
const PERIOD = ["#fff7ec", "#fee8c8", "#fdd49e", "#fdbb84", "#fc8d59", "#ef6548", "#d7301f", "#b30000", "#7f0000", "#49006a"];
SCALES.tp = { label: "wave period", units: "s", min: -1, max: 20, ends: [0, 20],
  stops: [[-1, "#fff7ec", 0], [-0.1, "#fff7ec", 0], ...spread(PERIOD, 0, 20)] };
// Anomaly volumes (volume.js SIGNED): the same diverging colours as the fills.
SCALES.vol_tanom = { label: "temperature anomaly vs 1991–2020", units: "°C", min: -12, max: 12, stops: spread(DIVERGE, -12, 12), anomaly: true };
SCALES.vol_ghanom = { label: "height anomaly vs 1991–2020", units: "m", min: -300, max: 300, stops: spread(DIVERGE, -300, 300), anomaly: true };
// Vertical motion (cm/s, + = rising; from the models' omega): sinking brown,
// rising blue, a see-through band within 0.5 cm/s of still so weak motion
// doesn't smear colour everywhere (user request, 2026-09-28: "I can't see
// air rising or subsiding"). Low levels move less (the ground stops it), so
// their range is narrower.
const VV = ["#7f3b08", "#b35806", "#e08214", "#fdb863", "#fee0b6", "#f7f7f7", "#d1e5f0", "#92c5de", "#4393c3", "#2166ac", "#053061"];
export const W_RANGE = { 1000: 10, 925: 20, 850: 30, 700: 30, 500: 30, 300: 30, 250: 30, 200: 30 };
const vvStops = (r) => spread(VV, -r, r).map(([v, c]) => [v, c, Math.min(1, 0.15 + Math.abs(v) / r)]);
for (const [lv, r] of Object.entries(W_RANGE)) {
  SCALES[`w${lv}`] = { label: `${lv} mb vertical motion (+ rising)`, units: "cm/s", min: -r, max: r, stops: vvStops(r) };
}
SCALES.sec_w = { label: "vertical motion (slice or plane, + rising)", units: "cm/s", min: -30, max: 30, stops: spread(VV, -30, 30) };
SCALES.vol_w = { label: "rising and sinking air", units: "cm/s", min: -50, max: 50, stops: spread(VV, -50, 50) };
// Sea-level pressure as a fill (the Past year mode): deep lows purple-blue,
// strong highs orange-red, 960-1045 hPa.
SCALES.arch_mslp = { label: "sea-level pressure", units: "hPa", min: 960, max: 1045, stops: spread(HEIGHT, 960, 1045) };
// Precipitable water (the Past year mode): all the water vapour above a
// point, in mm if it rained out. Dry air tan, moist green, atmospheric-river
// values (> 40 mm outside the tropics) blue to purple.
SCALES.arch_pwat = { label: "precipitable water", units: "mm", min: 0, max: 70,
  stops: [[0, "#8c6d31"], [10, "#d9c38a"], [20, "#e8efd6"], [30, "#7fc97f"], [40, "#2c7fb8"], [55, "#253494"], [70, "#6a1b9a"]] };
// Sea-ice cover, % of the sea: see-through below 15 % (the usual ice edge) and
// over land (missing -> below the range).
SCALES.arch_ice = { label: "sea-ice cover", units: "%", min: -10, max: 100, ends: [15, 100],
  stops: [[-10, "#ffffff", 0], [14.9, "#ffffff", 0], [15, "#c6dbef", 0.75], [50, "#eff6ff", 0.9], [100, "#ffffff", 0.95]] };
// The forecast's water vapour fill (Stage 4): the same colours as the Past year's.
SCALES.pwat = { ...SCALES.arch_pwat, label: "water vapour (precipitable water)" };
// The 3 km model's views (hrrr.js), each with a see-through bottom stop: points outside HRRR's domain, no radar echo,
// clear air or good visibility are SEA_MISSING or below the first colour, and the 1° map shows through.
const see = (v, c) => [[v, c, 0]];
SCALES.hr_gust = { label: "wind (high-resolution)", units: "kt", min: -4, max: 80, ends: [0, 80], stops: [...see(-4, "#eef4fa"), [-0.1, "#eef4fa", 0], ...spread(WIND, 0, 80)] };
SCALES.hr_mslp = { label: "sea-level pressure (high-resolution)", units: "hPa", min: 966, max: 1045, ends: [970, 1045], stops: [...see(966, "#2d1e5c"), [969.9, "#2d1e5c", 0], ...spread(HEIGHT, 970, 1045)] };
SCALES.hr_t2m = { label: "2 m temperature (high-resolution)", units: "°C", min: -34, max: 40, ends: [-30, 40], stops: [...see(-34, "#313695"), [-30.1, "#313695", 0], ...spread(TEMP, -30, 40)] };
SCALES.hr_td = { label: "dew point (high-resolution)", units: "°C", min: -29, max: 25, ends: [-25, 25], stops: [...see(-29, "#8c510a"), [-25.1, "#8c510a", 0], ...spread(RH, -25, 25)] };
// Radar: the NWS reflectivity colours, from 5 dBZ (light rain or snow) to 75 (large hail).
SCALES.hr_refc = { label: "radar reflectivity (model)", units: "dBZ", min: -5, max: 75, ends: [5, 75], stops: [...see(-5, "#04e9e7"), [4.9, "#04e9e7", 0],
  [5, "#04e9e7"], [10, "#019ff4"], [15, "#0300f4"], [20, "#02fd02"], [25, "#01c501"], [30, "#008e00"], [35, "#fdf802"], [40, "#e5bc00"], [45, "#fd9500"],
  [50, "#fd0000"], [55, "#d40000"], [60, "#bc0000"], [65, "#f800fd"], [70, "#9854c6"], [75, "#fdfdfd"]] };
SCALES.obs_refc = { ...SCALES.hr_refc, label: "radar reflectivity (observed, MRMS mosaic)" };
// Visibility: fog as white, thicker the shorter the visibility; 10 km and more see-through.
SCALES.hr_vis = { label: "visibility (high-resolution; fog)", units: "km", min: -1, max: 20, ends: [0, 10], stops: [...see(-1, "#ffffff"), [-0.01, "#ffffff", 0],
  [0, "#f4f6f8", 0.95], [1, "#e9edf1", 0.8], [3, "#dde3e9", 0.55], [6, "#d0d8e0", 0.3], [10, "#c8d0d8", 0], [20, "#c8d0d8", 0]] };
SCALES.hr_cloud = { label: "cloud cover (high-resolution)", units: "%", min: -5, max: 100, ends: [0, 100], stops: [...see(-5, "#ffffff"), [0, "#ffffff", 0], [30, "#ffffff", 0.25], [70, "#e8ecf0", 0.6], [100, "#d0d6de", 0.85]] };
SCALES.hr_pwat = { ...SCALES.arch_pwat, label: "water vapour (high-resolution)", min: -5, ends: [0, 70], stops: [...see(-5, "#8c6d31"), [-0.1, "#8c6d31", 0], ...SCALES.arch_pwat.stops] };
// Smoke near the ground, µg/m³, coloured at the EPA's PM2.5 daily breakpoints (2024): 9 good, 35.4 moderate, 55.4
// unhealthy for sensitive groups, 125.4 unhealthy, 225.4 very unhealthy; below 2 see-through.
SCALES.hr_smoke = { label: "smoke near the ground (model)", units: "µg/m³", min: -1, max: 300, ends: [0, 300], stops: [...see(-1, "#fff5c0"), [1.9, "#fff5c0", 0],
  [2, "#fff5c0", 0.35], [9, "#ffe066", 0.6], [35, "#ff9933", 0.75], [55, "#e8452c", 0.85], [125, "#8f3f97", 0.9], [225, "#7e0023", 0.95], [300, "#4a0015", 0.95]] };
// Derived quantities (derived3d.js), ranges from the real GFS (2026-09-29:
// 1-99 % at 850-250 mb): vorticity +-8..19, divergence +-6..7 (1e-5 /s),
// turbulence index up to ~20 (1e-7 /s^2) near the jet, stability 3-5.5 K/km
// at 500 mb and up to 16 above the tropopause.
const STAB = ["#fde725", "#90d743", "#35b779", "#21918c", "#31688e", "#443983", "#440154"];
Object.assign(SCALES, {
  sec_vort: { label: "vorticity (+ counter-clockwise: cyclonic north of the equator)", units: "×10⁻⁵/s", min: -20, max: 20, stops: spread(DIVERGE, -20, 20) },
  sec_div: { label: "divergence (+ spreading out, − converging)", units: "×10⁻⁵/s", min: -10, max: 10, stops: spread(DIVERGE, -10, 10) },
  sec_ti: { label: "turbulence index (Ellrod; 8 moderate, 12 severe)", units: "×10⁻⁷/s²", min: 0, max: 20, stops: spread(WIND, 0, 20) },
  // Richardson number: red below 0 (convection), orange-yellow to 0.25 (shear turbulence), green to
  // 1 (marginal), blue above (smooth). The scale stops at 3; larger values show as the top colour.
  sec_ri: { label: "Richardson number (below 0.25: turbulent mixing; above 1: smooth)", units: "", min: -1, max: 3,
    stops: [[-1, "#99000d"], [0, "#f16913"], [0.25, "#fed976"], [0.6, "#a1d99b"], [1, "#41ab5d"], [2, "#4292c6"], [3, "#08306b"]] },
  // Boundary-layer depth (GFS HPBL), m; missing (ECMWF, older builds) sent as SEA_MISSING, see-through.
  hpbl: { label: "boundary-layer depth (how deep the air is mixed)", units: "m", min: -100, max: 3000, ends: [0, 3000],
    stops: [[-100, "#fff7ec", 0], [-1, "#fff7ec", 0], [0, "#fff7ec"], [300, "#fee8c8"], [600, "#fdd49e"], [1000, "#fdbb84"], [1500, "#fc8d59"], [2000, "#e34a33"], [3000, "#7f0000"]] },
  sec_stab: { label: "stability dθ/dz (low: can overturn; high: inversion, stratosphere)", units: "K/km", min: 0, max: 16, stops: spread(STAB, 0, 16) },
});
// Front diagnostics (from opc-sa-reconstruct), real GFS 1000-250 mb (1-99 %):
// theta-e 282-358 K; thermal gradient up to 4.5 K/100 km (a front: 1.2, the
// NWS manual's "6 C over 500 km"); frontogenesis about +-1.5-2 K/100 km/3 h.
const GRAD = ["#f7fcf5", "#c7e9c0", "#74c476", "#238b45", "#fdae61", "#d7191c", "#67001f"];
Object.assign(SCALES, {
  sec_thetae: { label: "equivalent potential temperature θe (air masses, moisture counted in)", units: "K", min: 280, max: 360, stops: spread(TEMP, 280, 360) },
  sec_grad: { label: "thermal gradient |∇θ| (a front zone from about 1.2)", units: "K/100 km", min: 0, max: 5, stops: spread(GRAD, 0, 5) },
  sec_fgen: { label: "frontogenesis (+ a front sharpening, − weakening)", units: "K/100 km/3 h", min: -3, max: 3, stops: spread(DIVERGE, -3, 3) },
});
// Advection and absolute vorticity (derived3d.js, 2026-12-10). Ranges from the real GFS 10 Dec 00Z run, 8 steps
// -15..+111 h, 1-99 %: 850 mb temperature advection -8.3..7.3 C/6 h (surface -10.6..3.9); 500 mb absolute vorticity
// -8..27 (negative south of the equator, where the Earth's spin is reversed); its advection raw -32..33 per 3 h, but
// after the 9-point smoothing the page applies (main.js) 1-99 % is about +-8.
const AVORT = ["#ffffff", "#fff7bc", "#fee391", "#fec44f", "#fe9929", "#ec7014", "#cc4c02", "#8c2d04"];
Object.assign(SCALES, {
  sec_tadv: { label: "temperature advection (red: warm air arriving, blue: cold)", units: "°C/6 h", min: -8, max: 8, stops: spread(DIVERGE, -8, 8) },
  // white up to 10 (the Earth's own spin at mid-latitudes), yellow to brown above (troughs, from about 16 as on NWS
  // charts); blue below 0: south of the equator, where cyclonic spin is negative
  sec_avort: { label: "absolute vorticity (the air's spin plus the Earth's; troughs and lows high)", units: "×10⁻⁵/s", min: -12, max: 36,
    stops: [[-12, "#2166ac"], [-4, "#92c5de"], [0, AVORT[0]], [10, AVORT[0]], [14, AVORT[1]], [16, AVORT[2]], [20, AVORT[3]], [24, AVORT[4]], [28, AVORT[5]], [32, AVORT[6]], [36, AVORT[7]]] },
  sec_vadv: { label: "vorticity advection (+ red: where rising air and lows are favoured)", units: "×10⁻⁵/s per 3 h", min: -8, max: 8, stops: spread(DIVERGE, -8, 8) },
});
// Thickness and pressure change (main.js CROSS, 2026-12-10). Real GFS 10 Dec 00Z, 13 steps -3..+168 h, 1-99 %:
// 1000-500 mb 4,853-5,817 m, 1000-850 mb 1,149-1,424 m (scales centred on the rain-snow rules, 5,400 and 1,300 m,
// the middle colour); 12 h change -15.7..+12.3 hPa, 24 h -21.7..+18.5; bergerons -0.9..1.1, 1.3 % of the map at 1
// or more (a 952 hPa storm in the Bering Sea that run).
const FALLS = [...DIVERGE].reverse();          // red where pressure falls, blue where it rises
Object.assign(SCALES, {
  thk500: { label: "1000–500 mb thickness (5,400 m: the rough rain–snow line)", units: "m", min: 4800, max: 6000, stops: spread(TEMP, 4800, 6000) },
  thk850: { label: "1000–850 mb thickness (1,300 m: the rough rain–snow line)", units: "m", min: 1150, max: 1450, stops: spread(TEMP, 1150, 1450) },
  // Missing (no step 12 or 24 h earlier; near the equator for bergerons) lands below the scale, see-through; the
  // browser clamps real values into it (main.js crossOf).
  dp12: { label: "sea-level pressure change over 12 h (red falling, blue rising)", units: "hPa", min: -17, max: 16, ends: [-16, 16],
    stops: [[-17, FALLS[0], 0], [-16.2, FALLS[0], 0], ...spread(FALLS, -16, 16)] },
  dp24: { label: "sea-level pressure change over 24 h (red falling, blue rising)", units: "hPa", min: -25.5, max: 24, ends: [-24, 24],
    stops: [[-25.5, FALLS[0], 0], [-24.3, FALLS[0], 0], ...spread(FALLS, -24, 24)] },
  bomb: { label: "pressure fall as a deepening rate (bergerons: 1 = a bomb's rate at that latitude)", units: "", min: -0.2, max: 2, ends: [0, 2],
    stops: [[-0.2, "#ffffff", 0], [0.1, "#ffffff", 0], [0.25, "#fee5d9", 0.7], [0.5, "#fcae91"], [1, "#de2d26"], [1.5, "#a50f15"], [2, "#67000d"]] },
});
// The marine boundary layer and moisture transport (main.js crossOf, 2026-12-10). Real GFS 10/00Z, 8 steps 0..+168 h,
// 1-99 % over the sea: sea minus 850 mb temperature 3.8..22.3 C (24 % at 13 or more), LTS 1.5..20.8 K (12 % at 18 or
// more); IVT everywhere 5..821 kg/m/s, ECMWF 6..810 (36 % at 250 or more, mostly the moist tropics). Missing (land) lands
// below the scale, see-through; real values are clamped in (main.js).
Object.assign(SCALES, {
  sst_t850: { label: "sea minus 850 mb temperature (above ~13 °C: cold air over warm sea, showers and cloud streets)", units: "°C", min: -6.5, max: 25, ends: [-5, 25],
    stops: [[-6.5, "#2166ac", 0], [-5.2, "#2166ac", 0], [-5, "#2166ac"], [0, "#92c5de"], [6, "#f7f7f7"], [10, "#fddbc7"], [13, "#f4a582"], [17, "#d6604d"], [21, "#b2182b"], [25, "#67001f"]] },
  lts: { label: "lower-air stability θ700 − θsurface (above ~18 K: stratocumulus decks under an inversion)", units: "K", min: -1.2, max: 25, ends: [0, 25],
    stops: [[-1.2, STAB[0], 0], [-0.1, STAB[0], 0], ...spread(STAB, 0, 25)] },
  ivt: { label: "moisture transport, IVT (250: an atmospheric river, outside the tropics; 500 strong; 750 extreme)", units: "kg/m/s", min: 0, max: 1250,
    stops: [[0, "#ffffff", 0], [100, "#ffffff", 0], [250, "#ffe066"], [500, "#f59f00"], [750, "#d9480f"], [1000, "#a61e4d"], [1250, "#5f3dc4"]] },
});
// The weather at the surface (2026-12-10; first guesses, measured below). Missing (SEA_MISSING) lands below the scale.
Object.assign(SCALES, {
  prate: { label: "precipitation rate (rain or snow as water)", units: "mm/h", min: -0.5, max: 25, ends: [0.1, 25],
    stops: [[-0.5, "#a6d4f2", 0], [0.09, "#a6d4f2", 0], [0.1, "#a6d4f2", 0.55], [1, "#4a90d9"], [2.5, "#1fa34a"], [5, "#f5e13b"], [10, "#f08c1a"], [16, "#d7191c"], [25, "#b4129b"]] },
  gust: { label: "wind gust at the surface", units: "kt", min: -2, max: 90, ends: [0, 90],
    stops: [[-2, WIND[0], 0], [-0.1, WIND[0], 0], ...spread(WIND, 0, 90)] },
  // grey, not white: white cloud vanished on the pale map (checked in the browser); clear sky see-through
  tcc: { label: "cloud cover, all levels (clear: see-through; dark grey: overcast)", units: "%", min: -2, max: 100, ends: [0, 100],
    stops: [[-2, "#9aa5b4", 0], [5, "#9aa5b4", 0], [30, "#9aa5b4", 0.35], [70, "#6f7b8c", 0.65], [100, "#4b5563", 0.85]] },
  cape: { label: "CAPE: energy for rising air (thunderstorm fuel)", units: "J/kg", min: -50, max: 4000, ends: [0, 4000],
    stops: [[-50, "#ffffcc", 0], [99, "#ffffcc", 0], [100, "#ffffcc", 0.6], [500, "#fed976"], [1000, "#fd8d3c"], [2000, "#e31a1c"], [3000, "#b10026"], [4000, "#6a00a8"]] },
});
SCALES.vol_fgen = { ...SCALES.sec_fgen };
SCALES.vol_vort = { ...SCALES.sec_vort };
SCALES.vol_div = { ...SCALES.sec_div };
SCALES.ssto = { ...SCALES.sst, label: "observed sea temperature (OISST daily mean)" };
SCALES.sstoa = { ...SCALES.ssta, label: "observed sea temperature anomaly vs 1991–2020 (OISST)" };

// GFS minus ECMWF (user request, 2026-09-29): one model's field minus the
// other's at the same valid time, on a diverging scale centred on zero (red:
// GFS higher, blue: ECMWF higher), symmetric +-range, with SST's see-through
// band below -range for land and ice (the browser clamps real values into
// the scale and sends missing ones as SEA_MISSING). Made on demand per field.
export function diffScale(key, range, { band = true, pair = "GFS − ECMWF" } = {}) {
  // `pair`: the two models' names as the label shows them ("GFS − ECMWF", "AIFS − ECMWF", 2026-11-18)
  const id = `${band ? "diff" : "diffv"}_${pair}_${key}`;
  if (!SCALES[id] && SCALES[key] && !band) {
    // (for the 3-D fill: plain diverging, no see-through band -- its values are stored clamped to +-range)
    SCALES[id] = { label: `${pair}: ${SCALES[key].label}`, units: SCALES[key].units, min: -range, max: range, anomaly: true, stops: spread(DIVERGE, -range, range) };
  }
  if (!SCALES[id] && SCALES[key]) {
    const lo = -range * 1.1;
    SCALES[id] = { label: `${pair}: ${SCALES[key].label}`, units: SCALES[key].units, min: lo, max: range, ends: [-range, range], anomaly: true,
      stops: [[lo, "#053061", 0], [-range * 1.005, "#053061", 0], ...spread(DIVERGE, -range, range)] };
  }
  return id;
}
// A scale's palette stretched over another range, made on demand (a case step that needs contrast where
// the values are, e.g. trade winds of 15-26 kt on a 0-40 kt scale instead of 0-60). Same colours, same
// label; values outside the range take the end colours.
export function rangedScale(key, min, max) {
  const id = `${key}@${min}_${max}`, s = SCALES[key];
  if (!SCALES[id] && s) {
    const lo = s.ends ? s.ends[0] : s.min, hi = s.ends ? s.ends[1] : s.max, f = (v) => min + ((v - lo) / (hi - lo)) * (max - min);
    SCALES[id] = { ...s, min, max, ends: [min, max], stops: s.stops.filter((st) => st[0] >= lo && st[0] <= hi).map(([v, c, a]) => (a === undefined ? [f(v), c] : [f(v), c, a])) };
  }
  return id;
}
SCALES.sec_rib = { ...SCALES.sec_ri, label: "bulk Richardson number, ground to this level (below 0.25: mixed from the ground)" };
