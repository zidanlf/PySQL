import type { Problem } from '../types';

export const SEED_PROBLEMS: Problem[] = [
  {
    id: 'seed-py-two-sum',
    language: 'python',
    title: 'Two Sum — Pasangan Indeks Target',
    difficulty: 'Easy',
    topic: 'Array & Hashing',
    description: `Diberikan sebuah array bilangan bulat \`nums\` dan sebuah bilangan bulat \`target\`, kembalikan **indeks dari dua angka** dalam \`nums\` sehingga penjumlahannya sama dengan \`target\`.

Anda dapat mengasumsikan bahwa setiap input memiliki **tepat satu solusi**, dan Anda tidak boleh menggunakan elemen yang sama dua kali.

Kembalikan indeks dalam urutan menaik \`[i, j]\` dengan \`i < j\`.

### Constraints
- \`2 <= len(nums) <= 10^4\`
- \`-10^9 <= nums[i] <= 10^9\`
- \`-10^9 <= target <= 10^9\`
- Hanya ada satu jawaban yang valid untuk setiap test case.

### Target Kompleksitas
Cobalah menyelesaikannya dalam waktu **O(n)** menggunakan struktur data Hash Map (\`dict\`).`,
    starterCode: `def two_sum(nums: list[int], target: int) -> list[int]:
    # Tulis solusi Anda di sini
    pass
`,
    functionName: 'two_sum',
    referenceSolution: `def two_sum(nums: list[int], target: int) -> list[int]:
    seen = {}
    for idx, num in enumerate(nums):
        complement = target - num
        if complement in seen:
            return [seen[complement], idx]
        seen[num] = idx
    return []
`,
    examples: [
      {
        input: 'nums = [2, 7, 11, 15], target = 9',
        output: '[0, 1]',
        explanation: 'Karena nums[0] + nums[1] == 2 + 7 == 9, maka kita kembalikan [0, 1].',
      },
      {
        input: 'nums = [3, 2, 4], target = 6',
        output: '[1, 2]',
        explanation: 'nums[1] + nums[2] == 2 + 4 == 6.',
      },
      {
        input: 'nums = [3, 3], target = 6',
        output: '[0, 1]',
        explanation: 'Dua elemen dengan nilai sama berada di indeks 0 dan 1.',
      },
    ],
    testCases: [
      { input: { nums: [2, 7, 11, 15], target: 9 }, expected: [0, 1] },
      { input: { nums: [3, 2, 4], target: 6 }, expected: [1, 2] },
      { input: { nums: [3, 3], target: 6 }, expected: [0, 1] },
      { input: { nums: [-5, 12, 8, -3, 19], target: 7 }, expected: [0, 1] },
      { input: { nums: [0, 4, 3, 0], target: 0 }, expected: [0, 3] },
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    isSeed: true,
  },
  {
    id: 'seed-sql-top-salary',
    language: 'sql',
    title: 'Karyawan Gaji Tertinggi per Departemen',
    difficulty: 'Easy',
    topic: 'Window Functions (ROW_NUMBER, RANK, LAG/LEAD)',
    description: `Anda memiliki dua tabel: \`departments\` dan \`employees\`.

Tulis query **PostgreSQL** untuk menemukan **karyawan dengan gaji tertinggi di setiap departemen**. Jika ada lebih dari satu karyawan di departemen yang sama dengan gaji tertinggi yang sama (seri / *tie*), tampilkan **semuanya**.

### Kolom Output yang Diminta
Kembalikan kolom berikut secara persis:
- \`department_name\` — Nama departemen
- \`employee_name\` — Nama karyawan
- \`salary\` — Besaran gaji

### Aturan Pengurutan
Urutkan hasil berdasarkan \`department_name\` secara menaik (\`ASC\`), lalu \`employee_name\` secara menaik (\`ASC\`).`,
    schemaSQL: `CREATE TABLE departments (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE employees (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  department_id INTEGER NOT NULL REFERENCES departments(id),
  salary INTEGER NOT NULL
);

INSERT INTO departments (id, name) VALUES
  (1, 'Engineering'),
  (2, 'Product'),
  (3, 'Analytics');

INSERT INTO employees (id, name, department_id, salary) VALUES
  (101, 'Budi Santoso', 1, 18500000),
  (102, 'Siti Rahma', 1, 22000000),
  (103, 'Andi Pratama', 1, 22000000),
  (104, 'Dewi Lestari', 2, 19000000),
  (105, 'Rizky Hidayat', 2, 16500000),
  (106, 'Nadia Putri', 3, 17500000),
  (107, 'Fajar Nugroho', 3, 17500000),
  (108, 'Hendra Wijaya', 3, 15000000);`,
    starterCode: `-- Tulis query PostgreSQL Anda di sini
SELECT
  d.name AS department_name,
  e.name AS employee_name,
  e.salary
FROM employees e
JOIN departments d ON d.id = e.department_id
ORDER BY department_name ASC, employee_name ASC;
`,
    referenceSolution: `WITH ranked_employees AS (
  SELECT
    d.name AS department_name,
    e.name AS employee_name,
    e.salary,
    DENSE_RANK() OVER (
      PARTITION BY e.department_id
      ORDER BY e.salary DESC
    ) AS salary_rank
  FROM employees e
  JOIN departments d ON d.id = e.department_id
)
SELECT
  department_name,
  employee_name,
  salary
FROM ranked_employees
WHERE salary_rank = 1
ORDER BY department_name ASC, employee_name ASC;`,
    tablesPreview: [
      {
        tableName: 'departments',
        columns: ['id', 'name'],
        rows: [
          [1, 'Engineering'],
          [2, 'Product'],
          [3, 'Analytics'],
        ],
      },
      {
        tableName: 'employees',
        columns: ['id', 'name', 'department_id', 'salary'],
        rows: [
          [101, 'Budi Santoso', 1, 18500000],
          [102, 'Siti Rahma', 1, 22000000],
          [103, 'Andi Pratama', 1, 22000000],
          [104, 'Dewi Lestari', 2, 19000000],
          [105, 'Rizky Hidayat', 2, 16500000],
          [106, 'Nadia Putri', 3, 17500000],
          [107, 'Fajar Nugroho', 3, 17500000],
          [108, 'Hendra Wijaya', 3, 15000000],
        ],
      },
    ],
    createdAt: '2026-01-01T00:01:00.000Z',
    isSeed: true,
  },
];
