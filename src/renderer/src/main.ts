import './styles.css'
import type { ClaudeStatus, GitInfo, MenuCommand, PlatformInfo, Project, Settings, TabInfo, Workspace } from '@shared/types'
import { h, icon } from './dom'
import { EditorPane, loadMonaco } from './editor'
import { closeSettings, isSettingsOpen, openSettings } from './settings'
import { TerminalView } from './terminal'

const api = window.baton

interface Runtime {
  process: string
  /** Título mandado pelo programa, já sem o ícone animado do começo. */
  title?: string
  status?: ClaudeStatus
  cwd?: string
  cwdAt?: number
  branch?: string | null
}

const STATUS_TEXT: Record<ClaudeStatus, string> = {
  working: 'trabalhando',
  waiting: 'esperando você',
  done: 'terminou'
}

let info: PlatformInfo
let settings: Settings
let ws: Workspace
const views = new Map<string, TerminalView>()
const rt = new Map<string, Runtime>()
const projectBranch = new Map<string, string | null>()
let filter = ''
let renaming: { kind: 'tab' | 'project'; id: string } | null = null
let renderQueued = false

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const sidebarEl = $('sidebar')
const headerEl = $('header')
const terminalsEl = $('terminals')
const tooltipEl = $('tooltip')
const projectsEl = h('div', { class: 'projects' })
let editor: EditorPane

const uid = () => crypto.randomUUID().slice(0, 8)
const basename = (p: string) => p.replace(/\/+$/, '').split('/').pop() || p
const tilde = (p: string) => (p.startsWith(info.home) ? '~' + p.slice(info.home.length) : p)
const isMac = () => info.platform === 'darwin'

// ---------- estado ----------

const save = () => api.setWorkspace(ws)
const projectOf = (t: TabInfo) => ws.projects.find((p) => p.id === t.projectId)
const tabById = (id?: string) => ws.tabs.find((t) => t.id === id)
const activeTab = () => tabById(ws.activeTabId)
const runtime = (id: string): Runtime => {
  let r = rt.get(id)
  if (!r) rt.set(id, (r = { process: '' }))
  return r
}
const shellName = () => basename(settings.shell || info.defaultShell)

/** Abas na ordem em que aparecem na barra lateral (é a ordem do ⌘1–9). */
const orderedTabs = () => ws.projects.flatMap((p) => ws.tabs.filter((t) => t.projectId === p.id))

function isClaude(id: string): boolean {
  const r = rt.get(id)
  if (!r) return false
  return r.process === 'claude' || /^\d+\.\d+\.\d+/.test(r.process) || !!r.status
}

/** "✳ Corrigir login" → "Corrigir login". O Claude troca o símbolo do começo enquanto trabalha. */
function cleanTitle(raw: string): string {
  return raw.replace(/^[^\p{L}\p{N}]+/u, '').trim()
}

function tabLabel(t: TabInfo): string {
  if (t.customName) return t.customName
  if (isClaude(t.id)) {
    const title = rt.get(t.id)?.title
    return title && title !== 'Claude Code' ? title : 'claude'
  }
  const p = rt.get(t.id)?.process
  if (p && p !== shellName() && p !== 'login') return p
  return shellName()
}

// ---------- abas ----------

function viewFor(t: TabInfo): TerminalView {
  let v = views.get(t.id)
  if (v) return v
  v = new TerminalView(t.id, t.cwd ?? projectOf(t)?.path ?? info.home, settings, {
    bases: async () => [(await currentCwd(t.id)) ?? '', projectOf(t)?.path ?? ''],
    openFile: (file) => void editor.open(file.path, file.line, file.column),
    showTip,
    onTitle: (raw) => {
      const r = runtime(t.id)
      const title = cleanTitle(raw) || undefined
      if (title === r.title) return
      r.title = title
      queueRender()
    }
  })
  v.attach(terminalsEl)
  views.set(t.id, v)
  return v
}

function activate(id: string): void {
  const t = tabById(id)
  if (!t) return
  ws.activeTabId = id
  for (const [vid, v] of views) if (vid !== id) v.hide()
  viewFor(t).show()
  save()
  render()
  // Logo depois de criado, o shell ainda não entrou na pasta dele: espera um pouco para ler.
  setTimeout(() => void syncTabs(), 400)
}

/**
 * Abre uma aba numa pasta. Sem pasta: a do + do grupo, senão a pasta atual da aba ativa
 * (como no iTerm), senão a pasta pessoal. O grupo é o repositório git dessa pasta.
 */
async function newTab(opts: { cwd?: string; projectId?: string } = {}): Promise<void> {
  const active = activeTab()
  const cwd =
    opts.cwd ??
    ws.projects.find((p) => p.id === opts.projectId)?.path ??
    (active ? (rt.get(active.id)?.cwd ?? active.cwd) : undefined) ??
    info.home
  const t: TabInfo = { id: uid(), projectId: '', cwd }
  await placeTab(t, cwd)
  ws.tabs.push(t)
  activate(t.id)
}

function removeTab(id: string): void {
  const order = orderedTabs()
  const idx = order.findIndex((t) => t.id === id)
  views.get(id)?.dispose()
  views.delete(id)
  rt.delete(id)
  ws.tabs = ws.tabs.filter((t) => t.id !== id)
  if (ws.activeTabId === id) {
    const rest = order.filter((t) => t.id !== id)
    const next = rest[Math.min(idx, rest.length - 1)]
    ws.activeTabId = next?.id
    if (next) return activate(next.id)
  }
  save()
  render()
  updateBadge()
}

function closeTab(id: string): void {
  api.kill(id)
  removeTab(id)
}

/** Fechar pelo ⌘W, pelo × ou pelo menu: pergunta antes, se a configuração pedir. */
async function requestCloseTab(id: string): Promise<void> {
  const t = tabById(id)
  if (!t) return
  if (settings.confirmCloseTab) {
    const r = rt.get(id)
    let detail = 'O shell desta aba será encerrado.'
    if (r?.status === 'working') detail = 'O Claude ainda está trabalhando nesta aba.'
    else if (r?.status === 'waiting') detail = 'O Claude está esperando você nesta aba.'
    else if (r?.process && r.process !== shellName() && r.process !== 'login') detail = `O programa ${r.process} será encerrado.`
    const ok = await api.confirm({ message: `Fechar a aba “${tabLabel(t)}”?`, detail, ok: 'Fechar aba', dontAsk: 'confirmCloseTab' })
    if (!ok) return
  }
  closeTab(id)
}

function cycle(delta: number): void {
  const order = orderedTabs()
  if (!order.length) return
  const idx = order.findIndex((t) => t.id === ws.activeTabId)
  activate(order[(idx + delta + order.length) % order.length].id)
}

async function openFolder(): Promise<void> {
  const path = await api.pickFolder()
  if (path) await newTab({ cwd: path })
}

async function closeGroup(p: Project): Promise<void> {
  const tabs = ws.tabs.filter((t) => t.projectId === p.id)
  if (!tabs.length) return
  const ok = await api.confirm({
    message: `Fechar ${tabs.length === 1 ? 'a aba' : `as ${tabs.length} abas`} de ${p.name}?`,
    detail: 'Os shells e programas dessas abas serão encerrados. A pasta não é apagada.',
    ok: 'Fechar'
  })
  if (!ok) return
  for (const t of tabs) closeTab(t.id)
}

// ---------- grupos automáticos ----------

const gitCache = new Map<string, { at: number; info: GitInfo }>()

async function gitInfo(dir: string): Promise<GitInfo> {
  const hit = gitCache.get(dir)
  if (hit && Date.now() - hit.at < 4000) return hit.info
  const res = await api.gitInfo(dir)
  gitCache.set(dir, { at: Date.now(), info: res })
  return res
}

function groupFor(path: string): Project {
  let p = ws.projects.find((x) => x.path === path)
  if (!p) {
    p = { id: uid(), name: path === info.home ? '~' : basename(path), path }
    ws.projects.push(p)
  }
  return p
}

/** Coloca a aba no grupo do repositório git da pasta dela (ou da própria pasta, fora de um). */
async function placeTab(t: TabInfo, cwd: string): Promise<boolean> {
  const g = await gitInfo(cwd)
  const group = groupFor(g.root ?? cwd)
  const r = runtime(t.id)
  r.cwd = cwd
  r.branch = g.branch
  projectBranch.set(group.id, g.root ? g.branch : null)
  const moved = t.projectId !== group.id || t.cwd !== cwd
  t.projectId = group.id
  t.cwd = cwd
  if (moved && group.collapsed) group.collapsed = false
  return moved
}

/** Grupo sem abas some: a lista não acumula pastas por onde a aba só passou. */
function pruneGroups(): void {
  ws.projects = ws.projects.filter((p) => ws.tabs.some((t) => t.projectId === p.id))
}

let syncing = false

/** Lê a pasta de todas as abas abertas (uma chamada) e reagrupa as que mudaram. */
async function syncTabs(): Promise<void> {
  if (syncing) return
  syncing = true
  try {
    const ids = ws.tabs.filter((t) => views.has(t.id)).map((t) => t.id)
    const cwds = await api.cwds(ids)
    let changed = false
    for (const [id, cwd] of Object.entries(cwds)) {
      const t = tabById(id)
      if (!t) continue
      const r = runtime(id)
      const before = `${r.cwd}|${r.branch}`
      r.cwdAt = Date.now()
      if (await placeTab(t, cwd)) changed = true
      if (`${r.cwd}|${r.branch}` !== before) changed = true
    }
    const groups = ws.projects.length
    pruneGroups()
    if (changed || groups !== ws.projects.length) {
      save()
      queueRender()
    }
  } finally {
    syncing = false
  }
}

// ---------- metadados (pasta, branch, status) ----------

async function currentCwd(id: string): Promise<string | undefined> {
  const r = runtime(id)
  if (r.cwd && r.cwdAt && Date.now() - r.cwdAt < 2000) return r.cwd
  const cwd = await api.cwd(id)
  if (cwd) Object.assign(r, { cwd, cwdAt: Date.now() })
  return cwd ?? r.cwd
}


function setStatus(id: string, status: ClaudeStatus | null): void {
  const t = tabById(id)
  if (!t) return
  const r = runtime(id)
  const before = r.status
  if (status) r.status = status
  else delete r.status
  if (status && status !== before && (status === 'waiting' || status === 'done')) notify(t, status)
  queueRender()
  updateBadge()
}

function notify(t: TabInfo, status: ClaudeStatus): void {
  if (document.hasFocus() && t.id === ws.activeTabId) return
  const project = projectOf(t)
  const n = new Notification(`${project?.name ?? ''} · ${tabLabel(t)}`, {
    body: status === 'waiting' ? 'O Claude está esperando você.' : 'O Claude terminou.',
    silent: status === 'done'
  })
  n.onclick = () => {
    api.focusWindow()
    activate(t.id)
  }
}

function updateBadge(): void {
  const waiting = ws.tabs.filter((t) => rt.get(t.id)?.status === 'waiting').length
  api.setBadge(waiting ? String(waiting) : '')
}

// ---------- render ----------

function queueRender(): void {
  if (renderQueued) return
  renderQueued = true
  requestAnimationFrame(() => {
    renderQueued = false
    render()
  })
}

function render(): void {
  renderSidebar()
  renderHeader()
  renderEmpty()
}

function buildSidebarFrame(): void {
  const search = h('input', {
    id: 'search',
    placeholder: 'Buscar aba ou projeto',
    'aria-label': 'Buscar aba ou projeto',
    spellcheck: false,
    oninput: (e: Event) => {
      filter = (e.target as HTMLInputElement).value.trim().toLowerCase()
      renderSidebar()
    },
    onkeydown: (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        ;(e.target as HTMLInputElement).value = ''
        filter = ''
        renderSidebar()
        activeView()?.focus()
      }
      if (e.key === 'Enter') {
        const first = projectsEl.querySelector<HTMLButtonElement>('.tab-main')
        first?.click()
      }
    }
  })
  sidebarEl.append(
    h('div', { class: 'sidebar-top' }, h('label', { class: 'search' }, icon('search', 14), search)),
    projectsEl,
    h(
      'div',
      { class: 'sidebar-foot' },
      h('button', { class: 'ib', onclick: () => void openFolder() }, icon('folder', 15), 'Abrir pasta'),
      h('span', { class: 'grow' }),
      h('button', { class: 'ib', 'aria-label': 'Configurações', title: 'Configurações', onclick: toggleSettings }, icon('gear', 16))
    )
  )
}

function renameInput(initial: string, commit: (v: string | null) => void): HTMLInputElement {
  let done = false
  const finish = (v: string | null) => {
    if (done) return
    done = true
    renaming = null
    commit(v)
    render()
    activeView()?.focus()
  }
  const input = h('input', {
    class: 'rename-input',
    value: initial,
    spellcheck: false,
    'aria-label': 'Novo nome',
    onkeydown: (e: KeyboardEvent) => {
      e.stopPropagation()
      if (e.key === 'Enter') finish(input.value.trim())
      if (e.key === 'Escape') finish(null)
    },
    onblur: () => finish(input.value.trim()),
    onclick: (e: Event) => e.stopPropagation()
  })
  requestAnimationFrame(() => {
    input.focus()
    input.select()
  })
  return input
}

function startRename(kind: 'tab' | 'project', id: string): void {
  renaming = { kind, id }
  renderSidebar(true)
}

function renderSidebar(force = false): void {
  // Não redesenha no meio de uma renomeação, senão o campo perde o foco.
  if (renaming && !force) return
  const order = orderedTabs()
  const keyOf = new Map(order.slice(0, 9).map((t, i) => [t.id, i + 1]))
  const matches = (s: string) => !filter || s.toLowerCase().includes(filter)

  const groups = ws.projects
    .map((p) => {
      const tabs = ws.tabs.filter((t) => t.projectId === p.id)
      const shown = matches(p.name) ? tabs : tabs.filter((t) => matches(tabLabel(t)))
      if (filter && !shown.length && !matches(p.name)) return null
      const branch = projectBranch.get(p.id)
      const isRenaming = renaming?.kind === 'project' && renaming.id === p.id

      return h(
        'section',
        { class: `project${p.collapsed && !filter ? ' collapsed' : ''}`, 'aria-label': p.name },
        h(
          'div',
          {
            class: 'project-head',
            oncontextmenu: (e: MouseEvent) => {
              e.preventDefault()
              void projectMenu(p)
            }
          },
          h(
            'button',
            {
              class: 'project-toggle',
              'aria-expanded': String(!p.collapsed),
              title: tilde(p.path),
              onclick: () => {
                p.collapsed = !p.collapsed
                save()
                renderSidebar()
              },
              ondblclick: () => startRename('project', p.id)
            },
            h('span', { class: 'chev' }, icon('chevron', 12)),
            isRenaming
              ? renameInput(p.name, (v) => {
                  if (v) p.name = v
                  save()
                })
              : h('span', { class: 'project-name' }, p.name),
            branch ? h('span', { class: 'project-branch mono' }, branch) : null
          ),
          h(
            'button',
            { class: 'ib small', 'aria-label': `Nova aba em ${p.name}`, title: 'Nova aba', onclick: () => void newTab({ projectId: p.id }) },
            icon('plus', 14)
          )
        ),
        h('div', { class: 'tabs' }, ...shown.map((t) => tabRow(t, keyOf.get(t.id))))
      )
    })
    .filter(Boolean) as HTMLElement[]

  projectsEl.replaceChildren(
    ...(groups.length
      ? groups
      : [h('div', { class: 'empty-projects' }, filter ? 'Nada encontrado.' : 'Nenhum projeto ainda. Abra uma pasta para começar.')])
  )
  requestAnimationFrame(setupMarquees)
}

/**
 * Nome maior que a aba rola de um lado para o outro (na aba ativa e na que está sob o mouse).
 * A fase vem do relógio, então redesenhar a barra lateral não reinicia o movimento.
 */
function setupMarquees(): void {
  for (const box of projectsEl.querySelectorAll<HTMLElement>('.tab-name')) {
    const inner = box.firstElementChild as HTMLElement | null
    if (!inner) continue
    const overflow = inner.scrollWidth - box.clientWidth
    box.classList.toggle('overflowing', overflow > 2)
    if (overflow <= 2) continue
    const seconds = 2.5 + overflow / 28
    inner.style.setProperty('--shift', `${-overflow - 4}px`)
    inner.style.animationDuration = `${seconds}s`
    inner.style.animationDelay = `${-((performance.now() / 1000) % (seconds * 2))}s`
  }
}

function tabRow(t: TabInfo, key?: number): HTMLElement {
  const r = rt.get(t.id)
  const active = t.id === ws.activeTabId
  const claude = isClaude(t.id)
  const label = tabLabel(t)
  const isRenaming = renaming?.kind === 'tab' && renaming.id === t.id

  let sub: HTMLElement
  if (r?.status === 'working') sub = h('span', { class: 'tab-sub working' }, h('span', { class: 'spin', style: 'display:inline-flex' }, icon('spinner', 11)), STATUS_TEXT.working)
  else if (r?.status === 'waiting') sub = h('span', { class: 'tab-sub waiting' }, h('span', { class: 'dot' }), STATUS_TEXT.waiting)
  else if (r?.status === 'done') sub = h('span', { class: 'tab-sub done' }, icon('check', 11), STATUS_TEXT.done)
  else sub = h('span', { class: 'tab-sub mono' }, r?.cwd ? tilde(r.cwd) : tilde(projectOf(t)?.path ?? ''))

  return h(
    'div',
    {
      class: `tab${active ? ' active' : ''}`,
      onmousedown: (e: MouseEvent) => {
        if (e.button === 1) e.preventDefault()
      },
      onauxclick: (e: MouseEvent) => {
        if (e.button === 1) void requestCloseTab(t.id)
      },
      oncontextmenu: (e: MouseEvent) => {
        e.preventDefault()
        void tabMenu(t)
      }
    },
    h(
      'button',
      {
        class: 'tab-main',
        'aria-current': active ? 'true' : undefined,
        onclick: () => activate(t.id),
        ondblclick: () => startRename('tab', t.id)
      },
      h('span', { class: 'kind' }, icon(claude ? 'claude' : 'shell', 14)),
      h(
        'span',
        { class: 'tab-text' },
        isRenaming
          ? renameInput(t.customName ?? label, (v) => {
              t.customName = v || undefined
              save()
            })
          : h('span', { class: 'tab-name', title: label }, h('span', { class: 'marquee' }, label)),
        sub
      ),
      key ? h('span', { class: 'tab-key mono' }, isMac() ? `⌘${key}` : `Alt+${key}`) : null
    ),
    h('button', { class: 'ib small tab-close', 'aria-label': `Fechar ${label}`, title: 'Fechar aba', onclick: () => void requestCloseTab(t.id) }, icon('close', 13))
  )
}

function renderHeader(): void {
  const t = activeTab()
  const actions = h(
    'div',
    { class: 'header-actions' },
    h(
      'button',
      {
        class: `ib${editor?.visible ? ' on' : ''}`,
        'aria-label': 'Mostrar ou esconder o editor',
        title: `Editor (${isMac() ? '⌘E' : 'Ctrl+Shift+E'})`,
        'aria-pressed': String(!!editor?.visible),
        onclick: () => editor.toggle()
      },
      icon('editor', 16)
    ),
    h('button', { class: 'ib', 'aria-label': 'Configurações', title: 'Configurações', onclick: toggleSettings }, icon('gear', 16))
  )
  if (!t) {
    headerEl.replaceChildren(h('div', { class: 'header-text' }, h('h1', {}, 'Baton')), actions)
    return
  }
  const r = rt.get(t.id)
  const project = projectOf(t)
  const meta = [r?.cwd ? tilde(r.cwd) : tilde(project?.path ?? ''), r?.branch, shellName()].filter(Boolean).join('  ·  ')
  headerEl.replaceChildren(
    h(
      'div',
      { class: 'header-text' },
      h(
        'div',
        { class: 'header-title' },
        h('span', { class: 'header-project' }, `${project?.name ?? ''} /`),
        h('h1', {}, tabLabel(t)),
        r?.status ? h('span', { class: `pill ${r.status}` }, STATUS_TEXT[r.status]) : null
      ),
      h('div', { class: 'header-meta mono' }, meta)
    ),
    actions
  )
  document.title = `${project?.name ?? 'Baton'} — ${tabLabel(t)}`
}

function renderEmpty(): void {
  terminalsEl.querySelector('.empty-state')?.remove()
  if (ws.tabs.length) return
  terminalsEl.append(
    h(
      'div',
      { class: 'empty-state' },
      h('strong', {}, 'Nenhuma aba aberta'),
      h('span', {}, 'As abas se agrupam sozinhas pelo repositório git em que estão.'),
      h(
        'div',
        { style: 'display:flex;gap:8px;margin-top:4px' },
        h('button', { class: 'btn', onclick: () => void newTab() }, icon('plus', 15), 'Nova aba'),
        h('button', { class: 'btn secondary', onclick: () => void openFolder() }, icon('folder', 15), 'Abrir pasta')
      )
    )
  )
}

// ---------- menus de contexto ----------

async function tabMenu(t: TabInfo): Promise<void> {
  const pick = await api.popupMenu([
    { id: 'rename', label: 'Renomear' },
    { id: 'duplicate', label: 'Nova aba no mesmo projeto' },
    ...(t.customName ? [{ id: 'auto', label: 'Voltar ao nome automático' }] : []),
    { type: 'separator' },
    { id: 'close', label: 'Fechar aba' }
  ])
  if (pick === 'rename') startRename('tab', t.id)
  if (pick === 'duplicate') void newTab({ cwd: rt.get(t.id)?.cwd ?? t.cwd })
  if (pick === 'auto') {
    t.customName = undefined
    save()
    render()
  }
  if (pick === 'close') void requestCloseTab(t.id)
}

async function projectMenu(p: Project): Promise<void> {
  const pick = await api.popupMenu([
    { id: 'new', label: 'Nova aba aqui' },
    { id: 'rename', label: 'Renomear grupo' },
    { id: 'reveal', label: isMac() ? 'Mostrar no Finder' : 'Mostrar na pasta' },
    { type: 'separator' },
    { id: 'close', label: 'Fechar todas as abas' }
  ])
  if (pick === 'new') void newTab({ projectId: p.id })
  if (pick === 'rename') startRename('project', p.id)
  if (pick === 'reveal') void api.reveal(p.path)
  if (pick === 'close') void closeGroup(p)
}

// ---------- configurações ----------

function applySettings(): void {
  document.documentElement.style.setProperty('--a', String(settings.opacity))
  for (const v of views.values()) v.applySettings(settings)
}

function updateSettings(patch: Partial<Settings>): void {
  settings = { ...settings, ...patch }
  void api.setSettings(settings)
  applySettings()
}

function toggleSettings(): void {
  if (isSettingsOpen()) {
    closeSettings()
    activeView()?.focus()
    return
  }
  openSettings($('settings-root'), { info, get: () => settings, update: updateSettings })
}

// ---------- miscelânea ----------

const activeView = () => (ws.activeTabId ? views.get(ws.activeTabId) : undefined)

function showTip(html: string | null, x = 0, y = 0): void {
  if (!html) {
    tooltipEl.hidden = true
    return
  }
  tooltipEl.innerHTML = html
  tooltipEl.style.left = `${x + 12}px`
  tooltipEl.style.top = `${y + 18}px`
  tooltipEl.hidden = false
}

function handleMenu(cmd: MenuCommand): void {
  if (cmd !== 'settings' && isSettingsOpen()) closeSettings()
  switch (cmd) {
    case 'new-tab':
      return void newTab()
    case 'close-tab':
      if (editor.focused) {
        void editor.closeActive().then(() => {
          if (!editor.visible) activeView()?.focus()
        })
      } else if (ws.activeTabId) void requestCloseTab(ws.activeTabId)
      return
    case 'next-tab':
      return cycle(1)
    case 'prev-tab':
      return cycle(-1)
    case 'rename-tab':
      if (ws.activeTabId) startRename('tab', ws.activeTabId)
      return
    case 'new-project':
      return void openFolder()
    case 'settings':
      return toggleSettings()
    case 'toggle-editor':
      editor.toggle()
      if (!editor.visible) activeView()?.focus()
      return
    case 'clear':
      return activeView()?.clear()
    case 'font-bigger':
      return updateSettings({ fontSize: Math.min(28, settings.fontSize + 1) })
    case 'font-smaller':
      return updateSettings({ fontSize: Math.max(9, settings.fontSize - 1) })
    case 'font-reset':
      return updateSettings({ fontSize: 13 })
    default: {
      const n = Number(cmd.replace('tab-', ''))
      const t = orderedTabs()[n - 1]
      if (t) activate(t.id)
    }
  }
}

/** Arrastar arquivos para o terminal cola os caminhos (útil para mandar arquivos ao Claude). */
function setupDrop(): void {
  terminalsEl.addEventListener('dragover', (e) => e.preventDefault())
  terminalsEl.addEventListener('drop', (e) => {
    e.preventDefault()
    const files = [...(e.dataTransfer?.files ?? [])]
    if (!files.length) return
    const quoted = files.map((f) => api.pathForFile(f)).filter(Boolean).map((p) => (/[^\w@%+=:,./-]/.test(p) ? `'${p.replace(/'/g, `'\\''`)}'` : p))
    activeView()?.paste(quoted.join(' ') + ' ')
    activeView()?.focus()
  })
}

async function init(): Promise<void> {
  ;[info, settings, ws] = await Promise.all([api.info(), api.getSettings(), api.getWorkspace()])
  document.body.classList.add(`platform-${info.platform}`)
  applySettings()

  editor = new EditorPane($('editor'), $('splitter'), info.home, () => renderHeader())
  editor.setWidth(ws.editorWidth)
  $('editor').addEventListener('resized', (e) => {
    ws.editorWidth = Math.round((e as CustomEvent<number>).detail)
    save()
  })

  buildSidebarFrame()
  setupDrop()

  api.onData((id, data) => views.get(id)?.write(data))
  api.onExit((id) => {
    if (tabById(id)) removeTab(id)
  })
  api.onProcess((id, name) => {
    const r = runtime(id)
    r.process = name
    // Saiu do Claude e voltou ao shell: o status e o título da sessão não valem mais.
    if (name === shellName()) {
      delete r.title
      if (r.status) setStatus(id, null)
    }
    queueRender()
  })
  api.onClaudeStatus(setStatus)
  api.onSettingsChanged((s) => (settings = s))
  api.onMenu(handleMenu)

  // Abas salvas reabrem na última pasta; versões antigas só guardavam o projeto.
  for (const t of ws.tabs) t.cwd ??= ws.projects.find((p) => p.id === t.projectId)?.path
  ws.tabs = ws.tabs.filter((t) => ws.projects.some((p) => p.id === t.projectId))
  pruneGroups()
  for (const p of ws.projects) {
    if (p.path === info.home) p.name = '~'
    void gitInfo(p.path).then((g) => {
      projectBranch.set(p.id, g.root ? g.branch : null)
      queueRender()
    })
  }

  if (!ws.tabs.length) await newTab({ cwd: info.home })
  else activate(tabById(ws.activeTabId)?.id ?? orderedTabs()[0].id)

  setInterval(() => void syncTabs(), 2500)

  // Carrega o editor em segundo plano: o primeiro arquivo abre na hora, e uma compilação nova
  // do app não quebra uma janela que já estava aberta.
  requestIdleCallback(() => void loadMonaco().catch(() => {}), { timeout: 3000 })
}

void init()
