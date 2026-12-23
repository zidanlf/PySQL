import type { PythonProblem, PythonRunResult, PythonTestCaseResult } from '../types';

const PYODIDE_VERSION = '0.27.5';
const PYODIDE_BASE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
const PYODIDE_ESM_URL = `${PYODIDE_BASE_URL}pyodide.mjs`;
const PYODIDE_UMD_URL = `${PYODIDE_BASE_URL}pyodide.js`;

interface PyodideInstance {
  runPythonAsync: (code: string) => Promise<unknown>;
  globals: {
    set: (key: string, value: unknown) => void;
    delete: (key: string) => void;
  };
}

type LoadPyodideFn = (config: { indexURL: string }) => Promise<PyodideInstance>;

declare global {
  interface Window {
    loadPyodide?: LoadPyodideFn;
  }
}

let pyodidePromise: Promise<PyodideInstance> | null = null;
let pyodideInstance: PyodideInstance | null = null;
let harnessInstalled = false;
let executionQueue: Promise<unknown> = Promise.resolve();

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`${label} melebihi batas waktu (${Math.round(ms / 1000)} detik).`));
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/**
 * Fallback UMD loader that temporarily hides Monaco's AMD `window.define`
 * so UMD scripts register onto `window.loadPyodide` cleanly, and always removes
 * failed <script> tags so retries never hang.
 */
function loadPyodideViaScriptFallback(): Promise<LoadPyodideFn> {
  return new Promise((resolve, reject) => {
    if (typeof window.loadPyodide === 'function') {
      resolve(window.loadPyodide);
      return;
    }

    // Remove any stale script tag from a prior failed attempt
    const stale = document.querySelector<HTMLScriptElement>(`script[src="${PYODIDE_UMD_URL}"]`);
    if (stale) {
      stale.remove();
    }

    const win = window as unknown as { define?: unknown };
    const savedDefine = win.define;
    let restored = false;
    const restoreDefine = () => {
      if (!restored) {
        restored = true;
        if (savedDefine !== undefined) {
          win.define = savedDefine;
        }
      }
    };

    try {
      // Temporarily hide AMD define from Monaco loader so UMD attaches to window
      if (savedDefine !== undefined) {
        win.define = undefined;
      }
    } catch {
      // ignore non-writable define
    }

    const script = document.createElement('script');
    script.src = PYODIDE_UMD_URL;
    script.async = true;
    script.crossOrigin = 'anonymous';

    script.onload = () => {
      restoreDefine();
      if (typeof window.loadPyodide === 'function') {
        resolve(window.loadPyodide);
      } else {
        script.remove();
        reject(new Error('window.loadPyodide tidak ditemukan setelah script Pyodide dimuat.'));
      }
    };

    script.onerror = () => {
      restoreDefine();
      script.remove();
      reject(new Error(`Gagal memuat Pyodide dari CDN (${PYODIDE_UMD_URL}).`));
    };

    document.head.appendChild(script);
  });
}

async function resolveLoadPyodideFn(): Promise<LoadPyodideFn> {
  if (typeof window.loadPyodide === 'function') {
    return window.loadPyodide;
  }

  // Primary path: native ES Module import (completely immune to Monaco's AMD window.define)
  try {
    const mod = (await withTimeout(
      import(/* @vite-ignore */ PYODIDE_ESM_URL),
      25000,
      'Mengunduh modul Pyodide ESM'
    )) as { loadPyodide?: LoadPyodideFn };
    if (typeof mod?.loadPyodide === 'function') {
      return mod.loadPyodide;
    }
  } catch {
    // Fall through to UMD script fallback with AMD shield
  }

  return withTimeout(
    loadPyodideViaScriptFallback(),
    25000,
    'Mengunduh script Pyodide'
  );
}

export function isPyodideLoaded(): boolean {
  return pyodideInstance !== null;
}

export async function ensurePyodide(onStatus?: (status: string) => void): Promise<PyodideInstance> {
  if (pyodideInstance) {
    return pyodideInstance;
  }
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      try {
        onStatus?.('Mengunduh runtime Python (Pyodide)...');
        const loadPyodideFn = await resolveLoadPyodideFn();
        onStatus?.('Menginisialisasi interpreter Python 3 (WASM)...');
        const py = await withTimeout(
          loadPyodideFn({ indexURL: PYODIDE_BASE_URL }),
          45000,
          'Inisialisasi Python WASM'
        );
        pyodideInstance = py;
        harnessInstalled = false;
        return py;
      } catch (err) {
        pyodidePromise = null;
        pyodideInstance = null;
        harnessInstalled = false;
        throw err;
      }
    })();
  }
  return pyodidePromise;
}

const PYTHON_HARNESS = `
import json
import sys
import io
import copy
import time
import math
import traceback

def _normalize_for_compare(val):
    if isinstance(val, tuple):
        return [_normalize_for_compare(x) for x in val]
    if isinstance(val, list):
        return [_normalize_for_compare(x) for x in val]
    if isinstance(val, dict):
        return {str(k): _normalize_for_compare(v) for k, v in val.items()}
    return val

def _values_equal(a, b):
    na = _normalize_for_compare(a)
    nb = _normalize_for_compare(b)
    if type(na) is bool or type(nb) is bool:
        return type(na) is type(nb) and na == nb
    if isinstance(na, (int, float)) and isinstance(nb, (int, float)):
        return math.isclose(float(na), float(nb), rel_tol=1e-6, abs_tol=1e-6)
    if isinstance(na, list) and isinstance(nb, list):
        if len(na) != len(nb):
            return False
        return all(_values_equal(x, y) for x, y in zip(na, nb))
    if isinstance(na, dict) and isinstance(nb, dict):
        if na.keys() != nb.keys():
            return False
        return all(_values_equal(na[k], nb[k]) for k in na)
    return na == nb

def _safe_json_value(val):
    try:
        json.dumps(val)
        return val
    except Exception:
        return repr(val)

def _run_pysql_harness(user_code, fn_name, test_cases_json, ref_code=""):
    test_cases = json.loads(test_cases_json)
    ns = {"__name__": "__main__"}
    out_buf = io.StringIO()
    err_buf = io.StringIO()
    old_stdout, old_stderr = sys.stdout, sys.stderr
    t_total_start = time.perf_counter()

    # 1. Compile & exec user code
    try:
        compiled = compile(user_code, "solution.py", "exec")
    except SyntaxError:
        tb = traceback.format_exc()
        return json.dumps({
            "verdict": "Syntax Error",
            "globalError": tb,
            "globalStdout": "",
            "durationMs": round((time.perf_counter() - t_total_start) * 1000.0, 2),
            "cases": []
        })

    try:
        sys.stdout = out_buf
        sys.stderr = err_buf
        exec(compiled, ns, ns)
    except Exception:
        tb = traceback.format_exc()
        return json.dumps({
            "verdict": "Runtime Error",
            "globalError": tb,
            "globalStdout": out_buf.getvalue() + err_buf.getvalue(),
            "durationMs": round((time.perf_counter() - t_total_start) * 1000.0, 2),
            "cases": []
        })
    finally:
        sys.stdout = old_stdout
        sys.stderr = old_stderr

    global_stdout = out_buf.getvalue()

    if fn_name not in ns or not callable(ns[fn_name]):
        return json.dumps({
            "verdict": "Runtime Error",
            "globalError": f"Fungsi '{fn_name}' tidak ditemukan atau bukan fungsi yang dapat dipanggil di solution.py.",
            "globalStdout": global_stdout,
            "durationMs": round((time.perf_counter() - t_total_start) * 1000.0, 2),
            "cases": []
        })

    user_fn = ns[fn_name]

    # Reference solution namespace for cross-verifying expected outputs
    ref_fn = None
    if ref_code and ref_code.strip():
        try:
            ref_ns = {}
            exec(compile(ref_code, "reference.py", "exec"), ref_ns, ref_ns)
            if fn_name in ref_ns and callable(ref_ns[fn_name]):
                ref_fn = ref_ns[fn_name]
        except Exception:
            ref_fn = None

    results = []
    any_runtime_error = False
    all_passed = True

    for idx, tc in enumerate(test_cases):
        raw_input = tc.get("input", {})
        expected = tc.get("expected")
        if ref_fn is not None:
            try:
                ref_expected = ref_fn(**copy.deepcopy(raw_input))
                if not _values_equal(ref_expected, expected):
                    expected = _normalize_for_compare(ref_expected)
            except Exception:
                pass

        case_stdout = io.StringIO()
        t_start = time.perf_counter()
        try:
            sys.stdout = case_stdout
            kwargs = copy.deepcopy(raw_input)
            actual = user_fn(**kwargs)
            elapsed = (time.perf_counter() - t_start) * 1000.0
            passed = _values_equal(actual, expected)
            if not passed:
                all_passed = False
            results.append({
                "index": idx,
                "input": raw_input,
                "expected": _safe_json_value(expected),
                "actual": _safe_json_value(actual),
                "passed": passed,
                "stdout": case_stdout.getvalue(),
                "durationMs": round(elapsed, 2)
            })
        except Exception:
            elapsed = (time.perf_counter() - t_start) * 1000.0
            any_runtime_error = True
            all_passed = False
            results.append({
                "index": idx,
                "input": raw_input,
                "expected": _safe_json_value(expected),
                "actual": None,
                "passed": False,
                "stdout": case_stdout.getvalue(),
                "error": traceback.format_exc(),
                "durationMs": round(elapsed, 2)
            })
        finally:
            sys.stdout = old_stdout

    total_ms = round((time.perf_counter() - t_total_start) * 1000.0, 2)
    if any_runtime_error:
        verdict = "Runtime Error"
    elif all_passed:
        verdict = "Accepted"
    else:
        verdict = "Wrong Answer"

    return json.dumps({
        "verdict": verdict,
        "globalStdout": global_stdout,
        "durationMs": total_ms,
        "cases": results
    })
`;

export function runPythonCode(
  problem: PythonProblem,
  userCode: string,
  mode: 'run' | 'submit',
  onStatus?: (status: string) => void
): Promise<PythonRunResult> {
  const task = executionQueue.then(async () => {
    const pyodide = await ensurePyodide(onStatus);

    if (!harnessInstalled) {
      await pyodide.runPythonAsync(PYTHON_HARNESS);
      harnessInstalled = true;
    }

    onStatus?.(
      mode === 'submit'
        ? `Menjalankan semua ${problem.testCases.length} test cases...`
        : 'Menjalankan contoh test cases...'
    );

    const casesToRun =
      mode === 'run'
        ? problem.testCases.slice(0, Math.min(3, problem.testCases.length))
        : problem.testCases;

    pyodide.globals.set('_pysql_user_code', userCode);
    pyodide.globals.set('_pysql_fn_name', problem.functionName);
    pyodide.globals.set('_pysql_test_cases', JSON.stringify(casesToRun));
    pyodide.globals.set('_pysql_ref_code', problem.referenceSolution || '');

    try {
      const rawJson = (await withTimeout(
        pyodide.runPythonAsync(
          '_run_pysql_harness(_pysql_user_code, _pysql_fn_name, _pysql_test_cases, _pysql_ref_code)'
        ),
        15000,
        'Eksekusi kode Python'
      )) as string;

      const parsed = JSON.parse(rawJson) as {
        verdict: PythonRunResult['verdict'];
        globalError?: string;
        globalStdout?: string;
        durationMs: number;
        cases: PythonTestCaseResult[];
      };

      const passedCount = parsed.cases.filter((c) => c.passed).length;

      return {
        language: 'python' as const,
        mode,
        verdict: parsed.verdict,
        passedCount,
        totalCount: casesToRun.length,
        durationMs: Math.round(parsed.durationMs * 100) / 100,
        globalError: parsed.globalError,
        globalStdout: parsed.globalStdout,
        cases: parsed.cases,
      };
    } finally {
      try {
        pyodide.globals.delete('_pysql_user_code');
        pyodide.globals.delete('_pysql_fn_name');
        pyodide.globals.delete('_pysql_test_cases');
        pyodide.globals.delete('_pysql_ref_code');
      } catch {
        // ignore cleanup errors
      }
    }
  });

  // Ensure queue continues even if a single run throws
  executionQueue = task.catch(() => undefined);
  return task;
}
