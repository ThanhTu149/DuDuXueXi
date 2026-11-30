import { useEffect, useMemo, useRef, useState } from 'react';
import { ALL_GLOSSARY_ENTRIES, GLOSSARY, LESSON_TEXTS, QUIZZES } from '../data-loader.js';
import {
  EmptyState,
  FlashcardMode,
  GrammarCard,
  Icon,
  PhraseCard,
  ProgressBar,
  SpeakButton,
  WordCard,
} from '../components/StudyUi.jsx';
import { buildEntryPracticeQuestions } from '../lib/pedagogy.js';
import { LESSONS } from '../lib/progressState.js';
import { extractReadingLines, getLessonThumbnail, getSentencesByBai, normalizePinyin, normalizeText } from '../lib/studyHelpers.js';

function ReadingModeTab({ bai, onStartPlaylist }) {
  const [showPinyin, setShowPinyin] = useState(true);
  const [showVi, setShowVi] = useState(true);
  const entries = GLOSSARY[bai]?.entries || [];
  const examples = useMemo(() => getSentencesByBai(bai), [bai]);
  const lines = useMemo(
    () => extractReadingLines(LESSON_TEXTS[bai]).map((text, index) => {
      const match = examples.find((item) => normalizeText(text).includes(normalizeText(item.zh)));
      const words = entries.filter((entry) => entry.word_zh && text.includes(entry.word_zh));
      return {
        id: `${bai}-${index}`,
        index: index + 1,
        text,
        pinyin: match?.pinyin || words.map((entry) => `${entry.word_zh} ${entry.pinyin}`).join(' · '),
        vi: match?.vi || words.map((entry) => `${entry.word_zh}: ${entry.meaning_vi}`).join(' · '),
      };
    }),
    [bai, entries, examples],
  );
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/60 bg-surface px-4 py-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="filter-btn active">Hán</span>
          <button onClick={() => setShowPinyin((value) => !value)} className={`filter-btn ${showPinyin ? 'active' : ''}`}>Pinyin</button>
          <button onClick={() => setShowVi((value) => !value)} className={`filter-btn ${showVi ? 'active' : ''}`}>Tiếng Việt</button>
        </div>
        {lines.length > 0 && onStartPlaylist && (
          <button
            type="button"
            onClick={() => onStartPlaylist(lines.map((line) => ({ text: line.text, label: line.text, sublabel: line.vi })))}
            className="btn-soft rounded-full px-3.5 py-1.5 text-xs"
          >
            <Icon.Volume className="h-3.5 w-3.5" />Nghe bài khóa
          </button>
        )}
      </div>
      <div className="space-y-3">
        {lines.map((line) => (
          <article key={line.id} className="card">
            <div className="flex items-start gap-3">
              <span className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent-subtle text-xs font-bold text-accent tabular-nums">
                {String(line.index).padStart(2, '0')}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-hanzi text-xl font-medium leading-9 text-text-primary" lang="zh-Hans">{line.text}</p>
                {showPinyin && line.pinyin && <p className="pinyin-text mt-1.5 text-sm text-success" lang="zh-Latn">{line.pinyin}</p>}
                {showVi && line.vi && <p className="mt-1 text-sm text-accent-2">{line.vi}</p>}
              </div>
              <SpeakButton text={line.text} />
            </div>
          </article>
        ))}
      </div>
      {!lines.length && <EmptyState icon="文" title="Chưa nhận diện được bài khóa" text="Nội dung OCR chưa có phần 课文 rõ ràng." />}
    </div>
  );
}

export default function LearnScreen({
  bai,
  progress,
  unlockedBai,
  bookmarks,
  notes,
  onToggleBookmark,
  onSaveNote,
  onLessonRead,
  onStartQuiz,
  onStartCustomQuiz,
  onOpenEntry,
  onCharacter,
  onStartPlaylist,
  onChangeBai,
  wordOverrides,
  onEditWord,
  onEditGrammar,
  editorError,
}) {
  const [activeTab, setActiveTab] = useState('words');
  const [filterQuery, setFilterQuery] = useState('');
  const readSentinelRef = useRef(null);
  const lessonData = GLOSSARY[bai];

  useEffect(() => {
    setFilterQuery('');
  }, [bai, activeTab]);

  useEffect(() => {
    if (!lessonData || activeTab !== 'words' || !readSentinelRef.current) return undefined;
    const observer = new IntersectionObserver(([item]) => {
      if (item.isIntersecting) onLessonRead?.(bai);
    }, { threshold: 0.8 });
    observer.observe(readSentinelRef.current);
    return () => observer.disconnect();
  }, [lessonData, activeTab, bai, onLessonRead]);

  if (!lessonData) return null;

  const meta = lessonData.metadata || {};
  const lessonStat = progress?.baiProgress?.[bai] || {};
  const quizTotal = QUIZZES[bai]?.questions?.length || 0;
  const quizDone = Math.min(quizTotal, lessonStat.quizDone || 0);
  const lessonCompletion = lessonStat.completed ? 100 : quizTotal > 0 ? Math.round((quizDone / quizTotal) * 100) : 0;
  const nextLockedCount = Math.max(0, LESSONS.length - unlockedBai.length);
  const lessonThumb = getLessonThumbnail({
    id: bai,
    title_zh: meta.title_zh,
    title_vi: meta.title_vi,
  });

  const words = lessonData.entries.filter((e) => e.type === 'word').map((entry) => wordOverrides[entry.id] || entry);
  const grammar = lessonData.entries.filter((e) => e.type === 'grammar');
  const phrases = lessonData.entries.filter((e) => e.type === 'phrase');

  const tabs = [
    { id: 'words', label: 'Từ vựng', count: words.length },
    { id: 'grammar', label: 'Ngữ pháp', count: grammar.length },
    { id: 'phrases', label: 'Mẫu câu', count: phrases.length },
    { id: 'flashcards', label: 'Flashcard', count: words.length + grammar.length + phrases.length },
    { id: 'reading', label: 'Bài khóa' },
  ];

  const startVocabDrill = () => {
    const questions = buildEntryPracticeQuestions(words, { bai, limit: 20, types: ['word'] });
    if (questions.length) onStartCustomQuiz?.(`Từ vựng Bài ${bai}`, questions, bai);
  };

  const startGrammarDrill = () => {
    const questions = buildEntryPracticeQuestions(grammar, { bai, limit: 12, types: ['grammar'] });
    if (questions.length) onStartCustomQuiz?.(`Đặt câu ngữ pháp Bài ${bai}`, questions, bai);
  };

  const lessonTabs = (
    <div className="tabs-container scrollbar-thin mt-4 -mb-5" role="tablist" aria-label="Nội dung bài học">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={activeTab === tab.id}
          tabIndex={activeTab === tab.id ? 0 : -1}
          onClick={() => setActiveTab(tab.id)}
          onKeyDown={(event) => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const index = tabs.findIndex((item) => item.id === tab.id);
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
            setActiveTab(tabs[next].id);
            event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[next]?.focus();
          }}
          className={`tab ${activeTab === tab.id ? 'active' : ''}`}
        >
          {tab.label}{Number.isFinite(tab.count) && <span className="tab-count">{tab.count}</span>}
        </button>
      ))}
    </div>
  );

  const lessonHeader = (
    <section className="learn-toolbar rounded-3xl border border-border/60 bg-surface p-5 shadow-sm">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3.5 sm:gap-4">
          <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-2xl border border-border/50 bg-subtle shadow-xs sm:h-20 sm:w-28">
            <img
              src={lessonThumb.src}
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              className={`h-full w-full object-cover dark:brightness-[0.9] ${lessonThumb.cropClass}`}
            />
            <span className="absolute left-1.5 top-1.5 rounded-full bg-black/55 px-2 py-0.5 text-[10.5px] font-bold leading-tight text-white backdrop-blur-xs tabular-nums">
              {String(bai).padStart(2, '0')}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="lesson-select" className="sr-only">Chọn bài học</label>
              <select id="lesson-select" value={bai} onChange={(event) => onChangeBai(Number(event.target.value))} className="input lesson-select text-sm">
                {LESSONS.map((lesson) => <option key={lesson} value={lesson} disabled={!unlockedBai.includes(lesson)}>Bài {lesson}{unlockedBai.includes(lesson) ? '' : ' · khóa'}</option>)}
              </select>
              {quizTotal > 0 && <span className="rounded-full bg-bg-tertiary px-2.5 py-1 text-xs font-semibold text-text-secondary tabular">{quizDone}/{quizTotal} câu</span>}
              {lessonStat.completed && <span className="badge badge-success">Đã xong</span>}
              {!lessonStat.completed && nextLockedCount > 0 && <span className="hidden text-xs text-text-muted sm:inline">còn {nextLockedCount} bài đang khóa</span>}
            </div>
            <h2 className="mt-2 break-words font-hanzi text-[21px] font-semibold leading-snug text-text-primary sm:text-[23px]">{meta.title_zh || `Bài ${bai}`}</h2>
            {meta.title_vi && <p className="mt-0.5 text-sm text-text-muted">{meta.title_vi}</p>}
            {quizTotal > 0 && (
              <div className="mt-2 flex max-w-xs items-center gap-2.5">
                <ProgressBar value={lessonCompletion} label={`Tiến độ Bài ${bai}`} className="h-1.5 flex-1" />
                <span className="text-[11px] font-semibold text-text-muted tabular-nums">{lessonCompletion}%</span>
              </div>
            )}
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          <button onClick={() => onStartPlaylist(words.map((entry) => ({ text: entry.word_zh, label: entry.word_zh, sublabel: entry.meaning_vi })))} className="btn-secondary inline-flex flex-1 items-center justify-center gap-2 rounded-full px-4 sm:flex-none"><Icon.Volume className="h-4 w-4" />Playlist</button>
          <button onClick={() => onStartQuiz(bai)} className="btn-primary inline-flex flex-1 items-center justify-center gap-2 rounded-full px-5 sm:flex-none sm:px-6"><Icon.Play className="h-4 w-4" />Quiz</button>
        </div>
      </div>
      {lessonTabs}
    </section>
  );

  let currentEntries = words;
  if (activeTab === 'grammar') currentEntries = grammar;
  if (activeTab === 'phrases') currentEntries = phrases;

  const trimmedFilter = filterQuery.trim().toLowerCase();
  const normalizedFilter = normalizePinyin(trimmedFilter);
  const visibleEntries = trimmedFilter
    ? currentEntries.filter((entry) => {
      const haystacks = [
        entry.word_zh,
        entry.grammar_title_zh,
        entry.phrase_zh,
        entry.pinyin,
        entry.meaning_vi,
        entry.grammar_title_vi,
        entry.explanation_vi,
        entry.usage_note,
        entry.example_zh,
        entry.example_vi,
      ].filter(Boolean).join(' ').toLowerCase();
      return haystacks.includes(trimmedFilter) || (normalizedFilter && normalizePinyin(haystacks).includes(normalizedFilter));
    })
    : currentEntries;

  if (activeTab === 'reading') {
    return <div className="mx-auto max-w-3xl pb-24">{lessonHeader}<div className="mt-5"><ReadingModeTab bai={bai} onStartPlaylist={onStartPlaylist} /></div></div>;
  }

  if (activeTab === 'flashcards') {
    return (
      <div className="mx-auto max-w-3xl pb-24">
        {lessonHeader}
        <div className="mt-6">
          <FlashcardMode entries={[...words, ...grammar, ...phrases]} title={`Bài ${bai}`} />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl pb-24">
      {lessonHeader}
      <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Icon.Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <input
            type="search"
            value={filterQuery}
            onChange={(event) => setFilterQuery(event.target.value)}
            placeholder={`Lọc nhanh trong Bài ${bai} (chữ Hán, pinyin, nghĩa)...`}
            aria-label={`Lọc nội dung Bài ${bai}`}
            className="h-10 w-full rounded-full border border-border/60 bg-surface pl-9 pr-4 text-xs text-text-primary shadow-2xs outline-none transition-[border-color,box-shadow] duration-200 focus:border-accent focus:ring-2 focus:ring-accent-subtle"
          />
        </div>
        {activeTab === 'words' && words.length >= 4 && onStartCustomQuiz && (
          <button type="button" onClick={startVocabDrill} className="btn-soft shrink-0 rounded-full px-4 py-2 text-xs">
            <Icon.Zap className="h-3.5 w-3.5" />Luyện nhanh {Math.min(20, words.length)} từ
          </button>
        )}
        {activeTab === 'grammar' && grammar.length > 0 && onStartCustomQuiz && (
          <button type="button" onClick={startGrammarDrill} className="btn-soft shrink-0 rounded-full px-4 py-2 text-xs">
            <Icon.Pen className="h-3.5 w-3.5" />Luyện đặt câu ngữ pháp
          </button>
        )}
      </div>
      {editorError && <p role="alert" className="mt-4 rounded-2xl bg-error-subtle p-3.5 text-sm text-error">{editorError}</p>}
      <div className="mt-5 space-y-4">
        {visibleEntries.map((entry) => entry.type === 'word'
          ? <WordCard key={entry.id} entry={entry} onRelated={(id) => onOpenEntry(ALL_GLOSSARY_ENTRIES.find((item) => item.id === id))} bookmarks={bookmarks} onToggleBookmark={onToggleBookmark} notes={notes} onSaveNote={onSaveNote} onCharacter={onCharacter} onEdit={onEditWord} />
          : entry.type === 'grammar'
            ? (
              <div key={entry.id}>
                <GrammarCard entry={entry} onRelated={(id) => onOpenEntry(ALL_GLOSSARY_ENTRIES.find((item) => item.id === id))} bookmarks={bookmarks} onToggleBookmark={onToggleBookmark} notes={notes} onSaveNote={onSaveNote} onCharacter={onCharacter} />
                {onEditGrammar && <button onClick={() => onEditGrammar(entry)} className="mt-1.5 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-accent hover:bg-accent-subtle">Sửa ngữ pháp</button>}
              </div>
            )
            : <PhraseCard key={entry.id} entry={entry} onRelated={(id) => onOpenEntry(ALL_GLOSSARY_ENTRIES.find((item) => item.id === id))} bookmarks={bookmarks} onToggleBookmark={onToggleBookmark} notes={notes} onSaveNote={onSaveNote} onCharacter={onCharacter} />)}
      </div>
      {trimmedFilter && !visibleEntries.length && (
        <EmptyState icon="寻" title="Không tìm thấy mục khớp" text={`Không có mục nào trong Bài ${bai} khớp với "${filterQuery}".`} />
      )}
      {activeTab === 'words' && <div ref={readSentinelRef} className="h-1" aria-hidden="true" />}
    </div>
  );
}
