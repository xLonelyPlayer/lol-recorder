/** Tags that League's texts use for the same thing. Tags that are not here keep the color of the text around them. */
const tagsOfTone = {
  title: ['passive', 'active', 'unique', 'spellname', 'spellpassive', 'raritymythic', 'raritylegendary', 'raritygeneric'],
  number: ['attention', 'scalelevel', 'b'],
  keyword: ['keyword', 'keywordmajor', 'keywordstealth', 'status', 'onhit', 'lol-uikit-tooltipped-keyword'],
  physical: ['physicaldamage', 'scalead', 'scalelethality', 'armorpen'],
  magic: ['magicdamage', 'scaleap'],
  true: ['truedamage'],
  healing: ['healing', 'health', 'scalehealth', 'lifesteal', 'omnivamp'],
  shield: ['shield'],
  mana: ['scalemana'],
  armor: ['scalearmor'],
  resistance: ['scalemr'],
  speed: ['speed', 'ms', 'attackspeed'],
  gold: ['gold', 'ornnbonus'],
  quiet: ['rules', 'flavortext', 'i'],
} as const

export type Tone = keyof typeof tagsOfTone
export type Piece = { readonly text: string; readonly tone: Tone | null }
/** An empty line is a gap between two paragraphs. */
export type Line = readonly Piece[]

const toneOfTag: ReadonlyMap<string, Tone> = new Map(Object.entries(tagsOfTone).flatMap(([tone, tags]) => tags.map(tag => [tag, tone as Tone] as const)))

type Reading = { readonly openTags: readonly string[]; readonly lines: readonly Line[] }

const isBlank = (line: Line): boolean => line.every(piece => piece.text.trim() === '')

/**
 * The client leaves a 0 where only the running game knows the number, such as "deals 0 Magic Damage". Ranges such as "0-30%" are real.
 * ponytail: a true lone 0 would also become "?". The 194 items of the matches stored in December 2026 have none.
 */
const markUnknown = (text: string): string => text.replace(/\s*\(0s\)/g, '').replace(/(?<![\d.,])0(?![.,]?\d|-\d)/g, '?')

const addText = ({ openTags, lines }: Reading, text: string): Reading => {
  const tone = openTags.map(tag => toneOfTag.get(tag)).findLast(known => known !== undefined) ?? null
  return text === '' ? { openTags, lines } : { openTags, lines: [...lines.slice(0, -1), [...lines.at(-1) ?? [], { text, tone }]] }
}

const readToken = (reading: Reading, token: string): Reading => {
  const { openTags, lines } = reading
  const [, slash, name] = /^<(\/?)([\w-]+)[^>]*>$/.exec(token.toLowerCase()) ?? []
  if (name === undefined) return addText(reading, markUnknown(token))
  if (name === 'br') return { openTags, lines: [...lines, []] }
  if (name === 'hr') return { openTags, lines: [...lines, [], []] }
  if (name === 'li') return addText({ openTags, lines: isBlank(lines.at(-1)!) ? lines : [...lines, []] }, '• ')
  if (slash === '') return { openTags: [...openTags, name], lines }
  const at = openTags.lastIndexOf(name)
  return { openTags: at < 0 ? openTags : openTags.slice(0, at), lines }
}

/** Texts of League as plain data, so the page never needs HTML from another program. */
export const parseMarkup = (markup: string): readonly Line[] => {
  const { lines } = markup.split(/(<\/?[a-z][^>]*>)/i).reduce(readToken, { openTags: [], lines: [[]] })
  return lines
    .map(line => isBlank(line) ? [] : line)
    .filter((line, i, all) => line.length > 0 || (i > 0 && all[i - 1]!.length > 0 && all.slice(i).some(later => later.length > 0)))
}
