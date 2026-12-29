import { win32 } from 'node:path'
import type { Settings } from '../data/defaults.ts'

/** The settings that change while the recorder runs. */
export type StorageSettings = Pick<Settings, 'recordingsDirs' | 'cleanupLimitBytes' | 'onlyEvents' | 'allObjectives'>
export type Problem = { readonly problem: string }

const minLimitGb = 10

/** Null when it is not a folder on a drive of this PC. Explorer copies a path with quotes around it. */
const toFolder = (typed: unknown): string | null => {
  if (typeof typed !== 'string') return null
  const folder = win32.normalize(typed.trim().replace(/^"|"$/g, '').trim())
  if (!/^[a-z]:\\[^<>:"|?*\x00-\x1f]*$/i.test(folder)) return null
  return folder.length > 3 ? folder.replace(/\\$/, '') : folder
}

/** Reads what the page sent. */
export const parseWish = (value: unknown): { readonly folder: string; readonly limitBytes: number; readonly onlyEvents: boolean; readonly allObjectives: boolean } | Problem => {
  const { folder: typed, limitGb, onlyEvents, allObjectives } = (value ?? {}) as { readonly folder?: unknown; readonly limitGb?: unknown; readonly onlyEvents?: unknown; readonly allObjectives?: unknown }
  const folder = toFolder(typed)
  if (folder === null) return { problem: 'Type a full folder on a drive of this PC, such as D:\\LoL videos.' }
  if (typeof limitGb !== 'number' || !Number.isFinite(limitGb) || limitGb < minLimitGb) return { problem: `The maximum must be at least ${minLimitGb} GB.` }
  return { folder, limitBytes: Math.round(limitGb * 1e9), onlyEvents: onlyEvents === true, allObjectives: allObjectives === true }
}

/** New games go to the first folder. The others still hold earlier games. */
export const withFolder = (folders: readonly string[], folder: string): readonly string[] =>
  [folder, ...folders.filter(known => known.toLowerCase() !== folder.toLowerCase())]

export const driveOf = (folder: string): string => win32.parse(folder).root.slice(0, 2).toUpperCase()

/** A full drive stops the recording of new games, so the maximum has to be reached before the drive is full. */
export const problemWithRoom = (folder: string, limitBytes: number, fittingBytes: number): string | null => {
  if (limitBytes <= fittingBytes) return null
  const fittingGb = Math.floor(fittingBytes / 1e9)
  return fittingGb < minLimitGb
    ? `There is no room for recordings on ${driveOf(folder)}. Choose another drive.`
    : `Only ${fittingGb} GB fit on ${driveOf(folder)}. Choose a lower maximum or another drive.`
}
