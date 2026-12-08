/**
 * Kiểm thử toàn bộ Full-Stack Backend API (SQLite :memory:, deterministic, không gọi mạng thật):
 *   node scripts/test-api.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server/app.js';
import { createConfig } from '../server/config.js';
import { getIsoWeekKey } from '../server/db/database.js';
import { DAILY_EVENT_XP_CAP, EVENT_XP_CAPS, mergeServerProgress } from '../server/routes/sync.js';
import { describeGeminiQuota, pickFallbackModels } from '../server/routes/ai.js';
import { isPristineProgress, mergeLocalAndCloudProgress } from '../src/lib/cloudSync.js';
import { backupSqliteDatabase, pruneOldBackups } from './backup-db.mjs';

class TestClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
  }

  cookieHeader() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  captureCookies(response) {
    const raw = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
    for (const entry of raw) {
      const pair = entry.split(';')[0];
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      const val = pair.slice(eq + 1).trim();
      if (!val || /Max-Age=0/i.test(entry)) this.cookies.delete(name);
      else this.cookies.set(name, val);
    }
  }

  async req(path, { method = 'GET', body = undefined, headers = {} } = {}) {
    const reqHeaders = { Accept: 'application/json', ...headers };
    const cookie = this.cookieHeader();
    if (cookie) reqHeaders.Cookie = cookie;
    const init = { method, headers: reqHeaders };
    if (body !== undefined) {
      reqHeaders['Content-Type'] = 'application/json';
      init.body = typeof body === 'string' ? body : JSON.stringify(body);
    }
    const res = await fetch(`${this.baseUrl}${path}`, init);
    this.captureCookies(res);
    const data = await res.json().catch(() => null);
    return { status: res.status, headers: res.headers, data };
  }
}

const app = createApp({
  configOverrides: {
    DUDU_DB_PATH: ':memory:',
    ENCRYPTION_KEY: 'test-encryption-secret-key-at-least-32-chars!!',
    DUDU_DISABLE_RATE_LIMIT: 'true',
  },
  serveStatic: false,
  seed: true,
});

const addr = await app.listen(0, '127.0.0.1');
const baseUrl = `http://127.0.0.1:${addr.port}`;

try {
  const alice = new TestClient(baseUrl);
  const aliceDevice2 = new TestClient(baseUrl);
  const bob = new TestClient(baseUrl);

  // 1. Health + schema v3 + security headers + X-Request-Id + seeded official community courses + guest session check
  const health = await alice.req('/api/health', { headers: { 'X-Request-Id': 'req-trace-12345678' } });
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.equal(health.data.schemaVersion, 6);
  assert.equal(health.headers.get('x-request-id'), 'req-trace-12345678');
  assert.ok(health.data.stats.communityCourses >= 2);
  assert.match(health.headers.get('content-security-policy') || '', /default-src 'self'/);
  assert.match(health.headers.get('content-security-policy') || '', /connect-src[^;]*https:\/\/api\.open-meteo\.com/);
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(health.headers.get('permissions-policy'));

  const autoReqIdHealth = await alice.req('/api/health');
  assert.ok(autoReqIdHealth.headers.get('x-request-id'));

  // Community pagination check (no chapters_json overhead)
  const pagedComm = await alice.req('/api/community/courses?limit=1&offset=0');
  assert.equal(pagedComm.status, 200);
  assert.equal(pagedComm.data.courses.length, 1);
  assert.ok(pagedComm.data.total >= 2);
  assert.equal(Object.hasOwn(pagedComm.data.courses[0], 'chapters'), false);

  const guestMe = await alice.req('/api/auth/me');
  assert.equal(guestMe.status, 200);
  assert.equal(guestMe.data.authenticated, false);
  assert.equal(guestMe.data.user, null);

  // Protected route returns 401 when unauthenticated
  assert.equal((await alice.req('/api/sync/bootstrap')).status, 401);

  // 2. Register, validation, login (username & email), sessions, password change
  assert.equal((await alice.req('/api/auth/register', { method: 'POST', body: { username: 'ab', password: '123' } })).status, 400);

  const regAlice = await alice.req('/api/auth/register', {
    method: 'POST',
    body: { username: 'alice_cn', email: 'alice@dudu.vn', displayName: 'Alice Nguyễn', password: 'password123' },
  });
  assert.equal(regAlice.status, 201);
  assert.equal(regAlice.data.user.username, 'alice_cn');

  // Duplicate username rejected
  const dup = await bob.req('/api/auth/register', {
    method: 'POST',
    body: { username: 'ALICE_CN', password: 'password123' },
  });
  assert.equal(dup.status, 409);

  // Second device login by email
  const login2 = await aliceDevice2.req('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'alice@dudu.vn', password: 'password123' },
  });
  assert.equal(login2.status, 200);
  assert.equal(login2.data.user.username, 'alice_cn');

  // Wrong password rejected
  assert.equal((await bob.req('/api/auth/login', { method: 'POST', body: { identifier: 'alice_cn', password: 'wrong' } })).status, 401);

  // Sessions list shows 2 sessions
  const sessionsRes = await alice.req('/api/auth/sessions');
  assert.equal(sessionsRes.status, 200);
  assert.equal(sessionsRes.data.sessions.length, 2);

  // Password change revokes second device session
  const chPass = await alice.req('/api/auth/password', {
    method: 'POST',
    body: { currentPassword: 'password123', newPassword: 'newpassword456' },
  });
  assert.equal(chPass.status, 200);
  assert.equal((await aliceDevice2.req('/api/auth/me')).data.authenticated, false);
  assert.equal((await alice.req('/api/auth/me')).data.authenticated, true);

  // Register Bob
  const regBob = await bob.req('/api/auth/register', {
    method: 'POST',
    body: { username: 'bob_han', displayName: 'Bob Trần', password: 'password123' },
  });
  assert.equal(regBob.status, 201);
  const wrongAccount = await bob.req('/api/settings', {
    method: 'PUT',
    headers: { 'X-DuDu-Account': regAlice.data.user.id },
    body: { themeMode: 'dark' },
  });
  assert.equal(wrongAccount.status, 409);
  assert.equal(wrongAccount.data.error.code, 'account_changed');
  assert.equal((await bob.req('/api/settings')).data.settings.themeMode, 'auto');

  // 3. Encrypted Gemini API key storage (AES-256-GCM)
  const rawSecret = 'AIzaSyFakeSecretKey1234567890ABCD';
  const saveKeyRes = await alice.req('/api/settings/gemini-key', {
    method: 'PUT',
    body: { apiKey: rawSecret, geminiModel: 'gemini-2.5-flash' },
  });
  assert.equal(saveKeyRes.status, 200);
  assert.equal(saveKeyRes.data.configured, true);
  assert.equal(saveKeyRes.data.hint, 'AIza••••ABCD');

  // Confirm raw DB row does NOT contain plaintext key!
  const rawRow = app.db.prepare('SELECT gemini_key_enc, gemini_key_iv, gemini_key_tag FROM user_settings WHERE user_id = ?').get(regAlice.data.user.id);
  assert.ok(rawRow.gemini_key_enc && rawRow.gemini_key_iv && rawRow.gemini_key_tag);
  assert.equal(rawRow.gemini_key_enc.includes(rawSecret), false);

  // GET /api/settings never leaks raw key
  const settingsRes = await alice.req('/api/settings');
  assert.equal(settingsRes.status, 200);
  assert.equal(settingsRes.data.settings.geminiKeyConfigured, true);
  assert.equal(settingsRes.data.settings.geminiModel, 'gemini-2.5-flash');
  assert.equal(JSON.stringify(settingsRes.data).includes(rawSecret), false);

  // 4. Progress sync & smart merge + analytics events
  const weekKey = getIsoWeekKey();
  const prog1 = await alice.req('/api/progress/hanngu-tap2', {
    method: 'PUT',
    body: {
      progress: {
        xp: 120,
        streak: 3,
        accuracy: { correct: 10, total: 12 },
        achievements: ['first_lesson'],
        bookmarks: ['bai01_w001'],
        studyDates: ['2026-11-24'],
        weeklyXP: { [weekKey]: 120 },
        baiProgress: { 1: { completed: true, quizDone: 30, quizCorrect: 28, attemptedIds: ['q1'], correctIds: ['q1'] } },
        _savedAt: '2026-11-25T01:00:00.000Z',
      },
    },
  });
  assert.equal(prog1.status, 200);
  assert.equal(prog1.data.version, 1);

  // Merge update from an older/other device with distinct bookmark/achievement
  const prog2 = await alice.req('/api/progress/hanngu-tap2', {
    method: 'PUT',
    body: {
      progress: {
        xp: 180,
        streak: 4,
        accuracy: { correct: 16, total: 18 },
        achievements: ['streak_3'],
        bookmarks: ['bai01_w002'],
        studyDates: ['2026-11-25'],
        weeklyXP: { [weekKey]: 180 },
        baiProgress: { 1: { completed: false, quizDone: 5, quizCorrect: 5, attemptedIds: ['q2'], correctIds: ['q2'] } },
        _savedAt: '2026-11-25T02:00:00.000Z',
      },
    },
  });
  assert.equal(prog2.status, 200);
  assert.equal(prog2.data.version, 2);
  assert.equal(prog2.data.progress.xp, 180);
  assert.deepEqual(prog2.data.progress.achievements.sort(), ['first_lesson', 'streak_3']);
  assert.deepEqual(prog2.data.progress.bookmarks.sort(), ['bai01_w001', 'bai01_w002']);
  assert.equal(prog2.data.progress.baiProgress['1'].completed, true);
  assert.deepEqual(prog2.data.progress.baiProgress['1'].attemptedIds.sort(), ['q1', 'q2']);

  // Bob earns higher XP
  await bob.req('/api/progress/hanngu-tap2', {
    method: 'PUT',
    body: {
      progress: {
        xp: 310,
        streak: 5,
        accuracy: { correct: 25, total: 26 },
        weeklyXP: { [weekKey]: 250 },
      },
    },
  });

  // Study event & analytics
  const evt = await alice.req('/api/events', {
    method: 'POST',
    body: { eventType: 'quiz_answer', courseId: 'hanngu-tap2', bai: 1, questionId: 'quiz_bai01_001', isCorrect: true, xpEarned: 10 },
  });
  assert.equal(evt.status, 201);
  const analytics = await alice.req('/api/analytics');
  assert.equal(analytics.status, 200);
  assert.equal(analytics.data.analytics.totalXp, 180);
  assert.equal(analytics.data.analytics.eventsByType.quiz_answer.count, 1);

  // 4b. Server tự quyết XP sự kiện: trần theo loại, bỏ XP khi gửi trùng, không tin xpEarned client
  const dupEvt = await alice.req('/api/events', {
    method: 'POST',
    body: { eventType: 'quiz_answer', courseId: 'hanngu-tap2', bai: 1, questionId: 'quiz_bai01_001', isCorrect: true, xpEarned: 10 },
  });
  assert.equal(dupEvt.status, 201);
  assert.equal(dupEvt.data.xpEarned, 0, 'Trả lời trùng cùng câu trong 3 giây không được cộng XP');
  const spamEvt = await alice.req('/api/events', {
    method: 'POST',
    body: { eventType: 'quiz_answer', courseId: 'hanngu-tap2', bai: 1, questionId: 'quiz_bai01_002', isCorrect: true, xpEarned: 1000 },
  });
  assert.equal(spamEvt.data.xpEarned, EVENT_XP_CAPS.quiz_answer);
  const cloneEvt = await alice.req('/api/events', { method: 'POST', body: { eventType: 'course_clone', xpEarned: 500 } });
  assert.equal(cloneEvt.data.xpEarned, 0);
  assert.ok(DAILY_EVENT_XP_CAP >= 1000 && DAILY_EVENT_XP_CAP <= 10_000);

  // 5. Leaderboard + privacy opt-out
  const lbWeek = await alice.req('/api/leaderboard?period=week');
  assert.equal(lbWeek.status, 200);
  assert.equal(lbWeek.data.entries.length, 2);
  assert.equal(lbWeek.data.entries[0].username, 'bob_han');
  assert.equal(lbWeek.data.entries[0].xp, 250);
  assert.equal(lbWeek.data.entries[1].username, 'alice_cn');
  assert.equal(lbWeek.data.currentUserRank.rank, 2);

  // Bob opts out of leaderboard
  await bob.req('/api/auth/profile', { method: 'PATCH', body: { showOnLeaderboard: false } });
  const lbAfter = await alice.req('/api/leaderboard?period=week');
  assert.equal(lbAfter.data.entries.length, 1);
  assert.equal(lbAfter.data.entries[0].username, 'alice_cn');
  assert.equal(lbAfter.data.currentUserRank.rank, 1);

  // 6. Courses CRUD, ownership isolation, raw document sync, community publish & clone
  const customCourse = {
    id: 'course-alice-1',
    name: 'Tiếng Trung Công Sở',
    description: 'Từ vựng email và họp hành.',
    type: 'imported',
    status: 'ready',
    chapters: [{
      id: 'bai01',
      index: 1,
      title_zh: '开会',
      title_vi: 'Họp nhóm',
      glossary: { metadata: { bai: 1 }, entries: [{ id: 'bai01_w001', bai: 1, type: 'word', word_zh: '开会', pinyin: 'kāihuì', meaning_vi: 'họp' }] },
      quiz: { metadata: { bai: 1 }, questions: [{ id: 'quiz_bai01_001', bai: 1, type: 'mcq_meaning_zh_to_vi', question_vi: '开会 là gì?', options: [{ id: 'A', text: 'họp' }, { id: 'B', text: 'nghỉ' }], correct_option: 'A' }] },
    }],
  };

  const putCourse = await alice.req('/api/courses/course-alice-1', { method: 'PUT', body: customCourse });
  assert.equal(putCourse.status, 201);
  assert.equal(putCourse.data.course.totalEntries, 1);

  // Raw doc sync
  const putRaw = await alice.req('/api/courses/course-alice-1/raw-document', {
    method: 'PUT',
    body: { document: { id: 'doc-1', fileName: 'office.txt', fileSize: 50, fileType: 'txt', status: 'processed', chunks: [] } },
  });
  assert.equal(putRaw.status, 200);
  const getRaw = await alice.req('/api/courses/course-alice-1/raw-document');
  assert.equal(getRaw.data.document.fileName, 'office.txt');

  // Bob CANNOT view, edit, or delete Alice's private course
  assert.equal((await bob.req('/api/courses/course-alice-1')).status, 403);
  assert.equal((await bob.req('/api/courses/course-alice-1', { method: 'PUT', body: { ...customCourse, name: 'Hacked' } })).status, 403);
  assert.equal((await bob.req('/api/courses/course-alice-1', { method: 'DELETE' })).status, 403);

  // Alice publishes to Community Hub
  const pub = await alice.req('/api/courses/course-alice-1/publish', {
    method: 'POST',
    body: { isPublic: true, description: 'Từ vựng văn phòng thiết yếu.', tags: ['Công sở', 'HSK 3'] },
  });
  assert.equal(pub.status, 200);
  assert.equal(pub.data.course.isPublic, true);
  assert.ok(pub.data.course.shareCode);

  // Search Community Hub by tag & shareCode
  const searchTag = await bob.req('/api/community/courses?tag=C%C3%B4ng%20s%E1%BB%9F');
  assert.equal(searchTag.status, 200);
  assert.equal(searchTag.data.courses.length, 1);
  assert.equal(searchTag.data.courses[0].id, 'course-alice-1');

  // Bob clones Alice's public course into Bob's cloud library
  const cloned = await bob.req(`/api/community/courses/${pub.data.course.shareCode}/clone`, { method: 'POST' });
  assert.equal(cloned.status, 201);
  assert.equal(cloned.data.savedToCloud, true);
  assert.equal(cloned.data.cloneCount, 1);
  assert.notEqual(cloned.data.course.id, 'course-alice-1');

  const bobCourses = await bob.req('/api/courses');
  assert.equal(bobCourses.data.courses.length, 1);
  assert.equal(bobCourses.data.courses[0].name, 'Tiếng Trung Công Sở');

  // 6b. Tìm kiếm SQL không phân biệt hoa/thường cả chữ có dấu ("công sở" khớp "Công Sở")
  const searchVi = await bob.req(`/api/community/courses?q=${encodeURIComponent('tiếng trung công sở')}`);
  assert.equal(searchVi.data.courses.some((c) => c.id === 'course-alice-1'), true);
  assert.equal((await bob.req(`/api/community/courses?q=${encodeURIComponent('100%_khong_co')}`)).data.total, 0, 'Ký tự % và _ phải được escape');

  // 6c. Tác giả tự tải / khách ẩn danh không làm tăng lượt tải
  const selfClone = await alice.req(`/api/community/courses/${pub.data.course.shareCode}/clone`, { method: 'POST' });
  assert.equal(selfClone.data.cloneCount, 1);
  assert.equal((await alice.req(`/api/courses/${selfClone.data.course.id}`, { method: 'DELETE' })).status, 200);
  const anon = new TestClient(baseUrl);
  assert.equal((await anon.req(`/api/community/courses/${pub.data.course.shareCode}/clone`, { method: 'POST' })).data.cloneCount, 1);

  // 6d. Báo cáo: không tự báo cáo, báo cáo trùng không cộng dồn, đủ 3 người khác nhau thì tự ẩn và không cho chia sẻ lại
  assert.equal((await alice.req('/api/community/courses/course-alice-1/report', { method: 'POST', body: { reason: 'spam' } })).status, 400);
  assert.equal((await anon.req('/api/community/courses/course-alice-1/report', { method: 'POST', body: { reason: 'spam' } })).status, 401);
  const rep1 = await bob.req('/api/community/courses/course-alice-1/report', { method: 'POST', body: { reason: 'spam', note: 'quang cao' } });
  assert.equal(rep1.data.hidden, false);
  assert.equal((await bob.req('/api/community/courses/course-alice-1/report', { method: 'POST', body: { reason: 'spam' } })).data.alreadyReported, true);
  for (const name of ['rep_user_a', 'rep_user_b']) {
    const reporter = new TestClient(baseUrl);
    assert.equal((await reporter.req('/api/auth/register', { method: 'POST', body: { username: name, password: 'password123', showOnLeaderboard: false } })).status, 201);
    const rep = await reporter.req('/api/community/courses/course-alice-1/report', { method: 'POST', body: { reason: 'inappropriate' } });
    assert.equal(rep.status, 200);
    if (name === 'rep_user_b') assert.equal(rep.data.hidden, true);
  }
  assert.equal((await bob.req('/api/community/courses?tag=C%C3%B4ng%20s%E1%BB%9F')).data.courses.length, 0, 'Khóa bị báo cáo nhiều phải ẩn khỏi kho');
  const republish = await alice.req('/api/courses/course-alice-1/publish', { method: 'POST', body: { isPublic: true } });
  assert.equal(republish.status, 403);
  assert.equal(republish.data.error.code, 'course_under_review');
  // Người đăng ký chọn KHÔNG hiện trên bảng xếp hạng thì không xuất hiện
  const lbAfterReporters = await bob.req('/api/leaderboard?period=all&limit=50');
  assert.equal(lbAfterReporters.data.entries.some((e) => e.username === 'rep_user_a'), false);

  // 7. Server-side AI Proxy & persistent AI Tutor (mocked upstream Gemini)
  const realFetch = globalThis.fetch;
  let capturedGeminiKey = '';
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (!u.startsWith('https://generativelanguage.googleapis.com/')) return realFetch(url, init);
    capturedGeminiKey = init?.headers?.['x-goog-api-key'] || '';
    if (!u.includes(':generateContent')) {
      return new Response(JSON.stringify({
        models: [
          { name: 'models/gemini-flash-latest', displayName: 'Gemini Flash Latest', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportedGenerationMethods: ['generateContent'] },
        ],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    const body = JSON.parse(init.body);
    if (body.generationConfig?.responseMimeType === 'application/json') {
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: '{"ok":true,"word":"你好"}' }] } }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'Chào bạn! 你好 (nǐ hǎo) nghĩa là Xin chào.' }] } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const modelsRes = await alice.req('/api/ai/models');
    assert.equal(modelsRes.status, 200);
    assert.equal(capturedGeminiKey, rawSecret);
    assert.equal(modelsRes.data.models.length, 2);

    const testRes = await alice.req('/api/ai/test', { method: 'POST', body: { model: 'gemini-2.5-flash' } });
    assert.equal(testRes.status, 200);
    assert.equal(testRes.data.keySource, 'user');

    const genRes = await alice.req('/api/ai/generate', { method: 'POST', body: { prompt: 'Test JSON', model: 'gemini-2.5-flash' } });
    assert.equal(genRes.status, 200);
    assert.equal(genRes.data.output.word, '你好');

    const tutorRes = await alice.req('/api/ai/tutor', {
      method: 'POST',
      body: { message: 'Giải thích từ 你好 giúp mình', courseId: 'hanngu-tap2', lessonContext: { lessonTitleZh: '你好' } },
    });
    assert.equal(tutorRes.status, 200);
    assert.match(tutorRes.data.reply.content, /nǐ hǎo/);

    const historyRes = await alice.req('/api/ai/tutor/history');
    assert.equal(historyRes.status, 200);
    assert.equal(historyRes.data.messages.length, 2);

    await alice.req('/api/ai/tutor/history', { method: 'DELETE' });
    assert.equal((await alice.req('/api/ai/tutor/history')).data.messages.length, 0);
  } finally {
    globalThis.fetch = realFetch;
  }

  // Delete encrypted key
  const delKey = await alice.req('/api/settings/gemini-key', { method: 'DELETE' });
  assert.equal(delKey.status, 200);
  assert.equal((await alice.req('/api/settings')).data.settings.geminiKeyConfigured, false);

  // 8. Prototype pollution guard + CSRF guard + model validation + account export/delete + Bootstrap snapshot
  const polluted = await alice.req('/api/courses/course-alice-1', {
    method: 'PUT',
    body: '{"name":"Safe Course","chapters":[],"__proto__":{"polluted":true}}',
  });
  assert.equal(polluted.status, 200);
  assert.equal(({}).polluted, undefined);

  // CSRF blocked for cross-site Origin or Sec-Fetch-Site
  const csrfOrigin = await alice.req('/api/auth/profile', {
    method: 'PATCH',
    headers: { Origin: 'https://evil-attacker.example' },
    body: { displayName: 'Hacked' },
  });
  assert.equal(csrfOrigin.status, 403);
  assert.equal(csrfOrigin.data.error.code, 'csrf_blocked');

  const csrfFetchSite = await alice.req('/api/auth/profile', {
    method: 'PATCH',
    headers: { 'Sec-Fetch-Site': 'cross-site' },
    body: { displayName: 'Hacked' },
  });
  assert.equal(csrfFetchSite.status, 403);

  // Model path-traversal rejected
  const badModel = await alice.req('/api/ai/tutor', {
    method: 'POST',
    body: { message: 'xin chao', model: '../evil/path' },
  });
  assert.equal(badModel.status, 400);
  assert.equal(badModel.data.error.code, 'invalid_model');

  // Full account export (never includes password_hash or raw secrets)
  const exported = await alice.req('/api/auth/export');
  assert.equal(exported.status, 200);
  assert.equal(exported.data.format, 'dudu-account-export');
  assert.equal(JSON.stringify(exported.data).includes('password_hash'), false);

  const boot = await alice.req('/api/sync/bootstrap');
  assert.equal(boot.status, 200);
  assert.equal(boot.data.courses.length, 1);
  assert.equal(boot.data.progressByCourse['hanngu-tap2'].xp, 180);

  // Delete course & account deletion (wrong password rejected, right password cascades)
  assert.equal((await alice.req('/api/courses/course-alice-1', { method: 'DELETE' })).status, 200);
  assert.equal((await bob.req('/api/auth/account', { method: 'DELETE', body: { password: 'wrong' } })).status, 400);
  assert.equal((await bob.req('/api/auth/account', { method: 'DELETE', body: { password: 'password123' } })).status, 200);
  assert.equal((await bob.req('/api/auth/me')).data.authenticated, false);

  assert.equal((await alice.req('/api/auth/logout', { method: 'POST' })).status, 200);
  assert.equal((await alice.req('/api/auth/me')).data.authenticated, false);

  // 9. Rate limiting & anti-X-Forwarded-For spoofing + course quota check
  const limitedApp = createApp({
    configOverrides: { DUDU_DB_PATH: ':memory:', DUDU_DISABLE_RATE_LIMIT: 'false', TRUST_PROXY: 'false', MAX_COURSES_PER_USER: '5' },
    serveStatic: false,
    seed: false,
  });
  const lAddr = await limitedApp.listen(0, '127.0.0.1');
  try {
    const client = new TestClient(`http://127.0.0.1:${lAddr.port}`);
    let got429 = false;
    for (let i = 0; i < 35; i += 1) {
      // Cố tình giả mạo X-Forwarded-For khác nhau mỗi lần — vẫn phải bị chặn vì TRUST_PROXY=false!
      const r = await client.req('/api/auth/login', {
        method: 'POST',
        headers: { 'X-Forwarded-For': `10.0.0.${i + 1}` },
        body: { identifier: `user_${i}`, password: 'wrong' },
      });
      if (r.status === 429) {
        got429 = true;
        assert.ok(Number(r.headers.get('retry-after')) >= 1);
        break;
      }
    }
    assert.equal(got429, true, 'Rate limiter phải chặn kể cả khi giả mạo X-Forwarded-For');

    // Kiểm tra giới hạn số lượng khóa học per-user
    const quotaClient = new TestClient(`http://127.0.0.1:${lAddr.port}`);
    await quotaClient.req('/api/auth/register', { method: 'POST', body: { username: 'quota_u', password: 'password123' } });
    for (let i = 1; i <= 5; i += 1) {
      const r = await quotaClient.req(`/api/courses/c-${i}`, { method: 'PUT', body: { name: `Course ${i}`, chapters: [] } });
      assert.equal(r.status, 201);
    }
    const overQuota = await quotaClient.req('/api/courses/c-6', { method: 'PUT', body: { name: 'Course 6', chapters: [] } });
    assert.equal(overQuota.status, 400);
    assert.equal(overQuota.data.error.code, 'course_limit_reached');
  } finally {
    await limitedApp.close();
  }

  // 10. Client-side pristine-device vs cloud merge regression check
  const freshDevice = { xp: 0, streak: 0, accuracy: { correct: 0, total: 0 }, studyDates: [], bookmarks: [], achievements: [], notes: {}, srs: {}, _savedAt: '2026-11-25T10:00:00.000Z' };
  const cloudEarned = { xp: 240, streak: 4, accuracy: { correct: 20, total: 22 }, studyDates: ['2026-11-24'], bookmarks: ['bai01_w001'], achievements: ['first_lesson'], _savedAt: '2026-11-25T09:00:00.000Z' };
  assert.equal(isPristineProgress(freshDevice), true);
  assert.equal(isPristineProgress(cloudEarned), false);
  const restored = mergeLocalAndCloudProgress(freshDevice, cloudEarned);
  assert.equal(restored.xp, 240, 'Thiết bị mới tinh 0 XP không được ghi đè XP trên đám mây');
  assert.equal(restored.streak, 4);
  assert.deepEqual(restored.bookmarks, ['bai01_w001']);

  const offlineDevice = { xp: 150, streak: 2, accuracy: { correct: 12, total: 15 }, bookmarks: ['bai01_w002'], achievements: ['streak_3'], _savedAt: '2026-11-25T10:05:00.000Z' };
  const mergedBoth = mergeLocalAndCloudProgress(offlineDevice, cloudEarned);
  assert.equal(mergedBoth.xp, 240);
  assert.deepEqual(mergedBoth.bookmarks.sort(), ['bai01_w001', 'bai01_w002']);
  assert.deepEqual(mergedBoth.achievements.sort(), ['first_lesson', 'streak_3']);

  // 10a. Gemini 429 parser: phân biệt hết lượt/phút, token/phút, không có hạn mức miễn phí
  const perMinute = describeGeminiQuota({ error: { details: [{ violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier', quotaValue: '10', quotaDimensions: { model: 'gemini-2.5-pro' } }] }] } }, '12');
  assert.equal(perMinute.kind, 'per_minute');
  assert.equal(perMinute.retryAfterSec, 12);
  assert.match(perMinute.message, /10 lượt\/phút/);
  assert.equal(describeGeminiQuota({ error: { details: [{ violations: [{ quotaId: 'GenerateContentInputTokensPerModelPerMinute-FreeTier', quotaValue: '250000' }] }] } }).kind, 'tokens_per_minute');
  assert.equal(describeGeminiQuota({ error: { details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '0' }] }] } }).kind, 'no_free_tier');
  assert.equal(describeGeminiQuota({}).kind, 'unknown');

  // 10a-2. Chọn model dự phòng từ danh sách THẬT của key (không ghim tên model có thể bị khai tử)
  const liveIds = ['gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-pro-latest', 'gemini-3.8-flash', 'gemini-3.8-flash-lite', 'gemini-3.8-pro', 'gemini-3.9-flash-preview-0901', 'gemini-2.5-flash'];
  const picked = pickFallbackModels('gemini-flash-latest', liveIds);
  assert.deepEqual(picked, ['gemini-flash-lite-latest', 'gemini-3.8-flash-lite', 'gemini-3.8-flash'], 'Ưu tiên alias, rồi bản mới nhất (lite trước vì hạn mức free cao hơn)');
  assert.equal(picked.some((id) => /pro|preview/.test(id)), false, 'Không fallback sang Pro/preview');
  assert.deepEqual(pickFallbackModels('gemini-flash-lite-latest', []), ['gemini-flash-latest'], 'Không lấy được danh sách → dùng alias');

  // 10b-pre. Tiến độ bài theo lượt làm: giữ lượt tốt nhất khi gộp 2 thiết bị
  const runMerge = mergeServerProgress(
    { baiProgress: { 1: { bestRunPercent: 85, runsCompleted: 2 } }, _savedAt: '2026-11-25T01:00:00.000Z' },
    { baiProgress: { 1: { bestRunPercent: 60, runsCompleted: 1 } }, _savedAt: '2026-11-25T02:00:00.000Z' },
  );
  assert.equal(runMerge.baiProgress['1'].bestRunPercent, 85);
  assert.equal(runMerge.baiProgress['1'].runsCompleted, 2);
  const claimsMerge = mergeServerProgress(
    { xpClaims: { date: '2026-12-08', keys: ['q:1'] } },
    { xpClaims: { date: '2026-12-08', keys: ['q:2'] }, _savedAt: '2026-12-08T05:00:00.000Z' },
  );
  assert.deepEqual(claimsMerge.xpClaims.keys.sort(), ['q:1', 'q:2']);

  // 10b. Chuỗi ngày theo ngày học gần nhất (không max mù quáng, không để máy cũ xoá chuỗi)
  const staleHighStreak = { xp: 300, streak: 9, lastStudyDate: '2026-11-20', todayDate: '2026-11-20', todayCount: 30, _savedAt: '2026-11-20T10:00:00.000Z' };
  const resetAfterGap = { xp: 320, streak: 1, lastStudyDate: '2026-11-25', todayDate: '2026-11-25', todayCount: 3, _savedAt: '2026-11-25T10:00:00.000Z' };
  const clientReset = mergeLocalAndCloudProgress(resetAfterGap, staleHighStreak);
  assert.equal(clientReset.streak, 1, 'Chuỗi đã reset do bỏ lỡ ngày không được hồi sinh khi gộp');
  assert.equal(clientReset.todayCount, 3);
  const serverReset = mergeServerProgress(staleHighStreak, resetAfterGap);
  assert.equal(serverReset.streak, 1);
  assert.equal(serverReset.lastStudyDate, '2026-11-25');
  // Máy "cũ" (timestamp cũ hơn) nhưng học muộn hơn thì giữ chuỗi của nó
  const studiedLater = { xp: 400, streak: 6, lastStudyDate: '2026-11-26', todayDate: '2026-11-26', todayCount: 12, _savedAt: '2026-11-24T08:00:00.000Z' };
  const newerStamp = { xp: 380, streak: 5, lastStudyDate: '2026-11-25', todayDate: '2026-11-25', todayCount: 20, _savedAt: '2026-11-26T23:00:00.000Z' };
  const keepLater = mergeServerProgress(studiedLater, newerStamp);
  assert.equal(keepLater.streak, 6);
  assert.equal(keepLater.todayDate, '2026-11-26');
  assert.equal(keepLater.todayCount, 12);
  const sameDay = mergeServerProgress({ streak: 4, lastStudyDate: '2026-11-26', todayDate: '2026-11-26', todayCount: 8 }, { streak: 4, lastStudyDate: '2026-11-26', todayDate: '2026-11-26', todayCount: 5, _savedAt: '2026-11-27T00:00:00.000Z' });
  assert.equal(sameDay.todayCount, 8, 'Cùng ngày thì giữ số câu lớn hơn giữa 2 thiết bị');

  // 11. Hardening checks: prod cookieSecure, XP cheat clamp, server AI daily quota vs BYOK, SQLite online backup
  const prodCfg = createConfig({ DUDU_DB_PATH: ':memory:', NODE_ENV: 'production', COOKIE_SECURE: '' });
  assert.equal(prodCfg.cookieSecure, true, 'NODE_ENV=production phải tự bật cookieSecure mặc định');
  const prodHttpOverride = createConfig({ DUDU_DB_PATH: ':memory:', NODE_ENV: 'production', COOKIE_SECURE: 'false' });
  assert.equal(prodHttpOverride.cookieSecure, false, 'COOKIE_SECURE=false cho phép chạy HTTP preview cục bộ');
  assert.equal(prodCfg.serverAiDailyRequests, 30);

  // 11b. Server-side XP cheat clamp
  const cheater = new TestClient(baseUrl);
  assert.equal((await cheater.req('/api/auth/register', { method: 'POST', body: { username: 'cheater_u', password: 'password123' } })).status, 201);
  const currentWk = getIsoWeekKey();
  const cheatRes = await cheater.req('/api/progress/hanngu-tap2', {
    method: 'PUT',
    body: {
      mode: 'replace',
      progress: {
        xp: 999999,
        weeklyXP: { [currentWk]: 999999 },
        accuracy: { correct: 0, total: 0 },
        unlockedBai: [1],
      },
    },
  });
  assert.equal(cheatRes.status, 200);
  assert.ok(cheatRes.data.progress.xp <= 500, `XP gian lận phải bị chặn trần, nhận ${cheatRes.data.progress.xp}`);
  assert.ok(cheatRes.data.progress.weeklyXP[currentWk] <= cheatRes.data.progress.xp);

  // 11c. Server shared AI daily quota vs personal BYOK pass-through
  const aiQuotaApp = createApp({
    configOverrides: {
      DUDU_DB_PATH: ':memory:',
      DUDU_DISABLE_RATE_LIMIT: 'true',
      GEMINI_API_KEY: 'server-shared-test-key-1234567890',
      SERVER_AI_DAILY_LIMIT: '2',
      SERVER_AI_DAILY_CHARS: '5000',
    },
    serveStatic: false,
    seed: false,
  });
  const aiAddr = await aiQuotaApp.listen(0, '127.0.0.1');
  const origFetch = globalThis.fetch;
  let failNextGemini = false;
  let quotaAllGemini = false;
  let quotaOnlyModel = null;
  const quotaResponse = () => new Response(JSON.stringify({
    error: {
      code: 429,
      status: 'RESOURCE_EXHAUSTED',
      message: 'You exceeded your current quota.',
      details: [
        { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests', quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaDimensions: { model: 'gemini-2.5-flash', location: 'global' }, quotaValue: '250' }] },
        { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '41s' },
      ],
    },
  }), { status: 429, headers: { 'Content-Type': 'application/json' } });
  const geminiCalls = [];
  try {
    globalThis.fetch = async (url, options) => {
      if (String(url).startsWith('https://generativelanguage.googleapis.com/')) {
        geminiCalls.push(String(url));
        if (quotaAllGemini) return quotaResponse();
        if (quotaOnlyModel && String(url).includes(`/${quotaOnlyModel}:generateContent`)) return quotaResponse();
        if (failNextGemini) {
          failNextGemini = false;
          return new Response(JSON.stringify({ error: { message: 'overloaded' } }), { status: 503, headers: { 'Content-Type': 'application/json' } });
        }
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Ni hao! Day la phan hoi gia lap.' }] } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return origFetch(url, options);
    };

    const aiClient = new TestClient(`http://127.0.0.1:${aiAddr.port}`);
    assert.equal((await aiClient.req('/api/auth/register', { method: 'POST', body: { username: 'ai_quota_u', password: 'password123' } })).status, 201);
    const statusBefore = await aiClient.req('/api/ai/status');
    assert.equal(statusBefore.data.source, 'server');
    assert.equal(statusBefore.data.dailyQuota.remainingRequests, 2);

    // Gemini lỗi 5xx: trả 502 và hoàn lại lượt đã trừ
    failNextGemini = true;
    const upstreamFail = await aiClient.req('/api/ai/tutor', { method: 'POST', body: { message: 'Gemini dang qua tai' } });
    assert.equal(upstreamFail.status, 502);
    const statusAfterFail = await aiClient.req('/api/ai/status');
    assert.equal(statusAfterFail.data.dailyQuota.remainingRequests, 2, 'Lỗi upstream không được ăn mất quota AI');
    assert.equal(statusAfterFail.data.dailyQuota.usedChars, 0);

    // Google trả 429 hết lượt/ngày cho MỌI model: báo rõ lý do + model, không trừ quota dùng chung
    quotaAllGemini = true;
    const quotaFail = await aiClient.req('/api/ai/tutor', { method: 'POST', body: { message: 'het quota' } });
    quotaAllGemini = false;
    assert.equal(quotaFail.status, 429);
    assert.equal(quotaFail.data.error.code, 'gemini_rate_limit');
    assert.match(quotaFail.data.error.message, /hết lượt miễn phí trong ngày/);
    assert.match(quotaFail.data.error.message, /gemini-2\.5-flash/);
    assert.equal(quotaFail.data.error.details.kind, 'per_day');
    assert.equal(quotaFail.data.error.details.retryAfterSec, 41);
    assert.equal((await aiClient.req('/api/ai/status')).data.dailyQuota.remainingRequests, 2);

    // Chỉ model đang chọn hết lượt: tự chuyển sang model dự phòng và trả lời bình thường
    quotaOnlyModel = 'gemini-flash-latest';
    geminiCalls.length = 0;
    const fellBack = await aiClient.req('/api/ai/tutor', { method: 'POST', body: { message: 'Cau 1' } });
    quotaOnlyModel = null;
    assert.equal(fellBack.status, 200);
    assert.equal(fellBack.data.reply.meta.fallbackFrom, 'gemini-flash-latest');
    assert.equal(fellBack.data.reply.meta.model, 'gemini-flash-lite-latest');
    assert.ok(geminiCalls.some((u) => u.includes('/gemini-flash-lite-latest:generateContent')));

    assert.equal((await aiClient.req('/api/ai/tutor', { method: 'POST', body: { message: 'Cau 2' } })).status, 200);
    const blockedRes = await aiClient.req('/api/ai/tutor', { method: 'POST', body: { message: 'Cau 3' } });
    assert.equal(blockedRes.status, 429);
    assert.equal(blockedRes.data.error.code, 'server_ai_quota_exceeded');

    assert.equal((await aiClient.req('/api/settings/gemini-key', {
      method: 'PUT',
      body: { apiKey: 'AIzaSyUserPersonalKeyTest1234567890' },
    })).status, 200);
    const statusByok = await aiClient.req('/api/ai/status');
    assert.equal(statusByok.data.source, 'user');
    assert.equal(statusByok.data.dailyQuota, null);
    assert.equal((await aiClient.req('/api/ai/tutor', { method: 'POST', body: { message: 'BYOK pass' } })).status, 200);
  } finally {
    globalThis.fetch = origFetch;
    await aiQuotaApp.close();
  }

  // 11d. SQLite online WAL backup & integrity_check verification
  const backupTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dudu-backup-test-'));
  const fileDbPath = path.join(backupTmpDir, 'source.sqlite');
  const fileApp = createApp({
    configOverrides: { DUDU_DB_PATH: fileDbPath, DUDU_DISABLE_RATE_LIMIT: 'true' },
    serveStatic: false,
    seed: false,
  });
  const fileAddr = await fileApp.listen(0, '127.0.0.1');
  try {
    const fClient = new TestClient(`http://127.0.0.1:${fileAddr.port}`);
    assert.equal((await fClient.req('/api/auth/register', { method: 'POST', body: { username: 'backup_u', password: 'password123' } })).status, 201);
    const backup = backupSqliteDatabase(fileDbPath, path.join(backupTmpDir, 'out'));
    assert.ok(backup.sizeBytes > 0);
    assert.equal(fs.existsSync(backup.path), true);
    const verifyDb = new DatabaseSync(backup.path, { readOnly: true });
    try {
      const check = verifyDb.prepare('PRAGMA integrity_check;').get();
      assert.equal(check.integrity_check, 'ok');
      const userRow = verifyDb.prepare('SELECT username FROM users WHERE username = ?').get('backup_u');
      assert.equal(userRow?.username, 'backup_u');
    } finally {
      verifyDb.close();
    }
    // Xoay vòng: tạo thêm bản sao lưu rồi chỉ giữ 2 bản mới nhất
    const outDir = path.join(backupTmpDir, 'out');
    for (let i = 0; i < 2; i += 1) {
      await new Promise((resolve) => { setTimeout(resolve, 15); });
      backupSqliteDatabase(fileDbPath, outDir);
    }
    fs.writeFileSync(path.join(outDir, 'notes.txt'), 'không phải file backup');
    assert.equal(fs.readdirSync(outDir).filter((f) => f.endsWith('.sqlite')).length, 3);
    const removedBackups = pruneOldBackups(outDir, 2);
    assert.equal(removedBackups.length, 1);
    assert.equal(fs.readdirSync(outDir).filter((f) => f.endsWith('.sqlite')).length, 2);
    assert.equal(fs.existsSync(path.join(outDir, 'notes.txt')), true, 'Không được xoá file không phải backup');
  } finally {
    await fileApp.close();
    fs.rmSync(backupTmpDir, { recursive: true, force: true });
  }

  // 11e. Account recovery codes: generate -> reset password -> single-use enforcement -> old sessions revoked
  const recUser = new TestClient(baseUrl);
  assert.equal((await recUser.req('/api/auth/register', { method: 'POST', body: { username: 'recover_u', password: 'oldpassword' } })).status, 201);
  const recInitStatus = await recUser.req('/api/auth/recovery-codes');
  assert.equal(recInitStatus.data.remainingCount, 0);
  const recGen = await recUser.req('/api/auth/recovery-codes/regenerate', { method: 'POST' });
  assert.equal(recGen.status, 200);
  assert.equal(recGen.data.codes.length, 6);
  assert.equal((await recUser.req('/api/auth/recovery-codes')).data.remainingCount, 6);

  const recResetClient = new TestClient(baseUrl);
  const badRecover = await recResetClient.req('/api/auth/recover', {
    method: 'POST',
    body: { identifier: 'recover_u', recoveryCode: '0000-0000-0000-0000', newPassword: 'newpassword123' },
  });
  assert.equal(badRecover.status, 400);
  const goodRecover = await recResetClient.req('/api/auth/recover', {
    method: 'POST',
    body: { identifier: 'recover_u', recoveryCode: recGen.data.codes[0].toLowerCase(), newPassword: 'newpassword123' },
  });
  assert.equal(goodRecover.status, 200);
  assert.equal(goodRecover.data.remainingCount, 5);

  // Old session must be revoked after recovery, reused code must fail, new password must work
  assert.equal((await recUser.req('/api/auth/me')).data.authenticated, false);
  const reuseCode = await recResetClient.req('/api/auth/recover', {
    method: 'POST',
    body: { identifier: 'recover_u', recoveryCode: recGen.data.codes[0], newPassword: 'anotherpass123' },
  });
  assert.equal(reuseCode.status, 400);
  assert.equal((await recResetClient.req('/api/auth/login', { method: 'POST', body: { identifier: 'recover_u', password: 'oldpassword' } })).status, 401);
  assert.equal((await recResetClient.req('/api/auth/login', { method: 'POST', body: { identifier: 'recover_u', password: 'newpassword123' } })).status, 200);

  // 12. Vòng gia cố 2 — CORS wildcard không cấp credentials, CSRF vẫn chặn, idle session, password >= 8, giới hạn body
  const hardenApp = createApp({
    configOverrides: {
      DUDU_DB_PATH: ':memory:',
      ENCRYPTION_KEY: 'test-encryption-secret-key-at-least-32-chars!!',
      DUDU_DISABLE_RATE_LIMIT: 'true',
      CORS_ORIGIN: '*',
      SESSION_IDLE_DAYS: '7',
      MAX_COURSE_MB: '1',
    },
    serveStatic: false,
    seed: false,
  });
  const hardenAddr = await hardenApp.listen(0, '127.0.0.1');
  try {
    const c = new TestClient(`http://127.0.0.1:${hardenAddr.port}`);
    const reg = await c.req('/api/auth/register', { method: 'POST', body: { username: 'cors_u', password: 'password123' } });
    assert.equal(reg.status, 201);

    // `*` cho phép đọc công khai nhưng tuyệt đối không kèm Allow-Credentials
    const wildcardGet = await c.req('/api/health', { headers: { Origin: 'https://app.example' } });
    assert.equal(wildcardGet.headers.get('access-control-allow-origin'), '*');
    assert.equal(wildcardGet.headers.get('access-control-allow-credentials'), null);

    // CORS_ORIGIN='*' không được miễn CSRF: mutation từ origin lạ vẫn bị chặn
    const wildcardCsrf = await c.req('/api/auth/profile', {
      method: 'PATCH',
      headers: { Origin: 'https://evil-attacker.example' },
      body: { displayName: 'Hacked' },
    });
    assert.equal(wildcardCsrf.status, 403);
    assert.equal(wildcardCsrf.data.error.code, 'csrf_blocked');

    // Mật khẩu tối thiểu 8 ký tự
    const shortPassword = await c.req('/api/auth/register', {
      method: 'POST',
      body: { username: 'short_pw_u', password: '1234567' },
    });
    assert.equal(shortPassword.status, 400);
    assert.equal(shortPassword.data.error.code, 'invalid_password');

    // Body khóa học vượt MAX_COURSE_MB bị chặn trước khi ghi DB
    const hugeBody = JSON.stringify({ name: 'Huge', chapters: [], tags: ['x'.repeat(1_200_000)] });
    const tooLarge = await c.req('/api/courses/huge-course', { method: 'PUT', body: hugeBody });
    assert.equal(tooLarge.status, 413);
    assert.equal(tooLarge.data.error.code, 'payload_too_large');

    // Idle session: 6 ngày vẫn dùng được, 8 ngày thì bị từ chối (SESSION_IDLE_DAYS=7)
    const dayMs = 86400000;
    hardenApp.db.prepare('UPDATE sessions SET last_seen_at = ?').run(new Date(Date.now() - 6 * dayMs).toISOString());
    assert.equal((await c.req('/api/auth/me')).data.authenticated, true);
    hardenApp.db.prepare('UPDATE sessions SET last_seen_at = ?').run(new Date(Date.now() - 8 * dayMs).toISOString());
    assert.equal((await c.req('/api/auth/me')).data.authenticated, false);
  } finally {
    await hardenApp.close();
  }

  // 12b. Cấu hình sai (NaN / Infinity) phải rơi về mặc định — không được vô hiệu hoá giới hạn
  const badConfig = createConfig({
    DUDU_DB_PATH: ':memory:',
    MAX_COURSE_MB: 'abc',
    MAX_DOCUMENT_MB: 'Infinity',
    SESSION_TTL_DAYS: 'oops',
    SESSION_IDLE_DAYS: 'Infinity',
  });
  assert.equal(badConfig.maxCourseBytes, 20 * 1024 * 1024);
  assert.equal(badConfig.maxDocumentBytes, 25 * 1024 * 1024);
  assert.equal(badConfig.sessionTtlDays, 30);
  assert.equal(badConfig.sessionIdleDays, 30);

  console.log('Full-Stack API OK: health/req-id, auth/scrypt/sessions/idle/recovery-codes, AES-256-GCM key, progress merge & XP bounds, analytics, leaderboard/privacy, course ownership, community publish/clone, AI proxy/quota/BYOK, rate limit, CORS/CSRF hardening, body limits, SQLite online backup.');
} finally {
  await app.close();
}
