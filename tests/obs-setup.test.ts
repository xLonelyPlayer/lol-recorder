import assert from 'node:assert/strict'
import { test } from 'node:test'
import { obsFiles, obsLogin } from '../src/calc/obs-setup.ts'
import { defaults } from '../src/data/defaults.ts'

const files = obsFiles({ ...defaults, recordingsDirs: [], obsDir: 'x', obsPassword: 'secret' })
const lines = (path: string) => files[path]!.split('\n')

test('login value matches the protocol formula', () => assert.equal(
  obsLogin('supersecretpassword', 'lM1GncleQOaCu9lT1yeUZhFYnqhsLLP1G5lAGo3ixaI=', '+IxH4CnCiqpX1rM9scsNynZzbOe4KhDeYcTNS3PDaeY='),
  '1Ct943GAT+6YQUUX47Ia/ncufilbe6+oD6lY+5kaCu4='))

test('OBS starts without wizard, with our profile and scene collection', () => {
  for (const line of ['FirstRun=true', 'ConfirmOnExit=false', 'Profile=lol-recorder', 'ProfileDir=lol-recorder', 'SceneCollection=lol-recorder', 'SceneCollectionFile=lol-recorder', 'ConfigOnNewProfile=false']) {
    assert.ok(lines('user.ini').includes(line), line)
  }
})

test('the WebSocket server needs the password', () =>
  assert.deepEqual(JSON.parse(files['plugin_config/obs-websocket/config.json']!), {
    first_load: false, server_enabled: true, server_port: 4466, alerts_enabled: false, auth_required: true, server_password: 'secret' }))

test('records 1080p60 as Hybrid MP4 with NVIDIA H.264 at 12 Mbps', () => {
  for (const line of ['Mode=Advanced', 'OverwriteIfExists=true', 'RecType=Standard', 'RecEncoder=obs_nvenc_h264_tex', 'RecFormat2=hybrid_mp4', 'RecTracks=1', 'Track1Bitrate=160', 'BaseCX=1920', 'BaseCY=1080', 'OutputCX=1920', 'OutputCY=1080', 'FPSType=0', 'FPSCommon=60']) {
    assert.ok(lines('basic/profiles/lol-recorder/basic.ini').includes(line), line)
  }
  assert.deepEqual(JSON.parse(files['basic/profiles/lol-recorder/recordEncoder.json']!), { rate_control: 'cbr', bitrate: 12000, keyint_sec: 1 })
})
