import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DEFAULT_DAILY_NEW_CARDS,
  LEECH_THRESHOLD,
  calculateNextReview,
  createSrsEntry,
  evaluateLessonMastery,
  getDueEntries,
  gradeDictation,
  gradeTyping,
  unsuspendSrsEntry,
  buildEntryPracticeQuestions,
  prepareQuizQuestions,
  recordLessonRunAnswer,
} from '../src/lib/pedagogy.js';
import { BOSS_XP_DAILY_LIMIT, claimDailyXp, countXpClaims, isXpClaimed } from '../src/lib/progressState.js';

const bai01Quiz = JSON.parse(readFileSync(new URL('../data/quiz_bai01.json', import.meta.url), 'utf8'));
const findQ = (id) => bai01Quiz.questions.find((q) => q.id === id);

test('gradeTyping: translation_zh_to_vi accepts valid paraphrases and rejects wrong/Chinese answers', () => {
  const q = findQ('quiz_bai01_026');
  assert.ok(q);

  assert.equal(gradeTyping(q.sample_answer, q).score, 100);

  const p1 = gradeTyping('Mùa hè năm nay tôi vẫn chơi ở đó hơn một tháng', q);
  assert.ok(p1.score >= 70, `Expected paraphrase 1 >= 70, got ${p1.score}`);

  const p2 = gradeTyping('Hè năm nay tôi còn ở đấy chơi hơn một tháng', q);
  assert.ok(p2.score >= 70, `Expected paraphrase 2 >= 70, got ${p2.score}`);

  const wrongVi = gradeTyping('Hôm nay trời mưa to lắm', q);
  assert.ok(wrongVi.score < 40, `Expected unrelated VI < 40, got ${wrongVi.score}`);

  const zhCopy = gradeTyping('今年暑假我还在那儿玩了一个多月呢。', q);
  assert.equal(zhCopy.score, 0);
});

test('gradeTyping: translation_vi_to_zh catches word-order violations and accepts minor omissions', () => {
  const q = findQ('quiz_bai01_022');
  assert.ok(q);

  assert.equal(gradeTyping(q.sample_answer, q).score, 100);

  const badOrder = gradeTyping('上海变得比过去漂亮。', q);
  assert.ok(badOrder.score < 70, `Expected bad order < 70, got ${badOrder.score}`);
  assert.equal(badOrder.orderIssue, true);

  const minorOmit = gradeTyping('上海比过去变得漂亮了。', q);
  assert.ok(minorOmit.score >= 70, `Expected valid minor omission >= 70, got ${minorOmit.score}`);
});

test('gradeTyping: sentence_reorder enforces sequential chunk ordering', () => {
  const q = findQ('quiz_bai01_030');
  assert.ok(q);

  assert.equal(gradeTyping(q.sample_answer, q).score, 100);

  const shuffled = gradeTyping('吗比北京上海冬天暖和一点儿', q);
  assert.ok(shuffled.score < 50, `Expected shuffled < 50, got ${shuffled.score}`);
  assert.equal(shuffled.orderIssue, true);
});

test('gradeTyping: typing_zh_from_pinyin requires exact match for short targets', () => {
  const q = findQ('quiz_bai01_028');
  assert.ok(q);

  assert.equal(gradeTyping('暖和', q).score, 100);
  const halfWrong = gradeTyping('暖天', q);
  assert.ok(halfWrong.score < 50, `Expected half-wrong < 50, got ${halfWrong.score}`);
});

test('SM-2 calculateNextReview scales intervals by ease factor and suspends leeches', () => {
  const today = '2026-11-25';
  let card = createSrsEntry(today);

  card = calculateNextReview(card, 'good', { today });
  assert.equal(card.interval, 1);
  card = calculateNextReview(card, 'good', { today });
  assert.equal(card.interval, 6);
  card = calculateNextReview(card, 'good', { today });
  assert.equal(card.interval, 15);
  card = calculateNextReview(card, 'good', { today });
  assert.equal(card.interval, 38);

  // Higher EF yields longer interval than lower EF at repetition 3
  let easyCard = createSrsEntry(today);
  easyCard = calculateNextReview(easyCard, 'easy', { today });
  easyCard = calculateNextReview(easyCard, 'easy', { today });
  easyCard = calculateNextReview(easyCard, 'easy', { today });

  let hardCard = createSrsEntry(today);
  hardCard = calculateNextReview(hardCard, 'good', { today });
  hardCard = calculateNextReview(hardCard, 'hard', { today });
  hardCard = calculateNextReview(hardCard, 'good', { today });
  assert.ok(easyCard.interval > hardCard.interval);

  // Leech suspension after 8 lapses + unsuspend restore
  let leech = createSrsEntry(today);
  for (let i = 0; i < LEECH_THRESHOLD - 1; i += 1) {
    leech = calculateNextReview(leech, 'forgot', { today });
    assert.equal(leech.suspended, false);
  }
  leech = calculateNextReview(leech, 'forgot', { today });
  assert.equal(leech.lapses, LEECH_THRESHOLD);
  assert.equal(leech.suspended, true);

  const restored = unsuspendSrsEntry(leech, today);
  assert.equal(restored.suspended, false);
  assert.equal(restored.lapses, 0);
  assert.equal(restored.nextReview, today);
});

test('getDueEntries enforces daily new-card cap and excludes suspended leeches', () => {
  const today = '2026-11-25';
  const entries = [];
  const srs = {};

  for (let i = 1; i <= 25; i += 1) {
    const id = `new_${i}`;
    entries.push({ id, type: 'word', word_zh: `词${i}` });
    srs[id] = createSrsEntry(today);
  }
  // 2 due review cards + 1 suspended leech
  entries.push({ id: 'rev_1', type: 'grammar', grammar_title_zh: '比' });
  srs.rev_1 = { ...createSrsEntry('2026-11-20'), lastReview: '2026-11-20', firstReviewDate: '2026-11-20', nextReview: today };

  entries.push({ id: 'leech_1', type: 'phrase', phrase_zh: '一点儿' });
  srs.leech_1 = { ...createSrsEntry('2026-11-20'), lapses: LEECH_THRESHOLD, suspended: true, nextReview: today };

  const due = getDueEntries(srs, entries, { today, newCardLimit: DEFAULT_DAILY_NEW_CARDS });
  assert.equal(due.some((d) => d.id === 'leech_1'), false);
  assert.equal(due.some((d) => d.id === 'rev_1'), true);
  assert.equal(due.filter((d) => d.id.startsWith('new_')).length, DEFAULT_DAILY_NEW_CARDS);
});

test('evaluateLessonMastery only unlocks after a completed run reaches >= 80%', () => {
  const ids = Array.from({ length: 30 }, (_, i) => i);
  // Legacy-style progress (all questions eventually correct by retrying) no longer unlocks on its own.
  assert.equal(evaluateLessonMastery({ attemptedIds: ids, correctIds: ids }, 30).passed, false);
  assert.equal(evaluateLessonMastery({ attemptedIds: ids, correctIds: ids, bestRunPercent: 77 }, 30).passed, false);
  assert.equal(evaluateLessonMastery({ attemptedIds: ids, correctIds: [], bestRunPercent: 80 }, 30).passed, true);
  assert.equal(evaluateLessonMastery({ bestRunPercent: 95 }, 0).passed, false);
});

test('recordLessonRunAnswer counts only the first answer per question within a run', () => {
  let lesson = {};
  // Wrong first, then retry correct: still counts as wrong for this run.
  lesson = recordLessonRunAnswer(lesson, 'q1', false, 5).lesson;
  const retry = recordLessonRunAnswer(lesson, 'q1', true, 5);
  assert.equal(retry.counted, false);
  lesson = retry.lesson;
  for (const id of ['q2', 'q3', 'q4']) lesson = recordLessonRunAnswer(lesson, id, true, 5).lesson;
  const last = recordLessonRunAnswer(lesson, 'q5', true, 5);
  assert.equal(last.runCompleted, true);
  assert.equal(last.runPercent, 80);
  assert.equal(last.passed, true);
  assert.equal(last.lesson.bestRunPercent, 80);
  assert.equal(last.lesson.runsCompleted, 1);
  assert.deepEqual(last.lesson.run, { answeredIds: [], correctIds: [] }, 'A completed run starts a fresh run');

  // A worse second run never lowers the best score.
  let second = last.lesson;
  for (const id of ['q1', 'q2', 'q3', 'q4']) second = recordLessonRunAnswer(second, id, false, 5).lesson;
  const end = recordLessonRunAnswer(second, 'q5', false, 5);
  assert.equal(end.runPercent, 0);
  assert.equal(end.passed, false);
  assert.equal(end.lesson.bestRunPercent, 80);
  assert.equal(end.lesson.lastRunPercent, 0);
  assert.equal(end.lesson.runsCompleted, 2);

  // Brute-force retrying wrong answers inside one run cannot reach the threshold.
  let brute = {};
  for (const id of ['a', 'b', 'c']) brute = recordLessonRunAnswer(brute, id, false, 4).lesson;
  for (let i = 0; i < 5; i += 1) brute = recordLessonRunAnswer(brute, 'a', true, 4).lesson;
  const bruteEnd = recordLessonRunAnswer(brute, 'd', true, 4);
  assert.equal(bruteEnd.runPercent, 25);
  assert.equal(bruteEnd.passed, false);
});

test('prepareQuizQuestions shuffles option positions but keeps option ids for grading', () => {
  const questions = bai01Quiz.questions.filter((q) => Array.isArray(q.options) && q.options.length === 4);
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const prepared = prepareQuizQuestions(questions, { random });
  assert.equal(prepared.length, questions.length);
  assert.notDeepEqual(prepared.map((q) => q.id), questions.map((q) => q.id), 'Question order should be shuffled');
  let moved = 0;
  for (const q of prepared) {
    const original = questions.find((item) => item.id === q.id);
    assert.deepEqual([...q.options].map((o) => o.id).sort(), original.options.map((o) => o.id).sort());
    assert.equal(q.correct_option, original.correct_option);
    assert.ok(q.options.some((o) => o.id === q.correct_option));
    if (q.options.findIndex((o) => o.id === q.correct_option) !== original.options.findIndex((o) => o.id === original.correct_option)) moved += 1;
  }
  assert.ok(moved > questions.length / 2, `Correct answer position should change for most questions (moved ${moved}/${questions.length})`);
  assert.equal(questions[0].options[0].id, 'A', 'Source data must not be mutated');
});

test('daily XP claims stop repeat-answer and boss farming', () => {
  const progress = {};
  assert.equal(claimDailyXp(progress, 'q:1', '2026-12-08'), true);
  assert.equal(claimDailyXp(progress, 'q:1', '2026-12-08'), false);
  assert.equal(isXpClaimed(progress, 'q:1', '2026-12-08'), true);
  assert.equal(isXpClaimed(progress, 'q:1', '2026-12-09'), false, 'Claims reset on a new day');
  assert.equal(claimDailyXp(progress, 'q:1', '2026-12-09'), true);
  assert.deepEqual(progress.xpClaims, { date: '2026-12-09', keys: ['q:1'] }, 'Old days are dropped to keep progress small');
  for (let i = 1; i <= BOSS_XP_DAILY_LIMIT; i += 1) claimDailyXp(progress, `boss:${i}`, '2026-12-09');
  assert.equal(countXpClaims(progress, 'boss:', '2026-12-09'), BOSS_XP_DAILY_LIMIT);
});

test('gradeDictation rejects single-char error on <= 10-char sentences and returns char diff', () => {
  const wrong = gradeDictation('我的护照你找到了设有', '我的护照你找到了没有');
  assert.equal(wrong.isCorrect, false);
  const flagged = wrong.diff.find((d) => d.status === 'wrong');
  assert.ok(flagged);
  assert.equal(flagged.char, '设');
  assert.equal(flagged.expected, '没');

  const exact = gradeDictation('我的护照你找到了没有？', '我的护照你找到了没有');
  assert.equal(exact.isCorrect, true);
  assert.equal(exact.score, 100);
});

test('buildEntryPracticeQuestions generates MCQ and grammar production drills covering entries', () => {
  const sampleEntries = [
    { id: 'w1', bai: 1, type: 'word', word_zh: '变化', pinyin: 'biànhuà', meaning_vi: 'thay đổi' },
    { id: 'w2', bai: 1, type: 'word', word_zh: '暑假', pinyin: 'shǔjià', meaning_vi: 'kỳ nghỉ hè' },
    { id: 'w3', bai: 1, type: 'word', word_zh: '城市', pinyin: 'chéngshì', meaning_vi: 'thành phố' },
    { id: 'w4', bai: 1, type: 'word', word_zh: '建筑', pinyin: 'jiànzhù', meaning_vi: 'kiến trúc' },
    {
      id: 'g1',
      bai: 1,
      type: 'grammar',
      grammar_title_zh: 'A 比 B + 形容词',
      grammar_title_vi: 'Câu so sánh hơn',
      structure: 'A + 比 + B + Tính từ',
      examples: [{ zh: '北京比上海大。', pinyin: 'Běijīng bǐ Shànghǎi dà.', vi: 'Bắc Kinh lớn hơn Thượng Hải.' }],
    },
  ];
  const wordQs = buildEntryPracticeQuestions(sampleEntries, { bai: 1, types: ['word'], limit: 10 });
  assert.equal(wordQs.length, 4);
  assert.equal(wordQs[0].type, 'mcq_meaning_zh_to_vi');
  assert.equal(wordQs[0].options.length, 4);

  // Distractors must vary between questions (previously every question reused the same 3 words).
  const bigPool = Array.from({ length: 12 }, (_, i) => ({ id: `w${String(i).padStart(2, '0')}`, bai: 1, type: 'word', word_zh: `字${i}`, pinyin: `zi${i}`, meaning_vi: `nghĩa ${i}` }));
  const variedQs = buildEntryPracticeQuestions(bigPool, { bai: 1, types: ['word'], limit: 20 });
  const distractorSets = new Set(variedQs.map((q) => q.options.filter((o) => o.id !== q.correct_option).map((o) => o.text).sort().join('|')));
  assert.ok(distractorSets.size >= variedQs.length - 2, `Distractor sets should differ per question (got ${distractorSets.size}/${variedQs.length})`);

  const grammarQs = buildEntryPracticeQuestions(sampleEntries, { bai: 1, types: ['grammar'], limit: 10 });
  assert.equal(grammarQs.length, 1);
  assert.equal(grammarQs[0].type, 'translation_vi_to_zh');
  assert.equal(gradeTyping('北京比上海大。', grammarQs[0]).score, 100);
});
