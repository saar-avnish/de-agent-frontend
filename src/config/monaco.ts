import type { Monaco } from '@monaco-editor/react';
import type { editor } from 'monaco-editor';
import type { EditorLanguage } from '../types';

export const DE_AGENT_THEME_NAME = 'de-agent-dark';

export function defineDeAgentTheme(monaco: Monaco): void {
  monaco.editor.defineTheme(DE_AGENT_THEME_NAME, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '6e727b', fontStyle: 'italic' },
      { token: 'keyword', foreground: '8b9bfa' },
      { token: 'string', foreground: '34d399' },
      { token: 'string.key.json', foreground: '93c5fd' },
      { token: 'string.value.json', foreground: '34d399' },
      { token: 'number', foreground: 'fbbf24' },
      { token: 'type', foreground: 'c084fc' },
      { token: 'tag', foreground: '8b9bfa' },
    ],
    colors: {
      'editor.background': '#0D1017',
      'editor.foreground': '#e3e4e7',
      'editor.lineHighlightBackground': '#141823',
      'editor.selectionBackground': '#5b6cf055',
      'editorLineNumber.foreground': '#4a4d55',
      'editorLineNumber.activeForeground': '#a3a6ad',
      'editorCursor.foreground': '#7c8cf8',
      'editorGutter.background': '#0D1017',
      'editorIndentGuide.background': '#23252a',
      'editorIndentGuide.activeBackground': '#3a3d44',
      'editorWidget.background': '#171B26',
      'editorWidget.border': '#262B38',
    },
  });
}

export function getLanguageFromFileName(fileName: string): EditorLanguage {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.yml') || lower.endsWith('.yaml')) return 'yaml';
  if (lower.endsWith('.sql')) return 'sql';
  if (lower.endsWith('.py')) return 'python';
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
