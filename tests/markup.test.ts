import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseMarkup } from '../src/calc/markup.ts'

/** Lines as plain text. An empty one is a gap. */
const textOf = (markup: string) => parseMarkup(markup).map(line => line.map(piece => piece.text).join(''))
/** The tone of the piece that is the word "x". */
const toneOf = (markup: string) => parseMarkup(markup).flat().find(piece => piece.text === 'x')?.tone

test('an item becomes its stats, a gap, and its passive with a colored value', () => {
  assert.deepEqual(parseMarkup('<mainText><stats><attention>55</attention> AD<br><attention>45</attention> Armor</stats><br><br><passive>Rebirth</passive><br>Restores <healing>50% Health</healing>.</mainText>'), [
    [{ text: '55', tone: 'number' }, { text: ' AD', tone: null }],
    [{ text: '45', tone: 'number' }, { text: ' Armor', tone: null }],
    [],
    [{ text: 'Rebirth', tone: 'title' }],
    [{ text: 'Restores ', tone: null }, { text: '50% Health', tone: 'healing' }, { text: '.', tone: null }],
  ])
})

test('gaps are never doubled and never at the start or end', () => {
  assert.deepEqual(textOf('<stats></stats><br><br> <active>Drink</active><br><br> <br>Heals<br><hr><br>Quote<br><br>'), [' Drink', '', 'Heals', '', 'Quote'])
  for (const empty of ['', '<mainText><stats></stats><br><br></mainText>']) assert.deepEqual(parseMarkup(empty), [], empty)
})

test('each point of a list starts its own line', () => {
  assert.deepEqual(textOf('Intro<br><li>First<li>Second'), ['Intro', '• First', '• Second'])
})

test('the innermost known tag decides the tone, in any case of letters', () => {
  assert.equal(toneOf('<rules>a <magicDamage>x</magicDamage></rules>'), 'magic')
  assert.equal(toneOf('<rules><magicDamage>a</magicDamage>x</rules>'), 'quiet')
  assert.equal(toneOf("<lol-uikit-tooltipped-keyword key='LinkTooltip_Description_Adaptive'><font color='#48C4B7'>x</font></lol-uikit-tooltipped-keyword>"), 'keyword')
  assert.equal(toneOf('<scalehealth>x</scalehealth>'), toneOf('<scaleHealth>x</scaleHealth>'))
  assert.equal(toneOf('<newInNextPatch>x</newInNextPatch>'), null)
})

test('a tone lasts over line breaks, and a tag that closes nothing changes nothing', () => {
  assert.deepEqual(parseMarkup('<rules>a<br>b</rules>'), [[{ text: 'a', tone: 'quiet' }], [{ text: 'b', tone: 'quiet' }]])
  assert.equal(toneOf('<rules></passive>x</rules>'), 'quiet')
})

test('a zero that League fills in only during a game becomes a question mark', () => {
  assert.deepEqual(textOf('<active>Realized</active> (0s)<br>Deals <magicDamage>0 Magic Damage</magicDamage>, slows by 0% for 0s (0)'), ['Realized', 'Deals ? Magic Damage, slows by ?% for ?s (?)'])
  assert.deepEqual(textOf('(0s, up to 0 charges)'), ['(?s, up to ? charges)'])
})

test('real numbers with a zero stay', () => {
  const real = '10 20% 0.6% 0,6 1.0 1,000 0-30% 100 - 250 (90s)'
  assert.deepEqual(textOf(real), [real])
})

test('markup is text, so a name that looks like a script stays text', () => {
  assert.deepEqual(textOf('a < b &amp; c'), ['a < b &amp; c'])
})
