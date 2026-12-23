import { SEED_PROBLEMS } from '../data/seedProblems';
import { AI_MODELS } from '../types';
import type { AIModelId, PersistedAppState, Problem, ProblemProgress } from '../types';

const STORAGE_KEY = 'pysql_drill_state_v1';
const CURRENT_VERSION = 1;

const VALID_MODELS = new Set<string>(AI_MODELS.map((m) => m.id));

export function createInitialState(): PersistedAppState {
  const progress: Record<string, ProblemProgress> = {};
  for (const p of SEED_PROBLEMS) {
    progress[p.id] = {
      code: p.starterCode,
      status: 'Unattempted',
      updatedAt: p.createdAt || new Date().toISOString(),
    };
  }
  return {
    version: CURRENT_VERSION,
    activeProblemId: SEED_PROBLEMS[0].id,
    selectedModel: 'gemini-3.8-flash',
    problems: [...SEED_PROBLEMS],
    progress,
  };
}

export function loadPersistedState(): PersistedAppState {
  const fallback = createInitialState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedAppState>;
    if (!parsed || !Array.isArray(parsed.problems) || parsed.problems.length === 0) {
      return fallback;
    }

    // Ensure seed problems are present and updated to latest definitions (e.g. PostgreSQL upgrade)
    const seedById = new Map(SEED_PROBLEMS.map((s) => [s.id, s]));
    const problems = parsed.problems
      .filter(
        (p): p is Problem =>
          Boolean(p && typeof p.id === 'string' && (p.language === 'python' || p.language === 'sql'))
      )
      .map((p) => (seedById.has(p.id) ? seedById.get(p.id)! : p));
    if (problems.length === 0) return fallback;

    const progress: Record<string, ProblemProgress> = { ...(parsed.progress || {}) };
    for (const p of problems) {
      if (!progress[p.id]) {
        progress[p.id] = {
          code: p.starterCode,
          status: 'Unattempted',
          updatedAt: p.createdAt || new Date().toISOString(),
        };
      }
    }

    const activeExists = problems.some((p) => p.id === parsed.activeProblemId);
    const selectedModel: AIModelId =
      typeof parsed.selectedModel === 'string' && VALID_MODELS.has(parsed.selectedModel)
        ? (parsed.selectedModel as AIModelId)
        : 'gemini-3.8-flash';

    return {
      version: CURRENT_VERSION,
      activeProblemId: activeExists && parsed.activeProblemId ? parsed.activeProblemId : problems[0].id,
      selectedModel,
      problems,
      progress,
    };
  } catch {
    return fallback;
  }
}

export function savePersistedState(state: PersistedAppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues silently
  }
}

export function exportStateToJson(state: PersistedAppState): void {
  const payload: PersistedAppState = {
    ...state,
    version: CURRENT_VERSION,
    exportedAt: new Date().toISOString(),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const link = document.createElement('a');
  link.href = url;
  link.download = `pysql-drill-backup-${dateStamp}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function parseImportedState(rawText: string): {
  state: PersistedAppState;
  problemCount: number;
  solvedCount: number;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('File JSON tidak valid atau rusak.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Struktur file backup tidak sesuai.');
  }

  const candidate = parsed as Partial<PersistedAppState>;
  if (!Array.isArray(candidate.problems) || candidate.problems.length === 0) {
    throw new Error('File backup tidak memiliki daftar soal (problems).');
  }

  const validProblems = candidate.problems.filter(
    (p): p is Problem =>
      Boolean(
        p &&
          typeof p === 'object' &&
          typeof p.id === 'string' &&
          typeof p.title === 'string' &&
          (p.language === 'python' || p.language === 'sql')
      )
  );

  if (validProblems.length === 0) {
    throw new Error('Tidak ditemukan soal Python/SQL yang valid dalam file backup.');
  }

  const progress: Record<string, ProblemProgress> = {};
  const rawProgress = candidate.progress && typeof candidate.progress === 'object' ? candidate.progress : {};

  for (const p of validProblems) {
    const existing = rawProgress[p.id];
    progress[p.id] = {
      code: typeof existing?.code === 'string' ? existing.code : p.starterCode,
      status:
        existing?.status === 'Solved' || existing?.status === 'Attempted'
          ? existing.status
          : 'Unattempted',
      updatedAt: typeof existing?.updatedAt === 'string' ? existing.updatedAt : new Date().toISOString(),
      solvedAt: typeof existing?.solvedAt === 'string' ? existing.solvedAt : undefined,
      lastHint: typeof existing?.lastHint === 'string' ? existing.lastHint : undefined,
      lastHintModel: typeof existing?.lastHintModel === 'string' ? existing.lastHintModel : undefined,
      lastReview: typeof existing?.lastReview === 'string' ? existing.lastReview : undefined,
      lastReviewModel: typeof existing?.lastReviewModel === 'string' ? existing.lastReviewModel : undefined,
    };
  }

  const activeProblemId =
    typeof candidate.activeProblemId === 'string' &&
    validProblems.some((p) => p.id === candidate.activeProblemId)
      ? candidate.activeProblemId
      : validProblems[0].id;

  const selectedModel: AIModelId =
    typeof candidate.selectedModel === 'string' && VALID_MODELS.has(candidate.selectedModel)
      ? (candidate.selectedModel as AIModelId)
      : 'gemini-3.8-flash';

  const solvedCount = Object.values(progress).filter((pr) => pr.status === 'Solved').length;

  return {
    state: {
      version: CURRENT_VERSION,
      activeProblemId,
      selectedModel,
      problems: validProblems,
      progress,
    },
    problemCount: validProblems.length,
    solvedCount,
  };
}
