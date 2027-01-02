// Loads the explorer's gzipped uint16 bundles (see src/assemble/
// quantize_bundle.py for the layout) and turns them into Float32 fields.
// Each file is fetched once; at most `concurrency` downloads run at a time.
//
// GitHub Pages serves .gz as plain bytes, so the gzip is undone here with
// DecompressionStream -- unless the bytes don't start with the gzip magic
// number, which means some server already decoded them in transit.

const MISSING = 65535;

// The 16-bit codes in a file's gunzipped bytes. pack_codes.py stores each code as its difference from the one before,
// zigzagged, all the low bytes and then all the high ones, after one format byte: an odd length. An even length is
// plain little-endian codes (files made before 2026-12-26, and the ASCAT cells), returned as they are. Lossless.
export function decodeU16(buf) {
  if (buf.byteLength % 2 === 0) return new Uint16Array(buf);
  const b = new Uint8Array(buf), n = (b.length - 1) / 2, out = new Uint16Array(n);
  if (b[0] !== 1) throw new Error(`unknown packing format ${b[0]}`);
  for (let i = 0, v = 0; i < n; i++) {
    const z = b[1 + i] | (b[1 + n + i] << 8);
    v = (v + ((z >>> 1) ^ -(z & 1))) & 65535;
    out[i] = v;
  }
  return out;
}

export async function fetchU16(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  let buf = await res.arrayBuffer();
  const head = new Uint8Array(buf, 0, 2);
  if (head[0] === 0x1f && head[1] === 0x8b) {
    const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
    buf = await new Response(stream).arrayBuffer();
  }
  return decodeU16(buf);
}

export function dequantize(codes, fieldsMeta, n) {
  const out = {};
  fieldsMeta.forEach((m, i) => {
    const a = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const c = codes[i * n + k];
      a[k] = c === MISSING ? NaN : m.offset + c * m.res;
    }
    out[m.name] = a;
  });
  return out;
}

// "?v=<build id>" for any data file of this build (see BundleLoader).
export const buildVersion = (manifest) => `?v=${String(manifest.generated_at ?? "").replace(/\D/g, "")}`;

// budget: the most decoded bytes to keep (2026-10-10, iPhone review: playing the whole timeline with the 3-D slice
// held ~470 MB, enough for iOS to reload the tab). Over it, the least recently used decoded steps are dropped (and
// fetched again if needed). Infinity (desktop) keeps everything, as before.
export class BundleLoader {
  constructor(dataBase, manifest, concurrency = 6, budget = Infinity) {
    this.budget = budget;
    this.decodedBytes = 0;
    this.base = dataBase;
    this.manifest = manifest;
    this.n = manifest.grid.nlat * manifest.grid.nlon;
    this.cache = new Map();          // path -> Promise<{field: Float32Array}>
    this.decoded = new Map();        // path -> {field: Float32Array}, once resolved
    this.queue = [];
    this.active = 0;
    this.concurrency = concurrency;
    this.bytes = 0;
    // Files are named by valid time and REUSED by the next day's build with
    // new content, so every URL carries this build's id: a browser cache can
    // never hand back yesterday's run under today's manifest (it did, on
    // 2026-09-28: a 5-field bundle decoded against a 6-field manifest).
    this.version = buildVersion(manifest);
  }

  // model "clim" addresses the climatology files (export_climatology):
  // ("clim", slotHours, "rean"), ("clim", "YYYY-MM-DD", "sst"), ("clim", 0, "oisst").
  entry(model, lead, bundle) {
    if (model === "clim") {
      const c = this.manifest.clim;
      if (!c) return null;
      if (bundle === "oisst") return c.oisst ?? null;
      return c[bundle]?.[String(lead)] ?? null;
    }
    return this.manifest.files?.[model]?.[String(lead)]?.[bundle] ?? null;
  }

  has(model, lead, bundle) {
    return this.entry(model, lead, bundle) !== null;
  }

  // Resolves to {fieldName: Float32Array}, or null if the step is missing.
  load(model, lead, bundle) {
    const e = this.entry(model, lead, bundle);
    if (!e) return Promise.resolve(null);
    if (!this.cache.has(e.path)) {
      this.cache.set(e.path, new Promise((resolve, reject) => {
        this.queue.push(async () => {
          try {
            const codes = await fetchU16(`${this.base}/${e.path}${this.version}`);
            this.bytes += e.bytes;
            // Climatology on its own (coarser) grid carries its shape.
            const fields = dequantize(codes, e.fields, e.shape ? e.shape[0] * e.shape[1] : this.n);
            this.decoded.set(e.path, fields);
            this.decodedBytes += Object.values(fields).reduce((t, a) => t + a.byteLength, 0);
            this.evict(e.path);
            resolve(fields);
          } catch (err) {
            this.cache.delete(e.path);
            reject(err);
          }
        });
        this.pump();
      }));
    }
    return this.cache.get(e.path);
  }

  // Same, but only if already decoded (no waiting); null otherwise. A hit counts as a use (it moves to the back of
  // the eviction order).
  ready(model, lead, bundle) {
    const e = this.entry(model, lead, bundle);
    const f = e ? this.decoded.get(e.path) ?? null : null;
    if (f && this.budget !== Infinity) { this.decoded.delete(e.path); this.decoded.set(e.path, f); }
    return f;
  }

  // Whether a step is decoded, without counting as a use (status counts and readiness checks: counting them made the
  // eviction order follow the timeline instead of what's on screen; panel review round 2).
  isReady(model, lead, bundle) {
    const e = this.entry(model, lead, bundle);
    return !!(e && this.decoded.has(e.path));
  }

  // Drop the least recently used decoded steps until within the budget (never `keep`, the one just decoded).
  evict(keep) {
    if (this.decodedBytes <= this.budget) return;
    for (const [path, f] of this.decoded) {
      if (this.decodedBytes <= this.budget) break;
      if (path === keep) continue;
      this.decoded.delete(path); this.cache.delete(path);
      this.decodedBytes -= Object.values(f).reduce((t, a) => t + a.byteLength, 0);
    }
  }

  pump() {
    while (this.active < this.concurrency && this.queue.length) {
      const job = this.queue.shift();
      this.active++;
      job().finally(() => { this.active--; this.pump(); });
    }
  }
}
