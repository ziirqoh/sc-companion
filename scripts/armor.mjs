// Builds data/armor.json for the Armor tab: every helmet, core (torso), arms, legs, backpack and undersuit
// with its stats from the Star Citizen Wiki API (read from the game files), plus the in-game shops that sell it
// and buy it back, from the UEX item prices in data/items.json. Refreshed about once a day.

const WIKI_API = 'https://api.star-citizen.wiki/api/v2';
const MAX_AGE_MS = 23 * 60 * 60 * 1000;
export const ARMOR_FORMAT = 2;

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
    const body = await getJson(`${WIKI_API}/${endpoint}&page%5Bsize%5D=200&page%5Bnumber%5D=${page}`);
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

export async function updateArmor({ previous, items, getJson, now = Date.now() }) {
  if (previous?.format === ARMOR_FORMAT && now - previous.fetchedAt < MAX_AGE_MS && previous.pricesAt === items?.fetchedAt) {
    console.log(`Armor: reusing data from ${new Date(previous.fetchedAt).toISOString()}.`);
    return previous;
  }
  try {
    // Stats change only with a game patch: reuse them for a day, but re-attach prices whenever items.json changes.
    let armor;
    if (previous?.format === ARMOR_FORMAT && now - previous.fetchedAt < MAX_AGE_MS) {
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
    return {
      format: ARMOR_FORMAT,
      fetchedAt: previous?.format === ARMOR_FORMAT && now - previous.fetchedAt < MAX_AGE_MS ? previous.fetchedAt : now,
      pricesAt: items?.fetchedAt || null,
      terminals: terms,
      armor,
    };
  } catch (err) {
    console.error(`Armor fetch failed: ${err.message}`);
    process.exitCode = 1;
    return previous;
  }
}
