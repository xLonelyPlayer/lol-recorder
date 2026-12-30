import { createPicture, element, toDate, toRate, toRatio } from './elements.js'
import { createGame } from './games.js'

// The first tab: who I am, my rank, and how I played lately.

// --- Calculations ---

const queueNames = { solo: 'Solo/Duo', flex: 'Flex' }

export const toRankTitle = ({ tier, division, points, placementsLeft }) => tier
  ? `${tier}${division ? ` ${division}` : ''}, ${points} LP`
  : placementsLeft > 0 ? `Unranked, ${placementsLeft} placement ${placementsLeft === 1 ? 'game' : 'games'} left` : 'Unranked'

export const toWinRate = ({ wins, losses }) => wins + losses > 0 ? `${Math.round(wins / (wins + losses) * 100)}%` : ''

const toRecord = ({ wins, losses }) => `${wins} ${wins === 1 ? 'win' : 'wins'}, ${losses} ${losses === 1 ? 'loss' : 'losses'}`

// --- Page ---

/** A picture that can be missing, and what stands in for it then. */
const createImage = (className, src, ...substitutes) => {
  const image = element('img', { className, src, alt: '' })
  image.onerror = () => image.replaceWith(...substitutes)
  return image
}

const createBanner = ({ savedAt, name, tag, level, levelProgress, iconId, backgroundId }) => element('section', { className: 'banner' },
  ...(backgroundId === null ? [] : [createImage('skin', `/assets/profile-background/${backgroundId}.jpg`)]),
  createImage('profile-icon', `/assets/profile-icon/${iconId}.jpg`, element('span', { className: 'profile-icon' })),
  element('div', {},
    element('h1', {}, name, ' ', element('small', {}, `#${tag}`)),
    element('p', {}, `Level ${level}`),
    element('progress', { value: levelProgress, ariaLabel: `Way to level ${level + 1}`, title: `${Math.round(levelProgress * 100)}% of the way to level ${level + 1}` }),
    element('p', { className: 'quiet' }, `As of ${toDate(savedAt)}`)))

const createRank = rank => {
  const hasGames = rank.wins + rank.losses > 0
  return element('section', { className: 'rank' },
    element('h2', { className: 'quiet' }, queueNames[rank.queue]),
    element('strong', {}, toRankTitle(rank)),
    element('p', { className: 'quiet' }, hasGames ? `${toRecord(rank)}, ${toWinRate(rank)}` : 'No games'))
}

const createFact = (label, value) => element('div', {}, element('dt', {}, label), element('dd', {}, element('strong', {}, value)))

const createForm = form => form.games === 0
  ? element('p', { className: 'quiet' }, 'No games on Summoner\'s Rift yet.')
  : element('section', {},
    element('h2', {}, `Last ${form.games === 1 ? 'game' : `${form.games} games`}`),
    element('dl', { className: 'facts' },
      createFact('Wins and losses', toRecord(form)),
      createFact('Win rate', toWinRate(form)),
      createFact('KDA', toRatio(form)),
      createFact('CS per minute', toRate(form.csPerMinute))))

/** `rows` have the champion first and then a text for each other column. */
const createTable = (title, columns, rows) => element('section', {},
  element('h2', {}, title),
  element('table', {},
    element('thead', {}, element('tr', {}, ...['Champion', ...columns].map(column => element('th', { scope: 'col' }, column)))),
    element('tbody', {}, ...rows.map(([{ championId, champion }, ...texts]) => element('tr', {},
      element('td', {}, createPicture('champion', { id: championId }), champion),
      ...texts.map(text => element('td', {}, text)))))))

const createChampions = champions => createTable('Most played', ['Games', 'Win rate', 'KDA', 'CS per minute'],
  champions.map(champion => [champion, champion.games, toWinRate(champion), toRatio(champion), toRate(champion.csPerMinute)]))

const createMastery = mastery => createTable('Mastery', ['Level', 'Points'],
  mastery.map(entry => [entry, entry.level, entry.points.toLocaleString()]))

/** The first tab. Without an account the League client was never open, so only what comes from the matches shows. */
export const createProfile = ({ account, form, champions, recent }) => [
  ...(account
    ? [createBanner(account), element('div', { className: 'pair' }, ...account.ranks.map(createRank))]
    : [element('p', { className: 'hint' }, 'Rank and level come when the League client opens.')]),
  createForm(form),
  element('div', { className: 'pair' },
    ...(champions.length > 0 ? [createChampions(champions)] : []),
    ...(account?.mastery.length ? [createMastery(account.mastery)] : [])),
  element('section', { className: 'last-games' },
    ...(recent.length > 0 ? [element('h2', {}, 'Last games'), element('ul', {}, ...recent.map(createGame))] : []),
    element('a', { className: 'button', href: '#history' }, 'Match history')),
]
