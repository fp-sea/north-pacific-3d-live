// The split view (split.html; user request 2027-01-01): the explorer twice, side by side, each half the whole page in
// a frame of its own, with its camera, time and height stretch locked to the other's or free. This is the page
// around the two; main.js finds it as window.parent.np3dSplit and reports each frame, and splitsync.js does the sums.
//
// The half you last touched leads and the other follows, so there is no "main" one. The clock has a leader of its own:
// the half whose time last changed. Touching a half to turn the map mustn't move the time, and would when its
// timeline has ended and it waits at its last step.
import { decodeSplit, encodeSplit, followView, gapHours, gapText, otherModel, sameTime, sameView, shiftTime, stepBack } from "./splitsync.js?v=20270102100009";

const $ = (id) => document.getElementById(id);
const other = (side) => (side === "a" ? "b" : "a");
const start = decodeSplit(location.hash);
const sides = { a: null, b: null };                    // each half's controls (main.js splitApi), once it has loaded
const lock = { cam: start.cam, time: start.time, gap: start.gap, vex: start.vex };
let leader = "a", clock = "a";
let pushed = null;                                     // the last time handed over: {t, want, got}; null: hand it over afresh
let said = "";

const sameTimeKind = () => sides.a.timeKind() && sides.a.timeKind() === sides.b.timeKind();
const both = () => sides.a && sides.b;

// The time `side` should show when the other shows t.
const partner = (side, t) => shiftTime(t, side === "b" ? lock.gap : -lock.gap);

function syncTime() {
  if (!sameTimeKind()) { pushed = null; clock = leader; return; }
  // the follower's time moved by itself: you stepped, dragged or played it, so it has the clock now
  if (pushed && !sameTime(sides[other(clock)].time(), pushed.got)) {
    if (sides[clock].playing()) sides[clock].play(false);
    clock = other(clock); pushed = null;
  }
  const F = sides[other(clock)], t = sides[clock].time();
  if (!pushed || !sameTime(pushed.t, t)) {
    const want = partner(other(clock), t);
    F.setTime(want);
    pushed = { t, want, got: F.time() };               // what it could show: its timeline may end earlier
  }
  const on = sides.a.playing() || sides.b.playing();
  sides.a.showPlaying(on); sides.b.showPlaying(on);
}

// What the locks can't do just now, in words; nothing when they work.
function status() {
  if (!both()) return "Loading both views…";
  const out = [];
  if (lock.cam !== "off" && sides.a.kind() !== sides.b.kind()) out.push("the two sides show different maps, so each moves on its own");
  if (lock.time && !sameTimeKind()) out.push("the two sides run on different clocks, so each keeps its own time");
  else if (lock.time && pushed && !sameTime(pushed.want, pushed.got)) out.push(`the ${clock === "a" ? "second" : "first"} view has nothing ${lock.gap ? "that far along" : "at this time"} and shows its nearest`);
  else if (lock.time && sides.a.timeKind() === "day" && lock.gap % 24) out.push(`the Past year has one map a day, so ${Math.round(lock.gap / 24) ? `the second is ${gapText(Math.round(lock.gap / 24) * 24)}` : "both show the same day"}`);
  const s = out.join("; ");
  return s && `${s[0].toUpperCase()}${s.slice(1)}.`;
}

window.np3dSplit = {
  attach(side, api) { sides[side] = api; pushed = null; if (side === "a" && !$("frameB").src) openSecond(otherModel(api.link())); },
  // You touched this half: its camera and stretch lead from now on.
  input(side) { if (both()) leader = side; },
  // Play pressed here while the other half is the one playing: that pauses the pair. True when it did.
  pauseOther(side) {
    if (!lock.time || !both() || !sameTimeKind() || !sides[other(side)].playing()) return false;
    sides[other(side)].play(false); return true;
  },
  // Each half calls this every frame, after its own camera and clock have moved and before it draws.
  frame(side) {
    if (!both()) return;
    const me = sides[side], it = sides[other(side)];
    it.pointAt(me.kind() === "map" && it.kind() === "map" ? me.pointer() : null);
    if (lock.time && side === "a") syncTime();
    if (side !== leader) return;
    if (lock.cam !== "off" && me.kind() === it.kind() && me.kind() !== "sim") {
      const now = it.view(), want = followView(me.view(), now, lock.cam);
      if (!sameView(want, now)) it.setView(want);
    }
    if (lock.vex && me.kind() !== "sim" && it.kind() !== "sim" && me.vex() !== it.vex()) it.setVex(me.vex());
  },
  // While playing together, the leader waits until the other has the step too.
  readyAt(side, t) { return !lock.time || !both() || side !== clock || !sameTimeKind() || sides[other(side)].readyAt(partner(other(side), t)); },
  // A newer forecast: both halves together, so they never show two different builds.
  reload() { history.replaceState(null, "", `#${link()}`); location.reload(); },
};

const link = () => encodeSplit({ ...lock, a: sides.a?.link() ?? start.a, b: sides.b?.link() ?? start.b });
const page = (hash) => `atmos3d.html${hash ? `#${hash}` : ""}`;
function openSecond(hash) { $("frameB").src = page(hash); }

$("camLock").value = lock.cam; $("vexLock").checked = lock.vex;
$("camLock").addEventListener("change", (e) => { lock.cam = e.target.value; });
// The time menu: the same, a set gap, the gap the two have now, or off. A gap not on the list gets a line of its own.
function showGap() {
  const sel = $("timeLock"), v = lock.time ? String(lock.gap) : "off", own = $("gapOwn");
  const listed = [...sel.options].some((o) => o !== own && o.value === v);
  own.hidden = listed;
  if (!listed) { own.value = v; own.textContent = `second ${gapText(lock.gap)}`; }
  sel.value = v;
}
showGap();
$("timeLock").addEventListener("change", (e) => {
  const v = e.target.value, was = lock.time;
  pushed = null; clock = leader;
  if (v === "off") {
    lock.time = false;
    if (was && both()) for (const s of ["a", "b"]) sides[s].showPlaying(sides[s].playing());
  } else if (v === "keep") {
    if (both() && sameTimeKind()) { lock.gap = gapHours(sides.a.time(), sides.b.time()); lock.time = true; }
  } else {
    lock.gap = Number(v); lock.time = true;
    if (lock.gap) clock = "a";                         // a gap is counted from the first view, wherever you clicked last
  }
  showGap();
});
$("vexLock").addEventListener("change", (e) => { lock.vex = e.target.checked; });
const copy = (from) => { if (both()) { sides[other(from)].apply(sides[from].link()); leader = clock = from; pushed = null; } };
$("copyAB").addEventListener("click", () => copy("a"));
$("copyBA").addEventListener("click", () => copy("b"));
$("swapAB").addEventListener("click", () => {
  if (!both()) return;
  const [a, b] = [sides.a.link(), sides.b.link()];
  sides.a.apply(b); sides.b.apply(a); pushed = null;
  clock = other(clock); lock.gap = -lock.gap || 0; showGap();      // the times swap too, so the gap turns round
});
$("keepA").addEventListener("click", () => { location.href = page(sides.a?.link() ?? start.a); });
$("keepB").addEventListener("click", () => { location.href = page(sides.b?.link() ?? start.b); });
$("splitLink").addEventListener("click", async () => {
  const url = `${location.origin}${location.pathname}#${link()}`;
  history.replaceState(null, "", url);
  let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; } catch { /* the address bar has it */ }
  said = ok ? "Link copied: it opens both views as they are." : "The link is in the address bar: copy it from there.";
  show(); setTimeout(() => { said = ""; show(); }, 5000);
});
function show() { const s = said || status(); if ($("splitStatus").textContent !== s) $("splitStatus").textContent = s; }
setInterval(show, 500); show();

// another split link pasted over this one: only the part after the # changes, so the browser wouldn't load it itself
window.addEventListener("hashchange", () => location.reload());

// Phones can't hold two 3-D views (memory, and no room): say so, and load nothing.
if (Math.min(screen.width, screen.height) <= 500) {
  $("splitSmall").hidden = false; $("splitStage").hidden = true; document.querySelector(".splitbar").hidden = true; $("splitStatus").hidden = true;
  $("splitSmallGo").href = page(start.a);
} else {
  const el = $("frameA"), factor = start.aspect ? 0.75 * start.aspect / (el.clientWidth / el.clientHeight) : 1;      // 0.75: a little off each side, or the map gets too small
  const a = stepBack(start.a, factor);
  el.src = page(a);
  // the second half: its own link, or the first one's view from the other model (without a link, once the first has loaded)
  if (start.b) openSecond(start.b); else if (a) openSecond(otherModel(a));
}
