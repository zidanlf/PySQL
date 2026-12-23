export type Language = 'python' | 'sql';
export type Difficulty = 'Easy' | 'Medium' | 'Hard';
export type ProblemStatus = 'Unattempted' | 'Attempted' | 'Solved';

export type AIModelId =
  | 'gemini-3.8-flash'
  | 'gemini-4-hydrogen'
  | 'gemini-helium'
  | 'gemini-3.5-flash-lite';

export interface AIModelOption {
  id: AIModelId;
  label: string;
  note: string;
}

export const AI_MODELS: AIModelOption[] = [
  {
    id: 'gemini-3.8-flash',
    label: 'gemini-3.8-flash',
    note: 'Default — seimbang untuk Generate Soal & Code Review',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'gemini-4-hydrogen',
    note: 'Untuk soal Hard / logika kompleks',
  },
  {
    id: 'gemini-helium',
    label: 'gemini-helium',
    note: 'Cepat & ringan untuk Hint singkat',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'gemini-3.5-flash-lite',
    note: 'Hemat kuota / fallback',
  },
];

export const PYTHON_TOPICS = [
  'Array & Hashing',
  'Two Pointers',
  'Sliding Window',
  'String Manipulation',
  'Stack & Queue',
  'Dynamic Programming',
  'Data Transformation',
] as const;

export const SQL_TOPICS = [
  'Window Functions (ROW_NUMBER, RANK, LAG/LEAD)',
  'CTE',
  'Gaps and Islands',
  'Aggregation & Grouping',
  'Self Join',
  'Date/Time Manipulation',
] as const;

export const DIFFICULTIES: Difficulty[] = ['Easy', 'Medium', 'Hard'];

export interface PythonExample {
  input: string;
  output: string;
  explanation?: string;
}

export interface PythonTestCase {
  input: Record<string, unknown>;
  expected: unknown;
}

export interface PythonProblem {
  id: string;
  language: 'python';
  title: string;
  difficulty: Difficulty;
  topic: string;
  description: string;
  starterCode: string;
  functionName: string;
  referenceSolution: string;
  examples: PythonExample[];
  testCases: PythonTestCase[];
  createdAt?: string;
  isSeed?: boolean;
}

export type SQLCellValue = string | number | boolean | null;

export interface SQLTablePreview {
  tableName: string;
  columns: string[];
  rows: SQLCellValue[][];
}

export interface SQLProblem {
  id: string;
  language: 'sql';
  title: string;
  difficulty: Difficulty;
  topic: string;
  description: string;
  schemaSQL: string;
  starterCode: string;
  referenceSolution: string;
  tablesPreview: SQLTablePreview[];
  createdAt?: string;
  isSeed?: boolean;
}

export type Problem = PythonProblem | SQLProblem;

export interface ProblemProgress {
  code: string;
  status: ProblemStatus;
  updatedAt: string;
  solvedAt?: string;
  lastHint?: string;
  lastHintModel?: string;
  lastReview?: string;
  lastReviewModel?: string;
}

export type ExecutionVerdict =
  | 'Accepted'
  | 'Wrong Answer'
  | 'Runtime Error'
  | 'Syntax Error';

export interface PythonTestCaseResult {
  index: number;
  input: Record<string, unknown>;
  expected: unknown;
  actual: unknown;
  passed: boolean;
  stdout: string;
  error?: string;
  durationMs: number;
}

export interface PythonRunResult {
  language: 'python';
  mode: 'run' | 'submit';
  verdict: ExecutionVerdict;
  passedCount: number;
  totalCount: number;
  durationMs: number;
  globalError?: string;
  globalStdout?: string;
  cases: PythonTestCaseResult[];
}

export interface SQLResultTable {
  columns: string[];
  rows: SQLCellValue[][];
}

export interface SQLRunResult {
  language: 'sql';
  mode: 'run' | 'submit';
  verdict: ExecutionVerdict;
  durationMs: number;
  error?: string;
  expected: SQLResultTable | null;
  actual: SQLResultTable | null;
  diffSummary?: string;
}

export type RunResult = PythonRunResult | SQLRunResult;

export interface PersistedAppState {
  version: number;
  exportedAt?: string;
  activeProblemId: string;
  selectedModel: AIModelId;
  problems: Problem[];
  progress: Record<string, ProblemProgress>;
}

export interface AIErrorState {
  message: string;
  isRateLimit: boolean;
  model: AIModelId;
  status?: number;
}
