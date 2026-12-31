import { randomBytes } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { ClaudeInfo, ClaudeStatus, IntegrationState } from '@shared/types'

/**
 * Integração com o Claude Code por hooks.
 *
 * Cada aba recebe BATON_TAB_ID, BATON_PORT e BATON_TOKEN no ambiente. Os hooks instalados em
 * settings.json de cada conta (~/.claude e as outras pastas de configuração) mandam o JSON do evento para um servidor HTTP local do Baton; fora do
 * Baton (sem BATON_TAB_ID) o comando não faz nada e sai com 0, então nunca atrapalha o Claude.
 */

const MARKER = 'BATON_TAB_ID'
const HOOK_COMMAND =
  '[ -n "$BATON_TAB_ID" ] && curl -s -m 2 -X POST -H "Content-Type: application/json" --data-binary @- ' +
  '"http://127.0.0.1:$BATON_PORT/hook?tab=$BATON_TAB_ID&token=$BATON_TOKEN" >/dev/null 2>&1; exit 0'

const EVENTS: { event: string; matcher?: string }[] = [
  { event: 'UserPromptSubmit' },
  { event: 'PostToolUse', matcher: '*' },
  { event: 'PermissionRequest', matcher: '*' },
  { event: 'Notification' },
  { event: 'Stop' },
  { event: 'StopFailure' },
  { event: 'SessionEnd' }
]

const DEFAULT_DIR = join(homedir(), '.claude')

/** Os arquivos do Baton dentro da pasta de configuração de uma conta. */
function filesOf(configDir: string) {
  const batonDir = join(configDir, 'baton')
  const wrapper = join(batonDir, 'statusline.sh')
  return {
    settings: join(configDir, 'settings.json'),
    batonDir,
    wrapper,
    command: configDir === DEFAULT_DIR ? '~/.claude/baton/statusline.sh' : `'${wrapper.replace(/'/g, `'\\''`)}'`,
    original: join(batonDir, 'statusline-original')
  }
}

type Files = ReturnType<typeof filesOf>

/**
 * A barra de status do Claude recebe o modelo, o effort, o contexto e as cotas. O Baton troca o
 * comando dela por este script, que manda uma cópia do JSON para a aba e roda a barra original.
 */
const WRAPPER_SRC = `#!/bin/sh
# Instalado pelo Baton. Repassa o JSON da barra de status para a aba do Baton e roda a barra original
# (o comando guardado em statusline-original). Fora do Baton, só roda a original.
input=$(cat)
if [ -n "$BATON_TAB_ID" ]; then
  printf '%s' "$input" | curl -s -m 1 -X POST -H 'Content-Type: application/json' --data-binary @- \
    "http://127.0.0.1:$BATON_PORT/statusline?tab=$BATON_TAB_ID&token=$BATON_TOKEN" >/dev/null 2>&1 &
fi
orig="$(dirname "$0")/statusline-original"
if [ -s "$orig" ]; then
  printf '%s' "$input" | sh -c "$(cat "$orig")"
fi
`

type HookEntry = { matcher?: string; hooks?: { type: string; command?: string }[] }
type StatusLine = { type?: string; command?: string } & Record<string, unknown>
type ClaudeSettings = { hooks?: Record<string, HookEntry[]>; statusLine?: StatusLine } & Record<string, unknown>

const statusLineIsOurs = (s: ClaudeSettings) => !!s.statusLine?.command?.includes('baton/statusline.sh')

function readSettings(file: string): ClaudeSettings {
  if (!existsSync(file)) return {}
  return JSON.parse(readFileSync(file, 'utf8'))
}

function isOurs(entry: HookEntry): boolean {
  return !!entry.hooks?.some((h) => h.command?.includes(MARKER))
}

function stateOf(f: Files): IntegrationState {
  try {
    const settings = readSettings(f.settings)
    const hooks = settings.hooks ?? {}
    const all = EVENTS.every(({ event }) => hooks[event]?.some(isOurs))
    const some = EVENTS.some(({ event }) => hooks[event]?.some(isOurs))
    const ours = statusLineIsOurs(settings)
    // Com o settings.json compartilhado entre contas, a barra pode apontar para o script de outra.
    const line = ours && (existsSync(f.wrapper) || existsSync(filesOf(DEFAULT_DIR).wrapper))
    if (all && line) return 'on'
    return some || ours ? 'partial' : 'off'
  } catch {
    return 'off'
  }
}

/** O estado somado de todas as contas: basta uma diferente para ficar "desatualizada". */
export function integrationState(configDirs: string[]): IntegrationState {
  const states = new Set(configDirs.map((dir) => stateOf(filesOf(dir))))
  return states.size === 1 ? [...states][0] : 'partial'
}

/** Um settings.json que é link simbólico continua sendo link: escreve no arquivo apontado. */
const realFile = (file: string) => (existsSync(file) ? realpathSync(file) : file)

function writeSettings(path: string, settings: ClaudeSettings): void {
  const file = realFile(path)
  mkdirSync(dirname(file), { recursive: true })
  if (existsSync(file)) copyFileSync(file, file + '.baton-backup')
  const tmp = file + '.baton-tmp'
  writeFileSync(tmp, JSON.stringify(settings, null, 2) + '\n')
  renameSync(tmp, file)
}

/** Remove os hooks do Baton e devolve as configurações sem eles (os de outras ferramentas ficam). */
function withoutOurs(settings: ClaudeSettings): ClaudeSettings {
  const hooks = { ...(settings.hooks ?? {}) }
  for (const [event, entries] of Object.entries(hooks)) {
    const kept = entries.filter((e) => !isOurs(e))
    if (kept.length) hooks[event] = kept
    else delete hooks[event]
  }
  return { ...settings, hooks }
}

export function installHooks(configDir: string): void {
  const f = filesOf(configDir)
  const settings = withoutOurs(readSettings(f.settings))
  const hooks = settings.hooks ?? {}
  for (const { event, matcher } of EVENTS) {
    const entry: HookEntry = { hooks: [{ type: 'command', command: HOOK_COMMAND }] }
    if (matcher) entry.matcher = matcher
    hooks[event] = [...(hooks[event] ?? []), entry]
  }

  mkdirSync(f.batonDir, { recursive: true })
  writeFileSync(f.wrapper, WRAPPER_SRC)
  chmodSync(f.wrapper, 0o755)
  if (!statusLineIsOurs(settings)) {
    // Guarda a barra que o usuário já tinha, para o script rodar e para desinstalar depois.
    const original = settings.statusLine?.command
    if (original) writeFileSync(f.original, original)
    else rmSync(f.original, { force: true })
    settings.statusLine = { ...(settings.statusLine ?? {}), type: 'command', command: f.command }
  }
  writeSettings(f.settings, { ...settings, hooks })
}

export function uninstallHooks(configDir: string): void {
  const f = filesOf(configDir)
  if (existsSync(f.settings)) {
    const settings = withoutOurs(readSettings(f.settings))
    if (settings.hooks && !Object.keys(settings.hooks).length) delete settings.hooks
    if (statusLineIsOurs(settings)) {
      const original = existsSync(f.original) ? readFileSync(f.original, 'utf8').trim() : ''
      if (original) settings.statusLine = { ...settings.statusLine, command: original }
      else delete settings.statusLine
    }
    writeSettings(f.settings, settings)
  }
  rmSync(f.batonDir, { recursive: true, force: true })
}

/** Duas contas podem apontar para o mesmo settings.json (link simbólico). */
export function sharesSettings(a: string, b: string): boolean {
  return realFile(filesOf(a).settings) === realFile(filesOf(b).settings)
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

/** Tira do JSON da barra de status (ou de um hook) só o que a aba mostra. */
export function infoFrom(p: Record<string, any>): ClaudeInfo {
  const ctx = p.context_window ?? {}
  const usage = ctx.current_usage ?? {}
  const tokens =
    num(ctx.total_input_tokens) ??
    ((num(usage.input_tokens) ?? 0) + (num(usage.cache_creation_input_tokens) ?? 0) + (num(usage.cache_read_input_tokens) ?? 0) || undefined)
  return {
    sessionId: typeof p.session_id === 'string' ? p.session_id : undefined,
    model: p.model?.display_name ?? p.model?.id,
    effort: p.effort?.level,
    ctxPct: num(ctx.used_percentage),
    ctxTokens: tokens,
    fiveH: num(p.rate_limits?.five_hour?.used_percentage),
    sevenD: num(p.rate_limits?.seven_day?.used_percentage),
    durationMs: num(p.cost?.total_duration_ms)
  }
}

export interface HookServer {
  port: number
  token: string
  server: Server
}

/** Traduz um evento do Claude Code no status mostrado na aba. `null` limpa o status. */
function statusFor(payload: Record<string, unknown>, previous: ClaudeStatus | undefined): ClaudeStatus | null | undefined {
  switch (payload.hook_event_name) {
    case 'UserPromptSubmit':
      return 'working'
    case 'PostToolUse':
      // Um agente em segundo plano usando ferramentas não tira a sessão principal do "terminou".
      return payload.agent_id && previous === 'done' ? undefined : 'working'
    case 'PermissionRequest':
      return 'waiting'
    case 'Notification': {
      // O aviso de "parado esperando" chega ~1 min depois do Stop: aí a sessão continua "terminou".
      const type = String(payload.notification_type ?? '')
      const message = String(payload.message ?? '').toLowerCase()
      if (type === 'idle_prompt' || message.includes('waiting for your input')) return previous === 'done' ? 'done' : 'waiting'
      return 'waiting'
    }
    case 'Stop':
    case 'StopFailure':
      return 'done'
    case 'SessionEnd':
      return null
    default:
      return undefined
  }
}

/**
 * Os tipos das tarefas ainda rodando quando o Claude parou (agente, shell, monitor...). Quando elas
 * acabam, o Claude acorda sozinho e manda outro Stop, com a lista atualizada.
 *
 * Ao publicar um artifact, o Claude Code passa a observar os comentários dele. Isso chega como um
 * monitor sem comando que só acaba com a sessão: não é trabalho, então não conta.
 */
function backgroundOf(payload: Record<string, unknown>): string[] {
  const event = payload.hook_event_name
  if ((event !== 'Stop' && event !== 'StopFailure') || !Array.isArray(payload.background_tasks)) return []
  return payload.background_tasks
    .filter((t) => t && (t.status === 'running' || t.status === 'pending') && !isArtifactWatch(t))
    .map((t) => String(t.type ?? ''))
}

function isArtifactWatch(t: Record<string, unknown>): boolean {
  return t.type === 'monitor' && !t.command && String(t.description ?? '').startsWith('live updates for artifact ')
}

export function startHookServer(
  onStatus: (tabId: string, status: ClaudeStatus | null, background: string[]) => void,
  onInfo: (tabId: string, info: ClaudeInfo) => void
): Promise<HookServer> {
  const token = randomBytes(16).toString('hex')
  const last = new Map<string, ClaudeStatus>()

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const route = url.pathname
    if (req.method !== 'POST' || (route !== '/hook' && route !== '/statusline') || url.searchParams.get('token') !== token) {
      res.writeHead(404).end()
      return
    }
    const tab = url.searchParams.get('tab') ?? ''
    let body = ''
    req.on('data', (c) => {
      if (body.length < 1_000_000) body += c
    })
    req.on('end', () => {
      res.writeHead(204).end()
      let payload: Record<string, unknown> = {}
      try {
        payload = JSON.parse(body)
      } catch {
        return
      }
      if (route === '/statusline') return onInfo(tab, infoFrom(payload))
      if (typeof payload.session_id === 'string') onInfo(tab, { sessionId: payload.session_id })
      const status = statusFor(payload, last.get(tab))
      if (status === undefined) return
      if (status === null) last.delete(tab)
      else last.set(tab, status)
      onStatus(tab, status, status ? backgroundOf(payload) : [])
    })
  })

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      resolve({ port, token, server })
    })
  })
}
