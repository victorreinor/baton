import './styles.css'
import { DEFAULT_PROFILE_ID, folderRule, profileOf } from '@shared/profiles'
import type { ClaudeInfo, ClaudeStatus, ClosedTab, ContextMenuItem, GitInfo, MenuCommand, PlatformInfo, Profile, ProfileAccount, Project, Settings, TabInfo, Workspace } from '@shared/types'
import { accountInitial, accountTag, type AccountsOptions } from './account-ui'
import { h, icon } from './dom'
import { EditorPane, loadMonaco } from './editor'
import { closeSettings, isSettingsOpen, openSettings } from './settings'
import { closePalette, openPalette, paletteOpen, type PaletteItem } from './palette'
import { isLightTheme, TerminalView } from './terminal'
import { checkForUpdate, closeUpdate, openUpdate, setupUpdates, updateCard, updateOpen, updateState } from './update-ui'

const api = window.baton

interface Runtime {
  process: string
  /** Título mandado pelo programa, já sem o ícone animado do começo. */
  title?: string
  status?: ClaudeStatus
  cwd?: string
  cwdAt?: number
  branch?: string | null
  /** Modelo, effort, contexto e cotas, vindos da barra de status do Claude. */
  info?: ClaudeInfo
  /** Começo e fim da última rodada do Claude (do prompt até o Stop). */
  turnStart?: number
  turnEnd?: number
  waitingSince?: number
  resumeTimer?: number
  /** Tipos das tarefas que o Claude deixou rodando em segundo plano ao parar (agente, shell...). */
  background?: string[]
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
/** O que falta redesenhar no próximo quadro: tudo ou só o cabeçalho. */
let queued: 'all' | 'header' | null = null
let dragging: { kind: 'tab' | 'group'; id: string } | null = null
let pendingSidebar = false
/** Cotas de cada conta (iguais em todas as abas dela): a última que chegou. */
const quotas = new Map<string, { fiveH?: number; sevenD?: number }>()
/** Quem está logado em cada conta, para a dica do cabeçalho. */
let logins: Record<string, ProfileAccount> = {}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const sidebarEl = $('sidebar')
const headerEl = $('header')
const terminalsEl = $('terminals')
const tooltipEl = $('tooltip')
const projectsEl = h('div', { class: 'projects' })
const quotaEl = h('div', { class: 'quota' })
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

/** O Claude gira o símbolo do título enquanto trabalha ("◐ Corrigir login") e deixa "✳" parado ou num pedido de permissão. */
const titleIsWorking = (raw: string): boolean => /^(?!✳)\p{S}\s/u.test(raw)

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

// ---------- contas do Claude ----------

/** Com uma conta só, nada de contas aparece na tela. */
const multiAccount = () => settings.profiles.length > 1
const profileFor = (t: TabInfo | undefined): Profile => profileOf(settings.profiles, t?.profileId)
/** A conta padrão não é gravada na aba. */
const storedProfile = (id: string) => (id === DEFAULT_PROFILE_ID ? undefined : id)

/** A conta que a regra de pasta pede para o caminho, se houver. */
function ruleProfile(path: string | undefined): Profile | undefined {
  const rule = path ? folderRule(ws.folderProfiles, path) : undefined
  return rule && settings.profiles.find((p) => p.id === rule.profileId)
}

function setFolderRule(folder: string, profileId: string | null): void {
  const rules = { ...ws.folderProfiles }
  if (profileId) rules[folder] = profileId
  else delete rules[folder]
  ws.folderProfiles = rules
  save()
  render()
}

async function refreshLogins(): Promise<void> {
  if (!multiAccount()) return
  logins = await api.profileAccounts()
  queueRender('header')
}

/** Encerra o shell da aba e abre outro na mesma pasta, já na conta pedida. */
async function restartTab(t: TabInfo, profileId: string, prepare?: () => Promise<string | undefined>): Promise<void> {
  const cwd = (views.has(t.id) ? await currentCwd(t.id) : undefined) ?? t.cwd
  if (!tabById(t.id)) return
  api.kill(t.id)
  views.get(t.id)?.dispose()
  views.delete(t.id)
  const branch = rt.get(t.id)?.branch
  rt.delete(t.id)
  Object.assign(runtime(t.id), { cwd, branch })
  t.cwd = cwd
  t.profileId = storedProfile(profileId)
  // Roda com o shell antigo já encerrado; devolve o comando a digitar no novo.
  const command = await prepare?.()
  if (!tabById(t.id)) return
  if (command) viewFor(t).queueInput(command + '\r')
  const split = validSplit()
  if (t.id === ws.activeTabId || split?.a === t.id || split?.b === t.id) viewFor(t)
  layout()
  save()
  render()
  updateBadge()
}

/** Abas trocando de conta agora: apertar o atalho duas vezes não reabre duas vezes. */
const switching = new Set<string>()

/**
 * O ambiente de um shell não muda depois de aberto: trocar de conta reabre o terminal da aba. Com o
 * Claude aberto, ele volta na conta nova, na mesma conversa (ou numa nova, se a opção estiver desligada).
 */
async function switchAccount(id: string, profileId: string): Promise<void> {
  const t = tabById(id)
  if (!t || switching.has(id)) return
  const from = profileFor(t)
  const to = profileOf(settings.profiles, profileId)
  if (from.id === to.id) return
  const r = rt.get(id)
  const claude = isClaude(id)
  const sessionId = claude && settings.carryConversation ? r?.info?.sessionId : undefined
  const program = !claude && r?.process && r.process !== shellName() && r.process !== 'login' ? r.process : undefined
  const busy = claude && (r?.status === 'working' || r?.status === 'waiting' || !!r?.background?.length)
  switching.add(id)
  try {
    // Só pergunta quando há o que perder: o Claude parado com a conversa indo junto troca direto.
    if (busy || program || (claude && !sessionId)) {
      const ok = await api.confirm({
        message: `Reabrir a aba na conta “${to.name}”?`,
        detail: program
          ? `O programa ${program} será encerrado.`
          : sessionId
            ? 'O Claude desta aba está trabalhando e será interrompido. A conversa continua na conta nova.'
            : `O Claude desta aba será encerrado. A conversa continua guardada na conta “${from.name}”.`,
        ok: 'Reabrir aba'
      })
      if (!ok || !tabById(id)) return
    }
    let carried = false
    await restartTab(t, to.id, async () => {
      if (!claude) return undefined
      carried = !!sessionId && (await api.carrySession(sessionId, from.id, to.id))
      return carried ? `claude --resume ${sessionId}` : 'claude'
    })
    toast(carried ? `Conversa retomada na conta ${to.name}` : `Aba reaberta na conta ${to.name}`)
  } finally {
    switching.delete(id)
  }
}

/** ⌘⇧A: passa a aba ativa para a próxima conta (com duas, vai e volta). */
function cycleAccount(): void {
  const t = activeTab()
  if (!t) return
  if (!multiAccount()) return showAccounts()
  const next = (settings.profiles.indexOf(profileFor(t)) + 1) % settings.profiles.length
  void switchAccount(t.id, settings.profiles[next].id)
}

async function removeAccount(p: Profile): Promise<boolean> {
  const tabs = ws.tabs.filter((t) => t.profileId === p.id)
  const reopen = tabs.length
    ? `${tabs.length === 1 ? 'A aba dela reabre' : `As ${tabs.length} abas dela reabrem`} na conta padrão, e o que estiver rodando é encerrado. `
    : ''
  const ok = await api.confirm({
    message: `Remover a conta “${p.name}”?`,
    detail: `${reopen}A pasta ${p.dir} não é apagada: o login e as conversas continuam nela.`,
    ok: 'Remover conta'
  })
  if (!ok) return false
  updateSettings({ profiles: settings.profiles.filter((x) => x.id !== p.id) })
  ws.folderProfiles = Object.fromEntries(Object.entries(ws.folderProfiles ?? {}).filter(([, id]) => id !== p.id))
  // As conversas dessa conta não existem em outra: a aba fechada reabre só o shell.
  ws.closedTabs = ws.closedTabs?.map((c) => (c.profileId === p.id ? { ...c, profileId: undefined, sessionId: undefined, claude: undefined } : c))
  quotas.delete(p.id)
  for (const t of tabs) await restartTab(t, DEFAULT_PROFILE_ID)
  save()
  render()
  return true
}

const accountsOptions = (): AccountsOptions => ({
  get: () => settings,
  update: updateSettings,
  home: info.home,
  rules: () => ws.folderProfiles ?? {},
  setRule: setFolderRule,
  login: (p) => {
    closeSettings()
    void newTab({ cwd: info.home, command: 'claude /login', profileId: p.id })
  },
  remove: removeAccount
})

/** Menu do botão de conta, no cabeçalho. */
async function accountMenu(t: TabInfo): Promise<void> {
  const current = profileFor(t)
  const project = projectOf(t)
  const items: ContextMenuItem[] = settings.profiles.map((p) => ({
    id: `account:${p.id}`,
    label: logins[p.id]?.email ? `${p.name} — ${logins[p.id].email}` : p.name,
    checked: p.id === current.id
  }))
  items.push({ type: 'separator' })
  if (project && ws.folderProfiles?.[project.path] !== current.id)
    items.push({ id: 'rule', label: `Usar sempre “${current.name}” em ${project.name}` })
  items.push({ id: 'manage', label: 'Gerenciar contas…' })
  const pick = await api.popupMenu(items)
  if (pick === 'rule' && project) {
    setFolderRule(project.path, current.id)
    toast(`Abas novas em ${project.name} abrem na conta ${current.name}`)
  }
  if (pick === 'manage') showAccounts()
  if (pick?.startsWith('account:')) void switchAccount(t.id, pick.slice('account:'.length))
}

/** Botão com a conta da aba ativa e, se a pasta pede outra, o aviso. */
function accountControls(t: TabInfo): HTMLElement | null {
  if (!multiAccount()) return null
  const current = profileFor(t)
  const expected = ruleProfile(rt.get(t.id)?.cwd ?? t.cwd)
  const email = logins[current.id]?.email
  return h(
    'div',
    { class: 'account-controls' },
    expected && expected.id !== current.id
      ? h(
          'button',
          {
            class: 'account-warning',
            title: `Esta pasta está marcada para a conta ${expected.name}. Clique para reabrir a aba nela.`,
            onclick: () => void switchAccount(t.id, expected.id)
          },
          `Pasta da conta ${expected.name}`
        )
      : null,
    h(
      'button',
      {
        class: 'account-button',
        style: `--account:${current.color}`,
        title: `Conta do Claude desta aba${email ? `: ${email}` : ''} (${isMac() ? '⌘⇧A' : 'Ctrl+Shift+A'} troca)`,
        'aria-haspopup': 'menu',
        onclick: () => void accountMenu(t)
      },
      h('span', { class: 'dot' }),
      current.name,
      icon('chevron', 12)
    )
  )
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
      resumeFromTitle(t.id, raw)
      const title = cleanTitle(raw) || undefined
      if (title === r.title) return
      r.title = title
      queueRender()
    },
    onFocus: () => {
      // Na tela dividida, clicar num dos lados torna aquela aba a ativa.
      if (validSplit() && ws.activeTabId !== t.id) {
        ws.activeTabId = t.id
        save()
        render()
      }
    }
  }, t.profileId)
  v.attach(terminalsEl)
  views.set(t.id, v)
  return v
}

/** A divisão só vale se as duas abas ainda existem. */
function validSplit(): { a: string; b: string } | undefined {
  const s = ws.split
  if (s && s.a !== s.b && tabById(s.a) && tabById(s.b)) return s
  ws.split = undefined
  return undefined
}

/** Mostra a aba ativa sozinha, ou as duas abas da divisão lado a lado. */
function layout(focus = true): void {
  const split = validSplit()
  if (split) {
    viewFor(tabById(split.a)!)
    viewFor(tabById(split.b)!)
  }
  for (const [vid, v] of views) {
    if (split && (vid === split.a || vid === split.b)) {
      v.setSlot(vid === split.a ? 'left' : 'right')
      v.show(focus && vid === ws.activeTabId)
    } else if (!split && vid === ws.activeTabId) {
      v.setSlot('full')
      v.show(focus)
    } else v.hide()
  }
  terminalsEl.classList.toggle('is-split', !!split)
  syncVisible()
}

/** Avisa quais abas aparecem: a saída das outras chega em lotes de 1 s. */
function syncVisible(): void {
  const split = validSplit()
  const shown = split ? [split.a, split.b] : ws.activeTabId ? [ws.activeTabId] : []
  api.setVisible(document.hidden ? [] : shown)
}

function activate(id: string): void {
  const t = tabById(id)
  if (!t) return
  // Com a tela dividida, a aba escolhida entra no lado que estava em foco.
  const split = validSplit()
  if (split && id !== split.a && id !== split.b) {
    if (ws.activeTabId === split.a) split.a = id
    else split.b = id
  }
  ws.activeTabId = id
  viewFor(t)
  layout()
  save()
  render()
  // Logo depois de criado, o shell ainda não entrou na pasta dele: espera um pouco para ler.
  setTimeout(() => void syncTabs(), 400)
}

/**
 * Abre uma aba numa pasta. Sem pasta: a do + do grupo, senão a pasta atual da aba ativa
 * (como no iTerm), senão a pasta pessoal. O grupo é o repositório git dessa pasta.
 */
async function newTab(
  opts: { cwd?: string; projectId?: string; command?: string; customName?: string; activate?: boolean; profileId?: string } = {}
): Promise<TabInfo> {
  const active = activeTab()
  const cwd =
    opts.cwd ??
    ws.projects.find((p) => p.id === opts.projectId)?.path ??
    (active ? (rt.get(active.id)?.cwd ?? active.cwd) : undefined) ??
    info.home
  // Conta: a pedida; senão a da pasta; senão a das abas de onde a nova sai (o grupo do +, ou a aba ativa no ⌘T).
  const siblings = new Set(ws.tabs.filter((x) => x.projectId === opts.projectId).map((x) => profileFor(x).id))
  const inherited = opts.projectId ? (siblings.size === 1 ? [...siblings][0] : undefined) : opts.cwd ? undefined : active?.profileId
  const profileId = storedProfile(profileOf(settings.profiles, opts.profileId ?? ruleProfile(cwd)?.id ?? inherited).id)
  const t: TabInfo = { id: uid(), projectId: '', cwd, customName: opts.customName, profileId }
  await placeTab(t, cwd)
  ws.tabs.push(t)
  if (opts.command) viewFor(t).queueInput(opts.command + '\r')
  if (opts.activate !== false) activate(t.id)
  return t
}

/** ⌘D: divide a tela com uma aba nova na mesma pasta; de novo, volta a uma aba só. */
async function toggleSplit(): Promise<void> {
  if (validSplit()) {
    ws.split = undefined
    layout()
    save()
    render()
    return
  }
  const cur = activeTab()
  if (!cur) return
  const other = await newTab({ cwd: rt.get(cur.id)?.cwd ?? cur.cwd, activate: false, profileId: profileFor(cur).id })
  splitWith(cur.id, other.id)
}

function splitWith(left: string, right: string): void {
  if (left === right) return
  ws.split = { a: left, b: right }
  ws.activeTabId = right
  layout()
  save()
  render()
}

function removeTab(id: string): void {
  const order = orderedTabs()
  const idx = order.findIndex((t) => t.id === id)
  // Fechou um dos lados: o outro lado fica sozinho e ativo.
  const split = validSplit()
  if (split && (split.a === id || split.b === id)) {
    ws.split = undefined
    if (ws.activeTabId === id) ws.activeTabId = split.a === id ? split.b : split.a
  }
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
  layout()
  save()
  render()
  updateBadge()
}

function closeTab(id: string): void {
  rememberClosed(id)
  api.kill(id)
  removeTab(id)
}

const MAX_CLOSED = 20

/** Guarda a aba fechada (pasta, nome e conversa do Claude) para poder reabrir depois. */
function rememberClosed(id: string): void {
  const t = tabById(id)
  if (!t) return
  const r = rt.get(id)
  const claude = isClaude(id)
  const sessionId = claude ? r?.info?.sessionId : undefined
  const entry: ClosedTab = {
    cwd: r?.cwd ?? t.cwd ?? projectOf(t)?.path ?? info.home,
    title: tabLabel(t),
    customName: t.customName,
    profileId: t.profileId,
    sessionId,
    claude: claude && !sessionId ? true : undefined,
    closedAt: Date.now()
  }
  // A mesma conversa fechada de novo não aparece duas vezes.
  const rest = (ws.closedTabs ?? []).filter((c) => !sessionId || c.sessionId !== sessionId)
  ws.closedTabs = [entry, ...rest].slice(0, MAX_CLOSED)
}

/** Reabre na mesma pasta e, se o Claude estava aberto, na mesma conversa. Sai do histórico, como no navegador. */
function reopenClosed(c: ClosedTab): void {
  ws.closedTabs = ws.closedTabs?.filter((x) => x !== c)
  const open = c.sessionId ? ws.tabs.find((t) => rt.get(t.id)?.info?.sessionId === c.sessionId) : undefined
  if (open) return activate(open.id)
  const command = c.sessionId ? `claude --resume ${c.sessionId}` : c.claude ? 'claude --continue' : undefined
  // A conversa só existe na conta em que a aba estava.
  void newTab({ cwd: c.cwd, command, customName: c.customName, profileId: c.profileId ?? DEFAULT_PROFILE_ID })
}

/** ⌘⌥T: as abas fechadas, da mais recente para a mais antiga; Enter reabre a última. */
function openClosedTabs(): void {
  const closed = ws.closedTabs ?? []
  const items: PaletteItem[] = closed.map((c, i) => {
    const claude = !!(c.sessionId || c.claude)
    return {
      id: `closed:${i}:${c.closedAt}`,
      section: 'Abas fechadas',
      title: c.title,
      subtitle: [`fechada ${ago(c.closedAt)}`, tilde(c.cwd), multiAccount() ? profileOf(settings.profiles, c.profileId).name : undefined, claude ? 'reabre a conversa do Claude' : undefined].filter(Boolean).join(' · '),
      icon: claude ? 'claude' : 'shell',
      keywords: `reabrir ${c.sessionId ?? ''}`,
      run: () => reopenClosed(c)
    }
  })
  if (closed.length)
    items.push({
      id: 'closed:clear',
      section: 'Ações',
      title: 'Limpar o histórico de abas fechadas',
      icon: 'close',
      run: () => {
        ws.closedTabs = []
        save()
        activeView()?.focus()
      }
    })
  openPalette(paletteRoot(), {
    placeholder: 'Reabrir aba fechada…',
    items,
    empty: 'Nenhuma aba fechada ainda.',
    onClose: () => activeView()?.focus()
  })
}

const EDITOR = 'editor'

/** ⌘⌥← e ⌘⌥→: passa o foco entre os painéis na tela (os dois lados da divisão e o editor), dando a volta. */
function cyclePane(delta: number): void {
  const split = validSplit()
  const panes = split ? [split.a, split.b] : ws.activeTabId ? [ws.activeTabId] : []
  if (editor.visible && editor.hasFiles) panes.push(EDITOR)
  if (panes.length < 2) return
  const cur = editor.focused ? EDITOR : (ws.activeTabId ?? '')
  const next = panes[(panes.indexOf(cur) + delta + panes.length) % panes.length]
  // No terminal, o foco dispara o onFocus da aba, que a torna a ativa na tela dividida.
  if (next === EDITOR) editor.focus()
  else views.get(next)?.focus()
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


function setStatus(id: string, status: ClaudeStatus | null, background: string[] = []): void {
  const t = tabById(id)
  if (!t) return
  const r = runtime(id)
  const before = r.status
  const hadBackground = !!r.background?.length
  const bgChanged = String(r.background ?? []) !== String(background)
  r.background = background
  // Terminou deixando algo em segundo plano: quando acaba, o Claude acorda e manda outro "terminou".
  if (status === 'done' && before === 'done' && bgChanged) {
    if (hadBackground && !background.length) {
      r.turnEnd = Date.now()
      notify(t, 'done')
    }
    queueRender()
    return
  }
  if ((status ?? undefined) === before) return
  if (status) r.status = status
  else delete r.status
  const now = Date.now()
  if (status === 'working' && before !== 'working' && before !== 'waiting') {
    r.turnStart = now
    r.turnEnd = undefined
  }
  if (status === 'waiting' && before !== 'waiting') r.waitingSince = now
  if (status === 'done' && before !== 'done') r.turnEnd = now
  if (status === 'waiting' || (status === 'done' && !background.length)) notify(t, status)
  queueRender()
  updateBadge()
}

/**
 * Nenhum hook avisa que o pedido de permissão foi aceito: o próximo só vem quando a ferramenta termina,
 * o que pode levar minutos. O título volta a girar na hora, então é ele que tira a aba do "esperando você".
 * A espera curta descarta um título antigo que chega atrasado, junto com o "✳", numa aba escondida.
 */
function resumeFromTitle(id: string, raw: string): void {
  const r = runtime(id)
  clearTimeout(r.resumeTimer)
  if (r.status !== 'waiting' || !titleIsWorking(raw)) return
  r.resumeTimer = window.setTimeout(() => {
    if (rt.get(id)?.status === 'waiting') setStatus(id, 'working')
  }, 300)
}

function notify(t: TabInfo, status: ClaudeStatus): void {
  if (document.hasFocus() && t.id === ws.activeTabId) return
  api.requestAttention()
  const project = projectOf(t)
  const account = multiAccount() ? ` · ${profileFor(t).name}` : ''
  const n = new Notification(`${project?.name ?? ''} · ${tabLabel(t)}${account}`, {
    body: status === 'waiting' ? 'O Claude está esperando você.' : 'O Claude terminou.',
    silent: status === 'done'
  })
  n.onclick = () => {
    api.focusWindow()
    activate(t.id)
  }
}

function setInfo(id: string, info: ClaudeInfo): void {
  const t = tabById(id)
  if (!t) return
  const r = runtime(id)
  const defined = Object.fromEntries(Object.entries(info).filter(([, v]) => v !== undefined)) as ClaudeInfo
  r.info = { ...r.info, ...defined, at: Date.now() }
  if (info.fiveH !== undefined || info.sevenD !== undefined) {
    const key = profileFor(t).id
    const quota = quotas.get(key) ?? {}
    const next = { fiveH: info.fiveH ?? quota.fiveH, sevenD: info.sevenD ?? quota.sevenD }
    if (next.fiveH !== quota.fiveH || next.sevenD !== quota.sevenD) {
      quotas.set(key, next)
      renderQuota()
    }
  }
  // Na barra lateral, o contexto aparece pelo tickTimers; os chips ficam no cabeçalho da aba ativa.
  if (id === ws.activeTabId) queueRender('header')
}

/** 75 s → "1m 15s"; 2 h → "2h 0m". */
function duration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ${s % 60}s`
  return `${Math.floor(m / 60)}h ${m % 60}m`
}

function ago(ms: number): string {
  const min = Math.round((Date.now() - ms) / 60000)
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const hrs = Math.round(min / 60)
  if (hrs < 24) return `há ${hrs} h`
  const days = Math.round(hrs / 24)
  return days === 1 ? 'ontem' : days < 30 ? `há ${days} dias` : new Date(ms).toLocaleDateString('pt-BR')
}

/** Terminou, mas deixou algo rodando: "agente rodando", "2 shells rodando", "3 tarefas rodando". */
function backgroundText(r: Runtime | undefined): string | null {
  const bg = r?.status === 'done' ? (r.background ?? []) : []
  if (!bg.length) return null
  const kind = bg.every((k) => k === bg[0]) ? bg[0] : ''
  const [one, many] = kind === 'subagent' ? ['agente', 'agentes'] : kind === 'shell' ? ['shell', 'shells'] : ['tarefa', 'tarefas']
  return bg.length === 1 ? `${one} rodando` : `${bg.length} ${many} rodando`
}

/** "trabalhando · 1m 12s · 6%": o status com há quanto tempo e o contexto usado. */
function statusText(id: string): string {
  const r = rt.get(id)
  if (!r?.status) return ''
  const now = Date.now()
  const parts = [backgroundText(r) ?? STATUS_TEXT[r.status]]
  if (r.status === 'working' && r.turnStart) parts.push(duration(now - r.turnStart))
  if (r.status === 'waiting' && r.waitingSince) parts.push(duration(now - r.waitingSince))
  if (r.status === 'done' && !r.background?.length && r.turnStart && r.turnEnd) parts.push(duration(r.turnEnd - r.turnStart))
  if (r.info?.ctxPct !== undefined) parts.push(`${Math.round(r.info.ctxPct)}% ctx`)
  return parts.join(' · ')
}

/** Atualiza só os textos dos cronômetros, sem redesenhar a barra lateral. */
function tickTimers(): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-status-of]')) {
    const text = statusText(el.dataset.statusOf!)
    if (text && el.textContent !== text) el.textContent = text
  }
}

/** ⌘J: a próxima aba esperando você (depois da atual, dando a volta); sem nenhuma, a próxima que terminou. */
function nextWaiting(): void {
  const order = orderedTabs()
  const idx = order.findIndex((t) => t.id === ws.activeTabId)
  const rotated = [...order.slice(idx + 1), ...order.slice(0, idx + 1)]
  const pick =
    rotated.find((t) => rt.get(t.id)?.status === 'waiting') ??
    rotated.find((t) => rt.get(t.id)?.status === 'done' && t.id !== ws.activeTabId)
  if (pick) activate(pick.id)
  else toast('Nenhuma sessão esperando você')
}

let toastTimer = 0
function toast(text: string): void {
  const el = $('toast')
  el.textContent = text
  el.hidden = false
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => (el.hidden = true), Math.max(1800, text.length * 60))
}

// ---------- atualização ----------

const showUpdate = () => openUpdate($('settings-root'), () => activeView()?.focus())

/** Procura uma versão nova e mostra o que mudou; sem nenhuma, devolve o que dizer. */
async function lookForUpdate(): Promise<string | null> {
  const text = await checkForUpdate()
  if (text) return text
  closeSettings()
  showUpdate()
  return null
}

// ---------- paleta de comandos ----------

const paletteRoot = () => $('settings-root')

function openMainPalette(): void {
  const mac = isMac()
  const k = (macKey: string, linuxKey: string) => (mac ? macKey : linuxKey)
  const items: PaletteItem[] = []

  for (const t of orderedTabs()) {
    const p = projectOf(t)
    const r = rt.get(t.id)
    items.push({
      id: `tab:${t.id}`,
      section: 'Abas',
      title: tabLabel(t),
      subtitle: [p?.name, multiAccount() ? profileFor(t).name : undefined, statusText(t.id) || (r?.cwd ? tilde(r.cwd) : undefined)].filter(Boolean).join(' · '),
      icon: isClaude(t.id) ? 'claude' : 'shell',
      hint: t.id === ws.activeTabId ? 'atual' : undefined,
      run: () => activate(t.id)
    })
  }

  const split = !!validSplit()
  const actions: [string, PaletteItem['icon'], string | undefined, () => void, string?][] = [
    ['Nova aba', 'plus', k('⌘T', 'Ctrl+Shift+T'), () => void newTab()],
    ['Nova sessão do Claude', 'claude', undefined, () => void newTab({ command: 'claude' }), 'claude code iniciar'],
    ['Retomar sessão do Claude…', 'history', k('⌘⇧T', 'Ctrl+Shift+Alt+T'), () => openResume(), 'resume conversa antiga'],
    ['Reabrir aba fechada…', 'history', k('⌘⌥T', ''), openClosedTabs, 'histórico abas fechadas desfazer'],
    ['Ir para a próxima sessão esperando você', 'jump', k('⌘J', 'Ctrl+Shift+J'), nextWaiting],
    [split ? 'Juntar a tela (uma aba só)' : 'Dividir tela', 'split', k('⌘D', 'Ctrl+Shift+D'), () => void toggleSplit()],
    ['Focar o painel à esquerda', 'jump', k('⌘⌥←', 'Ctrl+Alt+←'), () => cyclePane(-1), 'painel anterior foco editor terminal'],
    ['Focar o painel à direita', 'jump', k('⌘⌥→', 'Ctrl+Alt+→'), () => cyclePane(1), 'próximo painel foco editor terminal'],
    [ws.sidebarHidden ? 'Mostrar a barra lateral' : 'Esconder a barra lateral', 'sidebar', k('⌘B', 'Ctrl+Shift+B'), toggleSidebar, 'recolher menu lateral abas'],
    [editor.visible ? 'Esconder o editor' : 'Mostrar o editor', 'editor', k('⌘E', 'Ctrl+Shift+E'), () => editor.toggle()],
    ['Abrir pasta numa aba nova…', 'folder', k('⌘⇧O', 'Ctrl+Shift+O'), () => void openFolder()],
    ['Renomear aba', 'command', k('⌘⇧R', 'Ctrl+Shift+R'), () => ws.activeTabId && startRename('tab', ws.activeTabId)],
    ['Buscar no terminal', 'search', k('⌘F', 'Ctrl+Shift+F'), () => activeView()?.search.open(), 'procurar find pesquisar texto'],
    ['Limpar terminal', 'command', k('⌘⇧K', 'Ctrl+Shift+K'), () => activeView()?.clear()],
    ['Tema escuro', 'theme', undefined, () => updateSettings({ theme: 'dark' }), 'aparência dark'],
    ['Tema claro', 'theme', undefined, () => updateSettings({ theme: 'light' }), 'aparência light'],
    ['Tema do sistema', 'theme', undefined, () => updateSettings({ theme: 'system' }), 'aparência automático'],
    updateState().version
      ? [`Atualizar para a versão ${updateState().version}…`, 'download', undefined, showUpdate, 'atualização nova update o que mudou']
      : ['Procurar atualizações', 'download', undefined, () => void lookForUpdate().then((text) => text && toast(text)), 'versão nova update'],
    ['Configurações', 'gear', k('⌘,', 'Ctrl+,'), toggleSettings, 'preferências opacidade desfoque fonte'],
    ['Fechar aba', 'close', k('⌘W', 'Ctrl+Shift+W'), () => ws.activeTabId && void requestCloseTab(ws.activeTabId)]
  ]
  const current = activeTab()
  if (multiAccount())
    for (const p of settings.profiles) {
      actions.push([`Nova sessão do Claude na conta ${p.name}`, 'claude', undefined, () => void newTab({ command: 'claude', profileId: p.id }), 'login perfil'])
      if (current && profileFor(current).id !== p.id)
        actions.push([`Mudar esta aba para a conta ${p.name}`, 'account', undefined, () => void switchAccount(current.id, p.id), 'trocar login perfil'])
    }
  actions.push(['Contas do Claude…', 'account', undefined, showAccounts, 'login perfil pessoal corporativo trabalho'])

  for (const [title, ic, hint, run, keywords] of actions)
    items.push({ id: `act:${title}`, section: 'Ações', title, icon: ic, hint: hint || undefined, run, keywords })

  for (const p of ws.projects) {
    const first = ws.tabs.find((t) => t.projectId === p.id)
    if (!first) continue
    const branch = projectBranch.get(p.id)
    items.push({
      id: `group:${p.id}`,
      section: 'Grupos',
      title: p.name,
      subtitle: [tilde(p.path), branch].filter(Boolean).join(' · '),
      icon: 'folder',
      run: () => activate(first.id)
    })
  }

  openPalette(paletteRoot(), { placeholder: 'Buscar aba, grupo ou ação…', items, onClose: () => activeView()?.focus() })
}

/** Lista as conversas antigas do Claude na pasta da aba (ou do grupo) para reabrir com um clique. */
function openResume(dirs?: string[], label?: string): void {
  const t = activeTab()
  const p = t ? projectOf(t) : undefined
  const cwd = t ? (rt.get(t.id)?.cwd ?? t.cwd) : undefined
  const where = label ?? p?.name ?? 'esta pasta'
  const openBySession = new Map<string, string>()
  for (const x of ws.tabs) {
    const sid = rt.get(x.id)?.info?.sessionId
    if (sid) openBySession.set(sid, x.id)
  }
  const items = api.claudeSessions(dirs ?? [p?.path ?? '', cwd ?? ''].filter(Boolean)).then((list) =>
    list.map(
      (s): PaletteItem => ({
        id: `session:${s.id}`,
        section: `Conversas em ${where}`,
        title: s.title,
        subtitle: [multiAccount() ? profileOf(settings.profiles, s.profileId).name : undefined, ago(s.mtime), s.branch, s.cwd !== p?.path ? tilde(s.cwd) : undefined].filter(Boolean).join(' · '),
        icon: 'history',
        hint: openBySession.has(s.id) ? 'aberta' : undefined,
        keywords: s.id,
        run: () => {
          const open = openBySession.get(s.id)
          if (open) activate(open)
          else void newTab({ cwd: s.cwd, command: `claude --resume ${s.id}`, profileId: s.profileId })
        }
      })
    )
  )
  openPalette(paletteRoot(), {
    placeholder: `Retomar conversa do Claude em ${where}…`,
    items,
    empty: 'Nenhuma conversa do Claude nesta pasta ainda.',
    onClose: () => activeView()?.focus()
  })
}

function updateBadge(): void {
  const waiting = ws.tabs.filter((t) => rt.get(t.id)?.status === 'waiting').length
  api.setBadge(waiting ? String(waiting) : '')
}

// ---------- render ----------

function queueRender(part: 'all' | 'header' = 'all'): void {
  if (!queued)
    requestAnimationFrame(() => {
      const p = queued
      queued = null
      if (p === 'all') render()
      else renderHeader()
    })
  if (queued !== 'all') queued = part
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
    updateCard,
    h(
      'div',
      { class: 'sidebar-foot' },
      h('button', { class: 'ib', onclick: () => void openFolder() }, icon('folder', 15), 'Abrir pasta'),
      h('span', { class: 'grow' }),
      quotaEl,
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
  // O campo de renomear fica na barra lateral: se ela está recolhida, aparece.
  if (ws.sidebarHidden) toggleSidebar()
  renaming = { kind, id }
  renderSidebar(true)
}

function renderSidebar(force = false): void {
  // Não redesenha no meio de uma renomeação ou de um arraste, senão o campo perde o foco ou o arraste se perde.
  if ((renaming || dragging) && !force) {
    pendingSidebar = true
    return
  }
  pendingSidebar = false
  renderQuota()
  const order = orderedTabs()
  const keyOf = new Map(order.slice(0, 9).map((t, i) => [t.id, i + 1]))
  const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const matches = (s: string) => !filter || fold(s).includes(fold(filter))

  const groups = ws.projects
    .map((p) => {
      const tabs = ws.tabs.filter((t) => t.projectId === p.id)
      const shown = matches(p.name) ? tabs : tabs.filter((t) => matches(tabLabel(t)))
      if (filter && !shown.length && !matches(p.name)) return null
      const branch = projectBranch.get(p.id)
      // Com várias abas no grupo, a branch ao lado do nome parece ser de uma delas: fica só no título (e no cabeçalho da aba).
      const showBranch = !!branch && tabs.length === 1
      const isRenaming = renaming?.kind === 'project' && renaming.id === p.id
      // Grupo todo numa conta: uma etiqueta no título. Misturado: uma em cada aba.
      const accounts = new Set(tabs.map((t) => profileFor(t).id))
      const groupAccount = multiAccount() && accounts.size === 1 ? profileFor(tabs[0]) : undefined

      const section: HTMLElement = h(
        'section',
        {
          class: `project${p.collapsed && !filter ? ' collapsed' : ''}`,
          'aria-label': p.name,
          ...dropTarget('group', p.id, () => section)
        },
        h(
          'div',
          {
            class: 'project-head',
            draggable: true,
            ondragstart: (e: DragEvent) => startDrag(e, 'group', p.id),
            ondragend: endDrag,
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
              title: [tilde(p.path), branch].filter(Boolean).join(' · '),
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
            showBranch ? h('span', { class: 'project-branch mono' }, branch) : null,
            groupAccount ? accountTag(groupAccount) : null
          ),
          h(
            'button',
            { class: 'ib small', 'aria-label': `Nova aba em ${p.name}`, title: 'Nova aba', onclick: () => void newTab({ projectId: p.id }) },
            icon('plus', 14)
          )
        ),
        h('div', { class: 'tabs' }, ...shown.map((t) => tabRow(t, keyOf.get(t.id), multiAccount() && !groupAccount)))
      )
      return section
    })
    .filter(Boolean) as HTMLElement[]

  projectsEl.replaceChildren(
    ...(groups.length
      ? groups
      : [h('div', { class: 'empty-projects' }, filter ? 'Nada encontrado.' : 'Nenhum projeto ainda. Abra uma pasta para começar.')])
  )
  requestAnimationFrame(setupMarquees)
}

/** Aba ativa (e nome) cujo letreiro está rolando, e desde quando. */
let rolling = { key: '', at: 0 }
/** Passadas do letreiro na aba ativa (2 = vai e volta). Animar sem parar redesenha a janela inteira a cada quadro. */
const ROLLS = 2

/**
 * Nome maior que a aba rola de um lado para o outro: na aba ativa, algumas vezes depois de ela ficar
 * ativa (ou trocar de nome); sob o mouse, sem parar. A fase vem do relógio, então redesenhar a barra
 * lateral não reinicia o movimento.
 */
function setupMarquees(): void {
  const now = performance.now()
  for (const box of projectsEl.querySelectorAll<HTMLElement>('.tab-name')) {
    const inner = box.firstElementChild as HTMLElement | null
    if (!inner) continue
    const overflow = inner.scrollWidth - box.clientWidth
    box.classList.toggle('overflowing', overflow > 2)
    if (overflow <= 2) continue
    const seconds = 2.5 + overflow / 28
    let elapsed = (now / 1000) % (seconds * 2)
    if (box.closest('.tab.active')) {
      const key = `${ws.activeTabId}|${inner.textContent}`
      if (rolling.key !== key) rolling = { key, at: now }
      elapsed = (now - rolling.at) / 1000
      if (elapsed < seconds * ROLLS) {
        box.classList.add('rolling')
        inner.addEventListener('animationend', () => box.classList.remove('rolling'), { once: true })
      }
    }
    inner.style.setProperty('--shift', `${-overflow - 4}px`)
    inner.style.animationDuration = `${seconds}s`
    inner.style.animationDelay = `${-elapsed}s`
  }
}

function tabRow(t: TabInfo, key?: number, showAccount = false): HTMLElement {
  const r = rt.get(t.id)
  const active = t.id === ws.activeTabId
  const claude = isClaude(t.id)
  const label = tabLabel(t)
  const isRenaming = renaming?.kind === 'tab' && renaming.id === t.id

  const timer = h('span', { 'data-status-of': t.id }, statusText(t.id))
  let sub: HTMLElement
  if (r?.status === 'working') sub = h('span', { class: 'tab-sub working' }, h('span', { class: 'spin', style: 'display:inline-flex' }, icon('spinner', 11)), timer)
  else if (r?.status === 'waiting') sub = h('span', { class: 'tab-sub waiting' }, h('span', { class: 'dot' }), timer)
  else if (backgroundText(r)) sub = h('span', { class: 'tab-sub working' }, h('span', { class: 'spin', style: 'display:inline-flex' }, icon('spinner', 11)), timer)
  else if (r?.status === 'done') sub = h('span', { class: 'tab-sub done' }, icon('check', 11), timer)
  else sub = h('span', { class: 'tab-sub mono' }, r?.cwd ? tilde(r.cwd) : tilde(t.cwd ?? projectOf(t)?.path ?? ''))

  const split = validSplit()
  const inSplit = !!split && (split.a === t.id || split.b === t.id)
  const row: HTMLElement = h(
    'div',
    {
      class: `tab${active ? ' active' : ''}${inSplit && !active ? ' paired' : ''}${multiAccount() ? ' has-account' : ''}`,
      style: multiAccount() ? `--account:${profileFor(t).color}` : undefined,
      draggable: !isRenaming,
      ondragstart: (e: DragEvent) => startDrag(e, 'tab', t.id),
      ondragend: endDrag,
      ...dropTarget('tab', t.id, () => row),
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
      showAccount ? accountInitial(profileFor(t)) : null,
      inSplit ? h('span', { class: 'tab-split', title: 'Na tela dividida' }, icon('split', 12)) : null,
      key ? h('span', { class: 'tab-key mono' }, isMac() ? `⌘${key}` : `Alt+${key}`) : null
    ),
    h('button', { class: 'ib small tab-close', 'aria-label': `Fechar ${label}`, title: 'Fechar aba', onclick: () => void requestCloseTab(t.id) }, icon('close', 13))
  )
  return row
}

// ---------- arrastar para mudar a ordem ----------

function startDrag(e: DragEvent, kind: 'tab' | 'group', id: string): void {
  e.stopPropagation()
  dragging = { kind, id }
  e.dataTransfer?.setData(`text/baton-${kind}`, id)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}

function endDrag(): void {
  dragging = null
  for (const el of document.querySelectorAll('.drop-before, .drop-after')) el.classList.remove('drop-before', 'drop-after')
  if (pendingSidebar) renderSidebar()
}

/** Abas só trocam de lugar dentro do próprio grupo (o grupo é decidido pela pasta). */
function dropTarget(kind: 'tab' | 'group', id: string, el: () => HTMLElement): Record<string, (e: DragEvent) => void> {
  const accepts = () => {
    if (!dragging || dragging.kind !== kind || dragging.id === id) return false
    if (kind === 'tab') return tabById(dragging.id)?.projectId === tabById(id)?.projectId
    return true
  }
  const after = (e: DragEvent) => {
    const r = el().getBoundingClientRect()
    return e.clientY > r.top + r.height / 2
  }
  return {
    ondragover: (e) => {
      if (!accepts()) return
      e.preventDefault()
      e.stopPropagation()
      const a = after(e)
      el().classList.toggle('drop-after', a)
      el().classList.toggle('drop-before', !a)
    },
    ondragleave: () => el().classList.remove('drop-before', 'drop-after'),
    ondrop: (e) => {
      if (!accepts() || !dragging) return
      e.preventDefault()
      e.stopPropagation()
      const list: { id: string }[] = kind === 'tab' ? ws.tabs : ws.projects
      const from = list.findIndex((x) => x.id === dragging!.id)
      const [moved] = list.splice(from, 1)
      const to = list.findIndex((x) => x.id === id) + (after(e) ? 1 : 0)
      list.splice(to, 0, moved)
      dragging = null
      save()
      endDrag()
      render()
    }
  }
}

function renderQuota(): void {
  const parts: HTMLElement[] = []
  const meter = (label: string, pct: number) =>
    h(
      'span',
      { class: `meter${pct >= 90 ? ' danger' : pct >= 70 ? ' warn' : ''}` },
      `${label} `,
      h('span', { class: 'meter-bar' }, h('span', { style: `width:${Math.min(100, pct)}%` })),
      ` ${Math.round(pct)}%`
    )
  // As cotas são as da conta da aba ativa.
  const account = profileFor(activeTab())
  const quota = quotas.get(account.id) ?? {}
  if (quota.fiveH !== undefined) parts.push(meter('5h', quota.fiveH))
  if (quota.sevenD !== undefined) parts.push(meter('7d', quota.sevenD))
  // Um ponto na cor da conta, para saber de quem são as cotas.
  if (multiAccount()) parts[0]?.prepend(h('span', { class: 'dot', style: `color:${account.color}` }))
  quotaEl.title = `Cotas da conta ${multiAccount() ? account.name : 'do Claude'}: janela de 5 horas e de 7 dias`
  quotaEl.replaceChildren(...parts)
}

function renderHeader(): void {
  const t = activeTab()
  const split = !!validSplit()
  const sidebarKey = isMac() ? '⌘B' : 'Ctrl+Shift+B'
  const actions = h(
    'div',
    { class: 'header-actions' },
    h(
      'button',
      {
        class: `ib${ws.sidebarHidden ? '' : ' on'}`,
        'aria-label': 'Mostrar ou esconder a barra lateral',
        title: `${ws.sidebarHidden ? 'Mostrar' : 'Esconder'} a barra lateral (${sidebarKey})`,
        'aria-pressed': String(!ws.sidebarHidden),
        onclick: toggleSidebar
      },
      icon('sidebar', 16)
    ),
    h(
      'button',
      {
        class: `ib${split ? ' on' : ''}`,
        'aria-label': split ? 'Juntar a tela' : 'Dividir tela',
        title: `${split ? 'Juntar a tela' : 'Dividir tela'} (${isMac() ? '⌘D' : 'Ctrl+Shift+D'})`,
        'aria-pressed': String(split),
        onclick: () => void toggleSplit()
      },
      icon('split', 16)
    ),
    h(
      'button',
      { class: 'ib', 'aria-label': 'Paleta de comandos', title: `Paleta de comandos (${isMac() ? '⌘K' : 'Ctrl+Shift+P'})`, onclick: openMainPalette },
      icon('command', 15)
    ),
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
  const background = backgroundText(r)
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
        r?.status ? h('span', { class: `pill ${background ? 'working' : r.status}` }, background ?? STATUS_TEXT[r.status]) : null
      ),
      h('div', { class: 'header-meta mono' }, meta)
    ),
    claudeChips(r) ?? "",
    accountControls(t) ?? "",
    actions
  )
  document.title = `${project?.name ?? 'Baton'} — ${tabLabel(t)}`
}

/** Modelo · effort, contexto e há quanto tempo a sessão existe, da barra de status do Claude. */
function claudeChips(r: Runtime | undefined): HTMLElement | null {
  const i = r?.info
  if (!i || (!i.model && i.ctxPct === undefined)) return null
  const chips: HTMLElement[] = []
  if (i.model) chips.push(h('span', { class: 'chip', title: 'Modelo e effort' }, [i.model, i.effort].filter(Boolean).join(' · ')))
  if (i.ctxPct !== undefined) {
    const pct = i.ctxPct
    const tokens = i.ctxTokens ? ` (${i.ctxTokens >= 1000 ? (i.ctxTokens / 1000).toFixed(1) + 'k' : i.ctxTokens})` : ''
    chips.push(
      h(
        'span',
        { class: `chip meter${pct >= 90 ? ' danger' : pct >= 70 ? ' warn' : ''}`, title: 'Contexto usado' },
        'ctx ',
        h('span', { class: 'meter-bar' }, h('span', { style: `width:${Math.min(100, pct)}%` })),
        ` ${Math.round(pct)}%${tokens}`
      )
    )
  }
  if (i.durationMs) chips.push(h('span', { class: 'chip', title: 'Duração da sessão' }, `sessão ${duration(i.durationMs)}`))
  return h('div', { class: 'chips' }, ...chips)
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
    { id: 'duplicate', label: 'Nova aba na mesma pasta' },
    { id: 'split', label: 'Abrir ao lado da aba atual' },
    ...(t.customName ? [{ id: 'auto', label: 'Voltar ao nome automático' }] : []),
    ...(multiAccount()
      ? [{ label: 'Conta do Claude', submenu: settings.profiles.map((p) => ({ id: `account:${p.id}`, label: p.name, checked: p.id === profileFor(t).id })) }]
      : []),
    { type: 'separator' },
    { id: 'close', label: 'Fechar aba' }
  ])
  if (pick?.startsWith('account:')) void switchAccount(t.id, pick.slice('account:'.length))
  if (pick === 'rename') startRename('tab', t.id)
  if (pick === 'duplicate') void newTab({ cwd: rt.get(t.id)?.cwd ?? t.cwd, profileId: profileFor(t).id })
  if (pick === 'split' && ws.activeTabId && ws.activeTabId !== t.id) splitWith(ws.activeTabId, t.id)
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
    { id: 'claude', label: 'Nova sessão do Claude aqui' },
    { id: 'resume', label: 'Retomar sessão do Claude aqui…' },
    { type: 'separator' },
    ...(multiAccount()
      ? [
          {
            label: 'Conta desta pasta',
            submenu: [
              { id: 'rule:', label: 'Sem conta fixa', checked: !ws.folderProfiles?.[p.path] },
              ...settings.profiles.map((a) => ({ id: `rule:${a.id}`, label: a.name, checked: ws.folderProfiles?.[p.path] === a.id }))
            ]
          }
        ]
      : []),
    { id: 'rename', label: 'Renomear grupo' },
    { id: 'reveal', label: isMac() ? 'Mostrar no Finder' : 'Mostrar na pasta' },
    { type: 'separator' },
    { id: 'close', label: 'Fechar todas as abas' }
  ])
  if (pick?.startsWith('rule:')) setFolderRule(p.path, pick.slice('rule:'.length) || null)
  if (pick === 'new') void newTab({ projectId: p.id })
  if (pick === 'claude') void newTab({ projectId: p.id, command: 'claude' })
  if (pick === 'resume') openResume([p.path], p.name)
  if (pick === 'rename') startRename('project', p.id)
  if (pick === 'reveal') void api.reveal(p.path)
  if (pick === 'close') void closeGroup(p)
}

// ---------- configurações ----------

function applySettings(): void {
  document.documentElement.style.setProperty('--a', String(settings.opacity))
  applyBackground()
  for (const v of views.values()) v.applySettings(settings)
}

/** A cor escolhida vale só no tema escuro; no claro, fica a do CSS. */
function applyBackground(): void {
  const hex = !isLightTheme() && /^#[0-9a-f]{6}$/i.test(settings.backgroundColor) ? settings.backgroundColor : null
  const style = document.documentElement.style
  if (!hex) style.removeProperty('--bg')
  else style.setProperty('--bg', [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' '))
}

function updateSettings(patch: Partial<Settings>): void {
  settings = { ...settings, ...patch }
  void api.setSettings(settings)
  applySettings()
  if (patch.profiles) {
    render()
    void refreshLogins()
  }
}

function applySidebar(): void {
  $('app').classList.toggle('sidebar-hidden', !!ws.sidebarHidden)
}

function toggleSidebar(): void {
  ws.sidebarHidden = !ws.sidebarHidden
  // Recolher com o foco na busca deixaria o teclado preso num campo invisível.
  if (ws.sidebarHidden && sidebarEl.contains(document.activeElement)) activeView()?.focus()
  applySidebar()
  save()
  renderHeader()
}

function toggleSettings(): void {
  if (isSettingsOpen()) {
    closeSettings()
    activeView()?.focus()
    return
  }
  openSettings($('settings-root'), { info, get: () => settings, update: updateSettings, accounts: accountsOptions(), checkUpdate: lookForUpdate })
}

function showAccounts(): void {
  closeSettings()
  openSettings($('settings-root'), { info, get: () => settings, update: updateSettings, accounts: accountsOptions(), checkUpdate: lookForUpdate, showAccounts: true })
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
  if (updateOpen()) closeUpdate()
  if (paletteOpen()) {
    closePalette()
    if (cmd === 'palette') return activeView()?.focus()
  }
  switch (cmd) {
    case 'palette':
      return openMainPalette()
    case 'next-waiting':
      return nextWaiting()
    case 'split':
      return void toggleSplit()
    case 'resume':
      return openResume()
    case 'closed-tabs':
      return openClosedTabs()
    case 'check-update':
      return void lookForUpdate().then((text) => text && toast(text))
    case 'switch-account':
      return cycleAccount()
    case 'focus-next-pane':
      return cyclePane(1)
    case 'focus-prev-pane':
      return cyclePane(-1)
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
    case 'toggle-sidebar':
      return toggleSidebar()
    case 'toggle-editor':
      editor.toggle()
      if (!editor.visible) activeView()?.focus()
      return
    case 'clear':
      return activeView()?.clear()
    case 'find':
      if (editor.focused) return editor.runAction('actions.find')
      return activeView()?.search.open()
    case 'find-next':
      if (editor.focused) return editor.runAction('editor.action.nextMatchFindAction')
      return activeView()?.search.next()
    case 'find-prev':
      if (editor.focused) return editor.runAction('editor.action.previousMatchFindAction')
      return activeView()?.search.previous()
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
    // Uma aba da barra lateral solta no terminal abre ao lado da atual (no lado em que caiu).
    const tabId = e.dataTransfer?.getData('text/baton-tab')
    if (tabId && ws.activeTabId && tabId !== ws.activeTabId) {
      const r = terminalsEl.getBoundingClientRect()
      const left = e.clientX < r.left + r.width / 2
      dragging = null
      endDrag()
      if (left) splitWith(tabId, ws.activeTabId)
      else splitWith(ws.activeTabId, tabId)
      return
    }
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
  setupUpdates(info, showUpdate, toast)
  applySidebar()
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
  api.onClaudeInfo(setInfo)
  setInterval(tickTimers, 1000)
  // O tema (escuro, claro ou do sistema) é aplicado pelo processo principal; aqui só seguimos o resultado.
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
    const light = isLightTheme()
    applyBackground()
    for (const v of views.values()) v.setTheme(light)
    editor.setTheme(light)
  })
  api.onSettingsChanged((s) => (settings = s))
  api.onMenu(handleMenu)
  // ⌘⌥← e ⌘⌥→ (Ctrl+Alt no Linux): a janela trata antes do terminal e do editor, sem depender do menu.
  // Nem o shell nem o Monaco usam essa combinação (o Monaco só com Shift junto).
  window.addEventListener(
    'keydown',
    (e) => {
      const mod = isMac() ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
      const delta = e.code === 'ArrowRight' ? 1 : e.code === 'ArrowLeft' ? -1 : 0
      if (!mod || !e.altKey || e.shiftKey || !delta) return
      e.preventDefault()
      e.stopPropagation()
      handleMenu(delta > 0 ? 'focus-next-pane' : 'focus-prev-pane')
    },
    true
  )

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

  // Com a janela minimizada ou coberta, não lê pastas nem branches; volta a ler ao reaparecer.
  setInterval(() => {
    if (!document.hidden) void syncTabs()
  }, 2500)
  document.addEventListener('visibilitychange', () => {
    syncVisible()
    if (!document.hidden) void syncTabs()
  })

  // No app instalado, o editor (~80 MB) só carrega ao abrir o primeiro arquivo. Rodando do código,
  // carrega logo, para uma compilação nova não quebrar o editor de uma janela já aberta.
  if (!info.packaged) requestIdleCallback(() => void loadMonaco().catch(() => {}), { timeout: 3000 })

  // Com o Baton em segundo plano, spinner e letreiro param de girar (o cronômetro segue normal).
  const syncFocus = () => document.body.classList.toggle('unfocused', !document.hasFocus())
  window.addEventListener('focus', syncFocus)
  window.addEventListener('blur', syncFocus)
  syncFocus()
  window.addEventListener('focus', () => void refreshLogins())
  void refreshLogins()
}

void init()
