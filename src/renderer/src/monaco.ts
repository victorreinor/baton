import * as monaco from 'monaco-editor'
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker'
import CssWorker from 'monaco-editor/language/css/css.worker.js?worker'
import HtmlWorker from 'monaco-editor/language/html/html.worker.js?worker'
import JsonWorker from 'monaco-editor/language/json/json.worker.js?worker'
import TsWorker from 'monaco-editor/language/typescript/ts.worker.js?worker'

export function setupMonaco(): typeof monaco {
  self.MonacoEnvironment = {
    getWorker(_id: string, label: string) {
      if (label === 'json') return new JsonWorker()
      if (label === 'css' || label === 'scss' || label === 'less') return new CssWorker()
      if (label === 'html' || label === 'handlebars' || label === 'razor') return new HtmlWorker()
      if (label === 'typescript' || label === 'javascript') return new TsWorker()
      return new EditorWorker()
    }
  }

  // O editor só lê e escreve arquivos: não precisa reclamar de imports que ele não enxerga.
  const quiet = { noSemanticValidation: true, noSyntaxValidation: false }
  monaco.typescript.typescriptDefaults.setDiagnosticsOptions(quiet)
  monaco.typescript.javascriptDefaults.setDiagnosticsOptions(quiet)

  monaco.editor.defineTheme('baton', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '7c8592', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'c3a6ff' },
      { token: 'string', foreground: '9fe0a6' },
      { token: 'number', foreground: 'f7b267' },
      { token: 'type', foreground: '67d4e8' },
      { token: 'function', foreground: '7cc4ff' }
    ],
    colors: {
      'editor.background': '#00000000',
      'editorGutter.background': '#00000000',
      'minimap.background': '#00000000',
      'editor.lineHighlightBackground': '#ffffff08',
      'editor.lineHighlightBorder': '#00000000',
      'editorLineNumber.foreground': '#5d6672',
      'editorLineNumber.activeForeground': '#aeb6c0',
      'editor.selectionBackground': '#6ea8fe44',
      'editorCursor.foreground': '#e6e8eb',
      'editorIndentGuide.background1': '#ffffff0d',
      'editorWidget.background': '#15191f',
      'editorWidget.border': '#ffffff1c',
      'editorStickyScroll.background': '#0f1216',
      'scrollbarSlider.background': '#ffffff14',
      'scrollbarSlider.hoverBackground': '#ffffff22',
      'scrollbar.shadow': '#00000000'
    }
  })
  monaco.editor.defineTheme('baton-light', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '6e7781', fontStyle: 'italic' },
      { token: 'keyword', foreground: '8250df' },
      { token: 'string', foreground: '0a3069' },
      { token: 'number', foreground: '953800' },
      { token: 'type', foreground: '1b7c83' },
      { token: 'function', foreground: '0550ae' }
    ],
    colors: {
      'editor.background': '#00000000',
      'editorGutter.background': '#00000000',
      'minimap.background': '#00000000',
      'editor.lineHighlightBackground': '#0000000a',
      'editor.lineHighlightBorder': '#00000000',
      'editorLineNumber.foreground': '#8c959f',
      'editorLineNumber.activeForeground': '#24292f',
      'editor.selectionBackground': '#0969da33',
      'editorWidget.background': '#f6f8fa',
      'editorStickyScroll.background': '#f6f8fa',
      'scrollbarSlider.background': '#0000001a',
      'scrollbar.shadow': '#00000000'
    }
  })
  return monaco
}
