import type { Profile } from './types'

/** A conta de sempre (~/.claude). Não pode ser removida e não define CLAUDE_CONFIG_DIR. */
export const DEFAULT_PROFILE_ID = 'default'

export const PROFILE_COLORS = ['#6ea8fe', '#4fd18b', '#c792ea', '#f5b544', '#ff7a90', '#4dd4d4']

/** Conta removida (ou aba antiga, sem conta) cai na padrão. */
export function profileOf(profiles: Profile[], id?: string): Profile {
  return profiles.find((p) => p.id === id) ?? profiles[0]
}

const trimSlash = (p: string) => p.replace(/(?!^)\/+$/, '')

/** A regra de pasta que vale para o caminho: a da própria pasta ou a da pasta acima mais próxima. */
export function folderRule(
  rules: Record<string, string> | undefined,
  path: string
): { folder: string; profileId: string } | undefined {
  const target = trimSlash(path)
  let best: string | undefined
  for (const folder of Object.keys(rules ?? {})) {
    const f = trimSlash(folder)
    const inside = target === f || target.startsWith(f === '/' ? f : f + '/')
    if (inside && (!best || f.length > trimSlash(best).length)) best = folder
  }
  return best === undefined ? undefined : { folder: best, profileId: rules![best] }
}
