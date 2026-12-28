export type TagKind = 'kill' | 'death' | 'assist' | 'dragon' | 'herald' | 'baron' | 'grubs' | 'atakhan' | 'turret' | 'inhibitor' | 'ultimate'

type ObjectiveTag = { readonly kind: TagKind; readonly label: string; readonly onlyWithMe: boolean }

/** Event names of the live game API. AtakhanKill has not been seen in a real game yet. */
export const objectiveTags: ReadonlyMap<string, ObjectiveTag> = new Map([
  ['DragonKill', { kind: 'dragon', label: 'Dragon', onlyWithMe: false }],
  ['HeraldKill', { kind: 'herald', label: 'Herald', onlyWithMe: false }],
  ['BaronKill', { kind: 'baron', label: 'Baron', onlyWithMe: false }],
  ['HordeKill', { kind: 'grubs', label: 'Void grubs', onlyWithMe: false }],
  ['AtakhanKill', { kind: 'atakhan', label: 'Atakhan', onlyWithMe: false }],
  ['TurretKilled', { kind: 'turret', label: 'Turret', onlyWithMe: true }],
  ['InhibKilled', { kind: 'inhibitor', label: 'Inhibitor', onlyWithMe: true }],
])

/** Events that are known and deliberately give no bookmark. Any other name goes to the log. */
export const eventsWithoutTag: ReadonlySet<string> = new Set([
  'GameStart', 'GameEnd', 'MinionsSpawning', 'FirstBlood', 'FirstBrick', 'Multikill', 'Ace', 'InhibRespawned',
])

export const isKnownEvent = (name: string): boolean =>
  name === 'ChampionKill' || objectiveTags.has(name) || eventsWithoutTag.has(name)
