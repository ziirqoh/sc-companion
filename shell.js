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
    shown = q ? items.filter((it) => fold(`${it.name} ${it.section}`).includes(q)) : items;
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
})();
