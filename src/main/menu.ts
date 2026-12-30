import { app, Menu, type BrowserWindow, type MenuItemConstructorOptions } from 'electron'
import type { MenuCommand } from '@shared/types'

const isMac = process.platform === 'darwin'

/** No Linux, Ctrl+T, Ctrl+W etc. são do próprio terminal; os atalhos do app levam Shift. */
const key = (mac: string, linux: string): string => (isMac ? mac : linux)

export function buildMenu(win: BrowserWindow): void {
  const send = (cmd: MenuCommand) => () => win.webContents.send('menu', cmd)

  const tabItems: MenuItemConstructorOptions[] = Array.from({ length: 9 }, (_, i) => ({
    label: `Aba ${i + 1}`,
    accelerator: key(`Cmd+${i + 1}`, `Alt+${i + 1}`),
    click: send(`tab-${i + 1}`)
  }))

  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about', label: 'Sobre o Baton' },
              { label: 'Procurar atualizações…', click: send('check-update') },
              { type: 'separator' },
              { label: 'Configurações…', accelerator: 'Cmd+,', click: send('settings') },
              { type: 'separator' },
              { role: 'hide', label: 'Ocultar o Baton' },
              { role: 'hideOthers', label: 'Ocultar os outros' },
              { role: 'unhide', label: 'Mostrar tudo' },
              { type: 'separator' },
              { role: 'quit', label: 'Sair do Baton' }
            ]
          } satisfies MenuItemConstructorOptions
        ]
      : []),
    {
      label: 'Arquivo',
      submenu: [
        { label: 'Nova aba', accelerator: key('Cmd+T', 'Ctrl+Shift+T'), click: send('new-tab') },
        { label: 'Retomar sessão do Claude…', accelerator: key('Cmd+Shift+T', 'Ctrl+Shift+Alt+T'), click: send('resume') },
        { label: 'Abas fechadas…', accelerator: isMac ? 'Cmd+Alt+T' : undefined, click: send('closed-tabs') },
        { label: 'Abrir pasta…', accelerator: key('Cmd+Shift+O', 'Ctrl+Shift+O'), click: send('new-project') },
        { type: 'separator' },
        { label: 'Renomear aba', accelerator: key('Cmd+Shift+R', 'Ctrl+Shift+R'), click: send('rename-tab') },
        { label: 'Trocar conta do Claude', accelerator: key('Cmd+Shift+A', 'Ctrl+Shift+A'), click: send('switch-account') },
        { label: 'Fechar aba', accelerator: key('Cmd+W', 'Ctrl+Shift+W'), click: send('close-tab') },
        ...(isMac
          ? []
          : [
              { type: 'separator' } as const,
              { label: 'Configurações…', accelerator: 'Ctrl+,', click: send('settings') },
              { role: 'quit', label: 'Sair' } as const
            ])
      ]
    },
    {
      label: 'Editar',
      submenu: [
        { role: 'undo', label: 'Desfazer' },
        { role: 'redo', label: 'Refazer' },
        { type: 'separator' },
        { role: 'cut', label: 'Recortar' },
        { role: 'copy', label: 'Copiar', accelerator: key('Cmd+C', 'Ctrl+Shift+C') },
        { role: 'paste', label: 'Colar', accelerator: key('Cmd+V', 'Ctrl+Shift+V') },
        { role: 'selectAll', label: 'Selecionar tudo' },
        { type: 'separator' },
        { label: 'Buscar…', accelerator: key('Cmd+F', 'Ctrl+Shift+F'), click: send('find') },
        { label: 'Buscar anterior (acima)', accelerator: key('Cmd+G', 'F3'), click: send('find-prev') },
        { label: 'Buscar próxima (abaixo)', accelerator: key('Cmd+Shift+G', 'Shift+F3'), click: send('find-next') },
        { type: 'separator' },
        { label: 'Limpar terminal', accelerator: key('Cmd+Shift+K', 'Ctrl+Shift+K'), click: send('clear') }
      ]
    },
    {
      label: 'Visualizar',
      submenu: [
        { label: 'Paleta de comandos…', accelerator: key('Cmd+K', 'Ctrl+Shift+P'), click: send('palette') },
        { label: 'Dividir tela', accelerator: key('Cmd+D', 'Ctrl+Shift+D'), click: send('split') },
        { label: 'Focar o painel à esquerda', accelerator: key('Cmd+Alt+Left', 'Ctrl+Alt+Left'), click: send('focus-prev-pane') },
        { label: 'Focar o painel à direita', accelerator: key('Cmd+Alt+Right', 'Ctrl+Alt+Right'), click: send('focus-next-pane') },
        { type: 'separator' },
        { label: 'Mostrar ou esconder a barra lateral', accelerator: key('Cmd+B', 'Ctrl+Shift+B'), click: send('toggle-sidebar') },
        { label: 'Mostrar ou esconder o editor', accelerator: key('Cmd+E', 'Ctrl+Shift+E'), click: send('toggle-editor') },
        { type: 'separator' },
        { label: 'Aumentar fonte', accelerator: 'CmdOrCtrl+=', click: send('font-bigger') },
        { label: 'Diminuir fonte', accelerator: 'CmdOrCtrl+-', click: send('font-smaller') },
        { label: 'Tamanho padrão', accelerator: 'CmdOrCtrl+0', click: send('font-reset') },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Tela cheia' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' } as const, { role: 'reload' } as const])
      ]
    },
    {
      label: 'Abas',
      submenu: [
        { label: 'Próxima sessão esperando você', accelerator: key('Cmd+J', 'Ctrl+Shift+J'), click: send('next-waiting') },
        { type: 'separator' },
        { label: 'Próxima aba', accelerator: key('Cmd+Shift+]', 'Ctrl+PageDown'), click: send('next-tab') },
        { label: 'Aba anterior', accelerator: key('Cmd+Shift+[', 'Ctrl+PageUp'), click: send('prev-tab') },
        { label: 'Próxima aba', accelerator: 'Ctrl+Tab', click: send('next-tab'), visible: false },
        { label: 'Aba anterior', accelerator: 'Ctrl+Shift+Tab', click: send('prev-tab'), visible: false },
        { type: 'separator' },
        ...tabItems
      ]
    },
    { role: 'windowMenu', label: 'Janela' }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
