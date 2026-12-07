# SC Companion

A free Star Citizen helper website: static files (`index.html`, `style.css`, `i18n.js`, `shape.js`, `app.js`, `salvage.js`, `ships.js`, `loadout.js`, `multisell.js`, `finder.js`, `armor.js`, `mining.js`, `items.js`, `favorites.js`, `tools.js`, `contracts.js`, `a11y.js`, `setup.js`, `shell.js`) published on GitHub Pages, plus a scheduled job that keeps the data fresh.

Live site: https://ziirqoh.github.io/sc-companion/

The front page (`#/`) starts from what you want to do (sell your cargo, find a trade run, sell ore or salvage, choose a ship, gear up, plan a quantum jump, split the earnings), then shows the tools you used last, live picks for your setup (best buy where you are, best trade run, biggest margin, best ore and salvage prices) and a list of every tool.

**Your setup:** enter your ship, cargo space, budget and where you are once (the card on the front page and in the menu). Every tool that needs them uses them: the Sell Finder and Best Routes share the cargo space and budget, the Sell Finder starts where you are, and Quantum Travel uses your ship. Choosing a ship fills in its cargo space, and changing one of these in a tool changes the setup too. `setup.js` keeps them in step; they are saved in your browser.

**Typing less:** money fields take shortcuts (`250k` is 250,000, `1.5m` is 1,500,000). Each tool’s instructions show two lines with **Show more** for the rest, and the filters you need less often (in Best Routes and the Ship Database) are under **More options**, which shows how many of them are on. The tools are grouped under **Trade Companion** (`#/trade/...`), **Mining Companion** (`#/mining/...`), **Salvage Companion** (`#/salvage/...`), **Ships** (`#/ships/...`), the **Item Finder** (`#/items`), **Armor** (`#/armor/...`) and **Tools** (`#/tools/...`).

A sidebar on the left lists every section (on phones and small tablets it opens from the ☰ button) and shows how fresh the data is, when the next update is due and a Refresh button. Each section has a tab bar for its tools. The top bar has **Jump to a tool** (press Ctrl K, or /, and type a tool’s name), a dark/light theme switch (it follows your system setting until you choose) and a language menu (English, French, German, Spanish). `shell.js` runs the sidebar menu and the search. Tables use the whole screen width: when one is short of room its headers and place names wrap first, and one that is still too wide (the ship database on a laptop, any big table on a phone) fades at the side that has more columns; `shell.js` moves that fade as you scroll sideways. The page is written in English; `i18n.js` holds the translations and swaps the text as it appears. Place, commodity and ship names stay in English, as in the game. To translate new text, add a row to `STRINGS` in `i18n.js`.

**Accessibility:** text is at least 12 px, fields and buttons are at least 40 px tall with borders you can see, and colours meet WCAG contrast. Everything works with the keyboard: Tab reaches every link, button, table row and sortable column title, Enter or Space opens a row or sorts a column, and a visible ring shows where you are. `a11y.js` adds this to the tables the other scripts draw, and tells screen readers the sort order, whether a row is open and which tab is current. A "Skip to content" link appears on the first Tab, and animations stop when your system asks for reduced motion.

## Trade Companion

| Tab | What it does |
|---|---|
| **Sell Finder** | Choose your location. It lists every item the shop sells, with its price, current stock (▲▼ changes, 24 h chart) and the best place to sell it, plus your profit for your cargo and budget. Click an item to see every place that buys it. A section below shows what the shop buys from you. |
| **Multi-Sell** | Add up to 6 commodities you carry, with SCU and where you bought each one. It ranks the places that buy all of them by total profit (revenue minus what you paid, capped by each shop's demand), compares that with selling each at its own best place, and shows a commodity-by-commodity breakdown. You can sell anywhere, in one system, or at one place you choose. |
| **Best Routes** | Enter your investment and cargo space. It recommends what to buy, how many SCU, where to buy it and where to sell it, and can mix several goods on one route to fill your hold. Each route shows stock at the buy shop and demand at the sell shop. You can filter by start location, system, data age and illegal goods. |
| **Commodity Guide** | Lists every commodity with its kind, risks (illegal, QT-volatile, perishable, explosive), cheapest buy, best sell and a wiki link. |
| **Hauling Contracts** | Enter your hauling contracts (pay, SCU, your time estimate, stops). It ranks them by aUEC per hour, per SCU and per stop, and compares them with a commodity run from Best Routes with the same hold. |

## Mining Companion

| Tab | What it does |
|---|---|
| **Sell Ore** | Add the ore and gems you carry, raw or refined, in SCU (gems in cSCU: 0.25 SCU = 25 cSCU). It ranks the best single place to sell everything, compares that with selling each at its own best place, says when an ore can't be sold raw, and lists the best price for every ore as mined and refined. |
| **Refinery** | Choose an ore to see each refinery's yield bonus for it, its capacity and the best place nearby to sell the refined ore. Type in the refinery terminal's quote for each method (yield in cSCU as the terminal shows it, cost, time; it shows the yield in SCU too) to compare profit and profit per hour, and start a timer for the job. The refinery counts in cSCU, hundredths of an SCU (100 cSCU = 1 SCU): a note at the top of this tab, in the Refining Guide and in the Mining Guide explains it. |
| **Refining Guide** | Every ore, and the construction goods from mining and salvage (Construction Pieces, Material Rubble, Pebbles and Salvage, which refine into Construction Materials), most valuable first, in two groups. A box explains what yield, speed and cost mean and what to pick for the most output, for output per hour, or for speed. "What do you want most?" switches every row between: depends on what it's worth (default), the most output, good output not too long, as fast as possible, or the lowest cost. Each row says what to pick at the terminal (for example High yield · Slow · Cheap → Dinyx Solventation): the refining method to pick (the most yield for valuable ore, a balanced one for mid-value ore, a fast one for cheap ore, with an alternative), the refinery with the biggest yield bonus for it, and what it sells for refined and raw. Filter by star system. The nine methods are listed with their yield, cost and speed and what each one is for. "Compare quotes" opens the Refinery tab with that ore picked. |
| **Mining Guide** | Mining by hand, with a ROC or with a ship, step by step, lasers, modules and gadgets, refining and staying safe. |

Refined ore prices come from the trade data. Raw ore prices, refinery yield bonuses, capacities and methods come from `data/mining.json`, which `scripts/extras.mjs` builds on every run.

Rock scan signatures are not included: no source we checked publishes them for the current patch.

## Item Finder

The **Item Finder** (`#/items`) lists every item that players report in game shops: armour, weapons and attachments, clothing, ship components, mining heads, gadgets and more. Search, filter by kind, category and star system, and sort by price. Click an item for every shop that sells it and every shop that buys it back, with the age of each report. `scripts/extras.mjs` builds `data/items.json` about once a day from UEX. The page only downloads it when the tab is opened.

## Favorites

Click the ☆ star next to any armour piece or full set (Armor List), ship (Ship Database), item (Item Finder) or commodity (Commodity Guide) to add it to your favorites; click it again to remove it. The **Favorites** page (`#/favorites/...`, with the number of favorites in the menu) has a tab for **All favorites** and one each for armor, ships, items and commodities. Each favorite shows its picture, what it is and where to buy it cheapest (for commodities, the cheapest place to buy and the best place to sell); click its name to open it in its own tool, with the filters cleared so it is in the list. Favorites are saved in your browser (`localStorage`), never sent anywhere.

## Armor

| Tab | What it does |
|---|---|
| **Armor List** | Every helmet, core (torso), arms, legs, backpack and undersuit, with its picture and its stats from the game files: how much less damage you take from each damage type (physical, energy, distortion, thermal, biochemical, stun, impact), the coldest and hottest temperatures it handles, radiation protection, storage, the magazines, grenades, gadgets and weapons it carries, signature, mass, rarity, and whether it can be looted or crafted. Filter by piece, weight (light, medium, heavy), colour (pick a colour swatch; the colour is read from the piece's name, e.g. "Aqua" is blue and "Woodland" is camo), star system and "sold in shops", and sort by protection, temperature range, storage, magazines or price. The list shows 100 pieces per page, with page buttons above and below it. Click a piece to see what it's good for and its downsides (compared with the other pieces of the same kind), and every shop that sells it. Under the shops, **How to get it** shows the crafting recipe (ingredients, time, and whether you have the blueprint from the start, which event gives it, or which missions can give it: for each mission, who offers it, where it is offered, the standing you need and where it sends you, from sc-craft.tools; or that nothing gives the blueprint in the current game), the missions that give the piece as a reward, and whether it can be looted: for a piece no shop sells, the kinds of place it is looted in and how rare it is there (e.g. ASD facilities, rare: Farro Data Center (10) · Pyro IV), from the sc-craft.tools map of the PTU test build, or a general note when the map has nothing. Next to the shops, **Items from the same set** lists every piece of its set with its protection and cheapest price, and the price of the whole set: click a piece to jump to it, **Show the whole set** lists only that set's pieces, and **Build my armour with this set** opens a full kit built from the set. The **Full sets only** button switches the list to one row per armour set (core, arms and legs with the same name), with its pieces, protection, temperatures, storage, the price of the whole set and a shop that sells every piece; click a set to see each piece and its price, and, for the pieces no shop sells, how to get them: the missions that give their blueprints (pieces got the same way are listed together), the event, or loot. The set list's **Where** column says it in short: "craft: blueprint from missions", "loot", or "no known way in game". |
| **Build my armour** | Choose what the armour is for (combat and bunkers, cold places, hot places, mining/salvage/hauling, stealth, exploring), a weight or "best for the job", your budget for the whole kit, the star system and, if you like, "everything from one shop". It picks a full set (helmet, core, arms, legs, undersuit, and a backpack when it's worth it) that scores best for that activity within the budget, says why it chose each piece, shows a picture of each piece, and shows the protection on each part of your body, the temperatures every piece handles, storage, magazines, grenades, mass, the total and where to buy each piece. Under "Change a piece yourself" you can swap any piece; it warns when the backpack doesn't fit the core or when you have no helmet or undersuit. Below it, **Or choose an armour set** shows every armour set (core, arms and legs with the same name) as a card with its picture, its pieces, protection, temperatures and price, best for the job first, with a search box. Each set has one card for all its colour versions: click a coloured dot on the card to see that version. Pick a **Colour** swatch to show only the sets made in that colour; the automatic build then prefers pieces in that colour too. "Use this set" keeps the set's pieces (adding a matching helmet when it has none) and adds the best undersuit and backpack for the job. Tick **Include armour you can't buy** to add the pieces and sets that no shop sells (loot, rewards, events); the Armor List shows them too unless you tick "Sold in shops only". The kit is saved in your browser. |
| **Mission Blueprints** | (`#/armor/missions`) The other way round: every mission that can give an armour blueprint, each as a card with who offers it, where it is offered, the standing you need, whether it is illegal, the drop chance, and the armour it can give, grouped by set with pictures. Filter by mission giver, star system and armour weight, tick **Legal missions only**, search a mission, giver or armour name, and sort by easiest first (legal, low standing), most blueprints or name. Click a piece to open its set in the Armor List; Back returns to the missions. From sc-craft.tools. |
| **Armor Guide** | The pieces, light vs medium vs heavy, damage types, temperature and radiation, storage, and how to get armour (shops, loot, crafting). |

`scripts/armor.mjs` builds `data/armor.json`: the stats and pictures from the Star Citizen Wiki API about once a day (pictures load from starcitizen.tools, a few from cstone.space and the wiki CDN), and the shop prices from the UEX item prices in `data/items.json`, matched by name. It also adds each piece's crafting recipe (from the wiki's blueprints), the missions that unlock the blueprint, and the missions that give the piece as a reward. Mission rewards need one request per mission, so they are only read again when the game version changes. `scripts/sccraft.mjs` adds, from the [sc-craft.tools](https://sc-craft.tools) API, which missions give each armour blueprint (contractor, where it is offered, where it sends you, the standing you need, the drop chance), which blueprints come from an event, and which exist but nothing gives: about 70 requests, made only when the live game version changes. It also looks up, for each lootable piece no shop sells, where the sc-craft.tools map says it can be looted (kinds of place, rarity, and the named places from the map): that map exists only for the PTU test build, so the page says so. That is one request per piece (about 1,000, a quarter of a second apart), made when the map version changes; on other days only new pieces are looked up. The page only downloads it when the tab is opened.

## Tools

| Tab | What it does |
|---|---|
| **Crew Split** | Enter what a run earned, its costs and each crew member's shares and out-of-pocket spending. Everyone gets their money back first, then the profit is split by shares. It shows who sends what to whom, copies the split for a group chat, and can add the run to the Session Log. |
| **Timers** | Timers for refinery jobs, rentals and anything else, with quick presets. They keep counting while the page is closed, can notify you when they finish, and the Tools tab shows how many are running. |
| **Session Log** | Log each run's activity, earnings, costs and time. It totals profit by activity and shows which pays best per hour. Export it as CSV. |
| **Quantum Travel** | Choose where you are, where you're going and your ship (or a quantum speed). It shows the distance, a rough quantum travel time with that ship's drive, the route through jump points between systems, whether one tank of quantum fuel is enough, and what's at the destination. It also lists the nearest places with refuel, repair, a refinery, shops and more. |

Crew Split, Timers, the Session Log and the Hauling Contracts you enter are saved only in your browser. Quantum Travel uses `data/travel.json` (player-reported distances, jump points and services from UEX, built about once a day by `scripts/extras.mjs`) and the quantum drives in `data/ships.json`.

## Salvage Companion

| Tab | What it does |
|---|---|
| **Sell Salvage** | Enter how many SCU of RMC, Construction Materials and other salvage goods you carry. It ranks the best single place to sell all of it, compares that with selling each material at its own best price, and lists the top buyers for each material. You can fill the quantities from a salvage ship's capacity in one click. |
| **Salvage Ships** | Every salvage ship from UEX with cargo, crew, pad size and fracture limit, what a full hold of RMC is worth now, and a step-by-step guide for each ship. It also covers salvaging on foot with the multi-tool, Cambio and MaxLift. |
| **Cargo Crates** | For crates found in wrecks and derelicts: add what each crate holds and how many SCU. It ranks the best single place to sell everything, compares that with selling each item at its own best place, and shows the top buyers for each item. Illegal goods are flagged. It also explains where to find crates, how to take them and what is legal. |
| **Salvage Guide** | How salvage works, salvaging a wreck step by step, salvage contracts and how to complete them, legality, scraper modules, refining and selling, and where to start. It's written for Alpha 4.10 from the Star Citizen wiki. |

## Ships

### Ship Database

The **Ship Database** tab (`#/ships`, or `#/ships/<ship id>` to open one) lists every ship and ground vehicle: role, size, crew, cargo grids and largest box, speeds, agility, quantum drive and fuel, hull, armor and shields, signatures, every weapon, turret, missile rack and countermeasure, all components (size, grade, class), insurance, where to buy it (in-game shops with aUEC prices, and the RSI pledge store with its current price, warbond offers and packs), and where to rent it. Click a column title to sort.

Stats come from the [Star Citizen Wiki API](https://api.star-citizen.wiki) (read from the game files), plus UEX for landing pads and box sizes. `scripts/ships.mjs` builds `data/ships.json` about once a day; the other runs republish the previous file. The page only downloads it when the tab is opened.

You can also filter the list by **Players**: only ships with a seat for that many people.

### Ship Finder

The **Ship Finder** tab (`#/ships/finder`) picks a ship for your group. Choose how many players, what you want to do (combat PvE/PvP, cargo, mining, salvage, exploration, medical, passengers, racing, ground vehicles), your budget in aUEC, where you buy it (in game or pledge store), which star system or shop you buy it at in game (for example Teach's Ship Shop in Levski; the budget then uses that shop's price), the size, and whether you all fly in one ship or one ship each. It lists the ships that fit, best first, each with its crew range, who sits where (the pilot's guns, then one manned or remote turret per extra player, and how many turrets stay empty), the firepower your group can actually use, toughness (shield + hull + armor), agility, missiles, the price, every in-game shop that sells it (with its star system and price, cheapest marked) and the cheapest place to rent it, with links to the full specs and to the Loadout Builder's duel estimate. For combat, "Kind of fight" changes the weights: PvE favours firepower and toughness, PvP favours agility. Scores are percentiles among the ships that fit, so they compare options rather than rate a ship in absolute terms.

### Loadout Builder

The **Loadout Builder** tab (`#/ships/loadout/<ship id>`) lets you choose a ship and swap every part you can change in game: guns (pilot and turret), missiles on each rack, mining lasers, shield generators, power plants, coolers, quantum drive and radar. Each slot shows its size, the stock part and the part fitted now, its main stats with ▲▼ against stock, the cheapest price and the shop. Click a slot to compare every part that fits it (bespoke mounts only offer their own parts) with all its stats, and to see every shop that sells the fitted part, with the price and how old the report is. The ship's totals (pilot and turret DPS, missile damage, shield HP and regen, power, cooling, quantum speed and spool, mining laser power) and the upgrade cost update as you go, and a shopping list groups the parts by the cheapest shop. You can limit shops to one star system. The build is saved in the URL, so you can share it with Copy link. **Duel estimate:** pick another ship to see how long your build takes to break its shields and destroy it, how long a stock version of that ship takes to destroy you, and who wins a straight slugfest. It's a rough guide: every shot hits, and damage types, armour resistances, distortion and piloting aren't counted.

`scripts/loadout.mjs` builds `data/loadout.json` about once a day from the Star Citizen Wiki API: each ship's hardpoint tree (which slots can be changed and their sizes) and every part with its stats and the in-game shop prices that UEX players report. The page only downloads it when the tab is opened.

## How the data works

- **Every 15 minutes, even when nobody has the site open,** the GitHub Actions workflow in `.github/workflows/update-data.yml` runs `scripts/update-data.mjs`. It:
  1. fetches the latest data from the public [UEX Corp](https://uexcorp.space) API (players report this data, because the game has no official API),
  2. adds it to a 24 h history, read back from the live site so nothing is committed,
  3. publishes the site together with `data/latest.json`, `data/history.json` and `data/meta.json`.
- The page loads those files and shows the same data and stock charts to everyone. When the next update is due, it checks for it every 30 seconds.
- If the published data is missing or more than 25 minutes old, the page fetches UEX directly instead. This happens when GitHub runs late or when you're testing locally. The ↻ button does the same, limited to once a minute.
- GitHub's scheduler can run a few minutes late when it's busy. It also pauses scheduled runs in a repo with no activity for 60 days. Re-enable it from the Actions tab if that happens.

### Testing locally

```
node scripts/serve.mjs . 4815            # the site, fetching UEX directly
node scripts/update-data.mjs _site       # build the site with published data
node scripts/serve.mjs _site 4816        # the site, using that data
```

## Is it bannable?

No. The site follows the rules that matter for Star Citizen's Terms of Service:

- It never touches the game. It doesn't read game memory or files, inject anything, run macros or automate input, and doesn't need the game to be running.
- It's an ordinary website, the same kind as UEX Corp, SC Trade Tools or Erkul, which the community has used openly for years.
- The footer includes the disclaimer that CIG's fan-site guidelines require.

To stay safe, keep it this way. Don't add features that read the game client, its memory or log files, or that automate actions in game (buying, selling, flying).

## Run or host it

- **Locally:** double-click `index.html`, or serve the folder with any static server.
- **Free hosting:** upload the three files to GitHub Pages, Netlify (drag the folder onto app.netlify.com/drop) or Cloudflare Pages.
