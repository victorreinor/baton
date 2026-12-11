import { shell } from 'electron'
import { existsSync, readFileSync, statSync, watch, writeFileSync, type FSWatcher } from 'node:fs'
import { homedir } from 'node:os'
import { extname, isAbsolute, join, resolve } from 'node:path'
import type { OpenedFile, ResolvedPath } from '@shared/types'

const MAX_SIZE = 50 * 1024 * 1024

/** Imagens que o Chromium desenha: aparecem no painel do editor. */
const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon'
}

/**
 * Documentos e mídia que vão para o app padrão do sistema. É uma lista fechada de propósito:
 * abrir qualquer binário no app padrão executaria programas ao clicar no caminho.
 */
const OPEN_OUTSIDE = new Set([
  'pdf',
  'heic',
  'tif',
  'tiff',
  'mp4',
  'mov',
  'm4v',
  'webm',
  'mp3',
  'm4a',
  'wav',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'odt',
  'ods',
  'odp',
  'pages',
  'numbers',
  'key'
])

/** "src/app.ts:42:7" → caminho + linha + coluna. */
function split(raw: string): ResolvedPath {
  const m = raw.match(/^(.*?)(?::(\d+))?(?::(\d+))?$/)
  if (!m) return { path: raw }
  return { path: m[1], line: m[2] ? Number(m[2]) : undefined, column: m[3] ? Number(m[3]) : undefined }
}

/**
 * Para cada texto que parece um caminho, devolve o arquivo ou a pasta real se existir,
 * procurando a partir da pasta atual do shell e da pasta do projeto.
 */
export function resolvePaths(candidates: string[], bases: string[]): (ResolvedPath | null)[] {
  return candidates.map((raw) => {
    const parsed = split(raw)
    let p = parsed.path
    if (p.startsWith('~/')) p = join(homedir(), p.slice(2))
    const tries = isAbsolute(p) ? [resolve(p)] : bases.filter(Boolean).map((b) => resolve(b, p))
    for (const full of tries) {
      try {
        if (!existsSync(full)) continue
        const st = statSync(full)
        if (st.isFile()) return { ...parsed, path: full }
        if (st.isDirectory()) return { path: full, dir: true }
      } catch {
        // sem permissão: ignora
      }
    }
    return null
  })
}

/** Lê um arquivo para o painel do editor. Para `external`, quem chama abre no app padrão. */
export function readFile(path: string): OpenedFile {
  const ext = extname(path).slice(1).toLowerCase()
  if (OPEN_OUTSIDE.has(ext)) return { path, kind: 'external', content: '' }
  const size = statSync(path).size
  if (size > MAX_SIZE) throw new Error(`O arquivo tem ${(size / 1024 / 1024).toFixed(0)} MB; o limite é 50 MB.`)
  const buf = readFileSync(path)
  const mime = IMAGE_TYPES[ext]
  if (mime) return { path, kind: 'image', content: `data:${mime};base64,${buf.toString('base64')}` }
  if (buf.subarray(0, 8000).includes(0)) throw new Error('Parece um arquivo binário; o Baton abre texto, imagens, PDF, vídeo, áudio e documentos do Office.')
  return { path, kind: 'text', content: buf.toString('utf8') }
}

/**
 * Abre a pasta no Finder. Um pacote do macOS (.app, .bundle...) também é pasta, e abri-lo
 * rodaria o programa: esse é só mostrado na pasta de cima.
 */
export async function openFolder(path: string): Promise<void> {
  if (!statSync(path).isDirectory()) return
  if (existsSync(join(path, 'Contents', 'Info.plist'))) return shell.showItemInFolder(path)
  const err = await shell.openPath(path)
  if (err) throw new Error(err)
}

export function writeTextFile(path: string, content: string): void {
  writeFileSync(path, content, 'utf8')
}

/** Avisa quando um arquivo aberto no editor muda no disco (por exemplo, editado pelo Claude). */
export class FileWatcher {
  private watchers = new Map<string, FSWatcher>()
  private timers = new Map<string, NodeJS.Timeout>()

  constructor(private onChange: (path: string) => void) {}

  watch(path: string): void {
    if (this.watchers.has(path)) return
    try {
      const w = watch(path, (event) => {
        clearTimeout(this.timers.get(path))
        this.timers.set(
          path,
          setTimeout(() => {
            // Quem salva trocando o arquivo (escrita atômica) derruba o watcher: assiste de novo.
            if (event === 'rename') {
              this.unwatch(path)
              if (existsSync(path)) this.watch(path)
            }
            this.onChange(path)
          }, 120)
        )
      })
      this.watchers.set(path, w)
    } catch {
      // arquivo sumiu
    }
  }

  unwatch(path: string): void {
    this.watchers.get(path)?.close()
    this.watchers.delete(path)
    clearTimeout(this.timers.get(path))
  }

  closeAll(): void {
    for (const p of [...this.watchers.keys()]) this.unwatch(p)
  }
}
