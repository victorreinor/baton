import type { PlatformInfo, ReleaseNotes, UpdateState } from '@shared/types'
import { h, icon } from './dom'

const api = window.baton

let info: PlatformInfo
let state: UpdateState = { status: 'idle', releases: [] }
let dialog: { root: HTMLElement; foot: HTMLElement; onClose(): void } | null = null

/** Cartão no pé da barra lateral; some quando não há nada para atualizar. */
export const updateCard = h('div', { class: 'update-slot' })

export const updateState = () => state
export const updateOpen = () => !!dialog

export function setupUpdates(platform: PlatformInfo, open: () => void, toast: (text: string) => void): void {
  info = platform
  const apply = (next: UpdateState) => {
    state = next
    renderCard(open)
    renderFoot()
  }
  api.onUpdateState(apply)
  void api.updateState().then((s) => {
    apply(s)
    if (s.installed) toast(`Baton atualizado para a ${s.installed}`)
    else if (s.error) toast(s.error)
  })
}

/** Procura agora; devolve o que dizer quando não há versão nova. */
export async function checkForUpdate(): Promise<string | null> {
  const s = await api.checkUpdate()
  if (s.version) return null
  return s.error ?? (s.status === 'checking' ? 'Procurando atualizações…' : `O Baton ${info.version} é a versão mais recente`)
}

function renderCard(open: () => void): void {
  if (!state.version) return updateCard.replaceChildren()
  const [title, sub] =
    state.status === 'downloading'
      ? [`Baixando a ${state.version}`, `${state.progress ?? 0}%`]
      : state.status === 'ready'
        ? [`Versão ${state.version} pronta`, 'Reinicie para atualizar']
        : [`Versão ${state.version} disponível`, 'Ver o que mudou']
  // Troca só o texto se o cartão já existe: refazer o botão a cada 1% perderia o foco e o clique.
  const texts = updateCard.querySelectorAll('.update-text > *')
  if (texts.length) {
    texts[0].textContent = title
    texts[1].textContent = sub
    return
  }
  updateCard.replaceChildren(
    h('button', { class: 'update-card', onclick: open }, icon('download', 16), h('span', { class: 'update-text' }, h('strong', {}, title), h('small', {}, sub)))
  )
}

export function closeUpdate(): void {
  const d = dialog
  dialog = null
  d?.root.remove()
  d?.onClose()
}

export function openUpdate(root: HTMLElement, onClose: () => void): void {
  if (dialog || !state.version) return
  const foot = h('div', { class: 'update-foot' })
  const panel = h(
    'div',
    { class: 'update-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'update-title' },
    h(
      'div',
      { class: 'update-head' },
      h('div', {}, h('h2', { id: 'update-title' }, `Baton ${state.version}`), h('p', {}, `Você está na ${info.version}`)),
      h('button', { class: 'ib', 'aria-label': 'Fechar', onclick: closeUpdate }, icon('close', 16))
    ),
    h('div', { class: 'update-notes', tabindex: '0', role: 'region', 'aria-label': 'O que mudou' }, ...state.releases.flatMap(releaseBlock)),
    foot
  )
  const backdrop = h(
    'div',
    {
      class: 'update-backdrop',
      onmousedown: (e: MouseEvent) => {
        if (e.target === backdrop) closeUpdate()
      },
      onkeydown: (e: KeyboardEvent) => {
        if (e.key === 'Escape') closeUpdate()
      }
    },
    panel
  )
  dialog = { root: backdrop, foot, onClose }
  root.append(backdrop)
  renderFoot()
  foot.querySelector<HTMLElement>('.btn:not(.secondary)')?.focus()
}

function renderFoot(): void {
  if (!dialog) return
  const { foot } = dialog
  const hadFocus = foot.contains(document.activeElement)
  const later = h('button', { class: 'btn secondary', onclick: closeUpdate }, state.status === 'downloading' ? 'Continuar usando' : 'Depois')
  const parts: (Node | null)[] = []
  if (state.error) parts.push(h('p', { class: 'update-error', role: 'alert' }, state.error))
  if (state.status === 'downloading') {
    const pct = state.progress ?? 0
    parts.push(
      h('div', { class: 'update-progress', role: 'progressbar', 'aria-label': 'Download', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct) }, h('span', { style: `width:${pct}%` })),
      h('div', { class: 'update-actions' }, h('span', { class: 'update-hint' }, `Baixando… ${pct}%`), later)
    )
  } else if (state.status === 'ready') {
    parts.push(
      h('p', { class: 'update-hint' }, 'As abas reabrem nas mesmas pastas. O que estiver rodando nelas, incluindo o Claude, é encerrado.'),
      h('div', { class: 'update-actions' }, later, h('button', { class: 'btn', onclick: () => void api.installUpdate() }, 'Reiniciar e atualizar'))
    )
  } else if (state.canInstall) {
    parts.push(h('div', { class: 'update-actions' }, later, h('button', { class: 'btn', onclick: () => void api.downloadUpdate() }, 'Baixar atualização')))
  } else {
    parts.push(
      h('p', { class: 'update-hint' }, info.packaged ? 'Esta versão precisa ser instalada pela página do release.' : 'Rodando do código: atualize com git pull.'),
      h('div', { class: 'update-actions' }, later, h('button', { class: 'btn', onclick: () => state.url && void api.openExternal(state.url) }, 'Abrir no GitHub'))
    )
  }
  foot.replaceChildren(...parts.filter((p) => p !== null))
  // O foco volta no "Depois": um Enter dado bem na hora em que o download termina não reinicia o app.
  if (hadFocus) foot.querySelector<HTMLElement>('.btn')?.focus()
}

function releaseBlock(r: ReleaseNotes): Node[] {
  const date = new Date(r.date).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })
  return [h('h3', {}, r.version, h('small', {}, date)), ...notes(r.notes)]
}

/** O pouco de markdown que o CHANGELOG usa. Monta elementos, nunca HTML: o texto vem da internet. */
function notes(markdown: string): Node[] {
  const out: Node[] = []
  let list: HTMLUListElement | null = null
  for (const line of markdown.split(/\r?\n/)) {
    const item = /^\s*[-*] (.*)$/.exec(line)
    if (item) {
      if (!list) out.push((list = h('ul')))
      list.append(h('li', {}, ...inline(item[1])))
    } else {
      list = null
      if (line.trim()) out.push(h('p', {}, ...inline(line.replace(/^#+ /, ''))))
    }
  }
  return out.length ? out : [h('p', {}, 'Sem notas nesta versão.')]
}

function inline(text: string): (Node | string)[] {
  const out: (Node | string)[] = []
  let last = 0
  for (const m of text.matchAll(/\*\*(.+?)\*\*|`([^`]+)`|<kbd>(.*?)<\/kbd>|\[([^\]]+)\]\(([^)\s]+)\)/g)) {
    out.push(text.slice(last, m.index))
    const [, bold, code, key, label, url] = m
    if (bold !== undefined) out.push(h('strong', {}, bold))
    else if (code !== undefined) out.push(h('code', {}, code))
    else if (key !== undefined) out.push(h('kbd', {}, key))
    else if (/^https?:\/\//.test(url)) out.push(h('button', { class: 'link-btn', onclick: () => void api.openExternal(url) }, label))
    else out.push(label)
    last = m.index + m[0].length
  }
  out.push(text.slice(last))
  return out
}
