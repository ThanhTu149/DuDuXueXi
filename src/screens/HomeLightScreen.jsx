import { GLOSSARY, QUIZZES } from '../data-loader.js';
import LivingWidgetsSection from '../components/LivingWidgets.jsx';
import { LightDashboardIcon } from '../components/LightDashboardShell.jsx';
import { ProgressBar } from '../components/StudyUi.jsx';
import { getDailyGoldWord } from '../lib/livingWidgetsData.js';
import { LESSONS, localDate } from '../lib/progressState.js';
import { getLessonThumbnail, speak } from '../lib/studyHelpers.js';

const tones = [['ā', '妈'], ['á', '麻'], ['ǎ', '马'], ['à', '骂']];

function ToolTitle({ icon, children }) {
  return <span className="dudu-light-tool-title"><LightDashboardIcon name={icon} /><span>{children}</span></span>;
}

function ToneCard({ stats, onOpen }) {
  return (
    <section className="dudu-light-card">
      <h3>
        {onOpen ? (
          <button type="button" onClick={onOpen} className="block w-full text-left hover:text-accent">
            <ToolTitle icon="mic">Luyện phát âm</ToolTitle>
          </button>
        ) : <ToolTitle icon="mic">Bốn thanh điệu</ToolTitle>}
      </h3>
      <div className="grid grid-cols-4 gap-[7px]">
        {tones.map(([tone, example], index) => (
          <button type="button" key={tone} className="dudu-light-tone" onClick={() => speak(example, 'zh-CN', 0.85)} aria-label={`Nghe ví dụ thanh ${index + 1}`}>
            {tone}
          </button>
        ))}
      </div>
      <p className="dudu-light-caption">
        {stats?.pronunciationAttempts > 0 ? `Độ chính xác tốt nhất · ${stats.pronunciationBest}%` : 'Nghe ví dụ cho bốn thanh điệu'}
      </p>
    </section>
  );
}

function WordCard() {
  const word = getDailyGoldWord();
  return (
    <section className="dudu-light-card">
      <h3>
        <button type="button" onClick={() => speak(word.zh, 'zh-CN', 0.85)} className="block w-full text-left hover:text-accent" aria-label={`Nghe từ vựng hôm nay: ${word.zh}`}>
          <ToolTitle icon="audio">Từ vựng hôm nay</ToolTitle>
        </button>
      </h3>
      <div className="flex flex-wrap items-baseline gap-x-2.5 text-accent">
        <span lang="zh-Hans" className="font-hanzi text-[27px] font-bold leading-[34px]">{word.zh}</span>
        <span className="text-[15px] font-semibold">{word.pinyin}</span>
      </div>
      <p className="dudu-light-caption">{word.vi}</p>
    </section>
  );
}

function RecentLessons({ progress, onOpenLessonNumber }) {
  const unlocked = progress.unlockedBai?.length ? progress.unlockedBai : [1];
  const lessons = [...new Set([...unlocked.slice().reverse(), ...LESSONS])].filter((bai) => LESSONS.includes(bai)).slice(0, 4);
  if (!lessons.length) return null;
  return (
    <section aria-labelledby="light-recent">
      <h2 id="light-recent" className="dudu-light-section-title">Bài học gần đây</h2>
      <div className="dudu-light-grid">
        {lessons.map((bai) => {
          const isUnlocked = unlocked.includes(bai);
          const item = progress.baiProgress?.[bai] || {};
          const total = QUIZZES[bai]?.questions?.length || 30;
          const percent = item.completed ? 100 : Math.round(((Number(item.quizDone) || 0) / total) * 100);
          const metadata = GLOSSARY[bai]?.metadata || {};
          const thumb = getLessonThumbnail({ id: bai, title_zh: metadata.title_zh, title_vi: metadata.title_vi });
          return (
            <button
              type="button"
              key={bai}
              disabled={!isUnlocked}
              onClick={() => isUnlocked && onOpenLessonNumber(bai)}
              className={`group dudu-light-card dudu-light-lesson ${isUnlocked ? '' : 'opacity-60'}`}
              aria-label={`Bài ${bai}${isUnlocked ? '' : ' (đang khóa)'}: ${metadata.title_vi || ''}`}
            >
              <span className="dudu-light-lesson-frame">
                <img src={thumb.src} alt="" width="320" height="160" loading="lazy" decoding="async" className={`h-full w-full object-cover transition-transform duration-300 ${thumb.cropClass || ''} ${isUnlocked ? '' : 'grayscale'}`} />
              </span>
              <span className="text-xs font-semibold text-text-secondary">
                Bài {bai} · {item.completed ? 'Đã xong' : isUnlocked ? 'Đang học' : 'Đang khóa'}
              </span>
              <span lang="zh-Hans" className="truncate font-hanzi text-[17px] font-bold text-text-primary">{metadata.title_zh || `Bài ${bai}`}</span>
              <span className="dudu-light-caption truncate">{metadata.title_vi || `${total} câu hỏi`}</span>
              <ProgressBar value={percent} label={`Tiến độ bài ${bai}`} className="dudu-light-progress mt-1 h-1.5" />
            </button>
          );
        })}
      </div>
    </section>
  );
}

export default function HomeLightScreen({ user, isVip, progress, onOpenAuth, onOpenLesson, onOpenLessonNumber, onNavigate, onImport, onOpenVip, pomodoro }) {
  const signedIn = Boolean(user);
  const dailyGoal = Math.max(1, Number(progress.dailyGoal) || 20);
  const todayCount = progress.todayDate === localDate() ? Math.max(0, Number(progress.todayCount) || 0) : 0;
  const remaining = Math.max(0, dailyGoal - todayCount);
  const name = user?.displayName || user?.username || 'DuDu';
  const shortcuts = [
    ['learn', isVip ? 'Từ vựng Pro' : 'Từ vựng', `${Object.values(GLOSSARY).reduce((count, lesson) => count + (lesson?.entries || []).filter((entry) => entry.type === 'word').length, 0)} từ · Có phát âm`],
    ['quiz', 'Quiz', 'Luyện nhanh theo chủ đề'],
    ['review', 'Ôn tập SRS', 'Ôn lại từ dễ quên'],
    ['boss', 'Boss Arena', 'Thử thách tổng hợp'],
  ];

  return (
    <div className="dudu-light-dashboard">
      <section className="dudu-light-hero" aria-labelledby="light-welcome">
        <div className="min-w-0 flex-1">
          <h1 className="dudu-light-title dudu-light-welcome" id="light-welcome">{signedIn ? `Chào mừng trở lại, ${name}` : 'Học tiếng Trung cùng DuDu'}</h1>
          <p className="mt-1.5 text-base leading-6 text-text-secondary">
            {!signedIn ? 'Đăng nhập để lưu tiến độ lên mây — hoặc học thử ngay, tiến độ vẫn được giữ trên máy này.'
              : remaining ? `Còn ${remaining} câu để hoàn thành mục tiêu hôm nay.` : 'Bạn đã hoàn thành mục tiêu hôm nay.'}
          </p>
          {signedIn && (
            <div className="dudu-light-goal">
              <div className="mb-[7px] flex flex-wrap justify-between gap-x-2 text-[13px] font-semibold text-text-secondary">
                <span>Mục tiêu hôm nay</span>
                <span className="font-bold tabular-nums text-accent">{todayCount}/{dailyGoal} câu</span>
              </div>
              <ProgressBar value={Math.round(todayCount / dailyGoal * 100)} label="Mục tiêu hôm nay" className="dudu-light-progress h-2" />
            </div>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {signedIn ? (
              <button type="button" className="btn-primary dudu-light-primary" onClick={onOpenLesson}>Tiếp tục học <span aria-hidden="true">→</span></button>
            ) : (
              <>
                <button type="button" className="btn-primary dudu-light-primary" onClick={() => onOpenAuth('login')}>Đăng nhập</button>
                <button type="button" className="btn-secondary dudu-light-secondary" onClick={() => onOpenAuth('register')}>Đăng ký <LightDashboardIcon name="arrow" /></button>
                <button type="button" className="dudu-light-text-action self-center px-1" onClick={onOpenLesson}>Học thử ngay</button>
              </>
            )}
          </div>
        </div>
        <div className="dudu-light-mascot">
          <img src="/images/duduvip-v2/hero-panda.png" alt="Panda DuDu ôm ly trà sữa" width="206" height="206" fetchPriority="high" />
          {signedIn && <span><LightDashboardIcon name="flame" />Chuỗi {progress.streak} ngày</span>}
        </div>
      </section>

      {signedIn && (
        <section aria-labelledby="light-shortcuts">
          <h2 id="light-shortcuts" className="dudu-light-section-title">Học nhanh</h2>
          <div className="dudu-light-grid">
            {shortcuts.map(([id, title, caption]) => (
              <button type="button" className="dudu-light-card dudu-light-shortcut" key={id} onClick={() => onNavigate(id)}>
                <span className="flex items-center justify-between gap-2.5">
                  <span className="dudu-light-title text-[21px] leading-6">{title}</span>
                  <LightDashboardIcon name="chevron" />
                </span>
                <span className="dudu-light-caption">{caption}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="light-tools">
        <h2 id="light-tools" className="dudu-light-section-title">{signedIn ? 'Công cụ học' : 'Khám phá bài học'}</h2>
        <div className={`dudu-light-grid ${signedIn ? '' : 'dudu-light-grid-guest'}`}>
          {signedIn ? (
            <>
              <ToneCard stats={progress.advancedStats} onOpen={() => onNavigate('pronunciation')} />
              <section className="dudu-light-card">
                <h3><ToolTitle icon="file">Bài học từ tài liệu</ToolTitle></h3>
                <p className="dudu-light-caption">Tạo bài học với AI từ PDF hoặc DOCX.</p>
                <button type="button" className="dudu-light-text-action" onClick={onImport}>Tải tài liệu lên</button>
              </section>
              <section className="dudu-light-card">
                <h3><ToolTitle icon="clock">Pomodoro</ToolTitle></h3>
                <p className="dudu-light-title text-[28px] leading-8 tabular-nums">{pomodoro.minutes}:{pomodoro.seconds}</p>
                <button type="button" className="dudu-light-text-action" onClick={pomodoro.toggle}>{pomodoro.isRunning ? 'Tạm dừng' : pomodoro.mode === 'work' ? 'Bắt đầu tập trung' : 'Bắt đầu nghỉ'}</button>
              </section>
              <WordCard />
            </>
          ) : <><WordCard /><ToneCard /></>}
        </div>
      </section>

      <RecentLessons progress={progress} onOpenLessonNumber={onOpenLessonNumber || (() => onOpenLesson())} />

      <LivingWidgetsSection isVip={isVip} isDark={false} onToggleVip={onOpenVip} />
    </div>
  );
}
