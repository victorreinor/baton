import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  ClaudeInfo,
  ClaudeSession,
  ClaudeStatus,
  IntegrationState,
  ConfirmRequest,
  ContextMenuItem,
  GitInfo,
  MenuCommand,
  OpenedFile,
  PlatformInfo,
  ProfileAccount,
  ResolvedPath,
  Settings,
  UpdateState,
  Workspace
} from '@shared/types'

type Off = () => void

function on<A extends unknown[]>(channel: string, cb: (...args: A) => void): Off {
  const listener = (_e: Electron.IpcRendererEvent, ...args: unknown[]) => cb(...(args as A))
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api = {
  info: (): Promise<PlatformInfo> => ipcRenderer.invoke('app:info'),

  getSettings: (): Promise<Settings> => ipcRenderer.invoke('settings:get'),
  setSettings: (s: Settings): Promise<void> => ipcRenderer.invoke('settings:set', s),
  onSettingsChanged: (cb: (s: Settings) => void): Off => on('settings:changed', cb),
  confirm: (req: ConfirmRequest): Promise<boolean> => ipcRenderer.invoke('dialog:confirm', req),
  getWorkspace: (): Promise<Workspace> => ipcRenderer.invoke('workspace:get'),
  setWorkspace: (ws: Workspace): void => ipcRenderer.send('workspace:set', ws),

  spawn: (id: string, cwd: string, cols: number, rows: number, profileId?: string): void =>
    ipcRenderer.send('pty:spawn', id, cwd, cols, rows, profileId),
  write: (id: string, data: string): void => ipcRenderer.send('pty:write', id, data),
  resize: (id: string, cols: number, rows: number): void => ipcRenderer.send('pty:resize', id, cols, rows),
  kill: (id: string): void => ipcRenderer.send('pty:kill', id),
  /** Abas que aparecem na tela agora (nenhuma com a janela minimizada ou coberta). */
  setVisible: (ids: string[]): void => ipcRenderer.send('pty:visible', ids),
  cwd: (id: string): Promise<string | undefined> => ipcRenderer.invoke('pty:cwd', id),
  cwds: (ids: string[]): Promise<Record<string, string>> => ipcRenderer.invoke('pty:cwds', ids),
  onData: (cb: (id: string, data: string) => void): Off => on('pty:data', cb),
  onExit: (cb: (id: string, code: number) => void): Off => on('pty:exit', cb),
  onProcess: (cb: (id: string, name: string) => void): Off => on('pty:process', cb),

  gitInfo: (cwd: string): Promise<GitInfo> => ipcRenderer.invoke('git:info', cwd),

  resolvePaths: (candidates: string[], bases: string[]): Promise<(ResolvedPath | null)[]> =>
    ipcRenderer.invoke('fs:resolve', candidates, bases),
  readFile: (path: string): Promise<OpenedFile> => ipcRenderer.invoke('fs:read', path),
  writeFile: (path: string, content: string): Promise<void> => ipcRenderer.invoke('fs:write', path, content),
  unwatch: (path: string): void => ipcRenderer.send('fs:unwatch', path),
  onFileChanged: (cb: (path: string) => void): Off => on('file:changed', cb),
  pathForFile: (file: File): string => webUtils.getPathForFile(file),

  pickFolder: (): Promise<string | null> => ipcRenderer.invoke('dialog:folder'),
  reveal: (path: string): Promise<void> => ipcRenderer.invoke('shell:reveal', path),
  openFolder: (path: string): Promise<void> => ipcRenderer.invoke('shell:open-folder', path),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('shell:open-external', url),
  popupMenu: (items: ContextMenuItem[]): Promise<string | null> => ipcRenderer.invoke('menu:popup', items),

  focusWindow: (): void => ipcRenderer.send('app:focus'),
  setBadge: (text: string): void => ipcRenderer.send('app:badge', text),
  requestAttention: (): void => ipcRenderer.send('app:attention'),

  onMenu: (cb: (cmd: MenuCommand) => void): Off => on('menu', cb),
  onClaudeStatus: (cb: (tab: string, status: ClaudeStatus | null, background: string[]) => void): Off => on('claude:status', cb),
  onClaudeInfo: (cb: (tab: string, info: ClaudeInfo) => void): Off => on('claude:info', cb),
  claudeSessions: (dirs: string[]): Promise<ClaudeSession[]> => ipcRenderer.invoke('claude:sessions', dirs),
  carrySession: (sessionId: string, from: string, to: string): Promise<boolean> =>
    ipcRenderer.invoke('claude:carry-session', sessionId, from, to),
  profileAccounts: (): Promise<Record<string, ProfileAccount>> => ipcRenderer.invoke('claude:accounts'),
  hooksInstalled: (): Promise<IntegrationState> => ipcRenderer.invoke('claude:hooks-installed'),
  installHooks: (): Promise<IntegrationState> => ipcRenderer.invoke('claude:install-hooks'),
  uninstallHooks: (): Promise<IntegrationState> => ipcRenderer.invoke('claude:uninstall-hooks'),

  updateState: (): Promise<UpdateState> => ipcRenderer.invoke('update:state'),
  onUpdateState: (cb: (s: UpdateState) => void): Off => on('update:changed', cb),
  checkUpdate: (): Promise<UpdateState> => ipcRenderer.invoke('update:check'),
  downloadUpdate: (): Promise<void> => ipcRenderer.invoke('update:download'),
  installUpdate: (): Promise<void> => ipcRenderer.invoke('update:install')
}

export type BatonApi = typeof api

contextBridge.exposeInMainWorld('baton', api)
