// SC Companion — "Your setup": the ship, cargo space, budget and location every tool uses.
//
// You enter them once (the setup card in the menu and on the front page opens a dialog), and the
// tools' own fields follow: Sell Finder and Best Routes share the cargo space and budget, the
// Sell Finder uses your location, and Quantum Travel your ship. Changing one of those fields in a
// tool changes the setup too, so everything stays in step. Choosing a ship fills in its cargo space.
// Saved in your browser like the rest of the site's settings.

(() => {
  const SETUP_KEY = 'sc-companion-setup';
  const $ = (id) => document.getElementById(id);
  const LINKS = {
    cargo: ['s-cargo', 'p-cargo'],
    budget: ['s-budget', 'p-budget'],
    location: ['s-location'],
    ship: ['tr-ship'],
  };

  let setup = (() => { try { return JSON.parse(localStorage.getItem(SETUP_KEY)) || {}; } catch { return {}; } })();
  const save = () => { try { localStorage.setItem(SETUP_KEY, JSON.stringify(setup)); } catch {} };
  window.scSetup = setup; // tools.js reads the ship when Quantum Travel first opens

  const money = (n) => (n == null ? '' : Number(n).toLocaleString('en-US'));
  const hasOption = (sel, v) => v != null && v !== '' && [...sel.options].some((o) => o.value === String(v));

  // Puts a value in a tool's field and lets the tool react, as if you had typed it there.
  function setField(id, value) {
    const el = $(id);
    if (!el) return;
    const v = id.endsWith('budget') ? money(value) : value == null ? '' : String(value);
    if (el.tagName === 'SELECT' && !hasOption(el, v)) return;
    if (el.value === v) return;
    el.value = v;
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  }
  function apply(key) {
    for (const id of LINKS[key]) setField(id, setup[key]);
  }
  // The other tools catch up a moment after you stop typing, so each key press doesn't redraw them all.
  const pending = {};
  function update(key, value, from) {
    setup[key] = value;
    window.scSetup = setup;
    save();
    render();
    clearTimeout(pending[key]);
    pending[key] = setTimeout(() => { for (const id of LINKS[key]) if (id !== from) setField(id, setup[key]); }, 250);
  }

  // ---------- ships ----------
  const shipById = (id) => (typeof shipsData !== 'undefined' && shipsData?.ships.find((s) => s.id === id)) || null;

  async function ships() {
    if (typeof loadShips === 'function' && typeof shipsData !== 'undefined' && !shipsData) await loadShips(); // ships.js
    return (typeof shipsData !== 'undefined' && shipsData?.ships) || null;
  }

  // A new ship brings its cargo space (ships without a cargo grid keep the cargo you entered).
  function chooseShip(id, from) {
    const ship = shipById(id);
    update('ship', id || '', from);
    if (ship) setup.shipName = ship.n; // shown before the ship list has loaded
    else if (!id) delete setup.shipName;
    save();
    if (ship?.cargo > 0) update('cargo', Math.round(ship.cargo));
    render();
  }

  // ---------- the card (menu and front page) ----------
  function locationName() {
    if (typeof terminalsById === 'undefined' || !setup.location) return '';
    const t = terminalsById.get(Number(setup.location));
    return t ? terminalName(t) : '';
  }

  function render() {
    const ship = shipById(setup.ship);
    const name = ship?.n || setup.shipName || '';
    const facts = [
      setup.cargo ? `${fmt(setup.cargo)} SCU` : null,
      setup.budget ? `${fmt(setup.budget)} aUEC` : 'No budget limit',
    ].filter(Boolean);
    const where = locationName();
    const html = `
      <div class="setup-ship"><svg class="icon" aria-hidden="true"><use href="#i-ship"/></svg>${name ? `<b>${esc(name)}</b>` : '<span class="muted">No ship chosen</span>'}</div>
      <div class="setup-facts"><span>${facts.map(esc).join('</span><span>')}</span></div>
      ${where ? `<div class="setup-where"><svg class="icon" aria-hidden="true"><use href="#i-pin"/></svg><span>${esc(where)}</span></div>` : ''}`;
    document.querySelectorAll('.setup-card .setup-body').forEach((el) => { el.innerHTML = html; });
  }

  // ---------- the dialog ----------
  const dialog = $('setup-dialog');

  async function openDialog() {
    $('su-cargo').value = setup.cargo ?? '';
    $('su-budget').value = money(setup.budget);
    const loc = $('su-location');
    loc.innerHTML = $('s-location').innerHTML;
    if (hasOption(loc, setup.location)) loc.value = String(setup.location);
    loc.disabled = !loc.options.length;
    dialog.showModal();

    const sel = $('su-ship');
    const note = $('su-ship-note');
    if (sel.options.length <= 1) {
      sel.disabled = true;
      note.textContent = 'Loading ships…';
      const list = await ships();
      sel.disabled = false;
      if (list) {
        const byName = list.filter((s) => s.kind === 'ship').sort((a, b) => a.n.localeCompare(b.n));
        sel.innerHTML = '<option value="">No ship chosen</option>' + byName.map((s) => `<option value="${esc(s.id)}">${esc(s.n)}${s.cargo ? ` · ${fmt(s.cargo)} SCU` : ''}</option>`).join('');
        note.textContent = '';
      } else {
        note.textContent = "The ship list didn't load. Enter your cargo space below.";
      }
    }
    if (hasOption(sel, setup.ship)) sel.value = setup.ship;
  }

  document.addEventListener('click', (e) => {
    if (e.target.closest('.setup-edit')) openDialog();
  });
  // A click on the dimmed page around the dialog closes it.
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

  $('su-ship').addEventListener('change', (e) => {
    chooseShip(e.target.value);
    $('su-cargo').value = setup.cargo ?? '';
  });
  $('su-cargo').addEventListener('input', (e) => {
    const n = Math.round(Number(e.target.value));
    if (n > 0) update('cargo', n);
  });
  $('su-budget').addEventListener('input', (e) => update('budget', num(e.target))); // num: app.js, reads 250k too
  $('su-location').addEventListener('change', (e) => update('location', e.target.value));

  // ---------- the tools' own fields ----------
  // Only what you type or pick yourself counts here: the changes this file makes are not "trusted" events.
  const fieldKey = new Map(Object.entries(LINKS).flatMap(([key, ids]) => ids.map((id) => [id, key])));
  const onField = (e) => {
    if (!e.isTrusted) return;
    const key = fieldKey.get(e.target.id);
    if (!key) return;
    if (key === 'ship') return chooseShip(e.target.value, e.target.id);
    if (key === 'cargo') { const n = Math.round(Number(e.target.value)); if (n > 0) update(key, n, e.target.id); return; }
    if (key === 'budget') return update(key, num(e.target), e.target.id);
    if (e.target.value) update(key, e.target.value, e.target.id);
  };
  document.addEventListener('input', onField);
  document.addEventListener('change', onField);

  // Once the trade data and its saved settings are in place: a first visit starts the setup from
  // those settings, later visits put the setup back into every tool.
  window.addEventListener('trade-ready', () => {
    if (setup.cargo == null) {
      setup.cargo = num($('s-cargo')) || num($('p-cargo')) || null;
      setup.budget = num($('p-budget')) ?? num($('s-budget'));
      setup.location = $('s-location').value || null;
      save();
    }
    apply('cargo');
    apply('budget');
    apply('location');
    render();
  });

  render();
  // The ship's name is shown from the saved setup; the ship list loads only when it's needed.
})();
