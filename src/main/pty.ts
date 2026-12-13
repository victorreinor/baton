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
  lastProcess: string
}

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
    const session: Session = { proc, buffer: '', lastProcess: '' }
    this.sessions.set(id, session)

    // Junta a saída em lotes de ~5 ms: um `cat` de arquivo grande vira poucas mensagens de IPC.
    proc.onData((data) => {
      if (this.sessions.get(id) !== session) return
      session.buffer += data
      if (!session.flushTimer) {
        session.flushTimer = setTimeout(() => {
          session.flushTimer = undefined
          const chunk = session.buffer
          session.buffer = ''
          this.events.data(id, chunk)
        }, 5)
      }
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
    this.sessions.get(id)?.proc.write(data)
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
