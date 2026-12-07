/**
 * Kiểm thử End-to-End Full-Stack thật (Production dist/ + Node SQLite Server + 2 thiết bị Puppeteer):
 *   npm run build && node scripts/test-fullstack-e2e.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer';
import { createApp } from '../server/app.js';

const bai01Quiz = JSON.parse(readFileSync(new URL('../data/quiz_bai01.json', import.meta.url), 'utf8'));

const tempDir = await mkdtemp(path.join(tmpdir(), 'dudu-fullstack-e2e-'));
const dbPath = path.join(tempDir, 'test.sqlite');

const app = createApp({
  configOverrides: {
    DUDU_DB_PATH: dbPath,
    ENCRYPTION_KEY: 'fullstack-e2e-secret-key-at-least-32-chars!!',
    DUDU_DISABLE_RATE_LIMIT: 'true',
  },
  serveStatic: true,
  seed: true,
});

const addr = await app.listen(0, '127.0.0.1');
const baseUrl = `http://127.0.0.1:${addr.port}`;
let browser;

const clickButton = async (page, text) => {
  await page.evaluate((label) => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label);
    if (!btn) throw new Error(`Không tìm thấy nút "${label}"`);
    btn.click();
  }, text);
};

const prepareLightDashboard = async (page) => {
  await page.evaluateOnNewDocument(() => {
    if (!localStorage.getItem('dudu-progress-v1')) {
      localStorage.setItem('dudu-progress-v1', JSON.stringify({ themeMode: 'light' }));
    }
    localStorage.setItem('dudu-vip-preview', 'true');
    const fetchNormally = window.fetch.bind(window);
    window.fetch = (resource, options) => {
      if (String(resource) === window.duduTestBlockedPath && options?.method !== 'GET') {
        return Promise.reject(new TypeError('Simulated offline request'));
      }
      if (String(resource).startsWith('https://api.open-meteo.com/v1/forecast?')) {
        return Promise.resolve(new Response(JSON.stringify([]), { headers: { 'Content-Type': 'application/json' } }));
      }
      return fetchNormally(resource, options);
    };
  });
};

try {
  browser = await puppeteer.launch({ headless: true });
  await mkdir('test-artifacts', { recursive: true });

  // =========================================================================
  // Thiết bị 1: Đăng ký tài khoản, làm quiz, tải khóa cộng đồng, xem xếp hạng
  // =========================================================================
  const ctx1 = await browser.createBrowserContext();
  const page1 = await ctx1.newPage();
  await prepareLightDashboard(page1);
  const errors1 = [];
  page1.on('pageerror', (e) => errors1.push(`pageerror: ${e.message}`));
  page1.on('console', (m) => { if (m.type() === 'error') errors1.push(`console: ${m.text()}`); });

  await page1.setViewport({ width: 1440, height: 900 });
  await page1.goto(baseUrl, { waitUntil: 'networkidle0' });
  await page1.waitForSelector('.dudu-light-hero');
  await clickButton(page1, 'Đăng nhập');
  await page1.waitForSelector('[role="dialog"][aria-labelledby="auth-modal-title"]');

  // Chuyển sang tab Tạo tài khoản
  await clickButton(page1, 'Đăng ký mới');
  await page1.waitForSelector('input[name="username"]');
  await page1.type('input[name="username"]', 'minhthu99');
  await page1.type('input[name="displayName"]', 'Minh Thư');
  await page1.type('input[name="email"]', 'minhthu@dudu.vn');
  await page1.type('input[name="password"]', 'secret123');
  await page1.type('input[name="confirmPassword"]', 'secret123');
  await page1.click('[aria-labelledby="auth-modal-title"] button[type="submit"]');

  // Đợi đóng modal và sidebar hiện tên người dùng
  await page1.waitForFunction(() => !document.querySelector('[role="dialog"][aria-labelledby="auth-modal-title"]'));
  await page1.waitForFunction(() => document.querySelector('aside')?.textContent.includes('Minh Thư'));
  await page1.waitForSelector('.dudu-light-goal');
  await page1.evaluate(() => document.querySelector('button[aria-label="Đóng thông báo"]')?.click());
  await page1.waitForFunction(() => [...document.querySelectorAll('.dudu-light-shell img')].every((image) => image.naturalWidth > 0));
  const dashboard = await page1.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > innerWidth,
    brokenImages: [...document.querySelectorAll('.dudu-light-shell img')].filter((image) => !image.complete || image.naturalWidth === 0).length,
  }));
  assert.deepEqual(dashboard, { overflow: false, brokenImages: 0 });
  await page1.screenshot({ path: 'test-artifacts/dashboard-signed-in-1440.png' });
  await page1.click('button[aria-label="Tài khoản"]');
  await page1.waitForSelector('.dudu-light-account-panel');
  await page1.waitForFunction(() => [...document.querySelectorAll('.dudu-light-account-panel img')].every((image) => image.naturalWidth > 0));
  await page1.screenshot({ path: 'test-artifacts/dashboard-account-menu-1440.png' });
  await page1.keyboard.press('Escape');
  await page1.waitForSelector('.dudu-light-account-panel', { hidden: true });
  await page1.setViewport({ width: 375, height: 812 });
  assert.equal(await page1.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page1.screenshot({ path: 'test-artifacts/dashboard-signed-in-375.png', fullPage: true });
  await page1.setViewport({ width: 1440, height: 900 });

  // Làm 1 câu quiz để kiếm XP (và kích hoạt đồng bộ tiến độ lên SQLite)
  // Đáp án và thứ tự câu được trộn mỗi lượt: đọc id câu hiện tại rồi trả lời đúng theo dữ liệu gốc.
  const answerCurrentCorrectly = async (page) => {
    await page.waitForSelector('main section[data-question-id]');
    const questionId = await page.$eval('main section[data-question-id]', (el) => el.dataset.questionId);
    const question = bai01Quiz.questions.find((item) => item.id === questionId);
    assert.ok(question, `Không tìm thấy câu ${questionId} trong dữ liệu Bài 1`);
    if (Array.isArray(question.options) && question.options.length) {
      const correctText = question.options.find((option) => option.id === question.correct_option).text;
      await page.evaluate((text) => {
        const buttons = [...document.querySelectorAll('main section[data-question-id] button')];
        buttons.find((b) => b.querySelector('span.min-w-0')?.textContent.trim() === text)?.click();
      }, correctText);
    } else {
      await page.type('main section[data-question-id] textarea', question.sample_answer);
      await clickButton(page, 'Kiểm tra');
    }
    await page.waitForFunction(() => document.querySelector('main')?.textContent.includes('Chính xác!'));
  };
  await clickButton(page1, 'Quiz');
  await answerCurrentCorrectly(page1);
  const waitForCloudAnswers = (count) => page1.waitForFunction(async (expected) => {
    const result = await (await fetch('/api/progress/hanngu-tap2')).json();
    return result.progress?.todayCount === expected;
  }, { polling: 275, timeout: 10000 }, count);
  await waitForCloudAnswers(1);
  await clickButton(page1, 'Tiếp');
  await page1.waitForFunction(() => document.querySelector('main [role="progressbar"]')?.getAttribute('aria-label').startsWith('Tiến độ câu 2 '));
  // Offline study events are queued locally, then replayed after reconnect.
  await page1.evaluate(() => { window.duduTestBlockedPath = '/api/events'; });
  await answerCurrentCorrectly(page1);
  await waitForCloudAnswers(2);
  await page1.waitForFunction(() => JSON.parse(localStorage.getItem('dudu-cloud-events-v1') || 'null')?.events?.length === 1);
  await page1.evaluate(() => {
    window.duduTestBlockedPath = null;
    window.dispatchEvent(new Event('online'));
  });
  await page1.waitForFunction(() => !localStorage.getItem('dudu-cloud-events-v1'), { timeout: 10000 });
  const quizEvents = app.db.prepare("SELECT COUNT(*) AS n FROM study_events WHERE event_type = 'quiz_answer'").get().n;
  assert.equal(quizEvents, 2, `Sự kiện học offline phải được gửi lại khi có mạng, nhận ${quizEvents}`);
  await page1.click('button[aria-label="Thoát quiz"]');
  const dbProg = app.db.prepare("SELECT xp FROM user_progress WHERE course_id = 'hanngu-tap2'").get();
  assert.ok(dbProg && dbProg.xp >= 10, `Tiến độ XP phải được đồng bộ lên SQLite, nhận: ${JSON.stringify(dbProg)}`);
  await page1.waitForFunction(() => document.querySelector('.dudu-light-goal')?.textContent.includes('2/20 câu'));

  // A failed preference update must replay after reconnect.
  await page1.evaluate(() => { window.duduTestBlockedPath = '/api/settings'; });
  await page1.click('button[aria-label="Chuyển sang giao diện Tối"]');
  await page1.waitForFunction(() => JSON.parse(localStorage.getItem('dudu-cloud-pending-v1'))?.settingsPatch?.themeMode === 'dark');
  await page1.evaluate(() => {
    window.duduTestBlockedPath = null;
    window.dispatchEvent(new Event('online'));
  });
  await page1.waitForFunction(async () => (await (await fetch('/api/settings')).json()).settings?.themeMode === 'dark');
  await page1.click('button[aria-label="Chuyển sang giao diện Sáng"]');
  await page1.waitForSelector('.dudu-light-goal');
  await page1.waitForFunction(async () => (await (await fetch('/api/settings')).json()).settings?.themeMode === 'light');

  // Mở màn Cộng đồng -> kiểm tra khóa học mẫu -> nhân bản vào thư viện
  await clickButton(page1, 'Cộng đồng');
  await page1.waitForFunction(() => document.querySelector('main')?.textContent.includes('HSK 1 — Giao tiếp hằng ngày'));
  await page1.evaluate(() => {
    const btn = [...document.querySelectorAll('main article button')].find((b) => b.textContent.trim() === 'Thêm vào thư viện');
    if (!btn) throw new Error('Không thấy nút Thêm vào thư viện');
    btn.click();
  });
  await page1.waitForFunction(() => document.querySelector('main')?.textContent.includes('Đã thêm'));

  // Xem tab Bảng xếp hạng
  await clickButton(page1, 'Bảng xếp hạng');
  await page1.waitForFunction(() => document.querySelector('main')?.textContent.includes('Minh Thư'));
  await page1.waitForFunction(() => document.querySelector('main')?.textContent.includes('#1'));

  // Mở màn Gia sư AI -> kiểm tra giao diện sạch không lỗi
  await clickButton(page1, 'Lộ trình');
  await page1.waitForSelector('.dudu-light-goal');
  await clickButton(page1, 'Gia sư AI');
  await page1.waitForFunction(() => document.querySelector('main')?.textContent.includes('Trò chuyện cùng Trúc'));

  assert.deepEqual(errors1, [], `Thiết bị 1 có lỗi console/pageerror: ${errors1.join(' | ')}`);
  await ctx1.close();

  // =========================================================================
  // Thiết bị 2 (trình duyệt mới tinh): Đăng nhập & kiểm tra đồng bộ 2 chiều!
  // =========================================================================
  const ctx2 = await browser.createBrowserContext();
  const page2 = await ctx2.newPage();
  await prepareLightDashboard(page2);
  const errors2 = [];
  page2.on('pageerror', (e) => errors2.push(`pageerror: ${e.message}`));
  page2.on('console', (m) => { if (m.type() === 'error') errors2.push(`console: ${m.text()}`); });

  await page2.setViewport({ width: 1440, height: 900 });
  await page2.goto(baseUrl, { waitUntil: 'networkidle0' });
  await page2.waitForSelector('.dudu-light-hero');
  await clickButton(page2, 'Đăng nhập');
  await page2.waitForSelector('input[name="identifier"]');
  await page2.type('input[name="identifier"]', 'minhthu99');
  await page2.type('input[name="password"]', 'secret123');
  await page2.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"][aria-labelledby="auth-modal-title"]');
    dialog.querySelector('button[type="submit"]').click();
  });

  // Kiểm tra tên + XP từ Thiết bị 1 tự động khôi phục trên Thiết bị 2
  await page2.waitForFunction(() => document.querySelector('aside')?.textContent.includes('Minh Thư'));
  await page2.waitForFunction(() => document.querySelector('.dudu-light-goal')?.textContent.includes('2/20 câu'), { timeout: 10000 });

  // Kiểm tra khóa học cộng đồng đã tải ở Thiết bị 1 tự động xuất hiện trong Thư viện Thiết bị 2!
  await clickButton(page2, 'Thư viện');
  await page2.waitForFunction(() => document.querySelector('main')?.textContent.includes('HSK 1 — Giao tiếp hằng ngày'), { timeout: 10000 });

  // Kiểm tra Thống kê đám mây trong Hồ sơ > Hoạt động
  await clickButton(page2, 'Hồ sơ');
  await page2.waitForFunction(() => [...document.querySelectorAll('main button')].some((b) => b.textContent.trim() === 'Hoạt động'));
  await clickButton(page2, 'Hoạt động');
  await page2.waitForFunction(() => document.querySelector('main')?.textContent.includes('Tổng hợp toàn tài khoản'), { timeout: 10000 });

  // Kiểm tra cô lập máy dùng chung: đăng xuất tài khoản 1 rồi đăng ký tài khoản 2 trên CÙNG trình duyệt!
  await clickButton(page2, 'Lộ trình');
  await page2.waitForSelector('.dudu-light-goal');
  await page2.click('button[aria-label="Tài khoản"]');
  await page2.evaluate(() => { window.duduTestBlockedPath = '/api/auth/logout'; });
  await clickButton(page2, 'Đăng xuất');
  await page2.waitForFunction(() => document.body.textContent.includes('Chưa đăng xuất được'));
  assert.ok(await page2.$('.dudu-light-goal'), 'Phiên phải giữ nguyên nếu máy chủ chưa xác nhận đăng xuất');
  await page2.evaluate(() => { window.duduTestBlockedPath = null; });
  await page2.waitForSelector('.dudu-light-logout:not([disabled])');
  await clickButton(page2, 'Đăng xuất');
  await page2.waitForFunction(() => document.querySelector('main')?.textContent.includes('Học tiếng Trung cùng DuDu'));

  await clickButton(page2, 'Đăng nhập');
  await page2.waitForSelector('[role="dialog"][aria-labelledby="auth-modal-title"]');
  await clickButton(page2, 'Đăng ký mới');
  await page2.waitForSelector('input[name="username"]');
  await page2.type('input[name="username"]', 'an_le_new');
  await page2.type('input[name="displayName"]', 'An Lê');
  await page2.type('input[name="password"]', 'secret123');
  await page2.type('input[name="confirmPassword"]', 'secret123');
  await page2.click('[aria-labelledby="auth-modal-title"] button[type="submit"]');
  await page2.waitForFunction(() => document.querySelector('aside')?.textContent.includes('An Lê'));
  await new Promise((r) => setTimeout(r, 800));

  // Tài khoản mới An Lê trên máy dùng chung KHÔNG ĐƯỢC thừa hưởng khóa học riêng hay XP của Minh Thư!
  await clickButton(page2, 'Thư viện');
  await new Promise((r) => setTimeout(r, 400));
  const leakedCourse = await page2.evaluate(() => document.querySelector('main')?.textContent.includes('HSK 1 — Giao tiếp hằng ngày'));
  assert.equal(leakedCourse, false, 'Tài khoản khác trên cùng máy không được thừa hưởng khóa học của tài khoản trước');
  const anDbProg = app.db.prepare("SELECT xp FROM user_progress p JOIN users u ON u.id = p.user_id WHERE u.username = 'an_le_new'").get();
  assert.ok(!anDbProg || anDbProg.xp === 0, `Tài khoản mới không được thừa hưởng XP của tài khoản trước, nhận: ${JSON.stringify(anDbProg)}`);

  // Kiểm tra ETag + 304 và gzip trên máy chủ tĩnh production
  const assetRes = await fetch(`${baseUrl}/index.html`, { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(assetRes.status, 200);
  const etag = assetRes.headers.get('etag');
  assert.ok(etag, 'Static server phải trả ETag');
  const notModified = await fetch(`${baseUrl}/index.html`, { headers: { 'If-None-Match': etag } });
  assert.equal(notModified.status, 304, 'Static server phải trả 304 khi If-None-Match khớp ETag');

  assert.deepEqual(errors2, [], `Thiết bị 2 có lỗi console/pageerror: ${errors2.join(' | ')}`);
  await ctx2.close();

  console.log(`Full-Stack E2E OK: đăng ký, đồng bộ ${dbProg.xp} XP sang SQLite, clone khóa cộng đồng, bảng xếp hạng #1, Gia sư AI, thống kê cloud, khôi phục trên Thiết bị 2, cô lập tài khoản trên máy dùng chung, ETag 304 (0 lỗi console).`);
} finally {
  if (browser) await browser.close();
  await app.close();
  await rm(tempDir, { recursive: true, force: true }).catch(() => {});
}
