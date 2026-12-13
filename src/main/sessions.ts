import { open, readdir, realpath, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { ClaudeSession } from '@shared/types'

/** O Claude Code guarda as conversas em ~/.claude/projects/<pasta com tudo que não é letra ou número trocado por ->. */
const encode = (dir: string) => dir.replace(/[^A-Za-z0-9]/g, '-')

async function readSlice(file: string, start: number, length: number): Promise<string> {
  const fh = await open(file, 'r')
  try {
    const buf = Buffer.alloc(length)
    const { bytesRead } = await fh.read(buf, 0, length, start)
    return buf.subarray(0, bytesRead).toString('utf8')
  } finally {
    await fh.close()
  }
}

function textOf(content: unknown): string | undefined {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    const t = content.find((c) => c?.type === 'text' && typeof c.text === 'string')
    return t?.text
  }
  return undefined
}

/** Título (o do /rename, senão o gerado pelo Claude, senão a primeira mensagem), pasta e branch. */
async function summarize(file: string, size: number): Promise<Omit<ClaudeSession, 'id' | 'mtime' | 'profileId'> | null> {
  const HEAD = 256 * 1024
  const TAIL = 1024 * 1024
  const text =
    size <= HEAD + TAIL ? await readSlice(file, 0, size) : (await readSlice(file, 0, HEAD)) + '\n' + (await readSlice(file, size - TAIL, TAIL))

  let custom: string | undefined
  let ai: string | undefined
  let first: string | undefined
  let cwd: string | undefined
  let branch: string | undefined
  for (const line of text.split('\n')) {
    if (!line.startsWith('{')) continue
    let e: any
    try {
      e = JSON.parse(line)
    } catch {
      continue
    }
    if (e.type === 'custom-title' && e.customTitle) custom = e.customTitle
    else if (e.type === 'ai-title' && e.aiTitle) ai = e.aiTitle
    else if (e.type === 'user' && !e.isMeta) {
      cwd ??= e.cwd
      if (e.gitBranch) branch = e.gitBranch
      const t = textOf(e.message?.content)?.trim()
      if (!first && t && !t.startsWith('<') && !t.startsWith('[')) first = t.replace(/\s+/g, ' ')
    }
  }
  if (!first && !custom && !ai) return null
  return { title: custom ?? ai ?? first!.slice(0, 140), cwd: cwd ?? '', branch }
}

type Summary = Awaited<ReturnType<typeof summarize>>

/** Resumo de cada conversa enquanto o arquivo não muda: reabrir a lista não relê dezenas de MB. */
const summaries = new Map<string, { mtime: number; summary: Summary }>()

async function cachedSummary(file: string, mtime: number, size: number): Promise<Summary> {
  const hit = summaries.get(file)
  if (hit?.mtime === mtime) return hit.summary
  const summary = await summarize(file, size).catch(() => null)
  summaries.set(file, { mtime, summary })
  return summary
}

/** Conversas das pastas pedidas em todas as contas, da mais recente para a mais antiga. */
export async function listSessions(
  dirs: string[],
  accounts: { id: string; configDir: string }[],
  limit = 40
): Promise<ClaudeSession[]> {
  const files: { file: string; id: string; mtime: number; size: number; dir: string; profileId: string }[] = []
  const folders = new Set<string>()
  const wanted = accounts.flatMap((a) => [...new Set(dirs.filter(Boolean))].map((dir) => ({ ...a, dir })))
  for (const { id: profileId, configDir, dir } of wanted) {
    let folder = join(configDir, 'projects', encode(dir))
    // Contas com o histórico compartilhado (link simbólico) não repetem as conversas.
    folder = await realpath(folder).catch(() => folder)
    if (folders.has(folder)) continue
    folders.add(folder)
    let names: string[]
    try {
      names = await readdir(folder)
    } catch {
      continue
    }
    for (const name of names) {
      if (!name.endsWith('.jsonl')) continue
      const file = join(folder, name)
      try {
        const st = await stat(file)
        files.push({ file, id: name.slice(0, -6), mtime: st.mtimeMs, size: st.size, dir, profileId })
      } catch {
        // sumiu
      }
    }
  }
  files.sort((a, b) => b.mtime - a.mtime)
  const out: ClaudeSession[] = []
  // Uma conversa levada de uma conta para outra aparece só na cópia mais recente.
  const seen = new Set<string>()
  for (const f of files) {
    if (out.length >= limit) break
    if (seen.has(f.id)) continue
    seen.add(f.id)
    const s = await cachedSummary(f.file, f.mtime, f.size)
    if (s) out.push({ id: f.id, mtime: f.mtime, profileId: f.profileId, ...s, cwd: s.cwd || f.dir })
  }
  return out
}
