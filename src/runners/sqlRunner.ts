import { PGlite } from '@electric-sql/pglite';
import type {
  SQLCellValue,
  SQLProblem,
  SQLResultTable,
  SQLRunResult,
  SQLTablePreview,
} from '../types';

// PostgreSQL OID constants for clean cell formatting
const PG_OID_DATE = 1082;
const PG_OID_TIMESTAMP = 1114;
const PG_OID_TIMESTAMPTZ = 1184;

let pgInstancePromise: Promise<PGlite> | null = null;
let pgInstance: PGlite | null = null;
let executionQueue: Promise<unknown> = Promise.resolve();

export function isPostgresLoaded(): boolean {
  return pgInstance !== null;
}

export async function ensurePostgres(onStatus?: (status: string) => void): Promise<PGlite> {
  if (pgInstance) {
    return pgInstance;
  }
  if (!pgInstancePromise) {
    pgInstancePromise = (async () => {
      try {
        onStatus?.('Menginisialisasi PostgreSQL WASM (PGlite) di browser...');
        const db = new PGlite();
        await db.waitReady;
        pgInstance = db;
        return db;
      } catch (err) {
        pgInstancePromise = null;
        pgInstance = null;
        throw err;
      }
    })();
  }
  return pgInstancePromise;
}

async function resetPublicSchema(db: PGlite): Promise<void> {
  // Close any dangling transaction if user previously ran BEGIN without COMMIT
  try {
    await db.exec('ROLLBACK;');
  } catch {
    // Ignore when no transaction is active
  }
  await db.exec(`
    DROP SCHEMA IF EXISTS public CASCADE;
    CREATE SCHEMA public;
    SET search_path TO public;
  `);
}

function formatPgCell(value: unknown, dataTypeID?: number): SQLCellValue {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return String(value);
    if (dataTypeID === PG_OID_DATE) {
      return value.toISOString().slice(0, 10);
    }
    if (dataTypeID === PG_OID_TIMESTAMP || dataTypeID === PG_OID_TIMESTAMPTZ) {
      return value.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
    }
    return value.toISOString();
  }
  if (typeof value === 'bigint') {
    const asNum = Number(value);
    return Number.isSafeInteger(asNum) ? asNum : value.toString();
  }
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string') {
    return value;
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

interface PgExecResultLike {
  rows: unknown[];
  fields: Array<{ name: string; dataTypeID?: number }>;
}

function extractLastResult(results: PgExecResultLike[]): SQLResultTable {
  if (!results || results.length === 0) {
    return { columns: [], rows: [] };
  }
  // Pick the last statement that produced columns (ignores trailing comments / SET / DDL)
  let target: PgExecResultLike | undefined;
  for (let i = results.length - 1; i >= 0; i--) {
    if (results[i].fields && results[i].fields.length > 0) {
      target = results[i];
      break;
    }
  }
  if (!target) {
    return { columns: [], rows: [] };
  }

  const columns = target.fields.map((f) => f.name);
  const rows: SQLCellValue[][] = target.rows.map((rawRow) => {
    if (Array.isArray(rawRow)) {
      return rawRow.map((cell, idx) => formatPgCell(cell, target!.fields[idx]?.dataTypeID));
    }
    const obj = rawRow as Record<string, unknown>;
    return target!.fields.map((field) => formatPgCell(obj[field.name], field.dataTypeID));
  });

  return { columns, rows };
}

function normalizeCellForCompare(val: SQLCellValue): string {
  if (val === null || val === undefined) {
    return '__NULL__';
  }
  if (typeof val === 'boolean') {
    return `bool:${val ? 1 : 0}`;
  }
  if (typeof val === 'number') {
    if (Number.isNaN(val)) return '__NAN__';
    return `num:${Math.round(val * 1e6) / 1e6}`;
  }
  const str = String(val).trim();
  // PostgreSQL NUMERIC / BIGINT often return as numeric strings ("22000000" or "12.50")
  if (/^-?\d+(\.\d+)?$/.test(str)) {
    const parsed = Number(str);
    if (Number.isFinite(parsed)) {
      return `num:${Math.round(parsed * 1e6) / 1e6}`;
    }
  }
  return `str:${str}`;
}

function normalizeRow(row: SQLCellValue[]): string {
  return JSON.stringify(row.map(normalizeCellForCompare));
}

function compareSQLResults(
  expected: SQLResultTable,
  actual: SQLResultTable,
  enforceOrder: boolean
): { matched: boolean; diffSummary?: string } {
  const expCols = expected.columns.map((c) => c.trim().toLowerCase());
  const actCols = actual.columns.map((c) => c.trim().toLowerCase());

  if (expCols.length !== actCols.length) {
    return {
      matched: false,
      diffSummary: `Jumlah kolom berbeda: diharapkan ${expCols.length} kolom (${expected.columns.join(', ')}), hasil Anda ${actCols.length} kolom (${actual.columns.join(', ') || 'kosong'}).`,
    };
  }

  for (let i = 0; i < expCols.length; i++) {
    if (expCols[i] !== actCols[i]) {
      return {
        matched: false,
        diffSummary: `Nama kolom ke-${i + 1} tidak cocok: diharapkan "${expected.columns[i]}", hasil Anda "${actual.columns[i]}".`,
      };
    }
  }

  if (expected.rows.length !== actual.rows.length) {
    return {
      matched: false,
      diffSummary: `Jumlah baris berbeda: diharapkan ${expected.rows.length} baris, hasil Anda ${actual.rows.length} baris.`,
    };
  }

  const expNorm = expected.rows.map(normalizeRow);
  const actNorm = actual.rows.map(normalizeRow);

  if (enforceOrder) {
    for (let i = 0; i < expNorm.length; i++) {
      if (expNorm[i] !== actNorm[i]) {
        const expSorted = [...expNorm].sort();
        const actSorted = [...actNorm].sort();
        const sameSet = expSorted.every((r, idx) => r === actSorted[idx]);
        return {
          matched: false,
          diffSummary: sameSet
            ? 'Semua isi baris cocok, tetapi urutan baris (ORDER BY) belum sesuai dengan hasil yang diharapkan.'
            : `Perbedaan nilai ditemukan mulai pada baris ke-${i + 1}.`,
        };
      }
    }
    return { matched: true };
  }

  const expSorted = [...expNorm].sort();
  const actSorted = [...actNorm].sort();
  for (let i = 0; i < expSorted.length; i++) {
    if (expSorted[i] !== actSorted[i]) {
      return {
        matched: false,
        diffSummary: 'Isi baris tidak cocok dengan hasil query referensi.',
      };
    }
  }
  return { matched: true };
}

function formatPgError(err: unknown): { message: string; isSyntax: boolean } {
  const raw = err as {
    message?: string;
    code?: string;
    detail?: string;
    hint?: string;
    position?: string;
  };
  const parts: string[] = [];
  if (raw?.message) parts.push(raw.message);
  if (raw?.detail) parts.push(`Detail: ${raw.detail}`);
  if (raw?.hint) parts.push(`Hint: ${raw.hint}`);
  const message = parts.length > 0 ? parts.join('\n') : String(err);
  const isSyntax =
    raw?.code === '42601' || /syntax error/i.test(message);
  return { message, isSyntax };
}

export function runSQLCode(
  problem: SQLProblem,
  userCode: string,
  mode: 'run' | 'submit',
  onStatus?: (status: string) => void
): Promise<SQLRunResult> {
  const task = executionQueue.then(async () => {
    const db = await ensurePostgres(onStatus);
    const t0 = performance.now();

    onStatus?.('Menjalankan schema & query referensi PostgreSQL...');

    // 1. Fresh schema + referenceSolution -> ground-truth expected output
    let expected: SQLResultTable | null = null;
    try {
      await resetPublicSchema(db);
      await db.exec(problem.schemaSQL);
      const refRes = await db.exec(problem.referenceSolution, { rowMode: 'array' });
      expected = extractLastResult(refRes as unknown as PgExecResultLike[]);
    } catch (err) {
      const formatted = formatPgError(err);
      return {
        language: 'sql' as const,
        mode,
        verdict: 'Runtime Error' as const,
        durationMs: Math.round((performance.now() - t0) * 100) / 100,
        error: `Gagal mengeksekusi schema/referenceSolution bawaan soal (PostgreSQL): ${formatted.message}`,
        expected: null,
        actual: null,
      };
    }

    const cleanedUserSql = userCode.trim();
    if (!cleanedUserSql) {
      return {
        language: 'sql' as const,
        mode,
        verdict: 'Syntax Error' as const,
        durationMs: Math.round((performance.now() - t0) * 100) / 100,
        error: 'Query SQL kosong. Tulis perintah SELECT PostgreSQL terlebih dahulu.',
        expected,
        actual: null,
      };
    }

    onStatus?.('Menjalankan query PostgreSQL Anda...');

    // 2. Fresh schema + userCode -> actual output
    try {
      await resetPublicSchema(db);
      await db.exec(problem.schemaSQL);
      const userRes = await db.exec(cleanedUserSql, { rowMode: 'array' });
      const actual = extractLastResult(userRes as unknown as PgExecResultLike[]);
      const durationMs = Math.round((performance.now() - t0) * 100) / 100;

      const enforceOrder = /\border\s+by\b/i.test(problem.referenceSolution);
      const cmp = compareSQLResults(expected, actual, enforceOrder);

      return {
        language: 'sql' as const,
        mode,
        verdict: cmp.matched ? ('Accepted' as const) : ('Wrong Answer' as const),
        durationMs,
        expected,
        actual,
        diffSummary: cmp.diffSummary,
      };
    } catch (err) {
      const formatted = formatPgError(err);
      return {
        language: 'sql' as const,
        mode,
        verdict: formatted.isSyntax ? ('Syntax Error' as const) : ('Runtime Error' as const),
        durationMs: Math.round((performance.now() - t0) * 100) / 100,
        error: formatted.message,
        expected,
        actual: null,
      };
    }
  });

  executionQueue = task.catch(() => undefined);
  return task;
}

export function extractSchemaPreview(schemaSQL: string): Promise<SQLTablePreview[]> {
  const task = executionQueue.then(async () => {
    const db = await ensurePostgres();
    await resetPublicSchema(db);
    await db.exec(schemaSQL);

    const tablesRes = await db.exec(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;`,
      { rowMode: 'array' }
    );
    const tableNames = ((tablesRes[0]?.rows || []) as unknown[][]).map((r) => String(r[0]));
    const previews: SQLTablePreview[] = [];

    for (const tableName of tableNames) {
      const safeIdent = tableName.replace(/"/g, '""');
      const dataRes = await db.exec(`SELECT * FROM "${safeIdent}" LIMIT 25;`, {
        rowMode: 'array',
      });
      const parsed = extractLastResult(dataRes as unknown as PgExecResultLike[]);
      previews.push({
        tableName,
        columns: parsed.columns,
        rows: parsed.rows,
      });
    }

    return previews;
  });

  executionQueue = task.catch(() => undefined);
  return task;
}
