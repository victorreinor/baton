import type * as Monaco from 'monaco-editor'
import type { OpenedFile } from '@shared/types'
import { h, icon } from './dom'
import { isLightTheme } from './terminal'

type MonacoNs = typeof Monaco

interface TextFile {
  kind: 'text'
  path: string
  model: Monaco.editor.ITextModel
  savedVersion: number
  viewState: Monaco.editor.ICodeEditorViewState | null
  changedOnDisk: boolean
}

interface ImageFile {
  kind: 'image'
  path: string
  /** data URL */
  src: string
  width?: number
  height?: number
}

type OpenFile = TextFile | ImageFile

let monacoPromise: Promise<MonacoNs> | null = null

/** O Monaco só carrega na primeira vez que um arquivo é aberto: o app abre mais rápido. */
export function loadMonaco(): Promise<MonacoNs> {
  monacoPromise ??= import('./monaco')
    .then((m) => m.setupMonaco())
    .catch((err) => {
      monacoPromise = null
      throw err
    })
  return monacoPromise
}

const isMac = navigator.userAgent.includes('Mac')
const base = (p: string) => p.split('/').pop() ?? p

export class EditorPane {
  private monaco?: MonacoNs
  private editor?: Monaco.editor.IStandaloneCodeEditor
  private files: OpenFile[] = []
  private active?: OpenFile
  private highlight?: Monaco.editor.IEditorDecorationsCollection
  private highlightTimer?: number
  private host: HTMLDivElement
  private imageEl: HTMLDivElement
  private imgEl: HTMLImageElement
  private tabsEl: HTMLDivElement
  private pathEl: HTMLDivElement
  private footEl: HTMLDivElement
  private errorEl: HTMLDivElement

  constructor(
    private root: HTMLElement,
    private splitter: HTMLElement,
    private home: string,
    private onVisibility: (visible: boolean) => void
  ) {
    this.tabsEl = h('div', { class: 'editor-tablist', role: 'tablist' })
    this.pathEl = h('div', { class: 'editor-path mono' })
    this.host = h('div', { class: 'editor-host' })
    this.imgEl = h('img', { alt: '' })
    this.imgEl.addEventListener('load', () => {
      const f = this.active
      if (f?.kind !== 'image') return
      f.width = this.imgEl.naturalWidth
      f.height = this.imgEl.naturalHeight
      this.renderFoot()
    })
    this.imageEl = h('div', { class: 'editor-image', tabindex: '-1', hidden: true }, this.imgEl)
    this.errorEl = h('div', { class: 'editor-error', hidden: true })
    this.footEl = h('div', { class: 'editor-foot' })
    root.append(
      h(
        'div',
        { class: 'editor-tabs' },
        this.tabsEl,
        h('button', { class: 'ib', 'aria-label': 'Fechar o editor', title: 'Fechar o editor', onclick: () => this.hide() }, icon('close', 15))
      ),
      this.pathEl,
      this.errorEl,
      this.host,
      this.imageEl,
      this.footEl
    )
    window.baton.onFileChanged((path) => void this.reloadFromDisk(path))
    this.setupSplitter()
  }

  get visible(): boolean {
    return !this.root.hidden
  }

  get hasFiles(): boolean {
    return this.files.length > 0
  }

  /** O foco do teclado está no editor (aí o ⌘W fecha o arquivo, não a aba do terminal). */
  get focused(): boolean {
    return this.visible && this.root.contains(document.activeElement)
  }

  focus(): void {
    if (this.active?.kind === 'image') this.imageEl.focus()
    else this.editor?.focus()
  }

  async closeActive(): Promise<void> {
    if (this.active) await this.close(this.active)
  }

  show(): void {
    if (this.visible) return
    this.root.hidden = false
    this.splitter.hidden = false
    this.onVisibility(true)
    this.editor?.layout()
  }

  hide(): void {
    if (!this.visible) return
    this.root.hidden = true
    this.splitter.hidden = true
    this.onVisibility(false)
  }

  toggle(): void {
    if (this.visible) this.hide()
    else if (this.files.length) this.show()
  }

  setWidth(px: number | undefined): void {
    if (px) this.root.style.width = `${px}px`
  }

  async open(path: string, line?: number, column?: number): Promise<void> {
    let file = this.files.find((f) => f.path === path)
    if (!file) {
      let opened: OpenedFile
      try {
        opened = await window.baton.readFile(path)
      } catch (err) {
        this.show()
        this.showError(path, err)
        return
      }
      // PDF, vídeo, documentos do Office: o processo principal já abriu no app padrão.
      if (opened.kind === 'external') return
      if (opened.kind === 'image') {
        file = { kind: 'image', path, src: opened.content }
      } else {
        const monaco = await this.ensureMonaco()
        if (!monaco) {
          window.baton.unwatch(path)
          return
        }
        const uri = monaco.Uri.file(path)
        const model = monaco.editor.getModel(uri) ?? monaco.editor.createModel(opened.content, undefined, uri)
        file = { kind: 'text', path, model, savedVersion: model.getAlternativeVersionId(), viewState: null, changedOnDisk: false }
        model.onDidChangeContent(() => this.render())
      }
      this.files.push(file)
    }
    this.show()
    this.errorEl.hidden = true
    this.activate(file)

    if (file.kind === 'image') {
      this.imageEl.focus()
      return
    }
    if (line) {
      const monaco = this.monaco!
      const editor = this.editor!
      const col = column ?? 1
      editor.setPosition({ lineNumber: line, column: col })
      editor.revealLineInCenter(line)
      this.highlight?.clear()
      this.highlight = editor.createDecorationsCollection([
        { range: new monaco.Range(line, 1, line, 1), options: { isWholeLine: true, className: 'baton-hl-line' } }
      ])
      clearTimeout(this.highlightTimer)
      this.highlightTimer = window.setTimeout(() => this.highlight?.clear(), 2500)
    }
    this.editor!.focus()
  }

  /** Roda uma ação do Monaco (ex.: `actions.find`): o ⌘F do menu não chega a ele sozinho. */
  runAction(id: string): void {
    if (this.active?.kind !== 'text') return
    void this.editor?.getAction(id)?.run()
  }

  layout(): void {
    this.editor?.layout()
  }

  setTheme(light: boolean): void {
    this.monaco?.editor.setTheme(light ? 'baton-light' : 'baton')
  }

  setFontSize(size: number): void {
    this.editor?.updateOptions({ fontSize: size })
  }

  /** Carrega o Monaco e cria o editor; null se não carregou (o erro já fica na tela). */
  private async ensureMonaco(): Promise<MonacoNs | null> {
    try {
      this.monaco ??= await loadMonaco()
    } catch {
      this.show()
      this.errorEl.textContent =
        'Não foi possível carregar o editor. Se o Baton acabou de ser atualizado, feche e abra o app de novo.'
      this.errorEl.hidden = false
      this.host.hidden = true
      return null
    }
    this.ensureEditor(this.monaco)
    return this.monaco
  }

  private ensureEditor(monaco: MonacoNs): void {
    if (this.editor) return
    this.editor = monaco.editor.create(this.host, {
      theme: isLightTheme() ? 'baton-light' : 'baton',
      automaticLayout: true,
      fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--mono'),
      fontSize: 13,
      lineHeight: 20,
      fontLigatures: true,
      minimap: { enabled: true, renderCharacters: false, scale: 1 },
      scrollBeyondLastLine: false,
      smoothScrolling: true,
      padding: { top: 10 },
      renderLineHighlight: 'line',
      stickyScroll: { enabled: true },
      bracketPairColorization: { enabled: true },
      guides: { bracketPairs: false, indentation: true },
      tabSize: 2,
      detectIndentation: true
    })
    this.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => void this.save())
    this.editor.onDidChangeCursorPosition(() => this.renderFoot())
  }

  private activate(file: OpenFile): void {
    const editor = this.editor
    if (editor && this.active?.kind === 'text' && this.active !== file) this.active.viewState = editor.saveViewState()
    this.active = file
    if (file.kind === 'text') {
      editor!.setModel(file.model)
      if (file.viewState) editor!.restoreViewState(file.viewState)
    } else if (this.imgEl.getAttribute('src') !== file.src) {
      this.imgEl.src = file.src
    }
    this.render()
  }

  private isDirty(f: OpenFile): boolean {
    return f.kind === 'text' && f.model.getAlternativeVersionId() !== f.savedVersion
  }

  private async save(): Promise<void> {
    const f = this.active
    if (f?.kind !== 'text') return
    try {
      await window.baton.writeFile(f.path, f.model.getValue())
      f.savedVersion = f.model.getAlternativeVersionId()
      f.changedOnDisk = false
      this.render()
    } catch (err) {
      this.showError(f.path, err)
    }
  }

  private async close(file: OpenFile): Promise<void> {
    if (
      this.isDirty(file) &&
      !(await window.baton.confirm({
        message: `Fechar ${base(file.path)} sem salvar?`,
        detail: 'As alterações feitas no editor serão perdidas.',
        ok: 'Fechar sem salvar'
      }))
    )
      return
    window.baton.unwatch(file.path)
    const idx = this.files.indexOf(file)
    this.files.splice(idx, 1)
    if (file.kind === 'text') file.model.dispose()
    if (this.active === file) {
      this.active = undefined
      const next = this.files[Math.min(idx, this.files.length - 1)]
      if (next) {
        this.activate(next)
        this.focus()
      } else {
        this.editor?.setModel(null)
        this.imgEl.removeAttribute('src')
        this.hide()
      }
    }
    this.render()
  }

  /** O Claude editou um arquivo aberto: recarrega se não houver edição local pendente. */
  private async reloadFromDisk(path: string): Promise<void> {
    const f = this.files.find((x) => x.path === path)
    if (!f) return
    let content: string
    try {
      content = (await window.baton.readFile(path)).content
    } catch {
      return
    }
    // Imagem não tem edição local: sempre mostra a versão do disco (ex.: print refeito).
    if (f.kind === 'image') {
      if (content === f.src) return
      f.src = content
      if (this.active === f) this.activate(f)
      return
    }
    if (content === f.model.getValue()) return
    if (this.isDirty(f)) {
      f.changedOnDisk = true
      this.render()
      return
    }
    this.replaceContent(f, content)
  }

  private replaceContent(f: TextFile, content: string): void {
    f.model.pushEditOperations([], [{ range: f.model.getFullModelRange(), text: content }], () => null)
    f.savedVersion = f.model.getAlternativeVersionId()
    f.changedOnDisk = false
    this.render()
  }

  private showError(path: string, err: unknown): void {
    const msg = err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(err)
    this.errorEl.textContent = `Não foi possível abrir ${base(path)}: ${msg}`
    this.errorEl.hidden = false
    if (!this.files.length) this.host.hidden = true
  }

  private render(): void {
    this.host.hidden = this.active?.kind !== 'text'
    this.imageEl.hidden = this.active?.kind !== 'image'
    this.tabsEl.replaceChildren(
      ...this.files.map((f) => {
        const dirty = this.isDirty(f)
        return h(
          'div',
          {
            class: `editor-tab${f === this.active ? ' active' : ''}`,
            title: f.path,
            // Botão do meio (rodinha) fecha, como no navegador.
            onmousedown: (e: MouseEvent) => {
              if (e.button === 1) e.preventDefault()
            },
            onauxclick: (e: MouseEvent) => {
              if (e.button === 1) void this.close(f)
            }
          },
          h(
            'button',
            { class: 'pick', role: 'tab', 'aria-selected': String(f === this.active), onclick: () => this.activate(f) },
            icon(f.kind === 'image' ? 'image' : 'file', 13),
            h('span', {}, base(f.path)),
            dirty ? h('span', { class: 'dirty', 'aria-label': 'não salvo' }, '●') : null
          ),
          h('button', { class: 'ib small', 'aria-label': `Fechar ${base(f.path)}`, onclick: () => void this.close(f) }, icon('close', 13))
        )
      })
    )

    const f = this.active
    if (!f) {
      this.pathEl.replaceChildren()
      this.footEl.replaceChildren()
      return
    }
    const shown = f.path.startsWith(this.home) ? '~' + f.path.slice(this.home.length) : f.path
    this.pathEl.replaceChildren(
      h('span', { class: 'path' }, '‎' + shown),
      f.kind === 'text' && f.changedOnDisk
        ? h(
            'span',
            { class: 'changed' },
            'Mudou no disco',
            h(
              'button',
              {
                class: 'link-btn',
                onclick: async () => this.replaceContent(f, (await window.baton.readFile(f.path)).content)
              },
              'Recarregar'
            )
          )
        : '',
      h(
        'button',
        { class: 'ib small', 'aria-label': 'Mostrar na pasta', title: isMac ? 'Mostrar no Finder' : 'Mostrar na pasta', onclick: () => window.baton.reveal(f.path) },
        icon('reveal', 13)
      )
    )
    this.renderFoot()
  }

  private renderFoot(): void {
    const f = this.active
    if (f?.kind === 'image') {
      this.footEl.replaceChildren(h('span', {}, f.width ? `${f.width} × ${f.height} px` : ''), h('span', {}, 'Imagem'))
      return
    }
    if (!f || !this.editor) return
    const pos = this.editor.getPosition()
    const lang = this.monaco?.languages.getLanguages().find((l) => l.id === f.model.getLanguageId())
    this.footEl.replaceChildren(
      h('span', {}, `Linha ${pos?.lineNumber ?? 1}, coluna ${pos?.column ?? 1}`),
      h('span', {}, lang?.aliases?.[0] ?? f.model.getLanguageId()),
      h('span', { class: 'grow' }),
      h('span', {}, h('kbd', {}, isMac ? '⌘S' : 'Ctrl+S'), ' salva')
    )
  }

  private setupSplitter(): void {
    this.splitter.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      this.splitter.setPointerCapture(e.pointerId)
      this.splitter.classList.add('dragging')
      const startX = e.clientX
      const startW = this.root.getBoundingClientRect().width
      const move = (ev: PointerEvent) => {
        const max = (this.root.parentElement?.clientWidth ?? 1200) - 260
        const w = Math.max(320, Math.min(max, startW + (startX - ev.clientX)))
        this.root.style.width = `${w}px`
      }
      const up = () => {
        this.splitter.classList.remove('dragging')
        this.splitter.removeEventListener('pointermove', move)
        this.splitter.removeEventListener('pointerup', up)
        this.root.dispatchEvent(new CustomEvent('resized', { detail: this.root.getBoundingClientRect().width }))
      }
      this.splitter.addEventListener('pointermove', move)
      this.splitter.addEventListener('pointerup', up)
    })
  }
}
