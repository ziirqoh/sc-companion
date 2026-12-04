// SC Companion — Ships → Ship Finder: how many players, what you want to do, your budget,
// and the ships that fit, best first. For combat it works out the firepower your group can actually use
// (the pilot's guns plus one turret per extra player), how tough the ship is and how agile.
// Data comes from data/ships.json (ships.js).

const FINDER_KEY = 'sc-companion-finder';

// What each activity covers, from the ship's career and role.
const ACTIVITIES = {
  combat: { label: 'Combat (PvE / PvP)', match: (s) => s.kind === 'ship' && /Combat|Fighter|Gun ?ship|Bomber|Destroyer|Frigate|Corvette|Interceptor|Interdiction|Dropship/i.test(`${s.career} ${s.role}`) && !/Racing|Passenger/i.test(s.role) },
  cargo: { label: 'Cargo and trading', match: (s) => s.kind === 'ship' && s.cargo > 0 && /Freight|Transporter|Cargo|Carrier|Starter/i.test(`${s.career} ${s.role}`), key: (s) => s.cargo, keyLabel: 'Cargo', keyFmt: (v) => `${fmt1(v)} SCU` },
  mining: { label: 'Mining', match: (s) => /Mining/i.test(s.role), key: (s) => s.cargo, keyLabel: 'Ore hold', keyFmt: (v) => `${fmt1(v)} SCU` },
  salvage: { label: 'Salvage', match: (s) => /Salvage/i.test(s.role), key: (s) => s.cargo, keyLabel: 'Cargo', keyFmt: (v) => `${fmt1(v)} SCU` },
  exploration: { label: 'Exploration and travel', match: (s) => s.kind === 'ship' && /Exploration|Pathfinder|Expedition|Touring/i.test(`${s.career} ${s.role}`), key: (s) => s.qt?.range || 0, keyLabel: 'Quantum range', keyFmt: (v) => `${fmt1(v / 1e9)} Gm` },
  medical: { label: 'Medical and rescue', match: (s) => /Medical|Recovery|Rescue/i.test(`${s.role} ${s.n}`), key: (s) => s.hp, keyLabel: 'Hull HP', keyFmt: fmt },
  passengers: { label: 'Passengers and touring', match: (s) => /Passenger|Touring/i.test(s.role), key: (s) => Math.max(...s.crew.filter((x) => x != null), 0), keyLabel: 'Seats', keyFmt: fmt },
  racing: { label: 'Racing', match: (s) => /Racing/i.test(s.role), key: (s) => s.speed?.max || 0, keyLabel: 'Max speed', keyFmt: (v) => `${fmt(v)} m/s` },
  ground: { label: 'Ground vehicles', match: (s) => s.kind === 'ground', key: (s) => s.hp, keyLabel: 'Hull HP', keyFmt: fmt },
};

// How much each score counts for combat.
const PRIORITIES = {
  balanced: { fire: 0.4, tough: 0.35, agile: 0.25 },
  pve: { fire: 0.45, tough: 0.45, agile: 0.1 },
  pvp: { fire: 0.35, tough: 0.2, agile: 0.45 },
};

const fdPrefs = (() => { try { return JSON.parse(localStorage.getItem(FINDER_KEY)) || {}; } catch { return {}; } })();
let fdReady = false;
let fdShown = 12;

function saveFinder() {
  const p = {};
  for (const id of ['fd-players', 'fd-activity', 'fd-priority', 'fd-budget', 'fd-where', 'fd-shop', 'fd-how', 'fd-size']) p[id] = $(id).value;
  p['fd-ready'] = $('fd-ready').checked;
  try { localStorage.setItem(FINDER_KEY, JSON.stringify(p)); } catch {}
}

// Crew as [min, max]; the source sometimes has them the other way round.
function crewRange(s) {
  const vals = s.crew.filter((x) => x != null);
  if (!vals.length) return [1, 1];
  return [Math.min(...vals), Math.max(...vals)];
}

// Seats that add firepower: one turret per extra player, best turrets first.
function turretSeats(s) {
  const seats = [];
  for (const t of s.weap?.turrets || []) {
    if (t.t === 'pdc') continue; // point defence fires on its own
    for (let i = 0; i < (t.c || 1); i++) seats.push(t);
  }
  return seats.sort((a, b) => (b.dps || 0) - (a.dps || 0));
}

// What a group of n players gets in one ship: who sits where and the DPS they can use.
function crewPlan(s, n) {
  const pilot = s.weap?.dps || 0;
  const seats = turretSeats(s);
  const used = seats.slice(0, Math.max(0, n - 1));
  const dps = pilot + used.reduce((a, t) => a + (t.dps || 0), 0);
  return { pilot, used, spare: seats.length - used.length, dps, turretSeats: seats.length };
}

const toughness = (s) => (s.shield?.hp || 0) + (s.hp || 0) + (s.armor?.hp || 0);
const agility = (s) => (s.agility ? ((s.agility[0] || 0) + (s.agility[1] || 0)) / 2 : 0) + (s.speed?.scm || 0) / 10;

// 0–100: where a value sits among the candidates (0 = lowest, 100 = highest).
function percentiles(list, value) {
  const vals = list.map(value).sort((a, b) => a - b);
  return (s) => {
    const v = value(s);
    if (vals.length < 2) return 100;
    let lo = 0;
    while (lo < vals.length && vals[lo] < v) lo++;
    let hi = lo;
    while (hi < vals.length && vals[hi] === v) hi++;
    return Math.round((((lo + hi - 1) / 2) / (vals.length - 1)) * 100);
  };
}

// In-game shops that sell the ship, cheapest first, limited to the chosen system or shop.
// fd-shop is "" (any shop), "sys:<system>" or "shop:<shop name>".
function shopsFor(s, shop) {
  if (!shop) return s.buy;
  const [kind, name] = [shop.slice(0, shop.indexOf(':')), shop.slice(shop.indexOf(':') + 1)];
  return s.buy.filter((b) => (kind === 'sys' ? b.sys === name : b.t === name));
}

function finderPrice(s, where, shop) {
  const game = shopsFor(s, shop)[0] || null;
  const pledge = s.pledge?.onSale ? s.pledge : null;
  if (where === 'game') return game ? { aUEC: game.p, shop: game.t } : null;
  if (where === 'pledge') return pledge ? { usd: pledge.price } : null;
  return game || pledge ? { aUEC: game?.p ?? null, shop: game?.t, usd: pledge?.price ?? null } : null;
}

function finderResults() {
  const n = Math.max(1, Number($('fd-players').value) || 1);
  const act = ACTIVITIES[$('fd-activity').value] || ACTIVITIES.combat;
  const where = $('fd-where').value;
  const shop = where === 'pledge' ? '' : $('fd-shop').value;
  const how = $('fd-how').value; // together | own | both
  const budget = num($('fd-budget'));
  const size = $('fd-size').value;
  const ready = $('fd-ready').checked;

  const options = [];
  for (const s of shipsData.ships) {
    if (!act.match(s)) continue;
    if (ready && s.status && s.status !== 'flight-ready') continue;
    if (size && s.size !== size) continue;
    const price = finderPrice(s, where, shop);
    if (where && !price) continue;
    // A shop or system chosen: only ships sold there.
    if (shop && !price?.aUEC) continue;
    const [min, max] = crewRange(s);
    // Everyone in one ship: it has to have a seat for each player.
    if (how !== 'own' && max >= n) {
      if (!budget || !price?.aUEC || price.aUEC <= budget) options.push({ s, mode: 'together', n, min, max, price, copies: 1 });
    }
    // Each player in their own copy of the ship (for ships with fewer seats than players, or when asked).
    if (n > 1 && (how === 'own' || (how === 'both' && max < n))) {
      const copies = how === 'own' ? n : Math.ceil(n / max);
      if (!budget || !price?.aUEC || price.aUEC * copies <= budget) options.push({ s, mode: 'own', n, min, max, price, copies });
    }
  }

  // Scores, compared with the other ships that fit.
  for (const o of options) {
    if (o.mode === 'together') {
      o.plan = crewPlan(o.s, o.n);
      o.fire = o.plan.dps;
    } else {
      const perShip = Math.min(o.max, Math.ceil(o.n / o.copies));
      o.plan = crewPlan(o.s, perShip);
      o.fire = o.plan.dps * o.copies;
    }
    o.tough = toughness(o.s) * o.copies;
    o.agile = agility(o.s);
    o.key = act.key ? act.key(o.s) * (act.key === ACTIVITIES.passengers.key ? 1 : o.copies) : 0;
  }
  const pFire = percentiles(options, (o) => o.fire);
  const pTough = percentiles(options, (o) => o.tough);
  const pAgile = percentiles(options, (o) => o.agile);
  const pKey = percentiles(options, (o) => o.key);
  const w = PRIORITIES[$('fd-priority').value] || PRIORITIES.balanced;
  for (const o of options) {
    o.sFire = pFire(o); o.sTough = pTough(o); o.sAgile = pAgile(o); o.sKey = pKey(o);
    o.score = act.key
      ? Math.round(o.sKey * 0.6 + o.sTough * 0.25 + o.sFire * 0.15)
      : Math.round(o.sFire * w.fire + o.sTough * w.tough + o.sAgile * w.agile);
    // Crewed ships flown short-handed lose turrets: a small nudge towards ships the group can fully crew.
    if (o.mode === 'together' && o.plan.spare > 0 && !act.key) o.score -= Math.min(10, o.plan.spare * 3);
  }
  options.sort((a, b) => b.score - a.score || (a.price?.aUEC ?? Infinity) - (b.price?.aUEC ?? Infinity));
  return { options, n, act, shop };
}

const bar = (label, v, detail) => `<div class="fd-bar"><div class="fd-bar-head"><span>${label}</span><span class="muted">${detail}</span></div><div class="bar"><span style="width:${Math.max(3, v)}%"></span></div></div>`;
const playersText = (k) => `${k} player${k === 1 ? '' : 's'}`;

function seatsText(o) {
  const s = o.s;
  const perShip = o.mode === 'own' ? Math.min(o.max, Math.ceil(o.n / o.copies)) : o.n;
  const lines = [`Pilot: guns ${fmt(o.plan.pilot)} DPS`];
  o.plan.used.forEach((t) => lines.push(`${t.t === 'remote' ? 'Remote turret' : 'Manned turret'}: ${fmt(t.dps)} DPS`));
  const others = perShip - 1 - o.plan.used.length;
  if (others > 0) lines.push(`${others === 1 ? 'Another player' : `${others} more players`}: copilot, engineer or boarding`);
  if (o.plan.spare > 0) lines.push(`<span class="warn">${o.plan.spare} turret${o.plan.spare > 1 ? 's' : ''} left empty</span>`);
  return lines.map((l) => `<li>${l}</li>`).join('') + (s.weap?.missiles?.c ? `<li>${s.weap.missiles.c} missiles (${fmt(s.weap.missiles.dmg)} damage)</li>` : '');
}

function shopLines(o, shop) {
  const s = o.s;
  if (!s.buy.length) return '';
  const picked = new Set(shopsFor(s, shop).map((b) => b.t));
  const cheapest = s.buy[0].p;
  const differ = s.buy.some((b) => b.p !== cheapest); // only mark the cheapest when prices differ
  const rows = s.buy.map((b) => {
    const dim = shop && !picked.has(b.t);
    return `<li class="${dim ? 'dim' : ''}"><span>${esc(b.t)} <span class="muted">· ${esc(b.sys || '')}</span>${differ && b.p === cheapest ? ' <span class="badge good-badge">Cheapest</span>' : ''}</span><span>${fmt(b.p)} aUEC</span></li>`;
  }).join('');
  return `<details class="fd-shops"${s.buy.length <= 3 ? ' open' : ''}><summary>Where to buy in game (${s.buy.length} shop${s.buy.length === 1 ? '' : 's'})</summary><ul>${rows}</ul></details>`;
}

function rentLine(s) {
  if (!s.rent?.length) return '';
  const r = s.rent.reduce((a, b) => (b.p < a.p ? b : a));
  return `<div class="sub">Rent from ${fmt(r.p)} aUEC at ${esc(r.t)} <span class="muted">· ${esc(r.sys || '')}</span></div>`;
}

function finderCard(o, act, rank, shop) {
  const s = o.s;
  const crew = o.min === o.max ? playersText(o.max) : `${o.min}–${o.max} players`;
  const price = o.price;
  const priceLine = [
    price?.aUEC ? `<b>${fmt(price.aUEC * o.copies)} aUEC</b>${o.copies > 1 ? ` <span class="muted">(${o.copies} × ${fmt(price.aUEC)})</span>` : ''}<div class="sub">${esc(price.shop || '')}</div>` : '',
    price?.usd ? `<div class="sub">Pledge store: $${fmt(price.usd)}${o.copies > 1 ? ` each` : ''}</div>` : '',
  ].join('') || '<span class="muted">Not for sale right now</span>';
  const stats = act.key
    ? [bar(act.keyLabel, o.sKey, act.keyFmt(act.key(s)) + (o.copies > 1 ? ` × ${o.copies}` : '')), bar('Toughness', o.sTough, `${fmt(toughness(s))} HP`), bar('Firepower', o.sFire, `${fmt(o.fire)} DPS`)]
    : [bar('Firepower for your group', o.sFire, `${fmt(o.fire)} DPS`), bar('Toughness', o.sTough, `${fmt(o.tough)} shield + hull HP`), bar('Agility', o.sAgile, s.speed ? `${fmt(s.speed.scm)} m/s` : '—')];
  return `<div class="ship-card fd-card">
    ${s.img ? `<img class="ship-photo" src="${esc(s.img)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
    <div class="ship-body">
      <div class="ship-title"><h3>${rank}. ${esc(s.n)}</h3><span class="fd-score" title="Match score, compared with the other ships that fit">${Math.max(0, o.score)}</span></div>
      <div class="sub">${esc([s.mk, s.role, s.size].filter(Boolean).join(' · '))}</div>
      <div><span class="badge">${crew}</span>${o.mode === 'own' ? `<span class="badge warn">${o.copies} ships: one each</span>` : `<span class="badge good-badge">Everyone aboard</span>`}${s.status && s.status !== 'flight-ready' ? '<span class="badge bad">Not flyable yet</span>' : ''}</div>
      ${stats.join('')}
      <div><div class="label sub">${o.mode === 'own' ? 'In each ship' : `With ${playersText(o.n)}`}</div><ul class="fd-seats">${seatsText(o)}</ul></div>
      <div class="fd-price">${priceLine}${shopLines(o, shop)}${rentLine(s)}</div>
      <div class="lo-actions"><a href="#/ships/${encodeURIComponent(s.id)}">Full specs →</a> <a href="#/ships/loadout/${encodeURIComponent(s.id)}">Loadout and duel →</a></div>
    </div>
  </div>`;
}

function renderFinder() {
  if (!shipsData) {
    $('fd-results').innerHTML = `<p class="empty">${shipsError ? "Couldn't load the ship database. Try again later." : 'Loading ships…'}</p>`;
    return;
  }
  if (!fdReady) initFinder();
  const { options, n, act, shop } = finderResults();
  const shown = options.slice(0, fdShown);
  $('fd-summary').innerHTML = options.length
    ? `${options.length} option${options.length === 1 ? '' : 's'} for ${playersText(n)} · ${esc(act.label)}${shop ? ` · ${esc(shop.slice(shop.indexOf(':') + 1))}` : ''} · best match first`
    : '';
  $('fd-results').innerHTML = options.length
    ? `<div class="ship-grid">${shown.map((o, i) => finderCard(o, act, i + 1, shop)).join('')}</div>
       ${options.length > fdShown ? `<div class="form" style="margin-top:12px"><button id="fd-more" type="button">Show more (${options.length - fdShown} left)</button></div>` : ''}`
    : '<p class="empty">No ship fits. Try a bigger budget, another size, or "One ship each".</p>';
}

function initFinder() {
  const sizes = [...new Set(shipsData.ships.map((s) => s.size).filter(Boolean))].sort();
  const sel = $('fd-size');
  while (sel.options.length > 1) sel.remove(1);
  sel.insertAdjacentHTML('beforeend', sizes.map((s) => `<option>${esc(s)}</option>`).join(''));
  const bySys = {};
  for (const s of shipsData.ships) for (const b of s.buy) (bySys[b.sys || 'Other'] ||= new Set()).add(b.t);
  const systems = Object.keys(bySys).sort();
  const shopSel = $('fd-shop');
  while (shopSel.options.length > 1) shopSel.remove(1);
  shopSel.querySelectorAll('optgroup').forEach((g) => g.remove());
  shopSel.insertAdjacentHTML('beforeend',
    `<optgroup label="Star system">${systems.map((y) => `<option value="sys:${esc(y)}">Anywhere in ${esc(y)}</option>`).join('')}</optgroup>`
    + systems.map((y) => `<optgroup label="${esc(y)}">${[...bySys[y]].sort().map((t) => `<option value="shop:${esc(t)}">${esc(t)}</option>`).join('')}</optgroup>`).join(''));
  for (const [id, v] of Object.entries(fdPrefs)) {
    const el = $(id);
    if (!el) continue;
    if (typeof v === 'boolean') el.checked = v;
    else if (el.tagName !== 'SELECT' || [...el.options].some((o) => o.value === v)) el.value = v;
  }
  formatMoneyInput($('fd-budget'));
  finderControls();
  fdReady = true;
}

const fdRedraw = () => { if (shipsData) { fdShown = 12; renderFinder(); saveFinder(); } };
['fd-players', 'fd-activity', 'fd-priority', 'fd-where', 'fd-shop', 'fd-how', 'fd-size', 'fd-ready'].forEach((id) => $(id).addEventListener('change', fdRedraw));
$('fd-budget').addEventListener('input', fdRedraw);
$('fd-results').addEventListener('click', (e) => {
  if (e.target.closest('#fd-more')) { fdShown += 12; renderFinder(); }
});
// The priority only matters for combat.
function finderControls() {
  const combat = $('fd-activity').value === 'combat';
  $('fd-priority').closest('label').hidden = !combat;
  $('fd-shop').closest('label').hidden = $('fd-where').value === 'pledge';
}
$('fd-activity').addEventListener('change', finderControls);
$('fd-where').addEventListener('change', finderControls);
finderControls();

async function finderFromHash() {
  if (!location.hash.startsWith('#/ships/finder')) return;
  renderFinder();
  await loadShips(); // ships.js
  renderFinder();
}
window.addEventListener('hashchange', finderFromHash);
finderFromHash();
