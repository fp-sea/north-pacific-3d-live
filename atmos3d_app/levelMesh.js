// One gridded layer of the explorer (a pressure level, or the sea-level
// surface) as a single mesh over the export grid. Everything that changes
// with time lives in paired vertex attributes for the two real forecast
// steps either side of the current time (A and B); the shader blends them
// with one uniform `t`, so animating between steps uploads nothing.
//
//   h: height (m)   -> z = h/1000 * vex + lift   (true height, exaggerated)
//   f: fill value    -> colour from a 256x1 lookup over [fMin, fMax]
//   c: contour value -> lines every cInterval, drawn per pixel with fwidth;
//      one value may be drawn bold (setBold: the 5,640 m / 564 dam line at
//      500 mb, as on the Ocean Prediction Center's charts; user request 2026-12-10)
//   l: a second set of lines over the first (setLines2; user request 2026-12-10: thickness over sea-level
//      pressure, divergence over the 250 mb jet, as on forecast charts): every l2Interval, coloured by which side
//      of l2Pivot they lie (e.g. red spreading, blue converging), the pivot line itself left out or drawn bold
//   o: 1 where the level is above ground, 0 where it lies below the surface
//      (level pressure > surface pressure); those pixels are not drawn
//
// Contours are computed in the fragment shader rather than traced as line
// geometry, so they follow the blended field smoothly during playback.
// Vertices store raw (lon, lat); GEO_GLSL projects them onto the flat map,
// the globe, or anywhere between (project.js).
//
// Map imprint: the basemap can be multiplied into this layer's colour
// (mapMix), so land shading and coastlines show ON the level -- used on the
// top visible level only, since the fills hide the ground's own map.
import * as THREE from "three";
import { texture } from "./colormaps.js?v=20261212100008";
import { GEO_GLSL, mercatorKm } from "./project.js?v=20261212100008";
import { SUN, NIGHT_GLSL } from "./sun.js?v=20261212100008";

// The 3-D tab's region (region.js), shared by every level: outside it the
// level's fill and lines fade to roiDim (user request, 2026-09-29: keep the
// other layers, but let the region stand out). roiMode 0 = no region,
// 1 = a wall (a band across a line, Mercator km, and heights), 2 = a layer
// (heights). Mercator km from muv and the map's bounds.
export const ROI = {
  roiMode: { value: 0 }, roiP: { value: new THREE.Vector2() }, roiD: { value: new THREE.Vector2(0, 1) },
  roiHalf: { value: 150 }, roiLen: { value: 1 }, roiLo: { value: 0 }, roiHi: { value: 12500 }, roiDim: { value: 0.35 },
  roiBounds: { value: new THREE.Vector4(0, 1, 0, 1) },          // x_west, x_east, y_south, y_north (km)
};

const VERT = /* glsl */ `
${GEO_GLSL}
attribute float hA; attribute float hB;
attribute float fA; attribute float fB;
attribute float cA; attribute float cB;
attribute float oA; attribute float oB;
attribute float lA; attribute float lB;
attribute vec2 muv;
uniform float t; uniform float vex; uniform float lift;
uniform float hMean; uniform float shadeGain;
varying vec2 vMuv;
varying float vF; varying float vC; varying float vO; varying float vH; varying float vLat; varying float vLon;
varying float vL;
varying vec3 vShadePos; varying vec3 vUp; varying vec3 vLight;
void main() {
  vO = mix(oA, oB, t);
  vL = mix(lA, lB, t);
  vLat = position.y; vLon = position.x;
  vMuv = muv;
  float h = mix(hA, hB, t);
  vH = h;
  vF = mix(fA, fB, t);
  vC = mix(cA, cB, t);
  float lat = position.y, lon = position.x;
  vec3 p = geoPosition(lat, lon, h * 0.001 * vex + lift, vec2(0.0));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  // Hillshade frame: local east/north/up from tiny steps, light from the
  // north-west about 40 deg up (the terrain-map convention). The shading
  // surface has its slopes steepened by shadeGain -- lighting only; the
  // sheet itself is drawn at h.
  vec3 p0 = geoPosition(lat, lon, lift, vec2(0.0));
  vec3 e = normalize(geoPosition(lat, lon + 0.05, lift, vec2(0.0)) - p0);
  vec3 n = normalize(geoPosition(lat + 0.05, lon, lift, vec2(0.0)) - p0);
  vUp = normalize(cross(e, n));
  vLight = normalize(-e + n + 1.2 * vUp);
  vShadePos = p0 + vUp * ((h - hMean) * 0.001 * vex * shadeGain);
}`;

const FRAG = /* glsl */ `
uniform sampler2D cmap;
uniform float fMin; uniform float fMax; uniform float fillOpacity; uniform bool showFill;
uniform float cInterval; uniform vec3 lineColor; uniform float lineOpacity; uniform bool showLines;
uniform float lineWidth;
uniform bool hasBold; uniform float boldValue; uniform float boldScale;
uniform bool showL2; uniform float l2Interval; uniform float l2Pivot; uniform vec3 l2Above; uniform vec3 l2Below;
uniform bool l2SkipPivot; uniform bool l2BoldPivot; uniform float l2Width;
uniform sampler2D mapTex; uniform float mapMix;
uniform bool shade;
uniform float fadeLat;
uniform float roiMode; uniform vec2 roiP; uniform vec2 roiD; uniform float roiHalf; uniform float roiLen;
uniform float roiLo; uniform float roiHi; uniform float roiDim; uniform vec4 roiBounds;
varying float vF; varying float vC; varying float vO; varying float vH; varying float vLat; varying float vLon;
varying float vL;
varying vec2 vMuv;
${NIGHT_GLSL}
varying vec3 vShadePos; varying vec3 vUp; varying vec3 vLight;
void main() {
  if (vO < 0.5) discard;
  vec4 col = vec4(0.0);
  if (showFill) {
    float u = clamp((vF - fMin) / (fMax - fMin), 0.0, 1.0);
    vec4 c = texture2D(cmap, vec2(u, 0.5));
    col = vec4(c.rgb, fillOpacity * c.a);        // scales may be see-through at some values (colormaps.js)
    if (shade) {
      // Brighter on slopes facing the light, darker facing away; a flat
      // sheet keeps its colours exactly.
      vec3 nrm = normalize(cross(dFdx(vShadePos), dFdy(vShadePos)));
      if (dot(nrm, vUp) < 0.0) nrm = -nrm;
      float s = clamp(1.0 + 1.2 * (dot(nrm, vLight) - dot(vUp, vLight)), 0.55, 1.3);
      col.rgb = clamp(col.rgb * s, 0.0, 1.0);
    }
  }
  if (showLines) {
    float v = vC / cInterval;
    float d = abs(fract(v - 0.5) - 0.5) / max(fwidth(v), 1e-6);   // distance to nearest line, px
    float a = (1.0 - clamp(d - 0.5 * lineWidth + 0.5, 0.0, 1.0)) * lineOpacity;
    if (hasBold) {   // the one bold contour, boldScale times as wide, fully opaque
      float db = abs(vC - boldValue) / max(fwidth(vC), 1e-6);
      a = max(a, 1.0 - clamp(db - 0.5 * lineWidth * boldScale + 0.5, 0.0, 1.0));
    }
    col.rgb = mix(col.rgb, lineColor, a);
    col.a = max(col.a, a);
  }
  if (showL2) {   // the second lines (setLines2): coloured by side of the pivot
    float rel = (vL - l2Pivot) / l2Interval;
    float near = floor(rel + 0.5);                                  // index of the nearest line; 0 is the pivot
    float d = abs(rel - near) / max(fwidth(rel), 1e-6);
    float w = l2Width * (near == 0.0 && l2BoldPivot ? 2.4 : 1.0);
    float a = 1.0 - clamp(d - 0.5 * w + 0.5, 0.0, 1.0);
    if (near == 0.0 && l2SkipPivot) a = 0.0;
    vec3 lc = near > 0.0 ? l2Above : (near < 0.0 ? l2Below : mix(l2Below, l2Above, 0.5));
    col.rgb = mix(col.rgb, lc, a * 0.95);
    col.a = max(col.a, a * 0.95);
  }
  col.a *= smoothstep(fadeLat - 10.0, fadeLat, vLat);   // the hemisphere view fades out toward the tropics
  if (col.a < 0.01) discard;
  if (mapMix > 0.0) {   // the map printed on the top level: day and night too, like the ground (sun.js)
    col.rgb *= mix(vec3(1.0), texture2D(mapTex, vMuv).rgb, mapMix);
    col.rgb = dayNight(col.rgb, vLat, vLon, showFill ? 0.25 : 1.0);
  }
  if (roiMode > 0.5) {
    bool inside = vH >= roiLo - 1.0 && vH <= roiHi + 1.0;
    if (roiMode < 1.5) {
      vec2 m = vec2(mix(roiBounds.x, roiBounds.y, vMuv.x), mix(roiBounds.z, roiBounds.w, vMuv.y)) - roiP;
      float s = dot(m, roiD), o = m.x * roiD.y - m.y * roiD.x;
      inside = inside && s >= 0.0 && s <= roiLen && abs(o) <= roiHalf;
    }
    if (!inside) { col.a *= roiDim; if (col.a < 0.01) discard; }
  }
  gl_FragColor = col;
}`;

export class GridLayer {
  // grid: manifest.grid; geo: makeGeo() from project.js (shared uniforms)
  constructor(grid, geo, { lift = 0, lineColor = "#222", lineWidth = 1.2, renderOrder = 1 } = {}) {
    const { nlat, nlon, lat0, dlat, lon0, dlon } = grid;
    const n = nlat * nlon;
    this.n = n;
    const pos = new Float32Array(n * 3), muv = new Float32Array(n * 2);
    const b = geo.bounds;
    for (let j = 0; j < nlat; j++) {
      for (let i = 0; i < nlon; i++) {
        const lat = lat0 + j * dlat, lon = lon0 + i * dlon, k = j * nlon + i;
        pos.set([lon, lat, 0], k * 3);
        const [mx, my] = mercatorKm(Math.max(-89.5, Math.min(89.5, lat)), lon);   // finite at the pole (hemisphere grid)
        muv.set([(mx - b.x_west) / (b.x_east - b.x_west), (my - b.y_south) / (b.y_north - b.y_south)], k * 2);
      }
    }
    const index = [];
    for (let j = 0; j < nlat - 1; j++) {
      for (let i = 0; i < nlon - 1; i++) {
        const a = j * nlon + i, b = a + 1, c = a + nlon, d = c + 1;
        index.push(a, c, b, b, c, d);
      }
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geom.setAttribute("muv", new THREE.BufferAttribute(muv, 2));
    for (const name of ["hA", "hB", "fA", "fB", "cA", "cB", "oA", "oB", "lA", "lB"]) {
      const attr = new THREE.BufferAttribute(new Float32Array(n), 1);
      attr.setUsage(THREE.DynamicDrawUsage);
      geom.setAttribute(name, attr);
    }
    geom.setIndex(index);
    this.uniforms = {
      ...geo.uniforms, ...SUN,
      t: { value: 0 }, vex: { value: 120 }, lift: { value: lift },
      cmap: { value: null }, fMin: { value: 0 }, fMax: { value: 1 },
      fillOpacity: { value: 0.8 }, showFill: { value: false },
      cInterval: { value: 1 }, lineColor: { value: new THREE.Color(lineColor) },
      lineOpacity: { value: 0.9 }, showLines: { value: true }, lineWidth: { value: lineWidth },
      hasBold: { value: false }, boldValue: { value: 0 }, boldScale: { value: 2.8 },
      showL2: { value: false }, l2Interval: { value: 1 }, l2Pivot: { value: 0 }, l2Above: { value: new THREE.Color("#c0392b") },
      l2Below: { value: new THREE.Color("#1f5fa8") }, l2SkipPivot: { value: false }, l2BoldPivot: { value: false }, l2Width: { value: 1.7 },
      mapTex: { value: null }, mapMix: { value: 0 },
      hMean: { value: 0 }, shadeGain: { value: 10 }, shade: { value: false }, fadeLat: { value: -1000 },
      ...ROI,
    };
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    });
    this.mesh = new THREE.Mesh(geom, this.material);
    this.mesh.frustumCulled = false;   // vertices move in the shader
    this.mesh.renderOrder = renderOrder;
    this.geom = geom;
    this.slotLead = { A: null, B: null };
  }

  // values: {h?, f?, c?, o?, l?: Float32Array}; slot: "A" | "B". A missing o
  // means "everywhere above ground".
  setSlot(slot, lead, values) {
    for (const key of ["h", "f", "c", "o", "l"]) {
      const attr = this.geom.getAttribute(key + slot);
      if (values[key]) attr.array.set(values[key]);
      else attr.array.fill(key === "o" ? 1 : 0);
      attr.needsUpdate = true;
    }
    this.slotLead[slot] = lead;
  }

  setFill(scaleKey, scale) {
    if (!scaleKey) { this.uniforms.showFill.value = false; return; }
    this.uniforms.showFill.value = true;
    this.uniforms.cmap.value = texture(scaleKey);
    this.uniforms.fMin.value = scale.min;
    this.uniforms.fMax.value = scale.max;
  }

  // One contour drawn bold (value in the contour's units, or null for none).
  setBold(value) {
    this.uniforms.hasBold.value = value != null;
    if (value != null) this.uniforms.boldValue.value = value;
  }

  // The second lines: null to hide, or {interval, pivot, above, below (CSS colours), skipPivot, boldPivot}.
  setLines2(spec) {
    const u = this.uniforms;
    u.showL2.value = !!spec;
    if (!spec) return;
    u.l2Interval.value = spec.interval; u.l2Pivot.value = spec.pivot ?? 0;
    u.l2Above.value.set(spec.above ?? "#c0392b"); u.l2Below.value.set(spec.below ?? "#1f5fa8");
    u.l2SkipPivot.value = !!spec.skipPivot; u.l2BoldPivot.value = !!spec.boldPivot;
  }

  set visible(v) { this.mesh.visible = v; }
  get visible() { return this.mesh.visible; }
}
