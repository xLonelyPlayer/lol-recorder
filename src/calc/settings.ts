import type { Settings } from '../data/defaults.ts'

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Fills missing settings from the defaults, one level deep, so `fight.beforeMs` can be changed alone. */
export const withDefaults = <T extends object>(base: T, changes: Partial<T>): T => {
  const entries = Object.entries({ ...base, ...changes }).map(([key, value]) => {
    const original = (base as Record<string, unknown>)[key]
    return [key, isPlainObject(original) && isPlainObject(value) ? { ...original, ...value } : value]
  })
  return Object.fromEntries(entries) as T
}

/** What a release does differently from a checkout. Both folders lie outside the program, so a new version keeps settings and videos. */
export const releaseDefaults = (settingsDir: string, videosDir: string): Partial<Settings> => ({ dataDir: settingsDir, recordingsDirs: [videosDir], recorder: 'own' })
