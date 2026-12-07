/**
 * cloudSync.js — điều phối tài khoản và đồng bộ offline-first giữa IndexedDB/localStorage
 * của trình duyệt với máy chủ DuDu SQLite.
 *
 * Bảo đảm:
 *  - Học viên vẫn học bình thường khi offline hoặc chạy bản tĩnh.
 *  - Khi đăng nhập/đăng ký, tiến độ và khóa học cục bộ đã học trước đó được gộp an toàn
 *    với dữ liệu trên máy chủ (không bao giờ xoá mất công sức học trước khi tạo tài khoản).
 *  - Khi mất mạng tạm thời, thay đổi được ghi vào hàng đợi cục bộ và tự động đẩy lên
 *    khi có mạng trở lại.
 */

import {
  BUILT_IN_COURSE_ID,
  clearAllProgress,
  deleteCourse,
  getAllCourses,
  getCourse,
  getProgress,
  getRawDocument,
  getSettings,
  saveCourse,
  saveProgress,
  saveSettings,
} from './db.js';
import {
  clearProgress,
  readLocalJson,
  readLocalValue,
  readProgress,
  removeLocalValue,
  writeLocalJsonSafe,
  writeLocalValueSafe,
  writeProgress,
} from './storage.js';

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Giữ chuỗi ngày / số câu hôm nay theo bản có ngày học gần nhất (giống máy chủ).
 * Lấy max mù quáng sẽ làm chuỗi đã reset hồi sinh, còn lấy theo `_savedAt` có thể đánh mất chuỗi.
 */
export function mergeDailyState(merged, older, newer) {
  const oDate = String(older.lastStudyDate || '');
  const nDate = String(newer.lastStudyDate || '');
  if (oDate || nDate) {
    const source = oDate > nDate ? older : newer;
    merged.lastStudyDate = source.lastStudyDate;
    merged.streak = oDate === nDate
      ? Math.max(Number(older.streak) || 0, Number(newer.streak) || 0)
      : Number(source.streak) || 0;
    if (source.streakFreezes !== undefined) merged.streakFreezes = source.streakFreezes;
    if (source.lastFrozenDate !== undefined) merged.lastFrozenDate = source.lastFrozenDate;
  } else {
    merged.streak = Math.max(Number(older.streak) || 0, Number(newer.streak) || 0);
  }
  for (const [dateKey, countKey] of [['todayDate', 'todayCount'], ['pomodoroDate', 'pomodoroSessions']]) {
    const oDay = String(older[dateKey] || '');
    const nDay = String(newer[dateKey] || '');
    if (!oDay && !nDay) continue;
    if (oDay === nDay) {
      merged[countKey] = Math.max(Number(older[countKey]) || 0, Number(newer[countKey]) || 0);
    } else {
      const source = oDay > nDay ? older : newer;
      merged[dateKey] = source[dateKey];
      merged[countKey] = Number(source[countKey]) || 0;
    }
  }
  const oClaims = older.xpClaims;
  const nClaims = newer.xpClaims;
  if (isPlainObject(oClaims) || isPlainObject(nClaims)) {
    const oDay = String(oClaims?.date || '');
    const nDay = String(nClaims?.date || '');
    if (oDay === nDay) {
      merged.xpClaims = { date: nDay, keys: [...new Set([...(oClaims?.keys || []), ...(nClaims?.keys || [])])] };
    } else {
      merged.xpClaims = oDay > nDay ? oClaims : nClaims;
    }
  }
  return merged;
}

/** Kiểm tra tiến độ cục bộ có phải trạng thái trắng mới mở trình duyệt chưa học gì không. */
export function isPristineProgress(prog) {
  if (!isPlainObject(prog)) return true;
  if ((Number(prog.xp) || 0) > 0) return false;
  if ((Number(prog.accuracy?.total) || 0) > 0) return false;
  if ((Number(prog.bossWins) || 0) > 0) return false;
  if ((Number(prog.pomodoroSessions) || 0) > 0) return false;
  if (Array.isArray(prog.studyDates) && prog.studyDates.length > 0) return false;
  if (Array.isArray(prog.bookmarks) && prog.bookmarks.length > 0) return false;
  if (Array.isArray(prog.achievements) && prog.achievements.length > 0) return false;
  if (isPlainObject(prog.notes) && Object.keys(prog.notes).length > 0) return false;
  if (isPlainObject(prog.srs) && Object.keys(prog.srs).length > 0) return false;
  if (isPlainObject(prog.baiProgress) && Object.values(prog.baiProgress).some((b) => b?.completed || (Number(b?.quizDone) || 0) > 0)) return false;
  return true;
}

/**
 * Gộp tiến độ cục bộ và đám mây theo ngữ nghĩa học tập (không bao giờ để trình duyệt
 * mới tinh 0 XP có timestamp mới hơn ghi đè dữ liệu đã học trên đám mây).
 */
export function mergeLocalAndCloudProgress(localProg, cloudProg) {
  if (!isPlainObject(cloudProg)) return localProg ? { ...localProg } : null;
  if (!isPlainObject(localProg) || isPristineProgress(localProg)) {
    return { ...cloudProg };
  }
  if (isPristineProgress(cloudProg)) {
    return { ...localProg };
  }

  const localAt = Date.parse(localProg._savedAt || localProg.updatedAt || '') || 0;
  const cloudAt = Date.parse(cloudProg._savedAt || cloudProg._serverUpdatedAt || '') || 0;
  const newer = localAt >= cloudAt ? localProg : cloudProg;
  const older = newer === localProg ? cloudProg : localProg;

  const merged = { ...older, ...newer };

  // Hợp nhất mảng tích luỹ
  for (const field of ['achievements', 'goalRewardDates', 'bookmarks', 'studyDates']) {
    merged[field] = [...new Set([
      ...(Array.isArray(older[field]) ? older[field] : []),
      ...(Array.isArray(newer[field]) ? newer[field] : []),
    ])];
  }
  if (Array.isArray(older.unlockedBai) || Array.isArray(newer.unlockedBai)) {
    merged.unlockedBai = [...new Set([
      ...(Array.isArray(older.unlockedBai) ? older.unlockedBai : []),
      ...(Array.isArray(newer.unlockedBai) ? newer.unlockedBai : []),
    ])].sort((a, b) => Number(a) - Number(b));
  }

  // Giữ chỉ số tích luỹ cao hơn
  merged.xp = Math.max(Number(older.xp) || 0, Number(newer.xp) || 0);
  merged.bossWins = Math.max(Number(older.bossWins) || 0, Number(newer.bossWins) || 0);
  mergeDailyState(merged, older, newer);

  const oAcc = older.accuracy || { correct: 0, total: 0 };
  const nAcc = newer.accuracy || { correct: 0, total: 0 };
  merged.accuracy = (Number(nAcc.total) || 0) >= (Number(oAcc.total) || 0)
    ? { correct: Number(nAcc.correct) || 0, total: Number(nAcc.total) || 0 }
    : { correct: Number(oAcc.correct) || 0, total: Number(oAcc.total) || 0 };

  // Hợp nhất studyDays / dailyXp / weeklyXP
  const days = { ...(isPlainObject(older.studyDays) ? older.studyDays : {}) };
  for (const [date, val] of Object.entries(isPlainObject(newer.studyDays) ? newer.studyDays : {})) {
    const prev = days[date] || { xp: 0, questions: 0 };
    days[date] = {
      xp: Math.max(Number(prev.xp) || 0, Number(val?.xp) || 0),
      questions: Math.max(Number(prev.questions) || 0, Number(val?.questions) || 0),
    };
  }
  merged.studyDays = days;

  const weeks = { ...(isPlainObject(older.weeklyXP) ? older.weeklyXP : {}) };
  for (const [wk, xp] of Object.entries(isPlainObject(newer.weeklyXP) ? newer.weeklyXP : {})) {
    weeks[wk] = Math.max(Number(weeks[wk]) || 0, Number(xp) || 0);
  }
  merged.weeklyXP = weeks;

  // Hợp nhất baiProgress
  const bpKeys = new Set([
    ...Object.keys(isPlainObject(older.baiProgress) ? older.baiProgress : {}),
    ...Object.keys(isPlainObject(newer.baiProgress) ? newer.baiProgress : {}),
  ]);
  const bp = {};
  for (const key of bpKeys) {
    const o = older.baiProgress?.[key] || {};
    const n = newer.baiProgress?.[key] || {};
    const attemptedIds = [...new Set([...(Array.isArray(o.attemptedIds) ? o.attemptedIds : []), ...(Array.isArray(n.attemptedIds) ? n.attemptedIds : [])])];
    const correctIds = [...new Set([...(Array.isArray(o.correctIds) ? o.correctIds : []), ...(Array.isArray(n.correctIds) ? n.correctIds : [])])];
    const firstAttemptCorrectIds = [...new Set([...(Array.isArray(o.firstAttemptCorrectIds) ? o.firstAttemptCorrectIds : []), ...(Array.isArray(n.firstAttemptCorrectIds) ? n.firstAttemptCorrectIds : [])])];
    bp[key] = {
      ...o,
      ...n,
      completed: Boolean(o.completed || n.completed),
      attemptedIds,
      correctIds,
      firstAttemptCorrectIds,
      quizDone: Math.max(Number(o.quizDone) || 0, Number(n.quizDone) || 0, attemptedIds.length),
      quizCorrect: Math.max(Number(o.quizCorrect) || 0, Number(n.quizCorrect) || 0, correctIds.length),
      bestRunPercent: Math.max(Number(o.bestRunPercent) || 0, Number(n.bestRunPercent) || 0),
      runsCompleted: Math.max(Number(o.runsCompleted) || 0, Number(n.runsCompleted) || 0),
    };
  }
  merged.baiProgress = bp;

  // Hợp nhất notes & SRS
  merged.notes = {
    ...(isPlainObject(older.notes) ? older.notes : {}),
    ...(isPlainObject(newer.notes) ? newer.notes : {}),
  };
  const srs = { ...(isPlainObject(older.srs) ? older.srs : {}) };
  for (const [id, entry] of Object.entries(isPlainObject(newer.srs) ? newer.srs : {})) {
    const prev = srs[id];
    if (!prev || String(entry?.lastReview || '') >= String(prev?.lastReview || '')) srs[id] = entry;
  }
  merged.srs = srs;
  merged._savedAt = new Date(Math.max(localAt, cloudAt) || Date.now()).toISOString();
  return merged;
}
import {
  deleteAccountApi,
  deleteCloudCourse,
  fetchSyncBootstrap,
  loginAccount,
  logoutAccount,
  probeSession,
  pushCloudCourse,
  pushCloudProgress,
  pushCloudRawDocument,
  pushCloudSettings,
  pushStudyEvent,
  registerAccount,
  updateAccountProfile,
} from './apiClient.js';

const PENDING_QUEUE_KEY = 'dudu-cloud-pending-v1';
const CLOUD_OWNER_KEY = 'dudu-cloud-owner-v1';
const EVENTS_QUEUE_KEY = 'dudu-cloud-events-v1';
const MAX_QUEUED_EVENTS = 300;

const state = {
  initialized: false,
  serverAvailable: false,
  authenticated: false,
  user: null,
  serverInfo: null,
  syncState: 'local', // 'local' | 'idle' | 'syncing' | 'synced' | 'offline' | 'error'
  lastSyncedAt: null,
  lastError: '',
  pendingCount: 0,
  analytics: null,
};

const listeners = new Set();
const progressTimers = new Map();
/** Snapshot tiến độ đang chờ debounce — để đăng xuất có thể đẩy nốt trước khi huỷ phiên. */
const pendingProgress = new Map();
const SIGN_OUT_FLUSH_TIMEOUT_MS = 4000;
let syncInFlight = null;
let settingsInFlight = null;
let confirmedOwner = null;
let signingOut = false;
let authRevision = 0;

function emptyPendingQueue() {
  return { progressIds: [], courseIds: [], deletedCourseIds: [], settingsDirty: false, settingsPatch: {} };
}

function readPendingQueue() {
  const raw = readLocalJson(PENDING_QUEUE_KEY, null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return emptyPendingQueue();
  }
  return {
    progressIds: Array.isArray(raw.progressIds) ? [...new Set(raw.progressIds)] : [],
    courseIds: Array.isArray(raw.courseIds) ? [...new Set(raw.courseIds)] : [],
    deletedCourseIds: Array.isArray(raw.deletedCourseIds) ? [...new Set(raw.deletedCourseIds)] : [],
    settingsDirty: Boolean(raw.settingsDirty),
    settingsPatch: isPlainObject(raw.settingsPatch) ? raw.settingsPatch : {},
    workRevision: raw.workRevision,
  };
}

function isSettingsPending(queue) {
  return queue.settingsDirty || Object.keys(queue.settingsPatch).length > 0;
}

function pendingCountFor(queue) {
  return queue.progressIds.length + queue.courseIds.length + queue.deletedCourseIds.length + Number(isSettingsPending(queue));
}

function writePendingQueue(queue) {
  writeLocalJsonSafe(PENDING_QUEUE_KEY, queue);
  setState({ pendingCount: pendingCountFor(queue) });
}

function markPending(id, type) {
  const queue = readPendingQueue();
  queue[type] = [...new Set([...queue[type], id])];
  if (type === 'deletedCourseIds') {
    queue.courseIds = queue.courseIds.filter((courseId) => courseId !== id);
    queue.progressIds = queue.progressIds.filter((courseId) => courseId !== id);
  }
  queue.workRevision = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  writePendingQueue(queue);
  return queue.workRevision;
}

function canWriteCloud() {
  return !signingOut && state.authenticated && state.serverAvailable && Boolean(confirmedOwner && confirmedOwner === state.user?.id);
}

/* ------------------------------------------------------------------ */
/* Hàng đợi sự kiện học tập khi mất mạng                                  */
/* ------------------------------------------------------------------ */

function readEventQueue() {
  const raw = readLocalJson(EVENTS_QUEUE_KEY, null);
  if (!isPlainObject(raw) || !Array.isArray(raw.events)) return { owner: null, events: [] };
  return { owner: typeof raw.owner === 'string' ? raw.owner : null, events: raw.events.filter(isPlainObject) };
}

function writeEventQueue(queue) {
  if (!queue.events.length) removeLocalValue(EVENTS_QUEUE_KEY);
  else writeLocalJsonSafe(EVENTS_QUEUE_KEY, { owner: queue.owner, events: queue.events.slice(-MAX_QUEUED_EVENTS) });
}

function enqueueStudyEvent(payload, owner) {
  const queue = readEventQueue();
  const events = queue.owner === owner ? queue.events : [];
  events.push({ ...payload, meta: { ...(isPlainObject(payload.meta) ? payload.meta : {}), queuedAt: new Date().toISOString() } });
  writeEventQueue({ owner, events });
}

/** Số sự kiện học tập đang chờ gửi (dùng cho kiểm thử/hiển thị). */
export function getQueuedEventCount() {
  return readEventQueue().events.length;
}

/**
 * Gửi lại các sự kiện đã ghi khi offline, theo đúng thứ tự. Dừng ở lỗi mạng đầu tiên và giữ phần còn lại.
 * Hàng đợi của tài khoản khác bị bỏ để không ghi nhầm XP sang người dùng hiện tại.
 */
export async function flushQueuedStudyEvents(owner = confirmedOwner) {
  if (!owner) return 0;
  const queue = readEventQueue();
  if (!queue.events.length) return 0;
  if (queue.owner !== owner) {
    writeEventQueue({ owner: null, events: [] });
    return 0;
  }
  let sent = 0;
  for (const event of queue.events) {
    if (signingOut || confirmedOwner !== owner) break;
    try {
      await pushStudyEvent(event, owner);
      sent += 1;
    } catch (error) {
      if (error?.code === 'network' || error?.code === 'timeout' || error?.status === 429 || error?.status >= 500) break;
      sent += 1; // Lỗi dữ liệu (400/401/409): bỏ sự kiện hỏng, không chặn cả hàng.
    }
  }
  const latest = readEventQueue();
  writeEventQueue({ owner, events: latest.owner === owner ? latest.events.slice(sent) : [] });
  return sent;
}

async function flushPendingSettings() {
  if (settingsInFlight) return settingsInFlight;
  const owner = confirmedOwner;
  settingsInFlight = (async () => {
    let latestSettings;
    while (canWriteCloud() && confirmedOwner === owner) {
      const queued = readPendingQueue();
      if (!isSettingsPending(queued)) break;
      let patch = queued.settingsPatch;
      if (queued.settingsDirty) {
        // Queues saved by older builds contain only a flag. Recover the persisted values.
        const local = await getSettings();
        const progress = readProgress().progress;
        if (!canWriteCloud() || confirmedOwner !== owner) break;
        patch = {
          activeCourseId: local.activeCourseId,
          recentCourseIds: local.recentCourseIds,
          geminiModel: local.geminiModel,
          themeMode: progress?.themeMode,
          colorTheme: progress?.colorTheme,
          ...patch,
        };
      }
      latestSettings = (await pushCloudSettings(patch, owner)).settings;
      if (!canWriteCloud() || confirmedOwner !== owner) break;
      const current = readPendingQueue();
      for (const [field, value] of Object.entries(queued.settingsPatch)) {
        if (JSON.stringify(current.settingsPatch[field]) === JSON.stringify(value)) delete current.settingsPatch[field];
      }
      current.settingsDirty = false;
      writePendingQueue(current);
    }
    return latestSettings;
  })();
  try {
    return await settingsInFlight;
  } finally {
    settingsInFlight = null;
  }
}

function emit() {
  const snapshot = getCloudState();
  for (const listener of [...listeners]) {
    try {
      listener(snapshot);
    } catch { /* bỏ qua lỗi listener */ }
  }
}

function setState(patch) {
  Object.assign(state, patch);
  emit();
}

export function getCloudState() {
  return {
    ...state,
    user: state.user ? { ...state.user } : null,
    serverInfo: state.serverInfo ? { ...state.serverInfo } : null,
  };
}

export function subscribeCloudState(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function refreshServerInfo(patch) {
  setState({ serverInfo: { ...(state.serverInfo || {}), ...patch } });
}

/** Khởi tạo trạng thái kết nối backend khi mở app. */
export async function initCloudSession({ onCloudDataApplied } = {}) {
  const revision = authRevision;
  const probe = await probeSession();
  if (revision !== authRevision || signingOut) return getCloudState();
  const pending = readPendingQueue();
  const pendingCount = pendingCountFor(pending);

  setState({
    initialized: true,
    serverAvailable: probe.serverAvailable,
    authenticated: probe.authenticated,
    user: probe.user,
    serverInfo: probe.server,
    pendingCount,
    syncState: !probe.serverAvailable ? 'local' : probe.authenticated ? 'idle' : 'local',
    lastError: '',
  });

  if (probe.serverAvailable && probe.authenticated) {
    await syncAllWithCloud({ onCloudDataApplied });
  }
  return getCloudState();
}

/**
 * Đồng bộ 2 chiều đầy đủ (bootstrap + gộp dữ liệu cục bộ/đám mây + đẩy hàng đợi).
 */
export async function syncAllWithCloud({ onCloudDataApplied } = {}) {
  if (signingOut || !state.authenticated || !state.serverAvailable) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setState({ syncState: 'offline' });
    return null;
  }
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    setState({ syncState: 'syncing', lastError: '' });
    try {
      // Resolve the server-side account before replaying any locally queued writes.
      const boot = await fetchSyncBootstrap();
      if (signingOut) return null;
      if (!boot.user?.id || boot.user.id !== state.user?.id) {
        throw new Error('Phiên tài khoản đã thay đổi. Hãy tải lại trang để tiếp tục đồng bộ.');
      }

      const previousOwnerId = readLocalValue(CLOUD_OWNER_KEY, null);
      const switchedAccount = Boolean(previousOwnerId && previousOwnerId !== boot.user.id);
      if (switchedAccount) {
        for (const timer of progressTimers.values()) clearTimeout(timer);
        progressTimers.clear();
        pendingProgress.clear();
        const oldLocalCourses = await getAllCourses();
        for (const item of oldLocalCourses) {
          if (item.id !== BUILT_IN_COURSE_ID && item.type !== 'built-in') {
            await deleteCourse(item.id);
          }
        }
        clearProgress();
        await clearAllProgress();
        await saveSettings({ geminiApiKey: null, activeCourseId: BUILT_IN_COURSE_ID, recentCourseIds: [] });
        writePendingQueue(emptyPendingQueue());
        writeEventQueue({ owner: null, events: [] });
      }
      if (signingOut) return null;
      writeLocalValueSafe(CLOUD_OWNER_KEY, boot.user.id);
      confirmedOwner = boot.user.id;

      // Gửi sự kiện học offline TRƯỚC khi đẩy tiến độ để máy chủ tính đúng trần XP đã xác thực.
      await flushQueuedStudyEvents(boot.user.id).catch(() => 0);
      if (signingOut) return null;

      const pending = readPendingQueue();
      const deletedIds = new Set(pending.deletedCourseIds);
      for (const deletedId of deletedIds) {
        if (signingOut) return null;
        try {
          await deleteCloudCourse(deletedId, boot.user.id);
        } catch (error) {
          if (error?.status !== 404) throw error;
        }
      }
      // Bootstrap predates the deletes. Do not pull a deleted course back into IndexedDB.
      boot.courses = (boot.courses || []).filter((course) => !deletedIds.has(course.id));
      boot.progressByCourse = Object.fromEntries(
        Object.entries(boot.progressByCourse || {}).filter(([id]) => !deletedIds.has(id)),
      );

      const cloudCourseMap = new Map((boot.courses || []).map((course) => [course.id, course]));

      // 3. Kéo khóa học từ server về IndexedDB nếu mới hơn hoặc chưa có ở máy này
      const localSummaries = await getAllCourses();
      const localMap = new Map(localSummaries.map((c) => [c.id, c]));

      for (const cloudCourse of boot.courses || []) {
        if (signingOut) return null;
        const localSummary = localMap.get(cloudCourse.id);
        const cloudUpdated = Date.parse(cloudCourse.updatedAt || '') || 0;
        const localUpdated = Date.parse(localSummary?.updatedAt || '') || 0;
        if (!localSummary || cloudUpdated > localUpdated) {
          await saveCourse({
            ...cloudCourse,
            chapters: Array.isArray(cloudCourse.chapters) ? cloudCourse.chapters : [],
          });
        }
      }

      // 4. Đẩy các khóa học tự tạo cục bộ chưa có trên server (hoặc mới hơn) lên server
      for (const localSummary of localSummaries) {
        if (signingOut) return null;
        if (localSummary.id === BUILT_IN_COURSE_ID || localSummary.type === 'built-in') continue;
        if (deletedIds.has(localSummary.id)) continue;
        const cloudCourse = cloudCourseMap.get(localSummary.id);
        const cloudUpdated = Date.parse(cloudCourse?.updatedAt || '') || 0;
        const localUpdated = Date.parse(localSummary.updatedAt || '') || 0;
        if (!cloudCourse || localUpdated > cloudUpdated || pending.courseIds.includes(localSummary.id)) {
          const fullLocal = await getCourse(localSummary.id);
          if (fullLocal) {
            await pushCloudCourse(fullLocal, boot.user.id);
            if (fullLocal.rawDocumentId) {
              const rawDoc = await getRawDocument(fullLocal.rawDocumentId);
              if (rawDoc) await pushCloudRawDocument(fullLocal.id, rawDoc, boot.user.id);
            }
          }
        }
      }

      // 5. Gộp tiến độ học tập cho khóa mặc định và mọi khóa tùy chỉnh
      const allCoursesNow = await getAllCourses();
      const allCourseIds = new Set([
        BUILT_IN_COURSE_ID,
        ...allCoursesNow.map((c) => c.id),
        ...Object.keys(boot.progressByCourse || {}),
      ]);

      const appliedProgressMap = {};
      for (const courseId of allCourseIds) {
        if (signingOut) return null;
        if (deletedIds.has(courseId)) continue;
        const cloudProg = boot.progressByCourse?.[courseId] || null;
        const localProg = switchedAccount
          ? null
          : (courseId === BUILT_IN_COURSE_ID
            ? (readProgress().progress || await getProgress(courseId))
            : await getProgress(courseId));

        if (!cloudProg && !localProg) continue;

        let merged = null;
        const localIsPristine = isPristineProgress(localProg);
        if (cloudProg && localProg) {
          merged = mergeLocalAndCloudProgress(localProg, cloudProg);
        } else if (cloudProg) {
          merged = { ...cloudProg };
        } else {
          merged = { ...localProg };
        }
        if (boot.user?.displayName && !merged.profile?.name) {
          merged.profile = {
            ...(merged.profile || {}),
            name: boot.user.displayName,
            headline: boot.user.headline || merged.profile?.headline,
            bio: boot.user.bio || merged.profile?.bio,
          };
        }
        if (!merged._savedAt) {
          merged._savedAt = merged._serverUpdatedAt || new Date().toISOString();
        }

        // Lưu bản đã gộp xuống thiết bị
        if (courseId === BUILT_IN_COURSE_ID) {
          writeProgress(merged, { notify: false, savedAt: merged._savedAt });
        }
        await saveProgress(courseId, merged);
        appliedProgressMap[courseId] = merged;

        // Chỉ đẩy ngược lên server nếu máy này có tiến độ thật mới hơn hoặc server chưa có
        const localXp = Number(localProg?.xp) || 0;
        const cloudXp = Number(cloudProg?.xp) || 0;
        const localAt = Date.parse(localProg?._savedAt || localProg?.updatedAt || '') || 0;
        const cloudAt = Date.parse(cloudProg?._savedAt || cloudProg?._serverUpdatedAt || '') || 0;
        const shouldPush = (!cloudProg && !localIsPristine)
          || (!localIsPristine && (localXp > cloudXp || localAt > cloudAt))
          || pending.progressIds.includes(courseId);
        if (shouldPush) {
          await pushCloudProgress(courseId, merged, { expectedUserId: boot.user.id });
        }
      }

      // 6. Replay changes made offline before applying server settings.
      boot.settings = await flushPendingSettings() || boot.settings;
      if (signingOut) return null;
      const localSettings = await getSettings();
      if (boot.settings) {
        const nextLocalSettings = {};
        if (boot.settings.geminiModel && boot.settings.geminiModel !== localSettings.geminiModel) {
          nextLocalSettings.geminiModel = boot.settings.geminiModel;
        }
        if (Object.keys(nextLocalSettings).length) {
          await saveSettings(nextLocalSettings);
        }
      }

      const currentPending = readPendingQueue();
      if (currentPending.workRevision === pending.workRevision) {
        currentPending.progressIds = [];
        currentPending.courseIds = [];
        currentPending.deletedCourseIds = [];
        writePendingQueue(currentPending);
      }
      if (signingOut) return null;

      const syncedAt = new Date().toISOString();
      setState({
        user: boot.user || state.user,
        serverInfo: {
          ...(state.serverInfo || {}),
          aiProxyAvailable: Boolean(boot.settings?.serverKeyAvailable || boot.settings?.geminiKeyConfigured),
          serverKeyAvailable: Boolean(boot.settings?.serverKeyAvailable),
          userKeyConfigured: Boolean(boot.settings?.geminiKeyConfigured),
          userKeyHint: boot.settings?.geminiKeyHint || '',
        },
        analytics: boot.analytics || null,
        syncState: 'synced',
        lastSyncedAt: syncedAt,
        lastError: '',
      });

      await onCloudDataApplied?.({
        user: boot.user,
        settings: boot.settings,
        progressByCourse: appliedProgressMap,
        courses: boot.courses || [],
        switchedAccount,
      });

      return boot;
    } catch (error) {
      if (signingOut) return null;
      const offline = error?.code === 'network' || (typeof navigator !== 'undefined' && navigator.onLine === false);
      setState({
        syncState: offline ? 'offline' : 'error',
        lastError: error?.message || 'Chưa đồng bộ được với máy chủ.',
      });
      return null;
    } finally {
      syncInFlight = null;
    }
  })();

  return syncInFlight;
}

export async function signInWithPassword(credentials, { onCloudDataApplied } = {}) {
  const res = await loginAccount(credentials);
  authRevision += 1;
  setState({
    initialized: true,
    serverAvailable: true,
    authenticated: true,
    user: res.user,
    syncState: 'syncing',
    lastError: '',
  });
  await syncAllWithCloud({ onCloudDataApplied });
  return res.user;
}

export async function signUpWithPassword(payload, { onCloudDataApplied } = {}) {
  const res = await registerAccount(payload);
  authRevision += 1;
  setState({
    initialized: true,
    serverAvailable: true,
    authenticated: true,
    user: res.user,
    syncState: 'syncing',
    lastError: '',
  });
  await syncAllWithCloud({ onCloudDataApplied });
  return res.user;
}

export async function signOutAccount({ wipeLocal = false } = {}) {
  await finishSignOut({ wipeLocal, endSession: () => logoutAccount(state.user?.id) });
}

/**
 * Đẩy nốt các tiến độ còn trong hàng debounce (ví dụ câu quiz vừa trả lời < 1.2s trước khi bấm
 * Đăng xuất) lên máy chủ khi phiên vẫn còn hiệu lực. Có timeout để đăng xuất không bị treo.
 */
async function flushPendingProgressBeforeSignOut() {
  if (!pendingProgress.size || !canWriteCloud()) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const owner = confirmedOwner;
  const jobs = [...pendingProgress.entries()].map(async ([courseId, item]) => {
    if (progressTimers.has(courseId)) clearTimeout(progressTimers.get(courseId));
    progressTimers.delete(courseId);
    if (item.owner !== owner) return;
    try {
      await pushCloudProgress(courseId, item.progress, { expectedUserId: owner });
      pendingProgress.delete(courseId);
      const q = readPendingQueue();
      if (q.workRevision === item.revision) {
        q.progressIds = q.progressIds.filter((id) => id !== courseId);
        writePendingQueue(q);
      }
    } catch { /* giữ trong hàng đợi, lần đăng nhập sau sẽ đồng bộ tiếp */ }
  });
  await Promise.race([
    Promise.allSettled(jobs),
    new Promise((resolve) => { setTimeout(resolve, SIGN_OUT_FLUSH_TIMEOUT_MS); }),
  ]);
}

async function finishSignOut({ wipeLocal, endSession }) {
  if (signingOut) throw new Error('Đang kết thúc phiên tài khoản. Vui lòng chờ.');
  if (!wipeLocal) await flushPendingProgressBeforeSignOut();
  signingOut = true;
  authRevision += 1;
  const hadCloudKey = Boolean(state.serverInfo?.userKeyConfigured);
  try {
    await endSession();
    await Promise.allSettled([syncInFlight, settingsInFlight]);
  } catch (error) {
    signingOut = false;
    throw error;
  }
  confirmedOwner = null;
  for (const timer of progressTimers.values()) clearTimeout(timer);
  progressTimers.clear();
  pendingProgress.clear();
  // Luôn xoá key thuần ở IndexedDB nếu key đã mã hoá trên cloud hoặc khi user yêu cầu xoá dữ liệu máy này
  if (hadCloudKey || wipeLocal) {
    await saveSettings({ geminiApiKey: null }).catch(() => {});
  }
  if (wipeLocal) {
    const localCourses = await getAllCourses().catch(() => []);
    for (const item of localCourses) {
      if (item.id !== BUILT_IN_COURSE_ID && item.type !== 'built-in') {
        await deleteCourse(item.id).catch(() => {});
      }
    }
    clearProgress();
    await clearAllProgress().catch(() => {});
    await saveSettings({ activeCourseId: BUILT_IN_COURSE_ID, recentCourseIds: [], geminiApiKey: null }).catch(() => {});
    removeLocalValue(CLOUD_OWNER_KEY);
    writePendingQueue(emptyPendingQueue());
    writeEventQueue({ owner: null, events: [] });
  }
  setState({
    authenticated: false,
    user: null,
    analytics: null,
    syncState: 'local',
    lastSyncedAt: null,
    lastError: '',
    serverInfo: state.serverInfo
      ? { ...state.serverInfo, userKeyConfigured: false, userKeyHint: '', aiProxyAvailable: Boolean(state.serverInfo.serverKeyAvailable) }
      : null,
  });
  signingOut = false;
}

export async function deleteUserAccount(password) {
  await finishSignOut({ wipeLocal: true, endSession: () => deleteAccountApi(password, state.user?.id) });
}

export async function syncProfileUpdate(updates) {
  if (!canWriteCloud()) return null;
  const owner = confirmedOwner;
  const payload = {};
  if (updates.name !== undefined) payload.displayName = updates.name;
  if (updates.displayName !== undefined) payload.displayName = updates.displayName;
  if (updates.headline !== undefined) payload.headline = updates.headline;
  if (updates.bio !== undefined) payload.bio = updates.bio;
  if (updates.showOnLeaderboard !== undefined) payload.showOnLeaderboard = updates.showOnLeaderboard;
  const res = await updateAccountProfile(payload, owner);
  if (res?.user && canWriteCloud() && confirmedOwner === owner) setState({ user: res.user });
  return res?.user || null;
}

/** Đẩy tiến độ học lên server theo cơ chế debounce + hàng đợi offline. */
export function queueProgressCloudSync(courseId, progress) {
  if (!canWriteCloud() || !courseId) return;
  const owner = confirmedOwner;
  const revision = markPending(courseId, 'progressIds');
  pendingProgress.set(courseId, { progress, owner, revision });
  if (progressTimers.has(courseId)) clearTimeout(progressTimers.get(courseId));

  const timer = setTimeout(async () => {
    progressTimers.delete(courseId);
    if (!canWriteCloud() || confirmedOwner !== owner) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setState({ syncState: 'offline' });
      return;
    }
    setState({ syncState: 'syncing', lastError: '' });
    try {
      await pushCloudProgress(courseId, progress, { expectedUserId: owner });
      if (pendingProgress.get(courseId)?.revision === revision) pendingProgress.delete(courseId);
      if (!canWriteCloud() || confirmedOwner !== owner) return;
      const q = readPendingQueue();
      if (q.workRevision === revision) {
        q.progressIds = q.progressIds.filter((id) => id !== courseId);
        writePendingQueue(q);
      }
      setState({ syncState: 'synced', lastSyncedAt: new Date().toISOString(), lastError: '' });
    } catch (error) {
      if (!canWriteCloud() || confirmedOwner !== owner) return;
      const offline = error?.code === 'network';
      setState({ syncState: offline ? 'offline' : 'error', lastError: error?.message || '' });
    }
  }, 1200);

  progressTimers.set(courseId, timer);
}

/** Đẩy 1 khóa học lên đám mây (non-blocking, có fallback hàng đợi). */
export async function syncCourseToCloud(course) {
  if (!canWriteCloud() || !course?.id || course.id === BUILT_IN_COURSE_ID || course.type === 'built-in') {
    return;
  }
  const owner = confirmedOwner;
  try {
    await pushCloudCourse(course, owner);
    if (canWriteCloud() && confirmedOwner === owner) setState({ syncState: 'synced', lastSyncedAt: new Date().toISOString() });
  } catch {
    if (canWriteCloud() && confirmedOwner === owner) markPending(course.id, 'courseIds');
  }
}

export async function syncCourseDeleteToCloud(courseId) {
  if (!canWriteCloud() || !courseId || courseId === BUILT_IN_COURSE_ID) return;
  const owner = confirmedOwner;
  try {
    await deleteCloudCourse(courseId, owner);
    if (canWriteCloud() && confirmedOwner === owner) setState({ syncState: 'synced', lastSyncedAt: new Date().toISOString() });
  } catch (error) {
    if (error?.status === 404) return;
    if (canWriteCloud() && confirmedOwner === owner) markPending(courseId, 'deletedCourseIds');
  }
}

export async function syncRawDocumentToCloud(courseId, document) {
  if (!canWriteCloud() || !courseId || !document) return;
  const owner = confirmedOwner;
  try {
    await pushCloudRawDocument(courseId, document, owner);
  } catch {
    if (canWriteCloud() && confirmedOwner === owner) markPending(courseId, 'courseIds');
  }
}

export async function syncSettingsToCloud(patch) {
  if (!canWriteCloud()) return;
  const queue = readPendingQueue();
  queue.settingsPatch = { ...queue.settingsPatch, ...patch };
  writePendingQueue(queue);
  try {
    await flushPendingSettings();
  } catch { /* The queued patch is retried after reconnect or manual sync. */ }
}

/** Ghi nhận sự kiện học tập lên server (không chặn UI). Mất mạng thì xếp hàng, có mạng gửi lại. */
export function trackStudyEvent(payload) {
  if (!canWriteCloud() || !isPlainObject(payload)) return;
  const owner = confirmedOwner;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    enqueueStudyEvent(payload, owner);
    return;
  }
  pushStudyEvent(payload, owner).catch((error) => {
    if (error?.code === 'network' || error?.code === 'timeout' || error?.status >= 500) enqueueStudyEvent(payload, owner);
  });
}
