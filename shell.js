// SC Companion — the app shell: the sidebar menu on small screens, and "Jump to a tool" (Ctrl K).
// The list of tools is read from the page's own menus each time it opens, so it's always in the chosen language.

(() => {
  const $ = (id) => document.getElementById(id);
  const sidebar = $('sidebar');
  const scrim = $('scrim');
  const menuBtn = $('menu-btn');

  // ---------- sidebar drawer (below 1024 px) ----------
  function openMenu() {
    sidebar.classList.add('open');
    scrim.hidden = false;
    menuBtn.setAttribute('aria-expanded', 'true');
    sidebar.querySelector('.main-nav .tab.active, .main-nav .tab')?.focus();
  }
  function closeMenu() {
    if (!sidebar.classList.contains('open')) return;
    sidebar.classList.remove('open');
    scrim.hidden = true;
    menuBtn.setAttribute('aria-expanded', 'false');
  }
  menuBtn.addEventListener('click', openMenu);
  $('menu-close').addEventListener('click', () => { closeMenu(); menuBtn.focus(); });
  scrim.addEventListener('click', closeMenu);
  window.addEventListener('hashchange', closeMenu);

  // On a narrow screen the tab bar scrolls sideways: keep the current tab in view.
  function showActiveTab() {
    const tab = document.querySelector('.page.active .sub-nav .tab.active');
    const bar = tab?.parentElement;
    if (!bar || bar.scrollWidth <= bar.clientWidth) return;
    const left = tab.offsetLeft - bar.offsetLeft;
    if (left < bar.scrollLeft || left + tab.offsetWidth > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = left - 8;
  }
  window.addEventListener('hashchange', showActiveTab);
  showActiveTab();

  // ---------- jump to a tool ----------
  const input = $('jump-input');
  const list = $('jump-list');
  let items = [];
  let shown = [];
  let active = 0;

  const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const tr = (s) => (typeof translate === 'function' && translate(s)) || s;
  const iconOf = (page) => document.querySelector(`.main-nav .tab[data-page="${page}"] use`)?.getAttribute('href') || '#i-arrow';

  // Every tool: the sub-tabs of each section, or the section itself when it has none.
  function collect() {
    const out = [];
    document.querySelectorAll('.main-nav .tab').forEach((nav) => {
      const page = nav.dataset.page;
      const section = nav.querySelector('span')?.textContent.trim() || nav.textContent.trim();
      const tabs = document.querySelectorAll(`#page-${page} .sub-nav .tab`);
      if (!tabs.length) out.push({ name: section, section: '', href: nav.getAttribute('href'), icon: iconOf(page) });
      tabs.forEach((t) => out.push({ name: t.textContent.trim(), section, href: t.getAttribute('href'), icon: iconOf(page) }));
    });
    return out;
  }

  function render() {
    const q = fold(input.value.trim());
    // With nothing typed, the tools you used last come first.
    const byRecent = [...recentItems(items), ...items.filter((it) => !recent.includes(it.href))];
    shown = q ? items.filter((it) => fold(`${it.name} ${it.section}`).includes(q)) : byRecent;
    active = Math.min(active, Math.max(shown.length - 1, 0));
    list.innerHTML = shown.length
      ? shown.map((it, i) => `<li role="option" id="jump-${i}" data-i="${i}" class="${i === active ? 'active' : ''}" aria-selected="${i === active}"><svg class="icon" aria-hidden="true"><use href="${it.icon}"/></svg><span>${esc(it.name)}</span>${it.section ? `<span class="jump-section">${esc(it.section)}</span>` : ''}</li>`).join('')
      : `<li class="none">${tr('No tool matches')}</li>`;
    input.setAttribute('aria-activedescendant', shown.length ? `jump-${active}` : '');
    list.querySelector('li.active')?.scrollIntoView({ block: 'nearest' });
  }

  function open() {
    items = collect();
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    render();
  }
  function close() {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
  }
  function go(i) {
    const it = shown[i];
    if (!it) return;
    close();
    input.value = '';
    input.blur();
    location.hash = it.href.replace(/^#/, '');
  }

  input.addEventListener('focus', open);
  input.addEventListener('input', () => { active = 0; if (list.hidden) open(); else render(); });
  input.addEventListener('blur', () => setTimeout(close, 120)); // let a click on the list land first
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (list.hidden) open();
      if (shown.length) active = (active + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length;
      render();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(active);
    } else if (e.key === 'Escape') {
      close();
      input.blur();
    }
  });
  list.addEventListener('mousedown', (e) => {
    const li = e.target.closest('li[data-i]');
    if (!li) return;
    e.preventDefault();
    go(Number(li.dataset.i));
  });

  // Ctrl K (or ⌘K), or "/" when you're not typing somewhere, opens the search. Escape closes the menu.
  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest?.('input, select, textarea, [contenteditable]');
    if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
      e.preventDefault();
      closeMenu();
      input.focus();
      input.select();
    } else if (e.key === 'Escape') closeMenu();
  });

  // ---------- recent tools ----------
  // The last tools you opened: first in the search, and "Pick up where you left off" on the front page.
  const RECENT_KEY = 'sc-companion-recent';
  let recent = (() => { try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch { return []; } })();

  function recentItems(all) {
    return recent.map((href) => all.find((it) => it.href === href)).filter(Boolean);
  }
  function currentTool() {
    const page = document.querySelector('.page.active');
    if (!page || page.id === 'page-home') return null;
    const tab = page.querySelector('.sub-nav .tab.active');
    return (tab || document.querySelector(`.main-nav .tab[data-page="${page.id.slice(5)}"]`))?.getAttribute('href') || null;
  }
  function remember() {
    const href = currentTool();
    if (!href) return;
    recent = [href, ...recent.filter((h) => h !== href)].slice(0, 6);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(recent)); } catch {}
  }
  function renderRecent() {
    const list = recentItems(collect()).slice(0, 4);
    $('home-recent-wrap').hidden = !list.length;
    $('home-recent').innerHTML = list.map((it) => `<a class="recent-item" href="${esc(it.href)}"><svg class="icon" aria-hidden="true"><use href="${it.icon}"/></svg><span><b>${esc(it.name)}</b>${it.section ? `<small>${esc(it.section)}</small>` : ''}</span></a>`).join('');
  }

  // ---------- instructions folded to two lines ----------
  // Each tool's instructions show their first two lines; "Show more" opens the rest.
  document.querySelectorAll('.hint').forEach((hint) => {
    hint.classList.add('clamp');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'link-btn hint-toggle';
    btn.hidden = true;
    btn.textContent = 'Show more';
    btn.addEventListener('click', () => {
      const open = hint.classList.toggle('clamp') === false;
      btn.textContent = open ? 'Show less' : 'Show more';
      btn.setAttribute('aria-expanded', String(open));
    });
    btn.setAttribute('aria-expanded', 'false');
    hint.after(btn);
  });
  function fitHints() {
    document.querySelectorAll('.page.active .hint.clamp').forEach((hint) => {
      if (!hint.offsetParent) return; // a tab that isn't showing
      hint.nextElementSibling.hidden = hint.scrollHeight <= hint.clientHeight + 1;
    });
  }

  // ---------- "More options" says how many are on ----------
  function isChanged(el) {
    if (el.type === 'checkbox') return el.checked !== el.defaultChecked;
    if (el.tagName === 'SELECT') {
      const first = [...el.options].find((o) => o.defaultSelected) || el.options[0];
      return !!first && el.value !== first.value;
    }
    return el.value !== el.defaultValue;
  }
  function countOptions(details) {
    const n = [...details.querySelectorAll('select, input')].filter(isChanged).length;
    details.querySelector('.opt-count').textContent = n ? String(n) : '';
  }
  const countAll = () => document.querySelectorAll('details.more-options').forEach(countOptions);
  ['input', 'change'].forEach((type) => document.addEventListener(type, (e) => {
    const d = e.target.closest?.('details.more-options');
    if (d) countOptions(d);
  }));
  window.addEventListener('trade-ready', countAll); // the saved settings are in place (app.js)

  // ---------- wide tables ----------
  // Mark a table that runs past its box on the right or left; style.css fades that edge.
  const WIDE = '.table-wrap, .plan';
  function markScroll(wrap) {
    const room = wrap.scrollWidth - wrap.clientWidth;
    const x = Math.abs(wrap.scrollLeft);
    wrap.classList.toggle('more-right', room > 1 && x < room - 1);
    wrap.classList.toggle('more-left', room > 1 && x > 1);
  }
  // Watch each box and its table: either one changing size (new rows, a wider column, a page shown) re-checks it.
  const sizes = new ResizeObserver((entries) => entries.forEach((e) => {
    const wrap = e.target.closest(WIDE);
    if (wrap) markScroll(wrap);
  }));
  const watched = new WeakSet();
  function watchTables(root) {
    const wraps = [...(root.matches?.(WIDE) ? [root] : []), ...root.querySelectorAll(WIDE)];
    for (const wrap of wraps) {
      if (watched.has(wrap)) continue;
      watched.add(wrap);
      sizes.observe(wrap);
      const table = wrap.querySelector(':scope > table');
      if (table) sizes.observe(table);
    }
  }
  watchTables(document);
  // Some tools build their tables later (ship loadouts, armor kits, ship stores).
  new MutationObserver((records) => records.forEach((r) => r.addedNodes.forEach((n) => { if (n.nodeType === 1) watchTables(n); })))
    .observe(document.body, { childList: true, subtree: true });
  document.addEventListener('scroll', (e) => {
    if (e.target.matches?.(WIDE)) markScroll(e.target);
  }, true);

  // ---------- on every page change ----------
  function onRoute() {
    remember();
    if (!$('page-home').classList.contains('active')) { fitHints(); countAll(); return; }
    renderRecent();
  }
  window.addEventListener('hashchange', onRoute);
  window.addEventListener('resize', () => requestAnimationFrame(fitHints));
  // After a language switch (i18n.js has already translated the page): new text, new lengths.
  $('lang-select').addEventListener('change', () => { renderRecent(); requestAnimationFrame(fitHints); });
  onRoute();
})();
