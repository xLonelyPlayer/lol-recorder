# Check results

## 1. League client (2026-12-28)

All endpoints answer with status 200: current summoner, gameflow session, champion summary, champion icons, queues, match list and match detail.

- **Only the 20 newest matches are available.** The list ignores `begIndex` and `endIndex`, for `current-summoner` and for a `puuid`, up to a range of 0 to 199. The older v3 path does not accept the request. On this account, 20 matches reach back to 2026-12-06.
- A list entry contains one participant, the account's own player. The detail at `/lol-match-history/v1/games/<gameId>` contains all ten, with the same statistics fields.
- `participantIdentities[].player.puuid` exists in both.
- A remake has `gameEndedInEarlySurrender: true` in the player's statistics, confirmed with a real one. `win` is false and `endOfGameResult` is still `GameComplete`. The match was in the list within a few minutes.
- Queue names are in Portuguese, for example "Ranqueada Solo/Duo". Champions have a language-independent `alias`.
- In champion select, `gameData.gameId` is 0.
- **Champion select has the ID of its game** (2026-12-30, one ranked game): `/lol-champ-select/v1/session` has the final `gameId`, while the gameflow session still had the ID of the game before. `actions` has all bans and picks in order, also those of the enemy team. A ban that was not used has champion -1. The answer also contains a chat login and hidden player IDs, so only the turns are stored.
- During a game, the session phase is `InProgress` and `gameData.gameId` is set. **After the game the old ID stays**, even in the lobby and in matchmaking. So the ID counts only in the phases `GameStart`, `InProgress` and `Reconnect`.

### Live game API, one ranked game (2026-12-28, 1,756 polls)

- Before the game the port does not answer, then it answers with status 404 for a few seconds, then 200. After the game it stops answering.
- Events use the game name without the tag line (`riotIdGameName`). Kills, deaths and assists counted from events match the final scoreboard: 8/3/6.
- Void grubs are `HordeKill`. No Atakhan event appeared in this game.
- `TurretKilled` and `InhibKilled` always have `KillerName`, but it can be a minion or a turret.
- There is no event for the end of the game.
- An event is visible at most 1.01 game seconds after it happens.
- Champion names, ability names and queue names are in Portuguese. `rawChampionName` ends with the internal name.

## 2. OBS 33.0.3 (2026-12-28)

- SHA-256 matches the release. All 88 program files have a valid signature. Smart App Control allows OBS.
- First start: no wizard, no dialog, login after 5.7 s. Inputs are only `game-window` and `game-audio`. No microphone or desktop audio.
- `taskkill` without `/F` closes OBS in about 0.5 s.
- **Forced stop:** OBS was ended by force about 20 s into a recording. The file kept 20.0 s of it. The MP4 has one fragment per second, and only the last one is cut. The file plays and seeks in Chromium (about 50 ms per seek).
- **Watching a running recording:** Chromium sends one request per fragment, and reports `PIPELINE_ERROR_READ` when the total size changes between them. So the page asks for the size it saw first. Opening takes about 4 ms per recorded second.
- After the forced stop, OBS started again in 1.1 s with no dialog and no `.sentinel` folder. The app still removes such files before a start, in case a later OBS version writes them.
- After `StopRecord`, the file stays locked for a moment while OBS finishes it.

### Recording of a ranked match (2026-12-28, 120 s, approved by Augusto)

- Window Capture shows the game at 1920x1080 through Vanguard, including the loading screen. Overlays drawn inside the game, such as Overwolf apps, are recorded too.
- Game sound is recorded from about 10 s, when the game itself starts to make sound, until the window closes. Typical level is -35 to -45 dB with the current in-game volume settings.
- OBS skipped 3 of 7,372 rendered frames and 0 output frames, at about 1% CPU. The game log shows frame times mostly between 5 and 7.5 ms while recording.
- The match ended after 72 s of game time because of a remake, so the recording is shorter than the planned 5 minutes. The first full game (plan Task 11) covers long recordings.
- When the game window closes, the picture is black until the recording stops.

## 3. R icon

Skipped by Augusto on 2026-12-28. Milestone 4 waits for this check. Until then `rIcon` and `iconReady` are `null`.

## First full game with the finished app (2026-12-28)

A ranked game of 26 minutes, recorded from start to end by `npm start`'s program while Outplayed was still open.

- One recording, one part, 1563 s, 2.38 GB. No warnings, nothing unknown in the log.
- Marks equal the match result: 5 kills, 5 deaths, 4 assists. Also 4 dragons, 3 grubs, Herald and 1 turret.
- Marks are on time. A kill marked at 1055.6 s is on screen at 1056.2 s or earlier. A death marked at 614.3 s is on screen between 614.6 s and 614.8 s.
- Game clock and video clock never drifted by more than 24 ms from one poll to the next. The longest time between two polls was 1.1 s.
- The video has sound, and jumping in it takes 20 to 40 ms in the browser.
- Video and match became one row through the game ID, within about 95 s after the game.
- The live score counted 210 CS, the match result 219. The page shows the match result once it is there.
- Overlays of Overwolf apps are part of the video.

Still open: OBS closing 30 s after the League client, and the start with Windows.

**Match timelines (December 28)**

- `/lol-match-history/v1/game-timelines/<game ID>` has one frame per minute and one at the end, for all ten players. All 27 stored matches still had one, and the last frame equals the gold and CS of the match result.
- The client fetches a timeline from a server first. One answer took more than 9 seconds, so the limit is 20 seconds. Asked again, it answers in about 15 ms.

**After a restart at the end of a game (December 28)**

- OBS accepts a connection about 25 ms before its scenes are loaded, and refuses requests with code 207 until then. The recorder now waits.
- `rawChampionName` is `game_character_displayname_<name>` for most champions. For Seraphine it ended in `_Name`. The match result now corrects names of a recording.
- The first request for the match list, right after a game, got no answer within 2 seconds. It now has 20 seconds, like the timelines.

**Runes (December 29)**

- A match has six runes per player with three values each. `/lol-game-data/assets/v1/perks.json` says in `endOfGameStatDescs` what each value means. All 1,740 runes of 31 matches had a name and readable values.
- League's text for Lethal Tempo uses the damage as a time, so that line is left out. Celerity had the value -2147483648 twice, so negative values are left out too.
- The small stat runes are not in the match result. ARAM: Mayhem has no runes.

**Damage in fights (December 29)**

- The timeline of the League client has kills without damage: 0 of 37 stored timelines had any. `/lol/match/v5/matches/BR1_<game ID>/timeline` on `americas.api.riotgames.com` has `victimDamageReceived` and `victimDamageDealt`.
- Riot had all 35 ranked matches, back to December 27, with damage for all 2,022 kills. It refused both matches of ARAM: Mayhem with status 403.
- A wrong key gets a refusal too. `/lol/status/v4/platform-data` on `br1.api.riotgames.com` tells the two apart: it answers 200 when the key works.
- In both lists `participantId` is the player on the other side of the victim. In `victimDamageDealt` the `name` is the victim, not the target.
- Slots 0 to 3 are Q, W, E and R, 64 and above are attacks. Slot 0 without a name is not always Q. It holds 5% of the damage and counts as "Other".
- Riot also sends `victimTeamfightDamageReceived` and `...Dealt`, which reach further back. They are equal in about 85% of the kills, and the page does not use them.
- The kill times of the live game API and of Riot differ by 13 to 70 ms in all 834 kills of 15 recordings. All 282 marks for a kill, a death or an assist found their fight.

**Own spells in the video (December 29)**

- Riot's timelines have no event for a cast: 19 kinds of events in 35 matches, none about spells. The damage of 2,022 kills names only Ignite and Smite among the summoner spells.
- The inside of the icons at 1920x1080: R at 943, 995 (30x18), D at 992, 994 and F at 1026, 994 (24x18). The same in five games with Senna, Jinx, Yunara and Taliyah.
- Right after a cast, 57% to 72% of an icon has the dark blue of the cooldown, about 15, 72, 113. Ready icons have at most 12%, also the blue one of Ghost.
- 60 casts in four games kept at least 88% of that blue for the next 4 seconds. Lockouts of Taliyah's R kept at most 79%.
- An icon flashes red when the spell is pressed while it cannot be cast: 10% to 13% of it is red. Other icons stay below 8%. Dead players have dark icons without blue.
- Riot's damage shows my R in 8 fights of the Senna and Jinx games. The video shows a cast in all 8.
- One seek takes about 55 ms, and several videos at once are not faster.

**Profile (December 29)**

- `/lol-summoner/v1/current-summoner`, `/lol-summoner/v1/current-summoner/summoner-profile`, `/lol-ranked/v1/current-ranked-stats` and `/lol-champion-mastery/v1/local-player/champion-mastery` answer with status 200. The LP were already those after the last match.
- Without a rank, `tier` is empty and `division` is `NA`.
- The picture of a skin is the `splashPath` in `/lol-game-data/assets/v1/champions/<champion>.json`. The first digits of the ID of a skin are the champion, the last three the skin. It is a JPEG of 137 kB.
- Form and champions, counted a second time from the raw matches, gave the same numbers.

**Window with Electron 45.8.3 (December 29)**

- Smart App Control is on and lets it run, although `electron.exe` has no signature.
- The area without the window buttons is 963 of 1100 pixels wide, and 1783 of 1920 when maximized. Both match what the page gets through `env(titlebar-area-width)`. A tab in the title bar takes clicks.
- A HEVC recording of 33 minutes plays at 1920x1080 with 0 of 171 frames dropped. The first jump took 178 ms, the next eleven 3 to 8 ms.
- Electron runs `main.ts` without a build step. A top-level `await app.whenReady()` never ends, because Electron waits for the file to finish first.
- Electron ends at once with code -1 when an argument follows a web address. So the address is passed as `--page=<address>`.
- The npm package no longer downloads the program by itself. `install-electron` does.
- The free part of the bar moves the window, tabs and buttons take clicks, and the three buttons of Windows lie beside them, at 900 and 1360 pixels and maximized. Asked with `WM_NCHITTEST`, so without a real mouse.
- Closing the window as with X keeps the tabs, the chosen player and the position of the video. The page saves them in `pagehide`, and Electron writes them before it ends.
- Size, place and maximized are the same after closing and opening. The first start creates `app-window/`.
- A second start brings the minimized window back: 9 of 10 times. The first try left it minimized after 2 seconds, and that did not happen again.
- `app.setPath('userData')` refuses a relative folder with a message that nobody sees, so the recorder passes the whole path.
- Without `electron.exe` the Edge window opens, and the log says why.

**Release as an exe (December 30)**

- `electron.exe` under the name `LoL recorder.exe`, unchanged, runs with Smart App Control on, also when all its files are marked as downloaded from the internet. Started from a script, so what Windows shows after a double click in Explorer is not known yet.
- Electron 45.8.3 has Node 24.24.0 inside. All tests pass with it, the League client answers it, and Riot's web API too.
- The recorder in `src/capture` records a test window from there, with `start.ps1` marked as downloaded. No real game yet.
- The page answers 2.7 seconds after the start, and the window is there after 3.1 seconds. A second start ends by itself and leaves one recorder.
- The zip has 159 MB.
