# LoL recorder

English | [Português (Brasil)](README.pt-BR.md) | [Español](README.es.md)

Records every League of Legends game on this PC and marks your fights in the video. No Overwolf, no ads. Nothing leaves the PC, unless you add a Riot API key to see the damage in fights.

- Starts OBS when the League client opens, records each game from start to end, and closes OBS after the client closes.
- Marks your kills, deaths and assists, and the epic monsters, turrets and inhibitors that you destroyed or assisted on. A setting shows all objectives, with the others marked as not assisted.
- Shows the damage behind each kill, death and assist: who hurt the player that died, with which spell, and what that player dealt back. Each fight in the list starts with the damage you dealt and took in it. It says which fights were one against one. This needs a [Riot API key](#damage-in-fights).
- Plays the event that you click, from 15 seconds before it to 8 seconds after it. When other events follow closely, it plays until the last one. The time beside a group plays the whole group.
- Follows the video: the event that plays is highlighted in the list and on the timeline, and a card shows its damage and your spells. Between two events the card shows the next one. Click it to play that event.
- Moves the video 5 seconds with the left and right arrow keys, and one frame with `Ctrl` and an arrow key.
- Shows which summoner spells and ultimates you used in each fight, and plays the cast when you click it. See [Spells in fights](#spells-in-fights).
- Opens on your profile: rank, level and mastery from the League client, and from your stored matches your last 20 games and the champions that you play most. The numbers from the client stay when it closes, with the time they are from.
- Shows the match history and each match in a tab, in the title bar of the window. The same tabs are open after a restart. A match keeps the player that you chose and the position of its video.
- Keeps your match history: champion, result, KDA, CS, duration and total gold. Open a game to see your numbers, items, and gold and CS at each minute, and your runes with what each one did. All ten players are below, also with their runes. Rest the mouse on an item, a summoner spell or a rune to read what it does, as in the game. The texts are those of the current patch, and a `?` stands for a number that only the running game knows. Click a player to put that player in the main card. "Show details" gives the card large graphs with their scale, and the text of each rune. "Switch to video" puts the video in the place of the numbers, with its timeline below it, and "Switch to overview" brings the numbers back. The League client offers only the 20 newest matches, so older ones are not available, but every match since the first start stays. Numbers and graphs need the open client for about two minutes after a game. If you close it sooner, the list says "No gold data" until the client opens again.
- Lists the games of a period that you choose, grouped by day, week or month, each with its wins and losses.
- Shows matches, videos and marks at <http://127.0.0.1:4747>.
- Keeps the whole match or, if you choose so in the settings, only its events in one short video. That needs about a third of the space.
- Deletes the oldest videos above a maximum that you choose, 300 GB at first. Games that you keep with the button are never deleted.

It reads the two local APIs that Riot provides, the live game API and the League client API, and with a key also Riot's web API. It never touches the game's memory and shows nothing in the game.

## Setup

Needs Windows, Node 24 or newer, and an NVIDIA graphics card.

1. Download `OBS-Studio-33.0.3-Windows-x64.zip` from the [OBS releases](https://github.com/obsproject/obs-studio/releases/tag/33.0.3) and extract it to `vendor/obs`, so that `vendor/obs/bin/64bit/obs64.exe` exists. This OBS is separate from any other OBS on the PC. The recorder writes its settings before each start.
2. Set League to borderless or windowed mode. Exclusive fullscreen gives a black picture.
3. Run `npm install` in this folder. It downloads Electron, the program that shows the window, about 370 MB on the disk.
4. Add the app to the Start menu:

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\install-app.ps1
   ```

5. If Windows asks whether OBS may accept connections from networks, refuse. OBS opens its control port on every network address and has no setting for that. The recorder reaches it from this PC without any permission.

## Use

Open "LoL recorder" from the Start menu. It starts the recorder and opens its window. You can close the window: the recorder keeps running without one, and opening the app again brings the window back. "Stop recorder" in the window ends the recorder and its OBS.

The window is Electron. It shows the page of the recorder and nothing else. If it is not installed or cannot start, Microsoft Edge shows the page in a window without tabs and address bar, and the log says why. Edge keeps its own open tabs and filters.

Click a game to open it in a tab. The middle mouse button, or `Ctrl` and a click, opens it without leaving the list. The middle mouse button also closes a tab.

`npm start` runs the recorder in a terminal instead, and `Ctrl+C` stops it.

To start the recorder at each sign-in, without a window:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\autostart.ps1
```

Both scripts undo their work with `-Remove`.

## Settings

"Settings" in the window changes the folder for recordings, the maximum storage, what to keep from each match and which objectives show. All count at once, without a restart:

- New games go to the new folder. Earlier videos stay where they are, still show in the list, and count towards the maximum. To bring them along, stop the recorder and move their folders into the new one.
- The oldest videos are deleted after a game, never at the moment you save. If a lower maximum costs videos, the window says how many before it saves.
- "Only events" still records the whole match, because a clip starts before its event. After the match it copies the marked moments into one video, without a loss of quality, and deletes the whole one. A clip can start up to a second early. The whole video stays when the match has no events, when you keep it before it ends, or when cutting fails. A later change of `fight` cannot bring back what was cut away.
- "Objectives" shows only those that you destroyed or assisted on, as League counts it, or all of both teams. It changes only what the page shows, also for earlier games. "Only events" always keeps all objectives in the video, so you can still show them later.

Everything else is in `config.json`, which the first start creates. Add only what you want to change, then start the recorder again. All settings and their defaults are in [src/data/defaults.ts](src/data/defaults.ts). Example:

```json
{
  "obsPassword": "keep the generated value",
  "dataDir": "F:\\lol-recorder",
  "fight": { "beforeMs": 20000 }
}
```

Marks are calculated from the stored events each time, so changing `fight` also changes old games.

### Damage in fights

The local APIs do not say who did which damage. Riot's web API does, but only with a key of your own:

1. Sign in at <https://developer.riotgames.com>. The key on that page stops after 24 hours. Register the product there for a personal key.
2. Add it to `config.json` as `"riotApiKey": "RGAPI-..."`. A new key counts from the next match on, without a restart.

After each match the recorder asks Riot for that match, and for earlier ones that are still missing. It sends only the key and the match ID. When the key stops working, the window says so.

- Riot counts only the fight that led to a death. Damage between two players who lived is not in it, and a fight without a death has none.
- When you and an opponent both die, both deaths have the damage between you. The total of a fight counts it once, with the larger of the two numbers.
- "Other" is damage that Riot sends without the name of a spell, for example from items.
- Riot does not share every mode. ARAM: Mayhem is refused.
- Works for accounts on servers in the Americas.

### Spells in fights

Neither League nor Riot says when a spell was cast, so there are two sources:

- **Your own spells** come from the video. The page looks at your R, D and F icons once per second in each fight and finds the moment a cooldown starts. The first time you open a game this takes about 40 seconds. Each fight is kept in the browser as soon as it is read, so it is not read again when more data about the game arrives or when you change a setting.
- **Spells of other players** come from the damage. R, Ignite and Smite stand beside a champion when they did damage in that fight. Flash, Heal, Exhaust and an ultimate without damage cannot be known, so a missing picture does not mean that the spell was not used.

An own ultimate with a cooldown below about 25 seconds is missing, because champions such as Taliyah have short lockouts that look the same. The places of the icons are those of a picture of 1920x1080 with the current HUD size. After a change of the HUD size in League, measure `strip` and `icons` in `web/casts.js` again.

### Recording without OBS (being tested)

`"recorder": "own"` in `config.json` records with the program in `src/capture` instead of OBS. It is C# source that Windows PowerShell compiles in memory at each start, so there is nothing to install and Smart App Control does not block it. It records the inside of the game window with the mouse cursor and the sound of the game, as HEVC with constant quality. `video.quality` (1 to 100) sets the quality, and the size follows from the picture: 50, the default, needed 1.6 GB for 30 minutes in a real match, 59% of what OBS needed. OBS is not needed then.

## Files

`dataDir` is `E:\lol-recorder` by default. Recordings are in its folder `games` until you choose another one in the settings.

| Path | Content |
|---|---|
| `games/<start time>/video-1.mp4` | The recording. More parts exist if OBS stopped during the game or you reconnected. |
| `games/<start time>/game.json` | Events, scores and the link between game time and video time |
| `matches/<game ID>.json` | Full result of each match with all ten players, as the League client sent it |
| `timelines/<game ID>.json` | Gold, CS and more of each player at every minute, as the League client sent it |
| `damage/<game ID>.json` | The damage behind each kill, as Riot's web API sent it, about 0.9 MB for each match |
| `profile.json` | Your account, rank, mastery and chosen skin, as the League client sent them |
| `assets/` | Names and pictures of champions, items, spells and runes, queue names, and the pictures of your profile, from the League client |
| `app-window/` | Size, position, open tabs and cache of the app window |
| `window/` | The same for the window of Edge |
| `log.txt` | What the recorder did, and every problem |

## Development

`npm test` runs the tests, `npm run check` checks the types. There is no build step. Electron is the only runtime package. Its version is fixed, because Smart App Control judges each new version again. It runs `src/window/main.ts`, and the recorder itself stays a Node program. Logic is in `src/calc` as pure functions, everything that touches the outside is in `src/io`.

This README is the reference. A change here also has to go into `README.pt-BR.md` and `README.es.md`.

## License

[MIT](LICENSE)

LoL recorder isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
