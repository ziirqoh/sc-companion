// Runs every 15 minutes on GitHub Actions (see .github/workflows/update-data.yml).
// Fetches the latest UEX data, adds it to the 24 h history, and writes the site plus its data to an output folder.
//
//   node scripts/update-data.mjs <out-dir>
//
// The previous history is read back from the published site (SITE_URL), so nothing has to be committed.
// It also republishes the ship database (data/ships.json) and the parts database for the Loadout Builder
// (data/loadout.json), both refreshed about once a day (see ships.mjs and loadout.mjs), and the data in extras.mjs:
// data/mining.json every run, data/items.json and data/travel.json about once a day,
// and data/armor.json (armor.mjs: stats about once a day, shop prices whenever items.json changes).

import { createRequire } from 'node:module';
import { mkdir, writeFile, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { updateShips } from './ships.mjs';
import { updateLoadout } from './loadout.mjs';
import { updateMining, updateItems, updateTravel } from './extras.mjs';
import { updateArmor } from './armor.mjs';

const require = createRequire(import.meta.url);
const { UEX_API, shapeData, appendSnapshot } = require('../shape.js');

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.argv[2] || '_site');
const SITE_URL = process.env.SITE_URL || 'https://ziirqoh.github.io/sc-companion';
const SITE_FILES = ['index.html', 'style.css', 'i18n.js', 'app.js', 'salvage.js', 'ships.js', 'loadout.js', 'multisell.js', 'mining.js', 'items.js', 'favorites.js', 'tools.js', 'contracts.js', 'finder.js', 'armor.js', 'a11y.js', 'setup.js', 'shell.js', 'shape.js',
  'logo.svg', 'favicon-32.png', 'apple-touch-icon.png', 'icon-512.png', 'site.webmanifest'];

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'sc-companion-updater' }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

async function getApi(endpoint) {
  const body = await getJson(`${UEX_API}/${endpoint}`);
  if (body.status !== 'ok') throw new Error(`${endpoint}: ${body.status}`);
  return body.data;
}

// Last published file, or null on the very first run.
async function getPublished(name) {
  try { return await getJson(`${SITE_URL}/data/${name}?t=${Date.now()}`); } catch { return null; }
}

const now = Date.now();
let latest;
let uexVehicles = null;
let history = await getPublished('history.json');

try {
  const [commodities, terminals, prices, vehicles] = await Promise.all([
    getApi('commodities'),
    getApi('terminals?type=commodity'),
    getApi('commodities_prices_all'),
    getApi('vehicles'),
  ]);
  uexVehicles = vehicles;
  latest = shapeData({ commodities, terminals, prices, vehicles }, now);
  history = appendSnapshot(history, prices, now);
  console.log(`UEX: ${prices.length} prices, ${terminals.length} terminals, ${latest.vehicles.length} salvage ships. History: ${history.times.length} snapshots.`);
} catch (err) {
  // UEX is down: republish the last good data so the site keeps working, and fail the run so it shows up in Actions.
  console.error(`UEX fetch failed: ${err.message}`);
  latest = await getPublished('latest.json');
  if (!latest) throw new Error('No UEX data and nothing published yet.');
  process.exitCode = 1;
}

const ships = await updateShips({ previous: await getPublished('ships.json'), uexVehicles, getJson, now });
const loadout = await updateLoadout({ previous: await getPublished('loadout.json'), ships: ships?.ships, version: ships?.version, getJson, now });
const mining = await updateMining({ previous: await getPublished('mining.json'), getJson, now });
const items = await updateItems({ previous: await getPublished('items.json'), getJson, now });
const armor = await updateArmor({ previous: await getPublished('armor.json'), items, getJson, now });
const travel = await updateTravel({ previous: await getPublished('travel.json'), getJson, now });

await mkdir(path.join(OUT, 'data'), { recursive: true });
for (const file of SITE_FILES) await copyFile(path.join(ROOT, file), path.join(OUT, file));
await writeFile(path.join(OUT, 'data', 'latest.json'), JSON.stringify(latest));
await writeFile(path.join(OUT, 'data', 'history.json'), JSON.stringify(history || { times: [], series: {} }));
await writeFile(path.join(OUT, 'data', 'meta.json'), JSON.stringify({ fetchedAt: latest.fetchedAt, snapshots: history?.times.length || 0 }));
if (ships) await writeFile(path.join(OUT, 'data', 'ships.json'), JSON.stringify(ships));
if (loadout) await writeFile(path.join(OUT, 'data', 'loadout.json'), JSON.stringify(loadout));
if (mining) await writeFile(path.join(OUT, 'data', 'mining.json'), JSON.stringify(mining));
if (items) await writeFile(path.join(OUT, 'data', 'items.json'), JSON.stringify(items));
if (armor) await writeFile(path.join(OUT, 'data', 'armor.json'), JSON.stringify(armor));
if (travel) await writeFile(path.join(OUT, 'data', 'travel.json'), JSON.stringify(travel));
await writeFile(path.join(OUT, '.nojekyll'), '');
console.log(`Wrote site to ${OUT}`);
