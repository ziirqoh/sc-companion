// Builds data/armor.json for the Armor tab: every helmet, core (torso), arms, legs, backpack and undersuit
// with its stats from the Star Citizen Wiki API (read from the game files), plus the in-game shops that sell it
// and buy it back, from the UEX item prices in data/items.json. Refreshed about once a day.
// Which missions give each blueprint comes from sc-craft.tools (sccraft.mjs).

import { updateCraftTools, updateCraftLoot } from './sccraft.mjs';

const WIKI_API = 'https://api.star-citizen.wiki/api/v2';
const MAX_AGE_MS = 23 * 60 * 60 * 1000;
export const ARMOR_FORMAT = 5;

// Wiki item type -> our slot, and the UEX item categories for that slot (see items.json "categories").
const SLOTS = {
  Char_Armor_Helmet: 'helmet',
  Char_Armor_Torso: 'core',
  Char_Armor_Arms: 'arms',
  Char_Armor_Legs: 'legs',
  Char_Armor_Backpack: 'backpack',
  Char_Armor_Undersuit: 'undersuit',
};
const UEX_CATS = { 1: 'arms', 2: 'backpack', 3: 'helmet', 4: 'legs', 5: 'core', 24: 'undersuit' };

async function getAllPages(getJson, endpoint) {
  const out = [];
  for (let page = 1; ; page++) {
    const body = await getJson(`${WIKI_API}/${endpoint}${endpoint.includes('?') ? '&' : '?'}page%5Bsize%5D=200&page%5Bnumber%5D=${page}`);
    out.push(...body.data);
    if (page >= (body.meta?.last_page || 1)) return out;
  }
}

const round = (n, d = 0) => (n == null || isNaN(n) ? null : Math.round(n * 10 ** d) / 10 ** d);
// "Less damage taken", in %, from a damage multiplier (0.6 -> 40).
const cut = (m) => (m == null ? null : round((1 - m) * 100));
// Picture from the wiki (starcitizen.tools, sometimes cstone.space), without the common prefix to keep the file small.
const WIKI_MEDIA = 'https://media.starcitizen.tools/';
function picture(it) {
  const im = it.images?.[0];
  const url = (im?.thumbnail_url || im?.original_url || '').replace(/\?.*$/, '');
  if (!url) return null;
  return url.startsWith(WIKI_MEDIA) ? url.slice(WIKI_MEDIA.length) : url;
}
const nameKey = (s) => s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();

// Light / Medium / Heavy / Super heavy, or the kind of suit or helmet.
function weightClass(type, sub) {
  if (/super heavy/i.test(type)) return 'Super heavy';
  for (const w of ['Heavy', 'Medium', 'Light']) if (new RegExp(w, 'i').test(type)) return w;
  if (/flight|racing/i.test(type)) return 'Flight';
  if (/heavy/i.test(sub)) return 'Heavy';
  if (/light/i.test(sub)) return 'Light';
  if (/medium/i.test(sub)) return 'Medium';
  return null;
}

// What you can carry on the armour piece: weapons, magazines, grenades, gadgets, medpens.
function carrySlots(ports) {
  const c = { pri: 0, sec: 0, side: 0, mag: 0, thr: 0, util: 0, med: 0 };
  for (const p of ports || []) {
    const n = p.display_name || '';
    if (/Weapon \(Primary\)/i.test(n)) c.pri++;
    else if (/Weapon \(Secondary\)/i.test(n)) c.sec++;
    else if (/Weapon \(Sidearm\)/i.test(n)) c.side++;
    else if (/Magazine/i.test(n)) c.mag++;
    else if (/Throwable/i.test(n)) c.thr++;
    else if (/Utility/i.test(n)) c.util++;
    else if (/Consumable/i.test(n)) c.med++;
  }
  for (const k of Object.keys(c)) if (!c[k]) delete c[k];
  return c;
}

function shapeArmor(it) {
  const slot = SLOTS[it.type];
  const dd = Object.fromEntries((it.description_data || []).map((x) => [x.name, x.value]));
  const cl = it.suit_armor || it.clothing || {};
  const dr = cl.damage_resistance_map || {};
  const type = dd['Item Type'] || null;
  const out = {
    n: it.name.trim(),
    id: it.slug || it.uuid,
    u: it.uuid, // game id, to look up loot places; removed before saving
    p: slot,
    w: weightClass(type || '', it.sub_type || ''),
    k: type,
    mk: it.manufacturer?.name && it.manufacturer.name !== 'Unknown Manufacturer' ? it.manufacturer.name : null,
    m: round(it.mass, 1),
    // Less damage taken, in %: physical (bullets), energy (lasers), distortion, thermal, biochemical, stun, impact (falls, collisions).
    r: dr.physical != null ? {
      ph: cut(dr.physical), en: cut(dr.energy), di: cut(dr.distortion), th: cut(dr.thermal),
      bi: cut(dr.biochemical), st: cut(dr.stun), im: cut(dr.impact),
    } : null,
    t: cl.temp_resistance_min != null || cl.temp_resistance_max != null ? [round(cl.temp_resistance_min), round(cl.temp_resistance_max)] : null,
    rad: cl.radiation_resistance ? [round(cl.radiation_resistance.maximum_radiation_capacity), round(cl.radiation_resistance.radiation_dissipation_rate, 1)] : null,
    // Storage in µSCU (1 SCU = 1,000,000 µSCU).
    cap: it.inventory?.scu_converted ? round(it.inventory.scu_converted) : null,
    sig: cl.signature?.infrared || cl.signature?.electromagnetic ? { ir: round(cl.signature.infrared) || 0, em: round(cl.signature.electromagnetic) || 0 } : null,
    g: cl.gforce_resistance ? round(cl.gforce_resistance * 100) : null, // % change in G-force tolerance
    c: carrySlots(it.ports),
    core: dd['Core Compatibility'] || null, // backpacks: which cores they fit on
    img: picture(it),
    rar: it.rarity || null,
    loot: !!it.is_lootable,
    craft: !!it.is_craftable,
  };
  for (const k of Object.keys(out)) if (out[k] == null || (typeof out[k] === 'object' && !Object.keys(out[k]).length)) delete out[k];
  return out;
}

// ---------- How to get a piece you can't buy: its crafting recipe, and the missions that unlock or give it ----------

const SYSTEMS = ['Stanton', 'Pyro', 'Nyx', 'Castra', 'Terra'];
const missionKey = (m) => `${m.t}|${m.g || ''}`;
function missionInfo(m) {
  const sys = new Set((m.star_systems || []).map((s) => (typeof s === 'string' ? s : s?.name)).filter(Boolean));
  for (const s of SYSTEMS) if (new RegExp(s, 'i').test(m.debug_name || '')) sys.add(s);
  return {
    t: (m.title || '').trim(), g: m.mission_giver || m.faction?.name || null,
    sys: [...sys].sort(), il: !!m.illegal, r: m.reward_max || m.reward_min || null,
  };
}
// The same mission is listed once per system or difficulty: one entry, with every system.
function addMission(map, nk, m) {
  const info = missionInfo(m);
  if (!info.t) return;
  if (!map.has(nk)) map.set(nk, new Map());
  const byKey = map.get(nk);
  const k = missionKey(info);
  const had = byKey.get(k);
  if (!had) byKey.set(k, info);
  else {
    had.sys = [...new Set([...had.sys, ...info.sys])].sort();
    had.r = Math.max(had.r || 0, info.r || 0) || null;
  }
}
async function pool(list, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) await fn(list[i++]); }));
}

// Recipes (from the blueprints) and missions for the armour names in `names`.
// Mission item rewards need one request per mission, so they are only read again after a game patch.
async function updateSources({ names, previous, getJson }) {
  const recipes = new Map();
  for (const bp of await getAllPages(getJson, 'blueprints')) {
    if (!SLOTS[bp.output?.type]) continue;
    const nk = nameKey(bp.output_name || '');
    if (!names.has(nk) || recipes.has(nk)) continue;
    recipes.set(nk, {
      t: bp.craft_time_label || null,
      d: bp.is_available_by_default ? 1 : 0,
      i: (bp.ingredients || []).map((x) => (x.quantity_scu != null ? [x.name, round(x.quantity_scu, 3), 'SCU'] : [x.name, x.quantity ?? null])),
    });
  }
  const unlocks = new Map();
  for (const m of await getAllPages(getJson, 'missions?filter%5Bhas_blueprints%5D=true')) {
    for (const b of m.blueprints || []) {
      const nk = nameKey(b.name || '');
      if (recipes.has(nk)) addMission(unlocks, nk, m);
    }
  }
  const all = await getAllPages(getJson, 'missions');
  const version = all.find((m) => m.game_version)?.game_version || null;
  let rewards;
  if (version && previous?.rewardsVersion === version && previous.rewards) {
    rewards = new Map(Object.entries(previous.rewards).map(([nk, list]) => [nk, new Map(list.map((x) => [missionKey(x), x]))]));
  } else {
    rewards = new Map();
    let failed = 0;
    await pool(all, 6, async (m) => {
      try {
        const d = (await getJson(m.link)).data || {};
        const got = [...(d.reward_groups || []).flatMap((g) => g.items || []), ...(d.reward_items || [])];
        for (const it of got) { const nk = nameKey(it.name || ''); if (names.has(nk)) addMission(rewards, nk, d); }
      } catch { failed++; }
    });
    if (failed > all.length / 10) throw new Error(`mission rewards: ${failed} of ${all.length} requests failed`);
    console.log(`Armor: read the rewards of ${all.length} missions (${failed} failed).`);
  }
  return { recipes, unlocks, rewards, version };
}

export async function updateArmor({ previous, items, getJson, now = Date.now() }) {
  if (previous?.format === ARMOR_FORMAT && now - previous.fetchedAt < MAX_AGE_MS && previous.pricesAt === items?.fetchedAt) {
    console.log(`Armor: reusing data from ${new Date(previous.fetchedAt).toISOString()}.`);
    return previous;
  }
  try {
    // Stats change only with a game patch: reuse them for a day, but re-attach prices whenever items.json changes.
    let armor;
    let missions = previous?.missions || [];
    let msrc = previous?.msrc || null;
    let ct = previous?.ct || null;
    let ltv = previous?.ltv || null;
    const rebuilt = !(previous?.format === ARMOR_FORMAT && now - previous.fetchedAt < MAX_AGE_MS);
    if (!rebuilt) {
      armor = previous.armor.map(({ b, sl, ...a }) => a);
    } else {
      armor = [];
      for (const type of Object.keys(SLOTS)) {
        const list = await getAllPages(getJson, `items?filter%5Btype%5D=${type}`);
        for (const it of list) {
          if (!it.name || /placeholder|\[|<=|^@/i.test(it.name)) continue;
          armor.push(shapeArmor(it));
        }
      }
      // Recipes and missions, for pieces that can be crafted or are given by missions.
      try {
        const s = await updateSources({ names: new Set(armor.map((a) => nameKey(a.n))), previous: previous?.msrc, getJson });
        const list = [];
        const index = new Map();
        const ref = (byKey) => [...(byKey?.values() || [])].map((m) => {
          const k = missionKey(m);
          if (!index.has(k)) { index.set(k, list.length); list.push(m); }
          return index.get(k);
        });
        for (const a of armor) {
          const nk = nameKey(a.n);
          const rc = s.recipes.get(nk);
          if (rc) { a.rc = { ...rc }; const m = ref(s.unlocks.get(nk)); if (m.length) a.rc.m = m; }
          const rw = ref(s.rewards.get(nk));
          if (rw.length) a.rw = rw;
        }
        missions = list;
        msrc = { rewardsVersion: s.version, rewards: Object.fromEntries([...s.rewards].map(([nk, byKey]) => [nk, [...byKey.values()]])) };
        console.log(`Armor: ${s.recipes.size} recipes, ${list.length} missions.`);
      } catch (err) {
        console.error(`Armor recipes and missions failed: ${err.message}`);
        const old = new Map((previous?.armor || []).map((a) => [`${a.p}|${nameKey(a.n)}`, a]));
        for (const a of armor) { const o = old.get(`${a.p}|${nameKey(a.n)}`); if (o?.rc) a.rc = o.rc; if (o?.rw) a.rw = o.rw; }
      }
      // Blueprints from sc-craft.tools: the missions that give each one, where, and the standing you need.
      try {
        ct = await updateCraftTools({ previous: previous?.ct, getJson, nameKey });
      } catch (err) {
        console.error(`sc-craft.tools blueprints failed: ${err.message}`);
      }
      if (ct?.bp) {
        const no = new Set(ct.no || []);
        for (const a of armor) {
          const nk = nameKey(a.n);
          if (ct.bp[nk]) a.bp = ct.bp[nk];
          else if (no.has(nk)) a.bp = { no: 1 };
        }
      }
    }

    // Shop prices from UEX, matched by name within the same slot.
    const prices = new Map();
    for (const it of items?.items || []) {
      const slot = UEX_CATS[it.c];
      if (slot) prices.set(`${slot}|${nameKey(it.n)}`, it);
    }
    const terms = {};
    let matched = 0;
    for (const a of armor) {
      const u = prices.get(`${a.p}|${nameKey(a.n)}`);
      if (!u) continue;
      matched++;
      a.b = u.b;
      a.sl = u.sl;
      for (const [tid] of [...u.b, ...u.sl]) if (items.terminals[tid]) terms[tid] = items.terminals[tid];
    }
    // Keep one entry per name (the game files sometimes list a piece twice).
    const seen = new Set();
    armor = armor.filter((a) => { const k = `${a.p}|${nameKey(a.n)}`; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => a.n.localeCompare(b.n));
    console.log(`Armor: ${armor.length} pieces, ${matched} with shop prices.`);

    // Where the lootable pieces no shop sells can be found (sc-craft.tools map, PTU build), when the stats were just re-read.
    if (rebuilt) {
      const keyOf = (a) => `${a.p}|${nameKey(a.n)}`;
      const oldLoot = new Map((previous?.armor || []).filter((a) => Array.isArray(a.lt)).map((a) => [keyOf(a), a.lt]));
      try {
        const pieces = armor.filter((a) => a.loot && !a.b?.length && a.u).map((a) => ({ key: keyOf(a), uuid: a.u }));
        const r = await updateCraftLoot({ pieces, previous: previous?.ltv, known: oldLoot, getJson });
        ltv = { version: r.version, places: r.places };
        for (const a of armor) { const lt = r.found.get(keyOf(a)); if (lt) a.lt = lt; }
      } catch (err) {
        console.error(`sc-craft.tools loot failed: ${err.message}`);
        if (ltv) for (const a of armor) { const lt = oldLoot.get(keyOf(a)); if (lt) a.lt = lt; }
      }
    }
    for (const a of armor) delete a.u;
    return {
      format: ARMOR_FORMAT,
      fetchedAt: previous?.format === ARMOR_FORMAT && now - previous.fetchedAt < MAX_AGE_MS ? previous.fetchedAt : now,
      pricesAt: items?.fetchedAt || null,
      terminals: terms,
      missions,
      msrc,
      ct,
      ltv,
      armor,
    };
  } catch (err) {
    console.error(`Armor fetch failed: ${err.message}`);
    process.exitCode = 1;
    return previous;
  }
}
