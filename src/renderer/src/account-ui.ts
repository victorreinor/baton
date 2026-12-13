import { DEFAULT_PROFILE_ID, PROFILE_COLORS } from '@shared/profiles'
import type { Profile, ProfileAccount, Settings } from '@shared/types'
import { h, icon } from './dom'

export interface AccountsOptions {
  get(): Settings
  update(patch: Partial<Settings>): void
  /** Pasta pessoal, para abreviar caminhos com "~". */
  home: string
  /** Pasta → conta. */
  rules(): Record<string, string>
  setRule(folder: string, profileId: string | null): void
  login(profile: Profile): void
  /** Confirma, fecha o que estiver aberto na conta e a remove. */
  remove(profile: Profile): Promise<boolean>
}

const tagProps = (p: Profile) => ({ style: `--account:${p.color}`, title: `Conta do Claude: ${p.name}` })

/** Etiqueta com a cor e o nome da conta. */
export function accountTag(p: Profile): HTMLElement {
  return h('span', { class: 'account-tag', ...tagProps(p) }, h('span', { class: 'dot' }), p.name)
}

/** Só a inicial, para caber na aba sem cortar o nome nem a pasta. */
export function accountInitial(p: Profile): HTMLElement {
  return h('span', { class: 'account-initial', 'aria-label': `Conta ${p.name}`, ...tagProps(p) }, [...p.name][0]?.toUpperCase() ?? '?')
}

/** "Meu trabalho" → "~/.claude-meu-trabalho". */
const folderFor = (name: string) =>
  '~/.claude-' +
  (name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'conta')

/** "~/x/" e "/Users/eu/x" são a mesma pasta; vazio é a da conta padrão. */
const sameFolderKey = (dir: string, home: string) => (dir || '~/.claude').replace(/^~(?=\/|$)/, home).replace(/\/+$/, '')

/** A seção "Contas do Claude" das configurações. Redesenha a si mesma a cada mudança. */
export function accountsSection(opts: AccountsOptions): HTMLElement {
  const root = h('div', { class: 'accounts', id: 'set-accounts' })
  let logins: Record<string, ProfileAccount> = {}
  let adding = false

  const tilde = (p: string) => (p === opts.home || p.startsWith(opts.home + '/') ? '~' + p.slice(opts.home.length) : p)
  const profiles = () => opts.get().profiles

  const patch = (id: string, change: Partial<Profile>) => {
    opts.update({ profiles: profiles().map((p) => (p.id === id ? { ...p, ...change } : p)) })
    draw()
  }

  const refresh = async () => {
    logins = await window.baton.profileAccounts()
    draw()
  }

  const swatches = (selected: string, pick: (color: string) => void) =>
    h(
      'div',
      { class: 'swatches', role: 'radiogroup', 'aria-label': 'Cor da conta' },
      ...PROFILE_COLORS.map((color, i) =>
        h('button', {
          class: 'swatch',
          type: 'button',
          role: 'radio',
          'aria-checked': String(color === selected),
          'aria-label': `Cor ${i + 1}`,
          style: `--account:${color}`,
          onclick: () => pick(color)
        })
      )
    )

  const card = (p: Profile) => {
    const login = logins[p.id]
    const isDefault = p.id === DEFAULT_PROFILE_ID
    const folders = Object.entries(opts.rules()).filter(([, id]) => id === p.id)

    return h(
      'div',
      { class: 'account-card', style: `--account:${p.color}` },
      h(
        'div',
        { class: 'account-head' },
        h('input', {
          class: 'account-name',
          value: p.name,
          spellcheck: false,
          maxlength: '24',
          'aria-label': 'Nome da conta',
          onchange: (e: Event) => patch(p.id, { name: (e.target as HTMLInputElement).value.trim() || p.name })
        }),
        isDefault
          ? h('span', { class: 'account-badge' }, 'padrão')
          : h(
              'button',
              {
                class: 'ib small',
                title: 'Remover conta',
                'aria-label': `Remover a conta ${p.name}`,
                onclick: () => void opts.remove(p).then((done) => done && draw())
              },
              icon('close', 13)
            )
      ),
      h(
        'div',
        { class: 'account-login' },
        login?.email
          ? h(
              'span',
              { class: 'account-who ok', title: [login.email, login.organization].filter(Boolean).join(' · ') },
              icon('check', 13),
              h('span', {}, [login.email, login.organization].filter(Boolean).join(' · '))
            )
          : h('span', { class: 'account-who' }, h('span', { class: 'dot' }), h('span', {}, 'Sem login')),
        h('button', { class: `btn small${login?.email ? ' secondary' : ''}`, onclick: () => opts.login(p) }, login?.email ? 'Trocar login' : 'Entrar')
      ),
      h('div', { class: 'account-line' }, h('span', {}, 'Cor'), swatches(p.color, (color) => patch(p.id, { color }))),
      h('div', { class: 'account-line' }, h('span', {}, 'Dados'), h('code', { class: 'mono' }, p.dir || '~/.claude')),
      h(
        'div',
        { class: 'account-line top' },
        h('span', {}, 'Pastas'),
        h(
          'div',
          { class: 'account-folders' },
          ...folders.map(([folder]) =>
            h(
              'span',
              { class: 'folder-chip mono', title: folder },
              h('span', {}, tilde(folder)),
              h(
                'button',
                {
                  'aria-label': `Tirar ${tilde(folder)} desta conta`,
                  onclick: () => {
                    opts.setRule(folder, null)
                    draw()
                  }
                },
                icon('close', 11)
              )
            )
          ),
          h(
            'button',
            {
              class: 'folder-add',
              onclick: async () => {
                const folder = await window.baton.pickFolder()
                if (!folder) return
                opts.setRule(folder, p.id)
                draw()
              }
            },
            icon('plus', 12),
            'Pasta'
          )
        )
      )
    )
  }

  const addForm = () => {
    const used = new Set(profiles().map((p) => p.color))
    let color = PROFILE_COLORS.find((c) => !used.has(c)) ?? PROFILE_COLORS[0]
    let typedFolder = false
    const error = h('small', { class: 'account-error', role: 'alert' })
    const dir = h('input', {
      class: 'field wide mono',
      id: 'account-dir',
      spellcheck: false,
      value: folderFor('Pessoal'),
      oninput: () => (typedFolder = true)
    })
    const name = h('input', {
      class: 'field wide',
      id: 'account-new-name',
      spellcheck: false,
      maxlength: '24',
      value: 'Pessoal',
      oninput: () => {
        if (!typedFolder) dir.value = folderFor(name.value)
      }
    })
    const pickColor = (next: string) => {
      color = next
      colors.replaceWith((colors = swatches(color, pickColor)))
    }
    let colors = swatches(color, pickColor)

    const submit = (e: Event) => {
      e.preventDefault()
      const folder = dir.value.trim().replace(/\/+$/, '')
      const key = sameFolderKey(folder, opts.home)
      if (!name.value.trim()) error.textContent = 'Dê um nome à conta.'
      else if (!/^(~\/|\/)./.test(folder)) error.textContent = 'Use um caminho completo, como ~/.claude-pessoal.'
      else if (profiles().some((p) => sameFolderKey(p.dir, opts.home) === key)) error.textContent = 'Outra conta já usa essa pasta.'
      else {
        adding = false
        opts.update({ profiles: [...profiles(), { id: crypto.randomUUID().slice(0, 8), name: name.value.trim(), color, dir: folder }] })
        void refresh()
      }
    }

    requestAnimationFrame(() => name.select())
    return h(
      'form',
      { class: 'account-card new', onsubmit: submit },
      h('label', { for: 'account-new-name' }, 'Nome'),
      name,
      h('label', { for: 'account-dir' }, 'Pasta onde o login e as conversas ficam'),
      dir,
      h('div', { class: 'account-line' }, h('span', {}, 'Cor'), colors),
      error,
      h(
        'div',
        { class: 'account-actions' },
        h(
          'button',
          {
            class: 'btn small secondary',
            type: 'button',
            onclick: () => {
              adding = false
              draw()
            }
          },
          'Cancelar'
        ),
        h('button', { class: 'btn small', type: 'submit' }, 'Criar conta')
      )
    )
  }

  function draw(): void {
    root.replaceChildren(
      h(
        'p',
        { class: 'accounts-hint' },
        'Cada conta tem o próprio login, histórico, CLAUDE.md, skills e MCPs. Abas abertas nas pastas de uma conta já começam nela.'
      ),
      ...profiles().map(card),
      adding
        ? addForm()
        : h(
            'button',
            {
              class: 'account-add',
              onclick: () => {
                adding = true
                draw()
              }
            },
            icon('plus', 14),
            'Adicionar conta'
          )
    )
  }

  draw()
  void refresh()
  // Depois de um /login numa aba, voltar para a janela já mostra o e-mail novo.
  const onFocus = () => (root.isConnected ? void refresh() : window.removeEventListener('focus', onFocus))
  window.addEventListener('focus', onFocus)
  return root
}
