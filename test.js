import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { addRadar, agreement, best, bestTime, clock, colder, dayOf, headsUp, hours, kind, nearStation, nearTowns, needs, radarSays, risks, sameTown, seenSays, sentence, splitWarnings, sports, stormSays, wetBulb } from './logic.js';
import { heading, motion, storm } from './soon.js';
import { device } from './guide.js';
import { CROP, keys, pixel, rainAt, zoom, bolts, nearby, newest, steps } from './radar.js';

// 48 hours from midnight; "now" is 9am. Each test changes only the hours it cares about.
// The service gives these for the hour before each time.
const BEFORE = ['precipitation_probability', 'precipitation', 'weather_code', 'wind_gusts_10m', 'snowfall'];
const make = (change = () => ({})) => {
  const h = { time: [], temperature_2m: [], apparent_temperature: [], precipitation_probability: [], precipitation: [], weather_code: [], wind_gusts_10m: [], uv_index: [], snowfall: [], cape: [], is_day: [] };
  for (let i = 0; i < 48; i++) {
    const x = { temp: 10, chance: 0, mm: 0, code: 3, gust: 10, uv: 0, ...change(i) };
    h.time.push(`2030-06-0${1 + (i >= 24)}T${String(i % 24).padStart(2, '0')}:00`);
    h.temperature_2m.push(x.temp); h.apparent_temperature.push(x.temp); h.precipitation_probability.push(x.chance); h.precipitation.push(x.mm);
    h.weather_code.push(x.code); h.wind_gusts_10m.push(x.gust); h.uv_index.push(x.uv); h.snowfall.push(x.snow ?? 0); h.cape.push(x.cape ?? 0); h.is_day.push(+(i % 24 >= 6 && i % 24 < 20));
  }
  for (const k of BEFORE) h[k].unshift(h[k][0]);
  return hours({ hourly: h, current: { time: '2030-06-01T09:15' } });
};
const rain = { mm: 1, chance: 90, code: 61 };

assert.equal(make().length, 36);
assert.deepEqual(['00', '12', '09', '16'].map((h) => clock(`2030-06-01T${h}:00`)), ['midnight', 'midday', '9am', '4pm']);
assert.deepEqual([kind(0), kind(0, 0, 0), kind(65), kind(75), kind(95), kind(3, 70)], ['sun', 'moon', 'rain', 'snow', 'storm', 'wind']);

assert.equal(sentence(make()), 'Cool and dry for the next 12 hours.');
assert.equal(sentence(make((i) => (i >= 16 ? rain : {}))), 'Cool and dry until 4pm, then rain.');
assert.equal(sentence(make((i) => (i < 16 ? rain : {}))), 'Rain until 4pm, then dry.');
assert.equal(sentence(make(() => rain)), 'Cool, with rain for the next 12 hours.');
assert.equal(sentence(make((i) => (i % 3 ? rain : {}))), 'Cool and dry until 10am, then rain at times.');

assert.equal(sentence(make((i) => (i >= 14 && i < 18 ? rain : {}))), 'Cool and dry until 2pm, then rain until 6pm.');
assert.equal(bestTime(make((i) => (i === 15 ? rain : {})), (h) => !h.wet), 'Now until 3pm');
assert.equal(bestTime(make(), () => true), 'Any time');
assert.equal(bestTime(make(), () => false), 'Not soon');
assert.equal(bestTime(make(), (h) => h.time >= '2030-06-01T12' && h.time < '2030-06-01T15'), 'midday to 3pm');
assert.equal(bestTime(make(), (h) => h.time >= '2030-06-02T11' && h.time < '2030-06-02T14'), 'Tomorrow, 11am to 2pm');
assert.equal(Object.fromEntries(best(make((i) => ({ gust: i < 30 ? 70 : 10 })))).Driving, 'Tomorrow, after 6am');

assert.equal(Object.fromEntries(best(make(), true)).Driving, 'See the warning first');

assert.deepEqual(Object.fromEntries(needs(make((i) => ({ ...rain, gust: 80 })))), { Coat: 'Yes, waterproof', Umbrella: 'No, too windy', 'Sun cream': 'No', 'Ice scraper': 'No' });
const risk = (change, w) => Object.fromEntries(risks(make(change), w)), sport = (change) => Object.fromEntries(sports(make(change)));
assert.deepEqual(risk(), { Snow: 'Unlikely', Thunderstorms: 'Unlikely', 'Strong wind': 'Unlikely' });
assert.equal(risk((i) => (i >= 18 && i < 22 ? { ...rain, code: 73, snow: 0.7, temp: 0 } : {})).Snow, 'Likely from 6pm, up to 3 cm may settle');
assert.equal(risk((i) => (i === 18 ? { ...rain, temp: 1 } : {})).Snow, 'Possible from 6pm');
assert.equal(risk((i) => (i === 15 ? { ...rain, cape: 900 } : {})).Thunderstorms, 'Possible from 3pm');
assert.equal(risk((i) => (i === 15 ? { ...rain, code: 95 } : {})).Thunderstorms, 'Likely from 3pm');
assert.equal(risk(() => ({ gust: 90 }))['Strong wind'], 'Likely now, gusts to 56 mph');
assert.equal(risk(() => ({}), [{ title: 'Yellow warning of snow, ice' }]).Snow, 'Official warning. See it first');
const ice = [{ title: 'Yellow warning of snow, ice' }];
assert.equal(risks(make(), ice, true)[0][1], 'Official warning'); // opened, but never "Unlikely"
assert.equal(risks(make((i) => (i === 18 ? { ...rain, temp: 1 } : {})), ice, true)[0][1], 'Possible from 6pm');
assert.equal(sport().Football, 'Now until 8pm');
assert.equal(sport((i) => (i < 30 ? { ...rain, code: 95 } : {})).Fishing, 'Tomorrow, 6am to 8pm');
assert.equal(sport(() => ({ temp: 0 })).Rugby, 'Not soon'); // frozen pitch
assert.equal(sport(() => ({ gust: 50 })).Tennis, 'Not soon');
assert.equal(sport(() => ({ mm: 1.5, chance: 90, code: 61 })).Cycling, 'Not soon');
assert.deepEqual(headsUp(make()), []);
assert.deepEqual(headsUp(make((i) => (i < 12 ? rain : { temp: i >= 15 ? -1 : 10 }))), ['Wet ground may freeze from 3pm. Watch for ice.']);
assert.deepEqual(headsUp(make((i) => ({ temp: i >= 22 ? 1 : 10 }))), ['Cold enough for frost from 10pm.']);

const models = ['a', 'b', 'c', 'd'], days = (highs, mms) => Object.fromEntries(models.flatMap((m, i) => [[`temperature_2m_max_${m}`, [highs[i]]], [`precipitation_sum_${m}`, [mms[i]]]]));
assert.equal(agreement(days([10, 11, 10, 9], [0, 0, 0, 0]), models, 0).word, 'Very sure');
assert.equal(agreement(days([10, 11, 10, 9], [0, 0, 0, 5]), models, 0).word, 'Quite sure');
assert.equal(agreement(days([10, 11, 20, 9], [0, 0, 0, 5]), models, 0).word, 'Could change');
assert.equal(agreement(days([10, 11, null, null], [0, 0, null, null]), models, 0).word, 'Hard to say');

const items = [{ areas: ['Bath and North East Somerset', 'Bristol'] }, { areas: ['Somerset'] }];
assert.equal(splitWarnings(items, { name: 'Bath', admin2: 'Bath & North East Somerset' }).here.length, 1);
assert.equal(splitWarnings(items, { name: 'Leeds', admin2: 'Leeds' }).elsewhere.length, 2);
assert.equal(splitWarnings([{ areas: ['Bristol'] }], { name: 'Clifton', admin2: 'City of Bristol' }).here.length, 1);
assert.equal(splitWarnings([{ areas: ['West Yorkshire'] }, { areas: ['County Antrim'] }], { name: 'Otley', admin2: 'Leeds' }).here.length, 1);
// Council names the town search really gave, against the area names the warnings use.
for (const [admin2, area] of [['North Northamptonshire', 'Northamptonshire'], ['West Northamptonshire', 'Northamptonshire'], ['County Borough of Bridgend', 'Bridgend'],
  ['Torfaen County Borough', 'Torfaen'], ['Cheshire', 'Cheshire West and Chester'], ['Western Isles', 'Na h-Eileanan Siar'], ['East Yorkshire', 'East Riding of Yorkshire'],
  ['City and County of Swansea', 'Swansea'], ['Aberdeen City', 'Aberdeen']]) assert.equal(splitWarnings([{ areas: [area] }], { name: 'X', admin2 }).here.length, 1, area);

// The warnings helper: joins repeats, sorts by level, and refuses text it cannot read.
const py = (text) => execFileSync('python3', ['-c', `import json,sys; from fetch_warnings import read; print(json.dumps(read(sys.argv[1])))`,
  `<rss>${text.map((t) => `<item><description>${t}</description></item>`).join('')}</rss>`], { encoding: 'utf8', stdio: 'pipe' });
const out = JSON.parse(py(['Yellow warning of ice affecting Wales: Cardiff, Powys valid from 0300 Fri 01 Jan to 1500 Fri 01 Jan',
  'Red warning of wind affecting Wales: Powys valid from 0300 Fri 01 Jan to 1500 Fri 01 Jan',
  'Yellow warning of ice affecting West Midlands: Dudley valid from 0300 Fri 01 Jan to 1500 Fri 01 Jan']));
assert.deepEqual(out.map((w) => w.level), ['red', 'yellow']);
assert.deepEqual(out[1].areas, ['Cardiff', 'Powys', 'Dudley']);
assert.equal(out[1].from, '03:00 Fri 01 Jan');
assert.throws(() => py(['Something new']));
// Radar: positions checked against the PROJ library, and "cannot see" must never read as dry.
for (const [lat, lon, x, y] of [[51.51, -0.13, 934.75, 1369.28], [57.48, -4.22, 671.91, 704.54], [54.6, -5.93, 551.2, 1020.13], [60.15, -1.14, 852.74, 409.14]]) {
  const p = pixel(lat, lon);
  assert(Math.hypot(p.x - x, p.y - y) < 0.1, `${lat} ${lon}`);
}
const sky = (rate) => rainAt(new Array(1725 * 30).fill(rate), { x: 20, y: 15 });
assert.deepEqual([-1, 0, 0.05, 0.2, 3, 50].map(sky), ['The radar cannot see here right now', 'No rain', 'No rain', 'Very light rain or snow', 'Moderate rain or snow', 'Very heavy rain or snow']);
assert.equal(keys('<Key>radar/2030/06/01/203006011115_ODIM_ng_radar_rainrate_composite_1km_UK.h5</Key><Key>radar/x</Key>')[0].time.toISOString(), '2030-06-01T11:15:00.000Z');
// Zooming keeps the spot under the fingers still, and never leaves the map.
const view = { x: 600, y: 900, w: 200, h: 200 }, closer = zoom(view, 260, 2, 0.25, 0.75);
assert.deepEqual(closer, { x: 625, y: 975, w: 100, h: 100 });
assert.deepEqual(zoom(view, 260, 0.01).w, 260);
assert.equal(zoom(view, 260, 99).w, 50);
assert.equal(zoom(view, 260, 1, 0, 0, 9, 9).x, CROP.x);
assert.equal(zoom(view, 260, 1, 0, 0, 0.1, 0).x, 580);

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
assert.deepEqual([device(MAC, 5), device('iPhone', 5), device('Linux; Android 15', 5), device('Windows NT 10.0', 10), device(MAC, 0)],
  ['iPhone or iPad', 'iPhone or iPad', 'Android', 'Windows', 'Windows']);
// a day of the week: what most of it is like, not its worst hour
const dayWith = (chance, mm, change = () => ({}), i = 0) => {
  const all = [...Array(24).keys()].map((i) => ({ code: 3, snow: 0, gust: 10, ...change(i) }));
  const f = { daily: { time: Array(7).fill('2030-01-06'), precipitation_probability_max: Array(7).fill(chance), precipitation_sum: Array(7).fill(mm), wind_gusts_10m_max: Array(7).fill(Math.max(...all.map((x) => x.gust))) },
    hourly: { time: all.map((_, i) => `2030-01-06T${String(i).padStart(2, '0')}:00`), snowfall: all.map((x) => x.snow), weather_code: all.map((x) => x.code), wind_gusts_10m: all.map((x) => x.gust), is_day: all.map((_, i) => +(i > 7 && i < 16)) } };
  for (const k of ['weather_code', 'wind_gusts_10m', 'snowfall']) f.hourly[k].unshift(f.hourly[k][0]);
  return dayOf(f, i);
};
assert.deepEqual(dayWith(4, 0.3, (i) => (i === 9 ? { code: 51 } : {})), { kind: 'cloud', text: 'Cloudy. 4% chance of rain, less than 1 mm.' });
assert.deepEqual(dayWith(45, 1.95, (i) => (i === 17 ? { code: 73, snow: 0.32 } : i > 18 ? { code: 51 } : {})), { kind: 'rain', text: 'Rain possible. 45% chance of rain or snow, about 2 mm. A little snow possible around 5pm.' });
assert.deepEqual(dayWith(80, 4, (i) => (i > 9 && i < 14 ? { code: 73, snow: 0.7 } : {})), { kind: 'snow', text: 'Snow. 80% chance of rain or snow, about 4 mm. Snow possible from 10am, up to 3 cm may settle.' });
assert.match(dayWith(80, 4, (i) => (i > 9 && i < 14 ? { code: 73, snow: 0.7 } : {}), 3).text, /from 10am, but it is too early to say how much\.$/);
assert.equal(dayWith(0, 0, () => ({ code: 0 })).text, 'Sunny. 0% chance of rain.');
assert.equal(dayWith(10, 0, () => ({ gust: 70 })).kind, 'wind');

// rain on its way: one band 80 km west, moving 20 km east every 30 minutes
const band = (left) => { const r = new Float32Array(1725 * 2175); for (let y = 700; y < 1100; y++) r.fill(2, y * 1725 + left, y * 1725 + left + 30); return r; };
const town = { x: 900, y: 900 }, move = motion(band(790), band(810), town);
assert.ok(Math.abs(move.x - 20) < 2 && Math.abs(move.y) < 2, JSON.stringify(move));
assert.deepEqual([0, 60, 120].map((m) => heading(band(810), town, move, m).share > 0.5), [false, false, true]);
assert.deepEqual(motion(new Float32Array(1725 * 2175), new Float32Array(1725 * 2175), town), { x: 0, y: 0 });
assert.equal(heading(new Float32Array(1725 * 2175).fill(-1), town, move, 0), null); // out of range is not dry
// "now" is 9am in summer, so 8am UTC
const coming = (from) => Array.from({ length: 9 }, (_, i) => ({ time: Date.UTC(2030, 5, 1, 8, i * 15), share: i * 15 >= from ? 0.9 : 0, rate: 1 }));
const cold = make(() => ({ temp: 0 })), seen = addRadar(cold, coming(60));
assert.deepEqual(seen.slice(0, 4).map((h) => h.chance), [0, 60, 60, 0]);
assert.equal(risks(seen)[0][1], 'Likely from 10am, little or none may settle');
assert.equal(radarSays(cold, coming(60)), 'Snow or sleet heading this way. It may arrive around 10:00.');
assert.equal(addRadar(make(), coming(60))[1].kind, 'rain');
assert.equal(radarSays(make(), coming(0)), 'Rain here now.');
assert.equal(radarSays(make(() => ({ temp: 1 })), coming(0)), 'Rain, sleet or snow here now.');
assert.equal(addRadar(make(() => ({ temp: 1 })), coming(0))[0].kind, 'sleet');
assert.equal(radarSays(make(), coming(999)), 'Nothing clearly heading this way in the next 2 hours.');
assert.deepEqual(addRadar(cold, null), cold);
assert.equal(radarSays(cold, coming(999).map((s) => ({ ...s, near: 0.1 }))), 'Snow or sleet passing close by. It could still reach you, so keep checking.');
assert.ok(heading(band(810), { x: 860, y: 900 }, { x: 0, y: 0 }, 0, 30).share > 0.05 && heading(band(810), { x: 860, y: 900 }, { x: 0, y: 0 }, 0).share === 0);

// what an eye witness saw as snow: the headline may not call it plain rain this near freezing
const near0 = make((i) => (i < 12 ? { ...rain, temp: 1.2 } : {}));
assert.equal(near0[0].kind, 'sleet');
assert.equal(sentence(near0), 'Rain, sleet or snow until midday, then dry.');
assert.equal(addRadar(make(() => ({ temp: 1.2 })), coming(0))[0].kind, 'sleet');

// lightning moving 40 km east an hour, last seen at 9am UK time
const seenAt = (x) => storm({ end: Date.UTC(2030, 5, 1, 8), bolts: [{ x, y: 900 }] }, town, { x: 20, y: 0 });
assert.equal(stormSays(seenAt(880)), 'Seen near here. If you hear thunder, go indoors.');
assert.equal(stormSays(seenAt(830)), 'A storm may be heading this way, from about 10:00. Plan to be indoors.');
assert.equal(stormSays(seenAt(780)), 'Not far away. It might reach you, so keep checking.');
assert.equal(stormSays(seenAt(980)), 'None seen heading this way.');
assert.equal(stormSays(storm({ end: 1, bolts: [] }, town, move)), 'None seen heading this way.');
assert.equal(stormSays(null), 'Could not check.');
assert.equal(risks(addRadar(make(), null, seenAt(830)))[1][1], 'Likely from 10am');
assert.equal(sentence(addRadar(make(), null, seenAt(830))), 'Cool and dry until 10am, then thunderstorms until midday.');
assert.equal(risks(addRadar(make(), null, seenAt(980)))[1][1], 'Unlikely');

// use my location
const towns = JSON.parse(readFileSync('towns.json', 'utf8'));
assert.equal(nearTowns(towns, { lat: 51.752, lon: -1.258 })[0].name, 'Oxford');
assert.deepEqual(nearTowns(towns, { lat: 48.85, lon: 2.35 }), []); // Paris
const named = (country_code, latitude) => ({ country_code, latitude, longitude: -1 });
assert.equal(sameTown([named('US', 52), named('GB', 55), named('GB', 52.01)], { lat: 52, lon: -1 }).latitude, 52.01);
assert.equal(sameTown(undefined, { lat: 52, lon: -1 }), undefined);

// nothing at all on the radar here: this hour is not called wet, and the next hour is left alone
const none = addRadar(make(() => rain), coming(0).map((s) => ({ ...s, share: 0 })));
assert.deepEqual([none[0].wet, none[0].kind, none[0].chance, none[1].wet, none[1].kind], [false, 'cloud', 30, true, 'rain']);
assert.equal(addRadar(make(() => rain), null)[0].wet, true);

// snow seen at a public station
const noon = Date.UTC(2030, 0, 1, 12), spot = { lat: 52, lon: -1 }, at1 = make(() => ({ ...rain, temp: 0.7 }));
const st = { name: 'Newtown', lat: 52.1, lon: -1, time: '2030-01-01T11:40:00Z', what: 'snow', temp: 1 };
const found = nearStation([{ ...st, lat: 52.3, name: 'Further' }, st], spot, at1, noon);
assert.equal(seenSays(found), 'snow at the Newtown weather station, about 7 miles away, at 11:40.');
assert.equal(nearStation([{ ...st, temp: -4 }, { ...st, lat: 53 }, { ...st, time: '2030-01-01T08:00:00Z' }], spot, at1, noon), undefined); // mountain, too far, too old
assert.equal(nearStation(null, spot, at1, noon), undefined);
assert.equal(radarSays(at1, coming(0)), 'Rain, sleet or snow here now.');
assert.equal(radarSays(colder(at1, found), coming(0)), 'Snow or sleet here now.');
const stationFile = (code) => `timestep|name|longitude|latitude|air_temperature_near_surface_1_minute_mean|present_weather_1_minute_10_minute_weighted_mean\n2030-01-01T11:40:00Z|Newtown No 2 Automatic Weather Station|-1|52.1|1.04|${code}\n2030-01-01T11:41:00Z|Newtown No 2 Automatic Weather Station|-1|52.1|1|NSW`;
const fromFile = (code) => JSON.parse(execFileSync('python3', ['-c', 'import json,sys; from fetch_stations import report; print(json.dumps(report(sys.argv[1])))', stationFile(code)]));
assert.deepEqual(fromFile('-SHSN'), st);
assert.equal(fromFile('RASN').what, 'sleet');
assert.deepEqual(fromFile('BLSN'), { ...st, what: null, time: '2030-01-01T11:41:00Z' });
assert.equal(fromFile('+RA').what, null);
const file = (when, name) => `${when}/${name}_automatic_weather_station_1.csv`, early = '203001011159_203001011000_203001011059', late = '203001011259_203001011100_203001011159', minute = '203001011259_203001011158_203001011158';
const files = [file(early, 'oxford'), file(early, 'york'), file(late, 'york'), file(minute, 'york')]; // Oxford is late, York sent an extra minute
assert.deepEqual(JSON.parse(execFileSync('python3', ['-c', 'import json,sys; from fetch_stations import newest; print(json.dumps(newest(json.loads(sys.argv[1]))))', JSON.stringify(files)])), [files[0], files[2]]);
const plain = { ...st, what: null, lat: 52.05 };
assert.equal(seenSays(nearStation([plain], spot, at1, noon)), '1.0° at the Newtown weather station, about 3 miles away, at 11:40.');
assert.equal(nearStation([plain, st], spot, at1, noon).what, 'snow');
assert.deepEqual(colder(at1, plain), at1);
assert.ok(Math.abs(wetBulb(1.4, -0.3) - 0.72) < 0.03); // as psychrometer tables give
assert.ok(Math.abs(wetBulb(5, 5) - 5) < 0.001);

// lightning
assert.equal(newest('<Dimension name="time" default="2026-08-28T15:00:00Z" units="ISO8601">'), Date.UTC(2026, 7, 28, 15, 5));
assert.throws(() => newest('<html>sorry</html>'));
assert.deepEqual(steps(Date.UTC(2026, 0, 1, 0, 10), Date.UTC(2026, 0, 1, 1)).starts, ['2025-12-31T23:55:00Z', '2026-01-01T00:00:00Z', '2026-01-01T00:05:00Z']);
assert.equal(steps(Date.UTC(2026, 0, 1, 12, 30), Date.UTC(2026, 0, 1, 12, 15)).end, Date.UTC(2026, 0, 1, 12, 15)); // never asks for pictures that do not exist yet
const above = new Uint8ClampedArray(380 * 650 * 4);
assert.deepEqual(bolts(above, 380), []);
for (const [x, y] of [[100, 200], [101, 200], [300, 50]]) above[(y * 380 + x) * 4 + 3] = 255;
assert.deepEqual(bolts(above, 380), [{ x: 346 + 600, y: 301 + 100 }, { x: 346 + 201, y: 301 + 400 }]);
assert.ok(nearby(bolts(above, 380), { x: 560, y: 710 }) && !nearby(bolts(above, 380), { x: 600, y: 701 }));

console.log('all checks pass');
