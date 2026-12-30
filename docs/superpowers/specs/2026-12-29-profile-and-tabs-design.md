# Profile and tabs: design

Date: 2026-12-29
Status: approved on 2026-12-29. "Window" changed to Electron afterwards, as Augusto asked

## Purpose

Open the app and see my own League profile first. Match history and each match get a tab of their own. The tabs stand in the title bar, beside minimize, maximize and close, so the window has one bar instead of two.

### Done means

- The app is one window. It opens on my profile: rank, level, recent form, champions and the last five games. It also does so with the League client closed.
- The match history opens in a second tab. A game that I click there opens in a tab of its own.
- The tabs, the status, "Settings" and "Stop recorder" are in the title bar. No empty title bar is above them.
- After a restart of the recorder or of the window, the same tabs are open.
- Everything that a match shows today still works: the numbers, the graphs, the video, the marks and my spells.

### Out of scope

- A graph of my LP. The client gives only the current value, so a graph can start only when the app begins to save it.
- Challenges, titles, and profiles of other players.
- Two matches beside each other, moving tabs, and tabs in windows of their own.
- Any change to recording, storage or damage.

## Window

The page gets a window of its own from Electron, instead of the Edge app window. It is one window: opening the app again brings it to the front. Electron draws minimize, maximize and close, and the page fills the rest of the title bar.

| Part | What it does |
|---|---|
| `src/window/main.ts` | The Electron program: one window with `titleBarStyle: 'hidden'` and `titleBarOverlay`, 40 pixels high. It shows the page of the recorder and nothing else: other addresses, new windows and permissions are refused |
| `src/calc/window.ts` | Where the window opens. It keeps its size and place, also after a monitor is gone |
| `src/io/window.ts` | Starts that program. When it cannot start, the page opens in the Edge window as before |
| `web/style.css` | Places the toolbar with `env(titlebar-area-x)`, `-width` and `-height`. The free part of the toolbar has `app-region: drag`, tabs and buttons have `no-drag` |

The recorder stays the Node program that it is. Electron shows only the page, so closing the window still leaves the recorder running.

In the Edge window and in a normal browser, the same toolbar is the first row of the page.

Electron is the first package that the app needs at run time. Its version is fixed to 45.8.3, because Smart App Control judges each new version again. `npm install` downloads it, about 370 MB on the disk.

The window has a new profile folder, `app-window/` in the data folder. What the Edge window kept does not move along: the filters of the match history, and the spells that were read from the videos. Each game reads its spells once more when I open it.

### Why not Edge

An installed Edge app can hide its title bar too, but it has to be installed and switched by hand. Augusto chose Electron on 2026-12-29.

### Checked on 2026-12-29

Electron 45.8.3 (Chromium 156, Node 24.24) with a throwaway page, on this PC:

- Smart App Control is on and lets it run, although `electron.exe` has no signature.
- The free area is 963 of 1100 pixels wide, and 1783 of 1920 when maximized. Both match what the page gets through `env(titlebar-area-width)`. A tab in the title bar takes clicks.
- A HEVC recording of 33 minutes plays at 1920x1080 with 0 of 171 frames dropped. The first jump took 178 ms, the next eleven 3 to 8 ms.
- Electron runs `main.ts` without a build step.
- A top-level `await app.whenReady()` never ends, because Electron waits for the file to finish first.
- Electron ends at once with code -1 when an argument follows a web address. So the address is passed as `--page=<address>`.
- The npm package no longer downloads the program by itself. `install-electron` does.

## Tabs

```
[Profile] [Match history x] [Taliyah, Win x] [Senna, Loss x]      Ready to record  Settings  Stop recorder   _ [] X
```

- **Profile** is always the first tab and cannot be closed.
- **Match history** opens with a button on the profile. It is always the second tab.
- **A match** opens at the right end of the tabs. A game that already has a tab opens that tab. The title is the champion and the result, such as "Taliyah, Win", or only the champion while there is no result.
- Closing the open tab shows the one to its right, or the one to its left when it was the last. The middle mouse button closes a tab too.
- When there is no more room, tabs get narrower down to a fixed width. After that the row of tabs scrolls.

### State

The address decides which tab is open, as it already does for games:

| Address | Tab |
|---|---|
| `#` | Profile |
| `#history` | Match history |
| `#<key of a game>` | That match |

The rest is one plain object in the browser's storage, under `tabs`:

`{ hasHistory, matches: [{ key, playerId, seconds: { <part>: <position> } }] }`

An address without a tab gets one, so a link always works. A game that is not in the list shows no tab, but the app keeps it: a drive that is not connected also empties the list.

### Only the open tab is on the page

The code for matches and videos finds its elements by fixed IDs such as `part-1`, so two matches cannot be on the page at once. Changing the tab removes the old view and draws the new one. Before that, the app saves which player was in the card and the position of each video part. A video therefore stops when I leave its tab, and is at the same place, paused, when I come back. The same happens when the window closes or the page loads again.

My spells are not read from the video again, because each fight is already kept in the browser's storage.

## Toolbar

- The status keeps its dot and text. When there is little room, only the dot stays, with the text as its tooltip.
- Warnings, and the message that the recorder is not running, get a row of their own below the toolbar. The row is there only when it has something to say.
- "Make bigger" covers everything except the toolbar. Otherwise the window buttons would lie on top of the video.

## Profile

| Part | Content | Source |
|---|---|---|
| Header | Icon, name with tag, level, progress to the next level. Behind it the picture of the skin that I chose in the client | Client |
| Rank | Solo/Duo and Flex: tier, division, LP, wins, losses, win rate. "Unranked" without a rank, and the games that are left during placements | Client |
| Form | Wins and losses, win rate, KDA and CS per minute of the last 20 games | Stored matches |
| Champions | The five that I played most: games, win rate, KDA, CS per minute | Stored matches |
| Mastery | The five with the most points: level and points | Client |
| Last games | The last five games, as in the match history. Each opens its tab. Below them the button for the match history | Stored games |

Rules for the numbers:

- Form and champions count matches of the account in the profile on Summoner's Rift (`mapId` 11). ARAM has other CS and KDA, so it would distort both. Remakes do not count.
- KDA is the sum of kills and assists divided by the sum of deaths, not the average of each game's KDA. Without a death it says "Never died", as in a match.
- Each part names how many games it counts, such as "Last 12 games", because there can be fewer than 20.
- Master, Grandmaster and Challenger show no division.

### Data flow

1. `history.sync()` already runs when the client opens and after each game. After the matches it now also asks for `/lol-summoner/v1/current-summoner`, `/lol-summoner/v1/current-summoner/summoner-profile`, `/lol-ranked/v1/current-ranked-stats` and `/lol-champion-mastery/v1/local-player/champion-mastery`. All four answered on 2026-12-29.
2. When all four answered, they are saved unchanged with the time in `profile.json` in the data folder. When one is missing, the earlier file stays.
3. Pictures are fetched once and stay in `assets/`: the icon from `/lol-game-data/assets/v1/profile-icons/<id>.jpg`, the skin through `splashPath` in `/lol-game-data/assets/v1/champions/<champion>.json`, and the champion icons of the mastery part. The ID of the champion is the ID of the skin divided by 1000, without the rest.
4. `GET /api/profile` calculates the answer from `profile.json` and the stored matches each time, so a changed rule also counts for old games.
5. The page asks again once a minute, as it does for the games, and draws only when something changed.

The profile shows when its data is from, such as "As of 29 Dec, 22:44".

`profile.json` has the ID of my account, as the stored matches do. Nothing leaves the PC.

## Match history

The list gets the whole width. The filters and the totals stay, in one row above it. A line now shows:

champion, result, KDA, CS with CS per minute, gold, duration, queue, time, and the "Keep" button

For KDA and CS a row of `/api/games` gets `scores` with kills, deaths, assists and CS. They come from the match result, or from the recording while there is no match.

The list no longer stands beside a match. To change to another game I go back to the match history or use its tab.

## Match

The view stays as it is. Without the list beside it, the numbers get the room.

## Code

| File | Kind | Change |
|---|---|---|
| `src/calc/profile.ts` | Calculation | New. Saved answers and matches to the profile that the page shows |
| `src/calc/window.ts` | Calculation | New. Size and place of the window |
| `src/window/main.ts` | Action | New. The Electron program with the window |
| `src/calc/history.ts` | Calculation | `scores` in each row |
| `src/calc/match.ts` | Calculation | Also names the pictures of the profile |
| `src/history.ts` | Action | Also fetches the profile and its pictures |
| `src/io/store.ts` | Action | Reads and saves `profile.json` |
| `src/io/window.ts` | Action | Starts the Electron window, or Edge when that fails |
| `src/server.ts` | Action | `/api/profile`, the two kinds of JPEG pictures, the new page files |
| `web/tabs.js` | Both | New. Opening, closing and restoring tabs as pure functions, and the row of tabs |
| `web/profile.js` | Page | New. The profile |
| `web/games.js` | Page | New. The match history, moved out of `web/app.js` |
| `web/app.js` | Page | Chooses the view for the address, keeps the status, refreshes |
| `web/index.html`, `web/style.css` | Page | Toolbar and the three views |

Electron is the only runtime package. There is still no build step.

## Failures

| Problem | What happens |
|---|---|
| The client was never open since this version | The profile shows form, champions and last games, and says that rank and level come when the League client opens |
| One of the four questions gets no answer | The earlier profile stays, with its older time |
| Another account signs in | The profile changes to that account at the next sync. Form and champions count only its matches. The match history still lists all accounts |
| A picture is missing | A plain spot stands in for an icon. Without the skin the header is plain |
| The game of a tab cannot be opened | The tab stays and shows the reason, as today |
| Electron is missing or Windows blocks it | The page opens in the Edge window as before, and the log says why |
| What the browser stored cannot be read | The app starts with the profile only |

## Testing

- **Calculations**, without mocks:
  - `profile.ts`: ranked, unranked, placements, a tier without division, fewer than 20 games, remakes, ARAM and a second account that must not count, no deaths.
  - `tabs.js`: opening twice, closing the open, the last and another tab, a game that is gone, unreadable storage.
  - `window.ts`: a first start, a saved place, a place on a monitor that is gone, unreadable data.
  - `history.ts`: `scores` from the match and from the recording.
- **Actions**: the sync test saves a profile, and keeps the earlier one when an answer is missing. The server test asks for `/api/profile` with and without a saved profile, and for the new files.
- **By hand**: all of "Done means" in the Electron window, at 1360 and at 900 pixels width, maximized, with the League client open and closed, and one match that is recorded while the window is open.

`README.md` gets the new views and the window. `docs/checks.md` gets the results above.
