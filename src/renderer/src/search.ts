import { SearchAddon, type ISearchOptions } from '@xterm/addon-search'
import type { Terminal } from '@xterm/xterm'
import { h, icon } from './dom'

const isMac = navigator.userAgent.includes('Mac')
const HIGHLIGHT_LIMIT = 1000

type Toggle = 'caseSensitive' | 'wholeWord' | 'regex'

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Letra (acentuadas inclusive), número ou _: o que conta como "dentro da palavra". */
const WORD = '[\\wÀ-ɏ]'

/** As cores das marcações precisam ser #RRGGBB (exigência do addon). */
function decorations(light: boolean): NonNullable<ISearchOptions['decorations']> {
  return light
    ? { matchBackground: '#ffe9a8', matchOverviewRuler: '#d4a72c', activeMatchBackground: '#ffb64d', activeMatchBorder: '#9a5b00', activeMatchColorOverviewRuler: '#9a5b00' }
    : { matchBackground: '#4d3d14', matchOverviewRuler: '#c9952e', activeMatchBackground: '#a36b00', activeMatchBorder: '#f5b544', activeMatchColorOverviewRuler: '#f5b544' }
}

/**
 * Barra de busca de um terminal (⌘F). A saída mais recente fica embaixo, então a busca começa
 * do fim e o Enter sobe; Shift+Enter desce.
 */
export class TerminalSearch {
  readonly el: HTMLDivElement
  private addon = new SearchAddon({ highlightLimit: HIGHLIGHT_LIMIT })
  private input: HTMLInputElement
  private countEl: HTMLSpanElement
  private toggles: Record<Toggle, HTMLButtonElement>
  private opts: Record<Toggle, boolean> = { caseSensitive: false, wholeWord: false, regex: false }

  constructor(
    private term: Terminal,
    private isLight: () => boolean,
    private onClose: () => void
  ) {
    term.loadAddon(this.addon)
    this.addon.onDidChangeResults(({ resultIndex, resultCount }) => this.showCount(resultIndex, resultCount))

    this.input = h('input', {
      class: 'search-input',
      type: 'text',
      placeholder: 'Buscar no terminal',
      spellcheck: false,
      'aria-label': 'Buscar no terminal',
      oninput: () => this.restart(),
      onkeydown: (e: KeyboardEvent) => this.onKey(e)
    })
    this.countEl = h('span', { class: 'search-count', 'aria-live': 'polite' })
    const toggle = (key: Toggle, label: string, text: string) =>
      h(
        'button',
        {
          class: 'search-toggle',
          title: label,
          'aria-label': label,
          'aria-pressed': 'false',
          onmousedown: (e: MouseEvent) => e.preventDefault(),
          onclick: () => {
            this.opts[key] = !this.opts[key]
            this.toggles[key].setAttribute('aria-pressed', String(this.opts[key]))
            this.restart()
          }
        },
        text
      )
    this.toggles = {
      caseSensitive: toggle('caseSensitive', 'Diferenciar maiúsculas', 'Aa'),
      wholeWord: toggle('wholeWord', 'Palavra inteira', 'ab'),
      regex: toggle('regex', 'Expressão regular', '.*')
    }
    const k = (mac: string, other: string) => (isMac ? mac : other)
    const button = (label: string, name: Parameters<typeof icon>[0], run: () => void, cls = '') =>
      h('button', { class: `ib small ${cls}`, title: label, 'aria-label': label, onmousedown: (e: MouseEvent) => e.preventDefault(), onclick: run }, icon(name, 14))

    this.el = h(
      'div',
      { class: 'search-bar', role: 'search', hidden: true },
      icon('search', 14),
      this.input,
      this.countEl,
      this.toggles.caseSensitive,
      this.toggles.wholeWord,
      this.toggles.regex,
      h('span', { class: 'search-sep' }),
      button(`Anterior (Enter, ${k('⌘G', 'F3')})`, 'chevron', () => this.previous(), 'flip'),
      button(`Próxima (Shift+Enter, ${k('⌘⇧G', 'Shift+F3')})`, 'chevron', () => this.next()),
      button('Fechar (Esc)', 'close', () => this.close())
    )
  }

  get isOpen(): boolean {
    return !this.el.hidden
  }

  /** Abre (ou volta o foco para) a barra; um texto selecionado numa linha só vira o termo. */
  open(): void {
    const selected = this.term.getSelection()
    const wasOpen = this.isOpen
    this.el.hidden = false
    if (selected && !selected.includes('\n') && selected.length <= 200) {
      this.input.value = selected
      this.restart()
    } else if (!wasOpen && this.input.value) {
      this.restart()
    }
    this.input.focus()
    this.input.select()
  }

  close(): void {
    if (!this.isOpen) return
    this.el.hidden = true
    this.addon.clearDecorations()
    this.countEl.textContent = ''
    this.onClose()
  }

  /** Mais acima no histórico (saída mais antiga). */
  previous(): void {
    if (!this.isOpen) return this.open()
    this.find('previous')
  }

  /** Mais abaixo (saída mais nova). */
  next(): void {
    if (!this.isOpen) return this.open()
    this.find('next')
  }

  dispose(): void {
    this.addon.dispose()
  }

  private onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault()
      this.close()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (e.shiftKey) this.next()
      else this.previous()
    }
  }

  /**
   * Termo ou opções mudaram: recomeça do fim, onde está a saída mais recente. Limpar antes é o que
   * faz o addon refazer o destaque quando só as opções mudam (ele não percebe a troca sozinho).
   */
  private restart(): void {
    this.addon.clearDecorations()
    this.find('previous')
  }

  private find(dir: 'next' | 'previous'): void {
    const raw = this.input.value
    this.input.classList.remove('invalid')
    if (!raw) {
      this.addon.clearDecorations()
      this.countEl.textContent = ''
      return
    }
    if (this.opts.regex) {
      try {
        new RegExp(raw)
      } catch {
        this.addon.clearDecorations()
        this.input.classList.add('invalid')
        this.countEl.textContent = 'Expressão inválida'
        return
      }
    }
    // "Palavra inteira" vira regex: a do addon falha na busca para trás quando a última ocorrência
    // da linha está dentro de outra palavra ("erro" em "terror") e pula a linha toda.
    const term = this.opts.wholeWord ? `(?<!${WORD})(?:${this.opts.regex ? raw : escapeRegex(raw)})(?!${WORD})` : raw
    const options: ISearchOptions = {
      caseSensitive: this.opts.caseSensitive,
      regex: this.opts.regex || this.opts.wholeWord,
      decorations: decorations(this.isLight())
    }
    if (dir === 'next') this.addon.findNext(term, options)
    else this.addon.findPrevious(term, options)
  }

  private showCount(index: number, count: number): void {
    if (!this.isOpen || !this.input.value) return
    this.countEl.classList.toggle('none', count === 0)
    if (count === 0) this.countEl.textContent = 'Nenhum resultado'
    else {
      const total = count >= HIGHLIGHT_LIMIT ? `${HIGHLIGHT_LIMIT}+` : String(count)
      this.countEl.textContent = index < 0 ? `${total} resultados` : `${index + 1} de ${total}`
    }
  }
}
