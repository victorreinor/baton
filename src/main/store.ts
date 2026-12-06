import { app } from 'electron'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Arquivo JSON em userData, escrito de forma atômica e com atraso para agrupar mudanças. */
export class JsonStore<T extends object> {
  private file: string
  private timer?: NodeJS.Timeout
  private pending?: T

  constructor(name: string, private fallback: T) {
    const dir = app.getPath('userData')
    mkdirSync(dir, { recursive: true })
    this.file = join(dir, name)
  }

  read(): T {
    try {
      return { ...this.fallback, ...JSON.parse(readFileSync(this.file, 'utf8')) }
    } catch {
      return structuredClone(this.fallback)
    }
  }

  write(value: T): void {
    this.pending = value
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), 300)
  }

  flush(): void {
    clearTimeout(this.timer)
    if (!this.pending) return
    const tmp = this.file + '.tmp'
    writeFileSync(tmp, JSON.stringify(this.pending, null, 2))
    renameSync(tmp, this.file)
    this.pending = undefined
  }
}
