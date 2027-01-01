import { resultTexts } from './elements.js'

// Calculations for the tabs. An address is what stands behind the # of the page: nothing for the profile, "live" for the running game, "history", or the key of a game.
// Tabs are { hasHistory, matches: [{ key, playerId, seconds }] }: the player in the card, null for me, and the position in each part of the video.

export const noTabs = { hasHistory: false, matches: [] }

const isObject = value => typeof value === 'object' && value !== null

const parseMatch = ({ key, playerId, seconds }) => ({
  key,
  playerId: typeof playerId === 'number' ? playerId : null,
  seconds: Object.fromEntries(Object.entries(isObject(seconds) ? seconds : {}).filter(([, position]) => typeof position === 'number')),
})

/** Reads what the browser kept. What cannot be read is left out. */
export const parseTabs = text => {
  try {
    const { hasHistory, matches } = JSON.parse(text) ?? {}
    return { hasHistory: hasHistory === true, matches: (Array.isArray(matches) ? matches : []).filter(match => isObject(match) && typeof match.key === 'string' && match.key !== '').map(parseMatch) }
  } catch {
    return noTabs
  }
}

/** The tabs with one for this address. */
export const withTab = (tabs, address) =>
  address === '' || address === 'live' || tabs.matches.some(({ key }) => key === address) ? tabs
    : address === 'history' ? { ...tabs, hasHistory: true }
      : { ...tabs, matches: [...tabs.matches, { key: address, playerId: null, seconds: {} }] }

export const withoutTab = (tabs, address) => address === 'history'
  ? { ...tabs, hasHistory: false }
  : { ...tabs, matches: tabs.matches.filter(({ key }) => key !== address) }

/** The address to show when this tab was the open one and closes. `shown` are the tabs of toShownTabs, because a hidden one cannot be next. */
export const afterClosing = (shown, address) => {
  const index = shown.findIndex(tab => tab.address === address)
  return (shown[index + 1] ?? shown[index - 1])?.address ?? ''
}

export const withPlace = (tabs, address, { playerId, seconds }) =>
  ({ ...tabs, matches: tabs.matches.map(match => match.key === address ? { ...match, playerId, seconds } : match) })

const toTitle = row => !row ? 'Match' : row.result === 'unknown' ? row.champion : `${row.champion}, ${resultTexts[row.result]}`

/**
 * What the row of tabs shows. The list of games is empty while its drive is not connected, so a game that is not in it is only not shown.
 * The tab of the running game is there while a game runs, and while it is the open one.
 */
export const toShownTabs = ({ hasHistory, matches }, rows, address, isLive = false) => [
  { address: '', title: 'Profile', canClose: false },
  ...(isLive || address === 'live' ? [{ address: 'live', title: 'Live', canClose: false }] : []),
  ...(hasHistory ? [{ address: 'history', title: 'Match history', canClose: true }] : []),
  ...matches
    .map(({ key }) => ({ key, row: rows.find(row => row.key === key) }))
    .filter(({ key, row }) => row || key === address)
    .map(({ key, row }) => ({ address: key, title: toTitle(row), canClose: true })),
]
