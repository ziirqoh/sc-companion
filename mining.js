// SC Companion — Mining Companion: where to sell ore and gems, which refinery gives the best yield for your ore,
// and a calculator that compares the refinery's quotes for each method.
// Refined ore prices come from the trade data (data/latest.json, app.js). Raw ore prices, refinery yield bonuses,
// capacities and methods come from data/mining.json (built by scripts/extras.mjs every 15 minutes),
// downloaded the first time a Mining tab is opened.

const MINING_PREFS_KEY = 'sc-companion-mining';

let mnData = null;
let mnLoading = null;
let mnError = null;
let mnUiReady = false;

function loadMiningPrefs() {
  try { return JSON.parse(localStorage.getItem(MINING_PREFS_KEY)) || {}; } catch { return {}; }
}
const mnPrefs = loadMiningPrefs();
let mnRows = mnPrefs.rows || [{ cid: null, qty: 0 }];
let mnQuotes = mnPrefs.quotes || {}; // method code -> { yc, cost, h, m }, yc = yield in cSCU as the terminal shows it
// Quotes saved before were in SCU (y): the terminal shows cSCU (1 SCU = 100 cSCU).
for (const q of Object.values(mnQuotes)) if (q && q.y != null && q.yc == null) { q.yc = q.y === '' ? '' : String(Math.round(Number(q.y) * 10000) / 100); delete q.y; }

function saveMiningPrefs() {
  const prefs = {
    rows: mnRows, quotes: mnQuotes,
    system: $('mn-system').value, age: $('mn-age').value,
    ore: $('rf-ore').value, cscu: $('rf-scu').value, rsystem: $('rf-system').value, gsystem: $('rg-system').value, ggoal: $('rg-goal').value,
  };
  try { localStorage.setItem(MINING_PREFS_KEY, JSON.stringify(prefs)); } catch {}
}

async function loadMining() {
  if (mnData || mnLoading) return mnLoading;
  mnLoading = (async () => {
    try { mnData = await getPublished('mining.json'); mnError = null; } catch (err) { mnError = err.message; }
    mnLoading = null;
    renderMining();
  })();
  renderMining();
  return mnLoading;
}

// ---------- ore names and prices ----------

// "Iron (Ore)" and "Quantainium (Raw)" refine into "Iron" and "Quantainium".
const refinedName = (name) => String(name || '').replace(/\s*\((Ore|Raw)\)\s*$/i, '');
// Construction goods from salvage and mining all refine into Construction Materials.
const rgIsConstruction = (c) => /^Construction (Pieces|Material (Rubble|Pebbles|Salvage))$/i.test(c?.name || '');
function refinedOf(cid) {
  const c = commoditiesById.get(cid);
  if (!c) return null;
  const target = rgIsConstruction(c) ? 'Construction Materials' : refinedName(c.name);
  if (target === c.name) return null;
  return data.commodities.find((x) => x.name === target && x.id !== cid) || null;
}

const isMiningGood = (c) => c && (c.is_mineral || /\((Ore|Raw)\)$/.test(c.name)) && !/^Construction|Ice \(Raw\)|Quantum Fuel/i.test(c.name);

function mnTerminal(tid) {
  const t = terminalsById.get(tid);
  if (t) return { n: terminalName(t), at: terminalPlace(t), sys: t.star_system_name, t };
  const m = mnData?.terminals?.[tid];
  return m ? { n: m.n, at: m.at, sys: m.sys, t: null } : { n: `Terminal ${tid}`, at: '', sys: null, t: null };
}

// Every place that buys a commodity, best price first: commodity terminals and raw ore terminals together.
function oreBuyers(cid, keep = () => true) {
  const seen = new Map();
  for (const p of sellByCommodity.get(cid) || []) {
    if (keep(p.id_terminal, p.date_modified)) seen.set(p.id_terminal, { tid: p.id_terminal, price: p.price_sell, at: p.date_modified, demand: p.scu_sell || null });
  }
  for (const [rcid, , tid, price, at] of mnData?.raw || []) {
    if (rcid !== cid || !keep(tid, at)) continue;
    const prev = seen.get(tid);
    if (!prev || prev.at < at) seen.set(tid, { tid, price, at, demand: null });
  }
  return [...seen.values()].sort((a, b) => b.price - a.price);
}

function mnFilters(systemId, ageId) {
  const system = $(systemId).value;
  const hours = Number($(ageId).value) || null;
  const minDate = hours ? Date.now() / 1000 - hours * 3600 : 0;
  return (tid, at) => at >= minDate && (!system || mnTerminal(tid).sys === system);
}

function mnChoices() {
  const ids = new Set();
  for (const c of data.commodities) if (isMiningGood(c) && sellByCommodity.has(c.id)) ids.add(c.id);
  for (const [cid] of mnData?.raw || []) if (commoditiesById.get(cid) && isMiningGood(commoditiesById.get(cid))) ids.add(cid);
  return [...ids].map((id) => commoditiesById.get(id)).sort((a, b) => a.name.localeCompare(b.name));
}

// ---------- Sell Ore ----------

function drawMiningRows() {
  const choices = mnChoices();
  $('mn-rows').innerHTML = mnRows.map((r, i) => `
    <div class="crate-row" data-index="${i}">
      <label class="wide">Ore or gem
        <select data-field="cid">
          <option value="">Choose an ore…</option>
          ${choices.map((c) => `<option value="${c.id}"${c.id === r.cid ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
      </label>
      <label>SCU
        <input type="number" min="0" step="0.01" data-field="qty" value="${r.qty || ''}" placeholder="0">
      </label>
      <button class="remove" data-remove="${i}" title="Remove this ore"${mnRows.length === 1 ? ' disabled' : ''}>✕</button>
    </div>`).join('');
}

function renderSellOre() {
  const keep = mnFilters('mn-system', 'mn-age');
  const load = mnRows.map((r) => ({ c: commoditiesById.get(r.cid), qty: Number(r.qty) || 0 })).filter((x) => x.c && x.qty > 0);
  $('mn-empty').hidden = load.length > 0;
  $('mn-results').hidden = !load.length;

  if (load.length) {
    // One stop: every place that buys at least one of your ores, by the value of what it takes.
    const stops = new Map();
    const perOre = load.map((x) => ({ ...x, buyers: oreBuyers(x.c.id, keep) }));
    for (const x of perOre) {
      for (const b of x.buyers) {
        const s = stops.get(b.tid) || { tid: b.tid, value: 0, count: 0, oldest: Infinity, lines: [] };
        s.value += b.price * x.qty;
        s.count++;
        s.oldest = Math.min(s.oldest, b.at);
        s.lines.push(`${esc(x.c.name)} ${fmt(b.price)}`);
        stops.set(b.tid, s);
      }
    }
    const ranked = [...stops.values()].sort((a, b) => (b.count === load.length) - (a.count === load.length) || b.value - a.value);
    const best = ranked[0];
    const split = perOre.reduce((a, x) => a + (x.buyers[0] ? x.buyers[0].price * x.qty : 0), 0);
    const scu = load.reduce((a, x) => a + x.qty, 0);
    const bt = best && mnTerminal(best.tid);
    const unsold = perOre.filter((x) => !x.buyers.length);
    $('mn-summary').innerHTML = `
      ${unsold.length ? `<div class="card warn-card"><div class="label">Nobody buys ${unsold.length > 1 ? 'these' : 'this'} as mined${$('mn-system').value ? ` in ${esc($('mn-system').value)}` : ''}</div><div class="value">${unsold.map((x) => esc(x.c.name)).join(', ')}</div><div class="sub">${unsold.some((x) => refinedOf(x.c.id)) ? 'Refine it first: see the <a href="#/mining/refine">Refinery</a> tab.' : 'Try another system or an older price report.'}</div></div>` : ''}`;
    $('mn-summary').innerHTML += `
      <div class="card"><div class="label">Your load</div><div class="value">${fmt1(scu, 2)} SCU</div><div class="sub">${load.length} ore${load.length > 1 ? 's' : ''}</div></div>
      ${best ? `<div class="card highlight"><div class="label">Best single stop${best.count < load.length ? ` (buys ${best.count} of ${load.length})` : ''}</div><div class="value">${esc(bt.n)} · ${fmt(best.value)} aUEC</div><div class="sub">${esc(bt.at)}</div></div>` : ''}
      ${split > 0 ? `<div class="card"><div class="label">Selling each at its best place</div><div class="value">${fmt(split)} aUEC</div><div class="sub">${best && split > best.value ? `+${fmt(split - best.value)} for the extra stops` : 'No gain from extra stops'}</div></div>` : ''}`;
    $('mn-table').innerHTML = ranked.length ? `
      <thead><tr><th>Place</th><th class="num">Buys</th><th class="num">Value of your load</th><th>Prices / SCU</th><th>Oldest report</th></tr></thead>
      <tbody>${ranked.slice(0, 20).map((s, i) => {
        const t = mnTerminal(s.tid);
        return `<tr class="${i === 0 ? 'top' : ''}${s.count < load.length ? ' dim' : ''}">
          <td><div class="loc">${esc(t.n)}${t.t ? autoloadTag(t.t) : ''}</div><div class="sub">${esc(t.at)}</div></td>
          <td class="num">${s.count} / ${load.length}</td>
          <td class="num good">${fmt(s.value)}</td>
          <td class="sub" style="white-space:normal">${s.lines.join(' · ')}</td>
          <td class="${ageClass(s.oldest)}">${ago(s.oldest)}</td></tr>`;
      }).join('')}</tbody>` : '<tr><td class="empty">Nobody buys these with the filters you chose.</td></tr>';
    $('mn-cards').innerHTML = perOre.map((x) => {
      const ref = refinedOf(x.c.id);
      const refBest = ref ? oreBuyers(ref.id, keep)[0] : null;
      return `<div class="material-card">
        <h3>${esc(x.c.name)} · ${fmt1(x.qty, 2)} SCU</h3>
        <div class="sub">${x.buyers[0] ? `Best ${fmt(x.buyers[0].price)} / SCU = ${fmt(x.buyers[0].price * x.qty)} aUEC` : 'No buyer with these filters'}${refBest ? ` · refined ${esc(ref.name)} sells for ${fmt(refBest.price)} / SCU, see <a href="#/mining/refine">Refinery</a>` : ''}</div>
        <table class="inner"><tbody>${x.buyers.slice(0, 5).map((b) => {
          const t = mnTerminal(b.tid);
          return `<tr><td><div class="loc">${esc(t.n)}</div><div class="sub">${esc(t.at)}</div></td><td class="num">${fmt(b.price)}</td><td class="${ageClass(b.at)}">${ago(b.at)}</td></tr>`;
        }).join('') || '<tr><td class="empty">—</td></tr>'}</tbody></table>
      </div>`;
    }).join('');
  }

  // Price list: every ore, best raw price and best refined price.
  // One row per ore: the raw form, with its refined price alongside (refined goods that have a raw form are skipped).
  const hasRawForm = (c) => data.commodities.some((x) => x.name === `${c.name} (Ore)` || x.name === `${c.name} (Raw)`);
  const rows = mnChoices().filter((c) => !hasRawForm(c)).map((c) => {
    const ref = refinedOf(c.id);
    const raw = oreBuyers(c.id, keep)[0] || null;
    const refined = ref ? oreBuyers(ref.id, keep)[0] || null : null;
    return { name: ref ? ref.name : c.name, c, raw, refined };
  }).filter((r) => r.raw || r.refined).sort((a, b) => (b.refined?.price || b.raw?.price || 0) - (a.refined?.price || a.raw?.price || 0));
  $('mn-prices').innerHTML = `
    <thead><tr><th>Ore</th><th class="num">Best price as mined</th><th>Where</th><th class="num">Best price refined</th><th>Where</th><th class="num">Refining multiplies by</th></tr></thead>
    <tbody>${rows.map((r) => {
      const rt = r.raw && mnTerminal(r.raw.tid);
      const ft = r.refined && mnTerminal(r.refined.tid);
      return `<tr>
        <td><div class="loc">${esc(r.c.name)}</div>${r.c.is_refinable ? '<div class="sub">refine at a refinery</div>' : '<div class="sub">sells as is</div>'}</td>
        <td class="num">${r.raw ? fmt(r.raw.price) : '—'}</td><td>${rt ? `<div>${esc(rt.n)}</div><div class="sub">${esc(rt.sys || '')}</div>` : ''}</td>
        <td class="num">${r.refined ? fmt(r.refined.price) : '—'}</td><td>${ft ? `<div>${esc(ft.n)}</div><div class="sub">${esc(ft.sys || '')}</div>` : ''}</td>
        <td class="num">${r.raw && r.refined ? `× ${fmt1(r.refined.price / r.raw.price)}` : '—'}</td></tr>`;
    }).join('')}</tbody>`;
}

// ---------- Refinery ----------

const RATING = { yield: ['', 'Low', 'Medium', 'High'], cost: ['', 'Cheap', 'Medium', 'Expensive'], speed: ['', 'Slow', 'Medium', 'Fast'] };
const ratingCell = (v, words, goodHigh) => `<span class="${v === 2 ? '' : (v === 3) === goodHigh ? 'good' : 'bad'}">${words[v] || '—'}</span>`;

function refinableOres() {
  const ids = new Set((mnData?.yields || []).map((y) => y[0]));
  for (const c of data.commodities) if (c.is_refinable) ids.add(c.id); // refinable even when no refinery has reported a bonus
  return [...ids].map((id) => commoditiesById.get(id)).filter((c) => c && refinedOf(c.id)).sort((a, b) => a.name.localeCompare(b.name));
}

// The quote rows: what each method gives for the quotes typed in, and the best ones.
function rfQuoteRows(sell) {
  const price = sell?.price || 0;
  const rows = (mnData.methods || []).map((m) => {
    const q = mnQuotes[m.c] || {};
    const y = (Number(q.yc) || 0) / 100, cost = Number(q.cost) || 0; // y in SCU
    const mins = (Number(q.h) || 0) * 60 + (Number(q.m) || 0);
    const value = y * price;
    const profit = y ? value - cost : null;
    return { m, q, y, cost, mins, value, profit, perHour: profit != null && mins > 0 ? profit / (mins / 60) : null };
  });
  const filled = rows.filter((r) => r.profit != null);
  const bestProfit = filled.reduce((a, r) => (!a || r.profit > a.profit ? r : a), null);
  const bestRate = filled.filter((r) => r.perHour != null).reduce((a, r) => (!a || r.perHour > a.perHour ? r : a), null);
  return { price, rows, bestProfit, bestRate };
}
const rfLabel = (r, bestProfit, bestRate) => (r === bestProfit ? '<div class="sub good">Most profit</div>' : r === bestRate ? '<div class="sub good">Most profit per hour</div>' : '');
const rfTimer = (r) => (r.mins > 0 ? `<button class="chip" data-timer="${esc(r.m.c)}" title="Start a timer for this refinery job">⏱ Timer</button>` : '');
let rfSell = null; // the best buyer of the refined good, kept for the in-place updates

function renderRefinery() {
  const ores = refinableOres();
  setOptions($('rf-ore'), ores.map((c) => `<option value="${c.id}">${esc(c.name)} → ${esc(refinedOf(c.id).name)}</option>`).join(''));
  const ore = commoditiesById.get(Number($('rf-ore').value));
  const refined = ore && refinedOf(ore.id);
  const scu = Math.max(0, Number($('rf-scu').value) || 0) / 100; // typed in cSCU
  const system = $('rf-system').value;

  // Refineries ranked by their yield bonus for this ore.
  const list = (mnData.yields || []).filter((y) => y[0] === ore?.id).map(([, tid, bonus, at]) => ({ tid, bonus, at, t: mnTerminal(tid), cap: mnData.capacity?.[tid] ?? null }))
    .filter((r) => !system || r.t.sys === system).sort((a, b) => b.bonus - a.bonus);
  $('rf-table').innerHTML = list.length ? `
    <thead><tr><th>Refinery</th><th class="num">Yield bonus for ${esc(ore.name)}</th><th class="num">Capacity</th><th>Best place to sell ${esc(refined.name)} nearby</th><th>Reported</th></tr></thead>
    <tbody>${list.map((r, i) => {
      const sell = oreBuyers(refined.id, (tid) => mnTerminal(tid).sys === r.t.sys)[0];
      const st = sell && mnTerminal(sell.tid);
      return `<tr class="${i === 0 ? 'top' : ''}">
        <td><div class="loc">${esc(r.t.n)}</div><div class="sub">${esc(r.t.at)}</div></td>
        <td class="num ${r.bonus > 0 ? 'good' : r.bonus < 0 ? 'bad' : ''}">${r.bonus > 0 ? '+' : ''}${r.bonus} %</td>
        <td class="num">${r.cap ?? '—'}</td>
        <td>${st ? `<div>${esc(st.n)} · ${fmt(sell.price)} / SCU</div><div class="sub">${esc(st.at)}</div>` : '<span class="muted">none reported in this system</span>'}</td>
        <td class="${ageClass(r.at)}">${ago(r.at)}</td></tr>`;
    }).join('')}</tbody>` : '<tr><td class="empty">No refinery has reported a yield for this ore yet.</td></tr>';

  // The quote calculator: what the refinery terminal offers for each method.
  const sell = refined ? oreBuyers(refined.id, (tid) => !system || mnTerminal(tid).sys === system)[0] : null;
  rfSell = sell;
  const { price, rows, bestProfit, bestRate } = rfQuoteRows(sell);
  $('rf-price').innerHTML = refined
    ? (sell ? `Refined <b>${esc(refined.name)}</b> sells for up to <b>${fmt(price)} aUEC / SCU</b> at ${esc(mnTerminal(sell.tid).n)} <span class="sub">(${ago(sell.at)})</span>.` : `Nobody reports buying ${esc(refined.name)}${system ? ` in ${esc(system)}` : ''}.`)
    : '';
  $('rf-quotes').innerHTML = `
    <thead><tr><th>Method</th><th>Yield</th><th>Cost</th><th>Speed</th><th class="num" title="As the terminal shows it: 100 cSCU = 1 SCU">Quoted yield (cSCU)</th><th class="num">Quoted cost (aUEC)</th><th>Time (h : min)</th><th class="num">Value refined</th><th class="num">Profit</th><th class="num">Profit / hour</th><th></th></tr></thead>
    <tbody>${rows.map((r) => `
      <tr class="${r === bestProfit ? 'top' : ''}" data-method="${esc(r.m.c)}">
        <td><div class="loc">${esc(r.m.n)}</div><div data-out="label">${rfLabel(r, bestProfit, bestRate)}</div></td>
        <td>${ratingCell(r.m.y, RATING.yield, true)}</td><td>${ratingCell(r.m.cost, RATING.cost, false)}</td><td>${ratingCell(r.m.spd, RATING.speed, true)}</td>
        <td class="num"><input class="mini" type="number" min="0" step="any" data-q="yc" value="${esc(r.q.yc ?? '')}" aria-label="Quoted yield in cSCU for ${esc(r.m.n)}"><div class="sub" data-out="scu">${r.y ? `= ${fmt1(r.y, 2)} SCU` : ''}</div></td>
        <td class="num"><input class="mini" type="number" min="0" step="1" data-q="cost" value="${esc(r.q.cost ?? '')}" aria-label="Quoted cost for ${esc(r.m.n)}"></td>
        <td><span class="hm"><input class="mini short" type="number" min="0" step="1" data-q="h" value="${esc(r.q.h ?? '')}" aria-label="Hours for ${esc(r.m.n)}"> : <input class="mini short" type="number" min="0" max="59" step="1" data-q="m" value="${esc(r.q.m ?? '')}" aria-label="Minutes for ${esc(r.m.n)}"></span></td>
        <td class="num" data-out="value">${r.y ? fmt(r.value) : '—'}</td>
        <td class="num ${r.profit > 0 ? 'good' : r.profit < 0 ? 'bad' : ''}" data-out="profit">${r.profit == null ? '—' : fmt(r.profit)}</td>
        <td class="num" data-out="rate">${r.perHour == null ? '—' : fmt(r.perHour)}</td>
        <td data-out="timer">${rfTimer(r)}</td>
      </tr>`).join('')}</tbody>`;
  $('rf-scu-note').textContent = scu ? `${fmt(scu * 100)} cSCU = ${fmt1(scu, 2)} SCU of ${ore?.name || 'ore'}: a 100 % yield would give ${fmt1(scu, 2)} SCU worth ${fmt(scu * price)} aUEC.` : '';
}

// ---------- Refining Guide: every ore and refinable good at once, with the method and the refinery to use ----------

// What a good is worth once refined decides how to refine it: the more it's worth, the more each bit of yield pays.
const rgBest = (list, score) => list.reduce((a, m) => (!a || score(m) > score(a) ? m : a), null);
const rgMostYield = (ms) => rgBest(ms, (m) => m.y * 100 - m.cost * 10 + m.spd);
const rgBalanced = (ms) => rgBest(ms.filter((m) => m.y >= 2 && m.spd >= 2), (m) => -m.cost * 10 + m.spd + m.y) || rgMostYield(ms);
const rgFast = (ms) => rgBest(ms, (m) => m.spd * 100 - m.cost * 10 + m.y);
const rgCheap = (ms) => rgBest(ms, (m) => -m.cost * 100 + m.y * 10 + m.spd);
const RG_TIERS = [
  { min: 20000, label: 'Worth a lot', cls: 'good', pick: rgMostYield, why: 'Every bit of yield pays: take the method with the most yield and let it run.', alt: (ms) => rgBalanced(ms.filter((m) => m.spd >= 2)), altLabel: 'If you can\'t wait' },
  { min: 6000, label: 'Worth a fair amount', cls: '', pick: rgBalanced, why: 'A good yield without a long wait.', alt: rgMostYield, altLabel: 'For the most yield' },
  { min: 0, label: 'Cheap', cls: 'muted', pick: rgFast, why: 'A better yield adds little: refine it fast, and spend the time mining.', alt: rgBalanced, altLabel: 'For more yield' },
];
// What you want most: chosen at the top of the tab ("" = depends on what the good is worth).
const RG_GOALS = {
  yield: { pick: rgMostYield, why: 'The most refined SCU from your load: high yield, however long it takes.' },
  hour: { pick: rgBalanced, why: 'Good output without a long wait: medium yield and speed.' },
  fast: { pick: rgFast, why: 'Back in your hold soonest: the fastest method, with less yield.' },
  cheap: { pick: rgCheap, why: 'The smallest refinery bill.' },
};
const RG_WORDS = { y: ['', 'Low yield', 'Medium yield', 'High yield'], cost: ['', 'Cheap', 'Medium cost', 'Expensive'], spd: ['', 'Slow', 'Medium speed', 'Fast'] };
const RG_KINDS = [
  { id: 'ore', label: 'Ores and minerals', test: (c) => !rgIsConstruction(c) },
  { id: 'cm', label: 'Construction and salvage', test: (c) => rgIsConstruction(c) },
];

function renderRefGuide() {
  const system = $('rg-system').value;
  const goal = RG_GOALS[$('rg-goal').value] || null;
  const inSys = (tid) => !system || mnTerminal(tid).sys === system;
  const methods = mnData.methods || [];
  const rows = refinableOres().map((c) => {
    const ref = refinedOf(c.id);
    const sell = oreBuyers(ref.id, inSys)[0] || null;
    const raw = (mnData.raw || []).filter((x) => x[0] === c.id && inSys(x[2])).sort((a, b) => b[3] - a[3])[0] || null;
    const yields = (mnData.yields || []).filter((y) => y[0] === c.id && inSys(y[1])).sort((a, b) => b[2] - a[2]);
    // Without a price, refine it the balanced way.
    const tier = sell ? RG_TIERS.find((t) => sell.price >= t.min) : null;
    const byValue = tier ? tier.pick(methods) : rgBalanced(methods);
    const pick = goal ? goal.pick(methods) : byValue;
    const alt = goal ? (byValue !== pick ? byValue : null) : tier && tier.alt(methods) !== pick ? tier.alt(methods) : null;
    return {
      c, ref, sell, raw, refinery: yields[0] || null, tier, pick, alt,
      why: goal ? goal.why : tier ? tier.why : 'Nobody reports buying it here: a balanced method, until you know what it\'s worth.',
      altLabel: goal ? 'By what it\'s worth' : tier?.altLabel,
    };
  }).sort((a, b) => (b.sell?.price || 0) - (a.sell?.price || 0) || a.c.name.localeCompare(b.c.name));

  $('rg-summary').textContent = `${fmt(rows.length)} goods to refine${system ? ` · prices and refineries in ${system}` : ''} · most valuable first`;
  const mLine = (m) => `<div><span class="rg-pick">Pick: <b>${RG_WORDS.y[m.y]}</b> · <b>${RG_WORDS.spd[m.spd]}</b> · ${RG_WORDS.cost[m.cost]}</span></div><div>→ <b>${esc(m.n)}</b></div>`;
  const row = (r) => {
    const st = r.sell && mnTerminal(r.sell.tid);
    const rt = r.refinery && mnTerminal(r.refinery[1]);
    return `<tr>
      <td><div class="loc">${esc(r.c.name)}</div><div class="sub">→ ${esc(r.ref.name)}${r.tier ? ` · <span class="${r.tier.cls}">${r.tier.label}</span>` : ''}</div></td>
      <td class="num">${r.sell ? `<b>${fmt(r.sell.price)}</b> / SCU<div class="sub">${esc(st.n)}</div>` : '<span class="muted">nobody buys it here</span>'}</td>
      <td class="rg-method">${r.pick ? `${mLine(r.pick)}<div class="sub">${r.why}</div>${r.alt ? `<div class="sub">${r.altLabel}: <b>${esc(r.alt.n)}</b> (<span>${RG_WORDS.y[r.alt.y]}</span>, <span>${RG_WORDS.spd[r.alt.spd]}</span>)</div>` : ''}` : '<span class="muted">—</span>'}</td>
      <td>${rt ? `<div>${esc(rt.n)} <span class="${r.refinery[2] > 0 ? 'good' : r.refinery[2] < 0 ? 'bad' : ''}">${r.refinery[2] > 0 ? '+' : ''}${r.refinery[2]} %</span></div><div class="sub">${esc(rt.at)}</div>` : '<span class="muted">no yield bonus reported</span>'}</td>
      <td class="num">${r.raw ? `${fmt(r.raw[3])} / SCU${r.sell ? `<div class="sub">refining × ${fmt1(r.sell.price / r.raw[3])}</div>` : ''}` : '<span class="muted">—</span>'}</td>
      <td><button type="button" class="chip" data-rg-ore="${r.c.id}" title="Compare the refinery's quotes for this ore">Compare quotes →</button></td>
    </tr>`;
  };
  $('rg-table').innerHTML = rows.length ? `
    <thead><tr><th>Ore or good</th><th class="num">Refined sells for</th><th>What to pick at the terminal</th><th>At this refinery</th><th class="num">Raw sells for</th><th></th></tr></thead>
    ${RG_KINDS.map((k) => {
      const list = rows.filter((r) => k.test(r.c));
      return list.length ? `<tbody><tr class="group-row"><th colspan="6">${k.label} <span class="sub">(${list.length})</span></th></tr>${list.map(row).join('')}</tbody>` : '';
    }).join('')}` : '<tr><td class="empty">No refinery data yet.</td></tr>';

  $('rg-methods').innerHTML = `
    <thead><tr><th>Method</th><th>Yield</th><th>Cost</th><th>Speed</th><th>Use it for</th></tr></thead>
    <tbody>${methods.map((m) => {
      const uses = [
        ...RG_TIERS.filter((t) => t.pick(methods) === m).map((t) => (t.min ? `<span>${t.label}</span> <span class="sub">(${fmt(t.min)}+ / SCU)</span>` : `<span>${t.label}</span> <span class="sub">(under ${fmt(RG_TIERS[1].min)} / SCU)</span>`)),
        rgFast(methods) === m && 'The fastest', rgCheap(methods) === m && 'The cheapest', rgMostYield(methods) === m && 'The most output',
      ].filter(Boolean);
      return `<tr><td class="loc">${esc(m.n)}</td>
        <td>${ratingCell(m.y, RATING.yield, true)}</td><td>${ratingCell(m.cost, RATING.cost, false)}</td><td>${ratingCell(m.spd, RATING.speed, true)}</td>
        <td>${uses.length ? [...new Set(uses)].join(' · ') : '<span class="muted">another method does the same job better</span>'}</td></tr>`;
    }).join('')}</tbody>`;
}

// ---------- wiring ----------

function initMiningUi() {
  const systems = [...new Set(data.terminals.map((t) => t.star_system_name).filter(Boolean))].sort();
  for (const id of ['mn-system', 'rf-system', 'rg-system']) {
    const sel = $(id);
    while (sel.options.length > 1) sel.remove(1);
    sel.insertAdjacentHTML('beforeend', systems.map((s) => `<option>${esc(s)}</option>`).join(''));
  }
  const p = mnPrefs;
  if (p.system && systems.includes(p.system)) $('mn-system').value = p.system;
  if (p.rsystem && systems.includes(p.rsystem)) $('rf-system').value = p.rsystem;
  if (p.gsystem && systems.includes(p.gsystem)) $('rg-system').value = p.gsystem;
  if (p.ggoal && RG_GOALS[p.ggoal]) $('rg-goal').value = p.ggoal;
  if (p.age != null && [...$('mn-age').options].some((o) => o.value === p.age)) $('mn-age').value = p.age;
  if (p.cscu) $('rf-scu').value = p.cscu;
  else if (p.scu) $('rf-scu').value = Math.round(Number(p.scu) * 100); // saved in SCU before
  mnUiReady = true;
}

function renderMining() {
  if (!data) return;
  if (!mnUiReady) initMiningUi();
  if (!mnData) {
    const msg = mnError ? "Couldn't load the mining data. Try again later." : 'Loading mining data…';
    for (const id of ['mn-loading', 'rf-loading', 'rg-loading']) { $(id).hidden = false; $(id).textContent = msg; }
    return;
  }
  for (const id of ['mn-loading', 'rf-loading', 'rg-loading']) $(id).hidden = true;
  if (!document.querySelector('#mn-rows .crate-row') || $('mn-rows').dataset.version !== String(data.fetchedAt)) {
    $('mn-rows').dataset.version = data.fetchedAt;
    drawMiningRows();
  }
  if (mnPrefs.ore && !$('rf-ore').dataset.ready) {
    renderRefinery();
    if ([...$('rf-ore').options].some((o) => o.value === String(mnPrefs.ore))) $('rf-ore').value = mnPrefs.ore;
    $('rf-ore').dataset.ready = '1';
  }
  renderSellOre();
  renderRefinery();
  renderRefGuide();
  $('home-mining').innerHTML = miningHomeLine();
}

function miningHomeLine() {
  const keep = () => true;
  let top = null;
  for (const c of mnChoices()) {
    const ref = refinedOf(c.id);
    const b = oreBuyers((ref || c).id, keep)[0];
    if (b && (!top || b.price > top.b.price)) top = { c: ref || c, b };
  }
  return top ? `<span class="label">Most valuable ore right now:</span> <b>${esc(top.c.name)}</b> <span class="good">${fmt(top.b.price)} / SCU</span> at ${esc(mnTerminal(top.b.tid).n)}` : '';
}

const mnRedraw = () => { if (data && mnData) { renderSellOre(); saveMiningPrefs(); } };

$('mn-rows').addEventListener('change', (e) => {
  const row = e.target.closest('.crate-row');
  if (!row || e.target.dataset.field !== 'cid') return;
  mnRows[Number(row.dataset.index)].cid = Number(e.target.value) || null;
  mnRedraw();
});
$('mn-rows').addEventListener('input', (e) => {
  const row = e.target.closest('.crate-row');
  if (!row || e.target.dataset.field !== 'qty') return;
  mnRows[Number(row.dataset.index)].qty = Number(e.target.value) || 0;
  mnRedraw();
});
$('mn-rows').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-remove]');
  if (!btn) return;
  mnRows.splice(Number(btn.dataset.remove), 1);
  drawMiningRows();
  mnRedraw();
});
$('mn-add').addEventListener('click', () => {
  mnRows.push({ cid: null, qty: 0 });
  drawMiningRows();
  saveMiningPrefs();
  $('mn-rows').querySelector('.crate-row:last-child select')?.focus();
});
['mn-system', 'mn-age'].forEach((id) => $(id).addEventListener('change', mnRedraw));

const rfRedraw = () => { if (data && mnData) { renderRefinery(); saveMiningPrefs(); } };
['rf-ore', 'rf-system'].forEach((id) => $(id).addEventListener('change', rfRedraw));
$('rf-scu').addEventListener('input', rfRedraw);
$('rf-clear').addEventListener('click', () => { mnQuotes = {}; rfRedraw(); });

// Typing a quote only changes the result cells: the inputs are never redrawn, so the cursor stays where it is.
$('rf-quotes').addEventListener('input', (e) => {
  const tr = e.target.closest('tr[data-method]');
  if (!tr || !e.target.dataset.q) return;
  const code = tr.dataset.method;
  mnQuotes[code] = { ...(mnQuotes[code] || {}), [e.target.dataset.q]: e.target.value };
  saveMiningPrefs();
  const { rows, bestProfit, bestRate } = rfQuoteRows(rfSell);
  for (const r of rows) {
    const row = $('rf-quotes').querySelector(`tr[data-method="${CSS.escape(r.m.c)}"]`);
    if (!row) continue;
    const set = (key, html) => { const el = row.querySelector(`[data-out="${key}"]`); if (el && el.innerHTML !== html) el.innerHTML = html; };
    row.classList.toggle('top', r === bestProfit);
    set('label', rfLabel(r, bestProfit, bestRate));
    set('scu', r.y ? `= ${fmt1(r.y, 2)} SCU` : '');
    set('value', r.y ? fmt(r.value) : '—');
    set('profit', r.profit == null ? '—' : fmt(r.profit));
    row.querySelector('[data-out="profit"]').className = `num ${r.profit > 0 ? 'good' : r.profit < 0 ? 'bad' : ''}`;
    set('rate', r.perHour == null ? '—' : fmt(r.perHour));
    set('timer', rfTimer(r));
  }
});
$('rf-quotes').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-timer]');
  if (!btn) return;
  const m = mnData.methods.find((x) => x.c === btn.dataset.timer);
  const q = mnQuotes[btn.dataset.timer] || {};
  const mins = (Number(q.h) || 0) * 60 + (Number(q.m) || 0);
  const ore = commoditiesById.get(Number($('rf-ore').value));
  addTimer(`Refinery: ${ore ? refinedName(ore.name) : 'ore'} (${m?.n || btn.dataset.timer})`, mins); // tools.js
  location.hash = '#/tools/timers';
});

['rg-system', 'rg-goal'].forEach((id) => $(id).addEventListener('change', () => { if (data && mnData) { renderRefGuide(); saveMiningPrefs(); } }));
// "Compare quotes": the Refinery tab, with this ore and system picked.
$('rg-table').addEventListener('click', (e) => {
  const b = e.target.closest('[data-rg-ore]');
  if (!b) return;
  $('rf-ore').value = b.dataset.rgOre;
  $('rf-system').value = $('rg-system').value;
  rfRedraw();
  location.hash = '#/mining/refine';
});

function miningFromHash() {
  if (location.hash.startsWith('#/mining')) loadMining();
}
window.addEventListener('hashchange', miningFromHash);
miningFromHash();
