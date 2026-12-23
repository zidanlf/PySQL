import { AlertTriangle, RotateCcw, X } from 'lucide-react';
import type { AIErrorState, AIModelId } from '../types';

interface RateLimitBannerProps {
  error: AIErrorState;
  onRetryWithModel: (model: AIModelId) => void;
  onDismiss: () => void;
}

export function RateLimitBanner({
  error,
  onRetryWithModel,
  onDismiss,
}: RateLimitBannerProps) {
  return (
    <div
      role="alert"
      className={`rounded-lg border p-3.5 text-sm ${
        error.isRateLimit
          ? 'border-amber-500/30 bg-amber-950/30 text-amber-100'
          : 'border-rose-500/30 bg-rose-950/30 text-rose-100'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <AlertTriangle
            className={`mt-0.5 h-4 w-4 shrink-0 ${
              error.isRateLimit ? 'text-amber-400' : 'text-rose-400'
            }`}
          />
          <div className="space-y-1.5 min-w-0">
            <p className="font-medium leading-snug">
              {error.isRateLimit
                ? `Rate Limit (HTTP 429) pada ${error.model}`
                : `Permintaan AI gagal (${error.model})`}
            </p>
            <p className="text-xs leading-relaxed text-slate-300 break-words">{error.message}</p>

            {error.isRateLimit && (
              <div className="flex flex-wrap items-center gap-2 pt-1.5">
                <button
                  type="button"
                  onClick={() => onRetryWithModel('gemini-3.5-flash-lite')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-medium text-amber-100 transition-colors hover:bg-amber-500/25 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Coba dengan gemini-3.5-flash-lite
                </button>
                <button
                  type="button"
                  onClick={() => onRetryWithModel('gemini-helium')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-600 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Coba dengan gemini-helium
                </button>
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tutup pesan error"
          className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-200 shrink-0 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
