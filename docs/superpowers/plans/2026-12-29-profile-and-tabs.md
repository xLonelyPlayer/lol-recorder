# Profile and Tabs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the recorder in one Electron window that opens on my League profile, with match history and matches as tabs in the title bar.

**Architecture:** The recorder stays a Node program that serves the page. A small Electron program only shows that page, with its toolbar in the title bar. The address (`#`, `#history`, `#<game>`) decides which view is drawn, and pure functions in `web/tabs.js` and `src/calc/profile.ts` do the rest.

**Tech Stack:** Node 24 (runs TypeScript directly), Electron 45.8.3, plain HTML/CSS/JavaScript, `node:test`.

**Spec:** [2026-12-29-profile-and-tabs-design.md](../specs/2026-12-29-profile-and-tabs-design.md)

## Global Constraints

- Electron is the only runtime package, with the exact version `45.8.3`. No build step. TypeScript must work with type stripping: no enums, no parameter properties, `.ts` in import paths.
- Functions in `src/calc` and the calculations in `web/` are pure: no clock, files, network or page, and no mutated arguments. Data types use `readonly`. Modules with tests must not touch `document` when they load.
- Text reaches the page through `element()` only, never as HTML. The Content-Security-Policy stays `default-src 'self'`.
- Everything listens on and asks `127.0.0.1` only. The League client is only read, never changed.
- Nothing in `src/recorder.ts`, `src/storage.ts`, `src/capture` or `src/io/obs.ts` changes.
- Work happens on branch `profile-and-tabs` in `.worktrees/profile-and-tabs`, because the recorder runs from the main folder. Every task ends with `npm test` and `npm run check` passing and one local commit. Never push.
- Never start a second recorder (`src/main.ts`) for a check: it would record and clean up beside the real one. Use `checks/preview.ts` from Task 1.
- Windows that open for a check wait until no game runs.

## Review Focus

1. I come back from a match to a long match history. It must be at the same place, with the same filters. (Task 6)
2. The recordings drive is not connected, so the list of games is shorter or empty. The tabs must not be forgotten. (Tasks 5, 6)
3. I close the window with X while a video plays. The next start must have the same tabs and the position. (Task 6)
4. I click a game or a tab with the middle button or with Ctrl. It must not open another window. (Tasks 1, 6)
5. A game is open in a tab while its recording ends. Title, numbers and video must update, as they do today. (Task 6)

---

### Task 1: One Electron window with the toolbar in its title bar

**Files:**
- Create: `src/calc/window.ts`, `src/window/main.ts`, `checks/preview.ts` (ignored by git)
- Modify: `package.json`, `src/io/window.ts`, `src/main.ts` (`showWindow`), `web/index.html` (header), `web/style.css`
- Test: `tests/window.test.ts`

**Interfaces:**
- Produces: `toPlace(saved: unknown, screens: readonly Area[]): Place` and `isOwnAddress(address: string, pageUrl: string): boolean` in `src/calc/window.ts`, with `Area = { x, y, width, height }` and `Place = { x?, y?, width, height, isMaximized }`
- Produces: `openWindow(url: string, dataDir: string): Promise<void>` in `src/io/window.ts`
- Produces: `<header id="toolbar">` with an empty `<nav id="tabs">`, then `#status`, `#open-settings`, `#stop`; below it `<div id="notices">` with `#warnings` and `#offline`

- [ ] **Step 1: Create the worktree, move the spec and this plan into it, and copy test data**

`git worktree add .worktrees/profile-and-tabs -b profile-and-tabs`, then `npm install` in it. Copy `matches`, `timelines`, `damage` and `assets` from `E:\lol-recorder` to `checks/data`. `checks/preview.ts` creates a store on `checks/data` with the real recording folders, and calls `createPageServer` on port 4748 with fixed status `{ phase: 'clientOpen', warnings: [] }`, a `storage` whose `change` returns `{ problem: 'Preview' }`, and a `stop` that does nothing. The "Keep" button would write to real recordings, so do not click it there.

- [ ] **Step 2: Write the failing tests**

```ts
const screen = { x: 0, y: 0, width: 1920, height: 1040 }
const saved = { x: 100, y: 50, width: 1000, height: 700, isMaximized: true }

test('opens in the middle at first and after unreadable data', () => {
  for (const bad of [null, 'x', {}, { ...saved, width: 'wide' }]) assert.deepEqual(toPlace(bad, [screen]), { width: 1360, height: 900, isMaximized: false })
})
test('opens where it was', () => assert.deepEqual(toPlace(saved, [screen]), saved))
test('keeps the size but not the place when that monitor is gone', () => {
  const second = { ...saved, x: 2500 }
  assert.deepEqual(toPlace(second, [screen, { ...screen, x: 1920 }]), second)
  assert.deepEqual(toPlace(second, [screen]), { width: 1000, height: 700, isMaximized: true })
})
test('only the page of the recorder is an own address', () => {
  const page = 'http://127.0.0.1:4747'
  assert.equal(isOwnAddress('http://127.0.0.1:4747/#history', page), true)
  for (const other of ['http://127.0.0.1:4748/', 'https://127.0.0.1:4747/', 'http://127.0.0.1:4747.example.com/', 'file:///C:/x', 'x']) assert.equal(isOwnAddress(other, page), false, other)
})
```

- [ ] **Step 3: Run them.** `node --test tests/window.test.ts`. Expected: FAIL, `src/calc/window.ts` not found.

- [ ] **Step 4: Implement `src/calc/window.ts`.** The place counts when the middle of the title bar, `(x + width / 2, y + 20)`, is inside a screen. `isOwnAddress` compares origins.

- [ ] **Step 5: Run them again.** Expected: PASS.

- [ ] **Step 6: Add Electron to `package.json`**

`"main": "src/window/main.ts"`, `"dependencies": { "electron": "45.8.3" }`, and the script `"postinstall": "install-electron"`, because the package no longer downloads the program by itself. Run `npm install`, then `node_modules/electron/dist/electron.exe --version`. Expected: `v45.8.3`.

- [ ] **Step 7: Write `src/window/main.ts`**

Arguments: `--page=<address>` and `--profile=<folder>`. An address without `--page=` ends Electron with code -1.

- `app.setPath('userData', profile)`, then `app.requestSingleInstanceLock()`. Without the lock, quit. On `second-instance`, restore and focus the window.
- `Menu.setApplicationMenu(null)`, so `Ctrl+R` and `Ctrl+W` of the default menu do nothing.
- Use `app.whenReady().then(...)`. A top-level `await` of it never ends.
- `BrowserWindow` with `toPlace(<userData>/place.json, <workArea of all displays>)`, `minWidth: 480`, `minHeight: 400`, `backgroundColor: '#16262c'`, `icon: web/icon.ico`, `titleBarStyle: 'hidden'`, `titleBarOverlay: { color: '#20363d', symbolColor: '#e8efec', height: 40 }`, `webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }`, shown on `ready-to-show`.
- `setWindowOpenHandler` denies. `will-navigate` is prevented unless `isOwnAddress`. Permission requests are refused, except `fullscreen` for the video.
- On `close`, write `{ ...getNormalBounds(), isMaximized }` to `place.json`.

- [ ] **Step 8: Change `src/io/window.ts` and `src/main.ts`**

`openWindow(url, dataDir)` starts `node_modules/electron/dist/electron.exe <project folder> --page=<url> --profile=<dataDir>/app-window`, detached as today. When the file is missing or the start fails, it calls the present Edge code, now the private `openEdge(url, <dataDir>/window)`, and its error says that Electron did not start. `showWindow` in `src/main.ts` passes `settings.dataDir` and still logs errors.

- [ ] **Step 9: Make the header the title bar**

`#toolbar` is as high as `env(titlebar-area-height, 2.5rem)` and has the color `--raised` over the whole width. Its content ends at `env(titlebar-area-x, 0px) + env(titlebar-area-width, 100vw)`. It has `app-region: drag`; `a` and `button` in it have `no-drag`. While a dialog is open the whole toolbar has `no-drag`, because a drag area also takes the clicks of a dialog above it. `#notices` is hidden while it is empty. The message that the recorder is not running goes to `#offline`, and `#status` then says "Not running". `.big-video` starts below the toolbar and still hides everything else.

- [ ] **Step 10: Check by hand**

Run `checks/preview.ts` and open the window with `openWindow('http://127.0.0.1:4748', 'checks/data')`. Expected: one bar, with status, "Settings", "Stop recorder" and the window buttons, none on top of another, at 1360 and 900 pixels width and maximized. The bar moves the window, a double click maximizes it. A second `openWindow` brings the same window to the front. After closing and opening, size and place are the same. With `electron.exe` renamed, the Edge window opens.

- [ ] **Step 11: Commit.** `git add -A && git commit -m "Show the page in one Electron window with the toolbar in its title bar"`

---

### Task 2: Kills, deaths, assists and CS in each row

**Files:**
- Modify: `src/calc/history.ts`
- Test: `tests/history.test.ts`

**Interfaces:**
- Consumes: `Scores` from `src/data/types.ts`
- Produces: `Row.scores: Scores`
- Produces: exported `parseMatch(stored: StoredMatch): Match | null` and type `Match`, now also with `puuid: string`, `mapId: number` and `scores: Scores`

- [ ] **Step 1: Write the failing tests.** Add `scores` to the two tests that compare a whole row: `{ kills: mine.kills, deaths: mine.deaths, assists: mine.assists, cs: mine.totalMinionsKilled + mine.neutralMinionsKilled }` for the match, and for the recording without a match:

```ts
const played = { kills: 3, deaths: 1, assists: 7, cs: 180 }
assert.deepEqual(listRows([], [{ ...emptyRecord, scores: played }], names, none)[0]!.scores, played)
// The match result counts, because the running game reports CS late.
assert.equal(listRows([match(1, { stats: { totalMinionsKilled: 200, neutralMinionsKilled: 19 } })], [{ ...emptyRecord, championAlias: 'Taliyah', scores: played }], names, none)[0]!.scores.cs, 219)
```

- [ ] **Step 2: Run them.** `node --test tests/history.test.ts`. Expected: FAIL, `scores` is missing.
- [ ] **Step 3: Implement.** CS is counted as in `describeMatch`.
- [ ] **Step 4: Run all tests.** Expected: PASS.
- [ ] **Step 5: Commit.** `Give each game its kills, deaths, assists and CS`

---

### Task 3: Calculate the profile

**Files:**
- Create: `src/calc/profile.ts`, `tests/fixtures/profile.json` (the four answers of the client, shortened to the fields below, with `puuid-0` and a made-up name)
- Test: `tests/profile.test.ts`

**Interfaces:**
- Consumes: `parseMatch`, `Match`, `Row`, `Names`, `StoredMatch` from `src/calc/history.ts`
- Produces:

```ts
/** The answers of the League client as it sent them. */
export type SavedProfile = { readonly savedAt: number; readonly summoner: unknown; readonly look: unknown; readonly ranked: unknown; readonly mastery: unknown }
export type Totals = { readonly games: number; readonly wins: number; readonly losses: number; readonly kills: number; readonly deaths: number; readonly assists: number; readonly csPerMinute: number }
export type Rank = { readonly queue: 'solo' | 'flex'; readonly tier: string | null; readonly division: string | null; readonly points: number; readonly wins: number; readonly losses: number; readonly placementsLeft: number }
export type Account = { readonly savedAt: number; readonly name: string; readonly tag: string; readonly level: number; readonly levelProgress: number; readonly iconId: number; readonly backgroundId: number | null
  readonly ranks: readonly Rank[]; readonly mastery: readonly { readonly championId: number; readonly champion: string; readonly level: number; readonly points: number }[] }
export type Profile = { readonly account: Account | null; readonly form: Totals; readonly champions: readonly (Totals & { readonly championId: number; readonly champion: string })[]; readonly recent: readonly Row[] }

export const describeProfile = (saved: SavedProfile | null, stored: readonly StoredMatch[], rows: readonly Row[], names: Names): Profile
export const picturesOf = (saved: SavedProfile): { readonly iconId: number; readonly backgroundId: number | null; readonly championIds: readonly number[] }
export const skinPathOf = (champion: unknown, skinId: number): string | null
```

- [ ] **Step 1: Write the failing tests**

Fixture values: name `Tester`, tag `br1`, level 304, `percentCompleteForNextLevel` 81, icon 505, `backgroundSkinId` 254048, solo `EMERALD` `I` 96 LP 189-179, flex `PLATINUM` `III` 20 LP 11-10, seven masteries that are not sorted, the best with champion 163, level 13 and 156065 points.

| Test | Asserts |
|---|---|
| `account and ranks` | `levelProgress` 0.81, `backgroundId` 254048, ranks `[{ queue: 'solo', tier: 'Emerald', division: 'I', points: 96, wins: 189, losses: 179, placementsLeft: 0 }, { queue: 'flex', tier: 'Platinum', division: 'III', points: 20, wins: 11, losses: 10, placementsLeft: 0 }]` |
| `no rank, placements, and a tier without division` | tier `''` gives `tier: null, division: null`. `isProvisional` with `provisionalGamesRemaining: 3` gives `placementsLeft: 3`. `MASTER` with division `I` gives `tier: 'Master', division: null`, also for `GRANDMASTER` and `CHALLENGER` |
| `the five best masteries` | five, most points first, names from `names`, `Champion 9999` for an unknown one |
| `form counts the last 20 games on Summoner's Rift` | 25 wins that are old and 20 losses that are newer give 20 games, 0 wins, 20 losses |
| `form leaves out remakes, other maps and other accounts` | one win, one remake, one with `mapId` 12, one of `puuid-1` give `games: 1, wins: 1` |
| `sums, not averages` | 10/0/0 in 20 minutes with 100 CS and 0/10/0 in 40 minutes with 260 CS give `kills: 10, deaths: 10, csPerMinute: 6` |
| `champions` | counts all games of the account, not only 20, most games first, the more recently played one first when equal, at most five |
| `without a saved profile` | `account: null`, form and champions of the account that played the newest match |
| `nothing at all` | `{ account: null, form: <all 0>, champions: [], recent: [] }`. Unreadable answers (`null`, `'x'`) do not throw |
| `recent` | the first five rows |
| `skinPathOf` | `splashPath` of the skin with that ID, `null` for an unknown ID and for `null` |

- [ ] **Step 2: Run them.** `node --test tests/profile.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** `look` is the answer of `summoner-profile`. A `backgroundSkinId` of 0 gives `null`. `csPerMinute` is all CS divided by all minutes, 0 without minutes. Read everything through `fields`, `list` and `number`.
- [ ] **Step 4: Run all tests.** Expected: PASS.
- [ ] **Step 5: Commit.** `Calculate the profile from the client's answers and the stored matches`

---

### Task 4: Fetch, save and serve the profile

**Files:**
- Modify: `src/io/store.ts`, `src/history.ts`, `src/server.ts`
- Test: `tests/store.test.ts`, `tests/history-sync.test.ts`, `tests/server.test.ts`

**Interfaces:**
- Consumes: everything that Task 3 produces
- Produces: `Store.readProfile(): Promise<SavedProfile | null>` and `Store.saveProfile(profile: SavedProfile): Promise<void>`, file `profile.json` in the data folder
- Produces: `GET /api/profile` answers a `Profile`. `GET /assets/profile-icon/<id>.jpg` and `GET /assets/profile-background/<id>.jpg` answer `image/jpeg` from `assets/<kind>-<id>.jpg`
- `createHistory` gets an optional `now: () => number = Date.now`

- [ ] **Step 1: Write the failing tests.** The fake client answers the three new paths, `.jpg` files, and `/lol-game-data/assets/v1/champions/254.json`.

| Test | Asserts |
|---|---|
| store: `keeps the profile` | `null` at first and for a broken file, then what was saved |
| sync: `saves the profile with its pictures` | the four answers unchanged, `savedAt` from `now`, both pictures and the icons of the five mastery champions in `assets/`. A second sync asks for no picture again |
| sync: `keeps the earlier profile when an answer is missing` | for each of the four paths answering `null`, `profile.json` stays as it was, and matches are still stored |
| sync: `a missing picture does not stop the sync` | matches, timelines and profile are stored |
| server: `profile` | 200 with `account: null` without a file, and the name with one. The two pictures have the type `image/jpeg`; an unknown ID, `/assets/profile-icon/505.png` and `/assets/profile-icon/../profile.json` give 404 |

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** In `run`, the order is `fetchMatches`, `fetchNames`, `fetchProfile`, `fetchIcons`, so `fetchIcons` can add the mastery champions. The paths are those of the spec, each with `serverAnswerMs`. The champion of a skin is `Math.floor(skinId / 1000)`; its file is asked for only while the picture is missing.
- [ ] **Step 4: Run all tests.** Expected: PASS.
- [ ] **Step 5: Try it with the real client.** With the League client open, run `createHistory(...).sync()` on `checks/data` without a Riot key. Expected: `checks/data/profile.json` exists, and `/api/profile` of the preview shows the name, level and rank that the client shows.
- [ ] **Step 6: Commit.** `Save the profile when the client opens and after each game`

---

### Task 5: Which tabs are open

**Files:**
- Create: `web/tabs.js`
- Modify: `web/elements.js` (gets `resultTexts` from `web/match.js`, which cannot be loaded in a test), `web/match.js`, `web/app.js` (imports)
- Test: `tests/tabs.test.ts`

**Interfaces:**
- Produces, all pure. `tabs` is `{ hasHistory: boolean, matches: [{ key, playerId: number | null, seconds: { [part]: number } }] }`, an address is `''`, `'history'` or the key of a game:

```js
export const noTabs                                  // { hasHistory: false, matches: [] }
export const parseTabs = text => tabs                // unreadable text gives noTabs
export const withTab = (tabs, address) => tabs       // adds it when it is missing
export const withoutTab = (tabs, address) => tabs
export const afterClosing = (tabs, address) => address  // right neighbour, else the left one
export const withPlace = (tabs, key, { playerId, seconds }) => tabs
export const toShownTabs = (tabs, rows, address) => [{ address, title, canClose }]
```

- [ ] **Step 1: Write the failing tests**

| Test | Asserts |
|---|---|
| `opens each tab once` | `withTab` twice with `'a'` gives one match; `''` changes nothing; `'history'` sets `hasHistory`; a new match goes to the right end; the argument is unchanged |
| `closing shows the right neighbour, else the left` | with history, `a`, `b`: closing `a` gives `'b'`, closing `b` gives `'a'`, closing `history` gives `'a'`; with only history, closing it gives `''` |
| `the profile cannot be closed` | `withoutTab(tabs, '')` equals `tabs` |
| `remembers the place in a match` | `withPlace` changes only that match, and nothing for an unknown key |
| `titles` | `Profile`, `Match history`, `Taliyah, Win`, and `Taliyah` for the result `unknown`; `canClose` is false only for the profile |
| `a game that is not in the list has no tab, but is not forgotten` | `toShownTabs(tabs, [], '')` shows only profile and history, `tabs` still has the match. The open address is always shown, with the title `Match` |
| `unreadable storage` | `null`, `'x'`, `'[]'`, `'{"matches":5}'` give `noTabs`; entries without a text `key` are left out |

- [ ] **Step 2: Run them.** `node --test tests/tabs.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all tests.** Expected: PASS.
- [ ] **Step 5: Commit.** `Calculate which tabs are open`

---

### Task 6: Match history and matches in tabs

**Files:**
- Create: `web/games.js`
- Modify: `web/index.html`, `web/app.js`, `web/video.js`, `web/style.css`, `src/server.ts` (`pageFiles` gets `games`, `profile`, `tabs`)
- Create: `web/profile.js` with only the button for the match history. Task 7 fills it
- Test: `tests/server.test.ts` (the new files are served)

**Interfaces:**
- Consumes: Task 5, `Row.scores` of Task 2, `#tabs` and `#notices` of Task 1
- Produces: `createGame(row)` in `web/games.js`, one line of a list as `li`. Also `showGames(rows)`, `clearGames()` and `restoreView()`. The module touches the page only inside functions
- Produces: `createProfile(profile)` in `web/profile.js`, an array of elements
- Produces: `createRecording(game, seconds = {})` and `readSeconds()` in `web/video.js`, `{ [part]: seconds }` of the videos on the page
- Produces: `<main id="profile">`, `<main id="history">` with the filters, `#totals` and `#games`, `<main id="match">` and `<aside id="recording">`

- [ ] **Step 1: Write the failing server test** that `/tabs.js`, `/games.js` and `/profile.js` are served as `text/javascript`. Run it. Expected: FAIL with 404.

- [ ] **Step 2: Split `web/app.js`**

`web/games.js` gets the list, its groups and its filters unchanged, except the line itself: picture and champion, result, KDA, CS with CS per minute, gold, duration, queue, time, and "Keep". Below 60rem of width, queue and gold are left out; below 40rem also CS.

`web/app.js` keeps status, refreshing and the choice of the view. On each change of the address:

1. Leave the old view: for a match, save `playerId` and `readSeconds()` with `withPlace`; for the match history, remember its `scrollTop`. Then empty the view, because IDs such as `open-<key>` and `part-1` may exist only once on the page.
2. Add the tab of the new address with `withTab` and draw the tabs.
3. Draw the new view and hide the others. A match gets its `playerId` and `seconds` back and stays paused. The match history gets its `scrollTop` back.

`tabs` is written to `localStorage` after each change. On `pagehide` the place of the open match is saved too.

- [ ] **Step 3: Draw the tabs**

`#tabs` has one link for each entry of `toShownTabs`, the open one with `aria-current="page"`, and a button with the label `Close <title>` beside it when `canClose`. A click with the middle button closes the tab. On a game in a list, a click with the middle button or with Ctrl opens the tab and stays on the list. Closing the open tab goes to `afterClosing` and moves the focus to that tab. Tabs shrink to 7rem, then the row scrolls, and the open one is scrolled into view.

- [ ] **Step 4: Run all tests.** Expected: PASS.

- [ ] **Step 5: Check by hand in the preview**

- Open history, set "Last 7 days", scroll down, open a game: a new tab with champion and result. Back to history: same filter, same place.
- Open the same game again: no second tab. Middle click on another game: a tab appears, the list stays. No other window opens.
- In a match choose another player, play the video, change the tab: the sound stops. Back: same player, same position, paused. The spells are there without "Reading your spells from the video".
- Close the window with X while a video plays, open it again: same tabs, same position within a second.
- Start the preview with an empty recording folder and no matches: only Profile and Match history show. With the data back, all tabs are back.
- Open 12 tabs at 900 pixels width: all can be reached, and the window can still be moved.
- "Make bigger" leaves the toolbar free. Arrow keys still move the video. Settings open, save and close.
- Change `finished`, `parts` and the match of an open game in a copy of its data: title, numbers and video update without a reload.

- [ ] **Step 6: Commit.** `Open the match history and each match in a tab`

---

### Task 7: The profile as the first tab

**Files:**
- Modify: `web/profile.js`, `web/app.js`, `web/style.css`
- Test: `tests/profile-page.test.ts`

**Interfaces:**
- Consumes: `GET /api/profile` of Task 4 with the type `Profile` of Task 3, `createGame(row)` of Task 6
- Produces: `toRankTitle(rank)` and `toWinRate({ wins, losses })`, pure

- [ ] **Step 1: Write the failing tests**

```ts
const rank = { queue: 'solo', tier: 'Emerald', division: 'I', points: 96, wins: 189, losses: 179, placementsLeft: 0 }
assert.equal(toRankTitle(rank), 'Emerald I, 96 LP')
assert.equal(toRankTitle({ ...rank, tier: 'Master', division: null, points: 120 }), 'Master, 120 LP')
assert.equal(toRankTitle({ ...rank, tier: null, division: null }), 'Unranked')
assert.equal(toRankTitle({ ...rank, tier: null, division: null, placementsLeft: 3 }), 'Unranked, 3 placement games left')
assert.equal(toRankTitle({ ...rank, tier: null, division: null, placementsLeft: 1 }), 'Unranked, 1 placement game left')
assert.equal(toWinRate(rank), '51%')
assert.equal(toWinRate({ wins: 0, losses: 0 }), '')
```

- [ ] **Step 2: Run them.** `node --test tests/profile-page.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement the calculations and the view**

Parts in the order of the spec: header, rank, form, champions, mastery, last games with the button "Match history". Fixed texts:

- `As of <date>` in the header, from `savedAt` with `toDate`
- `Last <n> games` as the title of the form, with "game" for one. `No games on Summoner's Rift yet.` without any
- `Rank and level come when the League client opens.` in place of header, rank and mastery when `account` is null

The skin is an `img` behind the header, with a dark gradient over it so the text stays readable, and is removed when it cannot be loaded. The page asks for the profile when the tab opens and then once a minute, and draws only when the answer changed.

- [ ] **Step 4: Run all tests.** Expected: PASS.

- [ ] **Step 5: Check by hand in the preview.** The numbers equal the League client's: rank, LP, level, mastery. Form and champions equal a count by hand of the stored matches. Without `profile.json` the hint shows and the rest works. At 900 pixels width nothing is cut off, and the text on the skin is readable. Each of the last five games opens its tab.

- [ ] **Step 6: Commit.** `Show my profile when the app opens`

---

### Task 8: Documentation and the real start

**Files:**
- Modify: `README.md`, `docs/checks.md`

- [ ] **Step 1: Update `README.md`**: profile and tabs in the feature list; `npm install` as a step of the setup, with its size of about 370 MB; the Electron window in "Use" in place of the Edge paragraph, with Edge as the way out; `profile.json` and `app-window/` in "Files"; "no runtime packages" in "Development" becomes Electron only.
- [ ] **Step 2: Add the Electron results of the spec to `docs/checks.md`.**
- [ ] **Step 3: Run `npm test` and `npm run check`.** Expected: PASS.
- [ ] **Step 4: Commit.** `Describe the profile, the tabs and the window`
- [ ] **Step 5: Ask Augusto before merging.** After the merge: `npm install` in the main folder, then a restart of the recorder while no game runs. If the recorder is left stopped, say so clearly.
- [ ] **Step 6: Check "Done means" of the spec with the real recorder**, including one recorded match while the window is open, and the start with the League client closed.
