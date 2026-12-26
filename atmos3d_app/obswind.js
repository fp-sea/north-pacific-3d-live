// Observed winds against the model (user request 2026-12-13: "observed ocean winds"): the buoys' reports at the time
// on screen, adjusted to the models' 10 m height, and a score of the model's 10 m wind against them. Pure: main.js draws.
//
// doc: obswind.json from export_obs_wind: {stations: [{id, lat, lon}], obs: {id: [[unix minutes, wdir, wspd, gst,
// pres, wvht], ...]}}. Speeds m/s, directions degrees the wind blows FROM, as NDBC reports them.

// NDBC buoys measure at about 4 m (3-m discus and 6-m NOMAD hulls: 3.8-4.1 m), the models' wind is at 10 m. Over the
// sea in neutral air the wind grows with the log of height: u(10) = u(z) ln(10/z0) / ln(z/z0), z0 about 0.2 mm
// (a typical open-sea roughness; it varies with the waves). From 4 m that's x1.09: a buoy's 20 kt is about 22 kt at
// 10 m. Stable air (warm air over cold sea) makes the real increase larger, unstable air smaller.
export const BUOY_Z_M = 4, SEA_Z0_M = 0.0002;
export function to10m(speed, z = BUOY_Z_M, z0 = SEA_Z0_M) {
  return speed == null ? null : speed * (Math.log(10 / z0) / Math.log(z / z0));
}

// Each buoy's report nearest the time (within maxMin minutes), with u, v (m/s, toward east and north; NOT height-
// adjusted). Buoys with no report that close are left out.
export function obsAt(doc, ms, maxMin = 30) {
  const tm = ms / 60000, out = [];
  for (const st of doc?.stations ?? []) {
    const rows = doc.obs[st.id];
    if (!rows?.length) continue;
    let best = null;
    for (const r of rows) if (Math.abs(r[0] - tm) <= maxMin && (!best || Math.abs(r[0] - tm) < Math.abs(best[0] - tm))) best = r;
    if (!best || best[2] == null) continue;
    const [t, dir, spd, gst, pres, wvht] = best;
    const a = ((dir ?? 0) * Math.PI) / 180;
    out.push({ id: st.id, lat: st.lat, lon: st.lon, t: t * 60000, dir, spd, gst, pres, wvht,
      u: dir == null ? 0 : -spd * Math.sin(a), v: dir == null ? 0 : -spd * Math.cos(a) });
  }
  return out;
}

// The model against the buoys: pairs [{o: {u, v} at 10 m, m: {u, v}}]. bias: the model's mean speed minus the buoys'
// (m/s; + the model too strong); rms: the root-mean-square of the vector difference (m/s: speed and direction
// errors together); dir: the median of the direction differences (degrees, only where both blow at 5 m/s or more,
// since light winds' directions wander).
export function windScore(pairs) {
  const n = pairs.length;
  if (!n) return null;
  let b = 0, r = 0;
  const dirs = [];
  for (const { o, m } of pairs) {
    const so = Math.hypot(o.u, o.v), sm = Math.hypot(m.u, m.v);
    b += sm - so;
    r += (m.u - o.u) ** 2 + (m.v - o.v) ** 2;
    if (so >= 5 && sm >= 5) {
      const d = (Math.atan2(m.v, m.u) - Math.atan2(o.v, o.u)) * (180 / Math.PI);
      dirs.push(Math.abs(((d + 540) % 360) - 180));
    }
  }
  dirs.sort((x, y) => x - y);
  return { n, bias: b / n, rms: Math.sqrt(r / n), dir: dirs.length ? dirs[Math.floor(dirs.length / 2)] : null, nDir: dirs.length };
}

// The past 24 h view (user request 2026-12-14, like the OPC reconstruction's ASCAT panel): every ASCAT pass of the 24
// hours up to the time on screen, coloured by how long before that time it was measured, in AGE_BANDS bands of
// AGE_BAND_H hours (band 0 the newest). A pass is dated by its median time over the box (it crosses it in ~25 min).
// -1: outside the 24 h (or after the time on screen).
export const AGE_BAND_H = 4, AGE_BANDS = 6;
export function ageBand(tMin, nowMin) {
  const age = (nowMin - tMin) / 60;
  return age < 0 || age >= AGE_BAND_H * AGE_BANDS ? -1 : Math.floor(age / AGE_BAND_H);
}
// Newest to oldest, the older ones fading (as on OPC's panel), all apart from the model's surface barbs (blue on the
// light map, yellow on the dark one): red, orange, amber, then tan.
export const AGE_COLORS = {
  light: ["#c1121f", "#e05a00", "#e89200", "#c79a3e", "#bda476", "#c2b49a"],
  dark: ["#ff5a5f", "#ff8a3d", "#f5a524", "#c98a3a", "#9c7148", "#7d6a5a"],
};
