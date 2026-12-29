import type { Settings } from '../data/defaults.ts'
import { objectiveTags, type TagKind } from '../data/event-tags.ts'
import type { GameEvent, GameRecord } from '../data/types.ts'
import { findFight, type Fight } from './fights.ts'
import { locate } from './sync.ts'

/** The fight is there for a kill, a death or an assist whose damage is known. Only an objective can be without me. */
export type Tag = { readonly kind: TagKind; readonly label: string; readonly notAssisted?: true; readonly startMs: number; readonly endMs: number; readonly atMs: number; readonly fight?: Fight }
/** One or more events whose ranges touch. */
export type Bookmark = { readonly part: number; readonly startMs: number; readonly endMs: number; readonly tags: readonly Tag[] }
export type BookmarkRules = Pick<Settings, 'fight' | 'ultimate' | 'iconReady' | 'allObjectives'>

type TagName = Pick<Tag, 'kind' | 'label' | 'notAssisted'>

const nameTag = (event: GameEvent, isMe: (name: unknown) => boolean, championOf: ReadonlyMap<string, string>): TagName | null => {
  // Players who hide their name appear in events as their champion already.
  const shown = (name: unknown): string => typeof name === 'string' ? championOf.get(name) ?? name : 'an unknown player'
  const isAssist = Array.isArray(event['Assisters']) && event['Assisters'].some(isMe)
  if (event.EventName === 'ChampionKill') {
    if (isMe(event['KillerName'])) return { kind: 'kill', label: `Killed ${shown(event['VictimName'])}` }
    if (isMe(event['VictimName'])) return { kind: 'death', label: `Died to ${shown(event['KillerName'])}` }
    return isAssist ? { kind: 'assist', label: `Assist on ${shown(event['VictimName'])}` } : null
  }
  const objective = objectiveTags.get(event.EventName)
  if (!objective) return null
  const label = objective.kind === 'dragon' && event['DragonType'] ? `${event['DragonType']} dragon` : objective.label
  return { kind: objective.kind, label, ...(!isAssist && !isMe(event['KillerName']) && { notAssisted: true }) }
}

/** Length of a video part. The clock helps when the app stopped before it saved the final length. */
export const partLength = (record: GameRecord, part: number): number => Math.max(
  0,
  ...record.parts.filter(video => video.part === part).map(video => video.durationMs),
  record.clock.findLast(sample => sample.part === part)?.videoMs ?? 0,
)

const addToMerged = (merged: readonly Bookmark[], next: Bookmark): readonly Bookmark[] => {
  const last = merged.at(-1)
  if (!last || last.part !== next.part || next.startMs > last.endMs) return [...merged, next]
  return [...merged.slice(0, -1), { ...last, endMs: Math.max(last.endMs, next.endMs), tags: [...last.tags, ...next.tags] }]
}

export const calculateBookmarks = (
  record: GameRecord,
  rules: BookmarkRules,
  championOf: ReadonlyMap<string, string> = new Map(),
  fights: readonly Fight[] = [],
): readonly Bookmark[] => {
  const isMe = (name: unknown): boolean => typeof name === 'string' && record.myNames.includes(name)

  const single = record.events.flatMap((event): readonly Bookmark[] => {
    const tag = nameTag(event, isMe, championOf)
    const place = tag && locate(event.EventTime, record.clock)
    if (!tag || !place || (tag.notAssisted && !rules.allObjectives)) return []
    const startMs = Math.max(0, place.videoMs - rules.fight.beforeMs)
    const endMs = Math.min(partLength(record, place.part), place.videoMs + rules.fight.afterMs)
    const fight = findFight(event, fights)
    return startMs < endMs ? [{ part: place.part, startMs, endMs, tags: [{ ...tag, startMs, endMs, atMs: place.videoMs, ...(fight && { fight }) }] }] : []
  })

  return single
    .toSorted((a, b) => a.part - b.part || a.tags[0]!.atMs - b.tags[0]!.atMs)
    .reduce(addToMerged, [])
}
