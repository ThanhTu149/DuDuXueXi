import { useEffect, useRef, useState } from 'react';
import { ALL_GLOSSARY_ENTRIES } from '../data-loader.js';
import { Confetti, Icon, SpeakButton, StatBox, VirtualKeyboard } from '../components/StudyUi.jsx';
import { gradeTyping, optionLabel, prepareQuizQuestions } from '../lib/pedagogy.js';
import { questionIsMcq } from '../lib/progressState.js';
import { TYPE_LABELS, entryTitle } from '../lib/studyHelpers.js';
import { sounds } from '../lib/theme.js';

export function QuestionPrompt({ question }) {
  if (!question) return null;
  const sourceVi = question.source_sentence_vi || question.sentence_vi || question.prompt_sentence_vi;
  const sourceZh = question.source_sentence_zh || question.sentence_zh || question.prompt_sentence_zh;
  const promptError = question.type === 'translation_vi_to_zh' && !sourceVi ? 'Câu hỏi này đang thiếu câu nguồn tiếng Việt.'
    : question.type === 'translation_zh_to_vi' && !sourceZh ? 'Câu hỏi này đang thiếu câu nguồn tiếng Trung.'
      : question.type === 'typing_zh_from_pinyin' && (!question.pinyin || !question.meaning_vi) ? 'Câu hỏi này đang thiếu pinyin hoặc nghĩa tiếng Việt.'
        : question.type === 'sentence_reorder' && !question.shuffled_parts?.length ? 'Câu hỏi này đang thiếu các phần câu cần sắp xếp.' : '';
  return (
    <div className="mb-6 text-center">
      <span className="mb-3 inline-block rounded-full bg-accent-subtle px-3 py-1 text-xs font-bold uppercase tracking-wider text-accent">
        {TYPE_LABELS[question.type] || question.type}
      </span>
      <p className="text-xl font-bold leading-snug text-text-primary sm:text-2xl">{question.question_vi || question.question_zh}</p>
      {sourceVi && (
        <div className="mx-auto mt-5 max-w-2xl rounded-2xl border border-accent/25 bg-accent-subtle/80 px-5 py-4 shadow-2xs" aria-label="Câu tiếng Việt cần dịch">
          <p className="text-lg font-semibold leading-8 text-text-primary">{sourceVi}</p>
        </div>
      )}
      {sourceZh && (
        <div className="mx-auto mt-5 max-w-2xl rounded-2xl border border-accent-2/25 bg-accent-2-subtle/80 px-5 py-4 shadow-2xs" aria-label="Câu tiếng Trung cần dịch">
          <div className="flex items-center justify-center gap-3">
            <p className="font-hanzi text-xl font-semibold leading-8 text-text-primary" lang="zh-Hans">{sourceZh}</p>
            <SpeakButton text={sourceZh} className="bg-surface/85" />
          </div>
          {question.source_sentence_pinyin && <p className="pinyin-text mt-1.5 text-sm text-text-muted">{question.source_sentence_pinyin}</p>}
        </div>
      )}
      {question.type === 'typing_zh_from_pinyin' && (
        <div className="mx-auto mt-5 grid max-w-xl gap-3 rounded-2xl border border-border/60 bg-bg-tertiary/70 p-4 text-left sm:grid-cols-2">
          <p><span className="block text-xs font-bold uppercase tracking-wider text-text-muted">Pinyin</span><span className="pinyin-text mt-1 block text-lg font-semibold text-accent">{question.pinyin || 'Chưa có dữ liệu'}</span></p>
          <p><span className="block text-xs font-bold uppercase tracking-wider text-text-muted">Nghĩa tiếng Việt</span><span className="mt-1 block font-semibold">{question.meaning_vi || 'Chưa có dữ liệu'}</span></p>
        </div>
      )}
      {question.type === 'sentence_reorder' && (
        <div className="mx-auto mt-5 flex max-w-2xl flex-wrap justify-center gap-2" aria-label="Các phần câu cần sắp xếp">
          {(question.shuffled_parts || []).map((part, index) => <span key={`${part}-${index}`} className="rounded-xl border border-border/80 bg-bg-secondary px-3.5 py-2 font-hanzi text-lg font-semibold shadow-2xs">{part}</span>)}
        </div>
      )}
      {promptError && <p role="alert" className="mx-auto mt-5 max-w-2xl rounded-2xl border border-error bg-error-subtle p-4 text-sm font-semibold text-error">{promptError} Hãy sửa câu hỏi trước khi tiếp tục.</p>}
    </div>
  );
}

export function McqOptions({ question, selected, result, onSelect }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {question.options?.map((opt, optIndex) => {
        const isSelected = selected === opt.id;
        const isCorrectOption = opt.id === question.correct_option;

        let stateClass = 'border-border/70 bg-bg-secondary hover:border-border-strong hover:bg-bg-tertiary/70 hover:-translate-y-0.5 hover:shadow-xs';
        let animClass = '';
        if (result) {
          if (isCorrectOption) { stateClass = 'border-success bg-success-subtle text-success '; animClass = 'animate-correct-pulse'; }
          else if (isSelected) { stateClass = 'border-error bg-error-subtle text-error '; animClass = 'animate-shake'; }
          else stateClass = 'border-border/50 bg-bg-secondary opacity-50';
        } else if (isSelected) {
          stateClass = 'border-accent bg-accent-subtle text-accent shadow-xs';
        }

        return (
          <button
            key={opt.id}
            onClick={() => onSelect(opt.id)}
            disabled={!!result}
            className={`flex items-center gap-3 rounded-2xl border p-4 text-left font-bold transition-[transform,box-shadow,border-color,background-color,color] duration-200 ease-out ${stateClass} ${animClass}`}
          >
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl border font-bold ${result ? (isCorrectOption ? 'border-success bg-success text-white' : isSelected ? 'border-error bg-error text-white' : 'border-border bg-bg-tertiary') : (isSelected ? 'border-accent bg-accent text-white dark:border-white' : 'border-border bg-bg-tertiary')}`}>
              {optionLabel(optIndex)}
            </span>
            <span className="min-w-0 flex-1">{opt.text}</span>
            {!result && optIndex < 4 && (
              <kbd className="hidden rounded-md border border-border/70 bg-bg-tertiary/60 px-1.5 py-0.5 text-[10px] font-semibold text-text-muted sm:inline-block">{optIndex + 1}</kbd>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function TypingInput({ question, value, onChange, onCheck, result }) {
  const textareaRef = useRef(null);
  const useKeyboard = ['translation_vi_to_zh', 'typing_zh_from_pinyin'].includes(question.type);
  const placeholder = question.type === 'translation_zh_to_vi' ? 'Gõ câu tiếng Việt...' : question.type === 'sentence_reorder' ? 'Gõ câu theo đúng thứ tự...' : 'Gõ chữ Hán...';
  const promptMissing = question.type === 'translation_vi_to_zh' ? !(question.source_sentence_vi || question.sentence_vi || question.prompt_sentence_vi)
    : question.type === 'translation_zh_to_vi' ? !(question.source_sentence_zh || question.sentence_zh || question.prompt_sentence_zh)
      : question.type === 'typing_zh_from_pinyin' ? !question.pinyin || !question.meaning_vi
        : question.type === 'sentence_reorder' ? !question.shuffled_parts?.length : false;
  return (
    <div>
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={!!result}
        placeholder={placeholder}
        className={`w-full min-h-[120px] resize-none rounded-2xl border p-4 font-bold outline-none transition-[border-color,box-shadow,background-color] duration-200 ${result ? (result.isCorrect ? 'border-success bg-success-subtle text-success' : 'border-error bg-error-subtle text-error') : 'border-border/80 bg-bg-secondary focus:border-accent focus:ring-2 focus:ring-accent-subtle'}`}
      />
      {!result && useKeyboard && <VirtualKeyboard textareaRef={textareaRef} value={value} onChange={onChange} />}
      {!result && (
        <button onClick={onCheck} disabled={!value.trim() || promptMissing} className="btn-primary mt-4 w-full rounded-full py-3 disabled:cursor-not-allowed disabled:opacity-40">Kiểm tra</button>
      )}
    </div>
  );
}

export function FeedbackPanel({ question, result, onNext, onOpenEntry, onEditQuestion, nextLabel, xpGained }) {
  const isCorrect = result.isCorrect;
  const explanation = typeof question.explanation === 'string' ? question.explanation : question.explanation?.why_correct;
  const [showXp, setShowXp] = useState(false);
  useEffect(() => {
    if (xpGained && isCorrect) {
      setShowXp(true);
      const t = setTimeout(() => setShowXp(false), 1000);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [xpGained, isCorrect]);
  return (
    <div className={`animate-fade-slide mt-6 rounded-2xl border p-5 ${isCorrect ? 'border-success/50 bg-success-subtle' : 'border-error/50 bg-error-subtle'}`}>
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            <img
              src={isCorrect ? '/images/widgets/panda-thumbsup-win.jpg' : '/images/widgets/panda-cheer-jiayou.jpg'}
              alt={isCorrect ? 'Gấu trúc tán thưởng' : 'Gấu trúc cổ vũ'}
              className="h-10 w-10 shrink-0 rounded-xl border border-border/60 object-cover shadow-xs"
            />
            <h3 role="status" aria-live="polite" className={`font-brand text-xl font-extrabold ${isCorrect ? 'text-success' : 'text-error'}`}>
              {isCorrect ? 'Chính xác!' : 'Chưa chính xác'}
              {!questionIsMcq(question) && <span className="ml-2 text-base">· {result.score}/100</span>}
            </h3>
            {showXp && xpGained && (
              <span className="relative inline-block" aria-hidden="true">
                <span className="animate-xp-float absolute -top-1 left-0 text-sm font-bold text-warning">+{xpGained} XP</span>
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-text-secondary">
            {isCorrect ? 'Trúc: Làm tốt lắm, giữ nhịp này nhé!' : 'Băng: Không sao, xem lại một chút rồi mình làm tiếp.'}
          </p>

          {!isCorrect && (
            <div className="mt-3">
              {!questionIsMcq(question) && result.orderIssue && (
                <p className="mb-1.5 text-xs font-semibold text-warning">Lưu ý: Trật tự từ chưa đúng cấu trúc câu.</p>
              )}
              {!questionIsMcq(question) && result.missingKeywords?.length > 0 && (
                <p className="mb-2 text-xs text-text-secondary">
                  <strong>Ý chính còn thiếu:</strong> {result.missingKeywords.join(' · ')}
                </p>
              )}
              <p className="text-sm font-bold text-text-muted">Đáp án đúng:</p>
              <p className="mt-1 text-lg font-bold text-text-primary" lang={question.type === 'translation_zh_to_vi' ? undefined : 'zh-Hans'}>
                {question.options?.find((o) => o.id === question.correct_option)?.text || question.sample_answer}
              </p>
            </div>
          )}

          {explanation && <p className="mt-3 text-sm font-medium text-text-primary">{explanation}</p>}
          {(question.explanation?.keyword_tip || question.explanation?.common_mistakes?.length || question.explanation?.why_others_wrong || question.related_glossary?.length) && (
            <details className="mt-3 text-sm text-text-secondary">
              <summary className="cursor-pointer font-semibold text-accent">Xem giải thích chi tiết</summary>
              {question.explanation?.keyword_tip && <p className="mt-2"><strong>Ghi nhớ:</strong> {question.explanation.keyword_tip}</p>}
              {question.explanation?.common_mistakes?.map((mistake, index) => <p key={index} className="mt-1">{mistake}</p>)}
              {Object.entries(question.explanation?.why_others_wrong || {}).map(([option, reason]) => {
                const optIdx = question.options?.findIndex((o) => o.id === option) ?? -1;
                const label = optIdx >= 0 ? `${optionLabel(optIdx)} (${question.options[optIdx].text})` : option;
                return <p key={option} className="mt-1"><strong>{label}:</strong> {reason}</p>;
              })}
              {question.related_glossary?.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {question.related_glossary.map((id) => {
                    const entry = ALL_GLOSSARY_ENTRIES.find((item) => item.id === id);
                    return entry ? <button key={id} onClick={() => onOpenEntry?.(entry)} className="rounded-full border border-border/60 bg-bg-secondary px-2.5 py-1 text-xs font-bold text-accent">{entryTitle(entry)}</button> : null;
                  })}
                </div>
              )}
            </details>
          )}
        </div>

        <div className="flex shrink-0 gap-2">
          {onEditQuestion && !String(question.id || '').startsWith('gen-') && (
            <button onClick={() => onEditQuestion(question)} className="btn-secondary rounded-full">Sửa câu hỏi</button>
          )}
          <button onClick={onNext} className={`rounded-full px-6 py-3 font-bold text-white transition-[transform,background-color] duration-200 hover:-translate-y-0.5 active:translate-y-0 ${isCorrect ? 'bg-success hover:bg-success/90' : 'bg-error hover:bg-error/90'}`}>
            {nextLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function QuizScreen({ session, progress, onAnswer, onFinish, onExit, onOpenEntry, onEditQuestion, onPracticeWrong }) {
  const [questions, setQuestions] = useState(() => session.questions);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState('');
  const [userInput, setUserInput] = useState('');
  const [result, setResult] = useState(null);
  const [summary, setSummary] = useState([]);

  const question = questions[index];
  const accuracy = progress.accuracy.total ? Math.round((progress.accuracy.correct / progress.accuracy.total) * 100) : 0;
  const combo = Number(progress.correctStreak) || 0;

  const submit = (answer, grading) => {
    const isCorrect = questionIsMcq(question) ? grading.score === 100 : grading.score >= 70;
    const finalResult = { ...grading, isCorrect };
    if (isCorrect) sounds.correct();
    else sounds.wrong();
    setResult(finalResult);
    setSummary((prev) => [...prev, finalResult]);
    onAnswer(question, answer, finalResult, session.kind);
  };

  const selectMcq = (optionId) => {
    if (result) return;
    setSelected(optionId);
    submit(optionId, { score: optionId === question.correct_option ? 100 : 0, level: optionId === question.correct_option ? 'perfect' : 'wrong' });
  };

  const checkTyping = () => submit(userInput, gradeTyping(userInput, question));
  const next = () => {
    if (index === questions.length - 1) {
      onFinish(summary, session);
      setIndex(questions.length);
      return;
    }
    setIndex((value) => value + 1);
    setSelected('');
    setUserInput('');
    setResult(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const handleKey = (e) => {
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          if (result) next();
          else if (userInput.trim()) checkTyping();
        }
        return;
      }
      if (['1', '2', '3', '4'].includes(e.key) && !result && questionIsMcq(question)) {
        e.preventDefault();
        // Phím 1–4 chọn theo VỊ TRÍ hiển thị (đáp án đã được trộn), không theo id gốc.
        const opt = question.options?.[+e.key - 1];
        if (opt) selectMcq(opt.id);
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (result) next();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [index, result, userInput, question]);

  if (index >= questions.length) {
    const correct = summary.filter((item) => item.isCorrect).length;
    const average = summary.length ? Math.round(summary.reduce((sum, item) => sum + item.score, 0) / summary.length) : 0;
    const wrongIds = summary.flatMap((item, itemIndex) => item.isCorrect ? [] : [questions[itemIndex]?.id]).filter(Boolean);
    const isPerfect = correct === questions.length;
    const isGood = correct / questions.length >= 0.7;
    const retry = () => {
      setQuestions((prev) => prepareQuizQuestions(prev));
      setIndex(0);
      setSelected('');
      setUserInput('');
      setResult(null);
      setSummary([]);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-border/60 bg-surface p-6 text-center shadow-sm sm:p-8">
        {(isPerfect || isGood) && <Confetti />}
        <div className={`mx-auto grid h-20 w-20 place-items-center rounded-2xl text-5xl ${isPerfect ? 'bg-warning-subtle' : isGood ? 'bg-success-subtle' : 'bg-error-subtle'}`}>
          {isPerfect ? <Icon.Trophy className="h-9 w-9 text-warning" /> : isGood ? <Icon.Check className="h-9 w-9 text-success" /> : <Icon.Book className="h-9 w-9 text-error" />}
        </div>
        <h1 className="mt-5 h1-text font-bold">{isPerfect ? 'Hoàn hảo!' : isGood ? 'Làm tốt lắm!' : 'Tiếp tục cố lên!'}</h1>
        <p className="mt-2 text-text-muted">{correct}/{questions.length} câu đạt · điểm trung bình {average}</p>
        <p className="mt-1 text-sm text-text-secondary">
          {isPerfect ? 'Trúc tự hào về bạn lắm!' : isGood ? 'Trúc: Giỏi, giữ đà này nhé!' : 'Băng: Không sao, ôn lại rồi thử lần nữa nhé!'}
        </p>
        <div className="mt-6 grid grid-cols-3 gap-2.5">
          <StatBox label="Đạt" value={correct} tone="mint" />
          <StatBox label="Cần ôn" value={questions.length - correct} tone="rose" />
          <StatBox label="TB điểm" value={average} tone="amber" />
        </div>
        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <button onClick={onExit} className="btn-primary flex-1 rounded-full">Về lộ trình</button>
          <button onClick={retry} className="btn-secondary flex-1 rounded-full">Làm lại lượt này</button>
          {wrongIds.length > 0 && onPracticeWrong && <button onClick={() => onPracticeWrong(wrongIds)} className="btn-secondary flex-1 rounded-full">Luyện {wrongIds.length} câu sai</button>}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-5 flex items-center gap-3 rounded-2xl border border-border/60 bg-surface p-3.5 shadow-2xs">
        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-accent/40 bg-accent-subtle shadow-xs">
          <img
            src={result ? (result.isCorrect ? '/images/widgets/panda-thumbsup-win.jpg' : '/images/widgets/panda-cheer-jiayou.jpg') : '/images/widgets/panda-thinking-quiz.jpg'}
            alt="Gấu trúc DuDu đồng hành Quiz"
            className="h-full w-full object-cover"
          />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex items-center justify-between gap-2 text-xs font-bold text-text-muted">
            <span>{session.label ? `${session.label} · ` : ''}Câu {index + 1}/{questions.length}</span>
            <div className="flex items-center gap-2">
              {combo >= 2 && <span className="inline-flex items-center gap-1 rounded-full bg-warning-subtle px-2.5 py-0.5 text-[11px] font-bold text-warning"><Icon.Flame className="h-3 w-3" />Chuỗi {combo}</span>}
              <span className="tabular">{accuracy}% chính xác</span>
            </div>
          </div>
          <div className="flex gap-1" role="progressbar" aria-label={`Tiến độ câu ${index + 1} trên ${questions.length}`} aria-valuemin={0} aria-valuemax={questions.length} aria-valuenow={index + (result ? 1 : 0)}>
            {questions.map((item, itemIndex) => <span key={item.id || itemIndex} className={`h-1.5 flex-1 rounded-full transition-colors ${itemIndex < index || (itemIndex === index && result) ? 'bg-accent' : itemIndex === index ? 'bg-accent-subtle' : 'bg-bg-tertiary'}`} />)}
          </div>
        </div>
        <button onClick={onExit} className="icon-action grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-border/70 bg-bg-tertiary/70 text-text-muted transition-[background-color,color] duration-150 hover:bg-border/60 hover:text-text-primary" aria-label="Thoát quiz" data-tooltip="Thoát quiz"><Icon.X /></button>
      </div>
      <section className="card sm:p-7" data-question-id={question.id}>
        <QuestionPrompt question={question} />
        {questionIsMcq(question) ? (
          <McqOptions question={question} selected={selected} result={result} onSelect={selectMcq} />
        ) : (
          <TypingInput question={question} value={userInput} onChange={setUserInput} onCheck={checkTyping} result={result} />
        )}
        {result && <FeedbackPanel question={question} result={result} userAnswer={questionIsMcq(question) ? selected : userInput} onNext={next} onOpenEntry={onOpenEntry} onEditQuestion={onEditQuestion} nextLabel={index === questions.length - 1 ? 'Xem kết quả' : 'Tiếp'} />}
      </section>
      <p className="mt-4 hidden text-center text-xs text-text-muted sm:block">
        {questionIsMcq(question)
          ? <>Phím tắt: <kbd className="rounded border border-border bg-bg-secondary px-1.5 py-0.5 font-bold">1</kbd>–<kbd className="rounded border border-border bg-bg-secondary px-1.5 py-0.5 font-bold">4</kbd> chọn đáp án</>
          : <>Nhấn <kbd className="rounded border border-border bg-bg-secondary px-1.5 py-0.5 font-bold">Enter</kbd> để kiểm tra</>}
        {result && <> · <kbd className="rounded border border-border bg-bg-secondary px-1.5 py-0.5 font-bold">Enter</kbd> cho câu tiếp theo</>}
      </p>
    </div>
  );
}
