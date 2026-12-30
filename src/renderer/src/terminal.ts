import { FitAddon } from '@xterm/addon-fit'
import { Unicode11Addon } from '@xterm/addon-unicode11'
import { WebglAddon } from '@xterm/addon-webgl'
import { Terminal, type IBufferLine, type ILink, type ITheme } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import type { ResolvedPath, Settings } from '@shared/types'
import { TerminalSearch } from './search'

const isMac = navigator.userAgent.includes('Mac')
const FOLDER_TIP = isMac ? 'Clique para abrir no Finder' : 'Clique para abrir a pasta'

export const THEME_DARK: ITheme = {
  background: '#00000000',
  overviewRulerBorder: '#00000000',
  foreground: '#d5dae0',
  cursor: '#e6e8eb',
  cursorAccent: '#0b0d10',
  selectionBackground: 'rgba(110, 168, 254, 0.32)',
  black: '#1c2129',
  red: '#ff7b72',
  green: '#4fd18b',
  yellow: '#f5b544',
  blue: '#6ea8fe',
  magenta: '#c3a6ff',
  cyan: '#67d4e8',
  white: '#d5dae0',
  brightBlack: '#5d6672',
  brightRed: '#ffa198',
  brightGreen: '#7ee2a8',
  brightYellow: '#ffd27a',
  brightBlue: '#9cc3ff',
  brightMagenta: '#d8c4ff',
  brightCyan: '#9ae6f2',
  brightWhite: '#f3f4f6'
}

export const THEME_LIGHT: ITheme = {
  background: '#00000000',
  overviewRulerBorder: '#00000000',
  foreground: '#24292f',
  cursor: '#24292f',
  cursorAccent: '#ffffff',
  selectionBackground: 'rgba(9, 105, 218, 0.22)',
  black: '#24292f',
  red: '#cf222e',
  green: '#116329',
  yellow: '#8a5a00',
  blue: '#0969da',
  magenta: '#8250df',
  cyan: '#1b7c83',
  white: '#6e7781',
  brightBlack: '#57606a',
  brightRed: '#a40e26',
  brightGreen: '#1a7f37',
  brightYellow: '#633c01',
  brightBlue: '#218bff',
  brightMagenta: '#a475f9',
  brightCyan: '#3192aa',
  brightWhite: '#8c959f'
}

export const isLightTheme = () => matchMedia('(prefers-color-scheme: light)').matches

const URL_RE = /https?:\/\/[^\s"'<>`)\]]+/g
/** Qualquer coisa com cara de caminho; quem decide se é arquivo de verdade é o processo principal. */
const PATH_RE = /[\w~./@+-]+(?::\d+(?::\d+)?)?/g

export interface TerminalHooks {
  /** Pastas onde procurar caminhos relativos: a pasta atual do shell e a do projeto. */
  bases(): Promise<string[]>
  openFile(file: ResolvedPath): void
  showTip(text: string | null, x?: number, y?: number): void
  /** Título que o programa deu à aba (o Claude Code manda o nome da sessão, inclusive o do /rename). */
  onTitle(title: string): void
  /** O terminal ganhou o foco do teclado (na tela dividida, decide qual aba está ativa). */
  onFocus(): void
}

export type Slot = 'full' | 'left' | 'right'

/** Mapa índice-da-string → coluna da célula, para links certos mesmo com acentos e emoji largos. */
function columnsOf(line: IBufferLine, cols: number): { text: string; col: number[] } {
  let text = ''
  const col: number[] = []
  for (let x = 0; x < cols; x++) {
    const cell = line.getCell(x)
    if (!cell) break
    if (cell.getWidth() === 0) continue
    const chars = cell.getChars() || ' '
    for (let i = 0; i < chars.length; i++) col.push(x)
    text += chars
  }
  return { text, col }
}

export class TerminalView {
  readonly el: HTMLDivElement
  readonly term: Terminal
  private fit = new FitAddon()
  private webgl?: WebglAddon
  private opened = false
  private spawned = false
  private resizeObserver: ResizeObserver
  private fitFrame = 0
  /** Links já encontrados por linha, com o texto da linha na hora (para saber se ainda valem). */
  private linkCache = new Map<number, { text: string; links: ILink[] }>()
  private pendingLink?: ILink
  private hoverFrame = 0
  private pendingInput?: string
  readonly search: TerminalSearch

  constructor(
    readonly id: string,
    private projectPath: string,
    settings: Settings,
    private hooks: TerminalHooks,
    /** Conta do Claude com que o shell é aberto. */
    private profileId?: string
  ) {
    this.el = document.createElement('div')
    this.el.className = 'term'
    this.el.hidden = true

    this.term = new Terminal({
      allowProposedApi: true,
      allowTransparency: true,
      theme: isLightTheme() ? THEME_LIGHT : THEME_DARK,
      fontFamily: settings.fontFamily,
      fontSize: settings.fontSize,
      lineHeight: settings.lineHeight,
      cursorBlink: settings.cursorBlink,
      cursorStyle: settings.cursorStyle,
      scrollback: settings.scrollback,
      macOptionIsMeta: false,
      macOptionClickForcesSelection: true,
      drawBoldTextInBrightColors: false,
      minimumContrastRatio: 1,
      fontWeightBold: '600',
      // Régua sobre a barra de rolagem com as ocorrências da busca. 14 é a largura padrão da barra,
      // então o número de colunas não muda.
      overviewRuler: { width: 14 },
      // Links OSC 8 (o Claude Code usa): sem isto, o xterm pede confirmação e tenta abrir uma janela interna.
      linkHandler: {
        allowNonHttpProtocols: true,
        activate: (_e, uri) => void this.openUri(uri),
        hover: (e, uri) => this.hooks.showTip(uri.startsWith('file:') ? 'Clique para abrir no editor' : 'Clique para abrir no navegador', e.clientX, e.clientY),
        leave: () => this.hooks.showTip(null)
      }
    })
    this.term.loadAddon(this.fit)
    const unicode = new Unicode11Addon()
    this.term.loadAddon(unicode)
    this.term.unicode.activeVersion = '11'

    this.term.onData((data) => window.baton.write(this.id, data))
    this.term.onResize(({ cols, rows }) => window.baton.resize(this.id, cols, rows))
    this.term.onTitleChange((title) => this.hooks.onTitle(title))
    this.term.attachCustomKeyEventHandler((e) => this.handleKey(e))
    this.term.registerLinkProvider({ provideLinks: (y, cb) => void this.provideLinks(y).then(cb) })

    this.search = new TerminalSearch(this.term, isLightTheme, () => this.term.focus())
    this.el.append(this.search.el)
    this.search.el.addEventListener('focusin', () => this.hooks.onFocus())

    this.resizeObserver = new ResizeObserver(() => this.scheduleFit())

    // Com o mouse capturado pelo programa (Claude Code em tela cheia, vim, htop…), o xterm manda
    // todo clique para ele e os links param de funcionar. Aqui o clique num link é do Baton.
    this.el.addEventListener('mousemove', (e) => this.onMouseMove(e), true)
    this.el.addEventListener('mousedown', (e) => this.onMouseDown(e), true)
    this.el.addEventListener('mouseup', (e) => this.onMouseUp(e), true)
  }

  private get mouseCaptured(): boolean {
    return this.term.modes.mouseTrackingMode !== 'none'
  }

  /** Célula (coluna e linha do buffer, a partir de 1) sob o ponteiro. */
  private cellAt(e: MouseEvent): { x: number; y: number } | null {
    const screen = this.el.querySelector('.xterm-screen')
    if (!screen) return null
    const r = screen.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX >= r.right || e.clientY < r.top || e.clientY >= r.bottom) return null
    const x = Math.floor((e.clientX - r.left) / (r.width / this.term.cols)) + 1
    const row = Math.floor((e.clientY - r.top) / (r.height / this.term.rows))
    return { x, y: row + this.term.buffer.active.viewportY + 1 }
  }

  private lineText(y: number): string {
    return this.term.buffer.active.getLine(y - 1)?.translateToString(true) ?? ''
  }

  private cachedLinkAt(e: MouseEvent): ILink | undefined {
    const cell = this.cellAt(e)
    if (!cell) return undefined
    const entry = this.linkCache.get(cell.y)
    if (!entry || entry.text !== this.lineText(cell.y)) return undefined
    return entry.links.find((l) => l.range.start.x <= cell.x && cell.x <= l.range.end.x)
  }

  private onMouseMove(e: MouseEvent): void {
    if (!this.mouseCaptured || this.search.el.contains(e.target as Node)) return
    cancelAnimationFrame(this.hoverFrame)
    this.hoverFrame = requestAnimationFrame(() => {
      const cell = this.cellAt(e)
      if (!cell) return
      const entry = this.linkCache.get(cell.y)
      if (!entry || entry.text !== this.lineText(cell.y)) void this.provideLinks(cell.y)
      const link = this.cachedLinkAt(e)
      this.el.style.cursor = link ? 'pointer' : ''
      if (link) this.hooks.showTip(link.text.startsWith('http') ? 'Clique para abrir no navegador' : 'Clique para abrir no editor', e.clientX, e.clientY)
      else this.hooks.showTip(null)
    })
  }

  private onMouseDown(e: MouseEvent): void {
    if (e.button !== 0 || !this.mouseCaptured || this.search.el.contains(e.target as Node)) return
    const link = this.cachedLinkAt(e)
    if (!link) return
    e.preventDefault()
    e.stopPropagation()
    this.pendingLink = link
  }

  private onMouseUp(e: MouseEvent): void {
    const link = this.pendingLink
    if (!link) return
    this.pendingLink = undefined
    e.preventDefault()
    e.stopPropagation()
    this.hooks.showTip(null)
    link.activate(e, link.text)
  }

  attach(parent: HTMLElement): void {
    parent.append(this.el)
  }

  setSlot(slot: Slot): void {
    this.el.dataset.slot = slot
  }

  setTheme(light: boolean): void {
    this.term.options.theme = light ? THEME_LIGHT : THEME_DARK
  }

  /** Digita algo no shell assim que ele existir (usado para abrir uma aba já com `claude --resume`). */
  queueInput(text: string): void {
    if (this.spawned) window.baton.write(this.id, text)
    else this.pendingInput = text
  }

  show(focus = true): void {
    this.el.hidden = false
    if (!this.opened) {
      this.term.open(this.el)
      this.opened = true
      this.resizeObserver.observe(this.el)
      this.term.textarea?.addEventListener('focus', () => this.hooks.onFocus())
    }
    // Um contexto WebGL só para a aba visível: o navegador limita quantos podem existir.
    if (!this.webgl) {
      try {
        this.webgl = new WebglAddon()
        this.webgl.onContextLoss(() => this.dropWebgl())
        this.term.loadAddon(this.webgl)
      } catch {
        this.webgl = undefined
      }
    }
    this.fitNow()
    if (!this.spawned) {
      this.spawned = true
      window.baton.spawn(this.id, this.projectPath, this.term.cols, this.term.rows, this.profileId)
      if (this.pendingInput) {
        window.baton.write(this.id, this.pendingInput)
        this.pendingInput = undefined
      }
    }
    if (focus) this.term.focus()
  }

  hide(): void {
    this.el.hidden = true
    this.dropWebgl()
  }

  /**
   * O dispose do addon (0.19) esquece duas coisas, que se acumulam a cada troca de aba: o cronômetro
   * do cursor continua acordando o app, e a memória de vídeo só volta quando o coletor de lixo passa.
   */
  private dropWebgl(): void {
    const addon = this.webgl
    if (!addon) return
    this.webgl = undefined
    const renderer = (addon as unknown as { _renderer?: { _cursorBlinkStateManager?: { clear(): void }; _gl?: WebGL2RenderingContext } })._renderer
    addon.dispose()
    renderer?._cursorBlinkStateManager?.clear()
    renderer?._gl?.getExtension('WEBGL_lose_context')?.loseContext()
  }

  focus(): void {
    this.term.focus()
  }

  write(data: string): void {
    this.term.write(data)
  }

  clear(): void {
    this.term.clear()
  }

  paste(text: string): void {
    this.term.paste(text)
  }

  applySettings(s: Settings): void {
    const o = this.term.options
    o.fontFamily = s.fontFamily
    o.fontSize = s.fontSize
    o.lineHeight = s.lineHeight
    o.cursorBlink = s.cursorBlink
    o.cursorStyle = s.cursorStyle
    o.scrollback = s.scrollback
    this.scheduleFit()
  }

  dispose(): void {
    this.resizeObserver.disconnect()
    cancelAnimationFrame(this.fitFrame)
    this.dropWebgl()
    this.search.dispose()
    this.term.dispose()
    this.el.remove()
  }

  private scheduleFit(): void {
    cancelAnimationFrame(this.fitFrame)
    this.fitFrame = requestAnimationFrame(() => this.fitNow())
  }

  private fitNow(): void {
    if (this.el.hidden || !this.opened || !this.el.clientWidth) return
    try {
      this.fit.fit()
    } catch {
      // ainda sem dimensões
    }
  }

  /** Atalhos de edição de linha que todo terminal de Mac tem. */
  private handleKey(e: KeyboardEvent): boolean {
    if (e.type !== 'keydown') return true
    const send = (seq: string): false => {
      e.preventDefault()
      window.baton.write(this.id, seq)
      return false
    }
    if (e.key === 'Enter' && e.shiftKey && !e.metaKey && !e.ctrlKey) return send('\x1b\r')
    if (isMac) {
      if (e.metaKey && !e.altKey && !e.ctrlKey) {
        if (e.key === 'ArrowLeft') return send('\x01')
        if (e.key === 'ArrowRight') return send('\x05')
        if (e.key === 'Backspace') return send('\x15')
      }
      if (e.altKey && !e.metaKey && !e.ctrlKey) {
        if (e.key === 'ArrowLeft') return send('\x1bb')
        if (e.key === 'ArrowRight') return send('\x1bf')
        if (e.key === 'Backspace') return send('\x17')
      }
      // Cmd+qualquer coisa é do app (menu), não do shell.
      if (e.metaKey) return false
    }
    return true
  }

  /** Abre um link OSC 8: http(s) no navegador; file:// no editor (ou na pasta, se for diretório). */
  private async openUri(uri: string): Promise<void> {
    if (/^https?:\/\//i.test(uri)) return window.baton.openExternal(uri)
    if (!uri.startsWith('file:')) return
    let path: string
    try {
      path = decodeURIComponent(new URL(uri).pathname)
    } catch {
      return
    }
    const line = uri.match(/#L?(\d+)(?::(\d+))?$/)
    const [file] = await window.baton.resolvePaths([path], [])
    if (file?.dir) void window.baton.openFolder(file.path)
    else if (file) this.hooks.openFile({ ...file, line: file.line ?? (line ? Number(line[1]) : undefined), column: file.column ?? (line?.[2] ? Number(line[2]) : undefined) })
    else void window.baton.reveal(path)
  }

  private async provideLinks(y: number): Promise<ILink[] | undefined> {
    const line = this.term.buffer.active.getLine(y - 1)
    if (!line) return undefined
    const { text, col } = columnsOf(line, this.term.cols)
    if (!text.trim()) return undefined

    const links: ILink[] = []
    const range = (start: number, end: number) => ({
      start: { x: col[start] + 1, y },
      end: { x: col[end - 1] + 1, y }
    })

    let masked = text
    for (const m of text.matchAll(URL_RE)) {
      const url = m[0].replace(/[.,;:]+$/, '')
      const start = m.index ?? 0
      masked = masked.slice(0, start) + ' '.repeat(m[0].length) + masked.slice(start + m[0].length)
      links.push({
        range: range(start, start + url.length),
        text: url,
        decorations: { underline: true, pointerCursor: true },
        activate: () => void window.baton.openExternal(url),
        hover: (e) => this.hooks.showTip('Clique para abrir no navegador', e.clientX, e.clientY),
        leave: () => this.hooks.showTip(null)
      })
    }

    const found: { raw: string; start: number }[] = []
    for (const m of masked.matchAll(PATH_RE)) {
      let raw = m[0].replace(/[.:,]+$/, '')
      if (raw.length < 3 || !/[./]/.test(raw) || /^\.+$/.test(raw) || /^\d[\d.]*$/.test(raw)) continue
      raw = raw.replace(/^\.\/?(?=\.\.)/, '')
      found.push({ raw, start: m.index ?? 0 })
      if (found.length >= 30) break
    }
    if (found.length) {
      const resolved = await window.baton.resolvePaths(
        found.map((f) => f.raw),
        await this.hooks.bases()
      )
      found.forEach((f, i) => {
        const file = resolved[i]
        if (!file) return
        links.push({
          range: range(f.start, f.start + f.raw.length),
          text: f.raw,
          decorations: { underline: true, pointerCursor: true },
          activate: () => (file.dir ? void window.baton.openFolder(file.path) : this.hooks.openFile(file)),
          hover: (e) => this.hooks.showTip(file.dir ? FOLDER_TIP : 'Clique para abrir no editor', e.clientX, e.clientY),
          leave: () => this.hooks.showTip(null)
        })
      })
    }
    this.linkCache.set(y, { text: text.trimEnd(), links })
    if (this.linkCache.size > 200) this.linkCache.delete(this.linkCache.keys().next().value!)
    return links.length ? links : undefined
  }
}
