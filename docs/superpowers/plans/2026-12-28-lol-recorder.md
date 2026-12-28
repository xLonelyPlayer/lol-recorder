# lol-recorder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record League of Legends games locally with OBS, and show match history and fight bookmarks on a local web page.

**Architecture:** One Node process polls the League client and the live game API, controls a portable OBS over WebSocket, and stores raw data as files. Pure calculations in `src/calc` turn raw data into decisions, bookmarks and list rows. Actions in `src/io`, `src/server.ts` and `src/main.ts` stay thin.

**Tech Stack:** Node 24 (runs TypeScript directly), OBS Studio 33.0.3 portable, plain HTML/CSS/JavaScript, `node:test`. Development only: `typescript`, `@types/node`.

**Spec:** [2026-12-28-lol-recorder-design.md](../specs/2026-12-28-lol-recorder-design.md)

## Global Constraints

- No runtime npm packages. TypeScript must work with Node's type stripping: no enums, no parameter properties, `.ts` in import paths.
- Nothing is compiled into an executable, because Smart App Control blocks it.
- Functions in `src/calc` are pure: no clock, files, network, randomness or logging, and no mutated arguments. Data types use `readonly`.
- No game memory reading. Only the player's own ultimates. Nothing is shown inside the game.
- All servers and clients use `127.0.0.1`. Certificate checks are skipped only for the two League APIs on that address.
- Never log or store the League client password. `config.json` and `vendor/` stay out of git.
- 1 GB means 1,000,000,000 bytes. Video positions are milliseconds, game times are seconds.
- Ports: OBS 4466, page 4747. Data folder: `E:\lol-recorder`.
- From Task 4 on, every task ends with `npm test` and `npm run check` passing. Every task ends with one local commit on branch `recorder`. Never push.
- Ask Augusto before: downloading OBS (Task 2) and adding the Startup shortcut (Task 11).

## Review Focus

1. The game API answers with a shape we do not expect, for example after a patch. Recording must continue. (Task 6)
2. The client runs in Portuguese, so champion names are localized. Videos must still link to matches. (Tasks 5, 12)
3. An event has no `Assisters` or `KillerName`, for example a turret killed by minions. Nothing may crash, and no bookmark appears. (Task 5)
4. The browser asks for an unusual or impossible byte range, or for a video that is still being recorded. (Task 10)
5. A different account logs in between games. Old matches must keep showing the right player's result. (Task 12)

## Facts confirmed from source

Read from OBS 33.0.3 and its obs-websocket version:

- Portable mode (`--portable`) keeps settings in `config/obs-studio/` inside the OBS folder.
- **After a crash, OBS opens a dialog and waits for a click.** It decides this from files named `run_*` in `config/obs-studio/.sentinel/`. Deleting them before a start avoids the dialog.
- `FirstRun=true` in `user.ini` skips the setup wizard, and then OBS does not add desktop audio or a microphone.
- The recording file name comes from `Output/FilenameFormatting`, which `SetProfileParameter` can change between recordings.
- `SetRecordDirectory` fails while a recording runs.

Read from the published League client schema, which may be out of date: the match history, gameflow session, queue and summoner paths used below. The asset paths for champion names and icons are not in it. Task 1 checks all of them.

## Files

The spec's layout, plus these:

| File | Why |
|---|---|
| `src/data/types.ts` | Shared data types |
| `src/calc/snapshot.ts` | Raw game API answer to a typed snapshot, event merging |
| `src/calc/obs-setup.ts` | Contents of OBS settings files, WebSocket login value |
| `src/calc/picture.ts` | Average brightness and saturation of a BMP picture |
| `src/calc/range.ts` | Byte range parsing |
| `src/io/local-https.ts` | One JSON request helper for both League APIs |
| `scripts/setup-obs.ts`, `scripts/autostart.ps1` | One-time setup |
| `checks/` | Throwaway scripts of milestone 1, ignored by git |

---

## Milestone 1: Checks

These scripts are throwaway. Results go to `docs/checks.md`. **Do not start Task 4 before Tasks 1 and 2 pass.**

### Task 1: Check the League client

**Files:** Create `.gitignore` (`node_modules/`, `vendor/`, `checks/`, `config.json`), `docs/checks.md`, `checks/client.ts`

Needs Augusto to have the League client open, then one Practice Tool game.

- [ ] **Step 1:** Commit the spec, plan and `.gitignore` on `main`. Create branch `recorder` for all further work.
- [ ] **Step 2:** Write `checks/client.ts`. It reads `C:\Riot Games\League of Legends\lockfile` (`name:pid:port:password:protocol`) and sends GET requests to `https://127.0.0.1:<port>` with basic auth, user `riot`. It prints status and top-level keys, never the password, for:
  - `/lol-summoner/v1/current-summoner`
  - `/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=19`, then `20`–`39`, and so on until a page is empty or repeats
  - `/lol-gameflow/v1/session`
  - `/lol-game-data/assets/v1/champion-summary.json` and `/lol-game-data/assets/v1/champion-icons/1.png`
  - `/lol-game-queues/v1/queues`
- [ ] **Step 3:** Run `node checks/client.ts` with the client open. Expected: status 200 for all, with `puuid` in the summoner and at least one match.
- [ ] **Step 4:** Run it again during a game. Record whether `gameData.gameId` is set, and its value in Practice Tool.
- [ ] **Step 5:** Record in `docs/checks.md`: how many pages exist, whether a list entry has one participant or ten, whether `participantIdentities[].player.puuid` exists, and the names used for a remake.
- [ ] **Step 6:** Save one page as `tests/fixtures/matches-page.json`. Replace every player name, `puuid`, `summonerId` and `accountId` with invented values. Commit.

If matches do not load: stop and tell Augusto. The alternative is Riot's web API with a personal key.

### Task 2: Check OBS

**Files:** Create `checks/obs.ts`, `checks/record-polls.ts`

- [ ] **Step 1:** Ask Augusto for permission to download `OBS-Studio-33.0.3-Windows-x64.zip` (235,774,237 bytes) from `github.com/obsproject/obs-studio/releases/tag/33.0.3`. Wait for a yes.
- [ ] **Step 2:** Download it. Check SHA-256 `18a68c325adbda6f6082d5281021a8d1e35a6432842800618e8690b71925c107`. Stop if it differs. Extract to `vendor/obs/`.
- [ ] **Step 3:** Write the four settings files listed in Task 7, Step 3, by hand. Start OBS with the Task 7 command line. Expected: Smart App Control does not block it, and it opens in the tray without a wizard or dialog.
- [ ] **Step 4:** Write `checks/obs.ts`: log in to the WebSocket, create the scenes from Task 7, print `GetInputList`. Expected: exactly `game-window` and `game-audio`, so no microphone.
- [ ] **Step 5:** Write `checks/record-polls.ts`: once per second, append `{ atMs, status, body }` from `https://127.0.0.1:2999/liveclientdata/allgamedata` to a `.jsonl` file.
- [ ] **Step 6:** With Augusto in Practice Tool, borderless, record 5 minutes while polls are saved. Expected: the file is named `video-1.mp4`, and Chrome plays it with picture and game sound.
- [ ] **Step 7:** Start a second recording. After one minute, end OBS with `Stop-Process -Force` on its process ID. Expected: the file plays up to the last few seconds. Delete the `run_*` files and start OBS. Expected: no dialog.
- [ ] **Step 8:** Close OBS with `taskkill /PID <id>` without `/F`. Record whether it exits within 5 seconds.
- [ ] **Step 9:** Record the Practice Tool game ID and any new event names. Commit. (The replay fixture is `tests/fixtures/ranked-game.json`, from a real game recorded in Task 1, with all player names replaced. It stores events once: `polls[].n` is the number of events visible at that poll.)

If capture, sound or Smart App Control fails: stop. The design returns to Augusto.

### Task 3: Check the R icon

**Files:** Create `checks/icon.ts`

- [ ] **Step 1:** Save one full frame during a game with `GetSourceScreenshot`. Read the position and size of the R icon from it. Set the `r-icon` scene crop.
- [ ] **Step 2:** Write `checks/icon.ts`: four times per second, take a 32x32 BMP of `r-icon` and append `{ videoMs, brightness, saturation }` to a file. Record video at the same time.
- [ ] **Step 3:** With Augusto on one ordinary champion: 20 casts of R, one death, one recall and one period of low mana. The recorded video gives the true cast times.
- [ ] **Step 4:** Choose brightness and saturation limits that separate ready from not ready. Count casts with the rule in Task 14. Pass: at least 19 of 20 found, at most 1 false marker, and `GetStats` shows under 1% skipped frames.
- [ ] **Step 5:** Write crop, limits and counts to `docs/checks.md`. Save samples and true cast times as `tests/fixtures/icon-samples.json`. Commit.

If this fails: Task 14 waits for Augusto's decision. Everything else continues.

---

## Milestone 2: Recording and bookmarks

### Task 4: Project base, types and storage

**Files:** Create `package.json`, `tsconfig.json`, `src/data/types.ts`, `src/data/defaults.ts`, `src/io/store.ts`. Test: `tests/store.test.ts`

**Interfaces, produced:**

```ts
// src/data/types.ts
export type GameEvent = { readonly EventID: number; readonly EventName: string; readonly EventTime: number; readonly [field: string]: unknown }
export type ClockSample = { readonly part: number; readonly gameTimeSeconds: number; readonly videoMs: number }
export type IconSample = { readonly part: number; readonly videoMs: number; readonly brightness: number; readonly saturation: number; readonly rLevel: number; readonly alive: boolean }
export type VideoPart = { readonly part: number; readonly durationMs: number }
export type Scores = { readonly kills: number; readonly deaths: number; readonly assists: number; readonly cs: number }
export type GameRecord = {
  readonly id: string; readonly startedAt: number; readonly gameId: number | null; readonly gameMode: string
  readonly championAlias: string; readonly myNames: readonly string[]; readonly scores: Scores
  readonly gameTimeSeconds: number; readonly starred: boolean; readonly finished: boolean
  readonly parts: readonly VideoPart[]; readonly events: readonly GameEvent[]
  readonly clock: readonly ClockSample[]; readonly icon: readonly IconSample[]
}
// src/io/store.ts
export type Store = {
  createRecord(record: GameRecord): Promise<void>
  updateRecord(id: string, change: (record: GameRecord) => GameRecord): Promise<GameRecord>
  readRecords(): Promise<readonly GameRecord[]>
  listVideos(): Promise<readonly { readonly id: string; readonly file: string; readonly bytes: number }[]>
  deleteVideo(id: string, file: string): Promise<void>
  freeBytes(): Promise<number>
  log(message: string): Promise<void>
}
export const createStore: (dataDir: string) => Store
export const loadSettings: (projectDir: string) => Promise<Settings>
```

`src/data/defaults.ts` exports `type Settings` and `defaults`: `dataDir`, `leagueDir`, `obsDir`, `obsPort`, `pagePort`, `obsPassword`, `video { width: 1920, height: 1080, fps: 60, bitrateKbps: 12000 }`, `fight { beforeMs: 15000, afterMs: 8000 }`, `ultimate { beforeMs: 5000, afterMs: 10000 }`, `cleanupLimitBytes: 300e9`, `minFreeBytes: 10e9`, and from `docs/checks.md` `rIcon { x, y, size }` and `iconReady { brightness, saturation }`. These last two are `null` if Task 3 has not passed. Then there is no `r-icon` scene and no ultimate bookmark.

- [ ] **Step 1:** Create `package.json` (`"type": "module"`, scripts `start`: `node src/main.ts`, `test`: `node --test "tests/**/*.test.ts"`, `check`: `tsc --noEmit`). Run `npm i -D typescript@6 @types/node@24`. Keep version 6: version 7 ships a native executable, which Smart App Control may block. In `tsconfig.json`: `strict`, `noUncheckedIndexedAccess`, `module: nodenext`, `target: esnext`, `noEmit`, `allowImportingTsExtensions`, `erasableSyntaxOnly`, `verbatimModuleSyntax`, `types: ["node"]`.
- [ ] **Step 2:** Write failing tests in `tests/store.test.ts`, using a temporary folder:

```ts
test('two updates at the same time both survive', async () => {
  await store.createRecord(record)
  await Promise.all([
    store.updateRecord(record.id, r => ({ ...r, starred: true })),
    store.updateRecord(record.id, r => ({ ...r, gameTimeSeconds: 99 })),
  ])
  const [saved] = await store.readRecords()
  assert.equal(saved?.starred, true)
  assert.equal(saved?.gameTimeSeconds, 99)
})
test('a broken game.json is skipped and the others still load', …)  // one good folder, one with "{" → 1 record
test('deleteVideo refuses names other than video-<n>.mp4', …)        // rejects 'game.json' and '..\\x\\video-1.mp4'
test('loadSettings creates config.json with a password once', …)     // two calls return the same 32-character password
```

- [ ] **Step 3:** Run `npm test`. Expected: FAIL, module not found.
- [ ] **Step 4:** Implement. `updateRecord` uses one promise queue per record ID. Writing goes to `game.json.tmp`, then rename. Retry the rename up to 5 times, 50 ms apart, on `EPERM` or `EBUSY`, because Windows refuses it while the file is being read. `log` appends to `log.txt` and starts a new file above 5 MB.
- [ ] **Step 5:** Run `npm test` and `npm run check`. Expected: PASS. Commit.

### Task 5: Snapshot, clock sync and bookmarks

**Files:** Create `src/calc/snapshot.ts`, `src/calc/sync.ts`, `src/calc/bookmarks.ts`; add `eventTags` to `src/data/defaults.ts`. Tests: one file each.

**Interfaces, produced:**

```ts
export type Snapshot = { readonly gameTimeSeconds: number; readonly gameMode: string; readonly myNames: readonly string[]; readonly championAlias: string; readonly alive: boolean; readonly rLevel: number; readonly scores: Scores; readonly events: readonly GameEvent[] }
export const parseSnapshot: (body: unknown) => Snapshot | null        // null: no active player, TFT, or unreadable
export const mergeEvents: (stored: readonly GameEvent[], incoming: readonly GameEvent[]) => readonly GameEvent[]
export const locate: (eventTimeSeconds: number, clock: readonly ClockSample[]) => { readonly part: number; readonly videoMs: number } | null
export type Tag = { readonly kind: TagKind; readonly label: string; readonly atMs: number }
export type Bookmark = { readonly part: number; readonly startMs: number; readonly endMs: number; readonly tags: readonly Tag[] }
export const calculateBookmarks: (record: GameRecord, rules: Pick<Settings, 'fight' | 'ultimate' | 'iconReady'>) => readonly Bookmark[]
```

`TagKind`: `kill`, `death`, `assist`, `dragon`, `herald`, `baron`, `grubs`, `atakhan`, `turret`, `inhibitor`, `ultimate`.
Labels: `Killed <victim>`, `Died to <killer>`, `Assist on <victim>`, `<DragonType> dragon`, `Herald`, `Baron`, `Void grubs`, `Atakhan`, `Turret`, `Inhibitor`, `Ultimate`.

- [ ] **Step 1:** Write failing tests. Snapshot:

```ts
test('reads the saved ranked game', …)              // every poll with game data gives a snapshot with myNames including 'Tester'; own KDA from events is 8/3/6
test('takes the champion from rawChampionName', …)  // championName 'Bardo', rawChampionName 'game_character_displayname_Bard' → 'Bard'
test('no active player and TFT give null', …)       // activePlayer { error: '…' } → null; gameMode 'TFT' → null
test('an unreadable body gives null and does not throw', …)  // null, 'x', {}, { activePlayer: {} }
test('mergeEvents keeps repeated events once', …)   // same EventID, EventName, EventTime
```

Sync:

```ts
const at = (gameTimeSeconds: number, videoMs: number) => ({ part: 1, gameTimeSeconds, videoMs })
const clock = [at(10, 4000), at(10.5, 5000), at(10.5, 64000), at(11, 64500)]   // paused at 10.5 for 59 s
test('event before a pause', () => assert.equal(Math.round(locate(10.4, clock)!.videoMs), 4900))
test('event after a pause', () => assert.equal(Math.round(locate(10.8, clock)!.videoMs), 64300))
test('no later sample gives null', () => assert.equal(locate(12, clock), null))
```

Bookmarks:

```ts
test('kill gives 15 s before and 8 s after', …)              // at 60000 → 45000..68000, label 'Killed Ahri'
test('overlapping and touching ranges merge, tags in time order', …)  // kills at 60000 and 83000 → one bookmark 45000..91000, 2 tags
test('ranges in different parts never merge', …)
test('an event before the video starts is cut or dropped', …) // at -3000 → 0..5000; at -20000 → none
test('range is cut at the end of the part', …)
test('either team taking an epic monster counts, turrets only when I took part', …)
test('missing Assisters or KillerName gives no bookmark and no error', …)
test('unknown event names are ignored', …)
```

- [ ] **Step 2:** Run `npm test`. Expected: FAIL, modules not found.
- [ ] **Step 3:** Implement. `myNames` contains every present value of `riotId`, `riotIdGameName` and `summonerName`. The event-to-tag table is data: `DragonKill`, `HeraldKill`, `BaronKill`, `HordeKill`, `AtakhanKill`, `TurretKilled`, `InhibKilled`, `ChampionKill`.
- [ ] **Step 4:** Run `npm test` and `npm run check`. Expected: PASS. Commit.

### Task 6: Session decisions

**Files:** Create `src/calc/session.ts`. Test: `tests/session.test.ts`

**Interfaces, produced:**

```ts
export type SessionState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'clientOpen'; readonly clientGoneSince: number | null; readonly obsStartedAt: number }
  | { readonly phase: 'recording'; readonly lastAnswerAt: number }
  | { readonly phase: 'finishing' }
export type Observation = {
  readonly now: number; readonly clientUp: boolean
  readonly gameAnswers: boolean        // the API returned HTTP 200, readable or not
  readonly recordable: boolean         // parseSnapshot gave a snapshot
  readonly obs: 'down' | 'ready' | 'recording'; readonly freeBytes: number
}
export type Command = 'startObs' | 'stopObs' | 'startRecording' | 'adoptRecording' | 'startNextPart' | 'finishRecording'
export type Warning = 'lowDisk'
export const nextSession: (state: SessionState, seen: Observation, limits: { readonly minFreeBytes: number }) =>
  { readonly state: SessionState; readonly commands: readonly Command[]; readonly warnings: readonly Warning[] }
export const recordToContinue: (records: readonly GameRecord[], gameId: number | null) => string | null
export const recordToAdopt: (records: readonly GameRecord[]) => string | null   // newest unfinished record
```

- [ ] **Step 1:** Write failing tests, one per row:

| State | Seen | Expected |
|---|---|---|
| idle | client up | `clientOpen`, `startObs` |
| idle | client down, recordable game | `clientOpen`, `startObs` |
| clientOpen | OBS down, 9 s after last start | no command |
| clientOpen | OBS down, 10 s after last start | `startObs` |
| clientOpen | recordable, OBS ready | `recording`, `startRecording` |
| clientOpen | recordable, OBS already recording | `recording`, `adoptRecording` |
| clientOpen | recordable, 9 GB free | stays, no command, warning `lowDisk` |
| clientOpen | game answers but not recordable | stays, no command |
| clientOpen | client gone 29 s | stays |
| clientOpen | client gone 30 s | `idle`, `stopObs` |
| recording | **answers but not recordable** | stays, `lastAnswerAt` updated |
| recording | no answer for 9 s | stays |
| recording | no answer for 10 s | `finishing`, `finishRecording` |
| recording | OBS down | stays, `startObs` |
| recording | OBS ready | stays, `startNextPart` |
| finishing | OBS no longer recording | `clientOpen` |

  Also: `recordToContinue` returns the record with the same game ID, and returns null when the ID is null.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL. Implement. Run again. Expected: PASS. Commit.

### Task 7: OBS control

**Files:** Create `src/calc/obs-setup.ts`, `src/calc/picture.ts`, `src/io/obs.ts`, `scripts/setup-obs.ts`. Tests: `tests/obs-setup.test.ts`, `tests/picture.test.ts`

**Interfaces, produced:**

```ts
export const obsFiles: (settings: Settings) => Readonly<Record<string, string>>   // path below config/obs-studio → content
export const obsLogin: (password: string, salt: string, challenge: string) => string
export const averageColor: (bmp: Uint8Array) => { readonly brightness: number; readonly saturation: number }  // both 0–255
export type Obs = {
  start(): Promise<void>; stop(): Promise<void>
  status(): Promise<{ readonly state: 'down' | 'ready' | 'recording'; readonly videoMs: number }>
  startPart(folder: string, part: number): Promise<void>
  finishPart(): Promise<void>
  picture(scene: 'game' | 'r-icon', size: { readonly width: number; readonly height: number }, format: 'bmp' | 'jpg'): Promise<Uint8Array>
}
export const createObs: (settings: Settings) => Obs
```

- [ ] **Step 1:** Write failing tests:

```ts
test('login value matches the protocol formula', () => assert.equal(
  obsLogin('supersecretpassword', 'lM1GncleQOaCu9lT1yeUZhFYnqhsLLP1G5lAGo3ixaI=', '+IxH4CnCiqpX1rM9scsNynZzbOe4KhDeYcTNS3PDaeY='),
  '1Ct943GAT+6YQUUX47Ia/ncufilbe6+oD6lY+5kaCu4='))
test('settings files contain the pinned values', …)  // every value in Step 3
test('averageColor reads 24-bit and 32-bit BMP', …)  // 2x2 pure red → brightness 255, saturation 255; mid gray 128 → 128, 0
test('averageColor skips row padding', …)            // 3x1 24-bit rows are padded to 12 bytes
```

  Brightness is the HSV value (largest channel). Saturation is `(max - min) / max * 255`, and 0 for black.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement `obsLogin` as base64(sha256(base64(sha256(password + salt)) + challenge)), and `obsFiles` with:
  - `user.ini`: `[General]` `FirstRun=true`, `ConfirmOnExit=false`; `[Basic]` `Profile`, `ProfileDir`, `SceneCollection` and `SceneCollectionFile` all `lol-recorder`, `ConfigOnNewProfile=false`. Without these, the first start creates a scene collection named "Untitled"
  - `plugin_config/obs-websocket/config.json`: `first_load: false`, `server_enabled: true`, `server_port: 4466`, `alerts_enabled: false`, `auth_required: true`, `server_password`
  - `basic/profiles/lol-recorder/basic.ini`: `[General] Name=lol-recorder`; `[Output] Mode=Advanced`; `[AdvOut] RecType=Standard, RecEncoder=obs_nvenc_h264_tex, RecFormat2=hybrid_mp4, RecTracks=1, Track1Bitrate=160`; `[Video] BaseCX=1920, BaseCY=1080, OutputCX=1920, OutputCY=1080, FPSType=0, FPSCommon=60`
  - `basic/profiles/lol-recorder/recordEncoder.json`: `rate_control: "cbr"`, `bitrate: 12000`, `keyint_sec: 1`
- [ ] **Step 4:** Implement `io/obs.ts` with Node's built-in `WebSocket`:
  - `start`: if port 4466 already answers, use that OBS. Otherwise delete `config/obs-studio/.sentinel/run_*` and start `bin/64bit/obs64.exe` with that folder as working directory, detached, so OBS survives a crash of the app. Arguments: `--portable --multi --minimize-to-tray --disable-updater --disable-missing-files-check --profile lol-recorder --collection lol-recorder`. Wait up to 20 s for the login.
  - After login, create what is missing: scene `game` with `window_capture` input `game-window` (`method: 2`, `priority: 2`, `client_area: true`) and `wasapi_process_output_capture` input `game-audio` (`priority: 2`), both with `window: "League of Legends (TM) Client:RiotWindowClass:League of Legends.exe"`; scene `r-icon` with the same `game-window`, cropped to `rIcon` and stretched to the full canvas. Set `game` as program scene.
  - `startPart`: `SetRecordDirectory`, `SetProfileParameter` `Output/FilenameFormatting` = `video-<part>`, `StartRecord`, then wait until `GetRecordStatus` reports active.
  - `finishPart`: `StopRecord`, then wait until inactive.
  - `stop`: `taskkill /PID` without `/F`. After 5 s, end the process by its ID. Both only for the process that uses `vendor/obs`.
  - A lost connection makes `status` return `down`. It never throws.
- [ ] **Step 5:** `scripts/setup-obs.ts` writes `obsFiles` into `vendor/obs/config/obs-studio/`. Run it, start the app's OBS once from a short script, and make a 10-second recording. Expected: `video-1.mp4` in the chosen folder.
- [ ] **Step 6:** Run `npm test` and `npm run check`. Expected: PASS. Commit.

### Task 8: League reads

**Files:** Create `src/io/local-https.ts`, `src/io/game.ts`, `src/io/client.ts`. Test: `tests/client.test.ts`

**Interfaces, produced:**

```ts
export const getLocal: (port: number, path: string, auth?: string) => Promise<{ readonly status: number; readonly body: Buffer } | null>  // null: no answer within 2 s
export const parseLockfile: (text: string) => { readonly port: number; readonly password: string } | null
export type Game = { read(): Promise<{ readonly answers: boolean; readonly body: unknown }> }
export type Client = { isUp(): Promise<boolean>; gameId(): Promise<number | null>; get(path: string): Promise<unknown | null> }
export const createGame: () => Game
export const createClient: (leagueDir: string) => Client
```

- [ ] **Step 1:** Write failing tests: `parseLockfile('LeagueClient:1234:50001:secret:https')` gives port 50001 and password `secret`; empty and short texts give null. Against a local test HTTPS server: a hanging request gives null after 2 s, and a 200 answer with invalid JSON gives `answers: true, body: null`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement with `node:https`. `rejectUnauthorized: false` appears only in `getLocal`, which has the host fixed to `127.0.0.1`. `isUp` needs an actual answer from the client, not only a lockfile. `gameId` gives null for 0 and for every phase except `GameStart`, `InProgress` and `Reconnect`, because the client keeps the old ID after a game.
- [ ] **Step 4:** Run `npm test` and `npm run check`. Expected: PASS. Commit.

### Task 9: Main loop and cleanup

**Files:** Create `src/calc/cleanup.ts`, `src/main.ts`. Tests: `tests/cleanup.test.ts`, `tests/replay.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 4–8.
- Produces:

```ts
export const videosToDelete: (videos: readonly { id: string; file: string; bytes: number }[], keepIds: ReadonlySet<string>, limitBytes: number) =>
  { readonly remove: readonly { id: string; file: string }[]; readonly overLimit: boolean }
export type Deps = { readonly game: Game; readonly client: Client; readonly obs: Obs; readonly store: Store; readonly settings: Settings; readonly now: () => number }
export type Status = { readonly phase: SessionState['phase']; readonly warnings: readonly string[] }
export const createRecorder: (deps: Deps) => { tick(): Promise<void>; status(): Status }
```

- [ ] **Step 1:** Write failing cleanup tests: nothing removed at exactly 300 GB; oldest removed first by folder name until the total fits; starred and just-recorded games kept; `overLimit: true` when only kept videos remain above the limit.
- [ ] **Step 2:** Write the failing replay test. It feeds `ranked-game.json` through `tick()` with a fake OBS whose `videoMs` follows `now`, and a temporary data folder:

```ts
assert.equal(records.length, 1)
assert.equal(record.finished, true)
assert.equal(record.parts.length, 1)
assert.deepEqual(countKinds(calculateBookmarks(record, settings)), { kill: 8, death: 3, assist: 6, dragon: 4, herald: 1, baron: 1, grubs: 3, turret: …, inhibitor: … })  // last two: count own events in the fixture first
```

  Three variants: OBS goes down for 5 polls in the middle → 2 parts in one record. The recorder is created again in the middle while OBS records → still one record and one part. One poll in the middle has the body `{}` → one part.
- [ ] **Step 3:** Run `npm test`. Expected: FAIL.
- [ ] **Step 4:** Implement `tick`: observe, call `nextSession`, run its commands one after another, then store.
  - Read game and OBS status together. Store a clock sample only while OBS is recording.
  - `startRecording`: take the game ID, continue the record from `recordToContinue` with its next part number, or create a new one. Save `hud.jpg` at full size once per game folder, at the first poll with a game time of 60 s or more, because the HUD is not visible while loading.
  - Save on every new event and at least every 30 s. The change function never touches `starred`.
  - An unreadable answer is written to `unexpected.json` in the game folder and logged once per game.
  - Every 30 s, take a 32x32 picture of `game`. Three in a row with brightness below 2 give the warning "Game picture is black".
  - `finishRecording`: finish the part, save with `finished: true`, then delete the videos from `videosToDelete`. Log each deleted file.
  - Event names missing from the tag table are logged once per game. This shows the real names for grubs and Atakhan.
- [ ] **Step 5:** `main.ts` calls `tick` in a loop that waits for it, then sleeps 5 s in `idle` and 1 s otherwise. An error in a tick goes to the log and to the status, and the loop continues.
- [ ] **Step 6:** Run `npm test` and `npm run check`. Expected: PASS. Commit.

### Task 10: Page server and match view

**Files:** Create `src/calc/range.ts`, `src/server.ts`, `web/index.html`, `web/app.js`, `web/style.css`; modify `src/main.ts`. Tests: `tests/range.test.ts`, `tests/server.test.ts`

**Interfaces, produced:**

```ts
export const parseRange: (header: string | undefined, size: number) => { readonly start: number; readonly end: number } | 'whole' | 'invalid'
export const createPageServer: (deps: { readonly store: Store; readonly settings: Settings; readonly status: () => Status }) => http.Server
```

| Route | Answer |
|---|---|
| `GET /` and files in `web/` | Page |
| `GET /api/status` | `Status` |
| `GET /api/games` | Rows, newest first: `{ key, recordId, startedAt, champion, result, scores, durationSeconds, queue, hasVideo, starred }` |
| `GET /api/games/<recordId>` | `{ row, parts, bookmarks }` |
| `POST /api/games/<recordId>/star` | Body `{ "starred": boolean }` |
| `GET /video/<recordId>/<part>` | MP4 with byte ranges |

- [ ] **Step 1:** Write failing tests:

```ts
test('ranges', () => {
  assert.equal(parseRange(undefined, 1000), 'whole')
  assert.deepEqual(parseRange('bytes=0-', 1000), { start: 0, end: 999 })
  assert.deepEqual(parseRange('bytes=-500', 1000), { start: 500, end: 999 })
  assert.deepEqual(parseRange('bytes=900-5000', 1000), { start: 900, end: 999 })
  for (const bad of ['bytes=1000-', 'bytes=5-2', 'bytes=a-b', 'bytes=0-1,5-6']) assert.equal(parseRange(bad, 1000), 'invalid')
})
```

  Server, on a free port with a temporary data folder: 206 with the right `Content-Range`; 416 for an invalid range; 403 for `Host: evil.test`; 403 for a star request without the page's own `Origin`; 404 for a record ID that does not match `^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d$`, including `..%2f..%2fconfig`; a star request survives a reload.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL. Implement both files. The file size is read on every request, so a growing recording works. Run again. Expected: PASS.
- [ ] **Step 3:** Build the page:
  - Status line at the top, refreshed every 5 s: "Waiting for League", "Ready", "Recording", plus warnings.
  - List of recorded games. In this milestone, the result is "unknown" and the queue is the game mode.
  - Match view: `<video controls>`, a timeline with one marker per tag, positioned by percent and colored by kind, and a list of bookmarks. Bookmarks and markers are `<button>` elements with a text label, so keyboard and screen reader work. A click sets `currentTime` to the bookmark start and plays. Several parts are shown below each other, each with its own timeline.
  - All text goes in through `textContent`, never `innerHTML`, because player names come from other people.
- [ ] **Step 4:** Start the server from `main.ts` on `127.0.0.1:4747`. If the port is in use, write "already running" and exit with code 0.
- [ ] **Step 5:** Open the page in the built-in browser with the Task 2 recording as data. Check seeking, marker positions, keyboard use and a narrow window. Commit.

### Task 11: Start with Windows and first real game

**Files:** Create `scripts/autostart.ps1`, `README.md`

- [ ] **Step 1:** Write `scripts/autostart.ps1`. It creates `lol-recorder.lnk` in the Startup folder with target `conhost.exe` and arguments `--headless "<node path>" "<project>\src\main.ts"`. `-Remove` deletes it.
- [ ] **Step 2:** Ask Augusto for permission to add the shortcut. It must run in Augusto's own terminal, because this app may see a private copy of that folder.
- [ ] **Step 3:** Sign out and in. Expected: no window, and the page opens at `http://127.0.0.1:4747`.
- [ ] **Step 4:** Augusto plays one normal game with Outplayed closed. Check against the spec's "Done means": video and bookmarks within one minute, every kill, death and assist marked within one second, OBS gone 30 s after the client closes.
- [ ] **Step 5:** Read the log for unknown event names. Correct the tag table for grubs and Atakhan if needed. Old games get the correction automatically.
- [ ] **Step 6:** Write `README.md`: setup, start, settings, where the files are. Commit.

---

## Milestone 3: Match history

### Task 12: Fetch, cache and link matches

**Files:** Create `src/calc/history.ts`; modify `src/io/client.ts`, `src/io/store.ts`, `src/main.ts`. Test: `tests/history.test.ts`

**Interfaces, produced:**

```ts
export type StoredMatch = { readonly puuid: string; readonly match: unknown }          // detail with ten participants, exactly as received
export type Names = { readonly champions: readonly { id: number; alias: string; name: string }[]; readonly queues: readonly { id: number; name: string }[] }
export type Row = { readonly key: string; readonly recordId: string | null; readonly startedAt: number; readonly championId: number | null; readonly champion: string
  readonly result: 'win' | 'loss' | 'remake' | 'unknown'; readonly scores: Scores; readonly durationSeconds: number; readonly queue: string; readonly hasVideo: boolean; readonly starred: boolean }
export const newMatchIds: (page: unknown, knownIds: ReadonlySet<number>) => readonly number[]
export const listRows: (matches: readonly StoredMatch[], records: readonly GameRecord[], names: Names, recordsWithVideo: ReadonlySet<string>) => readonly Row[]
```

- [ ] **Step 1:** Write failing tests using `matches-page.json` and `match-detail.json`:

```ts
test('row has champion, result, KDA, CS, duration, queue and date', …)  // CS = totalMinionsKilled + neutralMinionsKilled
test('early surrender is a remake', …)
test('links by game ID', …)
test('without a game ID, links by alias and start within 10 minutes', …)  // Portuguese champion name; 'FiddleSticks' equals 'Fiddlesticks'; 11 minutes → no link
test('one recording never links to two matches', …)
test('a recording without a match has result unknown', …)
test('a match keeps the player of the account that stored it', …)        // ten participants, two accounts
test('an unreadable match is skipped', …)
test('newMatchIds skips known and unreadable entries', …)
```

- [ ] **Step 2:** Run `npm test`. Expected: FAIL. Implement. The player is the only participant, or the one whose identity has the stored `puuid`.
- [ ] **Step 3:** Add the actions: store each match as `matches/<gameId>.json`. When the client opens and 30 s after a recording ends, fetch the 20 newest, then the detail of each new one. If the just-recorded game is missing, retry every 60 s, up to 10 times. Cache `champion-summary.json`, `queues.json` and champion icons in `assets/`, and refresh the two JSON files once per app start.
- [ ] **Step 4:** Fetching runs beside the main loop and never delays a tick. A failure goes to the log only.
- [ ] **Step 5:** Run `npm test` and `npm run check`. Expected: PASS. Run once with the client open. Expected: one file per match. Commit.

### Task 13: Match list page

**Files:** Modify `src/server.ts`, `web/app.js`, `web/style.css`, `tests/server.test.ts`

- [ ] **Step 1:** Write failing tests: `/api/games` returns rows from `listRows`; `/assets/champion/<id>.png` returns the cached icon, 404 for a missing one, and 404 when the ID is not a number.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL. Implement. Run again. Expected: PASS.
- [ ] **Step 3:** Show each match with icon, champion, result, KDA, CS, duration, queue and date. Result is text plus color, never color alone. Matches with video have a badge, a star button and a link to the match view. Dates use the browser's locale.
- [ ] **Step 4:** Check the page in the built-in browser with real matches and with the client closed. Augusto plays one more game and confirms that video and match are one row. Commit.

---

## Milestone 4: Ultimates

### Task 14: Cast detection and bookmarks

Only if Task 3 passed.

**Files:** Create `src/calc/ultimate.ts`; modify `src/calc/bookmarks.ts`, `src/main.ts`. Tests: `tests/ultimate.test.ts`, `tests/bookmarks.test.ts`, `tests/replay.test.ts`

**Interfaces, produced:**

```ts
export const findCasts: (samples: readonly IconSample[], ready: Settings['iconReady'], deaths: readonly { part: number; videoMs: number }[]) =>
  readonly { readonly part: number; readonly videoMs: number }[]
```

A sample is ready when both brightness and saturation reach their limits. A cast is a ready sample followed by at least two samples that are not ready. The first of these two must have `alive: true` and `rLevel >= 1`. The cast position is that first sample.

Death also turns the icon gray, and `alive` can be up to one second old. So a change within 500 ms of one of my deaths is not a cast.

- [ ] **Step 1:** Write failing tests:

```ts
test('finds the casts of the checked session', …)      // icon-samples.json: at least 19 of 20 within 500 ms, at most 1 extra
test('a single dark sample is not a cast', …)
test('no cast at level 0 or while dead', …)
test('icon going gray at my death is not a cast', …)   // change 300 ms after the death → none; 2 s before it → cast
test('samples of different parts are not compared', …)
```

  In bookmarks: a cast at 60000 gives 55000..70000, and it merges with a kill at 65000 into 50000..73000 with 2 tags.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL. Implement `findCasts` and add its results in `calculateBookmarks`. Run again. Expected: PASS.
- [ ] **Step 3:** Add the sampling loop to the recorder: every 250 ms while recording, one 32x32 BMP of `r-icon`. It appends to its own list, with `alive` and `rLevel` from the latest snapshot. The main loop saves that list with its normal saves. `finishRecording` stops the loop and waits for its last sample before the final save.
- [ ] **Step 4:** Extend the replay test: after the end, no picture is requested any more, and the saved record contains every sample.
- [ ] **Step 5:** Run `npm test` and `npm run check`. Expected: PASS.
- [ ] **Step 6:** Augusto plays one normal game. Compare the ultimate markers with the video. Report found, missed and false ones to Augusto. Remove `checks/`. Commit.
