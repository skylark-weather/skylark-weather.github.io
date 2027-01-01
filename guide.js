// The first-time guide. Each page shows a small example, clearly marked, and never real weather.
const arrow = '<svg width="120" height="80" viewBox="0 0 120 80" aria-hidden="true"><rect width="120" height="80" rx="8" fill="#f7f9fa"/><path d="M0 0h30l14 22-9 20 16 14-8 24H0z" fill="#d5e0e6"/><path d="M52 12q22-10 34 8t22 12q10 22-12 26t-34-10-10-36z" fill="#a9d3ee"/><path d="M64 20q16-4 22 8t12 12q0 12-14 9t-20-29z" fill="#1f66ad"/><path d="M74 28q10 0 12 10-8 4-12-10z" fill="#7a2a8c"/><circle cx="48" cy="60" r="5" fill="#d9480f" stroke="#fff" stroke-width="2"/></svg>';
const PAGES = [
  ['Welcome', '<p>Skylark tells you the weather in plain words. This quick guide shows you around.</p><p><b>First:</b> type your town and tap <b>Search</b>, or tap <b>Use my location</b>. Your device remembers it. To change it later, tap the town name at the top.</p>'],
  ['Today', `<div class="sky part eg"><b>Cold and dry until 4pm, then rain.</b></div><p>One sentence sums up your day. Scroll down for:</p><ul><li>the next 24 hours (swipe sideways)</li><li><b>Do I need…</b> a coat, umbrella or ice scraper</li><li><b>Radar</b> and <b>Lightning</b>: what is heading your way in the next 2 hours</li><li>the <b>risk</b> of snow, thunderstorms and strong wind</li><li><b>Best time for…</b> a walk, washing, football, fishing and more</li></ul><p><b>Very sure</b> means several forecasts agree.</p>`],
  ['Week', '<div class="eg row small"><b>Saturday</b><span>8° 2°</span><span>Quite sure</span></div><p>The next 7 days. Tap a day to see its rain and wind.</p><p>Days further away are less certain.</p>'],
  ['Radar', `<div class="eg row">${arrow}</div><p>Where rain or snow is falling in the UK. Darker means heavier. A yellow bolt is lightning. The orange dot is your town.</p><ul><li><b>Pinch</b> to zoom, or use <b>+</b> and <b>−</b></li><li>When zoomed in, <b>drag</b> to move</li><li><b>Play last hour</b> shows the rain moving</li></ul>`],
  ['Warnings', '<div class="warn yellow eg"><b>Yellow warning of ice</b>Official warnings look like this</div><p>Official UK warnings also show at the top of Today. <b>Yellow:</b> be aware. <b>Amber:</b> be prepared. <b>Red:</b> danger, act now.</p><p><b>Heads-up</b> is our own hint, not an official warning.</p><p>Skylark cannot send you alerts, so open it to check.</p>'],
];
const HOW = {
  'iPhone or iPad': ['Open this page in <b>Safari</b>.', 'Tap <b>Share</b> (a square with an arrow pointing up). Cannot see it? Tap the <b>•••</b> button first.', 'Scroll down and tap <b>Add to Home Screen</b>.', 'Tap <b>Add</b>. It may ask for your town once more.'],
  Android: ['Open this page in <b>Chrome</b>.', 'Tap the <b>⋮</b> menu at the top.', 'Tap <b>Add to Home screen</b>.', 'Tap <b>Install</b> or <b>Add</b>.'],
  Windows: ['<b>Edge:</b> tap the <b>•••</b> menu, then <b>More tools</b>, <b>Apps</b>, <b>Install this site as an app</b>.', '<b>Chrome:</b> tap the <b>⋮</b> menu, then <b>Cast, save and share</b>, <b>Install page as app</b>.', 'Tap <b>Install</b>. You can pin it to your taskbar.'],
};

// An iPad says it is a Mac, but a Mac has no touch screen.
export function device(agent, touches) {
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touches > 0)) return 'iPhone or iPad';
  return /Android/.test(agent) ? 'Android' : 'Windows';
}

// "offer" is the browser's own install prompt, where it has one.
export function open(installed, offer, done) {
  const box = document.createElement('dialog'), last = PAGES.length, mine = device(navigator.userAgent, navigator.maxTouchPoints);
  const count = installed ? last : last + 1;
  let at = 0;
  box.setAttribute('aria-labelledby', 'step');
  const steps = (name) => `<ol>${HOW[name].map((s) => `<li>${s}</li>`).join('')}</ol>`;
  const install = () => `<p>Then it opens like any other app.</p>${offer() ? '<button class="pill main" data-install>Install now</button>' : ''}
${Object.keys(HOW).sort((a, b) => (b === mine) - (a === mine)).map((n) => `<details${n === mine ? ' open' : ''}><summary>${n}</summary>${steps(n)}</details>`).join('')}<p class="small">Menu names can differ a little on your device.</p>`;
  const paint = () => {
    const [title, body] = at < last ? PAGES[at] : ['Add it to your home screen', install()];
    box.innerHTML = `<div class="stack"><p class="small">${at + 1} of ${count}</p><h1 id="step" tabindex="-1">${title}</h1><div class="stack body">${body}</div>
<div class="row">${at ? '<button class="pill" data-go="-1">Back</button>' : '<button class="pill" data-close>Skip</button>'}${at < count - 1 ? '<button class="pill main" data-go="1">Next</button>' : '<button class="pill main" data-close>Done</button>'}</div></div>`;
    box.scrollTop = 0;
    box.querySelector('h1').focus(); // so a screen reader reads each new page
  };
  box.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.go) { at += +b.dataset.go; paint(); } else if ('close' in b.dataset) box.close();
    else { b.disabled = true; await offer().prompt(); }
  };
  box.onclose = () => { box.remove(); done(); };
  document.body.append(box);
  box.showModal();
  paint();
}
