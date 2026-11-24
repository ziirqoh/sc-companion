// SC Companion — Trade Companion → Hauling Contracts: enter the hauling contracts on your mobiGlas
// (pay, SCU, how long they take) and see which pays best per hour and per SCU,
// next to what a commodity run from Best Routes (app.js) would earn with the same hold.

const CONTRACTS_KEY = 'sc-companion-contracts';

let hlState = (() => { try { return JSON.parse(localStorage.getItem(CONTRACTS_KEY)); } catch { return null; } })() || {
  rows: [{ name: '', pay: '', scu: '', mins: '', stops: '' }, { name: '', pay: '', scu: '', mins: '', stops: '' }],
  tradeMins: 30,
};
const saveContracts = () => { try { localStorage.setItem(CONTRACTS_KEY, JSON.stringify(hlState)); } catch {} };
const hlMoney = (v) => Number(String(v ?? '').replace(/[^\d]/g, '')) || 0;

function drawContractRows() {
  $('hl-rows').innerHTML = hlState.rows.map((r, i) => `
    <div class="crate-row" data-index="${i}">
      <label class="wide">Contract<input type="text" data-field="name" value="${esc(r.name)}" placeholder="e.g. Covalex, Hurston → Area 18"></label>
      <label>Pay (aUEC)<input type="text" class="money" inputmode="numeric" data-field="pay" value="${esc(r.pay)}" placeholder="0"></label>
      <label>Cargo (SCU)<input type="number" min="0" step="1" data-field="scu" value="${esc(r.scu)}" placeholder="0"></label>
      <label>Time it takes (min)<input type="number" min="0" step="1" data-field="mins" value="${esc(r.mins)}" placeholder="your estimate"></label>
      <label>Stops<input type="number" min="0" step="1" data-field="stops" value="${esc(r.stops)}" placeholder="pickups + drops"></label>
      <button class="remove" data-remove="${i}" title="Remove this contract"${hlState.rows.length === 1 ? ' disabled' : ''}>✕</button>
    </div>`).join('');
  $('hl-trade-mins').value = hlState.tradeMins || '';
}

function renderContracts() {
  const rows = hlState.rows.map((r, i) => {
    const pay = hlMoney(r.pay), scu = Number(r.scu) || 0, mins = Number(r.mins) || 0, stops = Number(r.stops) || 0;
    return { i, name: r.name || `Contract ${i + 1}`, pay, scu, mins, stops, perScu: scu ? pay / scu : null, perHour: mins ? (pay / mins) * 60 : null, perStop: stops ? pay / stops : null };
  }).filter((r) => r.pay > 0);

  // A trade run with the Best Routes settings, but sized to the biggest contract's hold.
  let trade = null;
  if (data) {
    const opts = plannerOptions();
    const cargo = Math.max(...rows.map((r) => r.scu).filter(Boolean), 0) || opts.cargo;
    const plan = planRoutes({ ...opts, cargo }).plans[0];
    if (plan) trade = { plan, cargo, perHour: hlState.tradeMins ? (plan.total / hlState.tradeMins) * 60 : null, invest: plan.cost ?? null };
  }

  $('hl-empty').hidden = rows.length > 0;
  $('hl-results').hidden = !rows.length;
  if (!rows.length) return;
  const ranked = [...rows].sort((a, b) => (b.perHour ?? -1) - (a.perHour ?? -1) || b.pay - a.pay);
  const best = ranked[0];
  $('hl-summary').innerHTML = `
    <div class="card highlight"><div class="label">Best contract${best.perHour != null ? ' per hour' : ''}</div><div class="value">${esc(best.name)}</div><div class="sub">${fmt(best.pay)} aUEC${best.perHour != null ? ` · ${fmt(best.perHour)} / hour` : ''}${best.perScu != null ? ` · ${fmt(best.perScu)} / SCU` : ''}</div></div>
    ${trade ? `<div class="card"><div class="label">A commodity run with ${fmt(trade.cargo)} SCU (Best Routes)</div><div class="value">${fmt(trade.plan.total)} aUEC</div>
      <div class="sub">${trade.plan.lines.map((l) => `${esc(l.c.name)}`).join(', ')}: ${esc(terminalName(trade.plan.bt))} → ${esc(terminalName(trade.plan.st))}${trade.perHour != null ? ` · ${fmt(trade.perHour)} / hour if it takes ${hlState.tradeMins} min` : ''}</div></div>` : ''}
    ${trade && best.perHour != null && trade.perHour != null ? `<div class="card"><div class="label">Verdict</div><div class="value ${best.perHour >= trade.perHour ? 'good' : 'warn'}">${best.perHour >= trade.perHour ? 'Take the contract' : 'Trading pays more'}</div><div class="sub">${best.perHour >= trade.perHour ? `+${fmt(best.perHour - trade.perHour)} / hour, and you risk no money on cargo` : `+${fmt(trade.perHour - best.perHour)} / hour, but you put money into the cargo`}</div></div>` : ''}`;
  $('hl-table').innerHTML = `
    <thead><tr><th>Contract</th><th class="num">Pay</th><th class="num">SCU</th><th class="num">aUEC / SCU</th><th class="num">Time</th><th class="num">aUEC / hour</th><th class="num">aUEC / stop</th></tr></thead>
    <tbody>${ranked.map((r, i) => `<tr class="${i === 0 ? 'top' : ''}">
      <td class="loc">${esc(r.name)}</td><td class="num">${fmt(r.pay)}</td><td class="num">${r.scu ? fmt(r.scu) : '—'}</td>
      <td class="num">${r.perScu != null ? fmt(r.perScu) : '—'}</td><td class="num">${r.mins ? `${r.mins} min` : '—'}</td>
      <td class="num ${i === 0 && r.perHour != null ? 'good' : ''}">${r.perHour != null ? fmt(r.perHour) : '—'}</td><td class="num">${r.perStop != null ? fmt(r.perStop) : '—'}</td></tr>`).join('')}
      ${trade ? `<tr class="dim"><td class="loc">Commodity run (Best Routes)</td><td class="num">${fmt(trade.plan.total)}</td><td class="num">${fmt(trade.plan.lines.reduce((a, l) => a + l.scu, 0))}</td><td class="num">${fmt(trade.plan.total / Math.max(1, trade.plan.lines.reduce((a, l) => a + l.scu, 0)))}</td><td class="num">${hlState.tradeMins ? `${hlState.tradeMins} min` : '—'}</td><td class="num">${trade.perHour != null ? fmt(trade.perHour) : '—'}</td><td class="num">${fmt(trade.plan.total / (trade.plan.back ? 4 : 2))}</td></tr>` : ''}
    </tbody>`;
}

$('hl-rows').addEventListener('input', (e) => {
  const row = e.target.closest('.crate-row');
  const f = e.target.dataset.field;
  if (!row || !f) return;
  if (e.target.classList.contains('money')) formatMoneyInput(e.target);
  hlState.rows[Number(row.dataset.index)][f] = e.target.value;
  saveContracts();
  renderContracts();
});
$('hl-rows').addEventListener('click', (e) => {
  const b = e.target.closest('[data-remove]');
  if (!b) return;
  hlState.rows.splice(Number(b.dataset.remove), 1);
  saveContracts(); drawContractRows(); renderContracts();
});
$('hl-add').addEventListener('click', () => {
  hlState.rows.push({ name: '', pay: '', scu: '', mins: '', stops: '' });
  saveContracts(); drawContractRows();
  $('hl-rows').querySelector('.crate-row:last-child input')?.focus();
});
$('hl-trade-mins').addEventListener('input', () => { hlState.tradeMins = Number($('hl-trade-mins').value) || 0; saveContracts(); renderContracts(); });

drawContractRows();
