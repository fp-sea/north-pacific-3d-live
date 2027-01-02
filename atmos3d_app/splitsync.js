// The split view's arithmetic (split.js; user request 2027-01-01): how one half's camera follows the other's, and the
// link that holds both halves. Pure, no imports: node --test loads it.
//
// A view is {pos: [x, y, z], target: [x, y, z], fov, globe}, the camera as main.js reports it.
export const CAMERA_LOCKS = ["all", "place", "off"];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (v) => Math.hypot(v[0], v[1], v[2]);
const halfTan = (fov) => Math.tan((fov * Math.PI) / 360);

// The camera the follower should have. "all": exactly the leader's. "place": the leader's spot and zoom, seen from
// the follower's own direction and lens; zoom is the width of map on screen, so a narrow lens stands further back.
// On the globe the camera circles the Earth's centre, so its direction IS the region: "place" is then the same as "all".
export function followView(leader, follower, lock) {
  if (lock === "off") return null;
  const d = sub(follower.pos, follower.target), L = len(d);
  if (lock === "all" || leader.globe || follower.globe || !(L > 0)) return leader;
  const dist = (len(sub(leader.pos, leader.target)) * halfTan(leader.fov)) / halfTan(follower.fov);
  return { ...leader, fov: follower.fov, pos: leader.target.map((t, i) => t + (d[i] / L) * dist) };
}

// Whether two cameras are the same to within a small fraction of the viewing distance (well under a pixel).
export function sameView(a, b, tol = 1e-5) {
  const eps = Math.max(1e-6, len(sub(a.pos, a.target)) * tol);
  return len(sub(a.pos, b.pos)) < eps && len(sub(a.target, b.target)) < eps && Math.abs(a.fov - b.fov) < 1e-4
    && a.globe === b.globe && (a.morph ?? 0) === (b.morph ?? 0);
}

// The time gap (user request 2027-01-01): the second view's time minus the first's, in hours. A time is ms in the
// forecast and a "YYYY-MM-DD" in the Past year, which has one map a day, so there the gap is the nearest whole number of days.
const dayMs = (d) => Date.parse(`${d}T00:00:00Z`);
export function shiftTime(t, hours) {
  if (typeof t === "number") return t + hours * 3600e3;
  return t && new Date(dayMs(t) + Math.round(hours / 24) * 86400e3).toISOString().slice(0, 10);
}
export const gapHours = (ta, tb) => Math.round(((typeof ta === "number" ? tb - ta : dayMs(tb) - dayMs(ta)) / 3600e3) * 1e4) / 1e4;
// Equal to within a second (positions are kept in hours, so ms don't survive exactly).
export const sameTime = (a, b) => a === b || (typeof a === "number" && typeof b === "number" && Math.abs(a - b) < 1000);
// "2 days 6 h later", for the second view.
export function gapText(hours) {
  const m = Math.round(Math.abs(hours) * 60), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), min = m % 60;
  if (!m) return "same time";
  return `${[d && `${d} day${d > 1 ? "s" : ""}`, h && `${h} h`, min && `${min} min`].filter(Boolean).join(" ")} ${hours > 0 ? "later" : "earlier"}`;
}

// "split=1&cam=all&time=1&gap=24&vex=1&a=<link>&b=<link>": each half's own share link (share.js, without its #), escaped whole.
export function encodeSplit({ cam = "all", time = true, gap = 0, vex = true, a = "", b = "" }) {
  return `split=1&cam=${cam}&time=${time ? 1 : 0}${gap ? `&gap=${gap}` : ""}&vex=${vex ? 1 : 0}&a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`;
}

// Back again; anything unreadable falls back to the defaults (everything locked, no view given). `aspect` is the
// width/height of the single view the page was opened from, when it was.
export function decodeSplit(hash) {
  const q = new URLSearchParams(String(hash || "").replace(/^#/, "")), ar = Number(q.get("ar")), gap = Number(q.get("gap"));
  return { cam: CAMERA_LOCKS.includes(q.get("cam")) ? q.get("cam") : "all", time: q.get("time") !== "0", gap: Math.abs(gap) <= 9000 ? gap : 0, vex: q.get("vex") !== "0",
    a: q.get("a") ?? "", b: q.get("b") ?? "", aspect: ar > 0 && ar < 20 ? ar : null };
}

// The same view from another model, for the second half when only one is given: GFS <-> ECMWF, anything else -> GFS.
export function otherModel(link) {
  const q = new URLSearchParams(link);
  if (!q.has("m")) return link;
  return link.replace(/(^|&)m=[a-z]+/, `$1m=${q.get("m") === "gfs" ? "ecmwf" : "gfs"}`);
}

// A half is narrower than the page it came from, and a camera keeps its height of view, not its width: step back by
// `factor` along the line of sight so the same stretch of map still fits across. Links without a flat camera are left alone.
export function stepBack(link, factor) {
  const q = new URLSearchParams(link), c = (q.get("c") ?? "").split(",").map(Number);
  if (!(factor > 1) || c.length !== 7 || !c.every(Number.isFinite) || q.get("g") === "1") return link;
  const pos = [0, 1, 2].map((i) => Math.round((c[i + 3] + (c[i] - c[i + 3]) * factor) * 10) / 10);
  return link.replace(/(^|&)c=[^&]*/, `$1c=${encodeURIComponent([...pos, ...c.slice(3)].join(","))}`);
}
