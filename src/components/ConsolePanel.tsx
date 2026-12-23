import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Terminal,
  XCircle,
} from 'lucide-react';
import type {
  ExecutionVerdict,
  RunResult,
  SQLCellValue,
  SQLResultTable,
} from '../types';

interface ConsolePanelProps {
  result: RunResult | null;
  runSeq: number;
  isRunning: boolean;
  runtimeStatus: string | null;
}

function verdictStyle(verdict: ExecutionVerdict): {
  textClass: string;
  icon: typeof CheckCircle2;
} {
  switch (verdict) {
    case 'Accepted':
      return { textClass: 'text-emerald-400', icon: CheckCircle2 };
    case 'Wrong Answer':
      return { textClass: 'text-rose-400', icon: XCircle };
    case 'Syntax Error':
      return { textClass: 'text-amber-400', icon: AlertCircle };
    case 'Runtime Error':
      return { textClass: 'text-rose-400', icon: AlertCircle };
  }
}

function formatJsonValue(value: unknown): string {
  if (value === undefined) return 'undefined';
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function formatSqlCell(cell: SQLCellValue): string {
  if (cell === null || cell === undefined) return 'NULL';
  return String(cell);
}

function SQLResultGrid({
  title,
  table,
  compareAgainst,
}: {
  title: string;
  table: SQLResultTable | null;
  compareAgainst?: SQLResultTable | null;
}) {
  if (!table) {
    return (
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-slate-400">{title}</p>
        <div className="rounded-lg border border-slate-800 bg-[#0b1120] p-3 text-xs text-slate-500">
          Tidak ada hasil tabel.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5 min-w-0">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-300">{title}</span>
        <span className="font-mono-code text-slate-500">
          {table.rows.length} baris · {table.columns.length} kolom
        </span>
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0b1120]">
        {table.columns.length === 0 ? (
          <div className="p-3 text-xs text-slate-500">
            Query tidak mengembalikan kolom (0 rows returned).
          </div>
        ) : (
          <table className="w-full border-collapse text-left font-mono-code text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-900/80">
                {table.columns.map((col, idx) => {
                  const expCol = compareAgainst?.columns[idx];
                  const colMismatch =
                    Boolean(compareAgainst) &&
                    (expCol === undefined ||
                      expCol.trim().toLowerCase() !== col.trim().toLowerCase());
                  return (
                    <th
                      key={`${col}-${idx}`}
                      className={`px-3 py-2 font-semibold whitespace-nowrap ${
                        colMismatch ? 'text-rose-300 bg-rose-950/30' : 'text-slate-300'
                      }`}
                    >
                      {col}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {table.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={table.columns.length}
                    className="px-3 py-3 text-slate-500 italic"
                  >
                    (0 baris)
                  </td>
                </tr>
              ) : (
                table.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-800/30">
                    {row.map((cell, cIdx) => {
                      const refCell = compareAgainst?.rows[rIdx]?.[cIdx];
                      const cellMismatch =
                        Boolean(compareAgainst) &&
                        (compareAgainst?.rows[rIdx] === undefined ||
                          String(refCell ?? '__NULL__') !== String(cell ?? '__NULL__'));
                      const isNull = cell === null || cell === undefined;
                      return (
                        <td
                          key={cIdx}
                          className={`px-3 py-1.5 whitespace-nowrap ${
                            cellMismatch
                              ? 'bg-rose-950/35 text-rose-200'
                              : isNull
                                ? 'italic text-slate-500'
                                : 'text-slate-200'
                          }`}
                        >
                          {formatSqlCell(cell)}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function ConsolePanel({
  result,
  runSeq,
  isRunning,
  runtimeStatus,
}: ConsolePanelProps) {
  const [selectedCaseIdx, setSelectedCaseIdx] = useState(0);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (result?.language === 'python' && result.cases.length > 0) {
      const firstFailed = result.cases.findIndex((c) => !c.passed);
      setSelectedCaseIdx(firstFailed >= 0 ? firstFailed : 0);
    } else {
      setSelectedCaseIdx(0);
    }
    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0;
    }
  }, [result, runSeq]);

  return (
    <section className="flex h-full flex-col bg-[#0f172a] overflow-hidden">
      {/* Console Header */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-slate-800 bg-[#131d31] px-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
          <Terminal className="h-3.5 w-3.5 text-slate-400" />
          <span>Console &amp; Test Results</span>
        </div>

        {result && !isRunning && (
          <div className="flex items-center gap-3 text-xs font-mono-code">
            {runSeq > 0 && <span className="text-slate-500">#{runSeq}</span>}
            {result.language === 'python' && result.totalCount > 0 && (
              <span className="text-slate-400">
                {result.passedCount} / {result.totalCount} Passed
              </span>
            )}
            <span className="text-slate-500">{result.durationMs} ms</span>
          </div>
        )}
      </div>

      {/* Console Body */}
      <div ref={bodyRef} className="flex-1 overflow-y-auto px-5 py-4">
        {isRunning ? (
          <div className="flex h-full min-h-[120px] flex-col items-center justify-center gap-2.5 text-center">
            <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
            <p className="text-sm font-medium text-slate-200">
              {runtimeStatus || 'Menjalankan kode di browser...'}
            </p>
            <p className="text-xs text-slate-500">
              Eksekusi 100% client-side menggunakan WebAssembly.
            </p>
          </div>
        ) : !result ? (
          <div className="flex h-full min-h-[120px] flex-col items-center justify-center gap-1.5 text-center">
            <p className="text-sm font-medium text-slate-300">
              Siap menjalankan kode Anda
            </p>
            <p className="text-xs text-slate-500">
              Tekan <span className="font-mono-code text-slate-300">Run</span> (Ctrl+Enter) untuk uji cepat atau{' '}
              <span className="font-mono-code text-slate-300">Submit</span> (Ctrl+Shift+Enter) untuk validasi penuh.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Verdict Row */}
            {(() => {
              const style = verdictStyle(result.verdict);
              const Icon = style.icon;
              return (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon className={`h-5 w-5 ${style.textClass}`} />
                    <span className={`font-display text-base font-bold ${style.textClass}`}>
                      {result.verdict}
                    </span>
                    <span className="text-xs text-slate-500">
                      · {result.mode === 'submit' ? 'Full Submit' : 'Quick Run'}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* PYTHON CONSOLE VIEW */}
            {result.language === 'python' && (
              <div className="space-y-4">
                {result.globalError && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-rose-300">Traceback / Error</p>
                    <pre className="overflow-x-auto rounded-lg border border-rose-500/30 bg-rose-950/25 p-3.5 font-mono-code text-xs leading-relaxed text-rose-200">
                      {result.globalError}
                    </pre>
                  </div>
                )}

                {result.globalStdout && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-slate-400">Stdout</p>
                    <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0b1120] p-3 font-mono-code text-xs text-slate-300">
                      {result.globalStdout}
                    </pre>
                  </div>
                )}

                {result.cases.length > 0 && (
                  <div className="space-y-3">
                    {/* Case selector tabs */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {result.cases.map((tc, idx) => {
                        const active = idx === selectedCaseIdx;
                        return (
                          <button
                            key={tc.index}
                            type="button"
                            onClick={() => setSelectedCaseIdx(idx)}
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              active
                                ? 'border-slate-600 bg-slate-800 text-slate-100'
                                : 'border-slate-800 bg-[#0b1120] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                            }`}
                          >
                            {tc.passed ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5 text-rose-400" />
                            )}
                            <span>Case {idx + 1}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Active Case Details */}
                    {(() => {
                      const activeCase = result.cases[selectedCaseIdx] || result.cases[0];
                      if (!activeCase) return null;
                      return (
                        <div className="space-y-3 rounded-lg border border-slate-800 bg-[#0b1120] p-4">
                          <div className="space-y-1">
                            <p className="text-xs font-medium text-slate-400">Input</p>
                            <div className="rounded-md border border-slate-800/80 bg-[#0f172a] px-3 py-2 font-mono-code text-xs text-slate-200 overflow-x-auto">
                              {Object.entries(activeCase.input)
                                .map(([k, v]) => `${k} = ${formatJsonValue(v)}`)
                                .join(', ')}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                            <div className="space-y-1">
                              <p className="text-xs font-medium text-slate-400">Expected Output</p>
                              <div className="rounded-md border border-slate-800/80 bg-[#0f172a] px-3 py-2 font-mono-code text-xs text-emerald-300 overflow-x-auto">
                                {formatJsonValue(activeCase.expected)}
                              </div>
                            </div>
                            <div className="space-y-1">
                              <p className="text-xs font-medium text-slate-400">Your Output</p>
                              <div
                                className={`rounded-md border px-3 py-2 font-mono-code text-xs overflow-x-auto ${
                                  activeCase.passed
                                    ? 'border-emerald-500/25 bg-emerald-950/20 text-emerald-200'
                                    : 'border-rose-500/30 bg-rose-950/25 text-rose-200'
                                }`}
                              >
                                {activeCase.error
                                  ? '(Runtime Error)'
                                  : formatJsonValue(activeCase.actual)}
                              </div>
                            </div>
                          </div>

                          {activeCase.stdout && (
                            <div className="space-y-1">
                              <p className="text-xs font-medium text-slate-400">Stdout</p>
                              <pre className="rounded-md border border-slate-800/80 bg-[#0f172a] px-3 py-2 font-mono-code text-xs text-slate-300 overflow-x-auto">
                                {activeCase.stdout}
                              </pre>
                            </div>
                          )}

                          {activeCase.error && (
                            <div className="space-y-1">
                              <p className="text-xs font-medium text-rose-300">Traceback</p>
                              <pre className="rounded-md border border-rose-500/30 bg-rose-950/25 px-3 py-2 font-mono-code text-xs text-rose-200 overflow-x-auto">
                                {activeCase.error}
                              </pre>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}

            {/* SQL CONSOLE VIEW */}
            {result.language === 'sql' && (
              <div className="space-y-4">
                {result.error && (
                  <pre className="overflow-x-auto rounded-lg border border-rose-500/30 bg-rose-950/25 p-3.5 font-mono-code text-xs leading-relaxed text-rose-200">
                    {result.error}
                  </pre>
                )}

                {result.diffSummary && (
                  <p className="rounded-lg border border-rose-500/25 bg-rose-950/20 px-3.5 py-2.5 text-xs leading-relaxed text-rose-200">
                    {result.diffSummary}
                  </p>
                )}

                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                  <SQLResultGrid
                    title="Your Output"
                    table={result.actual}
                    compareAgainst={result.verdict === 'Wrong Answer' ? result.expected : null}
                  />
                  <SQLResultGrid
                    title="Expected Output (Reference Query)"
                    table={result.expected}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
