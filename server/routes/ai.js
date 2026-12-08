import { createHash, randomUUID } from 'node:crypto';
import { ApiError, getClientIp, readJsonBody, safeJsonParse, sendJson } from '../lib/http.js';
import { requireAuth } from './auth.js';
import { resolveEffectiveGeminiKey } from './settings.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_MODEL = 'gemini-flash-latest';
/** Dùng khi không lấy được danh sách model của key: alias luôn trỏ bản hiện hành nên không bị khai tử theo năm. */
const STATIC_FALLBACK_MODELS = ['gemini-flash-lite-latest', 'gemini-flash-latest'];
const MODEL_LIST_TTL_MS = 30 * 60 * 1000;
const modelListCache = new Map();
const MODEL_NAME_RE = /^[a-z0-9._-]{2,80}$/i;

function sanitizeModelName(raw) {
  const cleaned = String(raw || DEFAULT_MODEL).trim().replace(/^models\//, '');
  if (!MODEL_NAME_RE.test(cleaned)) {
    throw new ApiError(400, 'invalid_model', 'Tên model Gemini không hợp lệ.');
  }
  return cleaned;
}

function normalizeSchema(value) {
  if (Array.isArray(value)) return value.map(normalizeSchema);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [
      key,
      key === 'type' && typeof item === 'string' ? item.toUpperCase() : normalizeSchema(item),
    ]));
  }
  return value;
}

function modelVersion(id) {
  const match = id.match(/^gemini-(\d+)(?:\.(\d+))?/);
  return match ? Number(match[1]) * 100 + Number(match[2] || 0) : 0;
}

async function readUpstreamJson(response) {
  try {
    const text = await response.text();
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
}

/**
 * Đọc lý do 429 thật từ Google (google.rpc.QuotaFailure + RetryInfo) để báo đúng cho người dùng:
 * hết lượt trong ngày, vượt lượt/phút, vượt token/phút hay model không có hạn mức miễn phí.
 */
export function describeGeminiQuota(data, retryAfterHeader = null) {
  const details = Array.isArray(data?.error?.details) ? data.error.details : [];
  const violations = details.flatMap((item) => (Array.isArray(item?.violations) ? item.violations : []));
  const retryInfo = details.find((item) => typeof item?.retryDelay === 'string');
  const retryFromBody = retryInfo ? Math.ceil(Number.parseFloat(retryInfo.retryDelay)) : NaN;
  const retryFromHeader = Number.parseInt(retryAfterHeader, 10);
  const retryAfterSec = Number.isFinite(retryFromBody) ? retryFromBody : (Number.isFinite(retryFromHeader) ? retryFromHeader : null);

  const first = violations[0] || {};
  const quotaId = String(first.quotaId || first.quotaMetric || '');
  const model = first.quotaDimensions?.model || null;
  const limit = first.quotaValue !== undefined ? Number(first.quotaValue) : null;
  const modelLabel = model ? ` của model ${model}` : '';
  let kind = 'unknown';
  if (limit === 0) kind = 'no_free_tier';
  else if (/PerDay/i.test(quotaId)) kind = 'per_day';
  else if (/Token/i.test(quotaId)) kind = 'tokens_per_minute';
  else if (/PerMinute/i.test(quotaId)) kind = 'per_minute';

  const waitText = retryAfterSec ? ` Thử lại sau khoảng ${retryAfterSec} giây.` : ' Vui lòng thử lại sau ít giây.';
  const messages = {
    no_free_tier: `Gemini key này không có hạn mức miễn phí${modelLabel}. Hãy chọn model khác trong Hồ sơ > Cài đặt hoặc bật thanh toán cho key.`,
    per_day: `Gemini key đã dùng hết lượt miễn phí trong ngày${modelLabel}${limit ? ` (${limit} lượt/ngày)` : ''}. Lượt được cấp lại khoảng 14–15h chiều giờ Việt Nam; trong lúc chờ có thể đổi sang model khác trong Hồ sơ > Cài đặt.`,
    tokens_per_minute: `Đang vượt giới hạn token mỗi phút${modelLabel}${limit ? ` (${limit.toLocaleString('en-US')} token/phút)` : ''} — câu hỏi hoặc lịch sử trò chuyện quá dài.${waitText} Xoá bớt lịch sử chat sẽ đỡ hơn.`,
    per_minute: `Đang gửi quá nhanh so với giới hạn${limit ? ` ${limit} lượt/phút` : ' lượt/phút'}${modelLabel}.${waitText}`,
    unknown: `Gemini đang giới hạn lượt gọi${modelLabel}.${waitText}`,
  };
  return { kind, model, limit, quotaId: quotaId || null, retryAfterSec, message: messages[kind] };
}

function mapGeminiUpstreamError(response, data) {
  const status = response.status;
  const detail = data?.error?.message || response.statusText || `HTTP ${status}`;
  if (status === 429) {
    const quota = describeGeminiQuota(data, response.headers.get('Retry-After'));
    return new ApiError(429, 'gemini_rate_limit', quota.message, { detail, ...quota });
  }
  if (status === 401 || (status === 400 && /api.?key|key.*invalid/i.test(detail))) {
    return new ApiError(400, 'gemini_auth', 'API key Gemini không hợp lệ. Vui lòng kiểm tra lại trong Cài đặt.', { detail });
  }
  if (status === 403) {
    return new ApiError(403, 'gemini_auth', 'API key không có quyền truy cập Gemini.', { detail });
  }
  if (status === 404) {
    return new ApiError(404, 'gemini_model_not_found', 'Model Gemini không tồn tại hoặc đã ngừng hoạt động.', { detail });
  }
  if (status >= 500) {
    return new ApiError(502, 'gemini_server_error', `Máy chủ Gemini tạm thời quá tải (${status}). Vui lòng thử lại.`, { detail });
  }
  return new ApiError(400, 'gemini_request_error', `Yêu cầu Gemini không hợp lệ: ${detail}`, { detail });
}

/**
 * Lấy danh sách model sinh nội dung dùng được với key (bỏ embedding/ảnh/âm thanh, bỏ bản đã khai tử).
 * Cache 30 phút theo hash của key để việc tự chuyển model khi hết quota không tốn thêm lượt gọi.
 */
async function listUsableModels(apiKey, { force = false } = {}) {
  const cacheKey = createHash('sha256').update(String(apiKey)).digest('hex').slice(0, 24);
  const hit = modelListCache.get(cacheKey);
  if (!force && hit && Date.now() - hit.at < MODEL_LIST_TTL_MS) return hit.models;

  const models = [];
  let pageToken = '';
  do {
    const url = new URL(GEMINI_API_BASE);
    url.searchParams.set('pageSize', '1000');
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const response = await fetchGeminiWithTimeout(url, { headers: { 'x-goog-api-key': apiKey } }, 20_000);
    const data = await readUpstreamJson(response);
    if (!response.ok) throw mapGeminiUpstreamError(response, data);
    if (Array.isArray(data.models)) models.push(...data.models);
    pageToken = data.nextPageToken || '';
  } while (pageToken);

  const usable = models
    .filter((model) => {
      const id = model.name?.replace(/^models\//, '') || '';
      return /^gemini-/i.test(id)
        && model.supportedGenerationMethods?.includes('generateContent')
        && !/(embedding|aqa|imagen|veo|image|live|audio|tts|transcribe|robotics)/i.test(id)
        && !/^gemini-(?:1(?:\.|-)|2\.0(?:\.|-))/.test(id)
        && model.deprecated !== true
        && !/deprecated|shut down/i.test(model.description || '');
    })
    .map((model) => ({
      id: model.name.replace(/^models\//, ''),
      displayName: model.displayName || model.name.replace(/^models\//, ''),
      description: model.description || '',
      inputTokenLimit: model.inputTokenLimit || null,
      outputTokenLimit: model.outputTokenLimit || null,
    }));
  const unique = [...new Map(usable.map((m) => [m.id, m])).values()].sort((a, b) => {
    const aliasOrder = (id) => (id === DEFAULT_MODEL ? 2 : id.endsWith('-latest') ? 1 : 0);
    return aliasOrder(b.id) - aliasOrder(a.id) || modelVersion(b.id) - modelVersion(a.id) || a.id.localeCompare(b.id);
  });
  modelListCache.set(cacheKey, { at: Date.now(), models: unique });
  return unique;
}

/**
 * Chọn tối đa 3 model dự phòng từ danh sách thật của key: ưu tiên alias Flash-Lite/Flash (luôn trỏ bản
 * hiện hành), rồi các bản Flash ổn định mới nhất. Bỏ Pro (đắt, hạn mức free thấp) và preview/experimental.
 */
export function pickFallbackModels(currentModel, availableIds = []) {
  const ids = availableIds.length ? availableIds : STATIC_FALLBACK_MODELS;
  const aliases = STATIC_FALLBACK_MODELS.filter((id) => ids.includes(id));
  const stableFlash = ids
    .filter((id) => /flash/i.test(id) && !/(preview|exp|thinking|-\d{3,}$)/i.test(id) && !id.endsWith('-latest'))
    .sort((a, b) => modelVersion(b) - modelVersion(a) || (/lite/i.test(b) ? 1 : 0) - (/lite/i.test(a) ? 1 : 0));
  return [...new Set([...aliases, ...stableFlash])].filter((id) => id !== currentModel).slice(0, 3);
}

async function resolveFallbackModels(currentModel, apiKey) {
  try {
    const models = await listUsableModels(apiKey);
    return pickFallbackModels(currentModel, models.map((m) => m.id));
  } catch {
    return pickFallbackModels(currentModel, []);
  }
}

/**
 * Gọi generateContent; nếu Google báo model hiện tại hết lượt trong ngày hoặc không có gói miễn phí
 * thì tự thử các model dự phòng (mỗi model có hạn mức riêng). Lỗi theo phút / token không đổi model
 * vì đổi cũng không giúp gì. Trả về `{ response, data, model, fallbackFrom }`.
 */
export async function generateWithQuotaFallback(model, apiKey, payload, timeoutMs) {
  const call = async (target) => {
    const response = await fetchGeminiWithTimeout(`${GEMINI_API_BASE}/${encodeURIComponent(target)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(payload),
    }, timeoutMs);
    return { response, data: await readUpstreamJson(response) };
  };
  const first = await call(model);
  if (first.response.status !== 429) return { ...first, model, fallbackFrom: null };
  const quota = describeGeminiQuota(first.data, first.response.headers.get('Retry-After'));
  if (!['per_day', 'no_free_tier'].includes(quota.kind)) return { ...first, model, fallbackFrom: null };
  for (const alt of await resolveFallbackModels(model, apiKey)) {
    const attempt = await call(alt);
    if (attempt.response.ok) return { ...attempt, model: alt, fallbackFrom: model };
    // Model dự phòng cũng hết lượt hoặc không tồn tại với key này → thử model kế tiếp; lỗi khác thì dừng.
    if (attempt.response.status !== 429 && attempt.response.status !== 404) break;
  }
  return { ...first, model, fallbackFrom: null };
}

async function fetchGeminiWithTimeout(url, options, timeoutMs = 35_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new ApiError(504, 'gemini_timeout', 'Gemini phản hồi quá lâu. Vui lòng thử lại.');
    }
    throw new ApiError(502, 'gemini_network', 'Máy chủ không kết nối được tới Google Gemini API.');
  } finally {
    clearTimeout(timer);
  }
}

function buildTutorSystemPrompt(lessonContext) {
  const parts = [
    'Bạn là DuDu (Trúc) — gia sư tiếng Trung thân thiện, chính xác, giải thích bằng tiếng Việt rõ ràng dành cho người học Việt Nam.',
    'Khi đưa ví dụ tiếng Trung, luôn kèm: Chữ Hán (giản thể) + Pinyin có dấu thanh + Nghĩa tiếng Việt.',
    'Nếu người học gửi câu tiếng Trung để sửa, hãy chỉ rõ lỗi ngữ pháp/từ vựng, đưa câu sửa tự nhiên và giải thích ngắn gọn lý do.',
    'Trình bày gọn gàng, dễ đọc, khuyến khích người học thực hành.',
  ];
  if (lessonContext && typeof lessonContext === 'object') {
    const title = [
      String(lessonContext.courseName || '').slice(0, 80),
      String(lessonContext.lessonTitleZh || '').slice(0, 80),
      String(lessonContext.lessonTitleVi || '').slice(0, 80),
    ].filter(Boolean).join(' · ');
    if (title) parts.push(`Ngữ cảnh bài học hiện tại: ${title}.`);
    if (Array.isArray(lessonContext.vocabSample) && lessonContext.vocabSample.length) {
      const safeVocab = lessonContext.vocabSample
        .slice(0, 15)
        .map((item) => String(item || '').slice(0, 80).trim())
        .filter(Boolean);
      if (safeVocab.length) parts.push(`Một số từ vựng trong bài: ${safeVocab.join(', ')}.`);
    }
  }
  return parts.join('\n');
}

function getTodayUtcDateKey() {
  return new Date().toISOString().slice(0, 10);
}

export function getServerAiUsage(db, config, userId) {
  const usageDate = getTodayUtcDateKey();
  const row = userId
    ? db.prepare('SELECT request_count, char_count FROM ai_daily_usage WHERE user_id = ? AND usage_date = ?').get(userId, usageDate)
    : null;
  const usedRequests = Number(row?.request_count || 0);
  const usedChars = Number(row?.char_count || 0);
  const maxRequests = config.serverAiDailyRequests || 30;
  const maxChars = config.serverAiDailyChars || 120_000;
  return {
    usageDate,
    usedRequests,
    maxRequests,
    remainingRequests: Math.max(0, maxRequests - usedRequests),
    usedChars,
    maxChars,
    remainingChars: Math.max(0, maxChars - usedChars),
  };
}

export function consumeServerAiQuota(db, config, userId, chars = 0) {
  const safeChars = Math.max(0, Math.floor(Number(chars) || 0));
  const quota = getServerAiUsage(db, config, userId);
  if (quota.usedRequests + 1 > quota.maxRequests || quota.usedChars + safeChars > quota.maxChars) {
    throw new ApiError(
      429,
      'server_ai_quota_exceeded',
      `Đã hết hạn mức AI dùng chung trong ngày (${quota.maxRequests} lượt / ${quota.maxChars.toLocaleString('en-US')} ký tự). Hãy nhập Gemini API key cá nhân trong Hồ sơ > Cài đặt.`,
    );
  }
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO ai_daily_usage (user_id, usage_date, request_count, char_count, updated_at)
    VALUES (?, ?, 1, ?, ?)
    ON CONFLICT(user_id, usage_date) DO UPDATE SET
      request_count = ai_daily_usage.request_count + 1,
      char_count = ai_daily_usage.char_count + excluded.char_count,
      updated_at = excluded.updated_at
  `).run(userId, quota.usageDate, safeChars, now);
  return { ...getServerAiUsage(db, config, userId), chargedChars: safeChars };
}

/** Hoàn lại 1 lượt đã trừ khi Gemini lỗi (429/5xx/timeout/JSON hỏng) — không để lỗi upstream ăn mất hạn mức. */
export function refundServerAiQuota(db, userId, charge) {
  if (!userId || !charge?.usageDate) return;
  db.prepare(`
    UPDATE ai_daily_usage
    SET request_count = MAX(0, request_count - 1),
        char_count = MAX(0, char_count - ?),
        updated_at = ?
    WHERE user_id = ? AND usage_date = ?
  `).run(Math.max(0, Number(charge.chargedChars) || 0), new Date().toISOString(), userId, charge.usageDate);
}

/** Chạy tác vụ Gemini có trừ quota dùng chung; tự hoàn quota nếu tác vụ thất bại. */
async function withServerQuota(db, config, userId, resolved, chars, task) {
  const charge = resolved.source === 'server' ? consumeServerAiQuota(db, config, userId, chars) : null;
  try {
    return await task();
  } catch (error) {
    if (charge) refundServerAiQuota(db, userId, charge);
    throw error;
  }
}

export function registerAiRoutes(router, { db, config, aiLimiter }) {
  // Kiểm tra trạng thái AI proxy
  router.get('/api/ai/status', async (req, res, ctx) => {
    const userId = ctx.auth?.user?.id || null;
    const resolved = resolveEffectiveGeminiKey(db, config, userId);
    const dailyQuota = userId && resolved.source === 'server'
      ? getServerAiUsage(db, config, userId)
      : null;
    sendJson(res, 200, {
      ok: true,
      available: Boolean(resolved.key),
      source: resolved.source,
      serverKeyAvailable: Boolean(config.geminiApiKey),
      dailyQuota,
    });
  });

  // Proxy danh sách model Gemini (không lộ key ra trình duyệt)
  router.get('/api/ai/models', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    aiLimiter.check(`ai-models:${user.id}`, res);
    const resolved = resolveEffectiveGeminiKey(db, config, user.id);
    if (!resolved.key) {
      throw new ApiError(400, 'gemini_key_missing', 'Chưa cấu hình Gemini API key trên tài khoản hoặc máy chủ.');
    }

    const unique = await listUsableModels(resolved.key, { force: true });
    sendJson(res, 200, { ok: true, models: unique, keySource: resolved.source });
  });

  // Kiểm tra kết nối Gemini qua server
  router.post('/api/ai/test', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    aiLimiter.check(`ai-test:${user.id}`, res);
    const body = await readJsonBody(req);
    const model = sanitizeModelName(body.model);
    const resolved = resolveEffectiveGeminiKey(db, config, user.id, body.apiKey);
    if (!resolved.key) {
      throw new ApiError(400, 'gemini_key_missing', 'Chưa có Gemini API key để kiểm tra.');
    }

    const response = await fetchGeminiWithTimeout(`${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': resolved.key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: 'Return JSON {"ok": true}' }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: normalizeSchema({ type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] }),
          maxOutputTokens: 32,
          temperature: 0,
        },
      }),
    }, 20_000);
    const data = await readUpstreamJson(response);
    if (!response.ok) throw mapGeminiUpstreamError(response, data);
    sendJson(res, 200, { ok: true, keySource: resolved.source, model });
  });

  // Proxy sinh nội dung khóa học có cấu trúc JSON
  router.post('/api/ai/generate', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    aiLimiter.check(`ai-gen:${user.id}`, res);
    const body = await readJsonBody(req, { maxBytes: 2 * 1024 * 1024 });
    const prompt = String(body.prompt || '');
    if (!prompt.trim() || prompt.length > 200_000) throw new ApiError(400, 'missing_prompt', 'Nội dung prompt gửi tới Gemini không hợp lệ.');
    const model = sanitizeModelName(body.model);
    const maxTokens = Math.min(16384, Math.max(64, Number(body.maxTokens || 8192)));

    // Chỉ dùng key mã hoá của người dùng trên server hoặc GEMINI_API_KEY của server
    const resolved = resolveEffectiveGeminiKey(db, config, user.id);
    if (!resolved.key) {
      throw new ApiError(400, 'gemini_key_missing', 'Chưa có Gemini API key. Hãy cấu hình trong Hồ sơ > Cài đặt.');
    }

    const generationConfig = {
      responseMimeType: 'application/json',
      temperature: 0.2,
      maxOutputTokens: maxTokens,
    };
    if (body.schema && typeof body.schema === 'object') {
      generationConfig.responseSchema = normalizeSchema(body.schema);
    }

    const { parsed, modelUsed, fallbackFrom } = await withServerQuota(db, config, user.id, resolved, prompt.length, async () => {
      const { response, data, model: usedModel, fallbackFrom: fellBack } = await generateWithQuotaFallback(model, resolved.key, {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig,
      }, 60_000);
      if (!response.ok) throw mapGeminiUpstreamError(response, data);

      const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('') || '';
      const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
      try {
        return { parsed: JSON.parse(cleaned), modelUsed: usedModel, fallbackFrom: fellBack };
      } catch {
        throw new ApiError(502, 'gemini_invalid_json', 'Gemini trả về dữ liệu không phải JSON hợp lệ.');
      }
    });
    sendJson(res, 200, { ok: true, output: parsed, keySource: resolved.source, model: modelUsed, fallbackFrom });
  });

  // Lịch sử trò chuyện Gia sư AI DuDu (lưu bền vững trong SQLite)
  router.get('/api/ai/tutor/history', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    const limit = Math.min(100, Math.max(10, Number(ctx.query.get('limit') || 50)));
    const rows = db.prepare(`
      SELECT id, course_id, role, content, meta_json, created_at
      FROM tutor_messages
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?
    `).all(user.id, limit).reverse();

    const resolved = resolveEffectiveGeminiKey(db, config, user.id);
    sendJson(res, 200, {
      ok: true,
      aiAvailable: Boolean(resolved.key),
      keySource: resolved.source,
      messages: rows.map((row) => ({
        id: row.id,
        courseId: row.course_id,
        role: row.role,
        content: row.content,
        meta: safeJsonParse(row.meta_json, {}),
        createdAt: row.created_at,
      })),
    });
  });

  router.delete('/api/ai/tutor/history', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    db.prepare('DELETE FROM tutor_messages WHERE user_id = ?').run(user.id);
    sendJson(res, 200, { ok: true });
  });

  // Gửi câu hỏi tới Gia sư AI DuDu
  router.post('/api/ai/tutor', async (req, res, ctx) => {
    const user = requireAuth(ctx);
    aiLimiter.check(`ai-tutor:${user.id || getClientIp(req, { trustProxy: config.trustProxy })}`, res);
    const body = await readJsonBody(req);
    const message = String(body.message || '').trim();
    if (!message || message.length > 2000) {
      throw new ApiError(400, 'invalid_message', 'Câu hỏi cần từ 1 đến 2000 ký tự.');
    }
    const courseId = String(body.courseId || 'hanngu-tap2').slice(0, 120);
    const settingsRow = db.prepare('SELECT gemini_model FROM user_settings WHERE user_id = ?').get(user.id);
    const model = sanitizeModelName(body.model || settingsRow?.gemini_model);
    const resolved = resolveEffectiveGeminiKey(db, config, user.id);
    if (!resolved.key) {
      throw new ApiError(400, 'gemini_key_missing', 'Chưa có Gemini API key. Hãy vào Hồ sơ > Cài đặt để thêm API key cho Gia sư AI.');
    }

    const recent = db.prepare(`
      SELECT role, content FROM tutor_messages
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT 12
    `).all(user.id).reverse();

    const contents = [
      ...recent.map((row) => ({
        role: row.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: row.content }],
      })),
      { role: 'user', parts: [{ text: message }] },
    ];

    const { replyText, modelUsed, fallbackFrom } = await withServerQuota(db, config, user.id, resolved, message.length, async () => {
      const { response, data, model: usedModel, fallbackFrom: fellBack } = await generateWithQuotaFallback(model, resolved.key, {
        systemInstruction: { parts: [{ text: buildTutorSystemPrompt(body.lessonContext) }] },
        contents,
        generationConfig: {
          temperature: 0.45,
          maxOutputTokens: 1600,
        },
      }, 45_000);
      if (!response.ok) throw mapGeminiUpstreamError(response, data);

      const text = (data.candidates?.[0]?.content?.parts || [])
        .map((part) => part.text || '')
        .join('')
        .trim();
      if (!text) {
        throw new ApiError(502, 'gemini_empty_reply', 'Gia sư AI chưa trả về câu trả lời. Hãy thử hỏi lại nhé.');
      }
      return { replyText: text, modelUsed: usedModel, fallbackFrom: fellBack };
    });
    const replyMeta = { model: modelUsed, keySource: resolved.source, ...(fallbackFrom ? { fallbackFrom } : {}) };

    const userMsgTime = new Date().toISOString();
    const replyTime = new Date(Date.now() + 1).toISOString();
    const userMsgId = `msg-${randomUUID()}`;
    const replyMsgId = `msg-${randomUUID()}`;

    db.prepare(`
      INSERT INTO tutor_messages (id, user_id, course_id, role, content, meta_json, created_at)
      VALUES (?, ?, ?, 'user', ?, ?, ?)
    `).run(userMsgId, user.id, courseId, message, JSON.stringify({}), userMsgTime);

    db.prepare(`
      INSERT INTO tutor_messages (id, user_id, course_id, role, content, meta_json, created_at)
      VALUES (?, ?, ?, 'assistant', ?, ?, ?)
    `).run(replyMsgId, user.id, courseId, replyText, JSON.stringify(replyMeta), replyTime);

    sendJson(res, 200, {
      ok: true,
      userMessage: { id: userMsgId, courseId, role: 'user', content: message, createdAt: userMsgTime },
      reply: { id: replyMsgId, courseId, role: 'assistant', content: replyText, meta: replyMeta, createdAt: replyTime },
    });
  });
}
