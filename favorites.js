// SC Companion — Favorites: star anything (armour pieces and sets, ships, items, commodities) and find it again
// on the Favorites page, one tab per kind. Saved in this browser only (localStorage), nothing is sent anywhere.

const FAV_KEY = 'sc-companion-favs';
const FAV_KINDS = ['armor', 'armorset', 'ships', 'items', 'commodities'];

// { kind: [{ id, n }] }, newest first. The name is kept so a favourite still shows if the data changes.
let favs = (() => {
  try {
    const f = JSON.parse(localStorage.getItem(FAV_KEY)) || {};
    return Object.fromEntries(FAV_KINDS.map((k) => [k, Array.isArray(f[k]) ? f[k].filter((x) => x && x.id != null) : []]));
  } catch { return Object.fromEntries(FAV_KINDS.map((k) => [k, []])); }
})();
const saveFavs = () => { try { localStorage.setItem(FAV_KEY, JSON.stringify(favs)); } catch {} };

const favHas = (kind, id) => favs[kind]?.some((x) => String(x.id) === String(id));
const favCount = () => FAV_KINDS.reduce((n, k) => n + favs[k].length, 0);

// The star button that goes next to a name. Clicking it never opens the row it sits in.
function favStar(kind, id, name) {
  const on = favHas(kind, id);
  return `<button type="button" class="fav-star${on ? ' on' : ''}" data-fav-kind="${kind}" data-fav-id="${esc(String(id))}" data-fav-name="${esc(name || '')}" aria-pressed="${on}" title="${on ? 'Remove from favorites' : 'Add to favorites'}"><svg class="icon" aria-hidden="true"><use href="#i-star"/></svg></button>`;
}

function favToggle(kind, id, name) {
  const list = favs[kind];
  const i = list.findIndex((x) => String(x.id) === String(id));
  if (i >= 0) list.splice(i, 1);
  else list.unshift({ id, n: name });
  saveFavs();
  const on = i < 0;
  document.querySelectorAll(`.fav-star[data-fav-kind="${kind}"]`).forEach((b) => {
    if (b.dataset.favId !== String(id)) return;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
    b.setAttribute('title', on ? 'Remove from favorites' : 'Add to favorites');
  });
  favBadge();
  if (location.hash.startsWith('#/favorites')) renderFavs();
}

function favBadge() {
  const el = $('fav-badge');
  if (el) el.textContent = favCount() || '';
}

// Capture phase, so the click stops here and the table row under the star doesn't open or close.
document.addEventListener('click', (e) => {
  const b = e.target.closest('.fav-star');
  if (!b) return;
  e.preventDefault();
  e.stopPropagation();
  const kind = b.dataset.favKind;
  const id = kind === 'items' || kind === 'commodities' ? Number(b.dataset.favId) : b.dataset.favId;
  favToggle(kind, id, b.dataset.favName);
}, true);

// ---------- the Favorites page ----------

const FAV_TABS = {
  armor: { kinds: ['armorset', 'armor'], empty: 'No favorite armor yet.', how: 'Click the star next to a piece or a full set in the Armor List.', go: ['#/armor/list', 'Open the Armor List'] },
  ships: { kinds: ['ships'], empty: 'No favorite ship yet.', how: 'Click the star next to a ship in the Ship Database.', go: ['#/ships', 'Open the Ship Database'] },
  items: { kinds: ['items'], empty: 'No favorite item yet.', how: 'Click the star next to an item in the Item Finder.', go: ['#/items', 'Open the Item Finder'] },
  commodities: { kinds: ['commodities'], empty: 'No favorite commodity yet.', how: 'Click the star next to a commodity in the Commodity Guide.', go: ['#/trade/commodities', 'Open the Commodity Guide'] },
};
const FAV_HEADINGS = { armorset: 'Armor sets', armor: 'Armor pieces', ships: 'Ships', items: 'Items', commodities: 'Commodities' };

// Each kind needs its own data file: download it the first time, then draw again.
const favLoaders = {
  armor: () => (typeof arData !== 'undefined' && arData) || typeof loadArmor !== 'function' ? null : loadArmor(),
  ships: () => (typeof shipsData !== 'undefined' && shipsData) || typeof loadShips !== 'function' ? null : loadShips(),
  items: () => (typeof itData !== 'undefined' && itData) || typeof loadItems !== 'function' ? null : loadItems(),
};
const favReady = { armor: () => !!arData, armorset: () => !!arData, ships: () => !!shipsData, items: () => !!itData, commodities: () => !!data };
const favLoaderOf = { armor: 'armor', armorset: 'armor', ships: 'ships', items: 'items' };
const favWaiting = new Set();

function favEnsure(kind) {
  const l = favLoaderOf[kind];
  if (!l || favWaiting.has(l)) return;
  const p = favLoaders[l]();
  if (!p) return;
  favWaiting.add(l);
  Promise.resolve(p).finally(() => { favWaiting.delete(l); if (location.hash.startsWith('#/favorites')) renderFavs(); });
}

const favPrice = (n, what = 'aUEC') => `<b>${fmt(n)}</b> <span class="sub">${what}</span>`;

// One card: picture, name (opens it where it lives), a line or two about it, and the star to remove it.
function favCard(kind, fav) {
  const star = favStar(kind, fav.id, fav.n);
  const open = (inner) => `<button type="button" class="fav-open" data-open-kind="${kind}" data-open-id="${esc(String(fav.id))}">${inner}</button>`;
  const card = (pic, title, lines) => `<div class="fav-card">${pic ? `<div class="fav-pic">${pic}</div>` : ''}<div class="fav-body">${open(title)}${lines.filter(Boolean).map((l) => `<div class="fav-line">${l}</div>`).join('')}</div>${star}</div>`;
  const gone = () => `<div class="fav-card gone"><div class="fav-body"><div class="fav-title" data-no-i18n>${esc(fav.n || String(fav.id))}</div><div class="fav-line sub">Not in the current data. It may have been renamed or removed from the game.</div></div>${star}</div>`;
  const name = (n, sub) => `<span class="fav-title" data-no-i18n>${esc(n)}</span>${sub ? `<span class="sub" data-no-i18n>${esc(sub)}</span>` : ''}`;

  if (kind === 'armor') {
    const a = arData.byKey.get(fav.id);
    if (!a) return gone();
    const best = arBuy(a)[0];
    const shop = best && arShop(best[0]);
    return card(arPic(a, 120, 'ar-thumb'), name(a.n, a.mk), [
      `<span>${AR_SLOTS[a.p]}</span>${a.w ? ` · <span>${esc(a.w)}</span>` : ''}${a.r?.ph != null ? ` · <span>${a.r.ph}% physical</span>` : ''}`,
      best ? `${favPrice(best[1])} <span class="sub" data-no-i18n>${esc(shop.n)}</span>` : arSetWhere([a]),
    ]);
  }
  if (kind === 'armorset') {
    const s = arSetByKey(fav.id);
    if (!s) return gone();
    const pieces = setPieces(s);
    const unsold = pieces.filter((a) => !a.b?.length);
    const cost = pieces.reduce((n, a) => n + (arBuy(a)[0]?.[1] || 0), 0);
    return card(`<div class="ab-set-pieces">${pieces.map((a) => arPic(a, 120, 'ar-thumb')).join('')}</div>`, name(s.name, [s.w, s.mk].filter(Boolean).join(' · ')), [
      pieces.map((a) => `<span>${AR_SLOTS[a.p]}</span>`).join(', '),
      unsold.length === pieces.length ? arSetWhere(pieces) : `${favPrice(cost)}${unsold.length ? ` <span class="sub">${unsold.length} not sold</span>` : ''}`,
    ]);
  }
  if (kind === 'ships') {
    const s = shipsData.ships.find((x) => x.id === fav.id);
    if (!s) return gone();
    const b = s.buy[0];
    return card(s.img ? `<img src="${esc(s.img)}" alt="" loading="lazy" onerror="this.remove()">` : '', name(s.n, s.mk), [
      [s.career, s.role].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join(' · ') + (s.cargo ? ` · <span>${fmt1(s.cargo)} SCU</span>` : ''),
      b ? `${favPrice(b.p)} <span class="sub" data-no-i18n>${esc(b.t)}</span>` : '<span class="sub">Not sold in any in-game shop.</span>',
      s.pledge?.onSale ? `<span class="sub">Pledge $${fmt(s.pledge.price)}</span>` : '',
    ]);
  }
  if (kind === 'items') {
    const it = itData.items.find((x) => x.i === fav.id);
    if (!it) return gone();
    const best = it.b[0];
    const shop = best && itShop(best[0]);
    const [sec, cat] = itCat(it);
    return card('', name(it.n, it.mk), [
      `<span>${esc(cat)}</span>${sec !== cat ? ` · <span>${esc(sec)}</span>` : ''}`,
      best ? `${favPrice(best[1])} <span class="sub" data-no-i18n>${esc(shop.n)}${shop.sys ? ` · ${esc(shop.sys)}` : ''}</span>` : '<span class="sub">not sold</span>',
      it.sl[0] ? `<span class="sub">Sells back for</span> ${favPrice(it.sl[0][1])}` : '',
    ]);
  }
  if (kind === 'commodities') {
    const c = commoditiesById.get(fav.id);
    if (!c) return gone();
    const buy = data.prices.filter((p) => p.id_commodity === c.id && p.price_buy > 0).sort((a, b) => a.price_buy - b.price_buy)[0];
    const sell = sellByCommodity.get(c.id)?.[0];
    return card('', name(c.name, c.code), [
      c.kind ? `<span>${esc(c.kind)}</span>` : '',
      buy ? `<span class="sub">Cheapest to buy</span> ${favPrice(buy.price_buy, 'aUEC/SCU')} <span class="sub" data-no-i18n>${esc(buy.terminal_name)}</span>` : '',
      sell ? `<span class="sub">Best sell price</span> ${favPrice(sell.price_sell, 'aUEC/SCU')} <span class="sub" data-no-i18n>${esc(sell.terminal_name)}</span>` : '<span class="sub">No shop buys it.</span>',
    ]);
  }
  return '';
}

function favSection(kind, heading) {
  const list = favs[kind];
  if (!list.length) return '';
  if (!favReady[kind]()) {
    favEnsure(kind);
    return `${heading ? `<h3 class="fav-head">${FAV_HEADINGS[kind]} <span class="sub">(${list.length})</span></h3>` : ''}<p class="sub">Loading…</p>`;
  }
  return `${heading ? `<h3 class="fav-head">${FAV_HEADINGS[kind]} <span class="sub">(${list.length})</span></h3>` : ''}<div class="fav-grid">${list.map((f) => favCard(kind, f)).join('')}</div>`;
}

function favEmpty(tab) {
  const t = FAV_TABS[tab];
  return `<div class="fav-empty"><p>${t.empty}</p><p class="sub"><span>${t.how}</span></p><a class="button ghost" href="${t.go[0]}">${t.go[1]}</a></div>`;
}

function renderFavs() {
  favBadge();
  if (!$('fav-all')) return;
  // All: every kind, each under its heading.
  const total = favCount();
  $('fav-all').innerHTML = total
    ? `<p class="sub fav-summary">${total === 1 ? '1 favorite' : `${fmt(total)} favorites`}</p>` + ['armorset', 'armor', 'ships', 'items', 'commodities'].map((k) => favSection(k, true)).join('')
    : `<div class="fav-empty"><p>No favorites yet.</p><p class="sub"><span>Click the star next to any armour, set, ship, item or commodity to keep it here.</span></p></div>`;
  for (const [tab, t] of Object.entries(FAV_TABS)) {
    const n = t.kinds.reduce((s, k) => s + favs[k].length, 0);
    $(`fav-${tab}`).innerHTML = n ? t.kinds.map((k) => favSection(k, t.kinds.length > 1)).join('') : favEmpty(tab);
  }
}

// Opens a favourite where it lives, with the filters cleared so it is in the list, and scrolls to it.
function favOpen(kind, id) {
  const scrollTo = (sel) => setTimeout(() => document.querySelector(sel)?.scrollIntoView({ block: 'start' }), 80);
  if (kind === 'armor' || kind === 'armorset') {
    ['ar-slot', 'ar-class', 'ar-system', 'ar-colour'].forEach((x) => { $(x).value = ''; });
    $('ar-sold').checked = false;
    $('ar-view').value = '';
    arReturn = null;
    arPage = 0;
    if (kind === 'armor') {
      arSetOnly = null;
      arOpen = id;
      $('ar-search').value = arData?.byKey.get(id)?.n || '';
      location.hash = '#/armor/list';
    } else {
      arOpen = null;
      arSetOnly = id;
      $('ar-search').value = '';
      // A history step marked as a set, so the set view's popstate check keeps it; Back returns to Favorites.
      window.history.pushState({ arSet: id }, '', '#/armor/list');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
    saveArmorPrefs();
    if (typeof renderSwatches === 'function') renderSwatches('ar-colour', 'ar-colours');
    if (arData) renderArmor();
    return scrollTo(kind === 'armor' ? '#ar-table tr.selected' : '#ar-setbar');
  }
  if (kind === 'ships') {
    ['sh-search', 'sh-kind', 'sh-career', 'sh-size', 'sh-maker', 'sh-buy', 'sh-players'].forEach((x) => { $(x).value = ''; });
    openShip = null; // showShipFromHash opens it and scrolls to it
    location.hash = `#/ships/${encodeURIComponent(id)}`;
    return;
  }
  if (kind === 'items') {
    $('it-search').value = itData?.items.find((x) => x.i === id)?.n || '';
    $('it-section').value = '';
    if (itData) fillItemCategories();
    $('it-cat').value = '';
    $('it-system').value = '';
    itOpen = id;
    saveItemPrefs();
    location.hash = '#/items';
    if (itData) renderItems();
    return scrollTo('#it-table tr.selected');
  }
  if (kind === 'commodities') {
    $('c-filter').value = '';
    $('c-kind').value = '';
    openCommodity = id;
    explorer = { buyId: null, sellId: null, scu: null };
    location.hash = '#/trade/commodities';
    if (data) renderCommodities();
    return scrollTo('#c-table tr.selected');
  }
}

$('page-favorites').addEventListener('click', (e) => {
  const b = e.target.closest('.fav-open');
  if (!b) return;
  const kind = b.dataset.openKind;
  const id = kind === 'items' || kind === 'commodities' ? Number(b.dataset.openId) : b.dataset.openId;
  favOpen(kind, id);
});

function favsFromHash() {
  if (location.hash.startsWith('#/favorites')) renderFavs();
}
window.addEventListener('hashchange', favsFromHash);
favsFromHash();
favBadge();
