import { createHash } from 'node:crypto'
import type { Settings } from '../data/defaults.ts'

/** Profile and scene collection share this name. */
export const obsName = 'lol-recorder'

const sha256 = (text: string): string => createHash('sha256').update(text).digest('base64')

/** Login value of the obs-websocket 5 protocol. */
export const obsLogin = (password: string, salt: string, challenge: string): string => sha256(sha256(password + salt) + challenge)

const ini = (sections: Readonly<Record<string, Readonly<Record<string, string | number | boolean>>>>): string =>
  Object.entries(sections)
    .map(([name, values]) => `[${name}]\n${Object.entries(values).map(([key, value]) => `${key}=${value}\n`).join('')}`)
    .join('\n')

/** Settings files of the portable OBS: path below config/obs-studio to content. */
export const obsFiles = ({ obsPort, obsPassword, video }: Settings): Readonly<Record<string, string>> => ({
  // FirstRun=true skips the setup wizard. It also keeps OBS from adding desktop audio and a microphone.
  'user.ini': ini({
    General: { FirstRun: true, ConfirmOnExit: false },
    Basic: { Profile: obsName, ProfileDir: obsName, SceneCollection: obsName, SceneCollectionFile: obsName, ConfigOnNewProfile: false },
  }),
  'plugin_config/obs-websocket/config.json': JSON.stringify({
    first_load: false, server_enabled: true, server_port: obsPort, alerts_enabled: false, auth_required: true, server_password: obsPassword,
  }),
  [`basic/profiles/${obsName}/basic.ini`]: ini({
    General: { Name: obsName },
    // A part number is used again only when its first try has no video. OBS must not rename the second try.
    Output: { Mode: 'Advanced', OverwriteIfExists: true },
    AdvOut: { RecType: 'Standard', RecEncoder: 'obs_nvenc_h264_tex', RecFormat2: 'hybrid_mp4', RecTracks: 1, Track1Bitrate: 160 },
    Video: { BaseCX: video.width, BaseCY: video.height, OutputCX: video.width, OutputCY: video.height, FPSType: 0, FPSCommon: video.fps },
  }),
  // One keyframe per second, so jumping to a bookmark is quick.
  [`basic/profiles/${obsName}/recordEncoder.json`]: JSON.stringify({ rate_control: 'cbr', bitrate: video.bitrateKbps, keyint_sec: 1 }),
})
