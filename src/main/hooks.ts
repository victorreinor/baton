import { randomBytes } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { ClaudeStatus } from '@shared/types'

/**
 * Integração com o Claude Code por hooks.
 *
 * Cada aba recebe BATON_TAB_ID, BATON_PORT e BATON_TOKEN no ambiente. Os hooks instalados em
 * ~/.claude/settings.json mandam o JSON do evento para um servidor HTTP local do Baton; fora do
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

const SETTINGS_FILE = join(homedir(), '.claude', 'settings.json')

type HookEntry = { matcher?: string; hooks?: { type: string; command?: string }[] }
type ClaudeSettings = { hooks?: Record<string, HookEntry[]> } & Record<string, unknown>

function readSettings(): ClaudeSettings {
  if (!existsSync(SETTINGS_FILE)) return {}
  return JSON.parse(readFileSync(SETTINGS_FILE, 'utf8'))
}

function isOurs(entry: HookEntry): boolean {
  return !!entry.hooks?.some((h) => h.command?.includes(MARKER))
}

export function hooksInstalled(): boolean {
  try {
    const hooks = readSettings().hooks ?? {}
    return EVENTS.every(({ event }) => hooks[event]?.some(isOurs))
  } catch {
    return false
  }
}

function writeSettings(settings: ClaudeSettings): void {
  mkdirSync(dirname(SETTINGS_FILE), { recursive: true })
  if (existsSync(SETTINGS_FILE)) copyFileSync(SETTINGS_FILE, SETTINGS_FILE + '.baton-backup')
  const tmp = SETTINGS_FILE + '.baton-tmp'
  writeFileSync(tmp, JSON.stringify(settings, null, 2) + '\n')
  renameSync(tmp, SETTINGS_FILE)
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

export function installHooks(): void {
  const settings = withoutOurs(readSettings())
  const hooks = settings.hooks ?? {}
  for (const { event, matcher } of EVENTS) {
    const entry: HookEntry = { hooks: [{ type: 'command', command: HOOK_COMMAND }] }
    if (matcher) entry.matcher = matcher
    hooks[event] = [...(hooks[event] ?? []), entry]
  }
  writeSettings({ ...settings, hooks })
}

export function uninstallHooks(): void {
  const settings = withoutOurs(readSettings())
  if (settings.hooks && !Object.keys(settings.hooks).length) delete settings.hooks
  writeSettings(settings)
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
    case 'PostToolUse':
      return 'working'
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

export function startHookServer(onStatus: (tabId: string, status: ClaudeStatus | null) => void): Promise<HookServer> {
  const token = randomBytes(16).toString('hex')
  const last = new Map<string, ClaudeStatus>()

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (req.method !== 'POST' || url.pathname !== '/hook' || url.searchParams.get('token') !== token) {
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
      const status = statusFor(payload, last.get(tab))
      if (status === undefined) return
      if (status === null) last.delete(tab)
      else last.set(tab, status)
      onStatus(tab, status)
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
