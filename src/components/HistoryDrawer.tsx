import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  Download,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Language, Problem, ProblemProgress, ProblemStatus } from '../types';

interface HistoryDrawerProps {
  open: boolean;
  problems: Problem[];
  progress: Record<string, ProblemProgress>;
  activeProblemId: string;
  onClose: () => void;
  onSelectProblem: (problemId: string) => void;
  onDeleteProblem: (problemId: string) => void;
  onExportJson: () => void;
  onTriggerImportJson: () => void;
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function difficultyColor(diff: Problem['difficulty']): string {
  switch (diff) {
    case 'Easy':
      return 'text-emerald-400';
    case 'Medium':
      return 'text-amber-400';
    case 'Hard':
      return 'text-rose-400';
  }
}

export function HistoryDrawer({
  open,
  problems,
  progress,
  activeProblemId,
  onClose,
  onSelectProblem,
  onDeleteProblem,
  onExportJson,
  onTriggerImportJson,
}: HistoryDrawerProps) {
  const [search, setSearch] = useState('');
  const [langFilter, setLangFilter] = useState<'all' | Language>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ProblemStatus>('all');

  const stats = useMemo(() => {
    let solved = 0;
    let attempted = 0;
    for (const p of problems) {
      const st = progress[p.id]?.status;
      if (st === 'Solved') solved += 1;
      else if (st === 'Attempted') attempted += 1;
    }
    return { total: problems.length, solved, attempted };
  }, [problems, progress]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return problems.filter((p) => {
      if (langFilter !== 'all' && p.language !== langFilter) return false;
      const st = progress[p.id]?.status || 'Unattempted';
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.topic.toLowerCase().includes(q) ||
        p.difficulty.toLowerCase().includes(q)
      );
    });
  }, [problems, progress, search, langFilter, statusFilter]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-800 bg-[#0f172a] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h2
              id="history-drawer-title"
              className="font-display text-base font-bold text-slate-100"
            >
              History &amp; Bank Soal
            </h2>
            <div className="mt-1 flex items-center gap-2 font-mono-code text-xs text-slate-400">
              <span>{stats.total} Soal</span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-emerald-400">{stats.solved} Solved</span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-amber-400">{stats.attempted} Attempted</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup bank soal"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search & Filters */}
        <div className="space-y-3 border-b border-slate-800 px-5 py-3.5 bg-[#0b1120]/50">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari judul atau topik soal..."
              className="w-full rounded-lg border border-slate-800 bg-[#0b1120] py-2 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-md border border-slate-800 bg-[#0b1120] p-0.5">
              {(['all', 'python', 'sql'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setLangFilter(lang)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    langFilter === lang
                      ? 'bg-slate-800 text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {lang === 'all' ? 'Semua' : lang === 'python' ? 'Python' : 'SQL'}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | ProblemStatus)}
              className="rounded-md border border-slate-800 bg-[#0b1120] px-2.5 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="all">Semua Status</option>
              <option value="Solved">Solved</option>
              <option value="Attempted">Attempted</option>
              <option value="Unattempted">Unattempted</option>
            </select>
          </div>
        </div>

        {/* Problem List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
          {filtered.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-1.5">
              <p className="text-sm font-medium text-slate-300">
                Tidak ada soal yang cocok
              </p>
              <p className="text-xs text-slate-500">
                Ubah kata kunci pencarian atau filter di atas.
              </p>
            </div>
          ) : (
            filtered.map((p) => {
              const pr = progress[p.id];
              const status = pr?.status || 'Unattempted';
              const isActive = p.id === activeProblemId;

              return (
                <div
                  key={p.id}
                  className={`group flex items-start justify-between gap-3 px-5 py-3.5 transition-colors ${
                    isActive ? 'bg-sky-500/10' : 'hover:bg-slate-800/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectProblem(p.id);
                      onClose();
                    }}
                    className="flex flex-1 items-start gap-3 text-left min-w-0 cursor-pointer"
                  >
                    <span className="mt-0.5 shrink-0">
                      {status === 'Solved' ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      ) : status === 'Attempted' ? (
                        <Clock className="h-4 w-4 text-amber-400" />
                      ) : (
                        <Circle className="h-3.5 w-3.5 text-slate-600" />
                      )}
                    </span>

                    <div className="min-w-0 space-y-1">
                      <p
                        className={`text-sm font-medium leading-snug truncate ${
                          isActive ? 'text-sky-200' : 'text-slate-100'
                        }`}
                      >
                        {p.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-400">
                        <span className="font-mono-code text-slate-300">
                          {p.language === 'python' ? 'Python' : 'SQL'}
                        </span>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className={`font-medium ${difficultyColor(p.difficulty)}`}>
                          {p.difficulty}
                        </span>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="truncate max-w-[160px]">{p.topic}</span>
                      </div>
                      <p className="font-mono-code text-[11px] text-slate-500">
                        {formatDate(pr?.updatedAt || p.createdAt)}
                      </p>
                    </div>
                  </button>

                  {problems.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteProblem(p.id)}
                      title="Hapus soal dari riwayat"
                      aria-label={`Hapus ${p.title}`}
                      className="rounded p-1.5 text-slate-500 opacity-70 transition-colors hover:bg-rose-950/60 hover:text-rose-300 hover:opacity-100 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer Backup Actions */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-800 bg-[#0b1120] px-5 py-3.5">
          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={onTriggerImportJson}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            Import JSON
          </button>
        </div>
      </div>
    </div>
  );
}
