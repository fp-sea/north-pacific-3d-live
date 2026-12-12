// Day and night on the map (user request, 2026-12-10: "indicate night/day ... a clear yet subtle visualization as
// the sun goes across", a toggle, on by default).
//
// subsolar(ms): the point where the Sun is overhead at that instant -- its declination (the latitude) and the
// longitude where it's local solar noon -- by NOAA's solar calculator (after Meeus, Astronomical Algorithms): good
// to about 0.01 deg. (The shorter Spencer series was tried first and was 0.4 deg off at the 2026 March equinox.)
// sunElevation(lat, lon, sub): the Sun's height above the horizon there, degrees (refraction not included).
//
// NIGHT_GLSL shades a map colour by that elevation, per pixel, in the shaders (ground.js, levelMesh.js):
//   day (Sun above the horizon)        unchanged
//   twilight (0 to -12 deg)            darkening smoothly (nautical twilight ends at -12 deg)
//   night (below -12 deg)              about 40 % darker, a little bluer (on the ground; a quarter of that on
//                                      the top level's colour fill, so its colours still match the key)
//   sunrise/sunset line (-0.833 deg)   a faint amber line: the Sun's upper edge on the horizon, refraction included
// SUN holds the shared uniforms; main.js sets them from the time on screen. Pure, no imports: node --test loads it.

const DEG = Math.PI / 180;

export function subsolar(ms) {
  const T = (ms / 86400e3 + 2440587.5 - 2451545) / 36525;                       // Julian centuries from J2000
  const rad = (x) => x * DEG;
  const L0 = (((280.46646 + T * (36000.76983 + T * 0.0003032)) % 360) + 360) % 360; // mean longitude, deg
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);                       // mean anomaly, deg
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = Math.sin(rad(M)) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(rad(2 * M)) * (0.019993 - 0.000101 * T)
    + Math.sin(rad(3 * M)) * 0.000289;
  const omega = 125.04 - 1934.136 * T;
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(rad(omega));             // apparent longitude, deg
  const eps = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60 + 0.00256 * Math.cos(rad(omega));
  const decl = Math.asin(Math.sin(rad(eps)) * Math.sin(rad(lambda))) / DEG;
  const y = Math.tan(rad(eps / 2)) ** 2;
  const eqtime = (4 / DEG) * (y * Math.sin(rad(2 * L0)) - 2 * e * Math.sin(rad(M)) + 4 * e * y * Math.sin(rad(M)) * Math.cos(rad(2 * L0))
    - 0.5 * y * y * Math.sin(rad(4 * L0)) - 1.25 * e * e * Math.sin(rad(2 * M)));   // minutes
  const hours = (((ms / 3600e3) % 24) + 24) % 24;                                // UTC hours of the day
  const lon = -15 * (hours - 12 + eqtime / 60);                                  // solar noon's longitude, E
  return { lat: decl, lon: ((((lon + 180) % 360) + 360) % 360) - 180 };
}

export function sunElevation(lat, lon, sub) {
  const s = Math.sin(lat * DEG) * Math.sin(sub.lat * DEG) + Math.cos(lat * DEG) * Math.cos(sub.lat * DEG) * Math.cos((lon - sub.lon) * DEG);
  return Math.asin(Math.max(-1, Math.min(1, s))) / DEG;
}

// Shared by every shader that shades the map; nightOn 0 leaves colours exactly as they were.
export const SUN = { sunLat: { value: 0 }, sunLon: { value: 0 }, nightOn: { value: 0 } };

export const NIGHT_GLSL = /* glsl */ `
uniform float sunLat; uniform float sunLon; uniform float nightOn;
// strength: 1 on the ground; less on a level's colour fill, so the colours can still be read against the key
vec3 dayNight(vec3 col, float lat, float lon, float strength) {
  if (nightOn < 0.5) return col;
  float d = 0.01745329;
  float s = sin(lat * d) * sin(sunLat * d) + cos(lat * d) * cos(sunLat * d) * cos((lon - sunLon) * d);
  float e = asin(clamp(s, -1.0, 1.0)) / d;                       // the Sun's elevation here, degrees
  float night = 1.0 - smoothstep(-12.0, 0.0, e);                 // 0 in daylight, 1 once twilight is over
  col *= mix(vec3(1.0), vec3(0.56, 0.60, 0.74), night * strength);
  float px = abs(e + 0.833) / max(fwidth(e), 1e-4);              // distance to the sunrise/sunset line, pixels
  col = mix(col, vec3(0.97, 0.70, 0.30), 0.5 * (1.0 - clamp(px - 0.6, 0.0, 1.0)));
  return col;
}`;
