import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Đọc tệp .env tối giản (không cần phụ thuộc bên ngoài).
 * Chỉ điền biến chưa có trong process.env để tôn trọng cấu hình môi trường thật.
 */
export function loadDotEnv(envPath = path.join(ROOT_DIR, '.env')) {
  if (!existsSync(envPath)) return;
  try {
    const raw = readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (key && !(key in process.env)) process.env[key] = value;
    }
  } catch {
    /* Bỏ qua nếu không đọc được .env */
  }
}

function resolveSecret(envValue, secretFilePath) {
  if (envValue && envValue.trim().length >= 16) return envValue.trim();
  try {
    if (existsSync(secretFilePath)) {
      const saved = readFileSync(secretFilePath, 'utf8').trim();
      if (saved.length >= 32) return saved;
    }
    mkdirSync(path.dirname(secretFilePath), { recursive: true });
    const generated = randomBytes(32).toString('hex');
    writeFileSync(secretFilePath, `${generated}\n`, { mode: 0o600 });
    return generated;
  } catch {
    return randomBytes(32).toString('hex');
  }
}

/**
 * Đọc số dương từ biến môi trường.
 * Giá trị không phải số hữu hạn (gõ sai, `NaN`, `Infinity`) sẽ rơi về mặc định
 * thay vì lọt vào phép tính — tránh trường hợp giới hạn dung lượng bị vô hiệu hoá.
 */
function readPositiveNumber(raw, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function createConfig(overrides = {}) {
  loadDotEnv();
  const env = { ...process.env, ...overrides };
  const nodeEnv = env.NODE_ENV || 'development';
  const dbPath = env.DUDU_DB_PATH
    ? (env.DUDU_DB_PATH === ':memory:' ? ':memory:' : path.resolve(ROOT_DIR, env.DUDU_DB_PATH))
    : path.join(ROOT_DIR, 'data', 'dudu.sqlite');

  const secretBaseDir = dbPath === ':memory:' ? path.join(ROOT_DIR, 'data') : path.dirname(dbPath);
  const secretFilePath = path.join(secretBaseDir, '.dudu-secret');
  const encryptionSecret = env.ENCRYPTION_KEY || env.SESSION_SECRET || (
    dbPath === ':memory:'
      ? randomBytes(32).toString('hex')
      : resolveSecret('', secretFilePath)
  );
  // Nguồn thực tế của khoá mã hoá — dùng cho cảnh báo vận hành lúc khởi động.
  const encryptionSecretSource = env.ENCRYPTION_KEY
    ? 'env:ENCRYPTION_KEY'
    : env.SESSION_SECRET
      ? 'env:SESSION_SECRET'
      : dbPath === ':memory:'
        ? 'ephemeral'
        : `file:${secretFilePath}`;

  const sessionTtlDays = Math.round(readPositiveNumber(env.SESSION_TTL_DAYS, 30, { min: 1, max: 3650 }));
  const sessionIdleDays = Math.round(readPositiveNumber(env.SESSION_IDLE_DAYS, sessionTtlDays, { min: 1, max: 3650 }));

  return {
    rootDir: ROOT_DIR,
    nodeEnv,
    isProd: nodeEnv === 'production',
    host: env.HOST || '127.0.0.1',
    port: Number(env.PORT ?? 3001),
    dbPath,
    distDir: path.resolve(ROOT_DIR, env.DIST_DIR || 'dist'),
    sessionCookieName: env.SESSION_COOKIE_NAME || 'dudu_session',
    sessionTtlDays,
    sessionIdleDays,
    encryptionSecret,
    encryptionSecretSource,
    geminiApiKey: (env.GEMINI_API_KEY || '').trim() || null,
    corsOrigin: (env.CORS_ORIGIN || '').trim() || null,
    trustProxy: env.TRUST_PROXY === 'true',
    cookieSecure: env.COOKIE_SECURE === 'true' || (nodeEnv === 'production' && env.COOKIE_SECURE !== 'false'),
    rateLimitDisabled: env.DUDU_DISABLE_RATE_LIMIT === 'true',
    quietLogs: env.DUDU_QUIET_LOGS === 'true' || dbPath === ':memory:',
    maxCoursesPerUser: Math.max(5, Math.round(readPositiveNumber(env.MAX_COURSES_PER_USER, 50, { min: 5, max: 500 }))),
    // Mặc định giữ nguyên hành vi cũ (20/25 MB) để không làm hỏng dữ liệu đã đồng bộ;
    // hạ xuống bằng MAX_COURSE_MB / MAX_DOCUMENT_MB nếu muốn siết chặt hơn.
    maxCourseBytes: Math.round(readPositiveNumber(env.MAX_COURSE_MB, 20, { min: 0.25, max: 64 }) * 1024 * 1024),
    maxDocumentBytes: Math.round(readPositiveNumber(env.MAX_DOCUMENT_MB, 25, { min: 1, max: 128 }) * 1024 * 1024),
    serverAiDailyRequests: Math.floor(readPositiveNumber(env.SERVER_AI_DAILY_LIMIT, 30, { min: 1 })),
    serverAiDailyChars: Math.floor(readPositiveNumber(env.SERVER_AI_DAILY_CHARS, 120_000, { min: 1000 })),
    // Sao lưu SQLite tự động (0 = tắt). Mặc định mỗi 24 giờ, giữ 7 bản, lưu cạnh file DB (trong volume Docker).
    backupIntervalHours: readPositiveNumber(env.DUDU_BACKUP_INTERVAL_HOURS, 24, { min: 0, max: 24 * 30 }),
    backupKeep: Math.max(1, Math.round(readPositiveNumber(env.DUDU_BACKUP_KEEP, 7, { min: 1, max: 365 }))),
    backupDir: env.BACKUP_DIR
      ? path.resolve(env.BACKUP_DIR)
      : (dbPath === ':memory:' ? null : path.join(path.dirname(dbPath), 'backups')),
  };
}
