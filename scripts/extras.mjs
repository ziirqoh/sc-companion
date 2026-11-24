// Extra data for the Mining Companion, the Item Finder and the Quantum Travel planner, all from the UEX API.
//
// - data/mining.json  (every run, small): refinery methods, each refinery's yield bonus per ore and its capacity,
//                     and the terminals that buy raw ore and gems.
// - data/items.json   (about once a day): every item sold or bought in game shops (armour, weapons, components,
//                     clothing…), its category, size and maker, and each shop's price.
// - data/travel.json  (about once a day): reported quantum distances between locations in Stanton, Pyro and Nyx,
//                     the jump points, and the services at each location.
//
// Each returns the previous file when UEX fails, so the site keeps working.

const UEX_API = 'https://api.uexcorp.space/2.0';
const MAX_AGE_MS = 23 * 60 * 60 * 1000;
export const ITEMS_FORMAT = 1;
export const TRAVEL_FORMAT = 1;
const LIVE_SYSTEMS = [68, 64, 55]; // Stanton, Pyro, Nyx

async function api(getJson, endpoint) {
  const body = await getJson(`${UEX_API}/${endpoint}`);
  if (body.status !== 'ok') throw new Error(`${endpoint}: ${body.status}`);
  return body.data;
}

const placeOf = (t) => {
  const where = t.space_station_name || t.city_name || t.outpost_name || t.poi_name;
  const body = t.moon_name || t.planet_name;
  return [t.star_system_name, body, where].filter(Boolean).join(' › ');
};
const shortTerminal = (t) => ({ n: t.displayname || t.name, sys: t.star_system_name || null, at: placeOf(t), o: t.id_orbit || null });

// Terminals are shared by mining, items and travel; fetched once per run.
let terminalsCache = null;
async function allTerminals(getJson) {
  if (!terminalsCache) terminalsCache = await api(getJson, 'terminals');
  return terminalsCache;
}

// ---------- mining ----------

export async function updateMining({ previous, getJson, now = Date.now() }) {
  try {
    const [methods, yields, capacities, raw, terminals] = await Promise.all([
      api(getJson, 'refineries_methods'),
      api(getJson, 'refineries_yields'),
      api(getJson, 'refineries_capacities'),
      api(getJson, 'commodities_raw_prices_all'),
      allTerminals(getJson),
    ]);
    const byId = new Map(terminals.map((t) => [t.id, t]));
    const used = new Set([...yields, ...capacities, ...raw].map((x) => x.id_terminal));
    const terms = {};
    for (const id of used) { const t = byId.get(id); if (t) terms[id] = shortTerminal(t); }
    const out = {
      fetchedAt: now,
      methods: methods.map((m) => ({ n: m.name, c: m.code, y: m.rating_yield, cost: m.rating_cost, spd: m.rating_speed })),
      // [ore commodity id, refinery terminal id, yield bonus %, reported at]
      yields: yields.map((y) => [y.id_commodity, y.id_terminal, y.value, y.date_modified]),
      // refinery terminal id -> capacity (as reported on UEX)
      capacity: Object.fromEntries(capacities.map((c) => [c.id_terminal, c.value])),
      // [commodity id, commodity name, terminal id, sell price per SCU, reported at]
      raw: raw.filter((r) => r.price_sell > 0).map((r) => [r.id_commodity, r.commodity_name, r.id_terminal, r.price_sell, r.date_modified]),
      terminals: terms,
    };
    console.log(`Mining: ${out.methods.length} methods, ${out.yields.length} yield reports, ${out.raw.length} raw prices.`);
    return out;
  } catch (err) {
    console.error(`Mining fetch failed: ${err.message}`);
    process.exitCode = 1;
    return previous;
  }
}

// ---------- items ----------

export async function updateItems({ previous, getJson, now = Date.now() }) {
  if (previous?.format === ITEMS_FORMAT && now - previous.fetchedAt < MAX_AGE_MS) {
    console.log(`Items: reusing data from ${new Date(previous.fetchedAt).toISOString()}.`);
    return previous;
  }
  try {
    const [categories, prices, terminals] = await Promise.all([
      api(getJson, 'categories'),
      api(getJson, 'items_prices_all'),
      allTerminals(getJson),
    ]);
    const cats = categories.filter((c) => c.type === 'item' && c.is_game_related);
    const usedCats = new Set(prices.map((p) => p.id_category));

    // Size and maker come from the item lists, one call per category (only the categories that have prices).
    const meta = new Map();
    let failed = 0;
    for (const c of cats.filter((c) => usedCats.has(c.id))) {
      try {
        for (const it of await api(getJson, `items?id_category=${c.id}`)) meta.set(it.id, it);
      } catch { failed++; }
    }

    const byId = new Map(terminals.map((t) => [t.id, t]));
    const items = new Map();
    const terms = {};
    for (const p of prices) {
      if (!(p.price_buy > 0) && !(p.price_sell > 0)) continue;
      const m = meta.get(p.id_item);
      if (m && (m.is_exclusive_pledge || m.is_exclusive_subscriber || m.is_exclusive_concierge)) continue;
      if (!items.has(p.id_item)) {
        items.set(p.id_item, {
          i: p.id_item, n: m?.name || p.item_name, c: p.id_category,
          s: m?.size && m.size !== '0' ? m.size : null, mk: m?.company_name || null,
          b: [], sl: [],
        });
      }
      const it = items.get(p.id_item);
      if (p.price_buy > 0) it.b.push([p.id_terminal, p.price_buy, p.date_modified]);
      if (p.price_sell > 0) it.sl.push([p.id_terminal, p.price_sell, p.date_modified]);
      const t = byId.get(p.id_terminal);
      if (t && !terms[t.id]) terms[t.id] = shortTerminal(t);
    }
    for (const it of items.values()) {
      it.b.sort((a, b) => a[1] - b[1]);
      it.sl.sort((a, b) => b[1] - a[1]);
    }
    const list = [...items.values()].sort((a, b) => a.n.localeCompare(b.n));
    console.log(`Items: ${list.length} items in ${usedCats.size} categories${failed ? `, ${failed} category lists failed` : ''}.`);
    return {
      format: ITEMS_FORMAT,
      fetchedAt: now,
      categories: Object.fromEntries(cats.filter((c) => usedCats.has(c.id)).map((c) => [c.id, [c.section, c.name]])),
      terminals: terms,
      items: list,
    };
  } catch (err) {
    console.error(`Items fetch failed: ${err.message}`);
    process.exitCode = 1;
    return previous;
  }
}

// ---------- travel ----------

export async function updateTravel({ previous, getJson, now = Date.now() }) {
  if (previous?.format === TRAVEL_FORMAT && now - previous.fetchedAt < MAX_AGE_MS) {
    console.log(`Travel: reusing data from ${new Date(previous.fetchedAt).toISOString()}.`);
    return previous;
  }
  try {
    const [jumps, terminals, ...perSystem] = await Promise.all([
      api(getJson, 'jump_points'),
      allTerminals(getJson),
      ...LIVE_SYSTEMS.map((id) => api(getJson, `orbits_distances?id_star_system=${id}`)),
    ]);
    // Locations are orbits (planets, Lagrange points, gateways, stations in open space), keyed by UEX orbit id.
    const orbits = {};
    const dist = new Map(); // "a>b" with a < b -> [a, b, Gm, game version]
    for (const d of perSystem.flat()) {
      const a = d.id_orbit_origin, b = d.id_orbit_destination;
      const gm = Number(d.distance);
      if (!a || !b || a === b || !(gm > 0)) continue;
      orbits[a] ||= { n: d.orbit_origin_name, sys: d.star_system_origin_name };
      orbits[b] ||= { n: d.orbit_destination_name, sys: d.star_system_destination_name };
      const key = a < b ? `${a}>${b}` : `${b}>${a}`;
      const prev = dist.get(key);
      // Keep the report from the newest game version.
      if (!prev || String(d.game_version).localeCompare(String(prev[3]), undefined, { numeric: true }) > 0) {
        dist.set(key, [Math.min(a, b), Math.max(a, b), gm, d.game_version]);
      }
    }
    // What you can do at each location: the terminals there.
    const services = {};
    for (const t of terminals) {
      if (!t.id_orbit || !orbits[t.id_orbit] || !t.is_available_live) continue;
      const s = (services[t.id_orbit] ||= { refuel: 0, repair: 0, refinery: 0, cargo: 0, shop: 0, ships: 0, medical: 0, places: [] });
      if (t.is_refuel || t.type === 'fuel') s.refuel = 1;
      if (t.is_repair) s.repair = 1;
      if (t.type === 'refinery' || t.is_refinery) s.refinery = 1;
      if (t.type === 'commodity' || t.is_cargo_center) s.cargo = 1;
      if (t.type === 'item' || t.is_shop_fps) s.shop = 1;
      if (t.type === 'vehicle_buy' || t.type === 'vehicle_rent' || t.is_shop_vehicle) s.ships = 1;
      if (t.is_medical) s.medical = 1;
      const where = t.space_station_name || t.city_name || t.outpost_name || t.moon_name;
      if (where && !s.places.includes(where)) s.places.push(where);
    }
    const out = {
      format: TRAVEL_FORMAT,
      fetchedAt: now,
      orbits,
      dist: [...dist.values()].map(([a, b, gm]) => [a, b, gm]),
      jumps: jumps.map((j) => ({ from: j.star_system_origin_name, to: j.star_system_destination_name, o: j.id_orbit_origin, n: j.orbit_origin_name, od: j.id_orbit_destination })),
      services,
    };
    console.log(`Travel: ${Object.keys(orbits).length} locations, ${out.dist.length} distances, ${out.jumps.length} jump points.`);
    return out;
  } catch (err) {
    console.error(`Travel fetch failed: ${err.message}`);
    process.exitCode = 1;
    return previous;
  }
}
