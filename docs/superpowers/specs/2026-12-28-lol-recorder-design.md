# lol-recorder: design

Date: 2026-12-28
Status: approved on 2026-12-28

## Purpose

Record my League of Legends games on this PC and let me jump straight to the fights afterwards. It replaces Outplayed, so there is no Overwolf and there are no ads. Everything runs and stays local.

It is for one person on one PC. The first statistics feature is match history; other statistics come later and get their own spec.

### Done means

- I play a normal game without touching the app. Within one minute of the game ending, the match is on the page with its video and bookmarks. Match details may follow later if the League client is slow to publish them.
- Every kill, death and assist of mine has a bookmark, and its marker is within one second of the moment in the video.
- A crash of OBS or of the app loses at most the last few seconds of video, never the whole recording.
- With the League client closed, OBS is not running and the app is idle.

### Out of scope

- Ultimates of allies and enemies. Riot's API does not provide them, and Riot's rules name tracking enemy ultimate cooldowns as an unfair advantage.
- Reading game memory. Riot announced that it blocks this for unknown apps from October 6, 2026.
- Cutting or exporting clip files, uploading, sharing, in-game overlays, microphone audio, Teamfight Tactics.
- Bookmarks for multikills and aces. The events are saved, so they can be added later for old games too.

## Architecture

One Node 24 process controls one portable copy of OBS Studio and serves one local web page.

```
League client (lockfile, random port) --+
Game (127.0.0.1:2999) ------------------+--> Node process --> E:\lol-recorder (files)
OBS (WebSocket, 127.0.0.1:4466) <-------+         |
                                                  +--> page at http://127.0.0.1:4747
```

Why Node and OBS: Smart App Control is on for this PC and has blocked a locally built executable. Node is signed and already installed. OBS brings capture, sound and NVIDIA encoding, so nothing has to be compiled here. Node 24 runs TypeScript directly and includes HTTP, WebSocket and test support, so there are no runtime npm packages.

### Code layout

Calculations and actions live in separate folders.

| File | Kind | Responsibility |
|---|---|---|
| `src/data/defaults.ts` | Data | Default settings, event-to-tag table |
| `src/calc/session.ts` | Calculation | Next state and commands from the current state and an observation |
| `src/calc/sync.ts` | Calculation | Game time to video position |
| `src/calc/bookmarks.ts` | Calculation | Raw events to merged bookmarks |
| `src/calc/ultimate.ts` | Calculation | R icon samples to casts |
| `src/calc/history.ts` | Calculation | Raw match data to list rows, linking videos to matches |
| `src/calc/cleanup.ts` | Calculation | Which videos to delete |
| `src/io/game.ts` | Action | Live game API |
| `src/io/client.ts` | Action | League client API |
| `src/io/obs.ts` | Action | OBS process and WebSocket |
| `src/io/store.ts` | Action | Files under the data folder |
| `src/server.ts` | Action | Page, JSON and video over HTTP |
| `src/main.ts` | Action | The loop that connects everything |
| `web/` | Page | One HTML file, one script, one stylesheet, no framework |

## Recording

### Session states

`idle` → `clientOpen` → `recording` → `finishing` → `clientOpen` or `idle`

- **idle**: check for the League client's lockfile and the live game API every 5 seconds. A lockfile alone is not proof, because a crash can leave an old one; the client's port must answer too.
- **clientOpen**: start OBS minimized and poll the live game API every second.
- **recording**: starts when the game API answers with an active player and the mode is not TFT. Spectated games and replays have no active player, so they are not recorded. Practice Tool and custom games are recorded.
- **finishing**: starts when the game API has not answered for 10 seconds. Stop sampling, wait for the last sample, stop the recording, write the final data, then run cleanup.

If the game API answers while the state is `idle`, for example because the app was started mid-game, OBS starts and recording begins at once. OBS closes when the client has been gone for 30 seconds and nothing is recording.

### OBS setup

- Portable OBS 33.0.3 in `vendor/obs/`, which git ignores. It uses its own settings, so another OBS installation is not affected.
- Window Capture of `League of Legends.exe`. Game Capture showed a black screen under Vanguard in July 2026. Window Capture needs the game in borderless mode.
- Application Audio Capture of the same process. No microphone and no other sound.
- 1920x1080, 60 fps, NVIDIA H.264 at a constant 12 Mbps, AAC audio, one keyframe per second so seeking is quick. Browsers play this format directly.
- Hybrid MP4, which stays readable after a crash.
- WebSocket on port 4466 with a password that is generated on first run.

### Matching game time to video

The game clock and the video clock differ: recording starts at some point in the game, and a pause stops only the game clock. Each poll therefore stores a sample with both values:

`{ part, gameTimeSeconds, videoMs }`

An event at game time `t` uses the first sample, across all parts, whose game time is at or after `t`. That sample also decides the video part:

`position = sample.videoMs - (sample.gameTimeSeconds - t) * 1000`

The bookmark range around that position is then cut to the length of the video part. If nothing is left, for example because the event happened while I was disconnected, there is no bookmark.

After a reconnect the API can repeat events. Events with the same ID, name and time are stored once.

### Concurrency rules

- One loop polls the game. It waits for each poll to finish before the next starts, so polls never overlap.
- During a recording, a second loop samples the R icon. It writes only to its own list.
- Only the main loop sends start and stop commands to OBS.
- `finishing` waits for both loops before it writes the final file.
- All writes to one game's `game.json` go through one queue, so starring a game on the page cannot overwrite data from the recording loop.

## Bookmarks

Only raw data is stored. Bookmarks are calculated each time a match is opened, so a changed rule also applies to old games.

| Moment | Included when | Before | After |
|---|---|---|---|
| Kill | I am the killer | 15 s | 8 s |
| Death | I am the victim | 15 s | 8 s |
| Assist | I am in the assisters list | 15 s | 8 s |
| Dragon, Herald, Baron, void grubs, Atakhan | Either team takes it | 15 s | 8 s |
| Turret, inhibitor | I am the killer or an assister | 15 s | 8 s |
| Ultimate | I cast it | 5 s | 10 s |

Bookmarks in the same video part that overlap or touch become one bookmark. It keeps every tag in time order, each with its own position:

`{ part, startMs, endMs, tags: [{ kind, label, atMs }] }`

A name in an event is mine if it equals any name the API gives for the active player: Riot ID, game name or summoner name.

Riot's sample event list covers champion kills, dragons, Herald, Baron, turrets and inhibitors. It does not show void grubs or Atakhan. `HordeKill` and `AtakhanKill` are the expected names and must be confirmed in a real game. Events with an unknown name are stored and ignored.

## Ultimates

The live API gives the level of R but not when it is cast. The app watches the R icon instead.

- An OBS scene contains only the R icon, cropped from the game picture. It is never shown or recorded.
- Four times per second, the app asks OBS for a small uncompressed picture of that scene and stores its average brightness and average saturation with the video position.
- A cast is a change from ready to not ready that lasts at least two samples, while R has at least one level and my champion is alive.
- The crop position is a setting, because it depends on resolution and HUD scale. At the start of each game the app saves one full frame as `hud.jpg` in the game folder, so a wrong crop is easy to see.

The information is not shown during the game. Riot's pages that I read say nothing about screen reading, for or against.

Known weak spots: champions whose R changes form, can be recast or has a very short cooldown.

## Match history

The League client serves match history locally. The app reads the port and password from the lockfile and never logs or stores that password. This API is unofficial, so Riot can change it without notice.

- When the client opens and after each game, the app fetches the 20 most recent matches and stores the full detail of each new one unchanged.
- The client serves no more than 20 matches (see `docs/checks.md`). So history starts with the last 20 and grows from there. If more than 20 games are played while the app is not running, the oldest of them are missing.
- Champion names, champion icons and queue names come from the client too and are cached, so the page works with the client closed.
- The list shows matches from every account used on this PC: champion, result (win, loss or remake), KDA, CS, duration, queue and date.

A video is linked to its match by game ID, which the client reports while the game runs. If the ID is missing, the link uses the same champion and a start time within 10 minutes. A recording without a match, such as a Practice Tool game, still appears in the list with the data from the live API and the result "unknown".

## Storage

```
E:\lol-recorder\
  games\2026-12-28T21-04-33\
    video-1.mp4        a second part exists only after a crash or reconnect
    game.json          raw events, clock samples, icon samples, game ID, star
    hud.jpg
  matches\<gameId>.json
  assets\              champion names and icons, queue names
  log.txt
```

`game.json` is written to a temporary file and then renamed, so a crash cannot leave half a file. During a game it is saved on every new event and at least every 30 seconds.

Settings live in `config.json` in the project folder, which git ignores because it holds the OBS password. A missing setting uses the default.

### Cleanup

One 30-minute game takes about 2.7 GB. After each recording, if all videos together exceed 300 GB (about 110 games), the app permanently deletes the oldest ones until they fit.

- It never deletes videos of starred games or the game that was just recorded.
- It deletes only files that match `games\*\video-*.mp4` in the data folder. All other data stays.
- If starred games alone exceed the limit, nothing more is deleted and the page shows a warning.
- If the drive has less than 10 GB free when a game starts, the app does not record and the page shows a warning.

## Page

- **Match list**: newest first. Matches with video have a badge and a star button.
- **Match view**: the browser's own video player, a timeline with one marker per tag, and the bookmark list. Choosing a bookmark jumps to its start. A game with several video parts shows them one after another.
- **Status line**: waiting for League, ready, recording, or the last error. The app has no window, so this is where problems become visible.

The server listens on `127.0.0.1` only. It rejects requests with another `Host` header, and it rejects changes that come from another website. Video requests support byte ranges, which seeking needs.

## Starting with Windows

A shortcut in the Startup folder runs Node without a visible window. It can be turned off in Windows Settings under Startup apps. A second copy of the app exits at once, because the page's port is already in use.

## Failures

| Problem | What happens |
|---|---|
| OBS crashes during a game | The app restarts it and records a new part |
| The app crashes during a game | OBS keeps recording. After a restart the app adopts that recording and continues the same game folder |
| The game disconnects and reconnects | A gap under 10 seconds changes nothing. A longer gap creates a new part of the same game if the game ID matches, otherwise a separate recording |
| The game window is missing or black | The recording continues and the page shows a warning |
| The League client gives no match data | Video and bookmarks work. Details are filled in the next time the client is open |
| The API sends unexpected data | It is stored as received, the error goes to the log, and the recording continues |

Certificate checks are skipped only for the two League APIs, and only on `127.0.0.1`, because both use certificates that Windows does not trust.

## Testing

- **Calculations**: unit tests with Node's built-in test runner and no mocks. Important cases: merging bookmarks, a pause between events, several video parts, events before the recording starts, short dips in the icon signal, and starred games in cleanup.
- **Actions**: one test replays the saved polls of a real game through the main loop with a fake OBS and a temporary data folder.
- **By hand**: one full game before each milestone counts as done.

## Build order

### 1. Three checks

These are small throwaway scripts. They answer whether the design works before the real code exists.

| Check | Passes when |
|---|---|
| OBS | Smart App Control allows it. A 5-minute Practice Tool recording has picture and game sound and plays in the browser. After a forced stop, the file still plays and OBS starts again without a dialog |
| R icon | With one ordinary champion, at least 19 of 20 casts are found, with at most one false marker, in a session that includes a death, a recall and low mana. OBS reports under 1% skipped frames |
| Match history | The client returns recent matches and older pages, and the game ID is available during a game |

If the OBS check fails, the design comes back for review. If the R icon check fails, milestone 4 waits for a decision and the rest continues. If the match history check fails, the alternative is Riot's web API, which needs a personal key.

Installing OBS means downloading it from the official OBS release page. That needs a separate yes at that point.

### 2. Recording and bookmarks

Session loop, OBS control, storage, cleanup, start with Windows, and a match view for recorded games.

### 3. Match history

Fetching, caching, linking to videos, and the match list.

### 4. Ultimates

Icon sampling, cast detection, and their bookmarks.
