// The Met Office UK rain radar, read straight from their open data store.
const STORE = 'https://met-office-radar-obs-data.s3.eu-west-2.amazonaws.com/';
// The part of the picture we show, in radar pixels of 1 km each: the UK and its coasts.
export const CROP = { x: 345, y: 300, w: 760, h: 1300 };
const WIDE = 1725, NEAR = 260;
// mm an hour, words, colour. Darker is heavier, so it reads without telling colours apart.
export const STEPS = [[0.1, 'Very light', '#a9d3ee'], [0.5, 'Light', '#5aa5da'], [2, 'Moderate', '#1f66ad'], [4, 'Heavy', '#7a2a8c'], [10, 'Very heavy', '#4a0d2b']];
const CITIES = [['London', 51.51, -0.13], ['Birmingham', 52.48, -1.9], ['Manchester', 53.48, -2.24], ['Cardiff', 51.48, -3.18], ['Belfast', 54.6, -5.93],
  ['Edinburgh', 55.95, -3.19], ['Inverness', 57.48, -4.22], ['Plymouth', 50.37, -4.14], ['Norwich', 52.63, 1.3], ['York', 53.96, -1.08]];

// Where a place sits on the radar picture (British National Grid, as the files say; good to a few hundred metres).
export function pixel(lat, lon) {
  const a = 6377563.396, b = 6356256.909, F = 0.999601, r = Math.PI / 180, p = lat * r, p0 = 49 * r, l = (lon + 2) * r;
  const e2 = 1 - (b * b) / (a * a), n = (a - b) / (a + b), s = Math.sin(p), c = Math.cos(p), t2 = Math.tan(p) ** 2;
  const v = a * F / Math.sqrt(1 - e2 * s * s), rho = a * F * (1 - e2) / (1 - e2 * s * s) ** 1.5, h = v / rho - 1;
  const d = p - p0, q = p + p0;
  const M = b * F * ((1 + n + 5 / 4 * n ** 2 + 5 / 4 * n ** 3) * d - (3 * n + 3 * n ** 2 + 21 / 8 * n ** 3) * Math.sin(d) * Math.cos(q)
    + (15 / 8 * n ** 2 + 15 / 8 * n ** 3) * Math.sin(2 * d) * Math.cos(2 * q) - 35 / 24 * n ** 3 * Math.sin(3 * d) * Math.cos(3 * q));
  const north = -100000 + M + v / 2 * s * c * l ** 2 + v / 24 * s * c ** 3 * (5 - t2 + 9 * h) * l ** 4;
  const east = 400000 + v * c * l + v / 6 * c ** 3 * (v / rho - t2) * l ** 3;
  return { x: (east + 404997) / 1000, y: (1549999 - north) / 1000 };
}

const step = (rate) => STEPS.findLast(([from]) => rate >= from);

// The heaviest rain within 3 km. Rates: below 0 means the radar could not see, 0 means dry.
export function rainAt(rates, at) {
  let most = -1;
  for (let y = Math.round(at.y) - 3; y <= at.y + 3; y++) for (let x = Math.round(at.x) - 3; x <= at.x + 3; x++) most = Math.max(most, rates[y * WIDE + x] ?? -1);
  return most < 0 ? 'The radar cannot see here right now' : step(most) ? `${step(most)[1]} rain or snow` : 'No rain';
}

// Newest last. The file name starts with its time in UTC.
export function keys(xml) {
  return [...xml.matchAll(/<Key>(radar\/[\d/]+\/(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)_ODIM_ng_radar_rainrate_composite_1km_UK\.h5)<\/Key>/g)]
    .map(([, key, y, mo, d, h, mi]) => ({ key, time: new Date(Date.UTC(y, mo - 1, d, h, mi)) }));
}

async function ask(path) {
  const r = await fetch(STORE + path, { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`Radar: ${r.status}`);
  return r;
}

export async function list() {
  const from = new Date(Date.now() - 2 * 3600e3).toISOString(), day = from.slice(0, 10);
  const found = keys(await (await ask(`?list-type=2&prefix=radar/&start-after=radar/${day.replaceAll('-', '/')}/${from.slice(0, 16).replace(/\D/g, '')}`)).text());
  if (!found.length) throw new Error('Radar: nothing in the last two hours');
  return found.slice(-5);
}

export async function rates(key) {
  const [{ File }, file] = await Promise.all([import('./hdf5.js'), ask(key).then((r) => r.arrayBuffer())]);
  const data = new File(file, 'r').get('dataset1/data1/data');
  if (data.shape[1] !== WIDE) throw new Error('Radar: the picture has a new size');
  return data.value;
}

// Lightning seen from space by Europe's weather satellite, every 5 minutes. We ask for the whole map, so the town is never sent.
const SKY = 'https://view.eumetsat.int/geoserver/mtg_fd/li_afa/wms?service=WMS&', FIVE = 5 * 60e3, CELL = 8;
async function look(query, options) {
  const r = await fetch(SKY + query, { signal: AbortSignal.timeout(20000), ...options });
  if (!r.ok) throw new Error(`Lightning: ${r.status}`);
  return r;
}

// When the newest lightning picture ends. Each one is named by when it starts.
export function newest(xml) {
  const time = Date.parse(xml.match(/<Dimension name="time" default="([^"]+)"/)?.[1]);
  if (!time) throw new Error('Lightning: no time given');
  return time + FIVE;
}

const latestSky = () => look('version=1.3.0&request=GetCapabilities', { cache: 'no-store' }).then((r) => r.text()).then(newest);

// The three 5 minute pictures that end at, or last before, this time.
export function steps(time, latest) {
  const end = Math.floor(Math.min(time, latest) / FIVE) * FIVE;
  return { end, starts: [3, 2, 1].map((n) => new Date(end - n * FIVE).toISOString().slice(0, 19) + 'Z') };
}

// One bolt for each patch of 16 km that flashed, in radar pixels. The picture has one dot for every 2 km.
export function bolts(rgba, w) {
  const cells = new Map();
  for (let i = 0; i < rgba.length / 4; i++) {
    if (!rgba[i * 4 + 3]) continue;
    const x = i % w, y = i / w | 0, id = `${x / CELL | 0},${y / CELL | 0}`, c = cells.get(id) ?? { x: 0, y: 0, n: 0 };
    cells.set(id, { x: c.x + x, y: c.y + y, n: c.n + 1 });
  }
  return [...cells.values()].map((c) => ({ x: CROP.x + 2 * c.x / c.n + 1, y: CROP.y + 2 * c.y / c.n + 1 }));
}
export const nearby = (found, at) => found.some((b) => Math.hypot(b.x - at.x, b.y - at.y) <= 30);

export async function lightning(time, latest = latestSky()) {
  const { end, starts } = steps(time, await latest), w = CROP.w / 2, h = CROP.h / 2;
  if (time - end > 45 * 60e3) throw new Error('Lightning: too old');
  const c = new OffscreenCanvas(w, h).getContext('2d');
  // The same grid as the radar, in metres.
  const box = [CROP.x * 1000 - 404997, 1549999 - (CROP.y + CROP.h) * 1000, (CROP.x + CROP.w) * 1000 - 404997, 1549999 - CROP.y * 1000];
  for (const image of await Promise.all(starts.map(async (t) => {
    const blob = await (await look(`version=1.1.1&request=GetMap&layers=li_afa&styles=&format=image/png&transparent=true&srs=EPSG:27700&bbox=${box}&width=${w}&height=${h}&time=${t}`)).blob();
    if (blob.type !== 'image/png') throw new Error('Lightning: not a picture'); // it reports errors as text with a normal status
    return createImageBitmap(blob);
  }))) c.drawImage(image, 0, 0);
  return { end, bolts: bolts(c.getImageData(0, 0, w, h).data, w) };
}

async function picture({ key, time }, place, latest) {
  const flashes = lightning(+time, latest).catch((e) => { console.warn(e); return null; });
  const rain = await rates(key), canvas = document.createElement('canvas'), { x, y, w, h } = CROP;
  canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d'), image = c.createImageData(w, h);
  const colours = new Map(STEPS.map((s) => [s, [1, 3, 5].map((i) => parseInt(s[2].slice(i, i + 2), 16))]));
  for (let i = 0; i < w * h; i++) {
    const rate = rain[(y + (i / w | 0)) * WIDE + x + i % w], s = step(rate);
    if (s) image.data.set([...colours.get(s), 255], i * 4);
    else if (rate < 0) image.data.set([90, 105, 115, 60], i * 4); // grey: not seen, so never shown as dry
  }
  c.putImageData(image, 0, 0);
  return { time, canvas, flashes: await flashes, here: rainAt(rain, pixel(place.lat, place.lon)) };
}

const NEAREST = 50; // km across when zoomed right in

// The start view: near the town, or the whole UK.
function start(at, near) {
  return near ? inside({ x: at.x - NEAR / 2, y: at.y - NEAR / 2, w: NEAR, h: NEAR }) : { ...CROP };
}
function inside(v) {
  return { ...v, x: Math.min(Math.max(v.x, CROP.x), CROP.x + CROP.w - v.w), y: Math.min(Math.max(v.y, CROP.y), CROP.y + CROP.h - v.h) };
}
// Zooms by "times" keeping the spot (fx, fy) still. fx and fy go from 0 to 1 across the map; then slides by dx, dy of its size.
export function zoom(v, widest, times, fx = 0.5, fy = 0.5, dx = 0, dy = 0) {
  const w = Math.min(Math.max(v.w / times, NEAREST), widest), h = w * v.h / v.w;
  return inside({ x: v.x + fx * (v.w - w) - dx * w, y: v.y + fy * (v.h - h) - dy * h, w, h });
}

let BOLT; // made when the map opens, as tests have no Path2D
const SHAPE = 'M11 1 3 10.5h5L6.5 17 15 7.5h-5z';
function draw(canvas, frame, place, box, land) {
  const at = pixel(place.lat, place.lon), k = 1040 / box.w, c = canvas.getContext('2d');
  canvas.width = 1040; canvas.height = Math.round(box.h * k);
  const view = () => c.setTransform(k, 0, 0, k, -box.x * k, -box.y * k);
  c.fillStyle = '#d5e0e6'; c.fillRect(0, 0, canvas.width, canvas.height);
  view(); c.fillStyle = '#f7f9fa'; c.fill(land);
  c.imageSmoothingEnabled = false; c.drawImage(frame.canvas, CROP.x, CROP.y);
  c.strokeStyle = '#42545f'; c.lineWidth = 2 / k; c.stroke(land);
  c.setTransform(1, 0, 0, 1, 0, 0);
  const px = 1040 / (canvas.clientWidth || 520), taken = []; // one screen pixel, so names stay readable on a phone
  for (const b of frame.flashes?.bolts ?? []) {
    c.setTransform(px, 0, 0, px, (b.x - box.x) * k - 9 * px, (b.y - box.y) * k - 9 * px);
    c.lineWidth = 3; c.lineJoin = 'round'; c.strokeStyle = '#13232e'; c.stroke(BOLT); c.fillStyle = '#ffd83d'; c.fill(BOLT);
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
  const label = (text, p, mine) => {
    const x = (p.x - box.x) * k, y = (p.y - box.y) * k, size = (mine ? 16 : 13) * px;
    if (x < 0 || y < 0 || x > canvas.width || y > canvas.height) return;
    c.font = `${mine ? 700 : 500} ${size}px Figtree, system-ui, sans-serif`;
    const long = c.measureText(text).width, right = x + 8 * px + long > canvas.width, tx = right ? x - 8 * px - long : x + 8 * px;
    const area = [Math.min(x, tx) - 4 * px, y - size, Math.max(x, tx + long) + 4 * px, y + size];
    if (taken.some((o) => area[0] < o[2] && area[2] > o[0] && area[1] < o[3] && area[3] > o[1])) return; // would cover another name
    taken.push(area);
    c.beginPath(); c.arc(x, y, (mine ? 5 : 2.5) * px, 0, 7); c.fillStyle = mine ? '#d9480f' : '#13232e'; c.fill();
    c.lineWidth = (mine ? 2 : 1) * px; c.strokeStyle = '#fff'; c.stroke();
    c.lineWidth = 3 * px; c.lineJoin = 'round'; c.strokeText(text, tx, y + size * 0.35); c.fillStyle = '#13232e'; c.fillText(text, tx, y + size * 0.35);
  };
  label(place.name, at, true);
  for (const [name, lat, lon] of CITIES) label(name, pixel(lat, lon));
}

// Pinch and drag. One finger on a map that is not zoomed in still scrolls the page.
function gestures(canvas, buttons, view, widest, set) {
  const spot = (points) => {
    const r = canvas.getBoundingClientRect(), [a, b = a] = points;
    return { x: ((a.clientX + b.clientX) / 2 - r.left) / r.width, y: ((a.clientY + b.clientY) / 2 - r.top) / r.height, gap: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) };
  };
  const zoomed = () => view().w < widest() - 0.5;
  let was = null;
  const go = (now) => { set(zoom(view(), widest(), was.gap && now.gap ? now.gap / was.gap : 1, was.x, was.y, now.x - was.x, now.y - was.y)); was = now; };
  const touch = (e) => {
    const ours = e.targetTouches.length === 2 || (e.targetTouches.length === 1 && zoomed());
    if (ours && e.cancelable) e.preventDefault();
    if (!ours) was = null;
    else if (e.type === 'touchmove' && was && !was.gap === (e.targetTouches.length === 1)) go(spot(e.targetTouches));
    else was = spot(e.targetTouches); // a finger came or went: start again from here, so the map does not jump
  };
  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) canvas.addEventListener(type, touch, { passive: false });
  // Mouse and trackpad. Browsers send a trackpad pinch as a wheel with Ctrl.
  canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') { canvas.setPointerCapture(e.pointerId); was = spot([e]); } });
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && was) go(spot([e])); });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (e) => { if (e.pointerType === 'mouse') was = null; });
  canvas.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const s = spot([e]);
    set(zoom(view(), widest(), Math.exp(-e.deltaY / 100), s.x, s.y));
  }, { passive: false });
  buttons.onclick = (e) => { if (e.target.dataset.by) set(zoom(view(), widest(), +e.target.dataset.by)); };
}

const html = `<section class="card stack"><h1>Rain and lightning</h1><p id="said" role="status">Getting the radar…</p><p id="flash" role="status"></p>
<div id="map" class="stack" hidden><div class="map"><canvas role="img" aria-label="Map of rain and lightning"></canvas><div class="plus"><button aria-label="Zoom in" data-by="1.6">+</button><button aria-label="Zoom out" data-by="0.625">−</button></div></div>
<p class="small">Pinch to zoom. When zoomed in, drag to move.</p>
<div class="key small">${STEPS.map(([, word, colour]) => `<span><svg width="18" height="18" aria-hidden="true"><rect width="18" height="18" rx="4" fill="${colour}"/></svg>${word}</span>`).join('')}<span><svg width="18" height="18" aria-hidden="true"><path d="${SHAPE}" fill="#ffd83d" stroke="#13232e" stroke-width="1.5" stroke-linejoin="round"/></svg>Lightning</span></div>
<div class="row"><button class="pill" id="zoom">Show whole UK</button><button class="pill" id="play">Play last hour</button></div>
<label id="slide" hidden>Time<input type="range" min="0" step="1"></label></div>
<p class="small">Shows rain or snow that has already fallen, not a forecast. Grey areas are out of radar range. Radar: <a href="https://registry.opendata.aws/met-office-uk-radar-observations/">Met Office</a>, Crown copyright, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>. Pictures coloured and cropped by us.</p>
<p class="small">A bolt means lightning in that area in the 15 minutes before. It is seen from space, so it can be many miles out and can miss some. It includes flashes that stay in the clouds. Do not use it to decide if you are safe: if you hear thunder, go indoors. Contains modified <a href="https://view.eumetsat.int/">EUMETSAT</a> Meteosat data ${new Date().getFullYear()}.</p></section>`;

export async function show(main, place) {
  main.innerHTML = html;
  const $ = (q) => main.querySelector(q), canvas = $('canvas'), slider = $('input'), said = $('#said'), gone = () => !canvas.isConnected;
  const home = pixel(place.lat, place.lon);
  let near = true, view = start(home, near), frames = [], at = 0, timer, waiting = false;
  const latest = latestSky();
  latest.catch(() => {}); // reported with each picture
  const clock = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
  try {
    const [files, land] = await Promise.all([list(), import('./land.js').then((m) => new Path2D(m.default))]);
    BOLT = new Path2D(SHAPE);
    frames = [await picture(files.at(-1), place, latest)];
    if (gone()) return;
    const redraw = () => { // at most once per screen refresh, however fast the fingers move
      if (waiting) return;
      waiting = true;
      requestAnimationFrame(() => { waiting = false; if (!gone()) draw(canvas, frames[at], place, view, land); });
    };
    const paint = () => {
      const f = frames[at], time = clock(f.time), l = f.flashes;
      redraw();
      said.textContent = `At ${time}: ${f.here.toLowerCase().replace('the radar cannot see here right now', 'the radar could not see here')}${f.here.startsWith('The') ? '' : ` at ${place.name}`}.${Date.now() - files.at(-1).time > 45 * 60e3 ? ' The radar is running late.' : ''}`;
      $('#flash').textContent = !l ? 'Could not check for lightning.' : `Lightning, up to ${clock(l.end)}: ${nearby(l.bolts, home) ? `seen within about 20 miles of ${place.name}. If you hear thunder, go indoors.` : `none seen near ${place.name}.`}`;
      slider.value = at;
      slider.setAttribute('aria-valuetext', time);
    };
    $('#map').hidden = false;
    document.fonts.ready.then(() => gone() || paint());
    paint();
    $('#zoom').onclick = (e) => { near = !near; view = start(home, near); e.target.textContent = near ? 'Show whole UK' : 'Show near me'; redraw(); };
    gestures(canvas, $('.plus'), () => view, () => start(home, near).w, (v) => { view = v; redraw(); });
    slider.oninput = () => { clearInterval(timer); at = +slider.value; paint(); };
    $('#play').onclick = async (e) => {
      const button = e.target;
      clearInterval(timer);
      if (frames.length === 1 && files.length > 1) {
        button.disabled = true; button.textContent = 'Loading…';
        try {
          const older = [];
          for (const f of files.slice(0, -1)) older.push(await picture(f, place, latest)); // one at a time: each needs a lot of memory
          if (gone()) return;
          frames = [...older, ...frames];
          slider.max = at = frames.length - 1;
          $('#slide').hidden = false;
        } catch (err) { console.warn(err); button.textContent = 'Could not load. Try again'; return; } finally { button.disabled = false; }
      }
      button.textContent = 'Play last hour';
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return paint(); // they can use the slider
      at = 0; paint();
      timer = setInterval(() => { if (gone() || at >= frames.length - 1) return clearInterval(timer); at++; paint(); }, 900);
    };
  } catch (err) {
    console.warn(err);
    if (!gone()) said.innerHTML = 'Could not get the radar. Try again in a few minutes, or <a href="https://weather.metoffice.gov.uk/maps-and-charts/rainfall-radar-forecast-map">see it at the Met Office</a>.';
  }
}
