# Own recorder: design

Date: 2026-12-29
Issue: https://github.com/xLonelyPlayer/lol-recorder/issues/21

## Purpose

Record a match without OBS. Smaller files with the same visible quality, less memory, and only our own code between the game and the file.

## Why this way

Smart App Control blocks programs that were built on this PC. It does not block C# source that the signed Windows PowerShell compiles in memory. A one-minute trial on 2026-12-29 recorded the League client window with only its own sound at 60 pictures per second, with none late.

So the recorder is C# source in this repository. Windows itself brings everything it calls: Windows Graphics Capture for the picture, process loopback for the sound, and Media Foundation with the encoder of the graphics card for the file.

## Parts

| File | Kind | Responsibility |
|---|---|---|
| `src/capture/Windows.cs` | Action | Declarations of the Windows functions |
| `src/capture/Recorder.cs` | Action | Records one window and its sound, answers requests |
| `src/capture/PiecesFile.cs` | Both | Writes the video file piece by piece. The bytes come from pure functions |
| `src/capture/start.ps1` | Action | Compiles all three and runs them |
| `src/io/capture.ts` | Action | Starts that program and talks to it. Same type as `src/io/obs.ts` |
| `src/calc/fragments.ts` | Calculation | Reads the index out of a file written in pieces |
| `src/io/complete.ts` | Action | Gives such a file a normal index |

The setting `recorder` in `config.json` chooses `"obs"` (default) or `"own"`. The main loop does not know which one runs.

## Behaviour

- **Picture**: the inside of the game window on a canvas of `video.width` x `video.height`, with the mouse cursor, at a constant `video.fps`. When the window sends no new picture, the last one is repeated. A closed window is looked for again each second, so a reconnect continues in the same file.
- **Sound**: the process that owns the window, and its children. Holes are filled with silence, so sound never moves against the picture.
- **File**: HEVC with constant quality, a key picture every second, AAC sound. It is written in pieces of one second. Windows can write such files too, but its writer refuses HEVC (tested on 2026-12-29), so `PiecesFile.cs` does it. After the recording, `complete.ts` appends a normal index and turns everything before it into one data box, without moving any data.
- **Control**: a named pipe that only this Windows user can open. One line per request, one line per answer: `status`, `start`, `finish`, `picture`, `quit`.
- **Crashes**: the program keeps recording when the app crashes, and the app adopts it after a restart, as with OBS. When the program itself crashes, the file keeps everything up to the last whole piece, and the app starts a new part.

## Not done

- No change of the default. That needs one full match recorded beside OBS, and a comparison of both videos.
- No removal of OBS before that.
- No start sound, no overlay, no other windows, no AV1 (the graphics card cannot encode it).
