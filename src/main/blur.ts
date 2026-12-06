import type { BrowserWindow } from 'electron'
import { load } from 'koffi'

/**
 * Desfoque atrás da janela com raio ajustável, como no Terminal, no iTerm2 e no kitty. O Electron
 * só oferece os materiais de vibrancy, de intensidade fixa; o raio vem de uma função interna do
 * CoreGraphics, sem equivalente público.
 */
let setRadius: ((windowNumber: number, radius: number) => number) | null = null

export function setBlurRadius(win: BrowserWindow, radius: number): boolean {
  if (process.platform !== 'darwin') return false
  try {
    if (!setRadius) {
      const cg = load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics')
      const connection = cg.func('int CGSMainConnectionID()')
      const set = cg.func('int CGSSetWindowBackgroundBlurRadius(int cid, int wid, int radius)')
      setRadius = (wid, r) => set(connection(), wid, r)
    }
    // "window:<número da janela>:0": o mesmo número que o CoreGraphics usa.
    const wid = Number(win.getMediaSourceId().split(':')[1])
    return setRadius(wid, Math.round(radius)) === 0
  } catch (err) {
    console.warn('Desfoque indisponível:', err)
    return false
  }
}
