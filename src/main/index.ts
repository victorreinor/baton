import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell, type MenuItemConstructorOptions } from 'electron'
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  DEFAULT_SETTINGS,
  type ClaudeStatus,
  type ConfirmRequest,
  type ContextMenuItem,
  type GitInfo,
  type PlatformInfo,
  type Profile,
  type ProfileAccount,
  type Settings,
  type Workspace
} from '@shared/types'
import { DEFAULT_PROFILE_ID, profileOf } from '@shared/profiles'
import { FileWatcher, openFolder, readFile, resolvePaths, writeTextFile } from './files'
import { accountOf, configDirOf, carrySession } from './accounts'
import { installHooks, integrationState, sharesSettings, startHookServer, uninstallHooks, type HookServer } from './hooks'
import { listSessions } from './sessions'
import { setBlurRadius } from './blur'
import { buildMenu } from './menu'
import { PtyManager } from './pty'
import { JsonStore } from './store'
import { Updater } from './updater'

const isMac = process.platform === 'darwin'

// Fundo transparente no Linux precisa de um visual com canal alfa.
if (process.platform === 'linux') app.commandLine.appendSwitch('enable-transparent-visuals')

app.setName('Baton')
// Pasta de dados alternativa, para rodar uma segunda instância de teste sem mexer na sua.
if (process.env.BATON_USER_DATA) app.setPath('userData', process.env.BATON_USER_DATA)

let win: BrowserWindow | null = null
let hookServer: HookServer
const settingsStore = new JsonStore<Settings>('settings.json', DEFAULT_SETTINGS)
const workspaceStore = new JsonStore<Workspace>('workspace.json', { projects: [], tabs: [] })
let settings = migrateSettings(settingsStore.read())

/** Versões antigas tinham o desfoque como liga/desliga, com um material do macOS. */
function migrateSettings(s: Settings): Settings {
  const old = s as Settings & { blur?: boolean; blurMaterial?: string }
  if (typeof old.blur !== 'boolean') return s
  const { blur, blurMaterial: _material, ...rest } = old
  return { ...rest, blurAmount: blur ? DEFAULT_SETTINGS.blurAmount : 0 }
}

const send = (channel: string, ...args: unknown[]): void => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args)
}

const ptys = new PtyManager({
  data: (id, data) => send('pty:data', id, data),
  exit: (id, code) => send('pty:exit', id, code),
  process: (id, name) => send('pty:process', id, name)
})

const watcher = new FileWatcher((path) => send('file:changed', path))
const updater = new Updater((state) => send('update:changed', state))
const claudeStatus = new Map<string, ClaudeStatus>()
let quitting = false
let confirmingQuit = false

function setSettings(next: Settings): void {
  const blurChanged = next.blurAmount !== settings.blurAmount
  const before = settings.profiles
  settings = { ...DEFAULT_SETTINGS, ...next }
  settingsStore.write(settings)
  syncHooks(before, settings.profiles)
  if (blurChanged) applyWindowEffects()
  applyTheme()
}

const configDirs = () => settings.profiles.map(configDirOf)

/** Conta nova ganha a integração se ela estiver ligada na padrão; conta removida a perde. */
function syncHooks(before: Profile[], after: Profile[]): void {
  const added = after.filter((p) => !before.some((b) => b.id === p.id))
  const removed = before.filter((b) => !after.some((p) => p.id === b.id))
  if (!added.length && !removed.length) return
  const main = configDirOf(profileOf(after, DEFAULT_PROFILE_ID))
  try {
    for (const p of removed) if (!sharesSettings(configDirOf(p), main)) uninstallHooks(configDirOf(p))
    if (integrationState([main]) === 'on') for (const p of added) installHooks(configDirOf(p))
  } catch (err) {
    // Um settings.json inválido na outra conta: o painel mostra "desatualizada" e deixa tentar de novo.
    console.error('Integração das contas:', err)
  }
}

/** O tema do app também vale para o desfoque, as caixas de diálogo e o prefers-color-scheme da janela. */
function applyTheme(): void {
  nativeTheme.themeSource = settings.theme
}

/** Caixa de confirmação nativa. Com "Não perguntar de novo" marcado, desliga a configuração. */
async function confirm(req: ConfirmRequest): Promise<boolean> {
  if (!win) return true
  const res = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: [req.ok, 'Cancelar'],
    defaultId: 0,
    cancelId: 1,
    message: req.message,
    detail: req.detail,
    checkboxLabel: req.dontAsk ? 'Não perguntar de novo' : undefined
  })
  const ok = res.response === 0
  if (ok && req.dontAsk && res.checkboxChecked) {
    setSettings({ ...settings, [req.dontAsk]: false })
    send('settings:changed', settings)
  }
  return ok
}

/** Aviso das sessões do Claude que seriam interrompidas, ou null. */
function busyText(): string | null {
  const busy = [...claudeStatus.values()].filter((s) => s === 'working' || s === 'waiting').length
  if (!busy) return null
  return busy === 1 ? 'Uma sessão do Claude ainda está trabalhando ou esperando você.' : `${busy} sessões do Claude ainda estão trabalhando ou esperando você.`
}

/** Sai, troca o app pela versão baixada e reabre. O botão já é a confirmação, a não ser com o Claude ocupado. */
async function installUpdate(): Promise<void> {
  if (confirmingQuit) return
  const detail = busyText()
  if (detail) {
    confirmingQuit = true
    const ok = await confirm({ message: 'Reiniciar e atualizar agora?', detail, ok: 'Reiniciar e atualizar' }).finally(() => (confirmingQuit = false))
    if (!ok) return
  }
  if (!updater.install()) return
  quitting = true
  app.quit()
}

/** ⌘Q, botão vermelho ou Sair no menu: pergunta antes, se a configuração pedir. */
async function requestQuit(): Promise<void> {
  if (confirmingQuit) return
  if (settings.confirmQuit && ptys.count > 0) {
    confirmingQuit = true
    const tabs = ptys.count
    let detail = tabs === 1 ? 'A aba aberta será fechada.' : `As ${tabs} abas abertas serão fechadas.`
    const busy = busyText()
    if (busy) detail += ` ${busy}`
    const ok = await confirm({ message: 'Sair do Baton?', detail, ok: 'Sair', dontAsk: 'confirmQuit' }).finally(() => (confirmingQuit = false))
    if (!ok) return
  }
  quitting = true
  app.quit()
}

/** 100% de desfoque é um raio de 50px; os 4% do Terminal ficam em 2px. */
function applyWindowEffects(): void {
  if (!win || !isMac) return
  setBlurRadius(win, (settings.blurAmount / 100) * 50)
}

function createWindow(): void {
  applyTheme()
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 720,
    minHeight: 460,
    show: false,
    title: 'Baton',
    transparent: true,
    backgroundColor: '#00000000',
    // Com a janela transparente, a sombra quase dobra o gasto da GPU no Mac enquanto o texto muda.
    hasShadow: !isMac,
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 16 },
    icon: isMac ? undefined : join(__dirname, '../../build/icons/512x512.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  })

  buildMenu(win)
  win.once('ready-to-show', () => {
    applyWindowEffects()
    win?.show()
  })
  // O macOS pode descartar o desfoque ao sair da tela cheia.
  win.on('leave-full-screen', applyWindowEffects)
  win.on('focus', () => ptys.setFocused(true))
  win.on('blur', () => ptys.setFocused(false))

  // Links externos abrem no navegador, nunca dentro do app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())

  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))

  win.on('close', (e) => {
    if (quitting) return
    e.preventDefault()
    void requestQuit()
  })
  win.on('closed', () => {
    ptys.killAll()
    win = null
  })
}

/**
 * Raiz e pasta .git de cada pasta já vista. A barra lateral pergunta a cada poucos segundos por aba,
 * então o git só roda na primeira vez; o branch sai do arquivo HEAD, sem abrir processo.
 * Pasta fora de um repositório é perguntada de novo depois de um tempo (pode ter levado um git init).
 */
const repos = new Map<string, { root: string; gitDir: string } | { none: number }>()

async function gitInfo(cwd: string): Promise<GitInfo> {
  let repo = repos.get(cwd)
  if (!repo || ('none' in repo && Date.now() - repo.none > 30_000)) {
    const out = await new Promise<string | null>((resolve) => {
      execFile('git', ['-C', cwd, 'rev-parse', '--show-toplevel', '--absolute-git-dir'], { timeout: 1500 }, (err, out) => resolve(err ? null : out))
    })
    const [root, gitDir] = out?.trim().split('\n') ?? []
    repo = root && gitDir ? { root, gitDir } : { none: Date.now() }
    repos.set(cwd, repo)
  }
  if ('none' in repo) return { root: null, branch: null }
  try {
    // "ref: refs/heads/main" (vale até sem commits); em detached HEAD, o hash.
    const head = readFileSync(join(repo.gitDir, 'HEAD'), 'utf8').trim()
    const branch = head.startsWith('ref: ') ? head.slice(5).replace(/^refs\/heads\//, '') : head.slice(0, 7)
    return { root: repo.root, branch }
  } catch {
    // O repositório sumiu: descobre de novo na próxima vez.
    repos.delete(cwd)
    return { root: null, branch: null }
  }
}

function registerIpc(): void {
  ipcMain.handle('app:info', (): PlatformInfo => ({
    platform: process.platform,
    home: homedir(),
    defaultShell: process.env.SHELL || (isMac ? '/bin/zsh' : '/bin/bash'),
    packaged: app.isPackaged,
    version: app.getVersion()
  }))

  ipcMain.handle('settings:get', () => settings)
  ipcMain.handle('settings:set', (_e, next: Settings) => setSettings(next))
  ipcMain.handle('dialog:confirm', (_e, req: ConfirmRequest) => confirm(req))

  ipcMain.handle('workspace:get', () => workspaceStore.read())
  ipcMain.on('workspace:set', (_e, ws: Workspace) => workspaceStore.write(ws))

  ipcMain.on('pty:spawn', (_e, id: string, cwd: string, cols: number, rows: number, profileId?: string) => {
    const profile = profileOf(settings.profiles, profileId)
    // Com uma conta só, o ambiente fica como veio. Com mais, a padrão não herda a pasta de outra
    // (acontece ao abrir o Baton de dentro de uma aba de outra conta).
    const account =
      settings.profiles.length > 1
        ? { CLAUDE_CONFIG_DIR: profile.id === DEFAULT_PROFILE_ID ? undefined : configDirOf(profile) }
        : {}
    ptys.spawn(id, {
      cwd,
      cols,
      rows,
      shell: settings.shell,
      env: { ...account, BATON_TAB_ID: id, BATON_PORT: String(hookServer.port), BATON_TOKEN: hookServer.token }
    })
  })
  ipcMain.on('pty:write', (_e, id: string, data: string) => ptys.write(id, data))
  ipcMain.on('pty:resize', (_e, id: string, cols: number, rows: number) => ptys.resize(id, cols, rows))
  ipcMain.on('pty:kill', (_e, id: string) => {
    claudeStatus.delete(id)
    ptys.kill(id)
  })
  ipcMain.on('pty:visible', (_e, ids: string[]) => ptys.setVisible(ids))
  ipcMain.handle('pty:cwd', (_e, id: string) => ptys.cwd(id))

  ipcMain.handle('pty:cwds', (_e, ids: string[]) => ptys.cwds(ids))

  ipcMain.handle('git:info', (_e, cwd: string) => gitInfo(cwd))

  ipcMain.handle('fs:resolve', (_e, candidates: string[], bases: string[]) => resolvePaths(candidates, bases))
  ipcMain.handle('fs:read', async (_e, path: string) => {
    const file = readFile(path)
    if (file.kind === 'external') {
      const err = await shell.openPath(path)
      if (err) throw new Error(err)
      return file
    }
    watcher.watch(path)
    return file
  })
  ipcMain.handle('fs:write', (_e, path: string, content: string) => writeTextFile(path, content))
  ipcMain.on('fs:unwatch', (_e, path: string) => watcher.unwatch(path))

  ipcMain.handle('dialog:folder', async () => {
    if (!win) return null
    const res = await dialog.showOpenDialog(win, {
      title: 'Escolha a pasta do projeto',
      buttonLabel: 'Abrir projeto',
      properties: ['openDirectory', 'createDirectory']
    })
    return res.canceled ? null : res.filePaths[0]
  })

  ipcMain.handle('shell:reveal', (_e, path: string) => shell.showItemInFolder(path))
  ipcMain.handle('shell:open-folder', (_e, path: string) => openFolder(path))
  ipcMain.handle('shell:open-external', (_e, url: string) => {
    if (/^https?:\/\//.test(url)) return shell.openExternal(url)
  })

  ipcMain.handle('menu:popup', (_e, items: ContextMenuItem[]) => {
    return new Promise<string | null>((resolve) => {
      let picked: string | null = null
      const template = (list: ContextMenuItem[]): MenuItemConstructorOptions[] =>
        list.map((it) => {
          if (it.type === 'separator') return { type: 'separator' }
          const base = { label: it.label, enabled: it.enabled !== false }
          if (it.submenu) return { ...base, submenu: template(it.submenu) }
          const click = () => (picked = it.id ?? null)
          return it.checked === undefined ? { ...base, click } : { ...base, type: 'checkbox', checked: it.checked, click }
        })
      const menu = Menu.buildFromTemplate(template(items))
      menu.popup({ window: win ?? undefined, callback: () => setTimeout(() => resolve(picked), 0) })
    })
  })

  ipcMain.on('app:focus', () => {
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
    if (isMac) app.focus({ steal: true })
  })
  ipcMain.on('app:attention', () => {
    if (!win || win.isFocused()) return
    if (isMac) app.dock?.bounce('informational')
    else {
      win.flashFrame(true)
      win.once('focus', () => win?.flashFrame(false))
    }
  })
  ipcMain.on('app:badge', (_e, text: string) => {
    if (isMac) app.dock?.setBadge(text)
    else app.setBadgeCount(Number(text) || 0)
  })

  ipcMain.handle('claude:hooks-installed', () => integrationState(configDirs()))
  ipcMain.handle('claude:install-hooks', () => {
    for (const dir of configDirs()) installHooks(dir)
    return integrationState(configDirs())
  })
  ipcMain.handle('claude:uninstall-hooks', () => {
    for (const dir of configDirs()) uninstallHooks(dir)
    return integrationState(configDirs())
  })
  ipcMain.handle('claude:sessions', (_e, dirs: string[]) =>
    listSessions(dirs, settings.profiles.map((p) => ({ id: p.id, configDir: configDirOf(p) })))
  )
  ipcMain.handle('claude:carry-session', (_e, sessionId: string, from: string, to: string) =>
    carrySession(sessionId, profileOf(settings.profiles, from), profileOf(settings.profiles, to)).catch(() => false)
  )
  ipcMain.handle('claude:accounts', (): Record<string, ProfileAccount> =>
    Object.fromEntries(settings.profiles.map((p) => [p.id, accountOf(p)]))
  )

  ipcMain.handle('update:state', () => updater.current)
  ipcMain.handle('update:check', () => updater.check(true))
  ipcMain.handle('update:download', () => updater.download())
  ipcMain.handle('update:install', () => installUpdate())
}

app.whenReady().then(async () => {
  hookServer = await startHookServer(
    (tab, status, background) => {
      // Para o aviso ao sair, um agente ainda rodando em segundo plano conta como trabalhando.
      if (status) claudeStatus.set(tab, background.length && status === 'done' ? 'working' : status)
      else claudeStatus.delete(tab)
      send('claude:status', tab, status, background)
    },
    (tab, info) => send('claude:info', tab, info)
  )
  registerIpc()
  updater.start()
  createWindow()

  app.on('activate', () => {
    if (!win) createWindow()
  })
})

app.on('window-all-closed', () => {
  app.quit()
})

// Encerramento pedido pelo sistema (kill, desligar): sai sem perguntar.
for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) {
  process.on(sig, () => {
    quitting = true
    app.quit()
  })
}

app.on('before-quit', (e) => {
  if (quitting) return
  e.preventDefault()
  void requestQuit()
})

app.on('will-quit', () => {
  settingsStore.flush()
  workspaceStore.flush()
  ptys.killAll()
  watcher.closeAll()
  hookServer?.server.close()
})
