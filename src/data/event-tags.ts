export type TagKind = 'kill' | 'death' | 'assist' | 'dragon' | 'herald' | 'baron' | 'grubs' | 'atakhan' | 'turret' | 'inhibitor' | 'ultimate'

type ObjectiveTag = { readonly kind: TagKind; readonly label: string }

/** Event names of the live game API. AtakhanKill has not been seen in a real game yet. */
export const objectiveTags: ReadonlyMap<string, ObjectiveTag> = new Map([
  ['DragonKill', { kind: 'dragon', label: 'Dragon' }],
  ['HeraldKill', { kind: 'herald', label: 'Herald' }],
  ['BaronKill', { kind: 'baron', label: 'Baron' }],
  ['HordeKill', { kind: 'grubs', label: 'Void grubs' }],
  ['AtakhanKill', { kind: 'atakhan', label: 'Atakhan' }],
  ['TurretKilled', { kind: 'turret', label: 'Turret' }],
  ['InhibKilled', { kind: 'inhibitor', label: 'Inhibitor' }],
])

/** Events that are known and deliberately give no bookmark. Any other name goes to the log. */
export const eventsWithoutTag: ReadonlySet<string> = new Set([
  'GameStart', 'GameEnd', 'MinionsSpawning', 'FirstBlood', 'FirstBrick', 'Multikill', 'Ace', 'InhibRespawned',
])

export const isKnownEvent = (name: string): boolean =>
  name === 'ChampionKill' || objectiveTags.has(name) || eventsWithoutTag.has(name)
