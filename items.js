// SC Companion — Item Finder: where to buy any item in game (armour, weapons, clothing, ship components, gadgets…),
// and which shops buy it back. Data comes from data/items.json (built by scripts/extras.mjs about once a day from
// UEX player reports) and is only downloaded when the tab is first opened.

const ITEMS_PREFS_KEY = 'sc-companion-items';
const ITEMS_SHOWN = 150;

let itData = null;
let itLoading = null;
let itError = null;
let itOpen = null;     // id of the expanded item
let itSort = null;     // { key, dir }

const itPrefs = (() => { try { return JSON.parse(localStorage.getItem(ITEMS_PREFS_KEY)) || {}; } catch { return {}; } })();
function saveItemPrefs() {
  const p = { q: $('it-search').value, section: $('it-section').value, cat: $('it-cat').value, sys: $('it-system').value };
  try { localStorage.setItem(ITEMS_PREFS_KEY, JSON.stringify(p)); } catch {}
}

async function loadItems() {
  if (itData || itLoading) return itLoading;
  itLoading = (async () => {
    try {
      itData = await getPublished('items.json');
      itError = null;
      initItemFilters();
    } catch (err) { itError = err.message; }
    itLoading = null;
    renderItems();
  })();
  renderItems();
  return itLoading;
}

const itCat = (it) => itData.categories[it.c] || ['Other', 'Other'];
const itShop = (tid) => itData.terminals[tid] || { n: `Shop ${tid}`, at: '', sys: null };

function initItemFilters() {
  const sections = [...new Set(Object.values(itData.categories).map((c) => c[0]))].sort();
  $('it-section').innerHTML = '<option value="">All kinds</option>' + sections.map((s) => `<option>${esc(s)}</option>`).join('');
  const systems = [...new Set(Object.values(itData.terminals).map((t) => t.sys).filter(Boolean))].sort();
  $('it-system').innerHTML = '<option value="">All systems</option>' + systems.map((s) => `<option>${esc(s)}</option>`).join('');
  if (itPrefs.q) $('it-search').value = itPrefs.q;
  if (sections.includes(itPrefs.section)) $('it-section').value = itPrefs.section;
  fillItemCategories();
  if ([...$('it-cat').options].some((o) => o.value === itPrefs.cat)) $('it-cat').value = itPrefs.cat;
  if (systems.includes(itPrefs.sys)) $('it-system').value = itPrefs.sys;
}

function fillItemCategories() {
  const section = $('it-section').value;
  const cats = Object.entries(itData.categories).filter(([, c]) => !section || c[0] === section).sort((a, b) => a[1][1].localeCompare(b[1][1]));
  setOptions($('it-cat'), '<option value="">All categories</option>' + cats.map(([id, c]) => `<option value="${id}">${esc(section ? c[1] : `${c[0]} · ${c[1]}`)}</option>`).join(''));
}

const IT_COLUMNS = [
  { key: 'name', label: 'Item', value: (x) => x.it.n },
  { key: 'cat', label: 'Category', value: (x) => itCat(x.it)[1] },
  { key: 'size', label: 'Size', num: true, value: (x) => Number(x.it.s) || null },
  { key: 'price', label: 'Cheapest', num: true, value: (x) => x.buy[0]?.[1] ?? null },
  { key: 'shops', label: 'Shops', num: true, value: (x) => x.buy.length },
  { key: 'sell', label: 'Sells back for', num: true, value: (x) => x.sell[0]?.[1] ?? null },
];

function renderItems() {
  const body = $('it-table');
  if (!itData) {
    body.innerHTML = `<tr><td class="empty">${itError ? "Couldn't load the item list. Try again later." : 'Loading items…'}</td></tr>`;
    return;
  }
  const q = $('it-search').value.trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  const section = $('it-section').value;
  const cat = Number($('it-cat').value) || null;
  const sys = $('it-system').value;
  const inSys = (r) => !sys || itShop(r[0]).sys === sys;

  let list = itData.items.map((it) => ({ it, buy: it.b.filter(inSys), sell: it.sl.filter(inSys) }))
    .filter(({ it, buy, sell }) => {
      if (!buy.length && !sell.length) return false;
      const [sec, name] = itCat(it);
      if (section && sec !== section) return false;
      if (cat && it.c !== cat) return false;
      const hay = `${it.n} ${it.mk || ''} ${name}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });

  if (itSort) {
    const col = IT_COLUMNS.find((c) => c.key === itSort.key);
    const dir = itSort.dir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      const va = col.value(a), vb = col.value(b);
      if (va == null) return 1;
      if (vb == null) return -1;
      return (typeof va === 'string' ? va.localeCompare(vb) : va - vb) * dir;
    });
  }

  $('it-summary').innerHTML = `${fmt(list.length)} item${list.length === 1 ? '' : 's'}${list.length > ITEMS_SHOWN ? ` · showing the first ${ITEMS_SHOWN}, search to narrow it down` : ''} · <span title="Shop prices are reported by players on UEX">Prices from UEX</span> · updated ${ago(itData.fetchedAt / 1000)} · Ship parts with stats: <a href="#/ships/loadout">Loadout Builder</a>`;

  if (!list.length) {
    body.innerHTML = '<tr><td class="empty">No item matches. Try fewer words or another category.</td></tr>';
    return;
  }
  const arrow = (key) => (itSort?.key === key ? (itSort.dir === 'desc' ? ' ▼' : ' ▲') : '');
  const COLS = IT_COLUMNS.length + 1;
  body.innerHTML = `
    <thead><tr>${IT_COLUMNS.map((c) => `<th class="sortable${c.num ? ' num' : ''}${itSort?.key === c.key ? ' sorted' : ''}" data-sort="${c.key}">${c.label}${arrow(c.key)}</th>`).join('')}<th>Where</th></tr></thead>
    <tbody>${list.slice(0, ITEMS_SHOWN).map(({ it, buy, sell }) => {
      const open = itOpen === it.i;
      const best = buy[0];
      const shop = best && itShop(best[0]);
      return `
      <tr class="clickable${open ? ' selected' : ''}" data-item="${it.i}">
        <td><div class="loc">${open ? '▾' : '▸'} ${esc(it.n)} ${favStar('items', it.i, it.n)}</div><div class="sub">${esc(it.mk || '')}</div></td>
        <td>${esc(itCat(it)[1])}${itCat(it)[0] !== itCat(it)[1] ? `<div class="sub">${esc(itCat(it)[0])}</div>` : ''}</td>
        <td class="num">${it.s ? esc(it.s) : '—'}</td>
        <td class="num">${best ? fmt(best[1]) : '<span class="muted">not sold</span>'}</td>
        <td class="num">${buy.length || '—'}</td>
        <td class="num">${sell[0] ? fmt(sell[0][1]) : '—'}</td>
        <td>${shop ? `<div>${esc(shop.n)}</div><div class="sub">${esc(shop.at)}</div>` : ''}</td>
      </tr>
      ${open ? `<tr class="detail"><td colspan="${COLS}">${itemDetail(it, buy, sell)}</td></tr>` : ''}`;
    }).join('')}</tbody>`;
}

function itemDetail(it, buy, sell) {
  const rows = (list, label) => list.length ? `
    <table class="inner"><thead><tr><th>Shop</th><th>System</th><th class="num">${label}</th><th>Reported</th></tr></thead>
    <tbody>${list.map(([tid, price, at], i) => {
      const s = itShop(tid);
      return `<tr class="${i === 0 ? 'top' : ''}"><td><div class="loc">${esc(s.n)}</div><div class="sub">${esc(s.at)}</div></td><td>${esc(s.sys || '')}</td><td class="num">${fmt(price)}</td><td class="${ageClass(at)}">${ago(at)}</td></tr>`;
    }).join('')}</tbody></table>` : '<p class="sub">None reported.</p>';
  return `<div class="explorer">
    <div><h3>Where to buy (${buy.length}) <span class="sub">· aUEC</span></h3>${rows(buy, 'Price')}</div>
    <div><h3>Shops that buy it from you (${sell.length})</h3>${rows(sell, 'Pays')}</div>
  </div>`;
}

$('it-table').addEventListener('click', (e) => {
  if (!itData) return;
  const th = e.target.closest('th[data-sort]');
  if (th) {
    const key = th.dataset.sort;
    const col = IT_COLUMNS.find((c) => c.key === key);
    const first = col.num ? 'desc' : 'asc';
    if (itSort?.key !== key) itSort = { key, dir: first };
    else if (itSort.dir === first) itSort = { key, dir: first === 'desc' ? 'asc' : 'desc' };
    else itSort = null;
    return renderItems();
  }
  const tr = e.target.closest('tr[data-item]');
  if (tr) {
    const id = Number(tr.dataset.item);
    itOpen = itOpen === id ? null : id;
    renderItems();
  }
});

let itTyping = null;
$('it-search').addEventListener('input', () => { clearTimeout(itTyping); itTyping = setTimeout(() => { itOpen = null; renderItems(); saveItemPrefs(); }, 150); });
$('it-section').addEventListener('change', () => { if (!itData) return; fillItemCategories(); renderItems(); saveItemPrefs(); });
['it-cat', 'it-system'].forEach((id) => $(id).addEventListener('change', () => { if (itData) { renderItems(); saveItemPrefs(); } }));

function itemsFromHash() {
  if (location.hash.startsWith('#/items')) loadItems();
}
window.addEventListener('hashchange', itemsFromHash);
itemsFromHash();
