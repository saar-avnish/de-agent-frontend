import type { Monaco } from '@monaco-editor/react';
import type { editor } from 'monaco-editor';

export const DE_AGENT_THEME_NAME = 'de-agent-dark';

export function defineDeAgentTheme(monaco: Monaco): void {
  monaco.editor.defineTheme(DE_AGENT_THEME_NAME, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '64748b', fontStyle: 'italic' },
      { token: 'keyword', foreground: '38bdf8', fontStyle: 'bold' },
      { token: 'string', foreground: '34d399' },
      { token: 'string.key.json', foreground: '93c5fd' },
      { token: 'string.value.json', foreground: '34d399' },
      { token: 'number', foreground: 'fbbf24' },
      { token: 'type', foreground: 'c084fc' },
      { token: 'tag', foreground: '38bdf8' },
    ],
    colors: {
      'editor.background': '#0b101b',
      'editor.foreground': '#e2e8f0',
      'editor.lineHighlightBackground': '#131b2e',
      'editor.selectionBackground': '#1d4ed855',
      'editorLineNumber.foreground': '#475569',
      'editorLineNumber.activeForeground': '#94a3b8',
      'editorCursor.foreground': '#38bdf8',
      'editorGutter.background': '#0b101b',
      'editorIndentGuide.background': '#1e293b',
      'editorIndentGuide.activeBackground': '#334155',
      'editorWidget.background': '#111827',
      'editorWidget.border': '#273549',
    },
  });
}

export function getLanguageFromFileName(
  fileName: string
): 'json' | 'yaml' | 'sql' | 'plaintext' {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.yml') || lower.endsWith('.yaml')) return 'yaml';
  if (lower.endsWith('.sql')) return 'sql';
  return 'plaintext';
}

export const DEFAULT_MONACO_OPTIONS: editor.IStandaloneEditorConstructionOptions = {
  minimap: { enabled: false },
  fontSize: 13,
  lineHeight: 20,
  fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
  fontLigatures: true,
  tabSize: 2,
  insertSpaces: true,
  automaticLayout: true,
  scrollBeyondLastLine: false,
  smoothScrolling: true,
  renderLineHighlight: 'line',
  bracketPairColorization: { enabled: true },
  padding: { top: 12, bottom: 12 },
  wordWrap: 'off',
  scrollbar: {
    verticalScrollbarSize: 8,
    horizontalScrollbarSize: 8,
  },
};
