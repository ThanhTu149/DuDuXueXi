import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  generateSessionToken,
  hashPassword,
  hashPasswordAsync,
  hashToken,
  verifyPasswordAsync,
} from '../lib/crypto.js';
import {
  ApiError,
  appendSetCookie,
  getClientIp,
  parseCookies,
  readJsonBody,
  sendJson,
  serializeCookie,
} from '../lib/http.js';

const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,32}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RECOVERY_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

/**
 * Hash giả sinh một lần mỗi process, dùng để vẫn chạy scrypt khi tài khoản không tồn tại.
 * Nếu bỏ qua bước này, kẻ tấn công phân biệt được "user có thật" vs "không có thật"
 * chỉ bằng thời gian phản hồi (scrypt ~60ms vs ~0ms).
 */
const DUMMY_PASSWORD_HASH = hashPassword(`dudu-timing-equalizer-${randomUUID()}`);

function normalizeRecoveryCode(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function generateFormattedRecoveryCode() {
  const bytes = randomBytes(16);
  let out = '';
  for (let i = 0; i < 16; i += 1) {
    if (i > 0 && i % 4 === 0) out += '-';
    out += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
  }
  return out;
}

export function serializeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    email: row.email || null,
    displayName: row.display_name,
    headline: row.headline || 'Học viên Hán ngữ',
    bio: row.bio || '',
    showOnLeaderboard: Boolean(row.show_on_leaderboard),
    role: row.role || 'learner',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Mốc thời gian: phiên bị coi là hết hạn nếu không hoạt động quá `SESSION_IDLE_DAYS` ngày. */
function sessionIdleCutoff(config) {
  const idleDays = Math.max(1, Number(config.sessionIdleDays || config.sessionTtlDays || 30));
  return new Date(Date.now() - idleDays * 86400 * 1000).toISOString();
}

/** Đọc phiên đăng nhập từ HttpOnly cookie hoặc Authorization Bearer token. */
export function resolveSession(req, db, config) {
  let rawToken = null;
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.slice(7).trim();
  }
  if (!rawToken) {
    const cookies = parseCookies(req.headers.cookie || '');
    rawToken = cookies[config.sessionCookieName] || null;
  }
  if (!rawToken || rawToken.length < 16) return null;

  const tokenHash = hashToken(rawToken);
  const now = new Date().toISOString();
  // Phiên tự hết hạn khi không dùng tới sau `SESSION_IDLE_DAYS` ngày (mặc định = TTL tuyệt đối).
  const idleCutoff = sessionIdleCutoff(config);
  const row = db.prepare(`
    SELECT s.id AS session_id, s.expires_at, s.created_at AS session_created_at,
           u.*
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ? AND s.last_seen_at > ?
  `).get(tokenHash, now, idleCutoff);

  if (!row || row.role === 'system') return null;

  try {
    db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(now, row.session_id);
  } catch { /* không chặn request nếu cập nhật last_seen lỗi */ }

  return {
    sessionId: row.session_id,
    user: serializeUser(row),
    userRow: row,
  };
}

export function requireAuth(ctx) {
  if (!ctx.auth?.user) {
    throw new ApiError(401, 'unauthorized', 'Bạn cần đăng nhập để thực hiện thao tác này.');
  }
  return ctx.auth.user;
}

function createSessionForUser(db, config, req, res, userId) {
  const token = generateSessionToken();
  const tokenHash = hashToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + config.sessionTtlDays * 86400 * 1000).toISOString();
  const sessionId = `sess-${randomUUID()}`;
  const ua = String(req.headers['user-agent'] || '').slice(0, 200);
  const ip = getClientIp(req, { trustProxy: config.trustProxy });

  db.prepare(`
    INSERT INTO sessions (id, user_id, token_hash, user_agent, ip, expires_at, created_at, last_seen_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(sessionId, userId, tokenHash, ua, ip, expiresAt, now.toISOString(), now.toISOString());

  // Dọn các phiên hết hạn cũ của user này
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?').run(userId, now.toISOString());

  appendSetCookie(res, serializeCookie(config.sessionCookieName, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: config.cookieSecure,
    path: '/',
    maxAge: config.sessionTtlDays * 86400,
  }));

  return { sessionId, expiresAt };
}

function clearSessionCookie(config, res) {
  appendSetCookie(res, serializeCookie(config.sessionCookieName, '', {
    httpOnly: true,
    sameSite: 'Lax',
    secure: config.cookieSecure,
    path: '/',
    maxAge: 0,
  }));
}

export function registerAuthRoutes(router, { db, config, authLimiter, onLeaderboardInvalidated = () => {} }) {
  // Luôn trả 200 OK để trình duyệt không log lỗi 401 đỏ ở Console khi người dùng chưa đăng nhập
  router.get('/api/auth/me', async (req, res, ctx) => {
    const user = ctx.auth?.user || null;
    let aiStatus = { serverKeyAvailable: Boolean(config.geminiApiKey), userKeyConfigured: false, userKeyHint: '' };
    if (user) {
      const settingsRow = db.prepare('SELECT gemini_key_enc, gemini_key_hint FROM user_settings WHERE user_id = ?').get(user.id);
      aiStatus.userKeyConfigured = Boolean(settingsRow?.gemini_key_enc);
      aiStatus.userKeyHint = settingsRow?.gemini_key_hint || '';
    }
    sendJson(res, 200, {
      ok: true,
      authenticated: Boolean(user),
      user,
      server: {
        version: '2.0.0',
        aiProxyAvailable: Boolean(config.geminiApiKey || aiStatus.userKeyConfigured),
        serverKeyAvailable: aiStatus.serverKeyAvailable,
        userKeyConfigured: aiStatus.userKeyConfigured,
        userKeyHint: aiStatus.userKeyHint,
      },
    });
  });

  router.post('/api/auth/register', async (req, res) => {
    authLimiter.check(`register:${getClientIp(req, { trustProxy: config.trustProxy })}`, res);
    const body = await readJsonBody(req);
    const username = String(body.username || '').trim();
    const email = String(body.email || '').trim();
    const password = String(body.password || '');
    const displayName = String(body.displayName || username).trim();
    // Hiện tên trên bảng xếp hạng là lựa chọn tường minh ngay khi đăng ký (client cũ không gửi → giữ mặc định cũ).
    const showOnLeaderboard = body.showOnLeaderboard === undefined ? 1 : (body.showOnLeaderboard ? 1 : 0);

    if (!USERNAME_RE.test(username)) {
      throw new ApiError(400, 'invalid_username', 'Tên đăng nhập cần dài 3–32 ký tự, chỉ gồm chữ, số, dấu chấm, gạch ngang hoặc gạch dưới.');
    }
    if (username.toLowerCase() === 'dudu_official') {
      throw new ApiError(409, 'username_taken', 'Tên đăng nhập này đã được sử dụng.');
    }
    if (email && !EMAIL_RE.test(email)) {
      throw new ApiError(400, 'invalid_email', 'Địa chỉ email không hợp lệ.');
    }
    if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
      throw new ApiError(400, 'invalid_password', `Mật khẩu cần từ ${MIN_PASSWORD_LENGTH} đến ${MAX_PASSWORD_LENGTH} ký tự.`);
    }
    if (!displayName || displayName.length > 60) {
      throw new ApiError(400, 'invalid_display_name', 'Tên hiển thị cần từ 1 đến 60 ký tự.');
    }

    const existingUser = db.prepare('SELECT id FROM users WHERE username_lower = ?').get(username.toLowerCase());
    if (existingUser) {
      throw new ApiError(409, 'username_taken', 'Tên đăng nhập này đã có người dùng. Hãy chọn tên khác.');
    }
    if (email) {
      const existingEmail = db.prepare('SELECT id FROM users WHERE email_lower = ?').get(email.toLowerCase());
      if (existingEmail) {
        throw new ApiError(409, 'email_taken', 'Email này đã được đăng ký cho tài khoản khác.');
      }
    }

    const now = new Date().toISOString();
    const userId = `user-${randomUUID()}`;
    const { hash, salt } = await hashPasswordAsync(password);

    db.prepare(`
      INSERT INTO users (
        id, username, username_lower, email, email_lower, display_name,
        headline, bio, show_on_leaderboard, password_hash, password_salt, role, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'learner', ?, ?)
    `).run(
      userId,
      username,
      username.toLowerCase(),
      email || null,
      email ? email.toLowerCase() : null,
      displayName,
      'Học viên Hán ngữ',
      'Mỗi ngày tiến thêm một chút trên hành trình chinh phục tiếng Trung.',
      showOnLeaderboard,
      hash,
      salt,
      now,
      now,
    );

    db.prepare(`
      INSERT OR IGNORE INTO user_settings (user_id, updated_at) VALUES (?, ?)
    `).run(userId, now);

    createSessionForUser(db, config, req, res, userId);
    const created = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    sendJson(res, 201, {
      ok: true,
      authenticated: true,
      user: serializeUser(created),
    });
  });

  router.post('/api/auth/login', async (req, res) => {
    const ip = getClientIp(req, { trustProxy: config.trustProxy });
    authLimiter.check(`login:ip:${ip}`, res);
    const body = await readJsonBody(req);
    const identifier = String(body.identifier || body.username || body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!identifier || !password) {
      throw new ApiError(400, 'missing_credentials', 'Vui lòng nhập tên đăng nhập (hoặc email) và mật khẩu.');
    }
    // Giới hạn thêm theo tài khoản mục tiêu để chống brute-force phân tán từ nhiều IP
    authLimiter.check(`login:acct:${identifier.slice(0, 80)}`, res);

    const row = db.prepare(`
      SELECT * FROM users
      WHERE (username_lower = ? OR email_lower = ?) AND role != 'system'
    `).get(identifier, identifier);

    // Luôn chạy scrypt, kể cả khi không tìm thấy tài khoản (chống dò user bằng timing).
    const passwordMatches = await verifyPasswordAsync(
      password,
      row?.password_hash || DUMMY_PASSWORD_HASH.hash,
      row?.password_salt || DUMMY_PASSWORD_HASH.salt,
    );

    if (!row || !passwordMatches) {
      throw new ApiError(401, 'invalid_credentials', 'Tên đăng nhập hoặc mật khẩu không đúng.');
    }

    createSessionForUser(db, config, req, res, row.id);
    sendJson(res, 200, {
      ok: true,
      authenticated: true,
      user: serializeUser(row),
    });
  });

  router.post('/api/auth/logout', async (req, res, ctx) => {
    if (ctx.auth?.sessionId) {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(ctx.auth.sessionId);
    }
    clearSessionCookie(config, res);
    sendJson(res, 200, { ok: true, authenticated: false });
  });

  router.patch('/api/auth/profile', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    const body = await readJsonBody(req);

    const displayName = body.displayName !== undefined ? String(body.displayName).trim() : user.displayName;
    const headline = body.headline !== undefined ? String(body.headline).trim().slice(0, 120) : user.headline;
    const bio = body.bio !== undefined ? String(body.bio).trim().slice(0, 500) : user.bio;
    const showOnLeaderboard = body.showOnLeaderboard !== undefined
      ? (body.showOnLeaderboard ? 1 : 0)
      : (user.showOnLeaderboard ? 1 : 0);

    if (!displayName || displayName.length > 60) {
      throw new ApiError(400, 'invalid_display_name', 'Tên hiển thị cần từ 1 đến 60 ký tự.');
    }

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE users
      SET display_name = ?, headline = ?, bio = ?, show_on_leaderboard = ?, updated_at = ?
      WHERE id = ?
    `).run(displayName, headline || 'Học viên Hán ngữ', bio, showOnLeaderboard, now, user.id);

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    onLeaderboardInvalidated();
    sendJson(res, 200, { ok: true, user: serializeUser(updated) });
  });

  router.post('/api/auth/password', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    authLimiter.check(`password:${user.id}`, res);
    const body = await readJsonBody(req);
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');

    if (newPassword.length < MIN_PASSWORD_LENGTH || newPassword.length > MAX_PASSWORD_LENGTH) {
      throw new ApiError(400, 'invalid_password', `Mật khẩu mới cần từ ${MIN_PASSWORD_LENGTH} đến ${MAX_PASSWORD_LENGTH} ký tự.`);
    }

    const row = db.prepare('SELECT password_hash, password_salt FROM users WHERE id = ?').get(user.id);
    if (!(await verifyPasswordAsync(currentPassword, row?.password_hash, row?.password_salt))) {
      throw new ApiError(400, 'wrong_password', 'Mật khẩu hiện tại chưa chính xác.');
    }

    const { hash, salt } = await hashPasswordAsync(newPassword);
    const now = new Date().toISOString();
    db.prepare('UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?').run(hash, salt, now, user.id);
    // Thu hồi các phiên đăng nhập khác để bảo mật
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(user.id, ctx.auth.sessionId);

    sendJson(res, 200, { ok: true, message: 'Đã đổi mật khẩu và đăng xuất các thiết bị khác.' });
  });

  router.get('/api/auth/sessions', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    const now = new Date().toISOString();
    // Dùng cùng ngưỡng idle với resolveSession để danh sách thiết bị không hiện phiên đã bị từ chối.
    const rows = db.prepare(`
      SELECT id, user_agent, ip, created_at, last_seen_at, expires_at
      FROM sessions
      WHERE user_id = ? AND expires_at > ? AND last_seen_at > ?
      ORDER BY last_seen_at DESC
    `).all(user.id, now, sessionIdleCutoff(config));

    sendJson(res, 200, {
      ok: true,
      sessions: rows.map((item) => ({
        id: item.id,
        userAgent: item.user_agent,
        ip: item.ip,
        createdAt: item.created_at,
        lastSeenAt: item.last_seen_at,
        expiresAt: item.expires_at,
        current: item.id === ctx.auth.sessionId,
      })),
    });
  });

  router.delete('/api/auth/sessions/:id', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    const targetId = ctx.params.id;
    const result = db.prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?').run(targetId, user.id);
    if (!result.changes) {
      throw new ApiError(404, 'not_found', 'Không tìm thấy phiên đăng nhập cần thu hồi.');
    }
    if (targetId === ctx.auth.sessionId) clearSessionCookie(config, res);
    sendJson(res, 200, { ok: true });
  });

  // Xuất toàn bộ dữ liệu tài khoản (không bao gồm mật khẩu hay API key)
  router.get('/api/auth/export', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    const courses = db.prepare(`
      SELECT id, name, description, type, status, metadata_json, chapters_json, is_public, share_code, tags_json, created_at, updated_at
      FROM courses WHERE owner_id = ?
    `).all(user.id).map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      type: r.type,
      status: r.status,
      metadata: JSON.parse(r.metadata_json || '{}'),
      chapters: JSON.parse(r.chapters_json || '[]'),
      isPublic: Boolean(r.is_public),
      shareCode: r.share_code || null,
      tags: JSON.parse(r.tags_json || '[]'),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
    const progress = db.prepare('SELECT course_id, progress_json, updated_at FROM user_progress WHERE user_id = ?').all(user.id)
      .map((r) => ({ courseId: r.course_id, updatedAt: r.updated_at, data: JSON.parse(r.progress_json || '{}') }));
    const tutorMessages = db.prepare('SELECT id, course_id, role, content, created_at FROM tutor_messages WHERE user_id = ? ORDER BY created_at ASC').all(user.id);

    sendJson(res, 200, {
      ok: true,
      exportedAt: new Date().toISOString(),
      format: 'dudu-account-export',
      version: '2.0',
      user,
      courses,
      progress,
      tutorMessages,
    });
  });

  // Kiểm tra số mã khôi phục còn lại (không trả mã gốc)
  router.get('/api/auth/recovery-codes', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    const row = db.prepare('SELECT COUNT(*) AS count FROM user_recovery_codes WHERE user_id = ? AND used_at IS NULL').get(user.id);
    sendJson(res, 200, { ok: true, remainingCount: Number(row?.count || 0) });
  });

  // Tạo bộ 6 mã khôi phục một lần mới (thu hồi toàn bộ mã cũ)
  router.post('/api/auth/recovery-codes/regenerate', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    authLimiter.check(`recovery-gen:${user.id}`, res);
    const now = new Date().toISOString();
    const codes = Array.from({ length: 6 }, () => generateFormattedRecoveryCode());
    db.prepare('DELETE FROM user_recovery_codes WHERE user_id = ?').run(user.id);
    const insert = db.prepare(`
      INSERT INTO user_recovery_codes (id, user_id, code_hash, used_at, created_at)
      VALUES (?, ?, ?, NULL, ?)
    `);
    for (const code of codes) {
      insert.run(`rc-${randomUUID()}`, user.id, hashToken(normalizeRecoveryCode(code)), now);
    }
    sendJson(res, 200, { ok: true, codes, remainingCount: codes.length });
  });

  // Đặt lại mật khẩu bằng mã khôi phục một lần (không cần email SMTP)
  router.post('/api/auth/recover', async (req, res) => {
    authLimiter.check(`recover:${getClientIp(req, { trustProxy: config.trustProxy })}`, res);
    const body = await readJsonBody(req);
    const identifier = String(body.identifier || '').trim().toLowerCase();
    const normalizedCode = normalizeRecoveryCode(body.recoveryCode);
    const newPassword = String(body.newPassword || '');

    if (!identifier || !normalizedCode) {
      throw new ApiError(400, 'missing_recovery_fields', 'Hãy nhập tên đăng nhập/email và mã khôi phục.');
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH || newPassword.length > MAX_PASSWORD_LENGTH) {
      throw new ApiError(400, 'invalid_password', `Mật khẩu mới cần từ ${MIN_PASSWORD_LENGTH} đến ${MAX_PASSWORD_LENGTH} ký tự.`);
    }

    const userRow = db.prepare(`
      SELECT id FROM users
      WHERE (username_lower = ? OR email_lower = ?) AND role != 'system'
    `).get(identifier, identifier);

    const candidateHash = Buffer.from(hashToken(normalizedCode), 'hex');
    let matchedId = null;
    if (userRow) {
      const codeRows = db.prepare(`
        SELECT id, code_hash FROM user_recovery_codes
        WHERE user_id = ? AND used_at IS NULL
      `).all(userRow.id);
      for (const row of codeRows) {
        const storedBuf = Buffer.from(String(row.code_hash || ''), 'hex');
        if (storedBuf.length === candidateHash.length && timingSafeEqual(storedBuf, candidateHash)) {
          matchedId = row.id;
          break;
        }
      }
    }

    if (!userRow || !matchedId) {
      throw new ApiError(400, 'invalid_recovery_code', 'Tài khoản hoặc mã khôi phục không đúng / đã được sử dụng.');
    }

    const { hash, salt } = await hashPasswordAsync(newPassword);
    const now = new Date().toISOString();
    db.prepare('UPDATE user_recovery_codes SET used_at = ? WHERE id = ?').run(now, matchedId);
    db.prepare('UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?').run(hash, salt, now, userRow.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userRow.id);

    const rem = db.prepare('SELECT COUNT(*) AS count FROM user_recovery_codes WHERE user_id = ? AND used_at IS NULL').get(userRow.id);
    sendJson(res, 200, {
      ok: true,
      recovered: true,
      remainingCount: Number(rem?.count || 0),
      message: 'Đã đặt lại mật khẩu. Hãy đăng nhập lại bằng mật khẩu mới.',
    });
  });

  // Xoá vĩnh viễn tài khoản và toàn bộ dữ liệu liên quan (cần xác nhận mật khẩu)
  router.delete('/api/auth/account', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    authLimiter.check(`delete-account:${user.id}`, res);
    const body = await readJsonBody(req);
    const password = String(body.password || '');
    const row = db.prepare('SELECT password_hash, password_salt FROM users WHERE id = ?').get(user.id);
    if (!(await verifyPasswordAsync(password, row?.password_hash, row?.password_salt))) {
      throw new ApiError(400, 'wrong_password', 'Mật khẩu xác nhận chưa chính xác.');
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
    clearSessionCookie(config, res);
    onLeaderboardInvalidated();
    sendJson(res, 200, { ok: true, deleted: true, message: 'Tài khoản và toàn bộ dữ liệu đám mây đã được xoá vĩnh viễn.' });
  });
}
