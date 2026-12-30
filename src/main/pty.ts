import { execFile } from 'node:child_process'
import { existsSync, readlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import * as pty from 'node-pty'

export interface PtyEvents {
  data(id: string, data: string): void
  exit(id: string, code: number): void
  process(id: string, name: string): void
}

interface Session {
  proc: pty.IPty
  buffer: string
  flushTimer?: NodeJS.Timeout
  /** Horários do último pedaço recebido, do último lote enviado e da última tecla. */
  lastData: number
  lastFlush: number
  lastInput: number
  lastProcess: string
}

/**
 * Cada lote de saída redesenha a janela transparente inteira. Medido: de 15 para 8 redesenhos por
 * segundo, a CPU do Baton e a do WindowServer caem quase pela metade. Saída isolada sai na hora; o
 * limite só segura a contínua, e não vale logo depois de o usuário digitar ou rolar.
 */
const FRAME_FOCUSED = 125
const FRAME_BLURRED = 250
/** Aba escondida, ou janela minimizada ou coberta: só mantém o conteúdo em dia. */
const FRAME_HIDDEN = 1000
const INTERACTIVE = 500
/** Um lote só sai depois de uma pausa na saída, para não mostrar um quadro pela metade (até o limite). */
const SETTLE = 5
const SETTLE_MAX = 30
/** Perguntas ao terminal (posição do cursor, recursos): quem pergunta espera a resposta. */
const QUERY_RE = /\x1b\[[?>=]?[\d;]*(?:[cn]|\$p)|\x1b\][\d;]+;\?/

/** Variáveis do Electron que não devem vazar para o shell do usuário. */
function shellEnv(extra: Record<string, string | undefined>): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [k, v] of Object.entries(process.env)) {
    if (v === undefined) continue
    if (k.startsWith('ELECTRON_') || k.startsWith('npm_') || k === 'NODE_OPTIONS' || k === 'CHROME_DESKTOP') continue
    env[k] = v
  }
  env.LANG ??= 'en_US.UTF-8'
  env.TERM = 'xterm-256color'
  env.COLORTERM = 'truecolor'
  env.TERM_PROGRAM = 'Baton'
  // Um valor undefined apaga a variável herdada.
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined) delete env[k]
    else env[k] = v
  }
  return env
}

export class PtyManager {
  private sessions = new Map<string, Session>()
  private poll: NodeJS.Timeout
  private frame = FRAME_FOCUSED
  private visible = new Set<string>()

  constructor(private events: PtyEvents) {
    // O nome do processo em primeiro plano (claude, vim, python…) vira o nome da aba.
    this.poll = setInterval(() => this.pollProcesses(), 1000)
  }

  spawn(id: string, opts: { cwd: string; cols: number; rows: number; shell: string; env: Record<string, string | undefined> }): void {
    if (this.sessions.has(id)) return
    const shell = opts.shell || process.env.SHELL || (process.platform === 'darwin' ? '/bin/zsh' : '/bin/bash')
    const proc = pty.spawn(shell, ['-l'], {
      name: 'xterm-256color',
      cols: Math.max(2, opts.cols),
      rows: Math.max(2, opts.rows),
      // A pasta salva pode ter sido apagada desde a última vez.
      cwd: opts.cwd && existsSync(opts.cwd) ? opts.cwd : homedir(),
      env: shellEnv(opts.env)
    })
    const session: Session = { proc, buffer: '', lastData: 0, lastFlush: 0, lastInput: 0, lastProcess: '' }
    this.sessions.set(id, session)

    proc.onData((data) => {
      if (this.sessions.get(id) !== session) return
      const now = Date.now()
      session.lastData = now
      session.buffer += data
      if (data.length < 4096 && QUERY_RE.test(data)) this.schedule(id, session, 0)
      else if (!session.flushTimer) this.schedule(id, session, this.delay(id, session, now))
    })
    proc.onExit(({ exitCode }) => {
      clearTimeout(session.flushTimer)
      if (this.sessions.get(id) !== session) return
      if (session.buffer) this.events.data(id, session.buffer)
      this.sessions.delete(id)
      this.events.exit(id, exitCode)
    })
  }

  write(id: string, data: string): void {
    const s = this.sessions.get(id)
    if (!s) return
    s.lastInput = Date.now()
    // O que estava segurado sai já: a resposta à tecla não espera o próximo lote.
    if (s.flushTimer) this.schedule(id, s, SETTLE)
    s.proc.write(data)
  }

  /** Fora de foco (gravando, lendo outra janela), a saída contínua é redesenhada menos vezes. */
  setFocused(focused: boolean): void {
    this.frame = focused ? FRAME_FOCUSED : FRAME_BLURRED
  }

  /** A aba que aparece recebe na hora o que estava segurado. */
  setVisible(ids: string[]): void {
    const before = this.visible
    this.visible = new Set(ids)
    for (const id of ids) {
      const s = this.sessions.get(id)
      if (s?.flushTimer && !before.has(id)) this.schedule(id, s, 0)
    }
  }

  private delay(id: string, s: Session, now: number): number {
    // As escondidas saem juntas, na virada do segundo: um despertar para todas, não um por aba.
    if (!this.visible.has(id)) return FRAME_HIDDEN - (now % FRAME_HIDDEN)
    if (now - s.lastInput < INTERACTIVE) return SETTLE
    return Math.max(SETTLE, s.lastFlush + this.frame - now)
  }

  private schedule(id: string, s: Session, ms: number, due = Date.now() + ms): void {
    clearTimeout(s.flushTimer)
    s.flushTimer = setTimeout(() => {
      const now = Date.now()
      if (ms && now - s.lastData < SETTLE && now - due < SETTLE_MAX) this.schedule(id, s, SETTLE, due)
      else this.flush(id, s)
    }, ms)
  }

  private flush(id: string, s: Session): void {
    s.flushTimer = undefined
    s.lastFlush = Date.now()
    const chunk = s.buffer
    s.buffer = ''
    if (chunk) this.events.data(id, chunk)
  }

  resize(id: string, cols: number, rows: number): void {
    const s = this.sessions.get(id)
    if (!s || cols < 2 || rows < 2) return
    try {
      s.proc.resize(cols, rows)
    } catch {
      // o processo pode ter acabado de sair
    }
  }

  kill(id: string): void {
    const s = this.sessions.get(id)
    if (!s) return
    this.sessions.delete(id)
    clearTimeout(s.flushTimer)
    try {
      s.proc.kill()
    } catch {
      // já saiu
    }
  }

  get count(): number {
    return this.sessions.size
  }

  killAll(): void {
    clearInterval(this.poll)
    for (const id of [...this.sessions.keys()]) this.kill(id)
  }

  /** Pasta atual de várias abas com uma só chamada ao lsof. */
  cwds(ids: string[]): Promise<Record<string, string>> {
    const byPid = new Map<number, string>()
    for (const id of ids) {
      const s = this.sessions.get(id)
      if (s) byPid.set(s.proc.pid, id)
    }
    const out: Record<string, string> = {}
    if (!byPid.size) return Promise.resolve(out)
    if (process.platform === 'linux') {
      for (const [pid, id] of byPid) {
        try {
          out[id] = readlinkSync(`/proc/${pid}/cwd`)
        } catch {
          // saiu
        }
      }
      return Promise.resolve(out)
    }
    return new Promise((resolve) => {
      execFile('lsof', ['-a', '-d', 'cwd', '-p', [...byPid.keys()].join(','), '-Fpn'], { timeout: 2000 }, (_err, stdout) => {
        let pid = 0
        for (const line of (stdout ?? '').split('\n')) {
          if (line.startsWith('p')) pid = Number(line.slice(1))
          else if (line.startsWith('n') && byPid.has(pid)) out[byPid.get(pid)!] = line.slice(1)
        }
        resolve(out)
      })
    })
  }

  /** Pasta atual do shell da aba (muda quando o usuário dá `cd`). */
  cwd(id: string): Promise<string | undefined> {
    const s = this.sessions.get(id)
    if (!s) return Promise.resolve(undefined)
    const pid = s.proc.pid
    if (process.platform === 'linux') {
      try {
        return Promise.resolve(readlinkSync(`/proc/${pid}/cwd`))
      } catch {
        return Promise.resolve(undefined)
      }
    }
    return new Promise((resolve) => {
      execFile('lsof', ['-a', '-d', 'cwd', '-p', String(pid), '-Fn'], { timeout: 1500 }, (err, out) => {
        if (err) return resolve(undefined)
        const line = out.split('\n').find((l) => l.startsWith('n'))
        resolve(line ? line.slice(1) : undefined)
      })
    })
  }

  private pollProcesses(): void {
    for (const [id, s] of this.sessions) {
      let name: string | undefined
      try {
        name = s.proc.process
      } catch {
        continue
      }
      // Entre um processo e outro (ou logo depois de sair) o node-pty pode não saber o nome.
      if (!name) continue
      name = name.split('/').pop() ?? name
      if (name && name !== s.lastProcess) {
        s.lastProcess = name
        this.events.process(id, name)
      }
    }
  }
}
