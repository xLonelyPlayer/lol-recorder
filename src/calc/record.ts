/** Folder name of a recorded game: its local start time. */
export const toRecordId = (epochMs: number, timezoneOffsetMinutes: number): string =>
  new Date(epochMs - timezoneOffsetMinutes * 60000).toISOString().slice(0, 19).replaceAll(':', '-')

/** Record IDs arrive in URLs and become folder names, so only this exact shape is accepted. */
export const isRecordId = (text: string): boolean => /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d$/.test(text)

export const videoName = (part: number): string => `video-${part}.mp4`

export const isVideoName = (text: string): boolean => /^video-\d+\.mp4$/.test(text)
