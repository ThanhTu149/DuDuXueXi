import { GLOSSARY, QUIZZES } from '../data-loader.js';
import LivingWidgetsSection from '../components/LivingWidgets.jsx';
import { Icon, ProgressBar } from '../components/StudyUi.jsx';
import { CrownIcon, NavDuotoneIcon, SparkBadgeIcon } from '../components/WidgetIcons.jsx';
import { LESSONS } from '../lib/progressState.js';
import { getLessonThumbnail } from '../lib/studyHelpers.js';

function HomeSectionHeader({ title, onAction }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 className="font-serif text-[18px] font-bold text-text-primary">{title}</h2>
      <button onClick={onAction} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-accent transition-[background-color,color,transform] duration-200 ease-out hover:bg-accent-subtle hover:text-accent-hover active:scale-[0.98] focus-visible:ring-2">
        Xem tất cả<Icon.ChevronRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export default function HomeScreen({
  progress,
  courseName = 'Hán Ngữ Tập 2',
  onOpenLesson,
  onNavigate,
  isVip = false,
  effectiveTheme = 'light',
  onToggleVip = null,
  onOpenVip = null,
}) {
  const isDark = effectiveTheme === 'dark';
  const isVipDark = isVip && isDark;
  const isVipLight = isVip && !isDark;

  const unlocked = progress.unlockedBai?.length ? progress.unlockedBai : [1];
  const currentBai = unlocked.find((bai) => !progress.baiProgress?.[bai]?.completed) || Math.max(...unlocked);
  const currentGlossary = GLOSSARY[currentBai];
  const currentQuiz = QUIZZES[currentBai];
  const currentProgress = progress.baiProgress?.[currentBai] || {};
  const totalQuestions = currentQuiz?.questions?.length || 30;
  const completedQuestions = Math.min(totalQuestions, currentProgress.quizDone || 0);
  const completion = currentProgress.completed ? 100 : Math.round((completedQuestions / totalQuestions) * 100);
  const hour = new Date().getHours();
  const greeting = hour < 11 ? 'Chào buổi sáng' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
  const dailyGoal = Math.max(1, Number(progress.dailyGoal) || 20);
  const todayCount = Number(progress.todayCount) || 0;
  const remainingToday = Math.max(0, dailyGoal - todayCount);
  const progressSubtitle = todayCount === 0
    ? 'Bắt đầu một bài ngắn hôm nay — chỉ 5 phút cũng đủ giữ chuỗi học.'
    : remainingToday === 0
      ? 'Bạn đã chạm mục tiêu hôm nay. Nghỉ một chút hoặc thử thách thêm nhé!'
      : `Bạn đã hoàn thành ${todayCount} câu hôm nay — thêm ${remainingToday} câu nữa là chạm mục tiêu.`;
  const heroSubtitle = isVip
    ? `${isVipLight ? 'Giao diện Bạch Ngọc Hoàng Kim' : 'Giao diện Ngọc Lục Bảo'} · ${progressSubtitle}`
    : progressSubtitle;
  const pronunciationBest = Math.round(Number(progress.advancedStats?.pronunciationBest) || 0);
  const currentThumb = getLessonThumbnail({
    id: currentBai,
    title_zh: currentGlossary?.metadata?.title_zh,
    title_vi: currentGlossary?.metadata?.title_vi,
  });
  const totalWords = Object.values(GLOSSARY).reduce((sum, lesson) => sum + (lesson?.entries || []).filter((entry) => entry.type === 'word').length, 0);
  const totalGrammar = Object.values(GLOSSARY).reduce((sum, lesson) => sum + (lesson?.entries || []).filter((entry) => entry.type === 'grammar').length, 0);

  const skillCards = [
    {
      id: 'learn',
      iconId: 'learn',
      title: isVip ? 'Từ vựng Pro' : 'Từ vựng',
      caption: isVip ? `${totalWords} từ · Audio HD` : `${totalWords} từ`,
      cardTone: isVipDark
        ? 'border-[#6D52A8]/45 bg-[#1C192A] hover:border-[#9E82E0]/70 hover:bg-[#231F35]'
        : isVipLight
          ? 'border-[#DACAF5] bg-[#F9F5FF] hover:border-[#BFA4F0] hover:bg-[#F3EBFF]'
          : 'border-violet-200/75 bg-violet-50/90 hover:border-violet-300/90 hover:bg-violet-100/70 dark:border-white/5 dark:bg-violet-500/10 dark:hover:border-violet-400/25 dark:hover:bg-violet-500/15',
      arrowTone: 'group-hover:text-violet-700 dark:group-hover:text-violet-300',
    },
    {
      id: 'quiz',
      iconId: 'quiz',
      title: isVip ? 'Quiz & Ngữ pháp' : 'Ngữ pháp',
      caption: `${totalGrammar} điểm`,
      cardTone: isVipDark
        ? 'border-[#B88B36]/45 bg-[#242117] hover:border-[#F2C55C]/75 hover:bg-[#2C281B]'
        : isVipLight
          ? 'border-[#E6C87E] bg-[#FFF9EA] hover:border-[#D4AA46] hover:bg-[#FEF3D5]'
          : 'border-amber-200/75 bg-amber-50/90 hover:border-amber-300/90 hover:bg-amber-100/70 dark:border-white/5 dark:bg-amber-500/10 dark:hover:border-amber-400/25 dark:hover:bg-amber-500/15',
      arrowTone: 'group-hover:text-amber-700 dark:group-hover:text-amber-300',
    },
    {
      id: 'review',
      iconId: 'review',
      title: isVip ? 'SRS Thông minh' : 'Ôn SM-2',
      caption: isVip ? 'Thẻ ưu tiên AI' : 'Lịch nhớ sâu',
      cardTone: isVipDark
        ? 'border-[#A34A5E]/45 bg-[#27181E] hover:border-[#EB7A93]/70 hover:bg-[#311E26]'
        : isVipLight
          ? 'border-[#F2C4D0] bg-[#FFF3F6] hover:border-[#E59FB1] hover:bg-[#FDE6EC]'
          : 'border-rose-200/75 bg-rose-50/90 hover:border-rose-300/90 hover:bg-rose-100/70 dark:border-white/5 dark:bg-rose-500/10 dark:hover:border-rose-400/25 dark:hover:bg-rose-500/15',
      arrowTone: 'group-hover:text-rose-700 dark:group-hover:text-rose-300',
    },
    {
      id: 'boss',
      iconId: 'boss',
      title: isVip ? 'Boss Arena' : 'Boss Battle',
      caption: isVip ? 'Vũ khí VIP Bật' : 'Sẵn sàng',
      cardTone: isVipDark
        ? 'border-[#A14540]/45 bg-[#281819] hover:border-[#F0827A]/70 hover:bg-[#321E1F]'
        : isVipLight
          ? 'border-[#F2C5BF] bg-[#FFF4F2] hover:border-[#E5A097] hover:bg-[#FDE7E3]'
          : 'border-red-200/70 bg-red-50/85 hover:border-red-300/90 hover:bg-red-100/65 dark:border-white/5 dark:bg-red-500/10 dark:hover:border-red-400/25 dark:hover:bg-red-500/15',
      arrowTone: 'group-hover:text-red-700 dark:group-hover:text-red-300',
    },
  ];

  const recentLessons = [...new Set([...unlocked.slice().reverse(), ...LESSONS])].slice(0, 5);
  const toneBars = [
    { label: 'Thanh 1', h: 'h-10', color: isVipDark ? 'bg-[#7CE49F]' : 'bg-[#4AC078]' },
    { label: 'Thanh 2', h: 'h-12', color: isVipDark ? 'bg-[#7AC2F2]' : 'bg-[#4BA0DC]' },
    { label: 'Thanh 3', h: 'h-8', color: isVipDark ? 'bg-[#CFA6FA]' : 'bg-[#9E72E3]' },
    { label: 'Thanh 4', h: 'h-11', color: isVipDark ? 'bg-[#F7CA63]' : 'bg-[#E3AA31]' },
  ];

  return (
    <div className="space-y-6">
      {/* Hero Banner (Free Light/Dark vs DuDuVip Bạch Ngọc Sáng & Ngọc Lục Bảo Tối) */}
      <section
        className={`relative flex min-h-[216px] items-center overflow-hidden rounded-3xl border p-6 shadow-sm sm:min-h-[228px] sm:px-7 sm:py-6 ${
          isVipDark
            ? 'border-[#C99B42]/55 bg-[#132119]'
            : isVipLight
              ? 'border-[#DFC487] bg-[#FFFDF7]'
              : 'border-border/60 bg-surface'
        }`}
      >
        {isDark ? (
          <img
            src="/images/hero-panda-banner-dark.webp"
            alt=""
            aria-hidden="true"
            decoding="async"
            fetchPriority="high"
            className="pointer-events-none absolute inset-0 block h-full w-full select-none object-cover object-[right_35%]"
          />
        ) : (
          <img
            src="/images/hero-panda-banner.webp"
            alt=""
            aria-hidden="true"
            decoding="async"
            fetchPriority="high"
            className="pointer-events-none absolute inset-0 block h-full w-full select-none object-cover object-[right_35%]"
          />
        )}
        <div
          aria-hidden="true"
          className={
            isVipDark
              ? 'pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0E1A13]/95 via-[#0E1A13]/82 to-transparent'
              : isVipLight
                ? 'pointer-events-none absolute inset-0 bg-gradient-to-r from-[#FFFDF7]/96 via-[#FFFBF0]/86 to-[#FFF9EB]/20'
                : 'pointer-events-none absolute inset-0 bg-gradient-to-r from-bg-secondary/95 via-bg-secondary/85 to-bg-secondary/65 sm:via-bg-secondary/60 sm:to-transparent dark:from-bg-secondary/92 dark:via-bg-secondary/78 dark:to-bg-secondary/45 sm:dark:from-bg-secondary/85 sm:dark:via-bg-secondary/40 sm:dark:to-transparent'
          }
        />
        <div className="relative z-10 max-w-[390px] sm:max-w-[440px] xl:max-w-[380px] min-[1400px]:max-w-[520px]">
          <div className="flex flex-wrap items-center gap-2">
            {isVip ? (
              <>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wider ${
                    isVipDark ? 'bg-[#F2C55C] text-[#132119]' : 'bg-[#E5B13E] text-[#16291F]'
                  }`}
                >
                  <CrownIcon className="h-3 w-3" />
                  <span>Thành viên DuDuVip</span>
                </span>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider ${
                    isVipDark
                      ? 'border-[#3E6A52] bg-[#172E22]/90 text-[#7AE0A4]'
                      : 'border-[#BFE2CA] bg-[#E8F5EC] text-[#1F6A40]'
                  }`}
                >
                  Chuỗi {Number(progress.streak) || 0} ngày
                </span>
              </>
            ) : (
              <span className="inline-flex items-center rounded-full bg-accent-subtle px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-accent">
                {greeting} · Gói cơ bản
              </span>
            )}
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-surface/85 px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary shadow-xs backdrop-blur-md transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:border-border-strong hover:bg-surface hover:text-text-primary active:scale-[0.98] focus-visible:ring-2"
              title="Đổi khóa học trong thư viện"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              <span className="max-w-[150px] truncate">{courseName}</span>
              <Icon.ChevronRight className="h-3 w-3 text-text-muted" />
            </button>
          </div>
          <h1 className="mt-2 break-words font-brand text-[28px] font-extrabold leading-tight text-text-primary sm:text-[34px]">
            {isVip
              ? `Chào mừng trở lại, ${progress.profile?.name || 'DuDu'}`
              : progress.profile?.name || 'Hôm nay học gì?'}
          </h1>
          <p className="mt-2 max-w-[350px] text-pretty text-sm leading-relaxed text-text-secondary sm:max-w-[410px] xl:max-w-[360px] min-[1400px]:max-w-lg">
            {heroSubtitle}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => onOpenLesson(currentBai)}
              className="btn-primary inline-flex w-full items-center justify-center gap-2 rounded-full px-6 py-2.5 active:scale-[0.98] focus-visible:ring-2 sm:w-auto"
            >
              <span>{`Tiếp tục học Bài ${currentBai}`}</span>
              <Icon.ChevronRight className="h-4 w-4" />
            </button>
            {isVip && (
              <button
                type="button"
                onClick={() => onNavigate('tutor')}
                className={`inline-flex w-full items-center justify-center gap-1.5 rounded-full border px-5 py-2.5 text-sm font-semibold transition-[background-color,border-color,transform] duration-200 active:scale-[0.98] sm:w-auto ${
                  isVipDark
                    ? 'border-[#8E6CD1]/60 bg-[#2C2142]/90 text-[#DEC7FF] hover:border-[#B694FA] hover:bg-[#382A54]'
                    : 'border-[#DFC078] bg-[#FDF4DC] text-[#8A5B0B] hover:border-[#C98D1E] hover:bg-[#FCEAC0]'
                }`}
              >
                <SparkBadgeIcon className="h-4 w-4" />
                <span>Hỏi Trúc AI Pro</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Continue Learning Card */}
      <section>
        <HomeSectionHeader title="Tiếp tục học" onAction={() => onNavigate('learn')} />
        <article
          onClick={() => onOpenLesson(currentBai)}
          className={`group flex cursor-pointer flex-col gap-4 rounded-3xl border bg-surface p-4 shadow-sm transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] sm:flex-row sm:items-center sm:gap-5 sm:p-5 ${
            isVipDark
              ? 'border-[#C99B42]/40 hover:border-[#F2C55C]/70'
              : isVipLight
                ? 'border-[#DFC487] hover:border-[#C99B42]'
                : 'border-border/60 hover:border-accent/35'
          }`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <div className="relative h-20 w-28 shrink-0 overflow-hidden rounded-2xl bg-subtle ring-1 ring-border/40 sm:h-[88px] sm:w-32">
              <img
                src={currentThumb.src}
                alt=""
                aria-hidden="true"
                decoding="async"
                className={`h-full w-full object-cover transition-transform duration-300 ease-out dark:brightness-[0.88] ${currentThumb.cropClass}`}
              />
              <span className="absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-semibold leading-tight text-white backdrop-blur-sm tabular-nums">
                {String(currentBai).padStart(2, '0')}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted tabular-nums">Bài {currentBai} · {completedQuestions}/{totalQuestions} câu</p>
              <h3 className="mt-0.5 truncate font-hanzi text-lg font-semibold text-text-primary sm:text-[20px]" lang="zh-Hans">{currentGlossary?.metadata?.title_zh || `Bài ${currentBai}`}</h3>
              <p className="truncate text-sm text-text-secondary">{currentGlossary?.metadata?.title_vi || 'Tiếp tục hành trình học tập'}</p>
              <div className="mt-3 flex items-center gap-3">
                <ProgressBar value={completion} className="h-2 flex-1" />
                <span className="text-xs font-semibold text-text-secondary tabular-nums">{completion}%</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={(event) => { event.stopPropagation(); onOpenLesson(currentBai); }}
            className="btn-soft flex shrink-0 items-center justify-center gap-2 rounded-full px-5 py-2.5 active:scale-[0.98] focus-visible:ring-2 group-hover:border-accent group-hover:bg-accent group-hover:text-[var(--on-accent)] hover:border-accent-hover hover:bg-accent-hover"
          >
            <Icon.Play className="h-4 w-4" />
            <span>Tiếp tục</span>
          </button>
        </article>
      </section>

      {/* Skill Cards + VIP Exclusive / Teaser Strip */}
      <section className="space-y-3.5">
        <HomeSectionHeader title="Kỹ năng" onAction={() => onNavigate('review')} />
        <div className="grid grid-cols-2 gap-3.5 md:grid-cols-4">
          {skillCards.map((skill, index) => (
            <button
              key={`${skill.id}-${index}`}
              style={{ animationDelay: `${index * 45}ms` }}
              onClick={() => onNavigate(skill.id)}
              className={`animate-card-reveal group rounded-2xl border p-4 text-left shadow-xs transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] focus-visible:ring-2 ${skill.cardTone}`}
            >
              <NavDuotoneIcon id={skill.iconId} isVip={isVip} isDark={isDark} size="md" />
              <span className="mt-3 block font-sans text-[15px] font-semibold text-text-primary">{skill.title}</span>
              <span className="mt-0.5 flex items-center justify-between text-xs font-medium text-text-secondary tabular-nums">
                <span>{skill.caption}</span>
                <Icon.ChevronRight className={`h-4 w-4 text-text-muted transition-[transform,color] duration-200 ease-out group-hover:translate-x-0.5 ${skill.arrowTone}`} />
              </span>
            </button>
          ))}
        </div>

        {/* 2 VIP Feature Cards (Dashed Teasers in Free -> Live Pro Cards in DuDuVip Light & Dark) */}
        {isVip ? (
          <div className="grid gap-3.5 md:grid-cols-2">
            <button
              type="button"
              onClick={() => onNavigate('pronunciation')}
              className={`group rounded-2xl border p-4 text-left shadow-sm transition-[transform,border-color,background-color] duration-200 hover:-translate-y-0.5 active:scale-[0.99] ${
                isVipDark
                  ? 'border-[#C99B42]/45 bg-[#15241C] hover:border-[#F2C55C]'
                  : 'border-[#DFC487] bg-white hover:border-[#C99B42]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-text-primary">Phân tích 4 Thanh điệu AI</span>
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${isVipDark ? 'bg-[#1C3828] text-[#7CE49F]' : 'bg-[#E7F6EC] text-[#1E7044]'}`}>{pronunciationBest > 0 ? `Tốt nhất ${pronunciationBest}%` : 'Chưa luyện'}</span>
              </div>
              <div className="mt-3 grid grid-cols-4 items-end gap-2">
                {toneBars.map((bar) => (
                  <div key={bar.label} className="text-center">
                    <div className={`w-full rounded-xl ${bar.h} ${bar.color} opacity-90 transition-opacity group-hover:opacity-100`} />
                    <span className="mt-1.5 block text-[10.5px] font-medium text-text-muted">{bar.label}</span>
                  </div>
                ))}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('library')}
              className={`group flex flex-col justify-between rounded-2xl border border-dashed p-4 text-left shadow-sm transition-[transform,border-color,background-color] duration-200 hover:-translate-y-0.5 active:scale-[0.99] ${
                isVipDark
                  ? 'border-[#C99B42]/60 bg-[#15241C] hover:border-[#F2C55C]'
                  : 'border-[#D4B05F] bg-[#FFFDF6] hover:border-[#B8831C]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <NavDuotoneIcon id="tutor" isVip isDark={isDark} size="md" />
                <span className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold uppercase ${isVipDark ? 'bg-[#362B16] text-[#F2C55C]' : 'bg-[#FDF3D7] text-[#9A6910]'}`}>Ưu tiên 3×</span>
              </div>
              <div className="mt-3">
                <p className="text-sm font-bold text-text-primary">Biến PDF / DOCX thành bài học AI</p>
                <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                  Kéo thả giáo trình HSK hoặc slide giảng viên — AI tự tạo từ vựng, ngữ pháp & quiz tức thì.
                </p>
              </div>
            </button>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            <button
              type="button"
              onClick={() => (onOpenVip ? onOpenVip() : onToggleVip?.())}
              className="flex flex-col justify-between rounded-2xl border border-dashed border-border-strong/75 bg-subtle/45 px-4 py-3.5 text-left transition-[border-color,background-color,transform] duration-200 hover:border-[#C99B42]/70 hover:bg-subtle/80 active:scale-[0.99]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13.5px] font-semibold text-text-primary">Chấm thanh điệu AI chi tiết</span>
                <span className="rounded-full border border-[#E5C97B] bg-[#FDF6E2] px-2.5 py-0.5 text-[10.5px] font-bold text-[#9C6F17] dark:border-[#C99B42]/50 dark:bg-[#2E2514] dark:text-[#F2C55C]">
                  DuDuVip
                </span>
              </div>
              <p className="mt-1 text-xs text-text-muted">Mở khóa phân tích cao độ 4 thanh điệu với DuDuVip</p>
            </button>

            <button
              type="button"
              onClick={() => (onOpenVip ? onOpenVip() : onToggleVip?.())}
              className="flex flex-col justify-between rounded-2xl border border-dashed border-border-strong/75 bg-subtle/45 px-4 py-3.5 text-left transition-[border-color,background-color,transform] duration-200 hover:border-[#C99B42]/70 hover:bg-subtle/80 active:scale-[0.99]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13.5px] font-semibold text-text-primary">Nhập PDF / DOCX sinh bài 3×</span>
                <span className="rounded-full border border-[#E5C97B] bg-[#FDF6E2] px-2.5 py-0.5 text-[10.5px] font-bold text-[#9C6F17] dark:border-[#C99B42]/50 dark:bg-[#2E2514] dark:text-[#F2C55C]">
                  DuDuVip
                </span>
              </div>
              <p className="mt-1 text-xs text-text-muted">Tự động trích xuất từ vựng & quiz từ giáo trình riêng</p>
            </button>
          </div>
        )}
      </section>

      <LivingWidgetsSection isVip={isVip} isDark={isDark} onToggleVip={onToggleVip} />

      <section>
        <HomeSectionHeader title="Bài học gần đây" onAction={() => onNavigate('learn')} />
        <div className="space-y-2.5">
          {recentLessons.map((bai) => {
            const isUnlocked = unlocked.includes(bai);
            const item = progress.baiProgress?.[bai] || {};
            const quizTotal = QUIZZES[bai]?.questions?.length || 30;
            const percent = item.completed ? 100 : Math.round(((item.quizDone || 0) / quizTotal) * 100);
            const accuracy = item.quizDone ? Math.round(((item.quizCorrect || 0) / item.quizDone) * 100) : 0;
            const metadata = GLOSSARY[bai]?.metadata || {};
            const thumb = getLessonThumbnail({ id: bai, title_zh: metadata.title_zh, title_vi: metadata.title_vi });
            return (
              <button
                key={bai}
                disabled={!isUnlocked}
                onClick={() => isUnlocked && onOpenLesson(bai)}
                className={`group grid w-full grid-cols-[64px_minmax(0,1fr)] items-center gap-3.5 rounded-2xl border p-3.5 text-left transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out focus-visible:ring-2 sm:grid-cols-[64px_minmax(0,1fr)_96px] sm:gap-4 sm:p-4 ${isUnlocked ? 'border-border/60 bg-surface shadow-xs hover:-translate-y-0.5 hover:border-accent/35 hover:shadow-md active:scale-[0.98]' : 'cursor-not-allowed border-border/45 bg-subtle opacity-60'}`}
              >
                <span className="relative block h-12 w-16 overflow-hidden rounded-xl bg-subtle ring-1 ring-border/40">
                  <img
                    src={thumb.src}
                    alt=""
                    aria-hidden="true"
                    loading="lazy"
                    decoding="async"
                    className={`h-full w-full object-cover transition-transform duration-300 ease-out dark:brightness-[0.88] ${thumb.cropClass} ${isUnlocked ? '' : 'grayscale-[45%] opacity-75'}`}
                  />
                  <span className="absolute left-1.5 top-1.5 rounded-full bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white backdrop-blur-sm tabular-nums">
                    {String(bai).padStart(2, '0')}
                  </span>
                </span>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-text-primary">Bài {bai}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${item.completed ? 'bg-success-subtle text-success' : isUnlocked ? 'bg-warning-subtle text-warning' : 'bg-surface text-text-muted'}`}>
                      {item.completed ? 'Đã xong' : isUnlocked ? 'Đang học' : 'Đã khóa'}
                    </span>
                  </span>
                  <span className="mt-0.5 block truncate font-hanzi text-[16px] font-medium text-text-primary" lang="zh-Hans">{metadata.title_zh || `Bài ${bai}`}</span>
                  <span className="block truncate text-xs text-text-muted">{metadata.title_vi || `${quizTotal} câu hỏi`}</span>
                </span>
                <span className="col-span-2 grid grid-cols-[auto_1fr_auto] items-center gap-3 text-right sm:col-span-1 sm:block sm:w-24">
                  <span className="text-xs font-semibold text-text-secondary tabular-nums">{isUnlocked ? `${percent}%` : '—'}</span>
                  <ProgressBar value={percent} label={`Tiến độ bài ${bai}`} className="h-1.5 sm:mt-2" />
                  {isUnlocked && <span className="text-[10px] text-text-muted tabular-nums sm:mt-1 sm:block">{accuracy}% chính xác</span>}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
