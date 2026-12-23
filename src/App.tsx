import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Download,
  Plus,
  Upload,
  X,
} from 'lucide-react';
import { AI_MODELS } from './types';
import type {
  AIErrorState,
  AIModelId,
  Language,
  PersistedAppState,
  Problem,
  ProblemProgress,
  RunResult,
} from './types';
import {
  exportStateToJson,
  loadPersistedState,
  parseImportedState,
  savePersistedState,
} from './utils/storage';
import { runPythonCode } from './runners/pyodideRunner';
import { runSQLCode } from './runners/sqlRunner';
import { ProblemPanel } from './components/ProblemPanel';
import type { LeftTab } from './components/ProblemPanel';
import { CodeEditorPanel } from './components/CodeEditorPanel';
import { ConsolePanel } from './components/ConsolePanel';
import { NewProblemModal } from './components/NewProblemModal';
import { HistoryDrawer } from './components/HistoryDrawer';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error' | 'info';
}

export default function App() {
  const [appState, setAppState] = useState<PersistedAppState>(() => loadPersistedState());
  const [leftTab, setLeftTab] = useState<LeftTab>('description');
  const [runResult, setRunResult] = useState<RunResult | null>(null);
  const [runSeq, setRunSeq] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [runtimeStatus, setRuntimeStatus] = useState<string | null>(null);
  const isRunningRef = useRef(false);

  const [aiLoading, setAiLoading] = useState<'hint' | 'review' | null>(null);
  const [aiError, setAiError] = useState<AIErrorState | null>(null);
  const [lastFailedAiAction, setLastFailedAiAction] = useState<'hint' | 'review' | null>(null);

  const [newProblemOpen, setNewProblemOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Split-screen ratios (percentages)
  const [leftWidthPct, setLeftWidthPct] = useState(44);
  const [editorHeightPct, setEditorHeightPct] = useState(58);
  const [draggingAxis, setDraggingAxis] = useState<'horizontal' | 'vertical' | null>(null);

  const workspaceRef = useRef<HTMLDivElement>(null);
  const rightPaneRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Persist to localStorage whenever appState changes
  useEffect(() => {
    savePersistedState(appState);
  }, [appState]);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = Date.now();
    setToast({ id, text, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3600);
  }, []);

  const activeProblem: Problem = useMemo(() => {
    return (
      appState.problems.find((p) => p.id === appState.activeProblemId) ||
      appState.problems[0]
    );
  }, [appState.problems, appState.activeProblemId]);

  const activeProgress: ProblemProgress = useMemo(() => {
    return (
      appState.progress[activeProblem.id] || {
        code: activeProblem.starterCode,
        status: 'Unattempted',
        updatedAt: new Date().toISOString(),
      }
    );
  }, [appState.progress, activeProblem]);

  const solvedCount = useMemo(() => {
    return appState.problems.filter((p) => appState.progress[p.id]?.status === 'Solved').length;
  }, [appState.problems, appState.progress]);

  // Drag-to-resize handlers
  useEffect(() => {
    if (!draggingAxis) return;

    const handlePointerMove = (e: MouseEvent) => {
      if (draggingAxis === 'horizontal' && workspaceRef.current) {
        const rect = workspaceRef.current.getBoundingClientRect();
        const rawPct = ((e.clientX - rect.left) / rect.width) * 100;
        setLeftWidthPct(Math.min(68, Math.max(26, rawPct)));
      } else if (draggingAxis === 'vertical' && rightPaneRef.current) {
        const rect = rightPaneRef.current.getBoundingClientRect();
        const rawPct = ((e.clientY - rect.top) / rect.height) * 100;
        setEditorHeightPct(Math.min(78, Math.max(28, rawPct)));
      }
    };

    const handlePointerUp = () => {
      setDraggingAxis(null);
    };

    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('mouseup', handlePointerUp);
    return () => {
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('mouseup', handlePointerUp);
    };
  }, [draggingAxis]);

  const handleSelectProblem = useCallback((problemId: string) => {
    setAppState((prev) => ({
      ...prev,
      activeProblemId: problemId,
    }));
    setRunResult(null);
    setAiError(null);
    setLeftTab('description');
  }, []);

  const handleHeaderLanguageChange = (nextLang: Language) => {
    if (nextLang === activeProblem.language) return;
    const match = appState.problems.find((p) => p.language === nextLang);
    if (match) {
      handleSelectProblem(match.id);
    } else {
      setNewProblemOpen(true);
    }
  };

  const handleModelChange = (nextModel: AIModelId) => {
    setAppState((prev) => ({
      ...prev,
      selectedModel: nextModel,
    }));
  };

  const handleCodeChange = useCallback(
    (nextCode: string) => {
      setAppState((prev) => {
        const existing = prev.progress[activeProblem.id];
        return {
          ...prev,
          progress: {
            ...prev.progress,
            [activeProblem.id]: {
              ...(existing || {
                status: 'Unattempted',
              }),
              code: nextCode,
              updatedAt: new Date().toISOString(),
            },
          },
        };
      });
    },
    [activeProblem.id]
  );

  const handleResetCode = () => {
    handleCodeChange(activeProblem.starterCode);
    setRunResult(null);
    showToast('Kode dikembalikan ke starter code.', 'info');
  };

  const handleExecute = useCallback(
    async (mode: 'run' | 'submit') => {
      if (isRunningRef.current) return;
      isRunningRef.current = true;
      setIsRunning(true);
      setRuntimeStatus(
        activeProblem.language === 'python'
          ? 'Menyiapkan runtime Python (Pyodide)...'
          : 'Menyiapkan PostgreSQL WASM (PGlite)...'
      );

      const currentProblem = activeProblem;
      const currentCode = activeProgress.code;

      try {
        const result: RunResult =
          currentProblem.language === 'python'
            ? await runPythonCode(currentProblem, currentCode, mode, (s) =>
                setRuntimeStatus(s)
              )
            : await runSQLCode(currentProblem, currentCode, mode, (s) =>
                setRuntimeStatus(s)
              );

        setRunResult(result);
        setRunSeq((n) => n + 1);

        // Update progress status
        setAppState((prev) => {
          const existing = prev.progress[currentProblem.id] || {
            code: currentCode,
            status: 'Unattempted',
            updatedAt: new Date().toISOString(),
          };

          const solvedNow = result.verdict === 'Accepted' && mode === 'submit';
          const nextStatus =
            existing.status === 'Solved' || solvedNow ? 'Solved' : 'Attempted';

          return {
            ...prev,
            progress: {
              ...prev.progress,
              [currentProblem.id]: {
                ...existing,
                code: currentCode,
                status: nextStatus,
                updatedAt: new Date().toISOString(),
                solvedAt: solvedNow
                  ? new Date().toISOString()
                  : existing.solvedAt,
              },
            },
          };
        });

        if (result.verdict === 'Accepted' && mode === 'submit') {
          showToast('Accepted! Soal ditandai sebagai Solved.', 'success');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (currentProblem.language === 'python') {
          setRunResult({
            language: 'python',
            mode,
            verdict: 'Runtime Error',
            passedCount: 0,
            totalCount: currentProblem.testCases.length,
            durationMs: 0,
            globalError: msg,
            cases: [],
          });
        } else {
          setRunResult({
            language: 'sql',
            mode,
            verdict: 'Runtime Error',
            durationMs: 0,
            error: msg,
            expected: null,
            actual: null,
          });
        }
        setRunSeq((n) => n + 1);
      } finally {
        isRunningRef.current = false;
        setIsRunning(false);
        setRuntimeStatus(null);
      }
    },
    [activeProblem, activeProgress.code, showToast]
  );

  const handleRequestHint = async (overrideModel?: AIModelId) => {
    const modelToUse = overrideModel || appState.selectedModel;
    if (overrideModel && overrideModel !== appState.selectedModel) {
      handleModelChange(overrideModel);
    }

    setLeftTab('ai');
    setAiLoading('hint');
    setAiError(null);
    setLastFailedAiAction(null);

    try {
      const response = await fetch('/api/ai/hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problem: {
            language: activeProblem.language,
            title: activeProblem.title,
            topic: activeProblem.topic,
            difficulty: activeProblem.difficulty,
            description: activeProblem.description,
            schemaSQL: activeProblem.language === 'sql' ? activeProblem.schemaSQL : undefined,
          },
          userCode: activeProgress.code,
          model: modelToUse,
        }),
      });

      const data = (await response.json()) as {
        content?: string;
        model?: AIModelId;
        error?: string;
        isRateLimit?: boolean;
      };

      if (!response.ok || !data.content) {
        setLastFailedAiAction('hint');
        setAiError({
          message: data.error || 'Gagal meminta Hint.',
          isRateLimit: Boolean(data.isRateLimit || response.status === 429),
          model: data.model || modelToUse,
          status: response.status,
        });
        return;
      }

      setAppState((prev) => ({
        ...prev,
        progress: {
          ...prev.progress,
          [activeProblem.id]: {
            ...activeProgress,
            lastHint: data.content,
            lastHintModel: data.model || modelToUse,
            updatedAt: new Date().toISOString(),
          },
        },
      }));
    } catch (err) {
      setLastFailedAiAction('hint');
      setAiError({
        message: err instanceof Error ? err.message : 'Gagal menghubungi server AI.',
        isRateLimit: false,
        model: modelToUse,
      });
    } finally {
      setAiLoading(null);
    }
  };

  const handleRequestReview = async (overrideModel?: AIModelId) => {
    const modelToUse = overrideModel || appState.selectedModel;
    if (overrideModel && overrideModel !== appState.selectedModel) {
      handleModelChange(overrideModel);
    }

    setLeftTab('ai');
    setAiLoading('review');
    setAiError(null);
    setLastFailedAiAction(null);

    let lastRunSummary = '';
    if (runResult) {
      if (runResult.language === 'python') {
        lastRunSummary = `Verdict: ${runResult.verdict} (${runResult.passedCount}/${runResult.totalCount} test cases passed in ${runResult.durationMs}ms).${
          runResult.globalError ? ` Error: ${runResult.globalError}` : ''
        }`;
      } else {
        lastRunSummary = `Verdict: ${runResult.verdict} (${runResult.durationMs}ms).${
          runResult.diffSummary ? ` Diff: ${runResult.diffSummary}` : ''
        }${runResult.error ? ` Error: ${runResult.error}` : ''}`;
      }
    }

    try {
      const response = await fetch('/api/ai/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problem: {
            language: activeProblem.language,
            title: activeProblem.title,
            topic: activeProblem.topic,
            difficulty: activeProblem.difficulty,
            description: activeProblem.description,
            schemaSQL: activeProblem.language === 'sql' ? activeProblem.schemaSQL : undefined,
            referenceSolution: activeProblem.referenceSolution,
          },
          userCode: activeProgress.code,
          lastRunSummary,
          model: modelToUse,
        }),
      });

      const data = (await response.json()) as {
        content?: string;
        model?: AIModelId;
        error?: string;
        isRateLimit?: boolean;
      };

      if (!response.ok || !data.content) {
        setLastFailedAiAction('review');
        setAiError({
          message: data.error || 'Gagal melakukan Code Review.',
          isRateLimit: Boolean(data.isRateLimit || response.status === 429),
          model: data.model || modelToUse,
          status: response.status,
        });
        return;
      }

      setAppState((prev) => ({
        ...prev,
        progress: {
          ...prev.progress,
          [activeProblem.id]: {
            ...activeProgress,
            lastReview: data.content,
            lastReviewModel: data.model || modelToUse,
            updatedAt: new Date().toISOString(),
          },
        },
      }));
    } catch (err) {
      setLastFailedAiAction('review');
      setAiError({
        message: err instanceof Error ? err.message : 'Gagal menghubungi server AI.',
        isRateLimit: false,
        model: modelToUse,
      });
    } finally {
      setAiLoading(null);
    }
  };

  const handleProblemCreated = (newProblem: Problem) => {
    setAppState((prev) => ({
      ...prev,
      activeProblemId: newProblem.id,
      problems: [newProblem, ...prev.problems],
      progress: {
        ...prev.progress,
        [newProblem.id]: {
          code: newProblem.starterCode,
          status: 'Unattempted',
          updatedAt: new Date().toISOString(),
        },
      },
    }));
    setRunResult(null);
    setAiError(null);
    setLeftTab('description');
    showToast(`Soal baru "${newProblem.title}" berhasil dibuat.`, 'success');
  };

  const handleDeleteProblem = (problemId: string) => {
    setAppState((prev) => {
      if (prev.problems.length <= 1) return prev;
      const nextProblems = prev.problems.filter((p) => p.id !== problemId);
      const nextProgress = { ...prev.progress };
      delete nextProgress[problemId];
      const nextActive =
        prev.activeProblemId === problemId ? nextProblems[0].id : prev.activeProblemId;
      return {
        ...prev,
        activeProblemId: nextActive,
        problems: nextProblems,
        progress: nextProgress,
      };
    });
    if (problemId === activeProblem.id) {
      setRunResult(null);
      setAiError(null);
    }
    showToast('Soal dihapus dari riwayat lokal.', 'info');
  };

  const handleExportJson = () => {
    exportStateToJson(appState);
    showToast('Backup progres berhasil diunduh (.json).', 'success');
  };

  const handleTriggerImport = () => {
    fileInputRef.current?.click();
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const imported = parseImportedState(text);
      setAppState(imported.state);
      setRunResult(null);
      setAiError(null);
      setLeftTab('description');
      showToast(
        `Berhasil memulihkan ${imported.problemCount} soal (${imported.solvedCount} Solved).`,
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal mengimpor file JSON.',
        'error'
      );
    }
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0b1120] text-slate-100">
      {/* Hidden Import JSON input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleImportFileChange}
        className="hidden"
      />

      {/* Top Header Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-800 bg-[#0b1120] px-4 lg:px-5">
        {/* Zone 1: Brand + Language + Model */}
        <div className="flex items-center gap-4 min-w-0">
          <span className="font-display text-base font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0">
            PySQL Drill
          </span>

          <span className="h-4 w-px bg-slate-800 hidden sm:block" aria-hidden="true" />

          <div className="flex items-center gap-2">
            <label htmlFor="header-lang-select" className="sr-only">
              Pilih Bahasa
            </label>
            <select
              id="header-lang-select"
              value={activeProblem.language}
              onChange={(e) => handleHeaderLanguageChange(e.target.value as Language)}
              className="rounded-md border border-slate-800 bg-[#131d31] px-2.5 py-1.5 text-xs font-medium text-slate-100 focus:border-sky-500 focus:outline-none cursor-pointer"
            >
              <option value="python">Python</option>
              <option value="sql">SQL (PostgreSQL)</option>
            </select>

            <label htmlFor="header-model-select" className="sr-only">
              Pilih Model AI
            </label>
            <select
              id="header-model-select"
              value={appState.selectedModel}
              onChange={(e) => handleModelChange(e.target.value as AIModelId)}
              title="Model AI Free Tier"
              className="hidden sm:block rounded-md border border-slate-800 bg-[#131d31] px-2.5 py-1.5 font-mono-code text-xs text-slate-200 focus:border-sky-500 focus:outline-none cursor-pointer"
            >
              {AI_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Zone 2 & 3: Bank Soal, Backup JSON, Primary New Problem CTA */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-[#131d31] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-700 hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookOpen className="h-3.5 w-3.5 text-slate-400" />
            <span>Bank Soal</span>
            <span className="font-mono-code text-slate-400">
              {solvedCount}/{appState.problems.length}
            </span>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            title="Unduh seluruh progres dan bank soal (.json)"
            className="hidden md:inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export JSON</span>
          </button>

          <button
            type="button"
            onClick={handleTriggerImport}
            title="Pulihkan progres dari file backup (.json)"
            className="hidden md:inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Import JSON</span>
          </button>

          <button
            type="button"
            onClick={() => setNewProblemOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-sky-500 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Problem</span>
          </button>
        </div>
      </header>

      {/* Main Resizable Split-Screen Workspace */}
      <main
        ref={workspaceRef}
        className="relative flex flex-1 min-h-0 flex-col lg:flex-row overflow-y-auto lg:overflow-hidden"
      >
        {/* Drag overlay to keep mouse tracking smooth over Monaco */}
        {draggingAxis && (
          <div
            className={`fixed inset-0 z-40 ${
              draggingAxis === 'horizontal' ? 'cursor-col-resize' : 'cursor-row-resize'
            }`}
          />
        )}

        {/* Left Pane: Problem Description & AI Review */}
        <div
          style={{ flexBasis: `${leftWidthPct}%` }}
          className="min-h-[300px] lg:min-h-0 lg:h-full lg:shrink-0 lg:grow-0 min-w-0 border-b border-slate-800 lg:border-b-0 overflow-hidden"
        >
          <ProblemPanel
            problem={activeProblem}
            progress={activeProgress}
            activeTab={leftTab}
            onTabChange={setLeftTab}
            onRequestHint={handleRequestHint}
            onRequestReview={handleRequestReview}
            aiLoading={aiLoading}
            aiError={aiError}
            lastFailedAiAction={lastFailedAiAction}
            onDismissAiError={() => setAiError(null)}
          />
        </div>

        {/* Horizontal Resize Handle (Desktop) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize problem and editor panes"
          title="Geser untuk mengubah lebar panel (klik ganda untuk reset)"
          onMouseDown={() => setDraggingAxis('horizontal')}
          onDoubleClick={() => setLeftWidthPct(44)}
          className="hidden lg:flex w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-[#0b1120] border-x border-slate-800/80 transition-colors hover:bg-sky-500/30"
        />

        {/* Right Column: Code Editor + Console */}
        <div
          ref={rightPaneRef}
          className="flex flex-1 min-w-0 min-h-[520px] lg:min-h-0 flex-col overflow-hidden"
        >
          {/* Top-Right Pane: Code Editor */}
          <div
            style={{ flexBasis: `${editorHeightPct}%` }}
            className="min-h-[240px] shrink-0 grow-0 overflow-hidden"
          >
            <CodeEditorPanel
              language={activeProblem.language}
              code={activeProgress.code}
              onChange={handleCodeChange}
              onReset={handleResetCode}
              onHint={() => handleRequestHint()}
              onReview={() => handleRequestReview()}
              onRun={() => handleExecute('run')}
              onSubmit={() => handleExecute('submit')}
              isRunning={isRunning}
              runtimeStatus={runtimeStatus}
              aiLoading={aiLoading}
            />
          </div>

          {/* Vertical Resize Handle */}
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize editor and console panes"
            title="Geser untuk mengubah tinggi console (klik ganda untuk reset)"
            onMouseDown={() => setDraggingAxis('vertical')}
            onDoubleClick={() => setEditorHeightPct(58)}
            className="h-1.5 shrink-0 cursor-row-resize bg-[#0b1120] border-y border-slate-800/80 transition-colors hover:bg-sky-500/30"
          />

          {/* Bottom-Right Pane: Console & Test Results */}
          <div className="flex-1 min-h-[220px] overflow-hidden">
            <ConsolePanel
              result={runResult}
              runSeq={runSeq}
              isRunning={isRunning}
              runtimeStatus={runtimeStatus}
            />
          </div>
        </div>
      </main>

      {/* Modals & Drawers */}
      <NewProblemModal
        open={newProblemOpen}
        defaultLanguage={activeProblem.language}
        selectedModel={appState.selectedModel}
        onModelChange={handleModelChange}
        onClose={() => setNewProblemOpen(false)}
        onProblemCreated={handleProblemCreated}
      />

      <HistoryDrawer
        open={historyOpen}
        problems={appState.problems}
        progress={appState.progress}
        activeProblemId={activeProblem.id}
        onClose={() => setHistoryOpen(false)}
        onSelectProblem={handleSelectProblem}
        onDeleteProblem={handleDeleteProblem}
        onExportJson={handleExportJson}
        onTriggerImportJson={handleTriggerImport}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-4 right-4 z-50 flex items-center gap-2.5 rounded-lg border px-4 py-2.5 text-xs font-medium shadow-xl ${
            toast.tone === 'success'
              ? 'border-emerald-500/35 bg-emerald-950/90 text-emerald-100'
              : toast.tone === 'error'
                ? 'border-rose-500/35 bg-rose-950/90 text-rose-100'
                : 'border-slate-700 bg-slate-900/95 text-slate-100'
          }`}
        >
          {toast.tone === 'success' && (
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          )}
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup notifikasi"
            className="ml-1 text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
