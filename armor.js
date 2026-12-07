// SC Companion — Armor: every helmet, core, arms, legs, backpack and undersuit with its stats from the game files,
// what it's good (and bad) at, where to buy it, and a kit builder that adds up a full set.
// Data comes from data/armor.json (scripts/armor.mjs), downloaded the first time the tab is opened.

const ARMOR_PREFS_KEY = 'sc-companion-armor';
const KIT_KEY = 'sc-companion-kit';
const AR_SHOWN = 100; // pieces per page
const AR_SLOTS = { helmet: 'Helmet', core: 'Core (torso)', arms: 'Arms', legs: 'Legs', backpack: 'Backpack', undersuit: 'Undersuit' };
const AR_CLASSES = ['Light', 'Medium', 'Heavy', 'Super heavy', 'Flight'];
const DAMAGE = { ph: 'Physical (bullets)', en: 'Energy (lasers)', di: 'Distortion', th: 'Thermal', bi: 'Biochemical', st: 'Stun', im: 'Impact (falls, crashes)' };

let arData = null;
let arLoading = null;
let arError = null;
let arOpen = null;   // name|slot of the expanded piece
let arSort = null;   // { key, dir }
let arPage = 0;      // page of the list, from 0
let arStats = null;  // per slot: sorted values, to say how a piece compares

const arPrefs = (() => { try { return JSON.parse(localStorage.getItem(ARMOR_PREFS_KEY)) || {}; } catch { return {}; } })();
let kit = (() => { try { return JSON.parse(localStorage.getItem(KIT_KEY)) || {}; } catch { return {}; } })();
const AR_FILTERS = ['bm-giver', 'bm-system', 'bm-class', 'bm-sort', 'ar-view', 'ar-colour', 'ab-colour', 'ar-search', 'ar-slot', 'ar-class', 'ar-system', 'ar-sort-by', 'ab-for', 'ab-weight', 'ab-budget', 'kit-system'];

function saveArmorPrefs() {
  const p = {};
  for (const id of AR_FILTERS) p[id] = $(id).value;
  p['ar-sold'] = $('ar-sold').checked;
  p['ab-one'] = $('ab-one').checked;
  p['ab-loot'] = $('ab-loot').checked;
  p['bm-legal'] = $('bm-legal').checked;
  try { localStorage.setItem(ARMOR_PREFS_KEY, JSON.stringify(p)); } catch {}
}
const saveKit = () => { try { localStorage.setItem(KIT_KEY, JSON.stringify(kit)); } catch {} };

async function loadArmor() {
  if (arData || arLoading) return arLoading;
  arLoading = (async () => {
    try {
      arData = await getPublished('armor.json');
      arError = null;
      arData.armor.forEach((a) => { a.key = `${a.p}|${a.n}`; });
      arData.byKey = new Map(arData.armor.map((a) => [a.key, a]));
      buildArmorStats();
      initArmorFilters();
    } catch (err) { arError = err.message; }
    arLoading = null;
    renderArmorPage();
  })();
  renderArmorPage();
  return arLoading;
}

// Picture URL at about the width asked for. Wiki thumbnails can be fetched at any width; other pictures come as they are.
function arImg(a, w) {
  if (!a.img) return null;
  if (/^https?:/.test(a.img)) return a.img;
  // A full-size wiki picture: ask for a thumbnail of it instead (a few KB instead of several hundred).
  const path = a.img.startsWith('thumb/') ? a.img : `thumb/${a.img}/${w}px-${a.img.split('/').pop()}.webp`;
  return `https://media.starcitizen.tools/${path.replace(/\/\d+px-/, `/${w}px-`)}`;
}
const arPic = (a, w, cls) => {
  const src = arImg(a, w);
  return src ? `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy" onerror="this.remove()">` : `<span class="${cls} ar-nopic" aria-hidden="true"></span>`;
};
const arShop = (tid) => arData.terminals[tid] || { n: `Shop ${tid}`, at: '', sys: null };
const arBuy = (a, sys) => (a.b || []).filter((r) => !sys || arShop(r[0]).sys === sys);
const arSell = (a, sys) => (a.sl || []).filter((r) => !sys || arShop(r[0]).sys === sys);
const arStorage = (u) => (u == null ? '—' : u >= 1000 ? `${fmt1(u / 1000)}K µSCU` : `${fmt(u)} µSCU`);
const tempText = (t) => (t ? `${t[0]} to ${t[1]} °C` : '—');
const arMags = (a) => a.c?.mag || 0;

// The values each metric takes among the pieces of one slot, to compare a piece with the others.
const AR_METRICS = {
  ph: (a) => a.r?.ph, en: (a) => a.r?.en, cold: (a) => (a.t ? -a.t[0] : null), heat: (a) => a.t?.[1],
  rad: (a) => a.rad?.[0], cap: (a) => a.cap, em: (a) => a.sig?.em, mag: (a) => arMags(a) || null,
};
function buildArmorStats() {
  arStats = {};
  for (const slot of Object.keys(AR_SLOTS)) {
    const list = arData.armor.filter((a) => a.p === slot);
    arStats[slot] = {};
    for (const [k, f] of Object.entries(AR_METRICS)) arStats[slot][k] = list.map(f).filter((v) => v != null).sort((x, y) => x - y);
  }
}
// 0–1: share of the slot's pieces with a lower value.
function arRank(a, metric) {
  const v = AR_METRICS[metric](a);
  const vals = arStats[a.p]?.[metric];
  if (v == null || !vals || vals.length < 5) return null;
  let below = 0;
  while (below < vals.length && vals[below] < v) below++;
  let same = below;
  while (same < vals.length && vals[same] === v) same++;
  return (below + same) / 2 / vals.length;
}

// What the piece is good at, and its downsides, in plain words.
function armorProsCons(a) {
  const pros = [], cons = [];
  const rp = arRank(a, 'ph');
  if (a.r?.ph != null) {
    if (rp >= 0.75) pros.push(`Strong protection: ${a.r.ph}% less damage from bullets${a.r.en !== a.r.ph ? `, ${a.r.en}% from energy weapons` : ' and energy weapons'}.`);
    else if (rp != null && rp <= 0.25) cons.push(`Little protection: only ${a.r.ph}% less damage from bullets.`);
  }
  if (a.w === 'Heavy' || a.w === 'Super heavy') cons.push('Heavy armour: you tire faster and move slower than in light armour.');
  if (a.w === 'Light') pros.push('Light armour: you move and sprint more freely.');
  const rc = arRank(a, 'cold'), rh = arRank(a, 'heat');
  if (a.t) {
    if (rc >= 0.75) pros.push(`Handles cold down to ${a.t[0]} °C: good for icy moons and planets.`);
    else if (rc != null && rc <= 0.2) cons.push(`Not for the cold: only down to ${a.t[0]} °C.`);
    if (rh >= 0.75) pros.push(`Handles heat up to ${a.t[1]} °C: good for deserts and hot moons.`);
    else if (rh != null && rh <= 0.2) cons.push(`Not for the heat: only up to ${a.t[1]} °C.`);
  }
  const rr = arRank(a, 'rad');
  if (rr >= 0.8) pros.push(`Good radiation protection (${fmt(a.rad[0])} REM).`);
  const rs = arRank(a, 'cap');
  if (a.cap && rs >= 0.75) pros.push(`Lots of storage for its kind: ${arStorage(a.cap)}.`);
  else if (rs != null && rs <= 0.2 && a.p !== 'helmet') cons.push(`Little storage: ${arStorage(a.cap)}.`);
  if (a.c?.mag >= 6 || a.c?.thr >= 3) pros.push(`Carries ${[a.c.mag && `${a.c.mag} spare magazines`, a.c.thr && `${a.c.thr} grenades`].filter(Boolean).join(' and ')}.`);
  if (a.p === 'backpack' && a.c?.pri) pros.push(`Holds ${a.c.pri > 1 ? `${a.c.pri} primary weapons` : 'a primary weapon'} on your back.`);
  const re = arRank(a, 'em');
  if (a.sig?.em != null) {
    if (re != null && re <= 0.2) pros.push(`Low EM signature (${a.sig.em}): harder to spot on scanners.`);
    else if (re >= 0.85) cons.push(`High EM signature (${a.sig.em}): easier to spot on scanners.`);
  }
  if (a.p === 'backpack' && a.core && a.core !== 'All') cons.push(`Only fits ${a.core === 'Heavy' ? 'a heavy core' : 'a medium or heavy core'}.`);
  if (!a.b?.length) cons.push(a.loot ? 'Not sold in shops right now: found as loot or mission rewards.' : 'Not reported in any shop right now.');
  return { pros, cons };
}

// ---------- Colours: read from the piece's name ("ADP Core Aqua" is blue) ----------

const AR_COLOURS = [
  { id: 'black', label: 'Black', css: '#1a1a1a', words: ['black', 'jet', 'onyx', 'obsidian', 'raven', 'midnight', 'nightveil', 'shadow', 'shadowflux', 'blackheart', 'night'] },
  { id: 'white', label: 'White', css: '#f2f2f2', words: ['white', 'whiteout', 'arctic', 'snow', 'ivory', 'pearl', 'frost', 'rime'] },
  { id: 'grey', label: 'Grey', css: '#8a8f96', words: ['grey', 'gray', 'steel', 'ashen', 'ash', 'smoke', 'smokescreen', 'graphite', 'charcoal', 'gunmetal', 'slate', 'iron', 'storm'] },
  { id: 'red', label: 'Red', css: '#c62828', words: ['red', 'alert', 'maroon', 'cherry', 'crimson', 'scarlet', 'ruby', 'redshift', 'blood', 'cardinal'] },
  { id: 'orange', label: 'Orange', css: '#ef6c00', words: ['orange', 'sienna', 'amber', 'rust', 'copper', 'terracotta', 'heatwave'] },
  { id: 'yellow', label: 'Yellow', css: '#f9c80e', words: ['yellow', 'sunstone', 'sun', 'daystar'] },
  { id: 'green', label: 'Green', css: '#3d8b37', words: ['green', 'seagreen', 'olive', 'forest', 'moss', 'emerald', 'lime', 'jungle', 'envy', 'mire'] },
  { id: 'blue', label: 'Blue', css: '#1e6fd9', words: ['blue', 'aqua', 'twilight', 'navy', 'cobalt', 'azure', 'teal', 'cyan', 'neptune', 'tsunami', 'icefall', 'iceflow', 'ice'] },
  { id: 'purple', label: 'Purple', css: '#7b3fbf', words: ['purple', 'violet', 'imperial', 'magenta', 'plum', 'amethyst'] },
  { id: 'pink', label: 'Pink', css: '#e75b9c', words: ['pink', 'rose', 'blossom', 'heartthrob', 'lovestruck'] },
  { id: 'brown', label: 'Brown and tan', css: '#8d6e4b', words: ['brown', 'tan', 'desert', 'sand', 'khaki', 'earthwork', 'terrene', 'outcrop', 'mocha', 'coyote', 'sandhawk', 'autumn'] },
  { id: 'gold', label: 'Gold', css: '#c9a227', words: ['gold', 'gild', 'golden', 'brass'] },
  { id: 'silver', label: 'Silver', css: '#c0c6cc', words: ['silver', 'platinum', 'chrome', 'quicksilver'] },
  { id: 'camo', label: 'Camo', css: 'linear-gradient(135deg, #4b5320 0 33%, #8d6e4b 33% 66%, #2f3a1f 66%)', words: ['camo', 'woodland', 'digital'] },
];
const AR_COLOUR_WORD = new Map();
AR_COLOURS.forEach((c) => c.words.forEach((w) => AR_COLOUR_WORD.set(w, c.id)));
const arColourCache = new Map();

// The colour a name ends with: the last word that is a colour ("Snow Camo" is camo); for "Yellow/Black", the first one.
function colourOf(name) {
  if (arColourCache.has(name)) return arColourCache.get(name);
  let found = null;
  const words = name.toLowerCase().replace(/[()"]/g, '').split(/\s+/);
  for (let i = words.length - 1; i >= 0 && !found; i--) {
    for (const part of words[i].split('/')) { if (AR_COLOUR_WORD.has(part)) { found = AR_COLOUR_WORD.get(part); break; } }
  }
  arColourCache.set(name, found);
  return found;
}
const colourCss = (id) => AR_COLOURS.find((c) => c.id === id)?.css || null;

// Colour buttons that set a hidden input (so the choice is saved with the other filters).
function renderSwatches(inputId, boxId) {
  const v = $(inputId).value;
  $(boxId).innerHTML = `<button type="button" class="sw sw-any${v ? '' : ' on'}" data-colour="" aria-pressed="${!v}" title="Any colour">Any</button>`
    + AR_COLOURS.map((c) => `<button type="button" class="sw${v === c.id ? ' on' : ''}" data-colour="${c.id}" aria-pressed="${v === c.id}" title="${c.label}" aria-label="${c.label}" style="background:${c.css}"></button>`).join('');
}
function wireSwatches(inputId, boxId) {
  $(boxId).addEventListener('click', (e) => {
    const b = e.target.closest('button[data-colour]');
    if (!b) return;
    $(inputId).value = b.dataset.colour;
    renderSwatches(inputId, boxId);
    $(inputId).dispatchEvent(new Event('change'));
  });
}

function initArmorFilters() {
  const systems = [...new Set(Object.values(arData.terminals).map((t) => t.sys).filter(Boolean))].sort();
  $('ar-system').innerHTML = '<option value="">All systems</option>' + systems.map((s) => `<option>${esc(s)}</option>`).join('');
  $('ar-slot').innerHTML = '<option value="">All pieces</option>' + Object.entries(AR_SLOTS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  $('ar-class').innerHTML = '<option value="">All weights</option>' + AR_CLASSES.map((c) => `<option>${c}</option>`).join('');
  for (const [id, v] of Object.entries(arPrefs)) {
    const el = $(id);
    if (!el) continue;
    if (typeof v === 'boolean') el.checked = v;
    else if (el.tagName !== 'SELECT' || [...el.options].some((o) => o.value === v)) el.value = v;
  }
  renderSwatches('ar-colour', 'ar-colours');
  renderSwatches('ab-colour', 'ab-colours');
  formatMoneyInput($('ab-budget'));
  fillKitLists();
}

const AR_COLUMNS = [
  { key: 'name', label: 'Piece', value: (x) => x.a.n },
  { key: 'slot', label: 'Slot', value: (x) => Object.keys(AR_SLOTS).indexOf(x.a.p) },
  { key: 'ph', label: 'Protection', num: true, title: 'Less damage from bullets (physical), in %', value: (x) => x.a.r?.ph ?? null },
  { key: 'temp', label: 'Temperature', num: true, title: 'Coldest and hottest it handles', value: (x) => (x.a.t ? x.a.t[1] - x.a.t[0] : null) },
  { key: 'cap', label: 'Storage', num: true, value: (x) => x.a.cap ?? null },
  { key: 'carry', label: 'Carries', num: true, title: 'Spare magazines and grenades', value: (x) => (arMags(x.a) + (x.a.c?.thr || 0)) || null },
  { key: 'price', label: 'Cheapest', num: true, value: (x) => x.buy[0]?.[1] ?? null },
];

// The Armor List in "full sets only" view: one row per set.
const AR_SET_COLUMNS = [
  { key: 'name', label: 'Set', value: (x) => x.set.name },
  { key: 'slot', label: 'Pieces', num: true, value: (x) => x.pieces.length },
  { key: 'ph', label: 'Protection', num: true, title: 'Less damage from bullets (physical), in %', value: (x) => x.set.pieces.core.r?.ph ?? null },
  { key: 'temp', label: 'Temperature', num: true, title: 'Coldest and hottest the whole set handles', value: (x) => (x.t ? x.t[1] - x.t[0] : null) },
  { key: 'cap', label: 'Storage', num: true, value: (x) => x.cap || null },
  { key: 'carry', label: 'Carries', num: true, title: 'Spare magazines and grenades', value: (x) => x.carry || null },
  { key: 'price', label: 'Whole set', num: true, value: (x) => (x.unsold === x.pieces.length ? null : x.cost) },
];
let arSetOnly = null; // a set's key: the list shows only that set's pieces
const arSetView = () => $('ar-view').value === 'sets' && !arSetOnly;
const setPieces = (set) => Object.keys(AR_SLOTS).map((slot) => set.pieces[slot]).filter(Boolean);
// A full set by its key, or else pieces that share a name without making a full set ("partial": no kit built from it).
function arSetByKey(key) {
  if (!arSets) buildSets();
  if (arSetMap.has(key)) return arSetMap.get(key);
  const g = arGroups.get(key);
  if (!g || Object.keys(g).length < 2) return null;
  const name = setPieces({ pieces: g })[0].n.replace(/\s*\b(Core|Arms|Legs|Helmet|Backpack|Torso)\b\s*/i, ' ').replace(/\s+/g, ' ').trim();
  return { key, name, pieces: g, partial: true };
}
const arSetOf = (a) => arSetByKey(abSetKey(a));

function armorSetList() {
  if (!arSets) buildSets();
  const words = $('ar-search').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const cls = $('ar-class').value;
  const colour = $('ar-colour').value;
  const sys = $('ar-system').value;
  const sold = $('ar-sold').checked;
  return arSets.filter((set) => {
    if (cls && set.w !== cls) return false;
    if (colour && set.colour !== colour) return false;
    const hay = `${set.name} ${set.mk || ''} ${set.w || ''}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  }).map((set) => {
    const pieces = setPieces(set);
    const buys = pieces.map((p) => arBuy(p, sys));
    const temps = pieces.map((p) => p.t).filter(Boolean);
    // A shop that sells every piece, the cheapest one.
    const totals = new Map();
    buys.forEach((b) => b.forEach(([tid, price]) => { const t = totals.get(tid) || { n: 0, sum: 0 }; t.n++; t.sum += price; totals.set(tid, t); }));
    let one = null;
    for (const [tid, t] of totals) if (t.n === pieces.length && (!one || t.sum < one.sum)) one = { tid, sum: t.sum };
    return {
      set, pieces, buys, one,
      unsold: buys.filter((b) => !b.length).length,
      cost: buys.reduce((s, b) => s + (b[0]?.[1] || 0), 0),
      t: temps.length ? [Math.max(...temps.map((t) => t[0])), Math.min(...temps.map((t) => t[1]))] : null,
      cap: pieces.reduce((s, p) => s + (p.cap || 0), 0),
      carry: pieces.reduce((s, p) => s + arMags(p) + (p.c?.thr || 0), 0),
    };
  }).filter((x) => !sold || !x.unsold);
}

function armorList() {
  if (arSetOnly) {
    const set = arSetByKey(arSetOnly);
    const sys = $('ar-system').value;
    if (set) return setPieces(set).map((a) => ({ a, buy: arBuy(a, sys), sell: arSell(a, sys) }));
  }
  const words = $('ar-search').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const slot = $('ar-slot').value;
  const cls = $('ar-class').value;
  const colour = $('ar-colour').value;
  const sys = $('ar-system').value;
  const sold = $('ar-sold').checked;
  return arData.armor.map((a) => ({ a, buy: arBuy(a, sys), sell: arSell(a, sys) })).filter(({ a, buy }) => {
    if (slot && a.p !== slot) return false;
    if (cls && a.w !== cls) return false;
    if (colour && colourOf(a.n) !== colour) return false;
    if (sold && !buy.length) return false;
    const hay = `${a.n} ${a.mk || ''} ${a.k || ''} ${AR_SLOTS[a.p]}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

// Page buttons: previous, the first and last pages, the pages around this one, next.
function arPager(pages) {
  if (pages < 2) return '';
  const nums = [...new Set([0, pages - 1, arPage - 2, arPage - 1, arPage, arPage + 1, arPage + 2])].filter((p) => p >= 0 && p < pages).sort((a, b) => a - b);
  const out = [];
  nums.forEach((p, i) => {
    if (i && p - nums[i - 1] > 1) out.push('<span class="muted">…</span>');
    out.push(`<button type="button" data-page="${p}"${p === arPage ? ' class="active" aria-current="page"' : ''}>${p + 1}</button>`);
  });
  return `<nav class="pager" aria-label="Pages">
    <button type="button" data-page="${arPage - 1}"${arPage === 0 ? ' disabled' : ''}>‹ Previous</button>
    ${out.join('')}
    <button type="button" data-page="${arPage + 1}"${arPage >= pages - 1 ? ' disabled' : ''}>Next ›</button>
  </nav>`;
}

// An open piece is as wide as the part of the table you can see, not the whole (wider) table.
const arFitDetail = () => { const w = $('ar-table').parentElement; w.style.setProperty('--ar-w', `${w.clientWidth}px`); };
window.addEventListener('resize', arFitDetail);

function renderArmor() {
  arFitDetail();
  const body = $('ar-table');
  if (!arData) {
    body.innerHTML = `<tr><td class="empty">${arError ? "Couldn't load the armor list. Try again later." : 'Loading armor…'}</td></tr>`;
    $('ar-summary').textContent = '';
    return;
  }
  const sets = arSetView();
  [...$('ar-views').querySelectorAll('button')].forEach((b) => {
    const on = b.dataset.view === (sets ? 'sets' : '');
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on);
  });
  $('ar-slot').disabled = sets;
  const only = arSetOnly && arSetByKey(arSetOnly);
  $('ar-setbar').innerHTML = only ? `<div class="ab-banner ar-setbar"><span>Every piece of this set: <b>${esc(only.name)}</b></span><button type="button" class="ar-back">← Back to the list</button></div>` : '';
  const list = sets ? armorSetList() : armorList();
  const cols = sets ? AR_SET_COLUMNS : AR_COLUMNS;
  const sortBy = arSort || ($('ar-sort-by').value ? { key: $('ar-sort-by').value, dir: $('ar-sort-by').value === 'price' ? 'asc' : 'desc' } : null);
  const nameOf = (x) => (sets ? x.set.name : x.a.n);
  if (sortBy && !only) {
    const col = cols.find((c) => c.key === sortBy.key);
    const dir = sortBy.dir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      const va = col.value(a), vb = col.value(b);
      if (va == null) return 1;
      if (vb == null) return -1;
      return (typeof va === 'string' ? va.localeCompare(vb) : va - vb) * dir || nameOf(a).localeCompare(nameOf(b));
    });
  }
  const pages = Math.max(1, Math.ceil(list.length / AR_SHOWN));
  arPage = Math.min(arPage, pages - 1);
  const from = arPage * AR_SHOWN;
  $('ar-pager-top').innerHTML = $('ar-pager').innerHTML = arPager(pages);
  const what = sets ? `${fmt(list.length)} full set${list.length === 1 ? '' : 's'}` : `${fmt(list.length)} piece${list.length === 1 ? '' : 's'}`;
  $('ar-summary').innerHTML = `${what}${pages > 1 ? ` · showing ${fmt(from + 1)}–${fmt(Math.min(list.length, from + AR_SHOWN))}` : ''} · stats from the game files, shop prices from UEX · updated ${ago((arData.pricesAt || arData.fetchedAt) / 1000)}`;
  if (sets) return renderArmorSets(list.slice(from, from + AR_SHOWN));
  if (!list.length) {
    $('ar-pager-top').innerHTML = $('ar-pager').innerHTML = '';
    body.innerHTML = '<tr><td class="empty">No armor matches. Try fewer words, another filter, or untick "Sold in shops only".</td></tr>';
    return;
  }
  const arrow = (key) => (arSort?.key === key ? (arSort.dir === 'desc' ? ' ▼' : ' ▲') : '');
  const COLS = AR_COLUMNS.length + 1;
  body.innerHTML = `
    <thead><tr>${AR_COLUMNS.map((c) => `<th class="sortable${c.num ? ' num' : ''}${arSort?.key === c.key ? ' sorted' : ''}" data-sort="${c.key}"${c.title ? ` title="${c.title}"` : ''}>${c.label}${arrow(c.key)}</th>`).join('')}<th>Where</th></tr></thead>
    <tbody>${list.slice(from, from + AR_SHOWN).map(({ a, buy, sell }) => {
      const open = arOpen === a.key;
      const best = buy[0];
      const shop = best && arShop(best[0]);
      return `
      <tr class="clickable${open ? ' selected' : ''}" data-armor="${esc(a.key)}">
        <td><div class="ar-name">${arPic(a, 120, 'ar-thumb')}<div><div class="loc">${open ? '▾' : '▸'} ${esc(a.n)} ${favStar('armor', a.key, a.n)}</div><div class="sub">${esc(a.mk || '')}</div></div></div></td>
        <td>${AR_SLOTS[a.p]}${a.w ? `<div class="sub">${esc(a.w)}</div>` : ''}</td>
        <td class="num">${a.r?.ph != null ? `${a.r.ph}%` : '—'}</td>
        <td class="num">${tempText(a.t)}</td>
        <td class="num">${a.cap ? arStorage(a.cap) : '—'}</td>
        <td class="num">${[arMags(a) && `${arMags(a)} mag`, a.c?.thr && `${a.c.thr} gren`].filter(Boolean).join(' · ') || '—'}</td>
        <td class="num">${best ? fmt(best[1]) : '<span class="muted">not sold</span>'}</td>
        <td>${shop ? `<div>${esc(shop.n)}</div><div class="sub">${esc(shop.at)}${buy.length > 1 ? ` · +${buy.length - 1} more` : ''}</div>` : ''}</td>
      </tr>
      ${open ? `<tr class="detail"><td colspan="${COLS}">${armorDetail(a, buy, sell)}</td></tr>` : ''}`;
    }).join('')}</tbody>`;
}

function renderArmorSets(rows) {
  const body = $('ar-table');
  if (!rows.length) {
    $('ar-pager-top').innerHTML = $('ar-pager').innerHTML = '';
    body.innerHTML = '<tr><td class="empty">No full set matches. Try fewer words, another filter, or untick "Sold in shops only".</td></tr>';
    return;
  }
  const arrow = (key) => (arSort?.key === key ? (arSort.dir === 'desc' ? ' ▼' : ' ▲') : '');
  body.innerHTML = `
    <thead><tr>${AR_SET_COLUMNS.map((c) => `<th class="sortable${c.num ? ' num' : ''}${arSort?.key === c.key ? ' sorted' : ''}" data-sort="${c.key}"${c.title ? ` title="${c.title}"` : ''}>${c.label}${arrow(c.key)}</th>`).join('')}<th>Where</th></tr></thead>
    <tbody>${rows.map((x) => {
      const s = x.set;
      const open = arOpen === `set:${s.key}`;
      const shop = x.one && arShop(x.one.tid);
      return `
      <tr class="clickable${open ? ' selected' : ''}" data-armorset="${esc(s.key)}">
        <td><div class="ar-name">${arPic(s.pieces.core, 120, 'ar-thumb')}<div><div class="loc">${open ? '▾' : '▸'} ${esc(s.name)} ${favStar('armorset', s.key, s.name)}</div><div class="sub">${esc([s.w, s.mk].filter(Boolean).join(' · '))}</div></div></div></td>
        <td><div class="ab-set-pieces">${x.pieces.map((a) => arPic(a, 120, 'ar-thumb')).join('')}</div></td>
        <td class="num">${s.pieces.core.r?.ph != null ? `${s.pieces.core.r.ph}%` : '—'}</td>
        <td class="num">${tempText(x.t)}</td>
        <td class="num">${x.cap ? arStorage(x.cap) : '—'}</td>
        <td class="num">${x.carry || '—'}</td>
        <td class="num">${x.unsold === x.pieces.length ? '<span class="muted">not sold</span>' : `${fmt(x.cost)}${x.unsold ? `<div class="sub">${x.unsold} not sold</div>` : ''}`}</td>
        <td>${shop ? `<div>${esc(shop.n)}</div><div class="sub">sells every piece · ${fmt(x.one.sum)}</div>` : x.unsold ? arSetWhere(x.pieces) : '<span class="sub">several shops</span>'}</td>
      </tr>
      ${open ? `<tr class="detail"><td colspan="${AR_SET_COLUMNS.length + 1}">${armorSetDetail(x)}</td></tr>` : ''}`;
    }).join('')}</tbody>`;
}

// An open set: each piece with its price, and buttons to see the pieces or build a kit from the set.
function armorSetDetail(x) {
  const key = esc(x.set.key);
  return `<div class="ar-wrap"><table class="inner"><thead><tr><th>Piece</th><th class="num">Protection</th><th class="num">Temperature</th><th class="num">Cheapest</th><th>Where</th><th></th></tr></thead>
    <tbody>${x.pieces.map((a, i) => {
      const best = x.buys[i][0];
      const shop = best && arShop(best[0]);
      return `<tr><td><div class="ar-name">${arPic(a, 120, 'ar-thumb')}<div><div class="loc">${esc(a.n)}</div><div class="sub">${AR_SLOTS[a.p]}</div></div></div></td>
        <td class="num">${a.r?.ph != null ? `${a.r.ph}%` : '—'}</td><td class="num">${tempText(a.t)}</td>
        <td class="num">${best ? fmt(best[1]) : '<span class="muted">not sold</span>'}</td>
        <td>${shop ? `<div>${esc(shop.n)}</div><div class="sub">${esc(shop.at)}</div>` : ''}</td>
        <td><button type="button" class="ar-goto" data-set="${key}" data-piece="${esc(a.key)}">Details</button></td></tr>`;
    }).join('')}</tbody></table>
    <div class="lo-actions">
      <button type="button" class="primary ar-build-set" data-set="${key}">Build my armour with this set</button>
      <button type="button" class="ar-show-set" data-set="${key}">Show these pieces in the list</button>
    </div>${arSetHow(x.pieces)}</div>`;
}

// In a piece's details: the other pieces of its set.
function arSetBlock(a) {
  const set = arSetOf(a);
  if (!set) return '<h3>Items from the same set</h3><p class="sub">This piece isn\'t part of a set: no other piece has the same name.</p>';
  const key = esc(set.key);
  const sys = $('ar-system').value;
  const pieces = setPieces(set);
  const total = pieces.reduce((s, p) => s + (arBuy(p, sys)[0]?.[1] || 0), 0);
  return `<h3>Items from the same set (${pieces.length}) <span class="sub">· ${esc(set.name)}</span></h3>
    <table class="inner ar-set-table"><thead><tr><th>Piece</th><th class="num">Protection</th><th class="num">Cheapest</th></tr></thead>
    <tbody>${pieces.map((p) => {
      const best = arBuy(p, sys)[0];
      const me = p === a;
      return `<tr class="${me ? 'top' : 'ar-goto clickable'}" data-set="${key}" data-piece="${esc(p.key)}"${me ? ' aria-current="true"' : ' title="Open this piece"'}>
        <td><div class="ar-name">${arPic(p, 120, 'ar-thumb')}<div><div class="loc">${esc(p.n)}</div><div class="sub">${AR_SLOTS[p.p]}${me ? ' · this piece' : ''}</div></div></div></td>
        <td class="num">${p.r?.ph != null ? `${p.r.ph}%` : '—'}</td>
        <td class="num">${best ? fmt(best[1]) : '<span class="muted">not sold</span>'}</td></tr>`;
    }).join('')}
    ${total ? `<tr><td><b>Whole set</b></td><td></td><td class="num"><b>${fmt(total)}</b></td></tr>` : ''}</tbody></table>
    <div class="lo-actions">
      ${arSetOnly === set.key ? '' : `<button type="button" class="ar-show-set" data-set="${key}">Show the whole set</button>`}
      ${set.partial ? '' : `<button type="button" class="primary ar-build-set" data-set="${key}">Build my armour with this set</button>`}
    </div>`;
}

// Opens "Build my armour" with this set (including armour you can't buy, or other systems, if the set needs it).
function arBuildWithSet(key) {
  if (!arSets) buildSets();
  const set = arSetMap.get(key);
  if (!set) return;
  if (!setOption(set, setChoices())) { $('ab-loot').checked = true; fillKitLists(); }
  if (!setOption(set, setChoices())) $('kit-system').value = '';
  saveArmorPrefs();
  location.hash = '#/armor/kit';
  setTimeout(() => useSet(key), 50);
}

function arShopTable(list, label) {
  if (!list.length) return '<p class="sub">None reported.</p>';
  return `<table class="inner"><thead><tr><th>Shop</th><th>System</th><th class="num">${label}</th><th>Reported</th></tr></thead>
    <tbody>${list.map(([tid, price, at], i) => {
      const s = arShop(tid);
      return `<tr class="${i === 0 ? 'top' : ''}"><td><div class="loc">${esc(s.n)}</div><div class="sub">${esc(s.at)}</div></td><td>${esc(s.sys || '')}</td><td class="num">${fmt(price)}</td><td class="${ageClass(at)}">${ago(at)}</td></tr>`;
    }).join('')}</tbody></table>`;
}

function arCarryText(c) {
  const parts = [
    c.pri && `${c.pri} primary weapon${c.pri > 1 ? 's' : ''}`, c.sec && `${c.sec} secondary weapon${c.sec > 1 ? 's' : ''}`,
    c.side && `${c.side} sidearm${c.side > 1 ? 's' : ''}`, c.mag && `${c.mag} spare magazine${c.mag > 1 ? 's' : ''}`,
    c.thr && `${c.thr} grenade${c.thr > 1 ? 's' : ''}`, c.util && `${c.util} gadget${c.util > 1 ? 's' : ''}`,
    c.med && `${c.med} medpen or consumable${c.med > 1 ? 's' : ''}`,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : '—';
}

function armorDetail(a, buy, sell) {
  const { pros, cons } = armorProsCons(a);
  const res = a.r ? Object.entries(DAMAGE).filter(([k]) => a.r[k] != null).map(([k, label]) =>
    `<div class="fd-bar"><div class="fd-bar-head"><span>${label}</span><span class="muted">${a.r[k]}% less</span></div><div class="bar"><span style="width:${Math.max(2, Math.min(100, a.r[k]))}%"></span></div></div>`).join('') : '<p class="sub">No damage data.</p>';
  const facts = [
    ['Kind', esc(a.k || AR_SLOTS[a.p])],
    ['Temperature', tempText(a.t)],
    ['Radiation', a.rad ? `${fmt(a.rad[0])} REM, clears ${fmt1(a.rad[1])} REM/s` : '—'],
    ['Storage', arStorage(a.cap)],
    ['Carries', arCarryText(a.c || {})],
    a.core && ['Fits on', `${esc(a.core)} cores`],
    ['Signature', a.sig ? `EM ${fmt(a.sig.em)}${a.sig.ir ? ` · IR ${fmt(a.sig.ir)}` : ''}` : '—'],
    a.g && ['G-force tolerance', `${a.g > 0 ? '+' : ''}${a.g}%`],
    ['Mass', a.m != null ? `${fmt1(a.m)} kg` : '—'],
    ['Rarity', [a.rar, a.loot && 'lootable', a.craft && 'craftable'].filter(Boolean).map(esc).join(' · ') || '—'],
  ].filter(Boolean);
  const inKit = kit[a.p] === a.n;
  const big = arImg(a, 640);
  return `<div class="ar-wrap"><div class="ar-detail${big ? ' has-pic' : ''}">
    ${big ? `<a class="ar-photo" href="${esc(big)}" target="_blank" rel="noopener" title="Open the picture"><img src="${esc(arImg(a, 320))}" alt="${esc(a.n)}" loading="lazy" onerror="this.closest('.ar-photo').remove()"></a>` : ''}
    <div class="ar-verdict">
      ${pros.length ? `<h3>Good for</h3><ul class="ar-pros">${pros.map((p) => `<li>${p}</li>`).join('')}</ul>` : ''}
      ${cons.length ? `<h3>Downsides</h3><ul class="ar-cons">${cons.map((p) => `<li>${p}</li>`).join('')}</ul>` : ''}
      <div class="lo-actions">
        <button type="button" class="ar-add" data-slot="${a.p}" data-name="${esc(a.n)}"${inKit ? ' disabled' : ''}>${inKit ? 'In your kit ✓' : 'Add to my kit'}</button>
        <a href="https://api.star-citizen.wiki/items/${encodeURIComponent(a.id)}" target="_blank" rel="noopener">Star Citizen Wiki ↗</a>
      </div>
    </div>
    <div><h3>Damage taken</h3>${res}</div>
    <div><h3>Stats</h3><dl class="ar-facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></div>
  </div>
  <div class="explorer">
    <div><h3>Where to buy (${buy.length}) <span class="sub">· aUEC</span></h3>${arShopTable(buy, 'Price')}${arHowToGet(a)}</div>
    <div>${arSetBlock(a)}</div>
  </div></div>`;
}

// One mission: its name, who gives it, the systems, and whether it's illegal.
function arMissionLine(m) {
  return `<li><b data-no-i18n>${esc(m.t)}</b>${m.g ? ` <span class="sub">· <span data-no-i18n>${esc(m.g)}</span></span>` : ''}${m.sys?.length ? ` <span class="sub">· ${m.sys.map(esc).join(', ')}</span>` : ''}${m.il ? ' <span class="badge bad">Illegal</span>' : ''}${m.r ? ` <span class="sub">· pays ${fmt(m.r)} aUEC</span>` : ''}</li>`;
}
const arMissionList = (ids) => {
  const ms = (ids || []).map((i) => arData.missions?.[i]).filter(Boolean);
  const shown = ms.slice(0, 8);
  return `<ul class="ar-missions">${shown.map(arMissionLine).join('')}${ms.length > shown.length ? `<li class="sub">+${ms.length - shown.length} more</li>` : ''}</ul>`;
};
// Ingredient amount: SCU of a resource, or a number of items.
const arAmount = ([name, q, unit]) => `<span data-no-i18n>${esc(name)}</span>${q == null ? '' : ` <span class="sub" data-no-i18n>${unit === 'SCU' ? `${fmt1(q, 3)} SCU` : `× ${fmt(q)}`}</span>`}`;

// How to get the piece other than buying it: the crafting recipe, the missions that give it, and loot.
function arHowToGet(a) {
  const parts = [];
  if (a.rc) {
    const rc = a.rc;
    parts.push(`<div class="ar-how"><h4>Craft it</h4>
      <p class="sub"><span>Use a crafting station.</span>${rc.t ? ` <span>Time:</span> <b data-no-i18n>${esc(rc.t.replace(/(\d+) hours?/, '$1 h').replace(/(\d+) minutes?/, '$1 min').replace(/(\d+) seconds?/, '$1 s'))}</b>` : ''}</p>
      <p class="sub">You need:</p>
      <ul class="ar-recipe">${rc.i.map((x) => `<li>${arAmount(x)}</li>`).join('')}</ul>
      ${arBlueprintHow(a)}
    </div>`);
  }
  if (a.rw?.length) parts.push(`<div class="ar-how"><h4>Mission reward</h4><p class="sub">These missions give you the piece itself:</p>${arMissionList(a.rw)}</div>`);
  if (a.loot) {
    const places = arLootList(a);
    parts.push(`<div class="ar-how"><h4>Loot</h4>${places ? places + arLootCredit() : '<p class="sub">It can be looted in crates and lockers, from enemies, in bunkers and in derelict ships. The game files don\'t say exactly where.</p>'}</div>`);
  }
  return parts.length ? `<h3 class="ar-how-title">How to get it</h3>${parts.join('')}` : '';
}

// ---------- Loot places, from the sc-craft.tools map (PTU test build) ----------

// The kinds of place a piece can be looted in, how rare it is there, and the named places of each kind.
function arLootList(a) {
  const found = (a.lt || []).map(([i, rar]) => ({ pl: arData.ltv?.places?.[i], rar })).filter((x) => x.pl);
  if (!found.length) return '';
  return `<p class="sub">In the PTU test build, it can be looted in:</p>
    <ul class="ar-missions ar-loot">${found.map(({ pl, rar }) => `<li><b>${esc(pl.t)}</b>${rar ? ` <span class="badge">${esc(rar)}</span>` : ''}${pl.p?.length ? `<div class="sub" data-no-i18n>${pl.p.map(esc).join('; ')}</div>` : ''}</li>`).join('')}</ul>`;
}
const arLootCredit = () => `<p class="sub ar-src"><span>Loot places from</span> <a href="https://sc-craft.tools/map" target="_blank" rel="noopener">sc-craft.tools ↗</a> <span data-no-i18n>(${esc((arData.ltv?.version || '').replace(/^PTU-([\d.]+)-.*$/, 'PTU $1'))})</span></p>`;

// ---------- Blueprints: which missions give them, from sc-craft.tools ----------

const AR_CT_CREDIT = '<p class="sub ar-src"><span>Blueprint missions from</span> <a href="https://sc-craft.tools" target="_blank" rel="noopener">sc-craft.tools ↗</a></p>';
const arBpMissions = (ids) => (ids || []).map((i) => arData.ct?.missions?.[i]).filter(Boolean)
  .sort((x, y) => (x.il || 0) - (y.il || 0) || (x.sv || 0) - (y.sv || 0) || x.t.localeCompare(y.t));

// One mission: who offers it, where, the standing you need, and where it sends you.
function arBpMissionLine(m) {
  const kinds = (m.ak || []).map((k) => `<span>${esc(k)}</span>`).join(', ');
  const places = m.at?.length
    ? `<span data-no-i18n>${m.at.map(esc).join('; ')}</span>${m.atn > m.at.length ? ` <span>+${m.atn - m.at.length} more</span>` : ''}`
    : kinds;
  return `<li><b data-no-i18n>${esc(m.t)}</b>${m.g ? ` <span class="sub">· <span data-no-i18n>${esc(m.g)}</span></span>` : ''}${m.k ? ` <span class="sub">· <span data-no-i18n>${esc(m.k)}</span></span>` : ''}${m.il ? ' <span class="badge bad">Illegal</span>' : ''}${m.ch ? ` <span class="badge warn">${m.ch}% chance</span>` : ''}
    ${m.o?.length ? `<div class="sub"><span>Offered in:</span> <span data-no-i18n>${m.o.map(esc).join('; ')}</span></div>` : ''}
    ${m.st ? `<div class="sub"><span>Standing needed:</span> <b data-no-i18n>${esc(m.st)}</b></div>` : ''}
    ${places ? `<div class="sub"><span>Takes you to:</span> ${places}</div>` : ''}</li>`;
}
// The easiest missions first; past the first few, the rest open on demand.
function arBpMissionList(ids) {
  const ms = arBpMissions(ids);
  const first = ms.slice(0, 4);
  const rest = ms.slice(4);
  return `<ul class="ar-missions ar-bp">${first.map(arBpMissionLine).join('')}</ul>
    ${rest.length ? `<details class="ar-more"><summary>Show ${rest.length} more missions</summary><ul class="ar-missions ar-bp">${rest.map(arBpMissionLine).join('')}</ul></details>` : ''}`;
}

// Where the blueprint comes from: sc-craft.tools first (missions, places, standing), else the wiki's mission list.
function arBlueprintHow(a) {
  const bp = a.bp || {};
  if (bp.d || a.rc?.d) return '<p class="sub">You have this blueprint from the start.</p>';
  if (bp.m?.length) return `<p class="sub">First get the blueprint: completing one of these missions can give it.</p>${arBpMissionList(bp.m)}${AR_CT_CREDIT}`;
  if (bp.ev?.length) return `<p class="sub">First get the blueprint: an event gives it.</p><ul class="ar-missions">${bp.ev.map((e) => `<li><b data-no-i18n>${esc(e)}</b></li>`).join('')}</ul>${AR_CT_CREDIT}`;
  if (bp.no) return `<p class="sub">No mission or event gives this blueprint in the current game, so you can't craft it for now.</p>${AR_CT_CREDIT}`;
  if (a.rc?.m?.length) return `<p class="sub">First get the blueprint: these missions can give it.</p>${arMissionList(a.rc.m)}`;
  return '<p class="sub">First get the blueprint. The game data doesn\'t say which mission gives it.</p>';
}

// How a piece no shop sells can be had, as one key, so pieces of a set that are got the same way are listed together.
function arWayKey(a) {
  const bp = a.bp || {};
  const loot = a.loot ? `+loot${JSON.stringify(a.lt || [])}` : '';
  if (bp.m?.length) return `m:${bp.m.join(',')}${loot}`;
  if (bp.ev?.length) return `ev:${bp.ev.join(',')}${loot}`;
  if (bp.d || a.rc?.d) return `d${loot}`;
  if (a.rc?.m?.length && !bp.no) return `w:${a.rc.m.join(',')}${loot}`;
  if (a.rw?.length) return `rw:${a.rw.join(',')}${loot}`;
  return a.loot ? `loot${JSON.stringify(a.lt || [])}` : 'none';
}
function arWayHtml(a) {
  const bp = a.bp || {};
  const lootToo = a.loot ? `<p class="sub">It can also be looted.</p>${arLootList(a)}` : '';
  if (bp.m?.length) return `<p class="sub">Craft it. First get the blueprint: completing one of these missions can give it.</p>${arBpMissionList(bp.m)}${lootToo}`;
  if (bp.ev?.length) return `<p class="sub">Craft it. First get the blueprint: an event gives it.</p><ul class="ar-missions">${bp.ev.map((e) => `<li><b data-no-i18n>${esc(e)}</b></li>`).join('')}</ul>${lootToo}`;
  if (bp.d || a.rc?.d) return `<p class="sub">Craft it: you have this blueprint from the start.</p>${lootToo}`;
  if (a.rc?.m?.length && !bp.no) return `<p class="sub">Craft it. First get the blueprint: these missions can give it.</p>${arMissionList(a.rc.m)}${lootToo}`;
  if (a.rw?.length) return `<p class="sub">These missions give you the piece itself:</p>${arMissionList(a.rw)}${lootToo}`;
  if (a.loot) return `${arLootList(a) || '<p class="sub">Loot only: it can be looted in crates and lockers, from enemies, in bunkers and in derelict ships.</p>'}${bp.no ? '<p class="sub">Its blueprint exists, but nothing gives it in the current game.</p>' : ''}`;
  return `<p class="sub">No shop sells it, and no mission, event or loot is known to give it.</p>${bp.no ? '<p class="sub">Its blueprint exists, but nothing gives it in the current game.</p>' : ''}`;
}
// In an open set: how to get each piece no shop sells, pieces got the same way together.
function arSetHow(pieces) {
  const unsold = pieces.filter((a) => !a.b?.length);
  if (!unsold.length) return '';
  const groups = new Map();
  for (const a of unsold) {
    const k = arWayKey(a);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(a);
  }
  const usesCt = unsold.some((a) => a.bp?.m || a.bp?.ev || a.bp?.no);
  return `<h3 class="ar-how-title">How to get the pieces no shop sells</h3>
    ${[...groups.values()].map((list) => `<div class="ar-how"><h4>${list.map((a) => `<span>${AR_SLOTS[a.p]}</span>`).join(', ')}</h4>${arWayHtml(list[0])}</div>`).join('')}
    ${usesCt ? AR_CT_CREDIT : ''}${unsold.some((a) => a.lt?.length) ? arLootCredit() : ''}`;
}
// The set list's "Where" for a set with pieces no shop sells: the ways to get them (craft, loot, mission reward).
function arSetWhere(pieces) {
  const unsold = pieces.filter((a) => !a.b?.length);
  const craft = (a) => a.bp?.m || a.bp?.ev || a.bp?.d || a.rc?.d || (a.rc?.m?.length && !a.bp?.no);
  const ways = [];
  if (unsold.some(craft)) ways.push(unsold.every((a) => a.bp?.m) ? 'craft: blueprint from missions' : 'craft');
  if (unsold.some((a) => a.loot)) ways.push('loot');
  if (unsold.some((a) => a.rw?.length)) ways.push('mission reward');
  if (!ways.length) return '<span class="sub">no known way in game</span>';
  const some = !unsold.every((a) => craft(a) || a.loot || a.rw?.length);
  return `<span class="sub">${ways.join(' · ')}</span>${some ? '<div class="sub">some pieces: no known way</div>' : ''}`;
}

// ---------- Mission Blueprints: every mission that gives armour blueprints, and what it gives ----------

let bmIndex = null;  // mission index (in arData.ct.missions) -> the pieces whose blueprint it gives
let bmShown = 20;
function bmBuild() {
  bmIndex = new Map();
  for (const a of arData.armor) {
    for (const i of a.bp?.m || []) {
      if (!bmIndex.has(i)) bmIndex.set(i, []);
      bmIndex.get(i).push(a);
    }
  }
}
// "Pyro: Bloom, Monox" -> "Pyro"
const bmSys = (x) => String(x).split(':')[0].trim();

function bmInitFilters() {
  const ms = [...bmIndex.keys()].map((i) => arData.ct.missions[i]).filter(Boolean);
  const givers = [...new Set(ms.map((m) => m.g).filter(Boolean))].sort();
  const systems = [...new Set(ms.flatMap((m) => (m.o || []).map(bmSys)))].sort();
  const keep = (id) => $(id).value;
  const g = keep('bm-giver'), s = keep('bm-system');
  $('bm-giver').innerHTML = '<option value="">Everyone</option>' + givers.map((x) => `<option>${esc(x)}</option>`).join('');
  $('bm-system').innerHTML = '<option value="">All systems</option>' + systems.map((x) => `<option>${esc(x)}</option>`).join('');
  $('bm-class').innerHTML = '<option value="">All weights</option>' + AR_CLASSES.map((c) => `<option>${c}</option>`).join('');
  for (const [id, v] of [['bm-giver', g || arPrefs['bm-giver']], ['bm-system', s || arPrefs['bm-system']], ['bm-class', arPrefs['bm-class']]]) {
    if (v && [...$(id).options].some((o) => o.value === v)) $(id).value = v;
  }
}

function renderBpMissions() {
  const box = $('bm-list');
  if (!arData) { box.innerHTML = `<p class="empty">${arError ? "Couldn't load the armor list. Try again later." : 'Loading armor…'}</p>`; return; }
  if (!arData.ct?.missions?.length) { box.innerHTML = '<p class="empty">No mission data yet.</p>'; $('bm-summary').textContent = ''; return; }
  if (!bmIndex) { bmBuild(); bmInitFilters(); }
  if (!arSets) buildSets();
  const words = $('bm-search').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const giver = $('bm-giver').value, system = $('bm-system').value, cls = $('bm-class').value;
  const legal = $('bm-legal').checked, sort = $('bm-sort').value;

  const cards = [];
  for (const [i, all] of bmIndex) {
    const m = arData.ct.missions[i];
    if (!m || (giver && m.g !== giver) || (system && !(m.o || []).some((x) => bmSys(x) === system)) || (legal && m.il)) continue;
    let pieces = cls ? all.filter((a) => (a.w === 'Super heavy' ? 'Heavy' : a.w) === cls || a.w === cls) : all;
    const missionText = `${m.t} ${m.g || ''} ${m.k || ''}`.toLowerCase();
    if (words.length && !words.every((w) => missionText.includes(w))) {
      pieces = pieces.filter((a) => words.every((w) => `${a.n} ${a.mk || ''}`.toLowerCase().includes(w)));
    }
    if (!pieces.length) continue;
    cards.push({ i, m, pieces });
  }
  const by = {
    easy: (x, y) => (x.m.il || 0) - (y.m.il || 0) || (x.m.sv || 0) - (y.m.sv || 0) || y.pieces.length - x.pieces.length,
    most: (x, y) => y.pieces.length - x.pieces.length || (x.m.sv || 0) - (y.m.sv || 0),
    name: (x, y) => x.m.t.localeCompare(y.m.t),
  };
  cards.sort(by[sort] || by.easy);
  const total = new Set(cards.flatMap((c) => c.pieces.map((a) => a.key))).size;
  $('bm-summary').textContent = `${fmt(cards.length)} missions · blueprints for ${fmt(total)} armour pieces`;
  if (!cards.length) { box.innerHTML = '<p class="empty">No mission matches. Try fewer words or another filter.</p>'; return; }

  box.innerHTML = `<div class="bm-grid">${cards.slice(0, bmShown).map(bmCard).join('')}</div>
    ${cards.length > bmShown ? `<div class="form" style="margin-top:12px"><button id="bm-more" type="button">Show more missions (${cards.length - bmShown} left)</button></div>` : ''}
    ${AR_CT_CREDIT}`;
}

// One mission: who offers it, where, what you need, and the armour blueprints it can give, by set.
function bmCard({ m, pieces }) {
  const groups = new Map();
  for (const a of pieces) {
    const set = arSetOf(a);
    const k = set ? set.key : `piece:${a.key}`;
    if (!groups.has(k)) groups.set(k, { set, list: [] });
    groups.get(k).list.push(a);
  }
  const order = Object.keys(AR_SLOTS);
  const sets = [...groups.values()].map((g) => ({ ...g, list: g.list.sort((x, y) => order.indexOf(x.p) - order.indexOf(y.p)) }))
    .sort((x, y) => y.list.length - x.list.length || (x.set?.name || x.list[0].n).localeCompare(y.set?.name || y.list[0].n));
  const shown = sets.slice(0, 6), rest = sets.slice(6);
  const setHtml = ({ set, list }) => `<div class="bm-set">
      <div class="bm-thumbs">${list.map((a) => `<button type="button" class="bm-piece" data-piece="${esc(a.key)}" data-set="${esc(set?.key || '')}" title="${esc(a.n)}">${arPic(a, 120, 'ar-thumb')}</button>`).join('')}</div>
      <div><div class="loc" data-no-i18n>${esc(set ? set.name : list[0].n)}</div><div class="sub">${list.map((a) => `<span>${AR_SLOTS[a.p]}</span>`).join(', ')}${list[0].w ? ` · <span>${esc(list[0].w)}</span>` : ''}</div></div>
    </div>`;
  return `<div class="bm-card">
    <div class="bm-head"><h3 data-no-i18n>${esc(m.t)}</h3>${m.il ? ' <span class="badge bad">Illegal</span>' : ''}${m.ch ? ` <span class="badge warn">${m.ch}% chance</span>` : ''}</div>
    <div class="sub">${[m.g && `<span data-no-i18n>${esc(m.g)}</span>`, m.k && `<span data-no-i18n>${esc(m.k)}</span>`].filter(Boolean).join(' · ')}</div>
    ${m.o?.length ? `<div class="sub"><span>Offered in:</span> <span data-no-i18n>${m.o.map(esc).join(', ')}</span></div>` : ''}
    ${m.st ? `<div class="sub"><span>Standing needed:</span> <b data-no-i18n>${esc(m.st)}</b></div>` : ''}
    <h4 class="bm-gives">Blueprints it can give (${pieces.length})</h4>
    ${shown.map(setHtml).join('')}
    ${rest.length ? `<details class="ar-more"><summary>Show ${rest.length} more sets</summary>${rest.map(setHtml).join('')}</details>` : ''}
  </div>`;
}

// ---------- Kit builder ----------

function fillKitLists() {
  for (const slot of Object.keys(AR_SLOTS)) {
    const dl = $(`kit-list-${slot}`);
    const names = arData.armor.filter((a) => a.p === slot && ($('ab-loot').checked || a.b?.length)).map((a) => a.n);
    dl.innerHTML = names.map((n) => `<option value="${esc(n)}">`).join('');
    $(`kit-${slot}`).value = kit[slot] || '';
  }
}

function renderKit() {
  const out = $('kit-body');
  if (!arData) {
    out.innerHTML = `<p class="empty">${arError ? "Couldn't load the armor list. Try again later." : 'Loading armor…'}</p>`;
    return;
  }
  const sys = $('kit-system').value;
  const kitBuy = (a) => { const l = arBuy(a, sys); const s = kit._shop && l.find((x) => x[0] === kit._shop); return s ? [s] : l; };
  const pieces = Object.keys(AR_SLOTS).map((slot) => ({ slot, a: kit[slot] ? arData.byKey.get(`${slot}|${kit[slot]}`) : null }));
  for (const { slot } of pieces) $(`kit-${slot}`).classList.toggle('invalid', !!kit[slot] && !arData.byKey.has(`${slot}|${kit[slot]}`));
  const chosen = pieces.filter((p) => p.a);
  if (!chosen.length) {
    out.innerHTML = kit._auto?.none
      ? '<p class="empty">No kit found with these choices. Try another weight, another star system, or untick "Everything from one shop".</p>'
      : '<p class="empty">Choose what the armour is for and your budget, then press "Build my armour".</p>';
    return;
  }

  const rows = pieces.map(({ slot, a }) => {
    if (!a) return `<tr><td>${AR_SLOTS[slot]}</td><td colspan="6" class="muted">—</td></tr>`;
    const best = kitBuy(a)[0];
    const shop = best && arShop(best[0]);
    const why = kit._auto ? abWhy(a) : '';
    return `<tr><td>${AR_SLOTS[slot]}</td><td><div class="ar-name">${arPic(a, 120, 'ar-thumb')}<div><div class="loc">${esc(a.n)}</div><div class="sub">${esc([a.w, a.mk].filter(Boolean).join(' · '))}</div>${why ? `<div class="sub good">${why}</div>` : ''}</div></div></td>
      <td class="num">${a.r?.ph != null ? `${a.r.ph}%` : '—'}</td><td class="num">${a.r?.en != null ? `${a.r.en}%` : '—'}</td>
      <td class="num">${tempText(a.t)}</td><td class="num">${a.cap ? arStorage(a.cap) : '—'}</td>
      <td class="num">${best ? `${fmt(best[1])}<div class="sub">${esc(shop.n)}</div>` : `<span class="muted">${a.b?.length ? `not sold${sys ? ` in ${esc(sys)}` : ''}` : a.loot ? 'Loot or reward' : 'Not sold in shops'}</span>`}</td></tr>`;
  }).join('');

  const total = chosen.reduce((s, { a }) => s + (kitBuy(a)[0]?.[1] || 0), 0);
  const unpriced = chosen.filter(({ a }) => !kitBuy(a).length).length;
  const cap = chosen.reduce((s, { a }) => s + (a.cap || 0), 0);
  const mass = chosen.reduce((s, { a }) => s + (a.m || 0), 0);
  const magsTotal = chosen.reduce((s, { a }) => s + arMags(a), 0);
  const thr = chosen.reduce((s, { a }) => s + (a.c?.thr || 0), 0);
  const temps = chosen.map(({ a }) => a.t).filter(Boolean);
  const coldest = temps.length ? Math.max(...temps.map((t) => t[0])) : null;
  const hottest = temps.length ? Math.min(...temps.map((t) => t[1])) : null;
  const weakest = (i) => chosen.filter(({ a }) => a.t && a.t[i] === (i ? hottest : coldest)).map(({ a }) => AR_SLOTS[a.p]);

  // Protection on each part of the body: the armour piece, or the undersuit where there's none.
  const under = pieces.find((p) => p.slot === 'undersuit').a;
  const body = [['Head', 'helmet'], ['Torso', 'core'], ['Arms', 'arms'], ['Legs', 'legs']].map(([part, slot]) => {
    const a = pieces.find((p) => p.slot === slot).a || under;
    return `<div class="fd-bar"><div class="fd-bar-head"><span>${part}</span><span class="muted">${a?.r ? `${a.r.ph}% less from bullets · ${a.r.en}% from energy` : 'no protection'}${a && a === under ? ' <span>(undersuit only)</span>' : ''}</span></div><div class="bar"><span style="width:${Math.max(2, a?.r?.ph || 0)}%"></span></div></div>`;
  }).join('');

  // Things to check.
  const notes = [];
  const core = pieces.find((p) => p.slot === 'core').a;
  const pack = pieces.find((p) => p.slot === 'backpack').a;
  if (pack?.core && core) {
    const ok = pack.core === 'All' || (pack.core === 'Heavy' ? /Heavy/.test(core.w || '') : /Medium|Heavy/.test(core.w || ''));
    if (!ok) notes.push(`<span class="bad">${pack.core === 'Heavy' ? 'Your backpack only fits a heavy core.' : 'Your backpack only fits a medium or heavy core.'}</span>`);
  }
  if (!under) notes.push('<span class="warn">No undersuit: you need one (with a helmet) to survive in space.</span>');
  if (!pieces.find((p) => p.slot === 'helmet').a) notes.push('<span class="warn">No helmet: your head is unprotected and you can\'t breathe in space.</span>');
  if (unpriced) notes.push(`<span class="warn">${unpriced} piece${unpriced > 1 ? 's are' : ' is'} not sold${sys ? ` in ${esc(sys)}` : ''}: the total leaves ${unpriced > 1 ? 'them' : 'it'} out.</span>`);

  // Shops that sell every chosen piece.
  const sellable = chosen.filter(({ a }) => arBuy(a, sys).length);
  const oneStop = [];
  if (sellable.length > 1) {
    const counts = new Map();
    for (const { a } of sellable) for (const [tid, p] of arBuy(a, sys)) {
      const c = counts.get(tid) || { n: 0, sum: 0 };
      c.n++; c.sum += p;
      counts.set(tid, c);
    }
    for (const [tid, c] of counts) if (c.n === sellable.length) oneStop.push({ tid, sum: c.sum });
    oneStop.sort((x, y) => x.sum - y.sum);
  }

  const auto = kit._auto;
  const banner = auto && !auto.none ? `<div class="ab-banner${auto.fits ? '' : ' over'}">
      <b>${auto.set ? esc(auto.set) : ''}${auto.set ? ' · ' : ''}${esc(AB_GOALS[auto.goal]?.label || '')}</b>
      <span>${auto.fits ? (auto.budget ? `Built for ${fmt(auto.total)} aUEC, within your ${fmt(auto.budget)} aUEC budget.` : `Built for ${fmt(auto.total)} aUEC.`) : `Nothing fits ${fmt(auto.budget)} aUEC: this is the cheapest kit, ${fmt(auto.total)} aUEC.`}</span>
      ${kit._shop ? `<span>Everything from <b>${esc(arShop(kit._shop).n)}</b> (${esc(arShop(kit._shop).at)}).</span>` : ''}
    </div>` : '';
  out.innerHTML = `
    ${banner}
    <div class="ab-pics">${chosen.map(({ slot, a }) => `<figure>${arImg(a, 320) ? `<img src="${esc(arImg(a, 320))}" alt="" loading="lazy" onerror="this.remove()">` : '<div class="ar-nopic"></div>'}<figcaption><b>${AR_SLOTS[slot]}</b><span>${esc(a.n)}</span></figcaption></figure>`).join('')}</div>
    <div class="summary">
      <div class="card"><div class="label">${kit._shop ? 'Total' : 'Cheapest total'}</div><div class="value">${fmt(total)} <span class="sub">aUEC</span></div><div class="sub">${kit._shop ? `${chosen.length} pieces at one shop` : `${chosen.length} piece${chosen.length > 1 ? 's' : ''}, each at its cheapest shop`}</div></div>
      <div class="card"><div class="label">Storage</div><div class="value">${arStorage(cap)}</div><div class="sub">${magsTotal} spare magazines · ${thr} grenades</div></div>
      <div class="card"><div class="label">Every piece handles</div><div class="value">${temps.length ? `${coldest} to ${hottest} °C` : '—'}</div><div class="sub">${temps.length && new Set([...weakest(0), ...weakest(1)]).size < chosen.filter(({ a }) => a.t).length ? `Limited by: ${[...new Set([...weakest(0), ...weakest(1)])].map((n) => `<span>${n}</span>`).join(', ')}` : ''}</div></div>
      <div class="card"><div class="label">Mass</div><div class="value">${fmt1(mass)} <span class="sub">kg</span></div></div>
    </div>
    ${notes.length ? `<ul class="ar-notes">${notes.map((n) => `<li>${n}</li>`).join('')}</ul>` : ''}
    <h3>Protection</h3>${body}
    <div class="table-wrap"><table class="inner"><thead><tr><th>Slot</th><th>Piece</th><th class="num">Bullets</th><th class="num">Energy</th><th class="num">Temperature</th><th class="num">Storage</th><th class="num">Cheapest</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${sellable.length > 1 ? `<h3>Buy it all in one shop</h3>${oneStop.length
      ? `<table class="inner"><thead><tr><th>Shop</th><th>System</th><th class="num">Total there</th></tr></thead><tbody>${oneStop.slice(0, 8).map(({ tid, sum }, i) => { const s = arShop(tid); return `<tr class="${i === 0 ? 'top' : ''}"><td><div class="loc">${esc(s.n)}</div><div class="sub">${esc(s.at)}</div></td><td>${esc(s.sys || '')}</td><td class="num">${fmt(sum)}</td></tr>`; }).join('')}</tbody></table>`
      : '<p class="sub">No single shop sells every piece you chose: buy each one at its own shop (shown in the table).</p>'}` : ''}`;
}

// ---------- Auto-build: a full kit for an activity and a budget ----------

// What each activity looks for, and how much each part counts (metrics are compared within each slot, 0–1).
const AB_GOALS = {
  combat: { label: 'Combat and bunkers', why: /protection|magazines|grenades/i, w: { ph: 0.5, en: 0.25, mag: 0.15, cap: 0.1 }, weight: { Heavy: 0.08, Medium: 0.04 } },
  cold: { label: 'Cold places', slots: { undersuit: 1.2 }, why: /cold/i, w: { cold: 0.55, ph: 0.15, cap: 0.15, rad: 0.15 }, weight: { Medium: 0.03, Light: 0.03 } },
  hot: { label: 'Hot places', slots: { undersuit: 1.2 }, why: /heat/i, w: { heat: 0.55, ph: 0.15, cap: 0.15, rad: 0.15 }, weight: { Medium: 0.03, Light: 0.03 } },
  cargo: { label: 'Mining, salvage and hauling', why: /storage|primary weapon/i, w: { cap: 0.5, cold: 0.15, heat: 0.15, ph: 0.2 }, weight: { Light: 0.08, Medium: 0.06 } },
  stealth: { label: 'Stealth', why: /EM signature|Light armour/i, w: { lowem: 0.5, ph: 0.3, cap: 0.2 }, weight: { Light: 0.12, Medium: 0.04 } },
  explore: { label: 'Exploring', slots: { undersuit: 0.9 }, why: /cold|heat|storage/i, w: { cold: 0.25, heat: 0.25, cap: 0.25, ph: 0.15, rad: 0.1 }, weight: { Medium: 0.06, Light: 0.04 } },
};
// How much each slot matters for the whole kit.
const AB_SLOT_WEIGHT = { core: 1, helmet: 0.8, legs: 0.7, arms: 0.6, undersuit: 0.5, backpack: 0.5 };
const AB_ARMOR_SLOTS = ['helmet', 'core', 'arms', 'legs']; // the weight filter applies to these

function abScore(a, goal) {
  let s = 0;
  for (const [m, w] of Object.entries(goal.w)) {
    const r = m === 'lowem' ? arRank(a, 'em') : arRank(a, m);
    s += w * (r == null ? 0.4 : m === 'lowem' ? 1 - r : r);
  }
  return s + (goal.weight[a.w] || 0);
}

// Does this backpack fit on this core?
const abFits = (pack, core) => !pack?.core || pack.core === 'All' || !core
  || (pack.core === 'Heavy' ? /Heavy/.test(core.w || '') : /Medium|Heavy/.test(core.w || ''));

// Same set (for example "ADP Core Aqua" and "ADP Arms Aqua"): a small bonus so the kit matches when it costs nothing.
const abSetKey = (a) => a.n.replace(/\b(Core|Arms|Legs|Helmet|Backpack|Undersuit|Torso)\b/gi, '').replace(/\s+/g, ' ').trim().toLowerCase();

// Best kit for the goal, within the budget, buying in the given shops (a price function per piece).
function abBuild(goal, weightPick, budget, priceOf) {
  const abColour = $('ab-colour').value;
  const cands = {};
  for (const slot of Object.keys(AR_SLOTS)) {
    cands[slot] = arData.armor.filter((a) => {
      if (a.p !== slot) return false;
      if (AB_ARMOR_SLOTS.includes(slot) && weightPick && (a.w === 'Super heavy' ? 'Heavy' : a.w) !== weightPick && !(slot === 'helmet' && a.w === 'Flight' && weightPick === 'Light')) return false;
      return priceOf(a) != null;
    }).map((a) => ({ a, p: priceOf(a), s: abScoreOf(a, goal) * (goal.slots?.[slot] ?? AB_SLOT_WEIGHT[slot]) - (a.b?.length ? 0 : 0.15) + (abColour && colourOf(a.n) === abColour ? 0.12 : 0) }));
    // The backpack can be left out.
    if (slot === 'backpack') cands[slot].push({ a: null, p: 0, s: 0 });
  }
  for (const slot of ['helmet', 'core', 'arms', 'legs', 'undersuit']) if (!cands[slot].length) return null;

  const best = (slot, pick, maxPrice = Infinity) => {
    let top = null;
    for (const c of cands[slot]) {
      if (c.p > maxPrice) continue;
      if (slot === 'backpack' && c.a && !abFits(c.a, pick.core?.a)) continue;
      const bonus = c.a && pick.core?.a && slot !== 'core' && abSetKey(c.a) === abSetKey(pick.core.a) ? 0.03 : 0;
      const v = c.s + bonus;
      if (!top || v > top.v + 1e-9 || (Math.abs(v - top.v) < 1e-9 && c.p < top.c.p)) top = { c, v };
    }
    return top?.c || null;
  };

  // Start with the best piece for each slot, then trade down where it loses the least for each aUEC saved.
  const pick = {};
  pick.core = best('core', pick);
  for (const slot of ['helmet', 'arms', 'legs', 'undersuit', 'backpack']) pick[slot] = best(slot, pick);
  const total = () => Object.values(pick).reduce((s, c) => s + (c?.p || 0), 0);
  let guard = 0;
  while (budget && total() > budget && guard++ < 400) {
    let swap = null;
    for (const slot of Object.keys(pick)) {
      const cur = pick[slot];
      for (const c of cands[slot]) {
        if (c.p >= cur.p) continue;
        if (slot === 'backpack' && c.a && !abFits(c.a, pick.core.a)) continue;
        if (slot === 'core' && pick.backpack.a && !abFits(pick.backpack.a, c.a)) continue;
        const loss = (cur.s - c.s) / (cur.p - c.p);
        if (!swap || loss < swap.loss) swap = { slot, c, loss };
      }
    }
    if (!swap) break;
    pick[swap.slot] = swap.c;
  }
  // Trading down can overshoot: spend what's left on the upgrades that add the most.
  guard = 0;
  while (budget && total() <= budget && guard++ < 400) {
    const left = budget - total();
    let up = null;
    for (const slot of Object.keys(pick)) {
      const cur = pick[slot];
      for (const c of cands[slot]) {
        if (c.s <= cur.s + 1e-9 || c.p - cur.p > left) continue;
        if (slot === 'backpack' && c.a && !abFits(c.a, pick.core.a)) continue;
        if (slot === 'core' && pick.backpack?.a && !abFits(pick.backpack.a, c.a)) continue;
        const gain = c.s - cur.s;
        if (!up || gain > up.gain || (gain === up.gain && c.p < up.c.p)) up = { slot, c, gain };
      }
    }
    if (!up) break;
    pick[up.slot] = up.c;
  }
  const sum = total();
  return { pick, total: sum, score: Object.values(pick).reduce((s, c) => s + (c?.s || 0), 0), fits: !budget || sum <= budget };
}

function autoBuild() {
  if (!arData) return;
  const goal = AB_GOALS[$('ab-for').value] || AB_GOALS.combat;
  const weightPick = $('ab-weight').value;
  const budget = num($('ab-budget'));
  const sys = $('kit-system').value;
  const loot = $('ab-loot').checked;
  let result = null;
  if ($('ab-one').checked) {
    // Try every shop on its own and keep the best kit that fits.
    const shops = new Set();
    for (const a of arData.armor) for (const [tid] of arBuy(a, sys)) shops.add(tid);
    for (const tid of shops) {
      const r = abBuild(goal, weightPick, budget, (a) => (a.b || []).find((x) => x[0] === tid)?.[1] ?? (loot && !a.b?.length ? 0 : null));
      if (!r) continue;
      r.shop = tid;
      if (!result || (r.fits && !result.fits) || (r.fits === result.fits && (r.fits ? r.score > result.score : r.total < result.total))) result = r;
    }
  } else {
    result = abBuild(goal, weightPick, budget, abPriceFn(sys, loot));
  }
  if (!result) {
    kit = { _auto: { none: true } };
  } else {
    kit = { _auto: { goal: $('ab-for').value, budget, total: result.total, fits: result.fits } };
    if (result.shop) kit._shop = result.shop;
    for (const [slot, c] of Object.entries(result.pick)) if (c?.a) kit[slot] = c.a.n;
  }
  saveKit();
  fillKitLists();
  renderKit();
  $('kit-body').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// One line on why the auto-build picked each piece: its best point for the activity.
function abWhy(a) {
  const { pros } = armorProsCons(a);
  const re = AB_GOALS[kit._auto?.goal]?.why;
  return (re && pros.find((p) => re.test(p))) || pros[0] || '';
}

// ---------- Armour sets: pick a whole set by its picture ----------

let arSets = null;      // [{ key, name, pieces: { core, arms, legs, helmet?, backpack? }, w, mk }]
let arSetMap = new Map(); // set key -> set
let arGroups = new Map(); // name without the slot -> { slot: piece }, a full set or not
let abSetsShown = 24;
const abVariant = {}; // model -> the colour version picked on its card
const abScoreCache = new Map();
Object.entries(AB_GOALS).forEach(([k, g]) => { g.id = k; });
const abScoreOf = (a, goal) => {
  const k = `${goal.id}|${a.key}`;
  if (!abScoreCache.has(k)) abScoreCache.set(k, abScore(a, goal));
  return abScoreCache.get(k);
};

// Price of a piece where you can buy it; 0 for armour you can't buy when those are included; null when it's not available.
const abPriceFn = (sys, loot) => (a) => arBuy(a, sys)[0]?.[1] ?? (loot && !a.b?.length ? 0 : null);

// Pieces with the same name apart from the slot ("ADP Core Aqua", "ADP Arms Aqua", "ADP Legs Aqua") make a set.
function buildSets() {
  const groups = new Map();
  for (const a of arData.armor) {
    if (a.p === 'undersuit') continue; // an undersuit goes under any set
    const k = abSetKey(a);
    if (!groups.has(k)) groups.set(k, {});
    const g = groups.get(k);
    if (!g[a.p]) g[a.p] = a;
  }
  arSets = [];
  for (const [key, g] of groups) {
    if (!g.core || !g.arms || !g.legs) continue;
    const name = g.core.n.replace(/\s*\bCore\b\s*/i, ' ').replace(/\s+/g, ' ').trim();
    arSets.push({ key, name, pieces: g, w: g.core.w, mk: g.core.mk });
  }
  // The model is the name without its colour or edition ("ADP Aqua" and "ADP Crusader Edition" are both ADP):
  // the longest start of the name that is another set's name, or that two sets share.
  const names = new Set(arSets.map((x) => x.name));
  const starts = new Map();
  for (const x of arSets) {
    const t = x.name.split(' ');
    for (let k = 1; k < t.length; k++) { const p = t.slice(0, k).join(' '); starts.set(p, (starts.get(p) || 0) + 1); }
  }
  for (const x of arSets) {
    const t = x.name.split(' ');
    x.model = x.name;
    for (let k = t.length - 1; k >= 1; k--) {
      const p = t.slice(0, k).join(' ');
      const last = t[k - 1].toLowerCase();
      if (/^(dark|light|bright|deep|pale)$/.test(last) || AR_COLOUR_WORD.has(last)) continue; // "ADP Dark" isn't a model
      if (names.has(p) || starts.get(p) >= 2) { x.model = p; break; }
    }
    x.variant = x.name.slice(x.model.length).trim() || 'Standard';
    x.colour = colourOf(x.name);
  }
  arSetMap = new Map(arSets.map((x) => [x.key, x]));
  arGroups = groups;
}

// The set's own helmet, or the helmet that goes best with it: same maker, weight, name and colour.
function setHelmet(set, helmets) {
  if (set.pieces.helmet) return set.pieces.helmet;
  const words = set.name.toLowerCase().split(' ');
  const family = words[0];
  const colour = words.slice(1).join(' ');
  let top = null;
  for (const h of helmets) {
    const n = h.a.n.toLowerCase();
    const s = h.s + (h.a.mk && h.a.mk === set.mk ? 0.3 : 0) + (h.a.w === set.w ? 0.2 : 0)
      + (n.startsWith(family) ? 0.4 : 0) + (colour && n.includes(colour) ? 0.3 : 0);
    if (!top || s > top.s) top = { a: h.a, s };
  }
  return top?.a || null;
}

function setChoices() {
  const goal = AB_GOALS[$('ab-for').value] || AB_GOALS.combat;
  const sys = $('kit-system').value;
  const loot = $('ab-loot').checked;
  const price = abPriceFn(sys, loot);
  const helmets = arData.armor.filter((a) => a.p === 'helmet' && price(a) != null).map((a) => ({ a, s: abScoreOf(a, goal) }));
  return { goal, sys, loot, price, helmets, weightPick: $('ab-weight').value, budget: num($('ab-budget')) };
}

function setOption(set, ch) {
  const main = ['core', 'arms', 'legs'].map((s) => set.pieces[s]);
  if (main.some((a) => ch.price(a) == null)) return null;
  const helm = setHelmet(set, ch.helmets);
  const all = [helm, ...main].filter(Boolean);
  const cost = all.reduce((s, a) => s + (arBuy(a, ch.sys)[0]?.[1] || 0), 0);
  const unsold = all.filter((a) => !arBuy(a, ch.sys).length).length;
  const temps = all.map((a) => a.t).filter(Boolean);
  return {
    set, helm, all, cost, unsold,
    score: all.reduce((s, a) => s + abScoreOf(a, ch.goal), 0) / all.length - unsold * 0.05,
    t: temps.length ? [Math.max(...temps.map((t) => t[0])), Math.min(...temps.map((t) => t[1]))] : null,
  };
}

function renderSets() {
  const box = $('ab-sets');
  if (!arData) { box.innerHTML = ''; return; }
  if (!arSets) buildSets();
  const ch = setChoices();
  const colour = $('ab-colour').value;
  const words = $('ab-set-search').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const opts = arSets.filter((set) => {
    if (ch.weightPick && (set.w === 'Super heavy' ? 'Heavy' : set.w) !== ch.weightPick) return false;
    const hay = `${set.name} ${set.mk || ''} ${set.w || ''}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  }).map((set) => setOption(set, ch)).filter(Boolean);

  // One card per model, with its colours: the one you picked, else the best one (in the chosen colour).
  const models = new Map();
  for (const o of opts) {
    if (!models.has(o.set.model)) models.set(o.set.model, []);
    models.get(o.set.model).push(o);
  }
  const cards = [];
  for (const [model, vs] of models) {
    vs.sort((x, y) => y.score - x.score || x.cost - y.cost);
    const fits = colour ? vs.filter((o) => o.set.colour === colour) : vs;
    if (!fits.length) continue;
    const picked = fits.find((o) => o.set.key === abVariant[model]) || fits[0];
    cards.push({ model, vs, o: picked });
  }
  cards.sort((x, y) => y.o.score - x.o.score || x.o.cost - y.o.cost);

  $('ab-sets-summary').textContent = `${fmt(cards.length)} set${cards.length === 1 ? '' : 's'} · ${fmt(colour ? opts.filter((o) => o.set.colour === colour).length : opts.length)} colour versions`;
  if (!cards.length) {
    box.innerHTML = `<p class="empty">${colour ? 'No set in this colour fits these choices. Try another colour, or "Any".' : 'No set fits these choices. Try another weight or tick "Include armour you can\'t buy".'}</p>`;
    return;
  }
  box.innerHTML = `<div class="ab-set-grid">${cards.slice(0, abSetsShown).map(({ model, vs, o }) => {
    const s = o.set;
    const pic = arImg(s.pieces.core, 320) || arImg(s.pieces.arms, 320);
    const over = ch.budget && o.cost > ch.budget;
    const dots = vs.length > 1 ? `<div class="ab-colours" role="group" aria-label="Colours">${vs.map((v) => {
      const css = colourCss(v.set.colour);
      return `<button type="button" class="sw-dot${v === o ? ' on' : ''}${css ? '' : ' unknown'}" data-model="${esc(model)}" data-set="${esc(v.set.key)}" aria-pressed="${v === o}" title="${esc(v.set.variant)}" aria-label="${esc(v.set.variant)}"${css ? ` style="background:${css}"` : ''}>${css ? '' : esc(v.set.variant.charAt(0))}</button>`;
    }).join('')}</div>` : '';
    return `<div class="ab-set">
      ${pic ? `<img class="ab-set-pic" src="${esc(pic)}" alt="${esc(s.name)}" loading="lazy" onerror="this.remove()">` : '<div class="ab-set-pic ar-nopic"></div>'}
      <div class="ab-set-body">
        <h4>${esc(model)}</h4>
        <div class="sub">${esc(s.variant)}${vs.length > 1 ? ` · <span>${vs.length} colours</span>` : ''}</div>
        ${dots}
        <div class="sub">${esc([s.w, s.mk].filter(Boolean).join(' · '))}</div>
        <div class="ab-set-pieces">${o.all.map((a) => arPic(a, 120, 'ar-thumb')).join('')}</div>
        <div class="ab-set-stats">
          ${s.pieces.core.r?.ph != null ? `<span>${s.pieces.core.r.ph}% less from bullets</span>` : ''}
          ${o.t ? `<span>${o.t[0]} to ${o.t[1]} °C</span>` : ''}
        </div>
        <div class="ab-set-price">${o.cost ? `<b>${fmt(o.cost)} aUEC</b>` : ''}
          ${o.unsold ? `<span class="badge warn">${o.unsold === o.all.length ? 'Not sold: loot or reward' : `${o.unsold} not sold`}</span>` : ''}
          ${over ? '<span class="badge bad">Over budget</span>' : ''}</div>
        <button type="button" class="ab-use" data-set="${esc(s.key)}">Use this set</button>
      </div>
    </div>`;
  }).join('')}</div>
  ${cards.length > abSetsShown ? `<div class="form" style="margin-top:12px"><button id="ab-sets-more" type="button">Show more sets (${cards.length - abSetsShown} left)</button></div>` : ''}`;
}

// A set's pieces, plus the best undersuit (and a backpack) for the job with what's left of the budget.
function useSet(key) {
  const set = arSets.find((s) => s.key === key);
  if (!set) return;
  const ch = setChoices();
  const o = setOption(set, ch);
  if (!o) return;
  kit = { _auto: { goal: ch.goal.id, set: set.name, budget: ch.budget } };
  for (const a of o.all) kit[a.p] = a.n;
  let left = ch.budget ? ch.budget - o.cost : Infinity;
  const pickBest = (slot, ok = () => true) => {
    let top = null;
    for (const a of arData.armor) {
      if (a.p !== slot || !ok(a)) continue;
      const p = ch.price(a);
      if (p == null || p > left) continue;
      const s = abScoreOf(a, ch.goal) - (a.b?.length ? 0 : 0.15);
      if (!top || s > top.s || (s === top.s && p < top.p)) top = { a, s, p };
    }
    return top;
  };
  const under = pickBest('undersuit');
  if (under) { kit.undersuit = under.a.n; left -= under.p; }
  const own = set.pieces.backpack;
  const pack = own && abFits(own, set.pieces.core) && ch.price(own) != null && ch.price(own) <= left
    ? { a: own, p: ch.price(own) } : pickBest('backpack', (a) => abFits(a, set.pieces.core));
  if (pack) kit.backpack = pack.a.n;
  const total = Object.keys(AR_SLOTS).reduce((s, slot) => s + (kit[slot] ? arBuy(arData.byKey.get(`${slot}|${kit[slot]}`), ch.sys)[0]?.[1] || 0 : 0), 0);
  kit._auto.total = total;
  kit._auto.fits = !ch.budget || total <= ch.budget;
  saveKit();
  fillKitLists();
  renderKit();
  $('kit-body').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderArmorPage() {
  if (location.hash.startsWith('#/armor/kit')) { renderKit(); renderSets(); }
  else if (location.hash.startsWith('#/armor/missions')) renderBpMissions();
  else renderArmor();
}

// ---------- events ----------

$('ar-table').addEventListener('click', (e) => {
  if (!arData) return;
  const add = e.target.closest('.ar-add');
  if (add) {
    kit[add.dataset.slot] = add.dataset.name;
    delete kit._auto;
    delete kit._shop;
    saveKit();
    fillKitLists();
    add.textContent = 'In your kit ✓';
    add.disabled = true;
    add.insertAdjacentHTML('afterend', ' <a href="#/armor/kit">Open my kit →</a>');
    return;
  }
  const go = e.target.closest('.ar-goto');
  if (go) {
    arEnterSet(go.dataset.set);
    arOpen = go.dataset.piece;
    renderArmor();
    document.querySelector('#ar-table tr.selected')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    return;
  }
  const show = e.target.closest('.ar-show-set');
  if (show) { arEnterSet(show.dataset.set); renderArmor(); $('ar-setbar').scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  const build = e.target.closest('.ar-build-set');
  if (build) { arBuildWithSet(build.dataset.set); return; }
  if (e.target.closest('a, button')) return;
  const th = e.target.closest('th[data-sort]');
  if (th) {
    const key = th.dataset.sort;
    const col = (arSetView() ? AR_SET_COLUMNS : AR_COLUMNS).find((c) => c.key === key);
    const first = col.num && key !== 'price' ? 'desc' : 'asc';
    if (arSort?.key !== key) arSort = { key, dir: first };
    else if (arSort.dir === first) arSort = { key, dir: first === 'desc' ? 'asc' : 'desc' };
    else arSort = null;
    arPage = 0;
    return renderArmor();
  }
  const tr = e.target.closest('tr[data-armor]');
  if (tr) {
    arOpen = arOpen === tr.dataset.armor ? null : tr.dataset.armor;
    renderArmor();
  }
  const sr = e.target.closest('tr[data-armorset]');
  if (sr) {
    const k = `set:${sr.dataset.armorset}`;
    arOpen = arOpen === k ? null : k;
    renderArmor();
  }
});

// Going into a set from the list remembers where you were (the open set or piece, the page, the scroll),
// and adds a step to the browser history, so "Back" (the button or the browser's) brings you back there.
let arReturn = null;
function arEnterSet(key) {
  if (!arSetOnly) {
    arReturn = { open: arOpen, page: arPage, y: window.scrollY };
    window.history.pushState({ arSet: key }, '', location.href);
  }
  arSetOnly = key;
  arPage = 0;
}
function arLeaveSet() {
  const back = arReturn || { open: null, page: 0, y: null };
  arReturn = null;
  arSetOnly = null;
  arOpen = back.open;
  arPage = back.page;
  renderArmor();
  if (back.y != null) window.scrollTo(0, back.y);
  else $('ar-summary').scrollIntoView({ block: 'start' });
}
$('ar-setbar').addEventListener('click', (e) => {
  if (!e.target.closest('.ar-back')) return;
  if (window.history.state?.arSet) window.history.back(); // the popstate below goes back to where you were
  else arLeaveSet();
});
window.addEventListener('popstate', () => {
  if (arSetOnly && !window.history.state?.arSet && location.hash.startsWith('#/armor/list')) arLeaveSet();
  else if (arSetOnly && !location.hash.startsWith('#/armor/list')) { arSetOnly = null; arReturn = null; arOpen = null; } // Back out of the list (to Mission Blueprints)
});
$('ar-views').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-view]');
  if (!b) return;
  $('ar-view').value = b.dataset.view;
  arSetOnly = null;
  arOpen = null;
  arSort = null;
  arPage = 0;
  saveArmorPrefs();
  if (arData) renderArmor();
});

['ar-pager-top', 'ar-pager'].forEach((id) => $(id).addEventListener('click', (e) => {
  const b = e.target.closest('button[data-page]');
  if (!b || b.disabled || !arData) return;
  arPage = Number(b.dataset.page);
  arOpen = null;
  renderArmor();
  $('ar-pager-top').scrollIntoView({ block: 'start' });
}));

wireSwatches('ar-colour', 'ar-colours');
wireSwatches('ab-colour', 'ab-colours');
$('ar-colour').addEventListener('change', () => { if (arData) { arOpen = null; arPage = 0; arSetOnly = null; arReturn = null; renderArmor(); saveArmorPrefs(); } });
$('ab-colour').addEventListener('change', () => { saveArmorPrefs(); if (arData) { abSetsShown = 24; renderSets(); if (kit._auto && !kit._auto.set) autoBuild(); } });

let arTyping = null;
$('ar-search').addEventListener('input', () => { clearTimeout(arTyping); arTyping = setTimeout(() => { if (arData) { arOpen = null; arPage = 0; arSetOnly = null; arReturn = null; renderArmor(); saveArmorPrefs(); } }, 150); });
['ar-slot', 'ar-class', 'ar-system', 'ar-sold'].forEach((id) => $(id).addEventListener('change', () => { if (arData) { arOpen = null; arPage = 0; arSetOnly = null; arReturn = null; renderArmor(); saveArmorPrefs(); } }));
$('ar-sort-by').addEventListener('change', () => { if (arData) { arSort = null; arPage = 0; renderArmor(); saveArmorPrefs(); } });

for (const slot of Object.keys(AR_SLOTS)) {
  $(`kit-${slot}`).addEventListener('change', (e) => {
    const v = e.target.value.trim();
    if (v) kit[slot] = v; else delete kit[slot];
    delete kit._auto;
    delete kit._shop;
    saveKit();
    renderKit();
  });
}
$('kit-system').addEventListener('change', () => { if (arData) { saveArmorPrefs(); if (kit._auto) autoBuild(); else renderKit(); } });
$('ab-sets').addEventListener('click', (e) => {
  const use = e.target.closest('.ab-use');
  if (use) { saveArmorPrefs(); useSet(use.dataset.set); return; }
  const dot = e.target.closest('.sw-dot');
  if (dot) { abVariant[dot.dataset.model] = dot.dataset.set; renderSets(); return; }
  if (e.target.closest('#ab-sets-more')) { abSetsShown += 24; renderSets(); }
});
let abTyping = null;
$('ab-set-search').addEventListener('input', () => { clearTimeout(abTyping); abTyping = setTimeout(() => { abSetsShown = 24; renderSets(); }, 150); });
$('ab-budget').addEventListener('input', () => { clearTimeout(abTyping); abTyping = setTimeout(() => { if (arData) renderSets(); }, 300); });
['ab-for', 'ab-weight', 'kit-system', 'ab-loot'].forEach((id) => $(id).addEventListener('change', () => { if (arData) { abSetsShown = 24; renderSets(); } }));
$('ab-loot').addEventListener('change', () => { saveArmorPrefs(); if (arData) { fillKitLists(); if (kit._auto && !kit._auto.set) autoBuild(); } });
$('ab-go').addEventListener('click', () => { saveArmorPrefs(); autoBuild(); });
['ab-for', 'ab-weight', 'ab-one'].forEach((id) => $(id).addEventListener('change', () => { saveArmorPrefs(); if (arData && kit._auto) autoBuild(); }));
$('ab-budget').addEventListener('keydown', (e) => { if (e.key === 'Enter') { saveArmorPrefs(); autoBuild(); } });
$('kit-clear').addEventListener('click', () => {
  kit = {};
  saveKit();
  if (arData) { fillKitLists(); renderKit(); }
});

// Mission Blueprints: filters, more missions, and a piece opens in the Armor List (with its set).
['bm-giver', 'bm-system', 'bm-class', 'bm-legal', 'bm-sort'].forEach((id) => $(id).addEventListener('change', () => { bmShown = 20; saveArmorPrefs(); if (arData) renderBpMissions(); }));
let bmTyping = null;
$('bm-search').addEventListener('input', () => { clearTimeout(bmTyping); bmTyping = setTimeout(() => { bmShown = 20; if (arData) renderBpMissions(); }, 150); });
$('bm-list').addEventListener('click', (e) => {
  if (e.target.closest('#bm-more')) { bmShown += 20; renderBpMissions(); return; }
  const b = e.target.closest('.bm-piece');
  if (!b || !arData) return;
  arSetOnly = null;
  arReturn = null;
  if (b.dataset.set) arSetOnly = b.dataset.set;
  else { $('ar-search').value = arData.byKey.get(b.dataset.piece)?.n || ''; $('ar-view').value = ''; }
  arOpen = b.dataset.piece;
  arPage = 0;
  // A history step marked as a set, so the set view's popstate check doesn't clear it; Back returns here.
  window.history.pushState(b.dataset.set ? { arSet: b.dataset.set } : null, '', '#/armor/list');
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  setTimeout(() => document.querySelector('#ar-table tr.selected')?.scrollIntoView({ block: 'start' }), 60);
});

function armorFromHash() {
  if (!location.hash.startsWith('#/armor')) return;
  if (location.hash.startsWith('#/armor/guide')) return;
  if (arData) renderArmorPage(); else loadArmor();
}
window.addEventListener('hashchange', armorFromHash);
armorFromHash();
