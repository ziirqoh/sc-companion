// Blueprint sources from sc-craft.tools (https://sc-craft.tools): for each armour blueprint you can get in the
// current game, the missions that can give it (who offers them, where, the standing you need) or the event.
// Read again only when the live game version changes: about 70 requests, one at a time.

const BASE = 'https://sc-craft.tools/api';
const CLASSES = ['Undersuit', 'Light', 'Medium', 'Heavy', 'Backpack'].map((c) => `armour_class=${c}`).join('&');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// "Disable Outlaw Stronghold at ~mission(Location)" -> "Disable Outlaw Stronghold at [location]"
const SLOT_WORDS = { location: 'location', address: 'location', nearbylocation: 'location', defendlocationwrapperlocation: 'location', targetname: 'target', objects: 'cargo', ship: 'ship', contractor: 'contractor' };
// A title that is only a placeholder ("~mission(Contractor|DestroyProbeTitle)") reads as its second part: "Destroy Probe".
const readable = (s) => (/^~mission\([^)|]+\|(\w+?)(?:Title)?\)$/.test(s || '') ? s.replace(/^~mission\([^)|]+\|(\w+?)(?:Title)?\)$/, '$1').replace(/([a-z])([A-Z])/g, '$1 $2') : (s || '')).replace(/~mission\(([^)|]+)[^)]*\)/g, (_, k) => `[${SLOT_WORDS[k.toLowerCase()] || k.toLowerCase()}]`).replace(/\s+/g, ' ').trim();

// The kinds of place a mission sends you to, in plain words.
const PLACE_KINDS = {
  outposts: 'outposts', caves: 'caves', derelicts: 'derelicts', 'derelicts/inhabited_derelicts': 'derelicts', ugfs: 'underground facilities',
  asdfacilities: 'ASD facilities', distributioncentres: 'distribution centres', junksites: 'scrapyards', spaceport: 'spaceports',
  'system/asteroidclusters': 'asteroid clusters', 'system/asteroidbase': 'asteroid bases', 'system/spacestations': 'space stations',
  'system/jumppoints': 'jump points', 'system/landingzones': 'cities', 'system/commarrays': 'comm arrays', system: 'open space', events: 'events',
};
const MAX_PLACES = 8;

async function listBlueprints(getJson, version, ownable) {
  const out = [];
  for (let page = 1; ; page++) {
    const body = await getJson(`${BASE}/blueprints?page=${page}&limit=100&version=${encodeURIComponent(version)}${ownable ? '&ownable=1' : ''}&${CLASSES}`);
    out.push(...(body.items || []));
    if (page >= (body.pagination?.pages || 1)) return out;
    await pause(300);
  }
}

const isEvent = (m) => m.mission_type === 'Event' || m.category === 'Event';

// Where the mission is offered: "Stanton / ArcCorp, Pyro" -> Map(system -> Set of planets, or null for the whole system).
function offeredIn(m) {
  const by = new Map();
  const add = (sys, body) => {
    sys = (sys || '').replace(/ System$/i, '').trim();
    if (!sys) return;
    if (!body) by.set(sys, null);
    else if (by.get(sys) !== null) (by.get(sys) || by.set(sys, new Set()).get(sys)).add(body);
  };
  for (const part of (m.locations || '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const [sys, body] = part.split('/').map((s) => s.trim());
    add(sys, body);
  }
  if (!by.size) for (const l of m.requirements?.localities || []) add(l.name);
  return by;
}

// The same mission is listed once per standing tier or region: one entry, with every place and the lowest standing.
function mergeMissions(raw) {
  const byKey = new Map();
  // Some places name their moon by its code ("pyro5c"): the offer zones say what it's called ("Adir").
  const bodyName = new Map(raw.flatMap((m) => (m.offer_zones || []).filter((z) => z.kind === 'body' && z.key && z.name).map((z) => [z.key, z.name])));
  const planetOf = (p) => (p ? bodyName.get(p) || (/^[a-z]+\d+[a-z]?$/.test(p) ? null : p) : null);
  for (const m of raw) {
    const t = readable(m.name) || `${m.mission_type || 'Mission'} contract`;
    const key = `${t}|${m.contractor || ''}`;
    let e = byKey.get(key);
    if (!e) {
      e = { t, g: m.contractor || null, k: m.mission_type || null, lawful: false, illegal: false, offer: new Map(), places: new Map(), kinds: new Set(), st: null, sv: Infinity, ch: 0, ids: new Set() };
      byKey.set(key, e);
    }
    e.ids.add(m.mission_id);
    if (m.lawful) e.lawful = true; else e.illegal = true;
    for (const [sys, bodies] of offeredIn(m)) {
      if (bodies === null || e.offer.get(sys) === null) e.offer.set(sys, null);
      else { const s = e.offer.get(sys) || new Set(); bodies.forEach((b) => s.add(b)); e.offer.set(sys, s); }
    }
    for (const l of m.possible_locations || []) {
      if (PLACE_KINDS[l.category]) e.kinds.add(PLACE_KINDS[l.category]);
      if (!l.name || l.name.includes('~mission')) continue;
      const planet = planetOf(l.planet);
      e.places.set(l.name, planet && planet !== l.name ? `${l.name} · ${planet}` : l.name);
    }
    const sv = m.min_standing?.reputation ?? Infinity;
    if (m.min_standing?.name && sv < e.sv) { e.sv = sv; e.st = m.min_standing.name; }
    e.ch = Math.max(e.ch, Number(m.drop_chance) || 0);
  }
  return [...byKey.values()].map((e) => {
    const out = {
      t: e.t, g: e.g, k: e.k,
      il: e.illegal && !e.lawful ? 1 : 0,
      o: [...e.offer].map(([sys, bodies]) => (bodies?.size ? `${sys}: ${[...bodies].sort().join(', ')}` : sys)).sort(),
      at: [...e.places.values()].slice(0, MAX_PLACES),
      atn: e.places.size,
      ak: [...e.kinds].sort(),
      st: e.st,
      sv: e.sv === Infinity ? null : e.sv, // standing as a number, to list the easiest missions first
      ch: e.ch && e.ch < 1 ? Math.round(e.ch * 100) : null,
      ids: [...e.ids],
    };
    for (const k of Object.keys(out)) if (out[k] == null || (Array.isArray(out[k]) && !out[k].length) || out[k] === 0) delete out[k];
    return out;
  });
}

// Returns { version, missions, bp: { nameKey: { m?, d?, ev? } }, no: [nameKey] } — `no` lists blueprints that exist
// in the game files but that nothing gives in the current game. Reuses `previous` when the game version is the same.
export async function updateCraftTools({ previous, getJson, nameKey }) {
  const config = await getJson(`${BASE}/config`);
  const version = (config.versions || []).find((v) => v.channel === 'live' && v.active)?.version;
  if (!version) throw new Error('sc-craft.tools: no live game version');
  if (previous?.version === version && previous.bp) {
    console.log(`Blueprints: reusing sc-craft.tools data for ${version}.`);
    return previous;
  }
  const ownable = await listBlueprints(getJson, version, true);
  const every = await listBlueprints(getJson, version, false);
  if (!ownable.length) throw new Error('sc-craft.tools: no blueprints');

  // Mission details come with a blueprint's own page; many blueprints share a mission pool,
  // so read the few blueprints that together cover every mission.
  const needed = new Set(ownable.flatMap((b) => (b.missions || []).map((m) => m.mission_id)));
  const details = new Map();
  const read = async (id) => {
    if (details.has(id)) return details.get(id);
    const d = await getJson(`${BASE}/blueprints/${id}?version=${encodeURIComponent(version)}`);
    details.set(id, d);
    await pause(300);
    return d;
  };
  const raw = new Map();
  while (needed.size) {
    let best = null;
    let most = 0;
    for (const b of ownable) {
      const n = (b.missions || []).filter((m) => needed.has(m.mission_id)).length;
      if (n > most) { most = n; best = b; }
    }
    const d = await read(best.id);
    for (const m of d.missions || []) { raw.set(m.mission_id, m); needed.delete(m.mission_id); }
    for (const m of best.missions || []) needed.delete(m.mission_id); // listed but missing from the details
  }
  const usable = [...raw.values()].filter((m) => !m.not_for_release && !isEvent(m));
  const missions = mergeMissions(usable);
  const index = new Map();
  missions.forEach((m, i) => { for (const id of m.ids) index.set(id, i); delete m.ids; });

  const bp = {};
  for (const b of ownable) {
    const nk = nameKey(b.name || '');
    if (!nk || bp[nk]) continue;
    const m = [...new Set((b.missions || []).map((x) => index.get(x.mission_id)).filter((i) => i != null))];
    const entry = {};
    if (b.default_owned) entry.d = 1;
    if (m.length) entry.m = m;
    if (!entry.d && !m.length) {
      // Neither from the start nor from a mission: the details say which event gives it.
      const d = await read(b.id);
      const ev = [...(d.acquisition?.events || []).map((e) => e.name), ...(d.missions || []).filter(isEvent).map((x) => readable(x.name))].filter(Boolean);
      if (ev.length) entry.ev = [...new Set(ev)];
    }
    bp[nk] = entry;
  }
  const no = [...new Set(every.map((b) => nameKey(b.name || '')).filter((nk) => nk && !bp[nk]))];
  console.log(`Blueprints: ${Object.keys(bp).length} you can get, ${no.length} you can't, ${missions.length} missions (sc-craft.tools, ${version}, ${details.size} blueprint pages read).`);
  return { version, missions, bp, no };
}

// ---------- Loot: where a piece can be found, from the sc-craft.tools map ----------
// The map only exists for the PTU test build, so this says where loot is in that build, not in the live game.
// One request per piece; done again only when the map's version changes (new pieces are looked up as they appear).

const MAP_DATA = 'https://sc-craft.tools/map-data';

// Named places of one kind, from the map's places: a numbered series reads as one entry ("Farro Data Center (10) · Pyro IV").
function placeNames(keys, objects) {
  const byKey = new Map(objects.map((o) => [o.key, o]));
  const where = (o) => byKey.get(o.surface_body)?.name || (o.system ? o.system[0].toUpperCase() + o.system.slice(1) : null);
  const series = new Map();
  for (const o of keys.map((k) => byKey.get(k))) {
    if (!o?.name || !o.system) continue; // templates and unnamed places
    const at = where(o);
    const words = o.name.split(' ');
    const stem = words.length > 1 ? words.slice(0, -1).join(' ') : o.name;
    const k = `${stem}|${at}`;
    if (!series.has(k)) series.set(k, { stem, at, names: [] });
    series.get(k).names.push(o.name);
  }
  return [...series.values()].map((s) => {
    const name = s.names.length > 1 ? `${s.stem} (${s.names.length})` : s.names[0];
    return s.at ? `${name} · ${s.at}` : name;
  });
}

// `pieces`: [{ key, uuid }] to look up. `known`: Map key -> loot found by the previous run (same map version only).
// Returns { version, places: [{ s, t, p }], found: Map key -> [[place index, rarity], …] } — an empty list means no loot.
export async function updateCraftLoot({ pieces, previous, known, getJson, maxRequests = 1500 }) {
  const maps = await getJson(`${BASE}/map`);
  const version = maps?.[0]?.version;
  if (!version) throw new Error('sc-craft.tools: no map version');
  const same = previous?.version === version;
  const places = same ? [...(previous.places || [])] : [];
  const index = new Map(places.map((p, i) => [p.s, i]));
  const found = new Map(same ? known : []);
  const todo = pieces.filter((p) => !found.has(p.key)).slice(0, maxRequests);
  let objects = null; // the map's places, read once if a new kind of place turns up
  let failed = 0;
  for (const p of todo) {
    try {
      const d = await getJson(`${BASE}/map/${encodeURIComponent(version)}/loot/item/${encodeURIComponent(p.uuid)}`);
      const lt = [];
      for (const g of d.groups || []) {
        const keys = [...(d.poi_keys?.[g.location_type] || [])].sort();
        const sig = `${g.location_type}|${keys.join(',')}`;
        if (!index.has(sig)) {
          if (keys.length && !objects) objects = (await getJson(`${MAP_DATA}/${encodeURIComponent(version)}/map.json`)).objects || [];
          index.set(sig, places.length);
          places.push({ s: sig, t: g.label || g.location_type, p: keys.length ? placeNames(keys, objects) : [] });
        }
        lt.push([index.get(sig), g.rarity_label || g.rarity || null]);
      }
      found.set(p.key, lt);
    } catch (err) {
      if (/HTTP 404/.test(err.message)) found.set(p.key, []); // "No loot"
      else failed++;
    }
    await pause(250);
  }
  if (failed > Math.max(5, todo.length / 10)) throw new Error(`loot: ${failed} of ${todo.length} requests failed`);
  const withLoot = [...found.values()].filter((x) => x.length).length;
  console.log(`Loot: ${todo.length} pieces looked up (${failed} failed), ${withLoot} of ${found.size} with loot places (sc-craft.tools map ${version}).`);
  return { version, places, found };
}
