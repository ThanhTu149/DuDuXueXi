/**
 * Sao lưu trực tuyến SQLite bằng `VACUUM INTO` + kiểm tra `PRAGMA integrity_check`,
 * và xoay vòng giữ lại N bản mới nhất. Dùng chung cho `npm run db:backup` và lịch tự động của server
 * (đặt trong server/ để image Docker — vốn chỉ copy server/ và dist/ — vẫn dùng được).
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const BACKUP_FILE_RE = /^dudu-.+\.sqlite$/;

/**
 * Tạo bản sao lưu SQLite nhất quán từ `sourceDbPath` vào `backupDir`. Trả về `{ path, sizeBytes }`.
 */
export function backupSqliteDatabase(sourceDbPath, backupDir = 'backups') {
  const resolvedSource = path.resolve(sourceDbPath);
  if (!fs.existsSync(resolvedSource)) {
    throw new Error(`Không tìm thấy file SQLite nguồn: ${resolvedSource}`);
  }

  const resolvedDir = path.resolve(backupDir);
  fs.mkdirSync(resolvedDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(resolvedDir, `dudu-${stamp}.sqlite`);
  if (fs.existsSync(backupPath)) {
    fs.unlinkSync(backupPath);
  }

  const db = new DatabaseSync(resolvedSource);
  try {
    db.exec('PRAGMA busy_timeout = 5000;');
    const escapedPath = backupPath.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escapedPath}';`);
  } finally {
    db.close();
  }

  const verifyDb = new DatabaseSync(backupPath, { readOnly: true });
  try {
    const row = verifyDb.prepare('PRAGMA integrity_check;').get();
    if (!row || row.integrity_check !== 'ok') {
      throw new Error(`Bản sao lưu SQLite không đạt PRAGMA integrity_check: ${JSON.stringify(row)}`);
    }
  } finally {
    verifyDb.close();
  }

  const stat = fs.statSync(backupPath);
  return { path: backupPath, sizeBytes: stat.size };
}

/** Xoá các bản sao lưu cũ, chỉ giữ `keep` bản mới nhất. Trả về danh sách file đã xoá. */
export function pruneOldBackups(backupDir, keep = 7) {
  const resolvedDir = path.resolve(backupDir);
  if (!fs.existsSync(resolvedDir)) return [];
  const files = fs.readdirSync(resolvedDir)
    .filter((name) => BACKUP_FILE_RE.test(name))
    .map((name) => ({ name, mtime: fs.statSync(path.join(resolvedDir, name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime || b.name.localeCompare(a.name));
  const removed = [];
  for (const file of files.slice(Math.max(1, keep))) {
    try {
      fs.unlinkSync(path.join(resolvedDir, file.name));
      removed.push(file.name);
    } catch { /* bỏ qua file đang bị khoá */ }
  }
  return removed;
}

/**
 * Lên lịch sao lưu định kỳ (chạy 1 lần sau 1 phút khởi động, rồi mỗi `intervalHours`).
 * Trả về hàm huỷ lịch. Timer được `unref` để không giữ process.
 */
export function scheduleAutoBackup({ dbPath, backupDir, intervalHours, keep, logger = console }) {
  if (!dbPath || dbPath === ':memory:' || !(intervalHours > 0)) return () => {};
  const run = () => {
    try {
      const result = backupSqliteDatabase(dbPath, backupDir);
      const removed = pruneOldBackups(backupDir, keep);
      logger.log(`[DuDu] Sao lưu tự động OK: ${result.path} (${result.sizeBytes} bytes${removed.length ? `, xoá ${removed.length} bản cũ` : ''})`);
    } catch (error) {
      logger.warn(`[DuDu] Sao lưu tự động thất bại: ${error.message}`);
    }
  };
  const first = setTimeout(run, 60_000);
  const timer = setInterval(run, intervalHours * 60 * 60 * 1000);
  first.unref?.();
  timer.unref?.();
  return () => { clearTimeout(first); clearInterval(timer); };
}
