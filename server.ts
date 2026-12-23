import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MODELS = new Set([
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
  'gemini-helium',
  'gemini-3.5-flash-lite',
]);

function getAIClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function normalizeModel(requested: unknown): string {
  if (typeof requested === 'string' && ALLOWED_MODELS.has(requested)) {
    return requested;
  }
  return 'gemini-3.8-flash';
}

function extractApiError(err: unknown): {
  status: number;
  message: string;
  isRateLimit: boolean;
} {
  const raw = err as {
    status?: number;
    statusCode?: number;
    code?: number | string;
    message?: string;
    error?: { code?: number; status?: string; message?: string };
  };

  const message =
    raw?.error?.message ||
    raw?.message ||
    'Terjadi kesalahan saat menghubungi Gemini API.';

  const statusCandidate =
    raw?.status || raw?.statusCode || raw?.error?.code || (typeof raw?.code === 'number' ? raw.code : 0);

  const lower = message.toLowerCase();
  const isRateLimit =
    statusCandidate === 429 ||
    raw?.error?.status === 'RESOURCE_EXHAUSTED' ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('quota');

  if (isRateLimit) {
    return {
      status: 429,
      message:
        'Batas kuota atau Rate Limit (HTTP 429) tercapai pada model ini. Silakan coba ulang menggunakan model ringan seperti gemini-3.5-flash-lite atau gemini-helium.',
      isRateLimit: true,
    };
  }

  if (statusCandidate === 403 || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
    return {
      status: 403,
      message:
        'API key tidak valid atau tidak memiliki izin untuk model ini. Periksa pengaturan kunci API di Settings > Secrets.',
      isRateLimit: false,
    };
  }

  if (statusCandidate === 404 || lower.includes('not_found')) {
    return {
      status: 404,
      message: `Model tidak ditemukan atau tidak tersedia sementara. (${message})`,
      isRateLimit: false,
    };
  }

  return {
    status: statusCandidate >= 400 && statusCandidate < 600 ? statusCandidate : 500,
    message,
    isRateLimit: false,
  };
}

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

const PYTHON_PROBLEM_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Unique slug ID, e.g. py-sliding-window-01' },
    language: { type: 'string', description: 'Must be exactly "python"' },
    title: { type: 'string', description: 'Clear problem title in Indonesian or standard technical terms' },
    difficulty: { type: 'string', description: 'Easy, Medium, or Hard' },
    topic: { type: 'string', description: 'Problem topic name' },
    description: {
      type: 'string',
      description: 'Detailed problem statement in Markdown including constraints and edge cases.',
    },
    starterCode: {
      type: 'string',
      description: 'Valid Python 3 starter code with function signature and type hints.',
    },
    functionName: {
      type: 'string',
      description: 'Exact name of the Python function defined in starterCode and referenceSolution.',
    },
    referenceSolution: {
      type: 'string',
      description: 'Complete, optimal, bug-free Python 3 reference solution defining functionName.',
    },
    examples: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          input: { type: 'string', description: 'Readable example input string' },
          output: { type: 'string', description: 'Readable example output string' },
          explanation: { type: 'string', description: 'Brief step-by-step explanation' },
        },
        required: ['input', 'output', 'explanation'],
      },
    },
    testCases: {
      type: 'array',
      description: 'At least 5 diverse test cases including edge cases.',
      items: {
        type: 'object',
        properties: {
          inputJson: {
            type: 'string',
            description:
              'Valid JSON object string mapping parameter names of functionName to JSON values, e.g. {"nums": [2,7,11,15], "target": 9}',
          },
          expectedJson: {
            type: 'string',
            description:
              'Valid JSON string of the exact return value of referenceSolution for this input, e.g. [0, 1]',
          },
        },
        required: ['inputJson', 'expectedJson'],
      },
    },
  },
  required: [
    'id',
    'language',
    'title',
    'difficulty',
    'topic',
    'description',
    'starterCode',
    'functionName',
    'referenceSolution',
    'examples',
    'testCases',
  ],
};

const SQL_PROBLEM_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Unique slug ID, e.g. sql-window-rank-01' },
    language: { type: 'string', description: 'Must be exactly "sql"' },
    title: { type: 'string', description: 'Clear problem title' },
    difficulty: { type: 'string', description: 'Easy, Medium, or Hard' },
    topic: { type: 'string', description: 'SQL topic name' },
    description: {
      type: 'string',
      description:
        'Detailed SQL problem statement in Markdown explaining required output columns, sorting, and edge cases.',
    },
    schemaSQL: {
      type: 'string',
      description:
        'Valid PostgreSQL 16 DDL (CREATE TABLE) and DML (INSERT INTO) statements with rich, realistic sample data (at least 6-12 rows).',
    },
    starterCode: {
      type: 'string',
      description: 'Initial PostgreSQL starter query for the user.',
    },
    referenceSolution: {
      type: 'string',
      description:
        'Valid, verified PostgreSQL 16 SELECT query (idiomatic PostgreSQL syntax) that produces the exact required output.',
    },
    tablesPreview: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          tableName: { type: 'string' },
          columns: {
            type: 'array',
            items: { type: 'string' },
          },
          rowsJson: {
            type: 'string',
            description:
              'Valid JSON array of arrays matching the inserted rows of this table, e.g. [[1, "Alice", 5000], [2, "Bob", 6000]]',
          },
        },
        required: ['tableName', 'columns', 'rowsJson'],
      },
    },
  },
  required: [
    'id',
    'language',
    'title',
    'difficulty',
    'topic',
    'description',
    'schemaSQL',
    'starterCode',
    'referenceSolution',
    'tablesPreview',
  ],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/problems/generate', async (req: Request, res: Response) => {
    const body = req.body as {
      language?: string;
      topic?: string;
      difficulty?: string;
      customPrompt?: string;
      model?: string;
    };

    const language = body.language === 'sql' ? 'sql' : 'python';
    const topic = typeof body.topic === 'string' && body.topic.trim() ? body.topic.trim() : 'Array & Hashing';
    const difficulty =
      body.difficulty === 'Medium' || body.difficulty === 'Hard' ? body.difficulty : 'Easy';
    const customPrompt =
      typeof body.customPrompt === 'string' ? body.customPrompt.trim().slice(0, 600) : '';
    const model = normalizeModel(body.model);

    try {
      const ai = getAIClient();

      if (language === 'python') {
        const systemInstruction = `Kamu adalah pembuat soal algoritma dan struktur data bergaya LeetCode untuk Python 3.
Buat soal yang jelas, realistis, menantang sesuai tingkat kesulitan, dan 100% akurat secara matematis.
ATURAN WAJIB:
1. Tulis deskripsi soal dalam Bahasa Indonesia yang bersih dan profesional (gunakan istilah teknis bahasa Inggris yang lazim seperti array, hash map, sliding window, O(n)).
2. Pastikan nama fungsi di \`starterCode\`, \`referenceSolution\`, dan \`functionName\` SAMA PERSIS.
3. Parameter di setiap \`testCases[i].inputJson\` HARUS berupa objek JSON valid yang key-nya cocok 100% dengan nama parameter di \`functionName\`.
4. Setiap \`testCases[i].expectedJson\` HARUS sesuai 100% dengan output aktual dari \`referenceSolution(**input)\`. Cek ulang secara teliti dengan mensimulasikan \`referenceSolution\`!
5. Gunakan hanya Python standard library (tanpa numpy/pandas). Hindari soal yang memiliki banyak jawaban benar kecuali urutan output ditentukan secara eksplisit (misalnya "urutkan menaik").
6. Berikan minimal 5 test cases yang mencakup kasus normal dan edge cases (list kosong, nilai negatif, duplikat, 1 elemen, dsb).`;

        const userPrompt = `Buat 1 soal latihan Python baru:
- Topik: ${topic}
- Tingkat Kesulitan: ${difficulty}
${customPrompt ? `- Skenario / Permintaan Khusus: ${customPrompt}` : '- Skenario: Buat kasus praktis atau klasik bergaya wawancara teknis.'}

Kembalikan hanya JSON sesuai skema.`;

        const interaction = await ai.interactions.create({
          model,
          input: userPrompt,
          system_instruction: systemInstruction,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: PYTHON_PROBLEM_SCHEMA,
          },
          store: false,
        });

        const rawText = interaction.output_text?.trim();
        if (!rawText) {
          res.status(502).json({ error: 'Model tidak mengembalikan respons teks.', isRateLimit: false, model });
          return;
        }

        const parsed = JSON.parse(stripJsonFences(rawText)) as {
          id: string;
          title: string;
          difficulty: string;
          topic: string;
          description: string;
          starterCode: string;
          functionName: string;
          referenceSolution: string;
          examples: Array<{ input: string; output: string; explanation?: string }>;
          testCases: Array<{ inputJson: string; expectedJson: string }>;
        };

        const normalizedTestCases = (parsed.testCases || []).map((tc, idx) => {
          let inputObj: Record<string, unknown>;
          let expectedVal: unknown;
          try {
            inputObj = JSON.parse(tc.inputJson) as Record<string, unknown>;
            expectedVal = JSON.parse(tc.expectedJson);
          } catch {
            throw new Error(`Test case #${idx + 1} gagal diparse sebagai JSON valid.`);
          }
          if (!inputObj || typeof inputObj !== 'object' || Array.isArray(inputObj)) {
            throw new Error(`Input test case #${idx + 1} harus berupa JSON object argumen fungsi.`);
          }
          return { input: inputObj, expected: expectedVal };
        });

        if (normalizedTestCases.length === 0) {
          throw new Error('Model tidak menghasilkan test cases.');
        }

        const problem = {
          id: `py-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          language: 'python' as const,
          title: parsed.title || 'Python Practice Problem',
          difficulty,
          topic,
          description: parsed.description || '',
          starterCode: parsed.starterCode || `def ${parsed.functionName || 'solution'}():\n    pass\n`,
          functionName: parsed.functionName || 'solution',
          referenceSolution: parsed.referenceSolution || '',
          examples: Array.isArray(parsed.examples) ? parsed.examples : [],
          testCases: normalizedTestCases,
          createdAt: new Date().toISOString(),
        };

        res.json({ problem, model });
        return;
      }

      // SQL Problem Generation (PostgreSQL 16 via PGlite WASM)
      const systemInstruction = `Kamu adalah pembuat soal latihan SQL (**PostgreSQL**) bergaya LeetCode / DataLemur untuk analisis data dan rekayasa data.
ATURAN WAJIB POSTGRESQL:
1. Tulis deskripsi soal dalam Bahasa Indonesia yang jelas dan terstruktur, sebutkan nama kolom output dan aturan pengurutan (ORDER BY) secara eksplisit agar hasil deterministik.
2. \`schemaSQL\` HARUS 100% valid untuk **PostgreSQL 16**. Gunakan tipe data PostgreSQL standar (INT / INTEGER, BIGINT, NUMERIC, TEXT, VARCHAR, DATE, TIMESTAMP, BOOLEAN). Jangan gunakan perintah psql seperti \\c atau CREATE DATABASE.
3. \`referenceSolution\` HARUS 100% valid untuk **PostgreSQL 16**!
   - Gunakan sintaks PostgreSQL idiomatik seperti CTE (\`WITH ...\`), Window Functions (\`ROW_NUMBER()\`, \`RANK()\`, \`DENSE_RANK()\`, \`LAG()\`, \`LEAD()\`, \`SUM() OVER(...)\`), \`DATE_TRUNC()\`, \`INTERVAL\`, \`EXTRACT()\`, \`COALESCE()\`, \`FILTER (WHERE ...)\`, \`STRING_AGG()\`, \`DISTINCT ON\`, \`ROUND(..., 2)\`, atau \`::NUMERIC\` / \`::DATE\`.
   - Hindari fungsi khusus MySQL/SQLite/SQL Server seperti \`STRFTIME\`, \`IFNULL\`, \`DATE_FORMAT\`, \`TOP N\`, atau \`QUALIFY\`.
   - Pastikan \`referenceSolution\` mengembalikan minimal 1 baris data yang bermakna berdasarkan data di \`schemaSQL\`.
4. \`tablesPreview\` harus memuat setiap tabel yang dibuat di \`schemaSQL\` dengan kolom dan baris sampel yang sesuai dengan pernyataan INSERT di \`schemaSQL\`.
5. Sediakan data sampel yang kaya (minimal 6–12 baris) sehingga query terasa realistis dan menguji edge cases (misalnya nilai seri/ties, NULL, tanggal lintas bulan, atau multiple groups).`;

      const userPrompt = `Buat 1 soal latihan SQL (PostgreSQL) baru:
- Topik: ${topic}
- Tingkat Kesulitan: ${difficulty}
${customPrompt ? `- Skenario / Permintaan Khusus: ${customPrompt}` : '- Skenario: Buat kasus bisnis/analitik data yang realistis.'}

Kembalikan hanya JSON sesuai skema.`;

      const interaction = await ai.interactions.create({
        model,
        input: userPrompt,
        system_instruction: systemInstruction,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: SQL_PROBLEM_SCHEMA,
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Model tidak mengembalikan respons teks.', isRateLimit: false, model });
        return;
      }

      const parsed = JSON.parse(stripJsonFences(rawText)) as {
        id: string;
        title: string;
        difficulty: string;
        topic: string;
        description: string;
        schemaSQL: string;
        starterCode: string;
        referenceSolution: string;
        tablesPreview: Array<{
          tableName: string;
          columns: string[];
          rowsJson: string;
        }>;
      };

      const tablesPreview = (parsed.tablesPreview || []).map((t) => {
        let rows: Array<Array<string | number | boolean | null>> = [];
        try {
          const parsedRows = JSON.parse(t.rowsJson);
          if (Array.isArray(parsedRows)) {
            rows = parsedRows;
          }
        } catch {
          rows = [];
        }
        return {
          tableName: t.tableName,
          columns: Array.isArray(t.columns) ? t.columns : [],
          rows,
        };
      });

      const problem = {
        id: `sql-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        language: 'sql' as const,
        title: parsed.title || 'SQL Practice Problem',
        difficulty,
        topic,
        description: parsed.description || '',
        schemaSQL: parsed.schemaSQL || '',
        starterCode: parsed.starterCode || 'SELECT * FROM ...;',
        referenceSolution: parsed.referenceSolution || '',
        tablesPreview,
        createdAt: new Date().toISOString(),
      };

      res.json({ problem, model });
    } catch (err) {
      const apiErr = extractApiError(err);
      res.status(apiErr.status).json({
        error: apiErr.message,
        isRateLimit: apiErr.isRateLimit,
        model,
      });
    }
  });

  app.post('/api/ai/hint', async (req: Request, res: Response) => {
    const body = req.body as {
      problem?: {
        language: string;
        title: string;
        topic: string;
        difficulty: string;
        description: string;
        schemaSQL?: string;
      };
      userCode?: string;
      model?: string;
    };

    const model = normalizeModel(body.model);
    if (!body.problem) {
      res.status(400).json({ error: 'Data soal diperlukan.', isRateLimit: false, model });
      return;
    }

    try {
      const ai = getAIClient();
      const p = body.problem;

      const systemInstruction = `Kamu adalah mentor coding senior untuk latihan Python & SQL bergaya LeetCode.
Berikan petunjuk (Hint) yang ringkas, terstruktur dalam Markdown, dan berbahasa Indonesia.
ATURAN:
- JANGAN langsung memberikan solusi kode lengkap!
- Berikan 2–3 petunjuk bertahap: (1) intuisi inti / pola algoritma atau klausa SQL yang tepat, (2) struktur data atau langkah antara yang perlu diperhatikan, (3) satu jebakan/edge case penting.
- Jika user sudah menulis sebagian kode, tunjukkan arah perbaikan spesifik tanpa membocorkan seluruh jawaban.`;

      const prompt = `Soal (${p.language.toUpperCase()} — ${p.difficulty} — ${p.topic}):
Judul: ${p.title}

Deskripsi:
${p.description}
${p.schemaSQL ? `\nSchema SQL:\n\`\`\`sql\n${p.schemaSQL}\n\`\`\`` : ''}

Kode User Saat Ini:
\`\`\`${p.language}
${body.userCode || '(belum menulis kode)'}
\`\`\`

Berikan Hint singkat yang membantu user menemukan solusinya sendiri.`;

      const interaction = await ai.interactions.create({
        model,
        input: prompt,
        system_instruction: systemInstruction,
        store: false,
      });

      res.json({
        content: interaction.output_text?.trim() || 'Tidak ada hint yang dihasilkan.',
        model,
      });
    } catch (err) {
      const apiErr = extractApiError(err);
      res.status(apiErr.status).json({
        error: apiErr.message,
        isRateLimit: apiErr.isRateLimit,
        model,
      });
    }
  });

  app.post('/api/ai/review', async (req: Request, res: Response) => {
    const body = req.body as {
      problem?: {
        language: string;
        title: string;
        topic: string;
        difficulty: string;
        description: string;
        schemaSQL?: string;
        referenceSolution?: string;
      };
      userCode?: string;
      lastRunSummary?: string;
      model?: string;
    };

    const model = normalizeModel(body.model);
    if (!body.problem) {
      res.status(400).json({ error: 'Data soal diperlukan.', isRateLimit: false, model });
      return;
    }

    try {
      const ai = getAIClient();
      const p = body.problem;
      const isPython = p.language === 'python';

      const systemInstruction = isPython
        ? `Kamu adalah Principal Software Engineer yang melakukan Code Review untuk solusi Python.
Tulis review dalam Bahasa Indonesia (Markdown rapi) dengan bagian berikut:
1. **Ringkasan & Kebenaran Logika** (evaluasi apakah pendekatan user sudah tepat dan tangani edge cases)
2. **Analisis Kompleksitas** (Time Complexity & Space Complexity dalam notasi Big-O dengan penjelasan singkat)
3. **Kualitas Kode & Pythonic Style** (keterbacaan, penamaan, idiom Python)
4. **Saran Optimasi** (jika bisa lebih cepat atau lebih hemat memori, jelaskan pendekatannya dan contoh snippet singkat bila relevan)`
        : `Kamu adalah Staff Data Engineer yang melakukan Code Review untuk query SQL (**PostgreSQL**).
Tulis review dalam Bahasa Indonesia (Markdown rapi) dengan bagian berikut:
1. **Kebenaran Query & Edge Cases** (penanganan NULL, ties, duplikat, tipe data PostgreSQL, pengurutan)
2. **Efisiensi Query & Rekomendasi Indeks** (evaluasi CTE, subquery berkorelasi, window function, dan rekomendasi indeks PostgreSQL seperti B-Tree / composite index)
3. **Keterbacaan & Best Practice PostgreSQL** (formatting, alias, penggunaan fitur PostgreSQL yang bersih)
4. **Saran Perbaikan** (alternatif yang lebih bersih atau efisien bila ada)`;

      const prompt = `Soal (${p.language.toUpperCase()} — ${p.difficulty} — ${p.topic}):
Judul: ${p.title}

Deskripsi:
${p.description}
${p.schemaSQL ? `\nSchema SQL:\n\`\`\`sql\n${p.schemaSQL}\n\`\`\`` : ''}

Kode User:
\`\`\`${p.language}
${body.userCode || '(kosong)'}
\`\`\`

${body.lastRunSummary ? `Status Eksekusi Terakhir:\n${body.lastRunSummary}\n` : ''}
${p.referenceSolution ? `Referensi Solusi (hanya sebagai pembanding internal):\n\`\`\`${p.language}\n${p.referenceSolution}\n\`\`\`` : ''}

Berikan analisis Code Review yang tajam, konstruktif, dan mudah dipahami.`;

      const interaction = await ai.interactions.create({
        model,
        input: prompt,
        system_instruction: systemInstruction,
        store: false,
      });

      res.json({
        content: interaction.output_text?.trim() || 'Tidak ada ulasan yang dihasilkan.',
        model,
      });
    } catch (err) {
      const apiErr = extractApiError(err);
      res.status(apiErr.status).json({
        error: apiErr.message,
        isRateLimit: apiErr.isRateLimit,
        model,
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PySQL Drill server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
