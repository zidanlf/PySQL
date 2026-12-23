import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  Lightbulb,
  Loader2,
  Sparkles,
  Table2,
} from 'lucide-react';
import type {
  AIErrorState,
  AIModelId,
  Problem,
  ProblemProgress,
  SQLCellValue,
} from '../types';
import { RateLimitBanner } from './RateLimitBanner';

export type LeftTab = 'description' | 'ai';

interface ProblemPanelProps {
  problem: Problem;
  progress: ProblemProgress;
  activeTab: LeftTab;
  onTabChange: (tab: LeftTab) => void;
  onRequestHint: (overrideModel?: AIModelId) => void;
  onRequestReview: (overrideModel?: AIModelId) => void;
  aiLoading: 'hint' | 'review' | null;
  aiError: AIErrorState | null;
  lastFailedAiAction: 'hint' | 'review' | null;
  onDismissAiError: () => void;
}

function difficultyTextClass(difficulty: Problem['difficulty']): string {
  switch (difficulty) {
    case 'Easy':
      return 'text-emerald-400';
    case 'Medium':
      return 'text-amber-400';
    case 'Hard':
      return 'text-rose-400';
  }
}

function formatCell(val: SQLCellValue): string {
  if (val === null || val === undefined) return 'NULL';
  return String(val);
}

export function ProblemPanel({
  problem,
  progress,
  activeTab,
  onTabChange,
  onRequestHint,
  onRequestReview,
  aiLoading,
  aiError,
  lastFailedAiAction,
  onDismissAiError,
}: ProblemPanelProps) {
  const [showDdl, setShowDdl] = useState(false);

  return (
    <section className="flex h-full flex-col bg-[#0f172a] overflow-hidden">
      {/* Pane Tabs */}
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-slate-800 px-4">
        <div className="flex items-center gap-6 h-full" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'description'}
            onClick={() => onTabChange('description')}
            className={`relative flex h-full items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'description'
                ? 'text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Description
            {activeTab === 'description' && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-sky-400" />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'ai'}
            onClick={() => onTabChange('ai')}
            className={`relative flex h-full items-center gap-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'ai'
                ? 'text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <span>AI Review / Hint</span>
            {aiLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />}
            {activeTab === 'ai' && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-sky-400" />
            )}
          </button>
        </div>

        {/* Clean unboxed status indicator */}
        <div className="flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0">
          {progress.status === 'Solved' ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-emerald-400">Solved</span>
            </>
          ) : progress.status === 'Attempted' ? (
            <>
              <Clock className="h-3.5 w-3.5 text-amber-400" />
              <span className="text-amber-400">Attempted</span>
            </>
          ) : (
            <>
              <Circle className="h-3 w-3 text-slate-600" />
              <span className="text-slate-500">Unattempted</span>
            </>
          )}
        </div>
      </div>

      {/* Scrollable Pane Body */}
      <div className="flex-1 overflow-y-auto px-6 py-5">
        {activeTab === 'description' ? (
          <div className="space-y-6">
            {/* Problem Title + Unboxed Metadata Line */}
            <header className="space-y-2">
              <h1
                className="font-display text-xl font-bold tracking-tight text-slate-50 leading-snug"
                style={{ textWrap: 'balance' }}
              >
                {problem.title}
              </h1>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                <span className={`font-semibold ${difficultyTextClass(problem.difficulty)}`}>
                  {problem.difficulty}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-slate-300">{problem.topic}</span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="font-mono-code text-slate-400">
                  {problem.language === 'python' ? 'Python 3' : 'PostgreSQL 16'}
                </span>
              </div>
            </header>

            <hr className="border-slate-800/80" />

            {/* Markdown Description */}
            <div className="ide-prose">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{problem.description}</ReactMarkdown>
            </div>

            {/* Python Examples */}
            {problem.language === 'python' && problem.examples.length > 0 && (
              <div className="space-y-4 pt-2">
                <h2 className="font-display text-sm font-semibold text-slate-200">
                  Contoh Input &amp; Output
                </h2>
                <div className="space-y-3">
                  {problem.examples.map((ex, index) => (
                    <div
                      key={index}
                      className="rounded-lg border border-slate-800 bg-[#0b1120] p-4 space-y-2"
                    >
                      <p className="text-xs font-semibold text-slate-400">
                        Example {index + 1}
                      </p>
                      <div className="space-y-1.5 font-mono-code text-[13px]">
                        <div className="flex gap-2">
                          <span className="text-slate-500 select-none shrink-0">Input:</span>
                          <span className="text-slate-200 break-all">{ex.input}</span>
                        </div>
                        <div className="flex gap-2">
                          <span className="text-slate-500 select-none shrink-0">Output:</span>
                          <span className="text-emerald-300 break-all">{ex.output}</span>
                        </div>
                      </div>
                      {ex.explanation && (
                        <p className="pt-1 text-xs leading-relaxed text-slate-400">
                          <span className="font-medium text-slate-300">Penjelasan: </span>
                          {ex.explanation}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* SQL Schema & Sample Data Preview */}
            {problem.language === 'sql' && (
              <div className="space-y-5 pt-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Table2 className="h-4 w-4 text-sky-400" />
                    <h2 className="font-display text-sm font-semibold text-slate-200">
                      Schema &amp; Preview Data Sampel
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowDdl((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 transition-colors hover:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {showDdl ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                    {showDdl ? 'Sembunyikan DDL' : 'Lihat DDL SQL'}
                  </button>
                </div>

                {showDdl && (
                  <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0b1120] p-3.5 font-mono-code text-xs leading-relaxed text-slate-300">
                    <code>{problem.schemaSQL}</code>
                  </pre>
                )}

                {problem.tablesPreview.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Preview tabel tidak tersedia. Klik &ldquo;Lihat DDL SQL&rdquo; di atas untuk melihat definisi tabel.
                  </p>
                ) : (
                  <div className="space-y-5">
                    {problem.tablesPreview.map((tbl) => (
                      <div key={tbl.tableName} className="space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono-code font-semibold text-sky-300">
                            {tbl.tableName}
                          </span>
                          <span className="font-mono-code text-slate-500">
                            {tbl.rows.length} baris
                          </span>
                        </div>
                        <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0b1120]">
                          <table className="w-full border-collapse text-left font-mono-code text-xs">
                            <thead>
                              <tr className="border-b border-slate-800 bg-slate-900/70">
                                {tbl.columns.map((col) => (
                                  <th
                                    key={col}
                                    className="px-3 py-2 font-semibold text-slate-300 whitespace-nowrap"
                                  >
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/70">
                              {tbl.rows.map((row, rIdx) => (
                                <tr key={rIdx} className="hover:bg-slate-800/30">
                                  {row.map((cell, cIdx) => {
                                    const isNumeric = typeof cell === 'number';
                                    const isNull = cell === null || cell === undefined;
                                    return (
                                      <td
                                        key={cIdx}
                                        className={`px-3 py-2 whitespace-nowrap ${
                                          isNull
                                            ? 'italic text-slate-500'
                                            : isNumeric
                                              ? 'text-slate-200'
                                              : 'text-slate-300'
                                        }`}
                                      >
                                        {formatCell(cell)}
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          /* AI Review / Hint Tab */
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-100">
                  Asisten Analisis &amp; Hint
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Dapatkan petunjuk bertahap atau analisis kompleksitas &amp; efisiensi query.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={aiLoading !== null}
                  onClick={() => onRequestHint()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {aiLoading === 'hint' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
                  ) : (
                    <Lightbulb className="h-3.5 w-3.5 text-amber-400" />
                  )}
                  Minta Hint
                </button>
                <button
                  type="button"
                  disabled={aiLoading !== null}
                  onClick={() => onRequestReview()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 transition-colors hover:bg-sky-500/25 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {aiLoading === 'review' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-sky-400" />
                  )}
                  Code Review
                </button>
              </div>
            </div>

            {aiError && (
              <RateLimitBanner
                error={aiError}
                onDismiss={onDismissAiError}
                onRetryWithModel={(fallbackModel) => {
                  if (lastFailedAiAction === 'review') {
                    onRequestReview(fallbackModel);
                  } else {
                    onRequestHint(fallbackModel);
                  }
                }}
              />
            )}

            {aiLoading && (
              <div className="rounded-lg border border-slate-800 bg-[#0b1120] p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-medium text-sky-300">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {aiLoading === 'hint'
                    ? 'Menyusun petunjuk bertahap...'
                    : 'Menganalisis kompleksitas dan efisiensi kode Anda...'}
                </div>
                <div className="space-y-2 animate-pulse">
                  <div className="h-3 w-3/4 rounded bg-slate-800" />
                  <div className="h-3 w-full rounded bg-slate-800" />
                  <div className="h-3 w-5/6 rounded bg-slate-800" />
                </div>
              </div>
            )}

            {!aiLoading && !progress.lastHint && !progress.lastReview && !aiError && (
              <div className="rounded-lg border border-dashed border-slate-800 bg-[#0b1120]/60 p-8 text-center space-y-2">
                <p className="text-sm font-medium text-slate-300">
                  Belum ada Hint atau Code Review untuk soal ini
                </p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                  Gunakan tombol <span className="text-slate-300">Hint</span> jika Anda butuh arahan tanpa bocoran jawaban, atau <span className="text-slate-300">Code Review</span> untuk mengevaluasi kompleksitas Big-O / indeks SQL.
                </p>
              </div>
            )}

            {progress.lastReview && (
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <h3 className="font-display text-sm font-semibold text-sky-300">
                    Hasil Code Review
                  </h3>
                  {progress.lastReviewModel && (
                    <span className="font-mono-code text-xs text-slate-500">
                      {progress.lastReviewModel}
                    </span>
                  )}
                </div>
                <div className="ide-prose">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {progress.lastReview}
                  </ReactMarkdown>
                </div>
              </div>
            )}

            {progress.lastHint && (
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <h3 className="font-display text-sm font-semibold text-amber-300">
                    Petunjuk (Hint)
                  </h3>
                  {progress.lastHintModel && (
                    <span className="font-mono-code text-xs text-slate-500">
                      {progress.lastHintModel}
                    </span>
                  )}
                </div>
                <div className="ide-prose">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {progress.lastHint}
                  </ReactMarkdown>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
