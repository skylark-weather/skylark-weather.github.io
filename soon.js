import { lightning, list, pixel, rates } from './radar.js';

// Is rain or snow heading for this place? Compares two radar pictures 30 minutes apart, then follows the rain along.
const WIDE = 1725, CELL = 4, HALF = 50, REACH = 14; // km; cells each way (200 km); the furthest move we look for (112 km/h)

// Average rain in 4 km squares around a place, squashed so one downpour does not drown out the rest.
function squares(rates, at, half) {
  const n = half * 2, out = new Float32Array(n * n), x0 = Math.round(at.x) - half * CELL, y0 = Math.round(at.y) - half * CELL;
  for (let i = 0; i < n * n; i++) {
    let sum = 0;
    for (let k = 0; k < CELL * CELL; k++) {
      const x = x0 + (i % n) * CELL + k % CELL, y = y0 + (i / n | 0) * CELL + (k / CELL | 0);
      sum += x >= 0 && x < WIDE ? Math.sqrt(Math.min(Math.max(rates[y * WIDE + x] ?? 0, 0), 10)) : 0;
    }
    out[i] = sum / (CELL * CELL);
  }
  return out;
}

// How far the rain moved between two pictures, in km, or null if we cannot tell.
export function motion(before, now, at) {
  const big = HALF + REACH, a = squares(before, at, big), b = squares(now, at, HALF), n = HALF * 2, m = big * 2, score = new Map();
  let bb = 0, wet = 0, best = { s: 0 };
  for (const v of b) { bb += v * v; wet += v > 0.1; }
  if (wet < 40) return { x: 0, y: 0 }; // next to no rain within 200 km
  for (let dy = -REACH; dy <= REACH; dy++) for (let dx = -REACH; dx <= REACH; dx++) {
    let ab = 0, aa = 0;
    for (let y = 0; y < n; y++) for (let x = 0, i = y * n, j = (y + REACH - dy) * m + REACH - dx; x < n; x++, i++, j++) { ab += a[j] * b[i]; aa += a[j] * a[j]; }
    const s = aa ? ab / Math.sqrt(aa * bb) : 0;
    score.set(`${dx},${dy}`, s);
    if (s > best.s) best = { s, dx, dy };
  }
  if (best.s < 0.3) return null;
  const at2 = (x, y) => score.get(`${x},${y}`) ?? 0;
  const fine = (l, r) => (l && r && 2 * best.s - l - r > 0 ? (r - l) / 2 / (2 * best.s - l - r) : 0); // between the squares
  return { x: (best.dx + fine(at2(best.dx - 1, best.dy), at2(best.dx + 1, best.dy))) * CELL, y: (best.dy + fine(at2(best.dx, best.dy - 1), at2(best.dx, best.dy + 1))) * CELL };
}

// The share of the area that should be over the place in so many minutes that has rain in it, and how hard it falls.
export function heading(now, at, move, minutes, r = Math.round(3 + minutes / 15)) {
  const k = minutes / 30, cx = Math.round(at.x - move.x * k), cy = Math.round(at.y - move.y * k);
  let wet = 0, seen = 0, sum = 0;
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    if (x * x + y * y > r * r || cx + x < 0 || cx + x >= WIDE) continue;
    const v = now[(cy + y) * WIDE + cx + x] ?? -1;
    if (v < 0) continue;
    seen++;
    if (v >= 0.1) { wet++; sum += v; }
  }
  return seen ? { share: wet / seen, rate: wet ? sum / wet : 0 } : null;
}

// Follows lightning along with the rain: how near it should come in two hours (km), and when it is first within 30 km.
export function storm({ end, bolts }, at, move) {
  let gap = Infinity, time = null;
  for (let m = 0; m <= 120; m += 15) {
    const d = Math.min(...bolts.map((b) => Math.hypot(b.x + move.x * m / 30 - at.x, b.y + move.y * m / 30 - at.y)));
    if (d <= 30) time ??= end + m * 60e3;
    gap = Math.min(gap, d);
  }
  return { gap: Math.min(gap, 999), time, now: time === end };
}

// Rain every 15 minutes for the next two hours, and lightning. Each is null if we cannot tell.
export async function ahead(place) {
  const files = await list(), last = files.at(-1), first = files.find((f) => last.time - f.time === 30 * 60e3);
  if (!first || Date.now() - last.time > 45 * 60e3) return { rain: null, storm: null };
  const sky = lightning(+last.time).catch((e) => { console.warn(e); return null; });
  const before = await rates(first.key), now = await rates(last.key), at = pixel(place.lat, place.lon), move = motion(before, now, at);
  const flashes = await sky, bolts = flashes && move ? storm(flashes, at, move) : null;
  if (!move || !heading(now, at, move, 0)) return { rain: null, storm: bolts };
  const rain = [0, 15, 30, 45, 60, 75, 90, 105, 120].map((m) => ({ time: +last.time + m * 60e3, ...(heading(now, at, move, m) ?? { share: 0, rate: 0 }), near: heading(now, at, move, m, 30)?.share ?? 0 }));
  return { rain, storm: bolts };
}

// Runs in the background, so the page does not freeze on a slow phone.
if (globalThis.WorkerGlobalScope) onmessage = async (e) => {
  try { postMessage(await ahead(e.data)); } catch (err) { console.warn(err); postMessage(false); } // false: it broke. null: the radar cannot tell
};
