import { $, fetchJson } from './elements.js'

// --- Calculations ---

const toGb = bytes => `${Math.round(bytes / 1e9).toLocaleString()} GB`
const toVideos = count => `${count} ${count === 1 ? 'video' : 'videos'}`
const toUsage = ({ videos, usedBytes, freeBytes }) =>
  `${toVideos(videos)} now, ${toGb(usedBytes)}. ${freeBytes === null ? 'The drive of this folder is not available.' : `${toGb(freeBytes)} are free on the drive of this folder.`}`
/** The next game needs room too, so it can cost one more video. */
const toQuestion = ({ videos, bytes }) =>
  `Your videos use more than this maximum. After the next game, at least ${toVideos(videos)} (${toGb(bytes)}) will be deleted for good, oldest first. Kept videos stay. Save anyway?`

// --- Actions ---

const saveWish = wish => fetchJson('/api/settings', { method: 'POST', body: JSON.stringify(wish) })

export const openSettings = async () => {
  $('settings-problem').textContent = ''
  const settings = await fetchJson('/api/settings')
  $('folder').value = settings.folder
  $('limit').value = settings.limitGb
  $('keep').value = settings.onlyEvents ? 'events' : 'match'
  $('objectives').value = settings.allObjectives ? 'all' : 'mine'
  $('usage').textContent = toUsage(settings)
  $('settings').showModal()
}

$('close-settings').onclick = () => $('settings').close()

$('settings').querySelector('form').onsubmit = async event => {
  event.preventDefault()
  const wish = { folder: $('folder').value, limitGb: $('limit').valueAsNumber, onlyEvents: $('keep').value === 'events', allObjectives: $('objectives').value === 'all' }
  $('settings-problem').textContent = ''
  $('save-settings').disabled = true
  try {
    const { deletes } = await saveWish(wish)
    if (deletes) {
      if (!confirm(toQuestion(deletes))) return
      await saveWish({ ...wish, confirmed: true })
    }
    $('settings').close()
  } catch (error) {
    $('settings-problem').textContent = error.message
  } finally {
    $('save-settings').disabled = false
  }
}
