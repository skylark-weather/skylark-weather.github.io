import { KIND, addRadar, agreement, best, clock, colder, dayOf, headsUp, hours, kind, mph, nearStation, nearTowns, needs, radarSays, risks, sameTown, seenSays, sentence, splitWarnings, sports, stormSays } from './logic.js';

const $ = (id) => document.getElementById(id), nav = document.querySelector('nav');
const MODELS = ['ukmo_seamless', 'ecmwf_ifs025', 'icon_seamless', 'gfs_seamless'];
const OFFICIAL = 'https://weather.metoffice.gov.uk/warnings-and-advice/uk-warnings';
const DRAW = {
  cloud: 'M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9.5a4.3 4.3 0 0 1 0 8.5z',
  sun: 'M12 7a5 5 0 1 0 0 10a5 5 0 0 0 0-10M12 1v2M12 21v2M1 12h2M21 12h2M4.2 4.2l1.400 1.400M18.400 18.400l1.400 1.400M4.200 19.800l1.400-1.400M18.400 5.600l1.400-1.400',
  part: 'M8 20a3.500 3.500 0 0 1-.4-7A5.300 5.300 0 0 1 18 12.500a3.800 3.800 0 0 1 0 7.500zM5 10a4.500 4.500 0 0 1 8-3.500M9 1v1.500M2.500 3.500l1 1M1 10h1.500M15.500 3.500l-1 1',
  rain: 'M7 14a4 4 0 0 1-.5-8A6 6 0 0 1 18 5.500a4.300 4.300 0 0 1 0 8.500zM8 18v3M12 18v4M16 18v3',
  storm: 'M7 14a4 4 0 0 1-.5-8A6 6 0 0 1 18 5.500a4.300 4.300 0 0 1 0 8.500zM13 13l-3 5h4l-3 5',
  sleet: 'M7 14a4 4 0 0 1-.5-8A6 6 0 0 1 18 5.5a4.3 4.3 0 0 1 0 8.5zM7.5 18v4M15 17v6M12.4 18.5l5.2 3M17.6 18.5l-5.2 3',
  snow: 'M12 2v20M3.300 7l17.400 10M20.700 7L3.300 17M9 3.500l3 3l3-3M9 20.500l3-3l3 3',
  fog: 'M4 8h16M2 12h18M5 16h17M3 20h14', wind: 'M2 9h12a3 3 0 1 0-3-3M2 14h17a3 3 0 1 1-3 3M2 19h8',
  moon: 'M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500z', warn: 'M12 3L2 21h20zM12 10v5M12 18v.01',
};
// Everything from outside goes through esc before it reaches the page.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const svg = (k) => `<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" ${KIND[k] ? `role="img" aria-label="${KIND[k]}"` : 'aria-hidden="true"'}><path d="${DRAW[k]}"></path></svg>`;
const list = (rows) => `<dl>${rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${/first$/.test(b) ? `<button class="link" data-tab="warnings">${b}</button>` : esc(b)}</dd></div>`).join('')}</dl>`;
const deg = (t) => `${Math.round(t) || 0}°`; // "|| 0" turns -0 into 0

let place = null, data = null, tab = 'today', turn = 0;
try { place = JSON.parse(localStorage.getItem('place')); } catch { /* private mode: just ask again */ }

async function get(url, params) {
  const r = await fetch(params ? `${url}?${new URLSearchParams(params)}` : url, { signal: AbortSignal.timeout(30000), cache: 'no-cache' });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}
const maybe = (p) => p.catch((e) => { console.warn(e); return null; });

async function load() {
  const mine = ++turn, at = { latitude: place.lat, longitude: place.lon, timezone: 'auto' }, api = 'https://api.open-meteo.com/v1/forecast';
  if (!data) $('main').innerHTML = '<p class="card" role="status">Getting your weather…</p>';
  const uk = place.country === 'GB';
  const [forecast, models, warnings, floods, stations] = await Promise.all([
    maybe(get(api, { ...at, forecast_days: 7, current: 'temperature_2m,apparent_temperature,weather_code,wind_gusts_10m,is_day',
      hourly: 'temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_gusts_10m,uv_index,snowfall,cape,dew_point_2m,is_day',
      daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,sunrise,sunset' })),
    maybe(get(api, { ...at, forecast_days: 7, models: MODELS.join(), daily: 'temperature_2m_max,precipitation_sum' })),
    uk ? maybe(get('warnings.json')) : null,
    uk && place.admin1 === 'England' ? maybe(get('https://environment.data.gov.uk/flood-monitoring/id/floods', { lat: place.lat, long: place.lon, dist: 10 })) : null,
    uk ? maybe(get('stations.json')) : null,
  ]);
  if (mine !== turn) return; // another town was picked meanwhile
  data = { forecast, models, warnings, floods, stations, uk, loaded: Date.now() };
  render();
  if (!uk || !forecast) return;
  const soon = await radarAhead(); // slower, so the page does not wait for it
  if (mine !== turn) return;
  data.soon = soon?.rain ?? null; data.storm = soon?.storm ?? null;
  if (tab === 'today') render();
}

// What the radar sees coming, or null if it cannot tell.
async function radarAhead() {
  const found = await new Promise((done) => {
    const w = new Worker('soon.js', { type: 'module' }), end = (v) => { clearTimeout(late); w.terminate(); done(v); }, late = setTimeout(() => end(false), 30e3);
    w.onmessage = (e) => end(e.data);
    w.onerror = () => end(false);
    w.postMessage({ lat: place.lat, lon: place.lon });
  }).catch(() => false);
  // Some browsers cannot do it in the background: try once more here.
  return found === false ? maybe(import('./soon.js').then((m) => m.ahead(place))) : found;
}
const seenNear = () => nearStation(data.stations, place, hours(data.forecast));
const next = () => addRadar(colder(hours(data.forecast), seenNear()), data.soon, data.storm);

// What we know about official warnings. "Could not check" must never look like "no warnings".
function official() {
  const w = data.warnings, fresh = w && Date.now() - Date.parse(w.checked) < 3 * 3600e3;
  const floods = data.floods?.items.filter((f) => f.severityLevel < 4).sort((a, b) => a.severityLevel - b.severityLevel) ?? [];
  return { fresh, floods, ...(fresh ? splitWarnings(w.items, place) : { here: [], elsewhere: [] }) };
}
const floodTitle = (f) => `${f.severity}: ${f.description}`;
const floodLevel = (f) => ['red', 'amber', 'yellow'][f.severityLevel - 1];

// Which of this town's warnings the person has opened on this device. A new or changed one asks again.
const ids = (o) => [...o.here.map((w) => [w.title, w.from, w.to].join()), ...o.floods.map(floodTitle)];
let opened = [];
try { opened = JSON.parse(localStorage.getItem('opened')) ?? []; } catch { /* private mode: ask again next time */ }

function banners(o) {
  const row = (level, title, text) => `<button class="warn ${level}" data-tab="warnings">${svg('warn')}<span><b>${esc(title)}</b>${esc(text)}</span></button>`;
  if (!data.uk) return '';
  const rows = [...o.here.map((w) => row(w.level, w.title, `${w.from} to ${w.to}. Tap for more.`)),
    ...o.floods.slice(0, 2).map((f) => row(floodLevel(f), floodTitle(f), 'Near you. Tap for more.'))];
  if (!o.fresh) rows.push(row('note', 'Could not check official warnings', 'Tap for where to look.'));
  else if (!o.here.length && o.elsewhere.length) rows.push(row('note', `No weather warning found for ${place.name}`, 'There are some elsewhere in the UK. Tap to check.'));
  return rows.join('');
}

function today(o) {
  const f = data.forecast, hs = next(), near = seenNear(), d = f.daily, c = f.current, k = hs[0].radar || hs[0].kind === 'sleet' ? hs[0].kind : kind(c.weather_code, c.wind_gusts_10m, c.is_day);
  const sure = data.models && agreement(data.models.daily, MODELS, 0), unseen = ids(o).some((id) => !opened.includes(id));
  const note = ids(o).length && !unseen ? '<p class="small">There is an official warning here. These times do not allow for it.</p>' : '';
  return `${banners(o)}
<section class="sky ${k}"><h1>${sentence(hs)}</h1>
<div class="now"><div><span class="temp">${deg(c.temperature_2m)}</span><span>Feels like ${deg(c.apparent_temperature)}<br><span class="nowrap">High ${deg(d.temperature_2m_max[0])},</span> <span class="nowrap">low ${deg(d.temperature_2m_min[0])}</span></span></div>${svg(k)}</div>
${sure ? `<p class="sure"><b>${sure.word}.</b> ${sure.why}</p>` : ''}
${data.uk ? `<p class="sure" role="status"><b>Radar:</b> ${data.soon === undefined ? 'checking what is coming…' : radarSays(hs, data.soon)}${data.soon === undefined ? '' : `<br><b>Lightning:</b> ${stormSays(data.storm)}`}${near ? `<br><b>${near.what ? 'Seen' : 'Measured'}:</b> ${esc(seenSays(near))}` : ''}</p>` : ''}</section>
<section class="card"><h2>Next 24 hours</h2><div class="hours" tabindex="0" role="group" aria-label="Next 24 hours, swipe sideways">${hs.slice(0, 24).map((h, i) => `<div><span class="small">${i ? clock(h.time) : 'Now'}</span><span class="blue">${svg(h.kind)}</span><b>${deg(h.temp)}</b><span class="small">${h.chance}%<br>${h.bulb <= 1.5 ? 'rain or snow' : 'rain'}</span></div>`).join('')}</div></section>
<section class="card"><h2>Risks in the next 24 hours</h2>${list(risks(hs, o.here, !unseen))}<p class="small">Our own estimate, not official warnings.</p></section>
<div class="two"><section class="card"><h2>Do I need…</h2>${list(needs(hs))}</section><section class="card"><h2>Best time for…</h2>${list(best(hs, unseen))}${note}</section></div>
<section class="card sport"><h2>Best time for sport</h2>${unseen ? '<p>There is an official warning here. <button class="link" data-tab="warnings">See it first</button></p>' : list(sports(hs)) + note}<p class="small">Daylight hours only. Check with your club or venue too.</p></section>
<details class="card"><summary>More detail</summary>${list([['Strongest gusts today', `${mph(d.wind_gusts_10m_max[0])} mph`], ['Wind today', `up to ${mph(d.wind_speed_10m_max[0])} mph`], ['Rain today', `${d.precipitation_sum[0]} mm`], ['Sunrise', d.sunrise[0].slice(11)], ['Sunset', d.sunset[0].slice(11)]])}</details>`;
}

function week() {
  const d = data.forecast.daily;
  return `<section class="card"><h1>7 days</h1><p class="small">Tap a day for more.</p>${d.time.map((t, i) => {
    const { kind: k, text } = dayOf(data.forecast, i), a = data.models && agreement(data.models.daily, MODELS, i);
    const name = i ? new Date(t + 'T12:00Z').toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' }) : 'Today';
    return `<details class="day"><summary><b>${name}</b><span class="blue">${svg(k)}</span><span class="nowrap"><b>${deg(d.temperature_2m_max[i])}</b> ${deg(d.temperature_2m_min[i])}</span><span class="small">${a ? a.word : ''}</span></summary><p>${text} Gusts up to ${mph(d.wind_gusts_10m_max[i])} mph. ${a ? a.why : ''}</p></details>`;
  }).join('')}</section>`;
}

function warnings(o) {
  const box = (w) => `<div class="warn ${w.level}"><b>${esc(w.title)}</b>${esc(w.from)} to ${esc(w.to)}<br>${esc(w.regions.join(', '))}</div>`;
  const link = (u, t) => `<a href="${u}">${t}</a>`, hints = data.forecast ? headsUp(next()) : null;
  let top;
  if (!data.uk) top = '<section class="card"><p>We only have official warnings for the UK. Please check your own national weather service.</p></section>';
  else if (!o.fresh) top = `<section class="card stack"><h2>Could not check weather warnings</h2><p>There may be some in force. ${link(OFFICIAL, 'See the Met Office list')}.</p></section>`;
  else {
    const at = new Date(data.warnings.checked).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
    top = `${o.here.map(box).join('') || `<section class="card stack"><h2>No weather warning found for ${esc(place.name)}</h2><p>We match by council area, so check the list below too.</p></section>`}
<p class="small">Checked at ${at}. ${link(OFFICIAL, 'Full details and advice from the Met Office')}.</p>
${o.elsewhere.length ? `<details class="card"${o.here.length ? '' : ' open'}><summary>Elsewhere in the UK (${o.elsewhere.length})</summary><div class="stack">${o.elsewhere.map(box).join('')}</div></details>` : ''}`;
  }
  let flood = '';
  if (data.uk) {
    const agency = { England: ['https://check-for-flooding.service.gov.uk/', 'Check for flooding'], Wales: ['https://naturalresources.wales/flooding/', 'Natural Resources Wales'], Scotland: ['https://floodline.sepa.org.uk/', 'Floodline Scotland'] }[place.admin1] ?? ['https://www.nidirect.gov.uk/', 'nidirect'];
    const text = place.admin1 !== 'England' ? 'We do not have flood warnings for here.' : !data.floods ? 'Could not check flood warnings. There may be some in force.' : o.floods.length ? 'Within about 6 miles:' : 'No flood warnings within about 6 miles.';
    flood = `<section class="card stack"><h2>Flooding</h2><p>${text}</p>${o.floods.map((f) => `<details class="warn ${floodLevel(f)}"><summary>${esc(floodTitle(f))}</summary>${esc(f.message)}</details>`).join('')}<p>${link(...agency)}</p></section>`;
  }
  const back = ids(o).length && data.forecast ? '<button class="pill main" data-tab="today">Got it, show best times</button>' : '';
  return `<h1>Warnings for ${esc(place.name)}</h1>${top}${flood}${back}
<section class="card stack"><h2>Heads-up</h2>${hints?.length ? `<ul>${hints.map((h) => `<li>${h}</li>`).join('')}</ul>` : `<p>${hints ? 'Nothing to watch out for in the next 24 hours.' : 'Could not get the forecast.'}</p>`}<p class="small">Our own hints, worked out from the forecast. Not official warnings.</p></section>`;
}

// The radar has its own file, so nobody downloads it before they ask for it.
function radar() {
  const main = $('main');
  if (!data.uk) { main.innerHTML = '<section class="card"><p>We only have rain radar for the UK.</p></section>'; return; }
  import('./radar.js').then((r) => { if (tab === 'radar') r.show(main, place); })
    .catch((e) => { console.warn(e); main.innerHTML = '<p class="card">Could not open the radar. Try again in a few minutes.</p>'; });
}

function render() {
  const o = official();
  for (const b of nav.children) b.toggleAttribute('aria-current', b.dataset.tab === tab);
  if (tab === 'radar') return radar();
  if (tab === 'warnings' && ids(o).length) {
    opened = ids(o);
    try { localStorage.setItem('opened', JSON.stringify(opened)); } catch { /* private mode */ }
  }
  $('main').innerHTML = tab === 'warnings' ? warnings(o)
    : data.forecast ? (tab === 'week' ? week() : today(o))
    : `${banners(o)}<section class="card stack"><h1>Could not get the forecast</h1><p>Your internet or the forecast service may be down. Try again in a few minutes.</p><button class="pill" data-again>Try again</button></section>`;
}

function showPlace() {
  $('place').hidden = nav.hidden = !place;
  $('search').hidden = !!place;
  $('place').setAttribute('aria-expanded', !place);
  if (place) $('place').textContent = `${place.name} · Change`;
}

$('place').onclick = () => {
  const open = $('search').hidden;
  $('search').hidden = !open;
  $('place').setAttribute('aria-expanded', open);
  if (open) $('town').focus();
};
const search = (name) => get('https://geocoding-api.open-meteo.com/v1/search', { name, count: 10, language: 'en' });
function offerTowns(towns) {
  for (const t of towns) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pill';
    b.textContent = [...new Set([t.name, t.admin2, t.admin1, t.country])].filter(Boolean).join(', ');
    b.onclick = () => {
      // Two decimals is about 1 km: enough for weather, and no more than we need to send.
      place = { name: t.name, admin1: t.admin1, admin2: t.admin2, admin3: t.admin3, country: t.country_code, lat: +t.latitude.toFixed(2), lon: +t.longitude.toFixed(2) };
      try { localStorage.setItem('place', JSON.stringify(place)); } catch { /* still works for this visit */ }
      data = null; tab = 'today'; $('found').textContent = ''; $('town').value = '';
      showPlace(); load();
    };
    $('found').append(b);
  }
}
let asked = 0; // only the newest search may show its answer
$('search').onsubmit = async (e) => {
  e.preventDefault();
  const mine = ++asked;
  $('found').textContent = 'Searching…';
  const r = await maybe(search($('town').value.trim()));
  if (mine !== asked) return;
  // The service leaves "results" out when nothing matches.
  $('found').textContent = !r ? 'Could not search. Please try again.' : !r.results ? 'No town found. Check the spelling.' : '';
  offerTowns((r?.results ?? []).sort((a, b) => (b.country_code === 'GB') - (a.country_code === 'GB'))); // UK first
};
// The exact location stays on this device: the nearest towns are worked out here, and only their names are looked up.
$('locate').onclick = async () => {
  const mine = ++asked, say = (text) => { if (mine === asked) $('found').textContent = text; };
  say('Finding towns near you…');
  try {
    const { coords } = await new Promise((done, fail) => navigator.geolocation.getCurrentPosition(done, fail, { timeout: 20e3, maximumAge: 10 * 60e3 }));
    const near = nearTowns(await get('towns.json'), { lat: coords.latitude, lon: coords.longitude });
    const towns = (await Promise.all(near.map(async (t) => sameTown((await maybe(search(t.name)))?.results, t)))).filter(Boolean);
    if (mine !== asked) return;
    say(towns.length ? 'Towns near you, nearest first. Tap yours:' : near.length ? 'Could not look up the towns near you. Please try again.' : 'No UK town found near you. Please type your town instead.');
    offerTowns(towns);
  } catch (e) {
    say(e.code === 1 ? 'Location is switched off for this app. You can type your town instead.' : 'Could not find where you are. You can type your town instead.');
  }
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab], [data-again]');
  if (!b) return;
  if (b.dataset.tab) { tab = b.dataset.tab; if (data) render(); scrollTo(0, 0); } else { data = null; load(); }
});
// An app left open must not show old weather or old warnings.
const refresh = () => { if (place && data && !document.hidden && Date.now() - data.loaded > 15 * 60e3) load(); };
document.addEventListener('visibilitychange', refresh);
setInterval(refresh, 60e3);

// The guide opens by itself once. The home screen app starts with an empty memory, so it does not repeat it there.
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let offer = null, seen = false;
addEventListener('beforeinstallprompt', (e) => { offer = e; });
const guide = () => import('./guide.js').then((g) => g.open(installed, () => offer, () => {
  try { localStorage.setItem('guide', 'seen'); } catch { /* it will show again next time */ }
  if (!place) $('town').focus();
})).catch((e) => console.warn(e));
$('help').onclick = guide;
try { seen = !!localStorage.getItem('guide'); } catch { /* private mode */ }

showPlace();
if (!seen && !installed) guide();
if (place) load();
else $('main').innerHTML = '<section class="sky part"><h1>The weather in plain words.</h1><p>Search for your town to start. No account, no adverts.</p></section>';
