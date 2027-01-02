// Which derived colour fills suit which pressure level (user question 2026-12-10: "each derived product is
// calculated at each layer -- does that make sense?"). All of them are computed at every level (cheap, and the
// 3-D region and slices fill between levels), but the colour menu lists the ones that tell you something at a
// level first and puts the rest in a "less telling here" group, each with the reason. Standard practice:
//
//   vort    troughs and lows: 1000-500 mb (500 is the classic vorticity chart); at 300-200 the jet's shear dominates
//   div     where air spreads out aloft over a deepening low (300-200) and converges near the surface (1000-850);
//           at 700-500 it's close to zero by nature (the "level of non-divergence"), so mostly noise
//   thetae  air masses with their moisture: 1000-700; above that there's almost no moisture, so it's just theta
//   grad,   fronts are drawn from the low-level temperature field (850 is the textbook level, 1000-700 all work);
//   fgen    at 500 and above the gradient is mostly the jet and the tropopause, a different thing
//   rib     mixing from the ground up: 1000-700 mb; the boundary layer never reaches 500 mb and above
//   tadv    temperature advection: 1000-700 mb (850 the standard); avort at 850-500 (500 the classic chart);
//   vadv    vorticity advection at 700-300 (500 the classic)
// Pure, no imports: node --test loads it.

const FIT = {
  vort: { good: [1000, 925, 850, 700, 500], why: "at the jet's height the wind's shear dominates the spin; troughs read best at 500 mb" },
  div: { good: [1000, 925, 850, 300, 250, 200], why: "near the middle of the atmosphere divergence is close to zero by nature, so this is mostly noise; look at 300–200 mb aloft or 925–850 mb near the surface" },
  thetae: { good: [1000, 925, 850, 700], why: "there's almost no water vapour this high, so θe is just θ; use 850 mb" },
  grad: { good: [1000, 925, 850, 700], why: "this high the gradient is mostly the jet and the tropopause, not a front; fronts are drawn at 850 mb" },
  fgen: { good: [1000, 925, 850, 700], why: "this high it's the jet and the tropopause sharpening, not a front forming; fronts are drawn at 850 mb" },
  rib: { good: [1000, 925, 850, 700], why: "the ground's mixed layer never reaches this high, so the number is always large; use 925–700 mb" },
  tadv: { good: [1000, 925, 850, 700], why: "warm and cold advection is read low down, where it builds and steers storms: 850 mb is the standard" },
  avort: { good: [850, 700, 500], why: "the classic chart is 500 mb; this high the jet's shear dominates, this low friction blurs it" },
  vadv: { good: [700, 500, 300], why: "it's read at 500 mb (or 700–300): where it's positive, rising air and surface lows are favoured below" },
};

// true if the fill kind tells you something at pressure level lv (hPa); kinds not listed always fit.
export function fitsLevel(kind, lv) {
  return !FIT[kind] || FIT[kind].good.includes(lv);
}

// Why a kind is less telling at a level, or null if it fits.
export function whyNot(kind, lv) {
  return fitsLevel(kind, lv) ? null : FIT[kind].why;
}

// Split a level's menu kinds into [suited, lessTelling], keeping their order.
export function splitByFit(kinds, lv) {
  return [kinds.filter((k) => fitsLevel(k, lv)), kinds.filter((k) => !fitsLevel(k, lv))];
}
