// SC Companion — Tools: Crew Split, Timers, Session Log and Quantum Travel.
// Crew Split, Timers and the Session Log only use your browser's storage: nothing is sent anywhere.
// Quantum Travel uses data/travel.json (reported distances, jump points and services from UEX, built by
// scripts/extras.mjs about once a day) and the quantum drives in data/ships.json.

const TOOLS_KEYS = { split: 'sc-companion-split', timers: 'sc-companion-timers', log: 'sc-companion-log', travel: 'sc-companion-travel' };
const readStore = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const writeStore = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
const moneyOf = (v) => Number(String(v ?? '').replace(/[^\d]/g, '')) || 0;
const moneyText = (n) => (n ? Math.round(n).toLocaleString('en-US') : '');

function hoursMinutes(mins) {
  const m = Math.max(0, Math.round(mins));
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`;
}

// ================= Crew Split =================

let split = readStore(TOOLS_KEYS.split, null) || {
  earned: '', costs: [{ label: 'Fuel and repairs', amount: '' }],
  crew: [{ name: 'Me', share: 1, spent: '' }, { name: '', share: 1, spent: '' }], holder: 0,
};
const saveSplit = () => writeStore(TOOLS_KEYS.split, split);

function drawSplitRows() {
  $('sp-earned').value = split.earned;
  $('sp-costs').innerHTML = split.costs.map((c, i) => `
    <div class="crate-row" data-list="costs" data-index="${i}">
      <label class="wide">Cost<input type="text" data-field="label" value="${esc(c.label)}" placeholder="fuel, repairs, refinery fee…"></label>
      <label>aUEC<input type="text" class="money" inputmode="numeric" data-field="amount" value="${esc(c.amount)}" placeholder="0"></label>
      <button class="remove" data-remove="costs:${i}" title="Remove this cost">✕</button>
    </div>`).join('');
  $('sp-crew').innerHTML = split.crew.map((c, i) => `
    <div class="crate-row" data-list="crew" data-index="${i}">
      <label class="wide">Crew member<input type="text" data-field="name" value="${esc(c.name)}" placeholder="name or handle"></label>
      <label>Shares<input type="number" min="0" step="0.5" data-field="share" value="${esc(c.share)}"></label>
      <label>Paid out of pocket (aUEC)<input type="text" class="money" inputmode="numeric" data-field="spent" value="${esc(c.spent)}" placeholder="0"></label>
      <button class="remove" data-remove="crew:${i}" title="Remove this crew member"${split.crew.length <= 1 ? ' disabled' : ''}>✕</button>
    </div>`).join('');
  $('sp-holder').innerHTML = split.crew.map((c, i) => `<option value="${i}"${i === split.holder ? ' selected' : ''}>${esc(c.name || `Crew member ${i + 1}`)}</option>`).join('');
}

function splitResult() {
  const earned = moneyOf(split.earned);
  const costs = split.costs.reduce((a, c) => a + moneyOf(c.amount), 0);
  const spent = split.crew.reduce((a, c) => a + moneyOf(c.spent), 0);
  const profit = earned - costs - spent;
  const shares = split.crew.reduce((a, c) => a + Math.max(0, Number(c.share) || 0), 0);
  const people = split.crew.map((c, i) => {
    const part = shares ? (profit * Math.max(0, Number(c.share) || 0)) / shares : 0;
    return { name: c.name || `Crew member ${i + 1}`, back: moneyOf(c.spent), part, total: moneyOf(c.spent) + part };
  });
  return { earned, costs, spent, profit, shares, people };
}

function renderSplit() {
  const r = splitResult();
  const holder = r.people[split.holder] || r.people[0];
  $('sp-summary').innerHTML = `
    <div class="card"><div class="label">Earned</div><div class="value">${fmt(r.earned)} aUEC</div></div>
    <div class="card"><div class="label">Costs and money crew put in</div><div class="value">${fmt(r.costs + r.spent)} aUEC</div></div>
    <div class="card ${r.profit > 0 ? 'highlight' : ''}"><div class="label">Profit to share</div><div class="value ${r.profit < 0 ? 'bad' : ''}">${fmt(r.profit)} aUEC</div><div class="sub">${fmt1(r.shares)} share${r.shares === 1 ? '' : 's'}${r.shares ? ` · ${fmt(r.profit / r.shares)} per share` : ''}</div></div>`;
  $('sp-table').innerHTML = !r.earned ? '<tr><td class="empty">Enter what you earned to see each person\'s cut.</td></tr>' : `
    <thead><tr><th>Crew member</th><th class="num">Paid back</th><th class="num">Share of profit</th><th class="num">Gets in total</th><th>Transfer</th></tr></thead>
    <tbody>${r.people.map((p, i) => `<tr>
      <td class="loc">${esc(p.name)}</td><td class="num">${fmt(p.back)}</td><td class="num ${p.part < 0 ? 'bad' : ''}">${fmt(p.part)}</td>
      <td class="num good">${fmt(p.total)}</td>
      <td>${i === split.holder ? '<span class="muted">holds the money</span>' : p.total > 0 ? `${esc(holder.name)} sends <b>${fmt(p.total)}</b>` : p.total < 0 ? `sends <b>${fmt(-p.total)}</b> to ${esc(holder.name)}` : '—'}</td></tr>`).join('')}</tbody>`;
  $('sp-copy').disabled = !r.earned;
}

function splitText() {
  const r = splitResult();
  const holder = r.people[split.holder] || r.people[0];
  return [`Run: earned ${fmt(r.earned)} aUEC, costs ${fmt(r.costs + r.spent)}, profit ${fmt(r.profit)} aUEC`,
    ...r.people.map((p, i) => `${p.name}: ${fmt(p.total)} aUEC${i === split.holder ? ' (holds the money)' : p.total > 0 ? ` from ${holder.name}` : ''}`)].join('\n');
}

$('sp-earned').addEventListener('input', () => { formatMoneyInput($('sp-earned')); split.earned = $('sp-earned').value; saveSplit(); renderSplit(); });
for (const id of ['sp-costs', 'sp-crew']) {
  $(id).addEventListener('input', (e) => {
    const row = e.target.closest('[data-list]');
    const f = e.target.dataset.field;
    if (!row || !f) return;
    if (e.target.classList.contains('money')) formatMoneyInput(e.target);
    split[row.dataset.list][Number(row.dataset.index)][f] = e.target.value;
    if (f === 'name') $('sp-holder').options[Number(row.dataset.index)].textContent = e.target.value || `Crew member ${Number(row.dataset.index) + 1}`;
    saveSplit();
    renderSplit();
  });
  $(id).addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove]');
    if (!btn) return;
    const [list, i] = btn.dataset.remove.split(':');
    split[list].splice(Number(i), 1);
    if (split.holder >= split.crew.length) split.holder = 0;
    saveSplit(); drawSplitRows(); renderSplit();
  });
}
$('sp-add-cost').addEventListener('click', () => { split.costs.push({ label: '', amount: '' }); saveSplit(); drawSplitRows(); $('sp-costs').querySelector('.crate-row:last-child input')?.focus(); });
$('sp-add-crew').addEventListener('click', () => { split.crew.push({ name: '', share: 1, spent: '' }); saveSplit(); drawSplitRows(); renderSplit(); $('sp-crew').querySelector('.crate-row:last-child input')?.focus(); });
$('sp-holder').addEventListener('change', () => { split.holder = Number($('sp-holder').value) || 0; saveSplit(); renderSplit(); });
$('sp-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(splitText()); $('sp-copied').textContent = 'Copied. Paste it in your group chat.'; } catch { $('sp-copied').textContent = splitText(); }
});
$('sp-log').addEventListener('click', () => {
  const r = splitResult();
  if (!r.earned) return;
  const mine = r.people[0];
  addLogEntry({ activity: 'Group', earned: r.earned, spent: r.costs + r.spent, minutes: 0, note: `Crew of ${r.people.length}, my cut ${fmt(mine.total)}` });
  location.hash = '#/tools/log';
});
$('sp-reset').addEventListener('click', () => {
  split = { earned: '', costs: [{ label: '', amount: '' }], crew: split.crew.map((c) => ({ ...c, spent: '' })), holder: split.holder };
  saveSplit(); drawSplitRows(); renderSplit();
});

// ================= Timers =================

let timers = readStore(TOOLS_KEYS.timers, []);
const saveTimers = () => writeStore(TOOLS_KEYS.timers, timers);

// Used by the Refinery calculator (mining.js) to start a timer for a refinery job.
function addTimer(label, minutes) {
  if (!(minutes > 0)) return;
  const now = Date.now();
  timers.push({ id: now + Math.random(), label: label || 'Timer', start: now, end: now + minutes * 60_000, told: false });
  saveTimers();
  renderTimers();
}

function remaining(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(sec).padStart(2, '0')}`;
}

function renderTimers() {
  const now = Date.now();
  const list = [...timers].sort((a, b) => a.end - b.end);
  $('tm-list').innerHTML = list.length ? list.map((t) => {
    const done = now >= t.end;
    const pct = Math.min(100, ((now - t.start) / Math.max(1, t.end - t.start)) * 100);
    return `<div class="timer-card${done ? ' done' : ''}" data-id="${t.id}">
      <div class="timer-head"><h3>${esc(t.label)}</h3><button class="remove" data-remove="${t.id}" title="Remove this timer">✕</button></div>
      <div class="timer-left" data-left="${t.id}">${done ? 'Done' : remaining(t.end - now)}</div>
      <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}"><span style="width:${pct.toFixed(1)}%"></span></div>
      <div class="sub">${done ? 'Finished' : 'Ends'} at ${new Date(t.end).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</div>
    </div>`;
  }).join('') : '<p class="empty">No timers yet. Add one above, or start one from a refinery quote in the <a href="#/mining/refine">Refinery</a> tab.</p>';
  $('tm-clear').disabled = !timers.some((t) => now >= t.end);
  $('tm-notify').hidden = !('Notification' in window) || Notification.permission === 'granted';
  $('tm-badge').textContent = timers.filter((t) => now < t.end).length || '';
}

// Every second: update the countdowns, and tell you when one finishes.
function tickTimers() {
  const now = Date.now();
  let redraw = false;
  for (const t of timers) {
    const el = document.querySelector(`[data-left="${t.id}"]`);
    if (el) el.textContent = now >= t.end ? 'Done' : remaining(t.end - now);
    const bar = el?.parentElement.querySelector('.bar span');
    if (bar) bar.style.width = `${Math.min(100, ((now - t.start) / Math.max(1, t.end - t.start)) * 100).toFixed(1)}%`;
    if (now >= t.end && !t.told) {
      t.told = true;
      redraw = true;
      try { if ('Notification' in window && Notification.permission === 'granted') new Notification('SC Companion', { body: `${t.label} is done.`, icon: 'icon-512.png' }); } catch {}
    }
  }
  if (redraw) { saveTimers(); renderTimers(); }
}

$('tm-add').addEventListener('click', () => {
  const mins = (Number($('tm-h').value) || 0) * 60 + (Number($('tm-m').value) || 0);
  if (!mins) { $('tm-m').focus(); return; }
  addTimer($('tm-label').value.trim(), mins);
  $('tm-label').value = '';
});
$('tm-presets').addEventListener('click', (e) => {
  const b = e.target.closest('[data-mins]');
  if (b) addTimer(b.dataset.label, Number(b.dataset.mins));
});
$('tm-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-remove]');
  if (!b) return;
  timers = timers.filter((t) => String(t.id) !== b.dataset.remove);
  saveTimers(); renderTimers();
});
$('tm-clear').addEventListener('click', () => { timers = timers.filter((t) => Date.now() < t.end); saveTimers(); renderTimers(); });
$('tm-notify').addEventListener('click', async () => { try { await Notification.requestPermission(); } catch {} renderTimers(); });
setInterval(tickTimers, 1000);

// ================= Session Log =================

let logEntries = readStore(TOOLS_KEYS.log, []);
const saveLog = () => writeStore(TOOLS_KEYS.log, logEntries);

function addLogEntry({ activity, earned, spent, minutes, note }) {
  logEntries.push({ id: Date.now() + Math.random(), at: Date.now(), activity, earned: earned || 0, spent: spent || 0, minutes: minutes || 0, note: note || '' });
  saveLog();
  renderLog();
}

function renderLog() {
  const days = Number($('lg-range').value) || null;
  const since = days ? Date.now() - days * 86_400_000 : 0;
  const list = logEntries.filter((e) => e.at >= since).sort((a, b) => b.at - a.at);
  const by = new Map();
  for (const e of list) {
    const s = by.get(e.activity) || { activity: e.activity, runs: 0, profit: 0, minutes: 0, timed: 0 };
    s.runs++; s.profit += e.earned - e.spent; s.minutes += e.minutes; if (e.minutes) s.timed += e.earned - e.spent;
    by.set(e.activity, s);
  }
  const stats = [...by.values()].sort((a, b) => (b.minutes ? b.timed / b.minutes : -1) - (a.minutes ? a.timed / a.minutes : -1));
  const total = list.reduce((a, e) => a + e.earned - e.spent, 0);
  const mins = list.reduce((a, e) => a + e.minutes, 0);
  const timedProfit = list.filter((e) => e.minutes).reduce((a, e) => a + e.earned - e.spent, 0);
  $('lg-summary').innerHTML = `
    <div class="card"><div class="label">Profit</div><div class="value ${total < 0 ? 'bad' : ''}">${fmt(total)} aUEC</div><div class="sub">${list.length} entr${list.length === 1 ? 'y' : 'ies'}</div></div>
    <div class="card"><div class="label">Time logged</div><div class="value">${hoursMinutes(mins)}</div></div>
    <div class="card ${stats[0]?.minutes ? 'highlight' : ''}"><div class="label">Pays best for you</div><div class="value">${stats[0]?.minutes ? `${esc(stats[0].activity)} · ${fmt((stats[0].timed / stats[0].minutes) * 60)} / h` : '—'}</div><div class="sub">${mins ? `Overall ${fmt((timedProfit / mins) * 60)} aUEC / hour` : 'Log how long each run took to compare'}</div></div>`;
  $('lg-stats').innerHTML = stats.length ? `
    <thead><tr><th>Activity</th><th class="num">Entries</th><th class="num">Profit</th><th class="num">Time</th><th class="num">aUEC / hour</th></tr></thead>
    <tbody>${stats.map((s, i) => `<tr class="${i === 0 && s.minutes ? 'top' : ''}"><td class="loc">${esc(s.activity)}</td><td class="num">${s.runs}</td><td class="num">${fmt(s.profit)}</td><td class="num">${s.minutes ? hoursMinutes(s.minutes) : '—'}</td><td class="num">${s.minutes ? fmt((s.timed / s.minutes) * 60) : '—'}</td></tr>`).join('')}</tbody>`
    : '<tr><td class="empty">Nothing logged in this period.</td></tr>';
  $('lg-table').innerHTML = list.length ? `
    <thead><tr><th>When</th><th>Activity</th><th class="num">Earned</th><th class="num">Spent</th><th class="num">Profit</th><th class="num">Time</th><th>Note</th><th></th></tr></thead>
    <tbody>${list.map((e) => `<tr>
      <td>${new Date(e.at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
      <td>${esc(e.activity)}</td><td class="num">${fmt(e.earned)}</td><td class="num">${fmt(e.spent)}</td>
      <td class="num ${e.earned - e.spent >= 0 ? 'good' : 'bad'}">${fmt(e.earned - e.spent)}</td>
      <td class="num">${e.minutes ? hoursMinutes(e.minutes) : '—'}</td><td class="sub" style="white-space:normal">${esc(e.note)}</td>
      <td><button class="remove" data-remove="${e.id}" title="Delete this entry">✕</button></td></tr>`).join('')}</tbody>` : '';
  $('lg-export').disabled = !logEntries.length;
}

$('lg-add').addEventListener('click', () => {
  const earned = moneyOf($('lg-earned').value), spent = moneyOf($('lg-spent').value);
  if (!earned && !spent) { $('lg-earned').focus(); return; }
  addLogEntry({ activity: $('lg-activity').value, earned, spent, minutes: Number($('lg-minutes').value) || 0, note: $('lg-note').value.trim() });
  for (const id of ['lg-earned', 'lg-spent', 'lg-minutes', 'lg-note']) $(id).value = '';
});
$('lg-range').addEventListener('change', renderLog);
$('lg-table').addEventListener('click', (e) => {
  const b = e.target.closest('[data-remove]');
  if (!b) return;
  logEntries = logEntries.filter((x) => String(x.id) !== b.dataset.remove);
  saveLog(); renderLog();
});
$('lg-export').addEventListener('click', () => {
  const rows = [['date', 'activity', 'earned', 'spent', 'profit', 'minutes', 'note'],
    ...logEntries.sort((a, b) => a.at - b.at).map((e) => [new Date(e.at).toISOString(), e.activity, e.earned, e.spent, e.earned - e.spent, e.minutes, e.note])];
  const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'sc-companion-session-log.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

// ================= Quantum Travel =================

let trData = null;
let trLoading = null;
let trError = null;
let trDist = null; // Map "a>b" -> Gm (both directions)
let trAlias = null; // orbit id -> ids of the same place under other names

// Reported distance between two places, trying the other names they're reported under.
function distance(a, b) {
  a = Number(a); b = Number(b);
  if (a === b) return 0;
  for (const x of trAlias.get(a) || [a]) {
    for (const y of trAlias.get(b) || [b]) {
      if (x === y) return 0;
      const d = trDist.get(`${x}>${y}`);
      if (d != null) return d;
    }
  }
  return null;
}
const trPrefs = readStore(TOOLS_KEYS.travel, {});
const saveTravel = () => writeStore(TOOLS_KEYS.travel, { from: $('tr-from').value, to: $('tr-to').value, ship: $('tr-ship').value });
const GM = 1e9;

async function loadTravel() {
  if (trData || trLoading) return trLoading;
  trLoading = (async () => {
    try {
      const [d] = await Promise.all([getPublished('travel.json'), loadShips()]); // loadShips: ships.js
      trData = d;
      trDist = new Map();
      for (const [a, b, gm] of d.dist) { trDist.set(`${a}>${b}`, gm); trDist.set(`${b}>${a}`, gm); }
      // The same place can be reported under two names ("Stanton Gateway" and "Stanton Gateway (Pyro system)").
      const groups = new Map();
      for (const [id, o] of Object.entries(d.orbits)) {
        const key = `${o.sys}|${o.n.replace(/\s*\([^)]*system\)\s*$/i, '').toLowerCase()}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(Number(id));
      }
      trAlias = new Map();
      for (const ids of groups.values()) for (const id of ids) trAlias.set(id, ids);
      trError = null;
      initTravelUi();
    } catch (err) { trError = err.message; }
    trLoading = null;
    renderTravel();
  })();
  renderTravel();
  return trLoading;
}

const trName = (id) => trData.orbits[id]?.n || `Location ${id}`;
const trSys = (id) => trData.orbits[id]?.sys || null;

function orbitOptions() {
  const bySys = new Map();
  for (const [id, o] of Object.entries(trData.orbits)) {
    if (!bySys.has(o.sys)) bySys.set(o.sys, []);
    bySys.get(o.sys).push([id, o]);
  }
  return [...bySys.keys()].sort().map((sys) => `<optgroup label="${esc(sys)}">${bySys.get(sys).sort((a, b) => a[1].n.localeCompare(b[1].n)).map(([id, o]) => {
    const places = trData.services[id]?.places || [];
    return `<option value="${id}">${esc(o.n)}${places.length ? ` — ${esc(places.slice(0, 2).join(', '))}${places.length > 2 ? '…' : ''}` : ''}</option>`;
  }).join('')}</optgroup>`).join('');
}

function initTravelUi() {
  const opts = orbitOptions();
  $('tr-from').innerHTML = opts;
  $('tr-to').innerHTML = opts;
  const ships = (shipsData?.ships || []).filter((s) => s.qt?.speed).sort((a, b) => a.n.localeCompare(b.n));
  $('tr-ship').innerHTML = '<option value="">Choose your ship…</option>' + ships.map((s) => `<option value="${esc(s.id)}">${esc(s.n)}${s.comp?.find((c) => c.t === 'QuantumDrive') ? ` · ${esc(s.comp.find((c) => c.t === 'QuantumDrive').n)}` : ''}</option>`).join('');
  const has = (sel, v) => v && [...sel.options].some((o) => o.value === String(v));
  if (has($('tr-from'), trPrefs.from)) $('tr-from').value = trPrefs.from;
  if (has($('tr-to'), trPrefs.to)) $('tr-to').value = trPrefs.to;
  else if ($('tr-to').options.length > 1) $('tr-to').selectedIndex = 1;
  // The ship from "Your setup" (setup.js) first, else the one you last used here.
  const setupShip = window.scSetup?.ship;
  if (has($('tr-ship'), setupShip)) $('tr-ship').value = setupShip;
  else if (has($('tr-ship'), trPrefs.ship)) $('tr-ship').value = trPrefs.ship;
}

// The trip as legs: direct if a distance is reported, otherwise through the jump point gateways.
function planTrip(from, to) {
  const sa = trSys(from), sb = trSys(to);
  // Between systems, go through the jump point (a reported "direct" distance between systems isn't a real trip).
  if (sa && sb && sa !== sb) {
    const jump = trData.jumps.find((j) => j.from === sa && j.to === sb);
    if (jump) {
      return {
        legs: [{ a: from, b: jump.o, gm: distance(from, jump.o) },
          { jump: true, a: jump.o, b: jump.od },
          { a: jump.od, b: to, gm: distance(jump.od, to) }].filter((l) => l.jump || l.gm !== 0),
        jumps: 1,
      };
    }
  }
  const direct = distance(from, to);
  if (direct != null) return { legs: [{ a: from, b: to, gm: direct }], jumps: 0 };
  return { legs: [{ a: from, b: to, gm: null }], jumps: 0 };
}

const SERVICE_LABELS = { refuel: 'Refuel', repair: 'Repair', refinery: 'Refinery', cargo: 'Trade terminal', shop: 'Shops', ships: 'Ship sales or rentals', medical: 'Medical' };
const servicesLine = (id) => {
  const s = trData.services[id];
  if (!s) return '<span class="muted">No services reported</span>';
  return Object.keys(SERVICE_LABELS).filter((k) => s[k]).map((k) => `<span class="badge">${SERVICE_LABELS[k]}</span>`).join('') || '<span class="muted">No services reported</span>';
};

function placesLine(id) {
  const places = trData.services[id]?.places || [];
  if (!places.length) return '';
  return `<p class="sub">${esc(places.slice(0, 8).join(' · '))}${places.length > 8 ? ` · and ${places.length - 8} more` : ''}</p>`;
}

function renderTravel() {
  if (!trData) {
    $('tr-result').innerHTML = `<p class="empty">${trError ? "Couldn't load the travel data. Try again later." : 'Loading locations…'}</p>`;
    return;
  }
  const from = Number($('tr-from').value), to = Number($('tr-to').value);
  const ship = shipsData?.ships.find((s) => s.id === $('tr-ship').value) || null;
  const customSpeed = Number($('tr-speed').value) || 0; // km/s
  const speed = customSpeed ? customSpeed * 1000 : ship?.qt?.speed || 0; // m/s
  const spool = ship?.qt?.spool || 0;
  const range = ship?.qt?.range || null; // m on a full tank

  const trip = planTrip(from, to);
  const flyLegs = trip.legs.filter((l) => !l.jump);
  const known = flyLegs.every((l) => l.gm != null);
  const total = flyLegs.reduce((a, l) => a + (l.gm || 0), 0);
  // Rough time: spool, then the distance at full quantum speed (real trips also accelerate and slow down).
  const secs = speed && known ? flyLegs.filter((l) => l.gm > 0).reduce((a, l) => a + spool + (l.gm * GM) / speed, 0) : null;
  const overRange = range ? flyLegs.filter((l) => l.gm * GM > range) : [];

  $('tr-result').innerHTML = from === to ? '<p class="empty">Choose two different places.</p>' : `
    <div class="summary">
      <div class="card"><div class="label">Distance</div><div class="value">${known ? `${fmt1(total, 1)} Gm` : 'Not reported'}</div><div class="sub">${trip.jumps ? 'through a jump point' : 'direct'}${known ? ` · ${fmt(total * 1e6)} km` : ''}</div></div>
      <div class="card ${secs ? 'highlight' : ''}"><div class="label">Quantum travel time</div><div class="value">${secs ? remaining(secs * 1000) : '—'}</div><div class="sub">${speed ? `at ${fmt(speed / 1000)} km/s${spool ? `, ${fmt1(spool)} s spool per jump` : ''} · rough, ignores speeding up and slowing down` : 'Choose your ship or enter a quantum speed'}</div></div>
      <div class="card"><div class="label">Quantum fuel</div><div class="value ${overRange.length ? 'bad' : ''}">${range ? (overRange.length ? 'Refuel on the way' : 'One tank is enough') : '—'}</div><div class="sub">${range ? `About ${fmt1(range / GM, 1)} Gm on a full tank${known && total ? ` · this trip uses about ${Math.min(999, Math.round((total * GM / range) * 100))} %` : ''}` : 'Comes from your ship'}</div></div>
    </div>
    <h2>Route</h2>
    <ol class="steps">${trip.legs.map((l) => l.jump
      ? `<li><b>Jump</b> from ${esc(trName(l.a))} through the jump point to <b>${esc(trName(l.b))}</b> <span class="muted">(${esc(trSys(l.b) || '')})</span>.</li>`
      : `<li>Quantum from <b>${esc(trName(l.a))}</b> to <b>${esc(trName(l.b))}</b>: ${l.gm == null ? '<span class="muted">distance not reported yet</span>' : `${fmt1(l.gm, 1)} Gm${speed && l.gm > 0 ? ` · about ${remaining((spool + (l.gm * GM) / speed) * 1000)}` : ''}`}${range && l.gm * GM > range ? ' <span class="bad">· longer than one tank</span>' : ''}</li>`).join('')}</ol>
    <h2>At ${esc(trName(to))}</h2>
    <p>${servicesLine(to)}</p>
    ${placesLine(to)}`;
  renderNearby(from);
}

// From where you are: the nearest places with each service.
function renderNearby(from) {
  const svc = $('tr-service').value;
  const list = Object.keys(trData.orbits).map(Number).filter((id) => id !== from && trData.services[id]?.[svc])
    .filter((id) => trSys(id) === trSys(from)) // other systems are through a jump point, not a straight line
    .map((id) => ({ id, gm: distance(from, id) })).filter((x) => x.gm != null).sort((a, b) => a.gm - b.gm).slice(0, 10);
  $('tr-nearby').innerHTML = list.length ? `
    <thead><tr><th>Place</th><th>System</th><th class="num">Distance</th><th>Services</th></tr></thead>
    <tbody>${list.map((x, i) => `<tr class="clickable${i === 0 ? ' top' : ''}" data-go="${x.id}"><td><div class="loc">${esc(trName(x.id))}</div><div class="sub">${esc((trData.services[x.id]?.places || []).slice(0, 3).join(', '))}</div></td><td>${esc(trSys(x.id) || '')}</td><td class="num">${fmt1(x.gm, 1)} Gm</td><td style="white-space:normal">${servicesLine(x.id)}</td></tr>`).join('')}</tbody>`
    : '<tr><td class="empty">No reported distance from here to a place with this service.</td></tr>';
}

['tr-from', 'tr-to', 'tr-ship', 'tr-service'].forEach((id) => $(id).addEventListener('change', () => { if (trData) { renderTravel(); saveTravel(); } }));
$('tr-speed').addEventListener('input', () => { if (trData) renderTravel(); });
$('tr-swap').addEventListener('click', () => {
  if (!trData) return;
  const a = $('tr-from').value;
  $('tr-from').value = $('tr-to').value;
  $('tr-to').value = a;
  renderTravel(); saveTravel();
});
$('tr-nearby').addEventListener('click', (e) => {
  const tr = e.target.closest('tr[data-go]');
  if (!tr) return;
  $('tr-to').value = tr.dataset.go;
  renderTravel(); saveTravel();
  $('tr-result').scrollIntoView({ block: 'start' });
});

// ================= start =================

drawSplitRows();
renderSplit();
renderTimers();
renderLog();

function toolsFromHash() {
  if (location.hash.startsWith('#/tools/travel')) loadTravel();
}
window.addEventListener('hashchange', toolsFromHash);
toolsFromHash();
