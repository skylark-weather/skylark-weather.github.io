// Before new code goes live: does the real forecast service still accept what app.js asks for?
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { best, hours, risks, sentence, sports } from './logic.js';

const asked = [...readFileSync('app.js', 'utf8').matchAll(/^ +(hourly|daily): '([^']+)'|(current): '([^']+)'/gm)].map((m) => [m[1] ?? m[3], m[2] ?? m[4]]);
assert.equal(asked.length, 3);
const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=51.51&longitude=-0.13&timezone=auto&forecast_days=7&${new URLSearchParams(asked)}`), f = await r.json();
// GitHub's computers are shared, so others can use up the free limit. That says nothing about our code.
if (r.status === 429) { console.log('::warning::Forecast check skipped:', f.reason); process.exit(); }
assert.ok(r.ok, f.reason);
for (const [group, names] of asked) for (const n of names.split(',')) assert.ok([f[group][n]].flat().some((v) => v !== null), `${n} is empty`);
const hs = hours(f);
console.log(sentence(hs), risks(hs), sports(hs), best(hs));
