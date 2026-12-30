// The timeline at the top of the page: the marks of one recorded game, calculated by the app.

/** Length of the recording in seconds. */
const length = 1703

/** Kind, text, time of the event, and the range that the app plays. Then who took damage and from whom. The picture is stills/<number>.webp. */
const marks = [
  ['assist', 'Assist on Locke', 248, 233, 256, 'Locke', 'you 277, Fiddlesticks 226'],
  ['assist', 'Assist on Kayn', 412, 397, 426, 'Kayn', 'Fiddlesticks 825, you 409'],
  ['assist', 'Assist on Locke', 418, 403, 426, 'Locke', 'Fiddlesticks 548, you 240'],
  ['objective', 'Water dragon', 540, 525, 548],
  ['assist', 'Assist on Locke', 579, 564, 587, 'Locke', 'you 943, Senna 619'],
  ['kill', 'Killed Locke, 1v1', 708, 693, 716, 'Locke', 'you 1,624'],
  ['assist', 'Assist on Seraphine', 838, 823, 851, 'Seraphine', 'Senna 852, Fiddlesticks 433, you 318'],
  ['kill', 'Killed Draven', 843, 828, 851, 'Draven', 'you 703, Senna 544'],
  ['kill', 'Killed Kayn', 871, 856, 899, 'Kayn', 'Senna 603, you 560, Fiddlesticks 422'],
  ['objective', 'Fire dragon', 891, 876, 899],
  ['assist', 'Assist on Seraphine', 968, 953, 976, 'Seraphine', 'Mel 779, you 652, Senna 262'],
  ['objective', 'Turret', 1004, 989, 1012],
  ['kill', 'Killed Locke', 1131, 1116, 1139, 'Locke', 'you 1,488'],
  ['kill', 'Killed Draven', 1187, 1172, 1195, 'Draven', 'you 1,614'],
  ['death', 'Died to Draven', 1187, 1172, 1195, 'you', 'Draven 1,710'],
  ['kill', 'Killed Kayn', 1249, 1234, 1268, 'Kayn', 'Fiddlesticks 1,126, Mel 659, you 581'],
  ['kill', 'Killed Seraphine, 1v1', 1257, 1242, 1268, 'Seraphine', 'you 1,488'],
  ['death', 'Died to Draven', 1260, 1245, 1268, 'you', 'Malphite 1,239, Draven 1,018, Seraphine 267'],
  ['assist', 'Assist on Malphite', 1411, 1396, 1419, 'Malphite', 'Mel 1,874, you 1,168, Senna 448'],
  ['objective', 'Baron', 1449, 1434, 1457],
  ['assist', 'Assist on Locke', 1480, 1465, 1488, 'Locke', 'Gangplank 1,590, you 750'],
  ['kill', 'Killed Seraphine', 1504, 1489, 1512, 'Seraphine', 'you 2,227, Senna 225'],
  ['objective', 'Turret', 1532, 1517, 1549],
  ['objective', 'Inhibitor', 1541, 1526, 1549],
  ['objective', 'Air dragon', 1601, 1586, 1609],
  ['assist', 'Assist on Draven', 1651, 1636, 1693, 'Draven', 'Mel 1,058, Fiddlesticks 663, Senna 23'],
  ['assist', 'Assist on Malphite', 1659, 1644, 1693, 'Malphite', 'Mel 2,543, Gangplank 1,221, Senna 503'],
  ['objective', 'Inhibitor', 1671, 1656, 1693],
  ['objective', 'Turret', 1685, 1670, 1693],
].map(([kind, label, at, from, to, victim, damage], index) => ({ kind, label, at, from, to, victim, damage, still: `/stills/${String(index + 1).padStart(2, '0')}.webp` }))

// --- Calculations ---

const toClock = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
const toPlace = seconds => `${seconds / length * 100}%`

/** Marks that play until the same moment are one block. */
const toRanges = all => [...Map.groupBy(all, mark => mark.to)].map(([to, group]) => ({ from: Math.min(...group.map(mark => mark.from)), to }))

const toLines = ({ at, from, to, victim, damage }) => [
  `${toClock(at)}. The app plays ${toClock(from)} to ${toClock(to)}.`,
  ...(damage ? [`Damage to ${victim}: ${damage}`] : []),
]

// --- Page ---

const element = (tag, properties = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), properties)
  node.append(...children)
  return node
}

const track = document.querySelector('#timeline fieldset')
const still = document.getElementById('still')
const event = document.getElementById('event')
const playhead = element('div', { className: 'playhead' })

const ranges = toRanges(marks).map(range => {
  const block = element('div', { className: 'range' })
  Object.assign(block.style, { left: toPlace(range.from), width: toPlace(range.to - range.from) })
  return { ...range, block }
})

let shown = null
const show = async mark => {
  shown = mark
  playhead.style.left = toPlace(mark.at)
  for (const { to, block } of ranges) block.classList.toggle('current', to === mark.to)
  const title = element('strong', {}, mark.label)
  title.dataset.kind = mark.kind
  event.replaceChildren(title, ...toLines(mark).map(line => element('span', {}, line)))
  // The earlier picture stays until the next one is there. Another mark can be picked before that.
  const next = element('img', { src: mark.still })
  await next.decode().catch(() => undefined)
  if (shown === mark) still.src = mark.still
}

const inputs = marks.map(mark => {
  const input = element('input', { type: 'radio', name: 'mark', className: 'mark', title: mark.label, ariaLabel: `${toClock(mark.at)}, ${mark.label}`, onchange: () => show(mark) })
  input.dataset.kind = mark.kind
  input.style.left = toPlace(mark.at)
  return input
})

track.append(...ranges.map(({ block }) => block), playhead, ...inputs)

// The mark that the page already shows. On a narrow screen the timeline scrolls to it.
const first = marks.findIndex(({ still: path }) => path === still.getAttribute('src'))
inputs[first].checked = true
const strip = track.parentElement
strip.scrollLeft = inputs[first].offsetLeft + track.offsetLeft - strip.clientWidth / 2
// The line runs from the start of the game to that mark once.
playhead.getBoundingClientRect()
show(marks[first])
