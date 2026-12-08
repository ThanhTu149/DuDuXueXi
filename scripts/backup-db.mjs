/**
 * Sao lưu trực tuyến cơ sở dữ liệu SQLite bằng `VACUUM INTO` và kiểm tra tính toàn vẹn (`PRAGMA integrity_check`).
 * Dùng cho: `npm run db:backup` hoặc cron/systemd backup khi server đang chạy WAL mode.
 * Logic dùng chung nằm ở server/lib/backup.js (server cũng tự sao lưu định kỳ bằng nó).
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { backupSqliteDatabase, pruneOldBackups } from '../server/lib/backup.js';

export { backupSqliteDatabase, pruneOldBackups };

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const sourcePath = process.argv[2] || process.env.DUDU_DB_PATH || path.resolve('data/dudu.sqlite');
  const targetDir = process.argv[3] || process.env.BACKUP_DIR || path.resolve('backups');
  const result = backupSqliteDatabase(sourcePath, targetDir);
  const keep = Number(process.env.DUDU_BACKUP_KEEP || 0);
  const removed = keep > 0 ? pruneOldBackups(targetDir, keep) : [];
  console.log(`SQLite backup OK: ${result.path} (${result.sizeBytes} bytes, integrity_check=ok${removed.length ? `, removed ${removed.length} old` : ''})`);
}
