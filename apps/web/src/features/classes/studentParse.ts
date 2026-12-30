/**
 * 批量粘贴学生名单解析（纯函数，便于测试与复用）。
 *
 * 规则（清单 6.4）：
 *  - 每行一名学生；列顺序：英文名 [中文名] [学号]；
 *  - 分隔符优先级：Tab → 英文/中文逗号 → 两个及以上空格；单个空格不分列（英文名可含空格）；
 *  - 空行忽略；英文名必填且须包含英文字母（不能是纯数字/符号）；
 *  - 英文名同班唯一（忽略大小写、全半角与多余空格），同一份粘贴中也不允许重复；
 *  - 每行最多 3 列；错误行给出明确原因，不阻塞其它行预览。
 */

export interface ParsedStudentRow {
  /** 在原始文本中的行号（从 1 开始，含空行） */
  lineNo: number;
  /** 原始行文本 */
  raw: string;
  englishName: string;
  /** 空字符串表示未填 */
  chineseName: string;
  /** 空字符串表示未填 */
  studentNo: string;
  /** 英文名比较键（NFKC + 压缩空白 + 小写），仅当英文名有效时非空 */
  key: string;
  errors: string[];
  ok: boolean;
}

export interface BulkParseResult {
  /** 非空行解析结果（保持原始顺序） */
  rows: ParsedStudentRow[];
  validRows: ParsedStudentRow[];
  errorRows: ParsedStudentRow[];
  /** 非空行总数 */
  totalLines: number;
}

/** 与 core 的 nameKey 一致：NFKC → 去首尾 → 压缩空白 → 小写 */
export function normalizeStudentNameKey(raw: string): string {
  return raw
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/** 英文名展示规范化：去首尾空白、压缩连续空白（保留大小写） */
export function normalizeEnglishNameInput(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/** 英文名校验：须包含 A–Z/a–z */
export function hasEnglishLetter(name: string): boolean {
  return /[A-Za-z]/.test(name);
}

function dropTrailingEmpty(cells: string[]): string[] {
  const result = cells.map((cell) => cell.trim());
  while (result.length > 1 && result[result.length - 1] === '') result.pop();
  return result;
}

/** 把一行文本拆成单元格（不做英文名校验） */
export function splitStudentLine(line: string): string[] {
  const text = line.replace(/[\u00A0\u3000]/g, ' ').trim();
  if (text === '') return [];
  if (text.includes('\t')) return dropTrailingEmpty(text.split('\t'));
  if (/[,，]/.test(text)) return dropTrailingEmpty(text.split(/[,，]/));
  if (/ {2,}/.test(text)) return dropTrailingEmpty(text.split(/ {2,}/));
  return [text];
}

/**
 * 解析批量粘贴文本。
 * @param text 文本域内容（\n 或 \r\n 换行）
 * @param existingNames 当前班在读学生英文名（用于同班重名校验）
 */
export function parseBulkStudents(text: string, existingNames: Iterable<string> = []): BulkParseResult {
  const existingKeys = new Set<string>();
  for (const name of existingNames) {
    const key = normalizeStudentNameKey(name);
    if (key !== '') existingKeys.add(key);
  }

  const seenInBatch = new Map<string, number>();
  const rows: ParsedStudentRow[] = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');

  lines.forEach((raw, index) => {
    const lineNo = index + 1;
    if (raw.trim() === '') return;

    const cells = splitStudentLine(raw);
    const errors: string[] = [];
    if (cells.length > 3) {
      errors.push('列数过多：每行最多 3 列（英文名 中文名 学号），请检查是否多写了分隔符');
    }

    const englishRaw = cells[0] ?? '';
    const englishName = normalizeEnglishNameInput(englishRaw);
    const chineseName = (cells[1] ?? '').trim();
    const studentNo = (cells[2] ?? '').trim();

    let key = '';
    if (englishName === '') {
      errors.push('英文名为空（第一列必填）');
    } else if (!hasEnglishLetter(englishName)) {
      errors.push(`英文名「${englishName}」须包含英文字母（不能是纯数字或符号）`);
    } else {
      key = normalizeStudentNameKey(englishName);
      if (existingKeys.has(key)) {
        errors.push(`本班已存在英文名为「${englishName}」的在读学生`);
      }
      const firstLine = seenInBatch.get(key);
      if (firstLine !== undefined) {
        errors.push(`与第 ${firstLine} 行英文名重复（「${englishName}」）`);
      } else {
        seenInBatch.set(key, lineNo);
      }
    }

    rows.push({
      lineNo,
      raw,
      englishName,
      chineseName,
      studentNo,
      key,
      errors,
      ok: errors.length === 0,
    });
  });

  const validRows = rows.filter((row) => row.ok);
  const errorRows = rows.filter((row) => !row.ok);
  return { rows, validRows, errorRows, totalLines: rows.length };
}

/** 把有效行重新序列化为可再次粘贴的文本（Tab 分隔，用于「仅保留有效行」） */
export function serializeValidRows(rows: readonly ParsedStudentRow[]): string {
  return rows
    .filter((row) => row.ok)
    .map((row) => {
      const cells = [row.englishName, row.chineseName, row.studentNo];
      while (cells.length > 1 && cells[cells.length - 1] === '') cells.pop();
      return cells.join('\t');
    })
    .join('\n');
}
