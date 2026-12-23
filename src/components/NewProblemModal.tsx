import { useEffect, useState } from 'react';
import { Loader2, Sparkles, X } from 'lucide-react';
import {
  AI_MODELS,
  DIFFICULTIES,
  PYTHON_TOPICS,
  SQL_TOPICS,
} from '../types';
import type {
  AIErrorState,
  AIModelId,
  Difficulty,
  Language,
  Problem,
} from '../types';
import { extractSchemaPreview } from '../runners/sqlRunner';
import { RateLimitBanner } from './RateLimitBanner';

interface NewProblemModalProps {
  open: boolean;
  defaultLanguage: Language;
  selectedModel: AIModelId;
  onModelChange: (model: AIModelId) => void;
  onClose: () => void;
  onProblemCreated: (problem: Problem) => void;
}

export function NewProblemModal({
  open,
  defaultLanguage,
  selectedModel,
  onModelChange,
  onClose,
  onProblemCreated,
}: NewProblemModalProps) {
  const [language, setLanguage] = useState<Language>(defaultLanguage);
  const [topic, setTopic] = useState<string>(
    defaultLanguage === 'python' ? PYTHON_TOPICS[0] : SQL_TOPICS[0]
  );
  const [difficulty, setDifficulty] = useState<Difficulty>('Easy');
  const [customPrompt, setCustomPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<AIErrorState | null>(null);

  useEffect(() => {
    if (open) {
      setLanguage(defaultLanguage);
      setTopic(defaultLanguage === 'python' ? PYTHON_TOPICS[0] : SQL_TOPICS[0]);
      setError(null);
    }
  }, [open, defaultLanguage]);

  if (!open) return null;

  const topics = language === 'python' ? PYTHON_TOPICS : SQL_TOPICS;

  const handleLanguageSelect = (nextLang: Language) => {
    setLanguage(nextLang);
    setTopic(nextLang === 'python' ? PYTHON_TOPICS[0] : SQL_TOPICS[0]);
  };

  const handleGenerate = async (overrideModel?: AIModelId) => {
    const modelToUse = overrideModel || selectedModel;
    if (overrideModel && overrideModel !== selectedModel) {
      onModelChange(overrideModel);
    }

    setIsGenerating(true);
    setError(null);

    try {
      const response = await fetch('/api/problems/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language,
          topic,
          difficulty,
          customPrompt: customPrompt.trim(),
          model: modelToUse,
        }),
      });

      const data = (await response.json()) as {
        problem?: Problem;
        error?: string;
        isRateLimit?: boolean;
        model?: AIModelId;
      };

      if (!response.ok || !data.problem) {
        setError({
          message: data.error || 'Gagal membuat soal baru.',
          isRateLimit: Boolean(data.isRateLimit || response.status === 429),
          model: data.model || modelToUse,
          status: response.status,
        });
        return;
      }

      let finalProblem = data.problem;

      // Hydrate SQL preview directly from SQLite WASM if AI omitted preview rows
      if (
        finalProblem.language === 'sql' &&
        finalProblem.tablesPreview.length === 0 &&
        finalProblem.schemaSQL.trim()
      ) {
        try {
          const livePreview = await extractSchemaPreview(finalProblem.schemaSQL);
          finalProblem = { ...finalProblem, tablesPreview: livePreview };
        } catch {
          // Keep original problem even if preview extraction fails
        }
      }

      setCustomPrompt('');
      onProblemCreated(finalProblem);
      onClose();
    } catch (err) {
      setError({
        message:
          err instanceof Error
            ? err.message
            : 'Tidak dapat terhubung ke server untuk membuat soal.',
        isRateLimit: false,
        model: modelToUse,
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const activeModelMeta = AI_MODELS.find((m) => m.id === selectedModel);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-problem-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-700/80 bg-[#0f172a] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h2
              id="new-problem-modal-title"
              className="font-display text-base font-bold text-slate-100"
            >
              New Problem — Generate Soal AI
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Buat soal latihan baru lengkap dengan test cases &amp; referensi solusi.
            </p>
          </div>
          <button
            type="button"
            disabled={isGenerating}
            onClick={onClose}
            aria-label="Tutup modal"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleGenerate();
          }}
          className="space-y-5 px-6 py-5"
        >
          {error && (
            <RateLimitBanner
              error={error}
              onRetryWithModel={(fallback) => handleGenerate(fallback)}
              onDismiss={() => setError(null)}
            />
          )}

          {/* Language Selector */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300">
              Bahasa Pemrograman
            </label>
            <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-800 bg-[#0b1120] p-1">
              <button
                type="button"
                onClick={() => handleLanguageSelect('python')}
                className={`rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  language === 'python'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Python 3
              </button>
              <button
                type="button"
                onClick={() => handleLanguageSelect('sql')}
                className={`rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  language === 'sql'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                SQL (PostgreSQL)
              </button>
            </div>
          </div>

          {/* Topic Selector */}
          <div className="space-y-2">
            <label
              htmlFor="problem-topic-select"
              className="block text-xs font-semibold text-slate-300"
            >
              Topik {language === 'python' ? 'Python' : 'SQL'}
            </label>
            <select
              id="problem-topic-select"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#0b1120] px-3 py-2.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              {topics.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          {/* Difficulty Selector */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300">
              Difficulty
            </label>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-slate-800 bg-[#0b1120] p-1">
              {DIFFICULTIES.map((diff) => {
                const active = difficulty === diff;
                const activeColor =
                  diff === 'Easy'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : diff === 'Medium'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-rose-500/20 text-rose-300';
                return (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => setDifficulty(diff)}
                    className={`rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      active ? activeColor : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {diff}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Prompt */}
          <div className="space-y-2">
            <label
              htmlFor="problem-custom-prompt"
              className="block text-xs font-semibold text-slate-300"
            >
              Custom Prompt <span className="font-normal text-slate-500">(opsional)</span>
            </label>
            <input
              id="problem-custom-prompt"
              type="text"
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              placeholder={
                language === 'sql'
                  ? 'Contoh: deteksi transaksi ganda di tabel perbankan'
                  : 'Contoh: normalisasi log transaksi e-commerce dengan waktu O(n)'
              }
              className="w-full rounded-lg border border-slate-700 bg-[#0b1120] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          {/* Model Picker */}
          <div className="space-y-1.5">
            <label
              htmlFor="modal-model-select"
              className="block text-xs font-semibold text-slate-300"
            >
              Model AI (Free Tier)
            </label>
            <select
              id="modal-model-select"
              value={selectedModel}
              onChange={(e) => onModelChange(e.target.value as AIModelId)}
              className="w-full rounded-lg border border-slate-700 bg-[#0b1120] px-3 py-2 text-sm font-mono-code text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              {AI_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            {activeModelMeta && (
              <p className="text-xs text-slate-500">{activeModelMeta.note}</p>
            )}
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-800 pt-4">
            <button
              type="button"
              disabled={isGenerating}
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isGenerating}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-500 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Menyusun Soal...
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  Generate Soal
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
