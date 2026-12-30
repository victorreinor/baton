export type ThemeName = 'dark' | 'light' | 'system'


/** Uma conta do Claude: cada uma tem a própria pasta de configuração (login, histórico, CLAUDE.md). */
export interface Profile {
  id: string
  name: string
  /** Cor que identifica a conta nas abas, em hex. */
  color: string
  /** Pasta do CLAUDE_CONFIG_DIR ("~/..." vale). Vazia só na conta padrão, que usa ~/.claude. */
  dir: string
}

/** Quem está logado numa conta, lido do .claude.json dela. Sem e-mail: ninguém. */
export interface ProfileAccount {
  email?: string
  organization?: string
}

export interface Settings {
  theme: ThemeName
  /** Opacidade do fundo da janela, de 0.3 a 1. O texto fica sempre opaco. */
  opacity: number
  /** Desfoque do que está atrás da janela, de 0 a 100 (macOS). */
  blurAmount: number
  /** Cor do fundo no tema escuro, em hex. Vazio = a do tema. */
  backgroundColor: string
  fontFamily: string
  fontSize: number
  lineHeight: number
  cursorBlink: boolean
  cursorStyle: 'block' | 'bar' | 'underline'
  scrollback: number
  /** Vazio = o shell padrão do usuário ($SHELL). */
  shell: string
  /** Perguntar antes de fechar uma aba (⌘W, botão ×). */
  confirmCloseTab: boolean
  /** Perguntar antes de sair do app (⌘Q, botão vermelho da janela). */
  confirmQuit: boolean
  /** Contas do Claude. A primeira é sempre a padrão. */
  profiles: Profile[]
  /** Ao trocar a conta de uma aba com o Claude aberto, reabrir na mesma conversa. */
  carryConversation: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  opacity: 0.9,
  blurAmount: 20,
  backgroundColor: '',
  fontFamily: '"FiraCode Nerd Font", "JetBrains Mono", "MesloLGS NF", Menlo, "DejaVu Sans Mono", monospace',
  fontSize: 13,
  lineHeight: 1.25,
  cursorBlink: true,
  cursorStyle: 'block',
  scrollback: 10000,
  shell: '',
  confirmCloseTab: true,
  confirmQuit: true,
  carryConversation: true,
  profiles: [{ id: 'default', name: 'Principal', color: '#6ea8fe', dir: '' }]
}

export interface ConfirmRequest {
  message: string
  detail?: string
  ok: string
  /** Mostra "Não perguntar de novo"; marcado, desliga essa configuração. */
  dontAsk?: 'confirmCloseTab' | 'confirmQuit'
}

export interface Project {
  id: string
  name: string
  path: string
  collapsed?: boolean
}

export interface TabInfo {
  id: string
  /** Grupo da barra lateral: o repositório git (ou a pasta) em que a aba está. */
  projectId: string
  /** Última pasta conhecida do shell; é onde a aba reabre. */
  cwd?: string
  /** Nome dado pelo usuário. Sem ele, a aba mostra o processo em primeiro plano. */
  customName?: string
  /** Conta do Claude com que o shell da aba foi aberto. Sem ela, a padrão. */
  profileId?: string
}

export interface Workspace {
  projects: Project[]
  tabs: TabInfo[]
  activeTabId?: string
  editorWidth?: number
  /** Barra lateral recolhida (⌘B). */
  sidebarHidden?: boolean
  /** Duas abas lado a lado: a da esquerda e a da direita. */
  split?: { a: string; b: string }
  /** Abas fechadas, da mais recente para a mais antiga, para reabrir. */
  closedTabs?: ClosedTab[]
  /** Pasta → conta usada nas abas abertas nela e nas pastas abaixo dela. */
  folderProfiles?: Record<string, string>
}

/** Uma aba fechada: a pasta, o nome e a conversa do Claude que estava aberta nela. */
export interface ClosedTab {
  cwd: string
  title: string
  customName?: string
  profileId?: string
  /** Conversa do Claude da aba: reabre com `claude --resume`. */
  sessionId?: string
  /** O Claude rodava na aba, mas a conversa não era conhecida (integração desligada): reabre com `claude --continue`. */
  claude?: boolean
  closedAt: number
}

/** O que a barra de status do Claude Code sabe da sessão de uma aba. */
export interface ClaudeInfo {
  sessionId?: string
  model?: string
  effort?: string
  ctxPct?: number
  ctxTokens?: number
  fiveH?: number
  sevenD?: number
  durationMs?: number
  at?: number
}

/** Uma conversa antiga do Claude Code, para retomar. */
export interface ClaudeSession {
  id: string
  title: string
  cwd: string
  branch?: string
  mtime: number
  /** Conta em que a conversa está guardada. */
  profileId: string
}

export type IntegrationState = 'on' | 'off' | 'partial'

export type ClaudeStatus = 'working' | 'waiting' | 'done'

export interface PlatformInfo {
  platform: NodeJS.Platform
  home: string
  defaultShell: string
  /** App instalado (empacotado): os arquivos dele não mudam com uma compilação nova. */
  packaged: boolean
  /** Versão do package.json (a mesma do "Sobre o Baton"). */
  version: string
}

export interface GitInfo {
  /** Raiz do repositório, ou null fora de um. */
  root: string | null
  branch: string | null
}

export interface ResolvedPath {
  path: string
  line?: number
  column?: number
  /** É uma pasta: clicar abre no Finder (ou no gerenciador de arquivos), não no editor. */
  dir?: boolean
}

export interface OpenedFile {
  path: string
  /** text: abre no editor; image: mostra no painel (content é um data URL); external: já foi aberto no app padrão. */
  kind: 'text' | 'image' | 'external'
  content: string
}

export interface ContextMenuItem {
  id?: string
  label?: string
  type?: 'separator'
  enabled?: boolean
  /** Item de escolha única: marcado ou não. */
  checked?: boolean
  submenu?: ContextMenuItem[]
}

/** O que mudou numa versão: o texto do release no GitHub, em markdown. */
export interface ReleaseNotes {
  version: string
  date: string
  notes: string
}

export interface UpdateState {
  status: 'idle' | 'checking' | 'available' | 'downloading' | 'ready'
  /** Versão mais nova que a instalada, se houver. */
  version?: string
  /** Página do release. */
  url?: string
  /** Todas as versões depois da instalada, da mais nova para a mais antiga. */
  releases: ReleaseNotes[]
  /** Dá para baixar e trocar o app por aqui; senão, só abrindo a página do release. */
  canInstall?: boolean
  /** Download, de 0 a 100. */
  progress?: number
  error?: string
  checkedAt?: number
  /** O app acabou de ser atualizado para esta versão. */
  installed?: string
}

export type MenuCommand =
  | 'new-tab'
  | 'close-tab'
  | 'next-tab'
  | 'prev-tab'
  | 'rename-tab'
  | 'new-project'
  | 'settings'
  | 'toggle-editor'
  | 'toggle-sidebar'
  | 'clear'
  | 'find'
  | 'find-next'
  | 'find-prev'
  | 'font-bigger'
  | 'font-smaller'
  | 'font-reset'
  | 'palette'
  | 'next-waiting'
  | 'split'
  | 'resume'
  | 'closed-tabs'
  | 'switch-account'
  | 'check-update'
  | 'focus-next-pane'
  | 'focus-prev-pane'
  | `tab-${number}`
