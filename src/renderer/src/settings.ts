import { DEFAULT_SETTINGS, type IntegrationState, type PlatformInfo, type Settings, type ThemeName } from '@shared/types'
import { accountsSection, type AccountsOptions } from './account-ui'
import { h, icon } from './dom'

/** Cor de fundo do tema escuro quando a configuração está vazia (a mesma do --bg do CSS). */
const DARK_BG = '#1e1f29'

export interface SettingsPanelOptions {
  info: PlatformInfo
  get(): Settings
  update(patch: Partial<Settings>): void
  accounts: AccountsOptions
  /** Procura uma versão nova; devolve o texto a mostrar quando não há. */
  checkUpdate(): Promise<string | null>
  /** Abre já rolado até as contas. */
  showAccounts?: boolean
}

let open: HTMLElement | null = null

export function isSettingsOpen(): boolean {
  return !!open
}

export function closeSettings(): void {
  open?.remove()
  open = null
}

export function openSettings(root: HTMLElement, opts: SettingsPanelOptions): void {
  if (open) return closeSettings()
  const s = opts.get()
  const isMac = opts.info.platform === 'darwin'

  const range = (id: string, value: number, min: number, max: number, step: number, fmt: (v: number) => string, onInput: (v: number) => void) => {
    const out = h('output', { for: id }, fmt(value))
    const input = h('input', {
      id,
      type: 'range',
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(value),
      oninput: (e: Event) => {
        const v = Number((e.target as HTMLInputElement).value)
        out.textContent = fmt(v)
        onInput(v)
      }
    })
    return h('div', { class: 'range' }, input, out)
  }

  const toggle = (id: string, checked: boolean, onChange: (v: boolean) => void, disabled = false) =>
    h('input', {
      id,
      type: 'checkbox',
      role: 'switch',
      class: 'switch',
      checked,
      disabled,
      onchange: (e: Event) => onChange((e.target as HTMLInputElement).checked)
    })

  const row = (labelFor: string, label: string, hint: string | null, control: Node) =>
    h('div', { class: 'row' }, h('div', { class: 'row-text' }, h('label', { for: labelFor }, label), hint ? h('small', {}, hint) : null), control)

  const stackRow = (labelFor: string, label: string, hint: string | null, control: Node) =>
    h('div', { class: 'row stack' }, h('div', { class: 'row-text' }, h('label', { for: labelFor }, label), hint ? h('small', {}, hint) : null), control)

  // ----- Aparência -----
  const blurHint = isMac
    ? 'Desfoca o que está atrás da janela. Só aparece com a opacidade abaixo de 100%. O Terminal do macOS chama isso de Blur.'
    : 'No Linux, o desfoque depende do compositor (no KDE, ative o efeito “Desfoque”). A transparência funciona em qualquer compositor.'

  const colorInput = h('input', {
    id: 'set-bg',
    type: 'color',
    class: 'color-field',
    value: s.backgroundColor || DARK_BG,
    oninput: (e: Event) => opts.update({ backgroundColor: (e.target as HTMLInputElement).value })
  })
  const colorReset = h(
    'button',
    {
      class: 'btn secondary small',
      onclick: () => {
        colorInput.value = DARK_BG
        opts.update({ backgroundColor: '' })
      }
    },
    'Padrão'
  )

  // ----- Claude Code -----
  const hookStatus = h('div', { class: 'status-line off' }, 'Verificando…')
  const hookButton = h('button', { class: 'btn secondary' }, '…')
  const STATE_TEXT: Record<IntegrationState, string> = {
    on: 'Integração ativa',
    off: 'Integração desligada',
    partial: 'Integração desatualizada'
  }
  const refreshHooks = async (known?: IntegrationState) => {
    const state = known ?? (await window.baton.hooksInstalled())
    hookStatus.className = `status-line ${state === 'on' ? 'ok' : 'off'}`
    hookStatus.replaceChildren(state === 'on' ? icon('check', 14) : h('span', { class: 'dot' }), STATE_TEXT[state])
    hookButton.textContent = state === 'on' ? 'Remover integração' : state === 'partial' ? 'Atualizar integração' : 'Ativar integração'
    hookButton.onclick = async () => {
      hookButton.disabled = true
      try {
        await refreshHooks(state === 'on' ? await window.baton.uninstallHooks() : await window.baton.installHooks())
      } finally {
        hookButton.disabled = false
      }
    }
  }
  void refreshHooks()

  const shortcuts: [string, string][] = [
    ['Paleta de comandos', isMac ? '⌘K' : 'Ctrl+Shift+P'],
    ['Próxima sessão esperando você', isMac ? '⌘J' : 'Ctrl+Shift+J'],
    ['Retomar sessão do Claude', isMac ? '⌘⇧T' : 'Ctrl+Shift+Alt+T'],
    ['Dividir tela', isMac ? '⌘D' : 'Ctrl+Shift+D'],
    ['Nova aba', isMac ? '⌘T' : 'Ctrl+Shift+T'],
    ['Fechar aba', isMac ? '⌘W' : 'Ctrl+Shift+W'],
    ['Ir para a aba 1–9', isMac ? '⌘1–9' : 'Alt+1–9'],
    ['Próxima / anterior', isMac ? '⌘⇧] / ⌘⇧[' : 'Ctrl+PgDn / PgUp'],
    ['Renomear aba', isMac ? '⌘⇧R' : 'Ctrl+Shift+R'],
    ['Abrir pasta numa aba nova', isMac ? '⌘⇧O' : 'Ctrl+Shift+O'],
    ['Mostrar ou esconder a barra lateral', isMac ? '⌘B' : 'Ctrl+Shift+B'],
    ['Mostrar ou esconder o editor', isMac ? '⌘E' : 'Ctrl+Shift+E'],
    ['Abrir caminho ou link', 'clique'],
    ['Buscar no terminal', isMac ? '⌘F' : 'Ctrl+Shift+F'],
    ['Limpar terminal', isMac ? '⌘⇧K' : 'Ctrl+Shift+K'],
    ['Mudar a ordem das abas', 'arrastar'],
    ['Configurações', isMac ? '⌘,' : 'Ctrl+,']
  ]

  const versionText = h('span', { role: 'status' }, `Baton ${opts.info.version}${opts.info.packaged ? '' : ' (rodando do código)'}`)
  const updateButton = h(
    'button',
    {
      class: 'btn secondary small',
      onclick: async () => {
        updateButton.disabled = true
        versionText.textContent = 'Procurando atualizações…'
        const text = await opts.checkUpdate()
        if (text) versionText.textContent = text
        updateButton.disabled = false
      }
    },
    'Procurar atualizações'
  )

  const panel = h(
    'div',
    { class: 'settings', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'settings-title' },
    h(
      'div',
      { class: 'settings-head' },
      h('h2', { id: 'settings-title' }, 'Configurações'),
      h('button', { class: 'ib', 'aria-label': 'Fechar configurações', onclick: closeSettings }, icon('close', 16))
    ),

    h('h3', {}, 'Aparência'),
    row(
      'set-theme',
      'Tema',
      'Sistema acompanha o modo claro ou escuro do macOS.',
      h(
        'select',
        {
          id: 'set-theme',
          class: 'field',
          onchange: (e: Event) => opts.update({ theme: (e.target as HTMLSelectElement).value as ThemeName })
        },
        h('option', { value: 'dark', selected: s.theme === 'dark' }, 'Escuro'),
        h('option', { value: 'light', selected: s.theme === 'light' }, 'Claro'),
        h('option', { value: 'system', selected: s.theme === 'system' }, 'Sistema')
      )
    ),

    h('h3', {}, 'Janela'),
    stackRow(
      'set-opacity',
      'Opacidade do fundo',
      'O texto continua 100% nítido; só o fundo fica transparente.',
      range('set-opacity', Math.round(s.opacity * 100), 30, 100, 1, (v) => `${v}%`, (v) => opts.update({ opacity: v / 100 }))
    ),
    stackRow(
      'set-blur',
      'Desfoque atrás da janela',
      blurHint,
      isMac ? range('set-blur', s.blurAmount, 0, 100, 1, (v) => `${v}%`, (v) => opts.update({ blurAmount: v })) : h('span', {})
    ),
    row(
      'set-bg',
      'Cor do fundo',
      'Vale para o tema escuro. Um tom mais claro e azulado deixa o que está atrás menos aparente.',
      h('div', { class: 'color-row' }, colorInput, colorReset)
    ),

    h('h3', {}, 'Texto'),
    stackRow(
      'set-font',
      'Fonte do terminal',
      'Uma lista separada por vírgulas; a primeira instalada é usada. Para o tema spaceship, use uma Nerd Font.',
      h('input', {
        id: 'set-font',
        class: 'field wide mono',
        value: s.fontFamily,
        spellcheck: false,
        onchange: (e: Event) => opts.update({ fontFamily: (e.target as HTMLInputElement).value || DEFAULT_SETTINGS.fontFamily })
      })
    ),
    stackRow(
      'set-size',
      'Tamanho da fonte',
      `Só o texto do terminal. Também muda com ${isMac ? '⌘+ e ⌘−; ⌘0 volta ao padrão' : 'Ctrl+= e Ctrl+−; Ctrl+0 volta ao padrão'}.`,
      range('set-size', s.fontSize, 10, 22, 1, (v) => `${v}px`, (v) => opts.update({ fontSize: v }))
    ),
    stackRow(
      'set-lh',
      'Altura da linha',
      'Espaço entre uma linha e outra, em relação ao tamanho da fonte. 1,00 deixa as linhas coladas; valores maiores dão mais respiro.',
      range('set-lh', s.lineHeight, 1, 1.6, 0.05, (v) => v.toFixed(2), (v) => opts.update({ lineHeight: v }))
    ),
    row(
      'set-cursor',
      'Cursor',
      'O formato do marcador de onde o texto vai aparecer. Bloco: um retângulo cheio por cima da letra (█). Barra: uma linha fina em pé antes dela (|). Sublinhado: um traço embaixo dela (_).',
      h(
        'select',
        {
          id: 'set-cursor',
          class: 'field',
          onchange: (e: Event) => opts.update({ cursorStyle: (e.target as HTMLSelectElement).value as Settings['cursorStyle'] })
        },
        h('option', { value: 'block', selected: s.cursorStyle === 'block' }, 'Bloco'),
        h('option', { value: 'bar', selected: s.cursorStyle === 'bar' }, 'Barra'),
        h('option', { value: 'underline', selected: s.cursorStyle === 'underline' }, 'Sublinhado')
      )
    ),
    row('set-blink', 'Cursor piscando', 'Ligado, o cursor (o bloquinho que marca onde o texto vai aparecer) some e volta a cada meio segundo. Desligado, ele fica sempre aceso.', toggle('set-blink', s.cursorBlink, (v) => opts.update({ cursorBlink: v }))),

    h('h3', {}, 'Terminal'),
    stackRow(
      'set-shell',
      'Shell',
      `Vazio usa o seu shell padrão (${opts.info.defaultShell}), com o seu .zshrc e oh-my-zsh. Vale para abas novas.`,
      h('input', {
        id: 'set-shell',
        class: 'field wide mono',
        value: s.shell,
        placeholder: opts.info.defaultShell,
        spellcheck: false,
        onchange: (e: Event) => opts.update({ shell: (e.target as HTMLInputElement).value.trim() })
      })
    ),
    row(
      'set-scrollback',
      'Linhas de histórico',
      'Quanto dá para rolar para cima em cada aba.',
      h('input', {
        id: 'set-scrollback',
        class: 'field num mono',
        type: 'number',
        min: '1000',
        max: '200000',
        step: '1000',
        value: String(s.scrollback),
        onchange: (e: Event) => opts.update({ scrollback: Math.max(1000, Number((e.target as HTMLInputElement).value) || 10000) })
      })
    ),

    h('h3', {}, 'Ao fechar'),
    row(
      'set-confirm-tab',
      'Confirmar antes de fechar uma aba',
      `Vale para o ${isMac ? '⌘W' : 'Ctrl+Shift+W'}, o × e o menu da aba.`,
      toggle('set-confirm-tab', s.confirmCloseTab, (v) => opts.update({ confirmCloseTab: v }))
    ),
    row(
      'set-confirm-quit',
      'Confirmar antes de sair do Baton',
      `Vale para o ${isMac ? '⌘Q' : 'Sair'} e para o botão de fechar a janela.`,
      toggle('set-confirm-quit', s.confirmQuit, (v) => opts.update({ confirmQuit: v }))
    ),

    h('h3', { id: 'set-accounts-title', style: 'scroll-margin-top:80px' }, 'Contas do Claude'),
    accountsSection(opts.accounts),
    row('set-carry', 'Continuar a conversa ao trocar de conta', `Com o Claude aberto, trocar a conta da aba (${opts.info.platform === 'darwin' ? '⌘⇧A' : 'Ctrl+Shift+A'}) reabre a mesma conversa na conta nova. A conversa é copiada para o histórico dela.`, toggle('set-carry', s.carryConversation, (v) => opts.update({ carryConversation: v }))),

    h('h3', {}, 'Claude Code'),
    h(
      'div',
      { class: 'row stack' },
      h(
        'div',
        { class: 'row-text' },
        h('span', { class: 'label' }, 'Status, modelo, contexto e cotas nas abas'),
        h(
          'small',
          {},
          'Adiciona hooks no settings.json de cada conta (o da padrão é ~/.claude/settings.json) para cada aba mostrar se o Claude está trabalhando, esperando você ou terminou, e passa a sua barra de status por um script do Baton (~/.claude/baton/statusline.sh) que copia o modelo, o effort, o contexto e as cotas para a aba. A sua barra continua igual no terminal. Fora do Baton nada muda. Antes de alterar, o arquivo é copiado para settings.json.baton-backup.'
        )
      ),
      h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:12px' }, hookStatus, hookButton)
    ),

    h('h3', {}, 'Atalhos'),
    h('div', { class: 'shortcuts' }, ...shortcuts.flatMap(([label, keys]) => [h('span', {}, label), h('kbd', {}, keys)])),

    h('div', { class: 'settings-version' }, versionText, updateButton)
  )

  const backdrop = h('div', {
    class: 'settings-backdrop',
    onmousedown: (e: MouseEvent) => {
      if (e.target === backdrop) closeSettings()
    },
    onkeydown: (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSettings()
    }
  }, panel)

  root.append(backdrop)
  open = backdrop
  ;(panel.querySelector('input,select,button') as HTMLElement | null)?.focus()
  if (opts.showAccounts) panel.querySelector('#set-accounts-title')?.scrollIntoView()
}
