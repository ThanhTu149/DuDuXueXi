import { randomUUID } from 'node:crypto';
import { generateShareCode } from '../lib/crypto.js';
import { ApiError, getClientIp, readJsonBody, safeJsonParse, sanitizeDeep, sendJson } from '../lib/http.js';
import { requireAuth } from './auth.js';

const BUILT_IN_COURSE_ID = 'hanngu-tap2';
/** Số người báo cáo khác nhau để một khóa học cộng đồng tự động bị ẩn chờ xem xét. */
export const COMMUNITY_REPORT_HIDE_THRESHOLD = 3;
const REPORT_REASONS = new Set(['spam', 'inappropriate', 'wrong_content', 'copyright', 'other']);

function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function countReports(db, courseId) {
  return Number(db.prepare('SELECT COUNT(*) AS n FROM course_reports WHERE course_id = ?').get(courseId)?.n || 0);
}

const COURSE_SUMMARY_COLUMNS = `
  c.id, c.owner_id, c.name, c.description, c.type, c.status, c.raw_document_id,
  c.metadata_json, c.chapter_count, c.total_entries, c.total_questions,
  c.is_public, c.share_code, c.tags_json, c.clone_count, c.created_at, c.updated_at,
  u.display_name AS author_name, u.username AS author_username
`;

function summarizeCourse(row) {
  const metadata = safeJsonParse(row.metadata_json, {}) || {};
  const tags = safeJsonParse(row.tags_json, []) || [];
  const chapterCount = Number(row.chapter_count ?? metadata.totalBai ?? 0);
  const totalEntries = Number(row.total_entries ?? metadata.totalEntries ?? 0);
  const totalQuestions = Number(row.total_questions ?? metadata.totalQuestions ?? 0);
  return {
    id: row.id,
    ownerId: row.owner_id,
    authorName: row.author_name || 'Học viên DuDu',
    authorUsername: row.author_username || null,
    name: row.name,
    description: row.description || '',
    type: row.type,
    status: row.status,
    rawDocumentId: row.raw_document_id || null,
    chapterCount,
    totalEntries,
    totalQuestions,
    metadata: { ...metadata, totalBai: chapterCount, totalEntries, totalQuestions },
    isPublic: Boolean(row.is_public),
    shareCode: row.share_code || null,
    tags,
    cloneCount: Number(row.clone_count) || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function fullCourse(row) {
  const summary = summarizeCourse(row);
  return {
    ...summary,
    chapters: safeJsonParse(row.chapters_json, []) || [],
  };
}

function validateCoursePayload(body, courseId) {
  if (!courseId || courseId.length > 120) {
    throw new ApiError(400, 'invalid_course_id', 'Mã khóa học không hợp lệ.');
  }
  if (courseId === BUILT_IN_COURSE_ID) {
    throw new ApiError(400, 'built_in_immutable', 'Không ghi đè khóa học mặc định qua endpoint khóa học tùy chỉnh.');
  }
  const name = String(body.name || '').trim();
  if (!name || name.length > 120) {
    throw new ApiError(400, 'invalid_name', 'Tên khóa học cần từ 1 đến 120 ký tự.');
  }
  const chapters = Array.isArray(body.chapters) ? sanitizeDeep(body.chapters) : [];
  const description = String(body.description || '').trim().slice(0, 600);
  const type = ['imported', 'community'].includes(body.type) ? body.type : 'imported';
  const status = ['empty', 'has-raw', 'processing', 'paused', 'review', 'ready'].includes(body.status)
    ? body.status
    : (chapters.length ? 'ready' : 'empty');
  const rawDocumentId = body.rawDocumentId ? String(body.rawDocumentId).slice(0, 120) : null;
  const tags = Array.isArray(body.tags)
    ? [...new Set(body.tags.map((t) => String(t || '').trim().slice(0, 28)).filter(Boolean))].slice(0, 6)
    : [];
  const baseMeta = body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)
    ? sanitizeDeep(body.metadata)
    : {};
  const chapterCount = chapters.length;
  const totalEntries = chapters.reduce((s, ch) => s + (ch?.glossary?.entries?.length || 0), 0);
  const totalQuestions = chapters.reduce((s, ch) => s + (ch?.quiz?.questions?.length || 0), 0);
  const metadata = {
    ...baseMeta,
    totalBai: chapterCount,
    totalEntries,
    totalQuestions,
  };

  return { name, description, type, status, rawDocumentId, metadata, chapters, chapterCount, totalEntries, totalQuestions, tags };
}

export function registerCourseRoutes(router, { db, config, cloneLimiter }) {
  // Danh sách khóa học cá nhân (KHÔNG SELECT chapters_json để tiết kiệm RAM/CPU)
  router.get('/api/courses', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    const rows = db.prepare(`
      SELECT ${COURSE_SUMMARY_COLUMNS}
      FROM courses c
      JOIN users u ON u.id = c.owner_id
      WHERE c.owner_id = ?
      ORDER BY c.updated_at DESC
    `).all(user.id);
    sendJson(res, 200, { ok: true, courses: rows.map(summarizeCourse) });
  });

  // Đọc chi tiết 1 khóa học (chủ sở hữu hoặc khóa công khai)
  router.get('/api/courses/:id', async (req, res, ctx) => {
    const row = db.prepare(`
      SELECT ${COURSE_SUMMARY_COLUMNS}, c.chapters_json
      FROM courses c
      JOIN users u ON u.id = c.owner_id
      WHERE c.id = ?
    `).get(ctx.params.id);

    if (!row) throw new ApiError(404, 'not_found', 'Không tìm thấy khóa học.');
    const isOwner = ctx.auth?.user?.id === row.owner_id;
    if (!row.is_public && !isOwner) {
      throw new ApiError(ctx.auth?.user ? 403 : 401, 'forbidden', 'Bạn không có quyền xem khóa học riêng tư này.');
    }
    sendJson(res, 200, { ok: true, course: fullCourse(row) });
  });

  // Tạo mới hoặc cập nhật khóa học của chính người dùng (có kiểm tra quota)
  router.put('/api/courses/:id', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    const courseId = String(ctx.params.id || '').trim();
    const body = await readJsonBody(req, { maxBytes: config.maxCourseBytes });
    const data = validateCoursePayload(body, courseId);

    const existing = db.prepare('SELECT id, owner_id, tags_json FROM courses WHERE id = ?').get(courseId);
    if (existing && existing.owner_id !== user.id) {
      throw new ApiError(403, 'forbidden', 'Không thể chỉnh sửa khóa học thuộc người dùng khác.');
    }
    if (!existing) {
      const countRow = db.prepare('SELECT COUNT(*) AS count FROM courses WHERE owner_id = ?').get(user.id);
      if (Number(countRow?.count || 0) >= config.maxCoursesPerUser) {
        throw new ApiError(400, 'course_limit_reached', `Tài khoản đã đạt giới hạn tối đa ${config.maxCoursesPerUser} khóa học tùy chỉnh. Hãy xoá bớt khóa cũ trước khi tạo thêm.`);
      }
    }

    const now = new Date().toISOString();
    if (existing) {
      const nextTags = body.tags !== undefined ? data.tags : (safeJsonParse(existing.tags_json, []) || []);
      db.prepare(`
        UPDATE courses
        SET name = ?, description = ?, type = ?, status = ?, raw_document_id = ?,
            metadata_json = ?, chapters_json = ?, chapter_count = ?, total_entries = ?, total_questions = ?,
            tags_json = ?, updated_at = ?
        WHERE id = ? AND owner_id = ?
      `).run(
        data.name,
        data.description,
        data.type,
        data.status,
        data.rawDocumentId,
        JSON.stringify(data.metadata),
        JSON.stringify(data.chapters),
        data.chapterCount,
        data.totalEntries,
        data.totalQuestions,
        JSON.stringify(nextTags),
        now,
        courseId,
        user.id,
      );
    } else {
      db.prepare(`
        INSERT INTO courses (
          id, owner_id, name, description, type, status, raw_document_id,
          metadata_json, chapters_json, chapter_count, total_entries, total_questions,
          is_public, share_code, tags_json, clone_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, 0, ?, ?)
      `).run(
        courseId,
        user.id,
        data.name,
        data.description,
        data.type,
        data.status,
        data.rawDocumentId,
        JSON.stringify(data.metadata),
        JSON.stringify(data.chapters),
        data.chapterCount,
        data.totalEntries,
        data.totalQuestions,
        JSON.stringify(data.tags),
        now,
        now,
      );
    }

    const saved = db.prepare(`
      SELECT ${COURSE_SUMMARY_COLUMNS}, c.chapters_json
      FROM courses c JOIN users u ON u.id = c.owner_id
      WHERE c.id = ?
    `).get(courseId);
    sendJson(res, existing ? 200 : 201, { ok: true, course: fullCourse(saved) });
  });

  // Xóa khóa học của người dùng
  router.delete('/api/courses/:id', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    const courseId = String(ctx.params.id || '').trim();
    if (courseId === BUILT_IN_COURSE_ID) {
      throw new ApiError(400, 'built_in_protected', 'Không thể xóa khóa học mặc định.');
    }
    const existing = db.prepare('SELECT id, owner_id FROM courses WHERE id = ?').get(courseId);
    if (!existing) throw new ApiError(404, 'not_found', 'Không tìm thấy khóa học.');
    if (existing.owner_id !== user.id) {
      throw new ApiError(403, 'forbidden', 'Bạn không có quyền xóa khóa học này.');
    }
    db.prepare('DELETE FROM courses WHERE id = ? AND owner_id = ?').run(courseId, user.id);
    db.prepare('DELETE FROM user_progress WHERE user_id = ? AND course_id = ?').run(user.id, courseId);
    sendJson(res, 200, { ok: true, deleted: true, id: courseId });
  });

  // Đồng bộ tài liệu gốc + checkpoint AI
  router.get('/api/courses/:id/raw-document', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    const row = db.prepare(`
      SELECT doc_json, updated_at FROM raw_documents
      WHERE course_id = ? AND owner_id = ?
      ORDER BY updated_at DESC LIMIT 1
    `).get(ctx.params.id, user.id);
    sendJson(res, 200, {
      ok: true,
      document: row ? safeJsonParse(row.doc_json, null) : null,
      updatedAt: row?.updated_at || null,
    });
  });

  router.put('/api/courses/:id/raw-document', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    const courseId = String(ctx.params.id || '').trim();
    const course = db.prepare('SELECT id, owner_id FROM courses WHERE id = ?').get(courseId);
    if (!course) throw new ApiError(404, 'not_found', 'Không tìm thấy khóa học để gắn tài liệu.');
    if (course.owner_id !== user.id) throw new ApiError(403, 'forbidden', 'Không có quyền cập nhật tài liệu khóa học này.');

    // Tài liệu thô (text trích từ PDF/DOCX) lớn hơn khóa học thường nên có hạn mức riêng.
    const body = await readJsonBody(req, { maxBytes: config.maxDocumentBytes });
    const doc = sanitizeDeep(body.document && typeof body.document === 'object' ? body.document : body);
    const docId = String(doc.id || `doc-${randomUUID()}`).slice(0, 120);
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      const target = db.prepare('SELECT id FROM courses WHERE id = ? AND owner_id = ?').get(courseId, user.id);
      if (!target) throw new ApiError(404, 'not_found', 'Không tìm thấy khóa học để gắn tài liệu.');
      const result = db.prepare(`
        INSERT INTO raw_documents (id, owner_id, course_id, file_name, file_size, file_type, status, doc_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          file_name = excluded.file_name,
          file_size = excluded.file_size,
          file_type = excluded.file_type,
          status = excluded.status,
          doc_json = excluded.doc_json,
          updated_at = excluded.updated_at
        WHERE raw_documents.owner_id = excluded.owner_id AND raw_documents.course_id = excluded.course_id
      `).run(
        docId,
        user.id,
        courseId,
        String(doc.fileName || '').slice(0, 200),
        Math.max(0, Number(doc.fileSize) || 0),
        String(doc.fileType || 'txt').slice(0, 16),
        String(doc.status || 'chunked').slice(0, 32),
        JSON.stringify({ ...doc, id: docId, courseId }),
        now,
        now,
      );
      if (!result.changes) throw new ApiError(409, 'document_id_conflict', 'Mã tài liệu đang được sử dụng. Hãy chọn lại tài liệu.');
      db.prepare('DELETE FROM raw_documents WHERE course_id = ? AND owner_id = ? AND id != ?').run(courseId, user.id, docId);
      db.prepare('UPDATE courses SET raw_document_id = ?, updated_at = ? WHERE id = ? AND owner_id = ?').run(docId, now, courseId, user.id);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }

    sendJson(res, 200, { ok: true, id: docId, updatedAt: now });
  });

  // Chia sẻ / ẩn khóa học lên Kho Cộng Đồng
  router.post('/api/courses/:id/publish', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    const courseId = String(ctx.params.id || '').trim();
    const row = db.prepare('SELECT id, owner_id, description, chapter_count, share_code, tags_json FROM courses WHERE id = ?').get(courseId);
    if (!row) throw new ApiError(404, 'not_found', 'Không tìm thấy khóa học.');
    if (row.owner_id !== user.id) throw new ApiError(403, 'forbidden', 'Bạn chỉ có thể chia sẻ khóa học của mình.');

    const body = await readJsonBody(req);
    const isPublic = body.isPublic !== false;
    if (isPublic && Number(row.chapter_count || 0) < 1) {
      throw new ApiError(400, 'empty_course', 'Khóa học cần có ít nhất 1 bài học trước khi chia sẻ lên cộng đồng.');
    }
    if (isPublic && countReports(db, courseId) >= COMMUNITY_REPORT_HIDE_THRESHOLD) {
      throw new ApiError(403, 'course_under_review', 'Khóa học này đã bị nhiều người báo cáo nên tạm thời không thể chia sẻ công khai.');
    }

    const description = body.description !== undefined
      ? String(body.description).trim().slice(0, 600)
      : (row.description || '');
    const tags = Array.isArray(body.tags)
      ? [...new Set(body.tags.map((t) => String(t || '').trim().slice(0, 28)).filter(Boolean))].slice(0, 6)
      : (safeJsonParse(row.tags_json, []) || []);
    const shareCode = isPublic ? (row.share_code || generateShareCode()) : row.share_code;
    const now = new Date().toISOString();

    db.prepare(`
      UPDATE courses
      SET is_public = ?, description = ?, tags_json = ?, share_code = ?, updated_at = ?
      WHERE id = ? AND owner_id = ?
    `).run(isPublic ? 1 : 0, description, JSON.stringify(tags), shareCode, now, courseId, user.id);

    const updated = db.prepare(`
      SELECT ${COURSE_SUMMARY_COLUMNS}
      FROM courses c JOIN users u ON u.id = c.owner_id
      WHERE c.id = ?
    `).get(courseId);
    sendJson(res, 200, { ok: true, course: summarizeCourse(updated) });
  });

  // Kho khóa học cộng đồng: lọc + phân trang ngay trong SQL (không giới hạn 200 khóa phổ biến nhất)
  router.get('/api/community/courses', async (req, res, ctx) => {
    const q = String(ctx.query.get('q') || '').trim().toLowerCase().slice(0, 80);
    const tag = String(ctx.query.get('tag') || '').trim().toLowerCase().slice(0, 28);
    const sort = ctx.query.get('sort') === 'newest' ? 'newest' : 'popular';
    const limit = Math.min(50, Math.max(1, Number(ctx.query.get('limit') || 30)));
    const offset = Math.max(0, Number(ctx.query.get('offset') || 0));
    const orderBy = sort === 'newest' ? 'c.updated_at DESC' : 'c.clone_count DESC, c.updated_at DESC';

    const lower = db.duduLowerFn || 'LOWER';
    const where = ['c.is_public = 1'];
    const params = [];
    if (q) {
      const like = `%${escapeLike(q)}%`;
      where.push(`(${lower}(c.name) LIKE ? ESCAPE '\\' OR ${lower}(c.description) LIKE ? ESCAPE '\\' OR ${lower}(u.display_name) LIKE ? ESCAPE '\\'
        OR ${lower}(c.tags_json) LIKE ? ESCAPE '\\' OR ${lower}(COALESCE(c.share_code, '')) = ?)`);
      params.push(like, like, like, like, q);
    }
    if (tag) {
      where.push(`${lower}(c.tags_json) LIKE ? ESCAPE '\\'`);
      params.push(`%"${escapeLike(tag)}"%`);
    }
    const whereSql = where.join(' AND ');

    const total = Number(db.prepare(`
      SELECT COUNT(*) AS n FROM courses c JOIN users u ON u.id = c.owner_id WHERE ${whereSql}
    `).get(...params)?.n || 0);
    const rows = db.prepare(`
      SELECT ${COURSE_SUMMARY_COLUMNS}
      FROM courses c
      JOIN users u ON u.id = c.owner_id
      WHERE ${whereSql}
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    const tagRows = db.prepare('SELECT tags_json FROM courses WHERE is_public = 1 ORDER BY clone_count DESC LIMIT 200').all();
    const allTags = [...new Set(tagRows.flatMap((r) => safeJsonParse(r.tags_json, []) || []))].slice(0, 20);
    sendJson(res, 200, { ok: true, total, limit, offset, courses: rows.map(summarizeCourse), tags: allTags });
  });

  // Báo cáo khóa học cộng đồng vi phạm (spam, nội dung xấu, sai lệch, bản quyền)
  router.post('/api/community/courses/:id/report', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    cloneLimiter?.check(`report:${user.id}`, res);
    const body = await readJsonBody(req);
    const reason = REPORT_REASONS.has(body.reason) ? body.reason : 'other';
    const note = String(body.note || '').trim().slice(0, 300);
    const course = db.prepare(`
      SELECT c.id, c.owner_id, c.is_public, u.role AS owner_role
      FROM courses c JOIN users u ON u.id = c.owner_id WHERE c.id = ?
    `).get(String(ctx.params.id || '').trim());
    if (!course || !course.is_public) throw new ApiError(404, 'not_found', 'Không tìm thấy khóa học cộng đồng.');
    if (course.owner_id === user.id) throw new ApiError(400, 'cannot_report_own', 'Không thể tự báo cáo khóa học của mình.');

    const inserted = db.prepare(`
      INSERT OR IGNORE INTO course_reports (id, course_id, reporter_id, reason, note, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(`rpt-${randomUUID()}`, course.id, user.id, reason, note, new Date().toISOString());
    const reports = countReports(db, course.id);
    // Khóa chính thức của hệ thống không tự ẩn (tránh bị phá bằng báo cáo hàng loạt).
    const hidden = course.owner_role !== 'system' && reports >= COMMUNITY_REPORT_HIDE_THRESHOLD;
    if (hidden) {
      db.prepare('UPDATE courses SET is_public = 0, updated_at = ? WHERE id = ?').run(new Date().toISOString(), course.id);
    }
    sendJson(res, 200, { ok: true, reported: true, alreadyReported: !inserted.changes, hidden });
  });

  // Xem trước khóa học cộng đồng
  router.get('/api/community/courses/:id', async (req, res, ctx) => {
    const key = String(ctx.params.id || '').trim();
    const row = db.prepare(`
      SELECT ${COURSE_SUMMARY_COLUMNS}, c.chapters_json
      FROM courses c
      JOIN users u ON u.id = c.owner_id
      WHERE (c.id = ? OR UPPER(c.share_code) = UPPER(?)) AND c.is_public = 1
    `).get(key, key);
    if (!row) throw new ApiError(404, 'not_found', 'Không tìm thấy khóa học cộng đồng.');
    sendJson(res, 200, { ok: true, course: fullCourse(row) });
  });

  // Nhân bản (clone) khóa học từ cộng đồng (có rate limit chống bơm ảo clone_count)
  router.post('/api/community/courses/:id/clone', async (req, res, ctx) => {
    const limiterKey = ctx.auth?.user?.id || getClientIp(req, { trustProxy: config.trustProxy });
    cloneLimiter?.check(`clone:${limiterKey}`, res);

    const key = String(ctx.params.id || '').trim();
    const source = db.prepare(`
      SELECT ${COURSE_SUMMARY_COLUMNS}, c.chapters_json
      FROM courses c
      JOIN users u ON u.id = c.owner_id
      WHERE (c.id = ? OR UPPER(c.share_code) = UPPER(?)) AND c.is_public = 1
    `).get(key, key);
    if (!source) throw new ApiError(404, 'not_found', 'Không tìm thấy khóa học cộng đồng để tải về.');

    if (ctx.auth?.user) {
      const countRow = db.prepare('SELECT COUNT(*) AS count FROM courses WHERE owner_id = ?').get(ctx.auth.user.id);
      if (Number(countRow?.count || 0) >= config.maxCoursesPerUser) {
        throw new ApiError(400, 'course_limit_reached', `Tài khoản đã đạt giới hạn tối đa ${config.maxCoursesPerUser} khóa học.`);
      }
    }

    // Chỉ đếm lượt tải thật: người đã đăng nhập và không phải tác giả (khách ẩn danh / tự tải không bơm số ảo).
    const countsAsClone = Boolean(ctx.auth?.user) && ctx.auth.user.id !== source.owner_id;
    if (countsAsClone) db.prepare('UPDATE courses SET clone_count = clone_count + 1 WHERE id = ?').run(source.id);

    const chapters = safeJsonParse(source.chapters_json, []) || [];
    const totalEntries = Number(source.total_entries || 0);
    const totalQuestions = Number(source.total_questions || 0);
    const metadata = {
      ...(safeJsonParse(source.metadata_json, {}) || {}),
      clonedFrom: source.id,
      clonedFromAuthor: source.author_name,
    };
    const now = new Date().toISOString();
    const newId = `course-${randomUUID()}`;
    const clonedCourse = {
      id: newId,
      name: source.name,
      description: source.description || '',
      type: 'imported',
      status: 'ready',
      rawDocumentId: null,
      metadata,
      chapters,
      tags: safeJsonParse(source.tags_json, []) || [],
      isPublic: false,
      createdAt: now,
      updatedAt: now,
    };

    if (ctx.auth?.user) {
      db.prepare(`
        INSERT INTO courses (
          id, owner_id, name, description, type, status, raw_document_id,
          metadata_json, chapters_json, chapter_count, total_entries, total_questions,
          is_public, share_code, tags_json, clone_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'imported', 'ready', NULL, ?, ?, ?, ?, ?, 0, NULL, ?, 0, ?, ?)
      `).run(
        newId,
        ctx.auth.user.id,
        clonedCourse.name,
        clonedCourse.description,
        JSON.stringify(metadata),
        JSON.stringify(chapters),
        chapters.length,
        totalEntries,
        totalQuestions,
        JSON.stringify(clonedCourse.tags),
        now,
        now,
      );
      db.prepare(`
        INSERT INTO study_events (id, user_id, course_id, event_type, xp_earned, meta_json, created_at)
        VALUES (?, ?, ?, 'course_clone', 0, ?, ?)
      `).run(`evt-${randomUUID()}`, ctx.auth.user.id, newId, JSON.stringify({ sourceId: source.id }), now);
    }

    sendJson(res, 201, {
      ok: true,
      course: clonedCourse,
      savedToCloud: Boolean(ctx.auth?.user),
      cloneCount: Number(source.clone_count || 0) + (countsAsClone ? 1 : 0),
    });
  });
}
