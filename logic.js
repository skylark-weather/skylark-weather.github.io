// Turns forecast numbers into plain words. No page code here, so test.js can check it.
export const KIND = {
  sun: 'Sunny', part: 'Sunny spells', cloud: 'Cloudy', fog: 'Fog', rain: 'Rain', sleet: 'Rain, sleet or snow', snow: 'Snow',
  storm: 'Thunderstorms', wind: 'Windy', moon: 'Clear night',
};

// Codes are the WMO weather codes that Open-Meteo sends.
export function kind(code, gust = 0, day = 1) {
  if (code >= 95) return 'storm';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 51) return 'rain';
  if (code === 45 || code === 48) return 'fog';
  if (gust >= 60) return 'wind';
  if (code === 3) return 'cloud';
  if (!day) return 'moon';
  return code === 2 ? 'part' : 'sun';
}

// The next 36 hours, starting with the hour we are in.
// Wet-bulb temperature, tested on 400,000 UK station reports of rain, sleet or snow (2021, 2023 to 2025). Up to SNOW,
// about seven in ten were snow or sleet. Above MIXED, 99 in 100 were rain. Forecast temperatures are less exact than these.
const SNOW = 0.5, MIXED = 1.5;

// Worked out here from the dew point, because the forecast service's own wet bulb is a rough formula, about 0.35 too cold.
export function wetBulb(temp, dew) {
  const vapour = (t) => 6.112 * Math.exp(17.62 * t / (243.12 + t));
  let low = dew, high = temp;
  for (let n = 0; n < 20; n++) { const mid = (low + high) / 2; if (vapour(mid) - 0.665 * (temp - mid) > vapour(dew)) high = mid; else low = mid; }
  return high;
}

export function hours(f) {
  const h = f.hourly, from = h.time.indexOf(f.current.time.slice(0, 13) + ':00');
  if (from < 0) throw new Error('The forecast does not cover now');
  return h.time.slice(from, from + 36).map((time, n) => {
    // Rain, snow, chance, gust and the code that goes with them cover the hour BEFORE their time, so this hour's are one further on.
    const i = from + n, j = i + 1, x = {
      time, temp: h.temperature_2m[i], feels: h.apparent_temperature[i], chance: h.precipitation_probability[j] ?? 0,
      mm: h.precipitation[j], gust: h.wind_gusts_10m[j], uv: h.uv_index[i] ?? 0, snow: h.snowfall?.[j] ?? 0, cape: h.cape?.[i] ?? 0, bulb: wetBulb(h.temperature_2m[i], h.dew_point_2m?.[i] ?? h.temperature_2m[i]), day: h.is_day[i],
      kind: kind(h.weather_code[j], h.wind_gusts_10m[j], h.is_day[i]),
    };
    return { ...x, kind: x.kind === 'rain' && x.bulb <= MIXED ? 'sleet' : x.kind, wet: x.mm >= 0.1 && x.chance >= 40 };
  });
}

export const mph = (kmh) => Math.round(kmh / 1.609);

export function clock(time) {
  const h = +time.slice(11, 13);
  return h === 0 ? 'midnight' : h === 12 ? 'midday' : h < 12 ? h + 'am' : h - 12 + 'pm';
}

const warmth = (t) => t <= 0 ? 'Freezing' : t < 8 ? 'Cold' : t < 14 ? 'Cool' : t < 19 ? 'Mild' : t < 25 ? 'Warm' : 'Hot';

// The next 12 hours in one sentence.
export function sentence(hs) {
  const next = hs.slice(0, 12), feel = warmth(Math.max(...next.map((h) => h.temp)));
  const wet = next.filter((h) => h.wet), changes = next.filter((h, i) => i && h.wet !== next[i - 1].wet);
  const windy = next.some((h) => h.gust >= 60) ? ' Strong gusts of wind.' : '';
  if (!wet.length) {
    const sunny = next.filter((h) => h.kind === 'sun' || h.kind === 'part').length >= 4;
    return `${feel} and dry for the next 12 hours${sunny ? ', with some sun' : ''}.${windy}`;
  }
  const what = wet.some((h) => h.kind === 'storm') ? 'thunderstorms' : wet.every((h) => h.kind === 'snow') ? 'snow' : wet.some((h) => ['snow', 'sleet'].includes(h.kind)) ? 'rain, sleet or snow' : 'rain';
  const What = what[0].toUpperCase() + what.slice(1);
  if (!changes.length) return `${feel}, with ${what} for the next 12 hours.${windy}`;
  const at = clock(changes[0].time);
  if (changes.length === 1) return (next[0].wet ? `${What} until ${at}, then dry.` : `${feel} and dry until ${at}, then ${what}.`) + windy;
  if (changes.length === 2 && !next[0].wet) return `${feel} and dry until ${at}, then ${what} until ${clock(changes[1].time)}.${windy}`;
  return (next[0].wet ? `${feel}, with ${what} on and off.` : `${feel} and dry until ${at}, then ${what} at times.`) + windy;
}

// The first good stretch that is long enough, in words.
export function bestTime(hs, good, shortest = 2) {
  if (hs.slice(0, 24).every(good)) return 'Any time';
  let best = [];
  for (const h of hs) {
    if (good(h)) best = [...best, h];
    else if (best.length >= shortest) break;
    else best = [];
  }
  if (best.length < shortest) return 'Not soon';
  const end = hs[hs.indexOf(best.at(-1)) + 1], today = hs[0].time.slice(0, 10);
  const day = best[0].time.slice(0, 10) === today ? '' : 'Tomorrow, ';
  if (best[0] === hs[0]) return end ? `Now until ${clock(end.time)}` : 'Any time';
  return `${day}${end ? `${clock(best[0].time)} to ${clock(end.time)}` : `after ${clock(best[0].time)}`}`;
}

const icy = (hs, i) => hs[i].temp <= 1 && hs.slice(Math.max(0, i - 6), i + 1).some((h) => h.wet);
const span = (list) => list.length ? `${clock(list[0].time)}${list.length > 1 ? ` to ${clock(list.at(-1).time)}` : ''}` : '';

// A forecast must never say "go" while an official warning says "take care".
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 111 * Math.cos(b.lat * Math.PI / 180));
// The UK towns closest to here, nearest first. None when we are not in the UK or close to it.
export const nearTowns = (towns, here) => towns.map(([name, lat, lon]) => ({ name, lat, lon, km: km({ lat, lon }, here) }))
  .filter((t) => t.km <= 40).sort((a, b) => a.km - b.km).slice(0, 6);
// The search result that is that same town, not one elsewhere with the same name.
export const sameTown = (results, town) => (results ?? []).find((t) => t.country_code === 'GB' && km({ lat: t.latitude, lon: t.longitude }, town) < 3);

// The nearest station that saw snow or sleet lately in air like ours, else the nearest one not on a mountain top, or undefined.
export function nearStation(stations, place, hs, now = Date.now()) {
  const close = (stations ?? []).map((s) => ({ ...s, km: km(s, place) })).sort((a, b) => a.km - b.km)
    .filter((s) => s.km <= 45 && Math.abs(s.temp - hs[0].temp) <= 5 && now - Date.parse(s.time) < 3 * 3600e3);
  return close.find((s) => s.what && Math.abs(s.temp - hs[0].temp) <= 2) ?? close.find((s) => !s.what);
}
export function seenSays(s) {
  const miles = Math.round(s.km / 1.609), at = new Date(s.time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
  return `${s.what ?? `${s.temp.toFixed(1).replace('-', '−')}°`} at the ${s.name} weather station, ${miles < 2 ? 'very close by' : `about ${miles} miles away`}, at ${at}.`;
}
// When one has, rain up to a wet bulb of 0.75 was snow or sleet 7 times in 10 as well, in the same 400,000 reports.
export const colder = (hs, seen) => (seen?.what ? hs.map((h, i) => (i < 3 && h.bulb > SNOW && h.bulb <= 0.75 ? { ...h, bulb: SNOW } : h)) : hs);

// The start of the hour, UK time, written as the forecast writes it.
const slot = (time) => `${new Date(time).toLocaleString('sv-SE', { timeZone: 'Europe/London' }).slice(0, 13).replace(' ', 'T')}:00`;
// How often it really was wet, tested on 64 past dates: 30% to 80% if it is raining already, 25% to 65% if it still has to arrive.
const odds = (share, already) => Math.round((already ? 25 + 55 * share : 20 + 45 * share) / 5) * 5;

// Raises the next two hours when the radar sees rain coming that the forecast missed. This winter that caught 94% of snow and
// sleet in this hour, not 71%. It lowers only this hour, when it sees nothing at all here: then it was wet 2 or 3 times in 10.
export function addRadar(hs, soon, storm) {
  return rainOnRadar(hs, soon).map((h) => {
    const t = storm?.time, near = t && (slot(t) === h.time || slot(t + 3600e3) === h.time);
    return near ? { ...h, kind: 'storm', wet: true, chance: Math.max(h.chance, 60) } : h; // right 6 times in 10 on 14 past stormy days
  });
}
function rainOnRadar(hs, soon) {
  return hs.map((h, n) => {
    const r = (soon ?? []).filter((s) => slot(s.time) === h.time).reduce((a, s) => (s.share > a.share ? s : a), { share: -1 });
    if (!n && r.time && r.share < 0.01 && ['rain', 'sleet', 'snow'].includes(h.kind)) return { ...h, radar: true, chance: Math.min(h.chance, 30), wet: false, kind: 'cloud' };
    if (r.share < 0.1) return h;
    const chance = Math.max(h.chance, odds(r.share, soon[0].share >= 0.5)), mm = Math.max(h.mm, r.rate * r.share), wet = mm >= 0.1 && chance >= 40, snowy = wet && h.bulb <= SNOW;
    return { ...h, chance, mm, wet, radar: true, snow: snowy ? Math.max(h.snow, mm * 0.7) : h.snow,
      kind: !wet || ['storm', 'snow'].includes(h.kind) ? h.kind : snowy ? 'snow' : h.bulb <= MIXED ? 'sleet' : 'rain' };
  });
}

export function radarSays(hs, soon) {
  if (!soon) return 'Could not check what is coming.';
  const what = (s) => { const b = (hs.find((h) => h.time === slot(s.time)) ?? hs[0]).bulb; return b <= SNOW ? 'Snow or sleet' : b <= MIXED ? 'Rain, sleet or snow' : 'Rain'; };
  const at = (s) => new Date(s.time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
  if (soon[0].share >= 0.5) return `${what(soon[0])} here now.`;
  const sure = soon.find((s) => s.share >= 0.5), maybe = soon.find((s) => s.share >= 0.25);
  if (sure) return `${what(sure)} heading this way. It may arrive around ${at(sure)}.`;
  if (maybe) return `${what(maybe)} nearby. It might reach you around ${at(maybe)}.`;
  // Within 30 km of the path. On 64 past dates it reached the town 4 times in 10; otherwise it stayed dry 93 times in 100.
  const close = soon.find((s) => s.near >= 0.05);
  return close ? `${what(close)} passing close by. It could still reach you, so keep checking.` : 'Nothing clearly heading this way in the next 2 hours.';
}

// Storms can form right overhead, so this never says it is safe.
export function stormSays(storm) {
  if (!storm) return 'Could not check.';
  if (storm.now) return 'Seen near here. If you hear thunder, go indoors.';
  const at = storm.time && new Date(storm.time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
  return at ? `A storm may be heading this way, from about ${at}. Plan to be indoors.` : storm.gap <= 60 ? 'Not far away. It might reach you, so keep checking.' : 'None seen heading this way.';
}

export function best(hs, warned = false) {
  const safe = (h) => !['storm', 'snow', 'sleet', 'fog'].includes(h.kind) && h.gust < 60 && !icy(hs, hs.indexOf(h));
  return [
    ['A walk', warned ? 'See the warning first' : bestTime(hs, (h) => h.day && !h.wet && !stormy(h) && h.gust < 50 && h.uv < 6)],
    ['Washing outside', bestTime(hs, (h) => h.day && !h.wet && h.chance < 30 && h.temp > 5 && h.gust < 60, 3)],
    ['Driving', warned ? 'See the warning first' : bestTime(hs, safe)],
    ['A barbecue', bestTime(hs, (h) => h.day && !h.wet && !stormy(h) && h.temp >= 15 && h.gust < 35)],
  ];
}

// CAPE is the energy in the air that thunderstorms feed on.
const stormy = (h) => h.kind === 'storm' || (h.cape >= 500 && h.mm >= 0.1 && h.chance >= 30);

// Daylight hours that suit each sport. Our own simple rules: gusts in km/h, rain in mm an hour.
const SPORTS = [
  ['Football', { gust: 60, mm: 2, temp: 1 }], ['Rugby', { gust: 65, mm: 4, temp: 1 }], ['Running', { gust: 60, mm: 1, temp: -3 }],
  ['Cycling', { gust: 45, mm: 0.1, temp: 2 }], ['Fishing', { gust: 45, mm: 1, temp: 1 }], ['Golf', { gust: 50, mm: 0.3, temp: 3 }],
  ['Tennis', { gust: 35, mm: 0.1, temp: 5 }], ['Cricket', { gust: 45, mm: 0.1, temp: 10 }],
];
export function sports(hs) {
  const good = (r) => (h) => h.day && !stormy(h) && !['snow', 'fog'].includes(h.kind) && !icy(hs, hs.indexOf(h)) && h.gust < r.gust && h.mm < r.mm && h.temp >= r.temp && h.feels < 30;
  return SPORTS.map(([name, r]) => [name, bestTime(hs, good(r))]);
}

// Snow, thunder and wind in the next 24 hours. An official warning always wins over our own estimate.
// How much settles. This winter next to none did when under 2 cm was forecast, and nearly all did from 5 cm.
const settles = (cm) => (cm < 2 ? 'little or none may settle' : cm < 5 ? `up to ${Math.round(cm)} cm may settle` : `roughly ${Math.round(cm)} cm`);

export function risks(hs, warnings = [], seen = false) {
  const day = hs.slice(0, 24), official = (word) => warnings.some((w) => w.title.toLowerCase().includes(word));
  const row = (name, word, likely, possible, extra = '') => {
    const at = likely ?? possible;
    return [name, official(word) && !(seen && at) ? `Official warning${seen ? '' : '. See it first'}` : !at ? 'Unlikely' : `${likely ? 'Likely' : 'Possible'} ${at === day[0] ? 'now' : `from ${clock(at.time)}`}${extra}`];
  };
  const snowing = (h) => h.snow > 0 || h.kind === 'snow', cm = day.reduce((a, h) => a + h.snow, 0), gust = Math.max(...day.map((h) => h.gust));
  return [
    row('Snow', 'snow', cm >= 1 ? day.find(snowing) : day.find((h) => h.radar && snowing(h) && h.chance >= 60), day.find((h) => snowing(h) || (h.wet && h.bulb <= MIXED)), cm >= 0.5 ? `, ${settles(cm)}` : ''),
    row('Thunderstorms', 'thunder', day.find((h) => h.kind === 'storm' && h.chance >= 50), day.find(stormy)),
    row('Strong wind', 'wind', day.find((h) => h.gust >= 80), day.find((h) => h.gust >= 60), `, gusts to ${mph(gust)} mph`),
  ];
}

export function needs(hs) {
  const next = hs.slice(0, 12), wet = next.some((h) => h.wet), cold = Math.min(...next.map((h) => h.feels));
  const uv = next.filter((h) => h.uv >= 3), frost = hs.slice(0, 24).filter((h) => h.temp <= 1);
  return [
    ['Coat', wet ? 'Yes, waterproof' : cold < 3 ? 'Yes, hat and gloves' : cold < 12 ? 'Yes' : 'No'],
    ['Umbrella', !wet ? 'No' : next.some((h) => h.wet && h.gust >= 50) ? 'No, too windy' : 'Yes'],
    ['Sun cream', uv.length ? `Yes, ${span(uv)}` : 'No'],
    ['Ice scraper', frost.length ? 'Yes, have it ready' : 'No'],
  ];
}

// Our own hints for the next 24 hours. These are never official warnings.
export function headsUp(hs) {
  const day = hs.slice(0, 24), out = [], first = (test) => day.find(test);
  const gust = Math.max(...day.map((h) => h.gust)), mm = day.reduce((a, h) => a + h.mm, 0);
  const high = Math.max(...day.map((h) => h.temp)), uv = Math.max(...day.map((h) => h.uv));
  const storm = first(stormy), snow = first((h) => h.snow > 0 || h.kind === 'snow'), fog = first((h) => h.kind === 'fog');
  const ice = day.find((h, i) => icy(hs, i)), frost = first((h) => h.temp <= 2);
  if (storm) out.push(`Thunderstorms possible from ${clock(storm.time)}.`);
  if (gust >= 60) out.push(`Gusts up to ${mph(gust)} mph, strongest around ${clock(first((h) => h.gust === gust).time)}.`);
  if (snow) out.push(`Snow possible from ${clock(snow.time)}.`);
  if (ice) out.push(`Wet ground may freeze from ${clock(ice.time)}. Watch for ice.`);
  else if (frost) out.push(`Cold enough for frost from ${clock(frost.time)}.`);
  if (mm >= 15) out.push(`A lot of rain: about ${Math.round(mm)} mm in 24 hours.`);
  if (fog) out.push(`Fog possible from ${clock(fog.time)}.`);
  if (high >= 28) out.push(`Hot: up to ${Math.round(high)}°. Drink water and find shade.`);
  if (uv >= 6) out.push('Strong sun. Cover up in the middle of the day.');
  return out;
}

// How many separate forecasts agree about one day: dry or wet, and the high within 2 degrees.
// One day of the week in words. The service's own daily code is the day's worst hour, so 4% drizzle would show as a rainy day.
export function dayOf(f, i) {
  const d = f.daily, h = f.hourly, chance = d.precipitation_probability_max[i] ?? 0, mm = d.precipitation_sum[i] ?? 0, gust = d.wind_gusts_10m_max[i];
  const all = h.time.flatMap((t, n) => (t.startsWith(d.time[i]) ? [{ time: t, snow: h.snowfall?.[n + 1] ?? 0, day: h.is_day[n], kind: kind(h.weather_code[n + 1] ?? h.weather_code[n], h.wind_gusts_10m[n + 1] ?? 0, h.is_day[n]) }] : []));
  const cm = all.reduce((a, x) => a + x.snow, 0), snowy = all.filter((x) => x.snow > 0), count = {};
  for (const x of all) if (x.day && !['rain', 'snow', 'storm'].includes(x.kind)) count[x.kind] = (count[x.kind] ?? 0) + 1;
  const dry = Object.keys(count).sort((a, b) => count[b] - count[a])[0] ?? 'cloud'; // what most daylight hours are like
  const wet = chance >= 40 && mm >= 0.2, mostly = cm / 0.7 * 2 > mm; // 0.7 cm of snow for each 1 mm of water, as the forecast service counts it
  const look = wet ? (all.some((x) => x.kind === 'storm') ? 'storm' : mostly ? 'snow' : 'rain') : gust >= 60 ? 'wind' : dry;
  const text = [`${KIND[look]}${wet && chance < 60 ? ' possible' : ''}.`, `${chance}% chance of rain${cm ? ' or snow' : ''}${mm >= 0.1 ? `, ${mm < 1 ? 'less than 1' : `about ${Math.round(mm)}`} mm` : ''}.`];
  if (cm) text.push(cm < 0.5 ? `A little snow possible around ${clock(snowy[0].time)}.` : `Snow possible from ${clock(snowy[0].time)}, ${i < 2 ? settles(cm) : 'but it is too early to say how much'}.`);
  return { kind: look, text: text.join(' ') };
}

export function agreement(daily, models, i) {
  const all = models.map((m) => ({ high: daily[`temperature_2m_max_${m}`]?.[i], mm: daily[`precipitation_sum_${m}`]?.[i] }))
    .filter((x) => x.high != null && x.mm != null);
  if (all.length < 3) return { word: 'Hard to say', why: 'Too few forecasts to compare.' };
  const mid = all.map((x) => x.high).sort((a, b) => a - b)[all.length >> 1];
  const wet = all.filter((x) => x.mm >= 1).length * 2 > all.length;
  const agree = all.filter((x) => Math.abs(x.high - mid) <= 2 && (x.mm >= 1) === wet).length;
  const word = agree === all.length ? 'Very sure' : agree * 4 >= all.length * 3 ? 'Quite sure' : 'Could change';
  return { word, why: agree === all.length ? `All ${agree} forecasts agree.` : `${agree} of ${all.length} forecasts agree.` };
}

// Splits the UK warnings into those that name this place's council area and the rest.
const plain = (s) => (s ?? '').toLowerCase().replace(/&/g, 'and').replace(/\b(city and county of|county borough of|county borough|city of|county of|county|city|isle of|the|conurbation)\b/g, '').replace(/[^a-z]+/g, ' ').trim();
// Warnings name these older counties, but the town search gives the council.
const COUNTIES = {
  'West Yorkshire': ['Leeds', 'Bradford', 'Calderdale', 'Kirklees', 'Wakefield'],
  'South Yorkshire': ['Sheffield', 'Barnsley', 'Doncaster', 'Rotherham'],
  'Greater Manchester': ['Manchester', 'Bolton', 'Bury', 'Oldham', 'Rochdale', 'Salford', 'Stockport', 'Tameside', 'Trafford', 'Wigan'],
  Merseyside: ['Liverpool', 'Knowsley', 'St Helens', 'St. Helens', 'Sefton', 'Wirral'],
  'West Midlands': ['Birmingham', 'Coventry', 'Dudley', 'Sandwell', 'Solihull', 'Walsall', 'Wolverhampton'],
  'Tyne and Wear': ['Gateshead', 'Newcastle upon Tyne', 'North Tyneside', 'South Tyneside', 'Sunderland'],
  Northamptonshire: ['North Northamptonshire', 'West Northamptonshire'],
  'East Riding of Yorkshire': ['East Yorkshire'],
  'Na h-Eileanan Siar': ['Western Isles'],
  'Cheshire East': ['Cheshire'],
  'Cheshire West and Chester': ['Cheshire'],
  Cumbria: ['Cumberland', 'Westmorland and Furness'],
  Antrim: ['Belfast', 'Lisburn and Castlereagh', 'Antrim and Newtownabbey', 'Mid and East Antrim', 'Causeway Coast and Glens'],
  Down: ['Belfast', 'Lisburn and Castlereagh', 'Ards and North Down', 'Newry, Mourne and Down', 'Armagh City, Banbridge and Craigavon'],
  Armagh: ['Armagh City, Banbridge and Craigavon', 'Newry, Mourne and Down'],
  Londonderry: ['Derry City and Strabane', 'Causeway Coast and Glens', 'Mid Ulster'],
  Tyrone: ['Derry City and Strabane', 'Mid Ulster', 'Fermanagh and Omagh'],
  Fermanagh: ['Fermanagh and Omagh'],
};
export function splitWarnings(items, place) {
  const mine = [place.name, place.admin2, place.admin3].map(plain).filter(Boolean);
  for (const [county, councils] of Object.entries(COUNTIES)) if (councils.some((c) => mine.includes(plain(c)))) mine.push(plain(county));
  const here = (w) => w.areas.some((a) => mine.includes(plain(a)));
  return { here: items.filter(here), elsewhere: items.filter((w) => !here(w)) };
}
