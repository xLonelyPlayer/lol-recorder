import { fields } from './fields.ts'

export type Area = { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
/** Size and place of the window. Without a place, the system puts it into the middle of the screen. */
export type Place = { readonly x?: number; readonly y?: number; readonly width: number; readonly height: number; readonly isMaximized: boolean }

const firstPlace: Place = { width: 1360, height: 900, isMaximized: false }
/** Inside the title bar, so the window can be moved from there. */
const gripDepth = 20

/** Where the window opens. A place counts only while the middle of its title bar is on a screen, because a monitor can be gone. */
export const toPlace = (saved: unknown, screens: readonly Area[]): Place => {
  const { x, y, width, height, isMaximized } = fields(saved)
  if (typeof x !== 'number' || typeof y !== 'number' || typeof width !== 'number' || typeof height !== 'number') return firstPlace
  const grip = { x: x + width / 2, y: y + gripDepth }
  const isOnScreen = screens.some(screen => grip.x >= screen.x && grip.x < screen.x + screen.width && grip.y >= screen.y && grip.y < screen.y + screen.height)
  return { ...(isOnScreen && { x, y }), width, height, isMaximized: isMaximized === true }
}

/** The value of `--name=value` on a command line, empty when it is not there. Electron ends at once when something follows a web address, so everything has a name. */
export const readArgument = (args: readonly string[], name: string): string => args.find(argument => argument.startsWith(`--${name}=`))?.slice(name.length + 3) ?? ''

/** Why a program ended, out of what Node printed: the last line that names an error, without the code and the calls around it. */
export const toReason = (output: string): string => output.split(/\r?\n/).findLast(line => /^\w*Error\b.*: /.test(line)) ?? output.trim().slice(-300)

/** The window shows the page of the recorder and nothing else. */
export const isOwnAddress = (address: string, pageUrl: string): boolean => URL.canParse(address) && new URL(address).origin === new URL(pageUrl).origin
