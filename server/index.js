import { createApp } from './app.js';
import { scheduleAutoBackup } from './lib/backup.js';

const serveStatic = process.env.DUDU_API_ONLY !== 'true';
const app = createApp({ serveStatic });

const address = await app.listen();
const host = typeof address === 'object' && address ? address.address : app.config.host;
const port = typeof address === 'object' && address ? address.port : app.config.port;

console.log(`DuDu Hán Ngữ Full-Stack Server đang chạy tại http://${host}:${port}`);
console.log(`  - API:      http://${host}:${port}/api/health`);
console.log(`  - Database: ${app.config.dbPath}`);
console.log(`  - Chế độ:   ${serveStatic ? `Full-Stack (API + ${app.config.distDir})` : 'API-only (dev proxy)'}`);

function logStartupWarnings() {
  const { config } = app;
  if (config.isProd) {
    const secretSource = config.encryptionSecretSource;
    if (secretSource.startsWith('file:')) {
      console.warn(
        `[DuDu Cảnh báo] Chưa đặt ENCRYPTION_KEY trong production — server đang dùng khoá tự sinh ở ${secretSource.slice(5)}. `
        + 'Hãy sao lưu file này CÙNG với SQLite: nếu mất, toàn bộ Gemini API key đã mã hoá của người dùng sẽ không thể giải mã. '
        + 'Nên đặt ENCRYPTION_KEY qua secret manager với >= 32 byte ngẫu nhiên.',
      );
    } else if (secretSource === 'env:SESSION_SECRET') {
      console.warn('[DuDu Cảnh báo] Đang dùng SESSION_SECRET làm khoá mã hoá Gemini key — nên đặt ENCRYPTION_KEY riêng cho production.');
    } else if (secretSource === 'ephemeral') {
      console.warn('[DuDu Cảnh báo] CSDL đang ở chế độ :memory: nên khoá mã hoá là tạm thời — mọi Gemini key đã lưu sẽ mất khi restart.');
    }
    if (!config.cookieSecure) {
      console.warn(
        '[DuDu Cảnh báo] COOKIE_SECURE đang tắt trong production — cookie phiên có thể bị lộ qua HTTP thường. '
        + 'Hãy chạy sau reverse proxy HTTPS và đặt COOKIE_SECURE=true.',
      );
    }
    if (!config.trustProxy) {
      console.log('[DuDu] TRUST_PROXY=false — rate limit dùng IP socket. Bật true nếu chạy sau Nginx/Caddy/Cloudflare.');
    }
  }
  if (!config.geminiApiKey) {
    console.log('[DuDu] Chưa cấu hình GEMINI_API_KEY — người dùng phải tự nhập key Gemini cá nhân trong Hồ sơ > Cài đặt.');
  }
}

logStartupWarnings();

const stopAutoBackup = scheduleAutoBackup({
  dbPath: app.config.dbPath,
  backupDir: app.config.backupDir,
  intervalHours: app.config.backupIntervalHours,
  keep: app.config.backupKeep,
});
if (app.config.backupIntervalHours > 0 && app.config.backupDir) {
  console.log(`  - Sao lưu:  mỗi ${app.config.backupIntervalHours} giờ → ${app.config.backupDir} (giữ ${app.config.backupKeep} bản)`);
}

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  stopAutoBackup();
  console.log(`\nĐang dừng DuDu Server (${signal})...`);
  try {
    await app.close();
  } finally {
    process.exit(0);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
