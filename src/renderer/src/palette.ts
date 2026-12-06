import { h, icon, type ICONS } from './dom'

export interface PaletteItem {
  id: string
  title: string
  subtitle?: string
  section: string
  icon?: keyof typeof ICONS
  /** Texto à direita: um atalho ou uma marca ("aberta"). */
  hint?: string
  /** Palavras extras que também encontram o item na busca. */
  keywords?: string
  run(): void
}

export interface PaletteOptions {
  placeholder: string
  items: PaletteItem[] | Promise<PaletteItem[]>
  /** Texto quando a lista vem vazia (antes de qualquer busca). */
  empty?: string
  onClose?(): void
}

let current: { close(): void } | null = null

export const paletteOpen = () => !!current

export function closePalette(): void {
  current?.close()
}

/**
 * Pontua `query` como subsequência de `text`: letras seguidas, começo de palavra e começo do
 * texto valem mais. -1 quando não encontra.
 */
/** "Próxima Sessão" → "proxima sessao": a busca ignora acentos e maiúsculas. */
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

function score(query: string, text: string): number {
  if (!query) return 0
  const q = fold(query)
  const t = fold(text)
  const direct = t.indexOf(q)
  if (direct >= 0) return 1000 - direct * 2 + (direct === 0 || /[\s/·_-]/.test(t[direct - 1]) ? 200 : 0)
  let s = 0
  let ti = 0
  let streak = 0
  for (const ch of q) {
    const found = t.indexOf(ch, ti)
    if (found < 0) return -1
    streak = found === ti ? streak + 1 : 0
    s += 10 + streak * 6 + (found === 0 || /[\s/·_-]/.test(t[found - 1]) ? 12 : 0)
    ti = found + 1
  }
  return s
}

export function openPalette(root: HTMLElement, opts: PaletteOptions): void {
  current?.close()

  let all: PaletteItem[] = []
  let shown: PaletteItem[] = []
  let index = 0
  let loading = true

  const input = h('input', {
    class: 'palette-input',
    placeholder: opts.placeholder,
    spellcheck: false,
    'aria-label': opts.placeholder,
    role: 'combobox',
    'aria-expanded': 'true',
    'aria-controls': 'palette-list'
  })
  const list = h('div', { class: 'palette-list', id: 'palette-list', role: 'listbox' })
  const box = h('div', { class: 'palette', role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.placeholder }, input, list)
  const backdrop = h(
    'div',
    {
      class: 'palette-backdrop',
      onmousedown: (e: MouseEvent) => {
        if (e.target === backdrop) close()
      }
    },
    box
  )

  const close = () => {
    backdrop.remove()
    current = null
    opts.onClose?.()
  }

  const run = (item: PaletteItem | undefined) => {
    if (!item) return
    backdrop.remove()
    current = null
    item.run()
  }

  const render = () => {
    const q = input.value.trim()
    shown = q
      ? all
          .map((it) => ({ it, s: score(q, `${it.title} ${it.subtitle ?? ''} ${it.keywords ?? ''}`) }))
          .filter((x) => x.s >= 0)
          .sort((a, b) => b.s - a.s)
          .map((x) => x.it)
      : all
    index = Math.min(index, Math.max(0, shown.length - 1))

    if (loading) return list.replaceChildren(h('div', { class: 'palette-empty' }, 'Carregando…'))
    if (!shown.length) return list.replaceChildren(h('div', { class: 'palette-empty' }, q ? 'Nada encontrado.' : (opts.empty ?? 'Nada por aqui.')))

    const rows: HTMLElement[] = []
    let section = ''
    shown.forEach((it, i) => {
      // Na busca a ordem é por relevância: os títulos de seção só aparecem sem busca.
      if (!q && it.section !== section) {
        section = it.section
        rows.push(h('div', { class: 'palette-section' }, section))
      }
      rows.push(
        h(
          'div',
          {
            class: `palette-item${i === index ? ' selected' : ''}`,
            role: 'option',
            id: `palette-opt-${i}`,
            'aria-selected': String(i === index),
            onmousemove: () => {
              if (index !== i) {
                index = i
                render()
              }
            },
            onclick: () => run(it)
          },
          it.icon ? icon(it.icon, 15) : h('span', { class: 'icon', style: 'width:15px' }),
          h('span', { class: 'palette-text' }, h('span', { class: 'palette-title' }, it.title), it.subtitle ? h('span', { class: 'palette-sub' }, it.subtitle) : null),
          it.hint ? h('kbd', {}, it.hint) : null
        )
      )
    })
    list.replaceChildren(...rows)
    input.setAttribute('aria-activedescendant', `palette-opt-${index}`)
    list.querySelector('.selected')?.scrollIntoView({ block: 'nearest' })
  }

  input.addEventListener('input', () => {
    index = 0
    render()
  })
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      index = Math.min(shown.length - 1, index + 1)
      render()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      index = Math.max(0, index - 1)
      render()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      run(shown[index])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      close()
    }
  })

  root.append(backdrop)
  current = { close }
  input.focus()
  render()

  void Promise.resolve(opts.items).then(
    (items) => {
      all = items
      loading = false
      render()
    },
    () => {
      loading = false
      render()
    }
  )
}
