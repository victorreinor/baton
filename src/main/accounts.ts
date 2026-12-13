import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { cp, mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import type { Profile, ProfileAccount } from '@shared/types'

const expand = (dir: string) => resolve(homedir(), dir.replace(/^~(?=\/|$)/, homedir()))

/** A pasta de configuração da conta, por extenso. */
export function configDirOf(p: Profile): string {
  return p.dir ? expand(p.dir) : join(homedir(), '.claude')
}

/**
 * Quem está logado na conta. O Claude guarda isso no .claude.json: ao lado de ~/.claude na conta
 * padrão, e dentro da própria pasta nas outras. A credencial em si não é lida.
 */
export function accountOf(p: Profile): ProfileAccount {
  const file = p.dir ? join(configDirOf(p), '.claude.json') : join(homedir(), '.claude.json')
  try {
    const account = JSON.parse(readFileSync(file, 'utf8')).oauthAccount
    return { email: account?.emailAddress, organization: account?.organizationName }
  } catch {
    return {}
  }
}

/**
 * Leva uma conversa para o histórico de outra conta, para `claude --resume` continuar nela. Devolve
 * false se a conversa ainda não foi gravada (nenhuma mensagem enviada).
 */
export async function carrySession(sessionId: string, from: Profile, to: Profile): Promise<boolean> {
  if (!/^[\w-]+$/.test(sessionId)) return false
  const source = join(configDirOf(from), 'projects')
  const folder = existsSync(source) ? readdirSync(source).find((f) => existsSync(join(source, f, `${sessionId}.jsonl`))) : undefined
  if (!folder) return false
  const target = join(configDirOf(to), 'projects', folder)
  await mkdir(target, { recursive: true })
  // Histórico compartilhado (link simbólico): a conversa já está lá.
  if (realpathSync(target) === realpathSync(join(source, folder))) return true
  // O .jsonl é a conversa; a pasta de mesmo nome, quando existe, guarda subagentes e saídas longas.
  for (const name of [`${sessionId}.jsonl`, sessionId]) {
    const file = join(source, folder, name)
    if (existsSync(file)) await cp(file, join(target, name), { recursive: true, force: true, preserveTimestamps: true })
  }
  return true
}
