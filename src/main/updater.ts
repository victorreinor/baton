import { app, net } from 'electron'
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { accessSync, constants, createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import type { ReleaseNotes, UpdateState } from '@shared/types'

/**
 * Atualização pelo GitHub Releases. O atualizador do Electron (Squirrel) exige um certificado da
 * Apple; aqui a assinatura é local (ad-hoc), então o Baton baixa o zip do release, confere e troca o
 * próprio .app ao sair.
 */
const RELEASES_URL = process.env.BATON_UPDATE_URL || 'https://api.github.com/repos/victorreinor/baton/releases?per_page=30'
const BUNDLE_ID = 'dev.victorreinor.baton'
const FIRST_CHECK = 5_000
const CHECK_EVERY = 4 * 60 * 60_000
/** Sem receber nada por esse tempo, o download é dado como perdido. */
const STALLED = 30_000

const run = promisify(execFile)

interface GitHubAsset {
  name: string
  size: number
  digest?: string | null
  browser_download_url: string
}

interface GitHubRelease {
  tag_name: string
  html_url: string
  body: string | null
  draft: boolean
  prerelease: boolean
  published_at: string
  assets: GitHubAsset[]
}

/** Troca o app depois que o Baton sai; se a versão nova não entrar no lugar, a antiga volta. */
const SWAP_SCRIPT = `
pid=$1; new=$2; app=$3; old=$4; data=$5
i=0
while kill -0 "$pid" 2>/dev/null; do
  i=$((i + 1))
  [ "$i" -gt 150 ] && exit 1
  sleep 0.2
done
if mv "$app" "$old"; then
  mv "$new" "$app" || { rm -rf "$app"; mv "$old" "$app"; }
fi
if [ -n "$data" ]; then open -n --env "BATON_USER_DATA=$data" "$app"; else open -n "$app"; fi
`

const parse = (v: string): number[] | null => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number) ?? null

/** Positivo quando `a` é mais nova que `b`. */
function compare(a: string, b: string): number {
  const x = parse(a) ?? [0, 0, 0]
  const y = parse(b) ?? [0, 0, 0]
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
}

/** Pasta do .app em execução, se ele puder ser trocado por aqui. */
function replaceableApp(): string | null {
  if (process.platform !== 'darwin' || !app.isPackaged) return null
  const bundle = resolve(process.execPath, '../../..')
  // Aberto direto do Downloads, o macOS roda uma cópia somente leitura (App Translocation).
  if (!bundle.endsWith('.app') || bundle.includes('/AppTranslocation/')) return null
  try {
    accessSync(dirname(bundle), constants.W_OK)
    return bundle
  } catch {
    return null
  }
}

export class Updater {
  private state: UpdateState = { status: 'idle', releases: [] }
  private asset?: GitHubAsset
  private readonly dir = join(app.getPath('userData'), 'update')
  /** Versão que a troca ao sair devia ter instalado; lida na abertura seguinte. */
  private readonly marker = join(app.getPath('userData'), 'update-pending')

  constructor(private changed: (state: UpdateState) => void) {}

  get current(): UpdateState {
    return this.state
  }

  start(): void {
    this.readLastInstall()
    rmSync(this.dir, { recursive: true, force: true })
    // Rodando do código, quem atualiza é o git.
    if (!app.isPackaged) return
    setTimeout(() => void this.check(), FIRST_CHECK)
    setInterval(() => void this.check(), CHECK_EVERY)
  }

  /** Procura versões novas. Só mostra o erro quando foi o usuário que pediu. */
  async check(manual = false): Promise<UpdateState> {
    if (['checking', 'downloading', 'ready'].includes(this.state.status)) return this.state
    const before = this.state
    this.set({ ...before, status: 'checking', error: undefined })
    try {
      const res = await net.fetch(RELEASES_URL, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-cache',
        signal: AbortSignal.timeout(15_000)
      })
      if (!res.ok) throw new Error(`o GitHub respondeu ${res.status}`)
      const newer = ((await res.json()) as GitHubRelease[])
        .filter((r) => !r.draft && !r.prerelease && parse(r.tag_name) && compare(r.tag_name, app.getVersion()) > 0)
        .sort((a, b) => compare(b.tag_name, a.tag_name))
      const latest = newer[0]
      if (!latest) {
        this.asset = undefined
        this.set({ status: 'idle', releases: [], checkedAt: Date.now() })
        return this.state
      }
      this.asset = latest.assets.find((a) => a.name.endsWith(`-${process.arch}-mac.zip`) && a.digest?.startsWith('sha256:'))
      this.set({
        status: 'available',
        version: latest.tag_name.replace(/^v/, ''),
        url: latest.html_url,
        // Quem pulou versões vê o que mudou em todas elas.
        releases: newer.map((r): ReleaseNotes => ({ version: r.tag_name.replace(/^v/, ''), date: r.published_at, notes: r.body ?? '' })),
        canInstall: !!this.asset && !!replaceableApp(),
        checkedAt: Date.now()
      })
    } catch (err) {
      this.set({ ...before, error: manual ? `Não foi possível procurar atualizações: ${message(err)}` : before.error })
    }
    return this.state
  }

  /** Baixa, confere e deixa a versão nova pronta para entrar no lugar ao reiniciar. */
  async download(): Promise<void> {
    const { asset, state } = this
    if (state.status !== 'available' || !state.canInstall || !asset || !state.version) return
    this.set({ ...state, status: 'downloading', progress: 0, error: undefined })
    try {
      rmSync(this.dir, { recursive: true, force: true })
      mkdirSync(this.dir, { recursive: true })
      const zip = join(this.dir, 'baton.zip')
      await this.fetchAsset(asset, zip)
      await run('ditto', ['-x', '-k', zip, this.dir])
      rmSync(zip)
      await this.verify(state.version)
      this.set({ ...state, status: 'ready', progress: undefined, error: undefined })
    } catch (err) {
      rmSync(this.dir, { recursive: true, force: true })
      this.set({ ...state, status: 'available', progress: undefined, error: `A atualização não foi baixada: ${message(err)}` })
    }
  }

  /** Deixa um processo à espera da saída do Baton para trocar o app e reabrir. Quem chama encerra em seguida. */
  install(): boolean {
    const bundle = replaceableApp()
    if (this.state.status !== 'ready' || !this.state.version || !bundle || !existsSync(this.newApp)) return false
    writeFileSync(this.marker, this.state.version)
    const args = [String(process.pid), this.newApp, bundle, join(this.dir, 'anterior.app'), process.env.BATON_USER_DATA ?? '']
    spawn('/bin/sh', ['-c', SWAP_SCRIPT, 'baton-update', ...args], { detached: true, stdio: 'ignore', cwd: '/' }).unref()
    return true
  }

  private get newApp(): string {
    return join(this.dir, 'Baton.app')
  }

  private set(state: UpdateState): void {
    this.state = state
    this.changed(state)
  }

  private readLastInstall(): void {
    if (!existsSync(this.marker)) return
    const version = readFileSync(this.marker, 'utf8').trim()
    rmSync(this.marker, { force: true })
    if (version === app.getVersion()) this.set({ ...this.state, installed: version })
    else this.set({ ...this.state, error: `A versão ${version} não foi instalada: o macOS não deixou trocar o app. O Baton continua na ${app.getVersion()}.` })
  }

  private async fetchAsset(asset: GitHubAsset, file: string): Promise<void> {
    const abort = new AbortController()
    let timer = setTimeout(() => abort.abort(), STALLED)
    try {
      const res = await net.fetch(asset.browser_download_url, { signal: abort.signal })
      if (!res.ok || !res.body) throw new Error(`o GitHub respondeu ${res.status}`)
      const hash = createHash('sha256')
      let received = 0
      const meter = new Transform({
        transform: (chunk: Buffer, _enc, done) => {
          clearTimeout(timer)
          timer = setTimeout(() => abort.abort(), STALLED)
          hash.update(chunk)
          received += chunk.length
          const progress = Math.min(99, Math.floor((received / asset.size) * 100))
          if (progress !== this.state.progress) this.set({ ...this.state, progress })
          done(null, chunk)
        }
      })
      await pipeline(Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]), meter, createWriteStream(file), { signal: abort.signal })
      if (`sha256:${hash.digest('hex')}` !== asset.digest) throw new Error('o arquivo chegou diferente do publicado')
    } catch (err) {
      throw abort.signal.aborted ? new Error('a conexão parou') : err
    } finally {
      clearTimeout(timer)
    }
  }

  private async verify(version: string): Promise<void> {
    const plist = join(this.newApp, 'Contents/Info.plist')
    const read = async (key: string) => (await run('plutil', ['-extract', key, 'raw', '-o', '-', plist])).stdout.trim()
    if ((await read('CFBundleIdentifier')) !== BUNDLE_ID || (await read('CFBundleShortVersionString')) !== version)
      throw new Error(`o arquivo do release não é o Baton ${version}`)
    await run('codesign', ['--verify', '--deep', '--strict', this.newApp])
    await run('xattr', ['-cr', this.newApp])
  }
}

function message(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err)
  if (/ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED/.test(text)) return 'sem conexão com a internet'
  if (/timeout/i.test(text)) return 'o GitHub demorou para responder'
  return text.split('\n')[0]
}
