import { useEffect, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import type { OnMount } from '@monaco-editor/react';
import {
  Check,
  Lightbulb,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { Language } from '../types';

interface CodeEditorPanelProps {
  language: Language;
  code: string;
  onChange: (value: string) => void;
  onReset: () => void;
  onHint: () => void;
  onReview: () => void;
  onRun: () => void;
  onSubmit: () => void;
  isRunning: boolean;
  runtimeStatus: string | null;
  aiLoading: 'hint' | 'review' | null;
}

export function CodeEditorPanel({
  language,
  code,
  onChange,
  onReset,
  onHint,
  onReview,
  onRun,
  onSubmit,
  isRunning,
  runtimeStatus,
  aiLoading,
}: CodeEditorPanelProps) {
  const [monacoMounted, setMonacoMounted] = useState(false);
  const [useFallbackEditor, setUseFallbackEditor] = useState(false);

  // Keep latest callbacks in refs for Monaco keyboard shortcuts
  const runRef = useRef(onRun);
  const submitRef = useRef(onSubmit);
  runRef.current = onRun;
  submitRef.current = onSubmit;

  useEffect(() => {
    if (monacoMounted || useFallbackEditor) return;
    const timer = window.setTimeout(() => {
      if (!monacoMounted) {
        setUseFallbackEditor(true);
      }
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [monacoMounted, useFallbackEditor]);

  const handleEditorMount: OnMount = (editor, monaco) => {
    setMonacoMounted(true);

    monaco.editor.defineTheme('pysql-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '64748b', fontStyle: 'italic' },
        { token: 'keyword', foreground: '38bdf8' },
        { token: 'string', foreground: '86efac' },
        { token: 'number', foreground: 'fbbf24' },
      ],
      colors: {
        'editor.background': '#0f172a',
        'editor.foreground': '#e2e8f0',
        'editorLineNumber.foreground': '#475569',
        'editorLineNumber.activeForeground': '#94a3b8',
        'editor.lineHighlightBackground': '#1e293b55',
        'editor.selectionBackground': '#0284c755',
        'editorCursor.foreground': '#38bdf8',
        'editorIndentGuide.background1': '#1e293b',
        'editorIndentGuide.activeBackground1': '#334155',
      },
    });
    monaco.editor.setTheme('pysql-dark');

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      runRef.current();
    });
    editor.addCommand(
      monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter,
      () => {
        submitRef.current();
      }
    );
  };

  const tabSpaces = language === 'python' ? '    ' : '  ';

  const handleFallbackKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        onSubmit();
      } else {
        onRun();
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const nextValue = code.slice(0, start) + tabSpaces + code.slice(end);
      onChange(nextValue);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + tabSpaces.length;
      });
    }
  };

  const lineCount = Math.max(code.split('\n').length, 1);

  return (
    <section className="flex h-full flex-col bg-[#0f172a] overflow-hidden">
      {/* Editor Toolbar */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-slate-800 bg-[#131d31] px-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-mono-code text-xs font-medium text-slate-300 whitespace-nowrap shrink-0">
            {language === 'python' ? 'solution.py' : 'query.sql'}
          </span>
          {runtimeStatus && (
            <span className="inline-flex items-center gap-1.5 text-xs text-sky-300 truncate">
              <Loader2 className="h-3 w-3 animate-spin shrink-0" />
              <span className="truncate">{runtimeStatus}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onReset}
            title="Reset ke starter code"
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reset Code</span>
          </button>

          <button
            type="button"
            disabled={aiLoading !== null}
            onClick={onHint}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-slate-800/60 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {aiLoading === 'hint' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
            ) : (
              <Lightbulb className="h-3.5 w-3.5 text-amber-400" />
            )}
            <span>Hint</span>
          </button>

          <button
            type="button"
            disabled={aiLoading !== null}
            onClick={onReview}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-slate-800/60 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {aiLoading === 'review' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-sky-400" />
            )}
            <span className="hidden md:inline">Code Review</span>
            <span className="md:hidden">Review</span>
          </button>

          <span className="h-4 w-px bg-slate-700/80 mx-0.5" aria-hidden="true" />

          <button
            type="button"
            disabled={isRunning}
            onClick={onRun}
            title="Jalankan tes cepat (Ctrl+Enter)"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isRunning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5 text-emerald-400" />
            )}
            <span>Run</span>
          </button>

          <button
            type="button"
            disabled={isRunning}
            onClick={onSubmit}
            title="Submit & validasi penuh (Ctrl+Shift+Enter)"
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isRunning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            <span>Submit</span>
          </button>
        </div>
      </div>

      {/* Editor Surface */}
      <div className="relative flex-1 min-h-0 bg-[#0f172a]">
        {useFallbackEditor ? (
          <div className="flex h-full w-full overflow-hidden">
            <div
              aria-hidden="true"
              className="select-none border-r border-slate-800/80 bg-[#0c1324] px-3 py-3.5 text-right font-mono-code text-[13px] leading-6 text-slate-600 overflow-hidden"
            >
              {Array.from({ length: lineCount }, (_, idx) => (
                <div key={idx}>{idx + 1}</div>
              ))}
            </div>
            <textarea
              value={code}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={handleFallbackKeyDown}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              aria-label="Code editor"
              className="h-full w-full resize-none bg-[#0f172a] p-3.5 font-mono-code text-[13.5px] leading-6 text-slate-100 focus:outline-none"
            />
          </div>
        ) : (
          <Editor
            height="100%"
            language={language === 'sql' ? 'pgsql' : 'python'}
            value={code}
            onChange={(val) => onChange(val ?? '')}
            onMount={handleEditorMount}
            theme="vs-dark"
            loading={
              <div className="flex h-full items-center justify-center gap-2 bg-[#0f172a] text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
                <span>Memuat Monaco Editor...</span>
              </div>
            }
            options={{
              fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
              fontSize: 14,
              lineHeight: 22,
              tabSize: language === 'python' ? 4 : 2,
              insertSpaces: true,
              autoIndent: 'full',
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              automaticLayout: true,
              renderLineHighlight: 'line',
              padding: { top: 14, bottom: 14 },
              smoothScrolling: true,
              bracketPairColorization: { enabled: true },
              wordWrap: 'off',
            }}
          />
        )}
      </div>
    </section>
  );
}
