type Range = { readonly beforeMs: number; readonly afterMs: number }

export type Settings = {
  readonly dataDir: string
  /** New recordings go to the first folder. The others still hold earlier ones. */
  readonly recordingsDirs: readonly string[]
  readonly leagueDir: string
  /** "own" records with src/capture instead of OBS. */
  readonly recorder: 'obs' | 'own'
  readonly obsDir: string
  readonly obsPort: number
  readonly obsPassword: string
  readonly pagePort: number
  /** From developer.riotgames.com. Empty leaves out the damage in fights, which only Riot's web API has. */
  readonly riotApiKey: string
  /** OBS uses the bitrate. The own recorder uses the quality, 1 to 100, and the size follows from the picture. */
  readonly video: { readonly width: number; readonly height: number; readonly fps: number; readonly bitrateKbps: number; readonly quality: number }
  readonly fight: Range
  readonly ultimate: Range
  readonly cleanupLimitBytes: number
  /** After a game, only the marked moments of its video are left. */
  readonly onlyEvents: boolean
  /** Also marks the objectives that I neither destroyed nor assisted on. */
  readonly allObjectives: boolean
  readonly minFreeBytes: number
  /** Position of the R icon in the game picture. Null until it has been measured, see docs/checks.md. */
  readonly rIcon: { readonly x: number; readonly y: number; readonly size: number } | null
  /** The icon counts as ready from these values on. Null turns ultimate bookmarks off. */
  readonly iconReady: { readonly brightness: number; readonly saturation: number } | null
}

export const defaults: Omit<Settings, 'recordingsDirs' | 'obsDir' | 'obsPassword'> = {
  dataDir: 'E:\\lol-recorder',
  leagueDir: 'C:\\Riot Games\\League of Legends',
  recorder: 'obs',
  obsPort: 4466,
  pagePort: 4747,
  riotApiKey: '',
  video: { width: 1920, height: 1080, fps: 60, bitrateKbps: 12000, quality: 50 },
  fight: { beforeMs: 15000, afterMs: 8000 },
  ultimate: { beforeMs: 5000, afterMs: 10000 },
  cleanupLimitBytes: 300e9,
  onlyEvents: false,
  allObjectives: false,
  minFreeBytes: 10e9,
  rIcon: null,
  iconReady: null,
}
