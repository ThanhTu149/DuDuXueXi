import { useEffect, useMemo, useState } from 'react';
import { ALL_GLOSSARY_ENTRIES } from '../data-loader.js';
import { getDueEntries } from '../lib/pedagogy.js';
import { getWeekKey, localDate } from '../lib/progressState.js';
import { speak } from '../lib/studyHelpers.js';
import { EXTRA_NAV, Icon, NAV_ITEMS, PomodoroCard } from './StudyUi.jsx';
import {
  CrownIcon,
  NavDuotoneIcon,
  ShieldCheckIcon,
  SoundWaveIcon,
  SparkBadgeIcon,
} from './WidgetIcons.jsx';

const DAILY_GOLD_WORDS = [
  { zh: '加油', pinyin: 'jiāyóu', vi: 'Cố lên! (Nghĩa đen: đổ thêm dầu — câu cổ vũ quen thuộc nhất của người Trung Quốc).' },
  { zh: '厉害', pinyin: 'lìhai', vi: 'Đỉnh / Lợi hại! (Dùng khen ai đó giỏi xuất sắc trong đời sống hằng ngày).' },
  { zh: '慢慢来', pinyin: 'mànmàn lái', vi: 'Cứ từ từ thôi — nhắc bản thân học đều mỗi ngày không cần vội.' },
  { zh: '坚持', pinyin: 'jiānchí', vi: 'Kiên trì — chìa khóa để bật phản xạ tiếng Trung tự nhiên.' },
  { zh: '开心', pinyin: 'kāixīn', vi: 'Vui vẻ, mở lòng — chúc một ngày học tập thật nhiều năng lượng.' },
  { zh: '缘分', pinyin: 'yuánfèn', vi: 'Duyên phận — một từ cực đẹp và đậm nét văn hóa Á Đông.' },
  { zh: '辛苦了', pinyin: 'xīnkǔ le', vi: 'Bạn vất vả rồi! — câu cảm ơn ấm áp người bản xứ dùng mỗi ngày.' },
];

export function Header({
  progress,
  onSearch,
  onNavigate,
  themeMode,
  onThemeChange,
  onMenu,
  onShortcuts,
  hidden = false,
  focused = false,
  isVip = false,
  onOpenVip = null,
}) {
  const nextTheme = themeMode === 'light' ? 'dark' : themeMode === 'dark' ? 'auto' : 'light';
  const themeLabel = themeMode === 'dark' ? 'Tối' : themeMode === 'light' ? 'Sáng' : 'Tự động';
  return (
    <header className={`app-header bg-bg-primary/80 backdrop-blur-md transition-transform duration-200 ease-out ${hidden ? '-translate-y-full' : ''}`}>
      <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {!focused && (
            <button onClick={onMenu} className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border/60 bg-surface text-text-secondary shadow-xs transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:border-border-strong hover:bg-subtle active:scale-[0.98] lg:hidden" aria-label="Mở menu">
              <span className="space-y-1"><span className="block h-px w-4 bg-current" /><span className="block h-px w-4 bg-current" /><span className="block h-px w-4 bg-current" /></span>
            </button>
          )}
          {focused ? (
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="h-9 w-9 shrink-0 overflow-hidden rounded-full border border-accent/30 bg-accent-subtle">
                <img src="/images/widgets/panda-thinking-quiz.jpg" alt="DuDu Panda" className="h-full w-full object-cover" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold leading-tight">Đang luyện tập</p>
                <p className="truncate text-[11px] leading-tight text-text-muted">Giữ nhịp tập trung nhé</p>
              </div>
            </div>
          ) : (
            <button onClick={onSearch} aria-label="Tìm kiếm hoặc mở lệnh" aria-keyshortcuts="Control+K" className="flex h-10 w-full max-w-[420px] min-w-0 items-center justify-between gap-2.5 rounded-full border border-border/60 bg-surface px-4 text-text-muted shadow-xs transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:border-border-strong hover:shadow-sm active:scale-[0.99] focus-visible:border-accent">
              <div className="flex min-w-0 items-center gap-2.5 text-sm">
                <Icon.Search className="h-4 w-4 shrink-0 text-text-muted" />
                <span className="truncate">{isVip ? 'Tìm kiếm nhanh + Hỏi Gia sư AI Pro...' : 'Tìm từ vựng, ngữ pháp...'}</span>
              </div>
              <kbd className="hidden shrink-0 rounded-full border border-border/60 bg-subtle px-2 py-0.5 text-[11px] font-medium text-text-muted sm:inline-block">Ctrl K</kbd>
            </button>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {onOpenVip && (
            <button
              type="button"
              onClick={onOpenVip}
              className={`hidden h-9 items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-bold tracking-wide transition-[transform,box-shadow,border-color,background-color] duration-200 hover:-translate-y-0.5 active:scale-[0.98] xl:inline-flex ${
                isVip
                  ? 'border-[#C99B42]/65 bg-[#242D1E] text-[#F2C55C] shadow-xs hover:border-[#F2C55C]'
                  : 'border-border/70 bg-subtle/80 text-text-secondary hover:border-[#C99B42]/50 hover:text-text-primary'
              }`}
              title="Xem các gói DuDu Free & DuDuVip"
            >
              {isVip && <CrownIcon className="h-3.5 w-3.5" />}
              <span>{isVip ? 'DUDUVIP · 2× XP' : 'GÓI FREE'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('tutor')}
            className={`hidden h-9 items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-semibold transition-[transform,box-shadow,border-color,background-color] duration-200 hover:-translate-y-0.5 active:scale-[0.98] lg:inline-flex ${
              isVip
                ? 'border-[#8B68C9]/55 bg-[#241C35] text-[#C8A6F9] hover:border-[#B692F5]'
                : 'border-[#DCCDF5] bg-[#F4EEFC] text-[#6E44B8] hover:border-[#C2A9EE] dark:border-[#49376B] dark:bg-[#241B35] dark:text-[#C59FF8]'
            }`}
            title="Mở Gia sư Trúc AI"
          >
            <SparkBadgeIcon className="h-3.5 w-3.5" />
            <span>{isVip ? 'AI Pro: Không giới hạn' : 'AI: 10 lượt/ngày'}</span>
          </button>
          <button onClick={() => onNavigate('dashboard')} className="hidden h-9 items-center gap-1.5 rounded-full border border-border/60 bg-surface px-3 text-[12.5px] font-semibold text-text-primary shadow-xs transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-border-strong hover:shadow-sm active:scale-[0.98] focus-visible:ring-2 sm:inline-flex" title="Xem chuỗi ngày học" aria-label={`Chuỗi ${progress.streak} ngày`}><Icon.Flame className="h-4 w-4 text-accent-orange" /><span className="tabular-nums">{progress.streak}</span></button>
          <button onClick={() => onNavigate('dashboard')} className="hidden h-9 items-center gap-1.5 rounded-full border border-border/60 bg-surface px-3 text-[12.5px] font-semibold text-text-primary shadow-xs transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-border-strong hover:shadow-sm active:scale-[0.98] focus-visible:ring-2 sm:inline-flex" title="Xem XP" aria-label={`${progress.xp} điểm XP`}><Icon.Zap className="h-4 w-4 text-warning" /><span className="tabular-nums">{progress.xp} XP</span></button>
          <button onClick={onShortcuts} className="hidden h-9 w-9 place-items-center rounded-full border border-border/60 bg-surface text-[13px] font-semibold text-text-secondary shadow-xs transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-border-strong hover:bg-subtle hover:text-text-primary active:scale-[0.98] focus-visible:ring-2 md:grid" title="Phím tắt (Ctrl + /)" aria-label="Xem phím tắt">?</button>
          <button onClick={() => onThemeChange(nextTheme)} className="grid h-9 w-9 place-items-center rounded-full border border-border/60 bg-surface text-text-secondary shadow-xs transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-border-strong hover:bg-subtle hover:text-text-primary active:scale-[0.98] focus-visible:ring-2" title={`Giao diện: ${themeLabel} — bấm để đổi`} aria-label={`Giao diện đang ${themeLabel}, bấm để đổi`}>{themeMode === 'dark' ? <Icon.Moon className="h-[17px] w-[17px]" /> : <Icon.Sun className="h-[17px] w-[17px]" />}</button>
        </div>
      </div>
    </header>
  );
}

export function Sidebar({
  screen,
  progress,
  onNavigate,
  mobileOpen,
  onClose,
  cloud = null,
  onOpenAuth = null,
  isVip = false,
  onOpenVip = null,
}) {
  const primaryPractice = EXTRA_NAV.slice(0, 4);
  const secondaryPractice = EXTRA_NAV.slice(4);
  const isSecondaryActive = secondaryPractice.some((item) => item.id === screen);
  const [moreOpen, setMoreOpen] = useState(isSecondaryActive);
  const dueCount = useMemo(
    () => getDueEntries(progress?.srs || {}, ALL_GLOSSARY_ENTRIES).length,
    [progress?.srs],
  );

  useEffect(() => {
    if (isSecondaryActive) setMoreOpen(true);
  }, [isSecondaryActive]);

  const renderNavBtn = (item) => {
    const active = screen === item.id;
    return (
      <button
        key={item.id}
        onClick={() => onNavigate(item.id)}
        aria-current={active ? 'page' : undefined}
        className={`group relative flex w-full items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left text-[13.5px] transition-[background-color,color,border-color,transform] duration-200 ease-out active:scale-[0.98] ${
          active
            ? isVip
              ? 'border border-[#C99B42]/55 bg-[#1B2F24] font-semibold text-[#F7D47A] shadow-xs'
              : 'border border-accent/20 bg-accent-subtle/90 font-semibold text-accent shadow-xs'
            : 'border border-transparent font-medium text-text-secondary hover:bg-subtle/80 hover:text-text-primary'
        }`}
      >
        {active && (
          <span
            aria-hidden="true"
            className={`h-4 w-1 shrink-0 rounded-full ${isVip ? 'bg-[#F2C55C]' : 'bg-accent'}`}
          />
        )}
        <NavDuotoneIcon id={item.id} isVip={isVip} size="md" />
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
        {item.id === 'review' && dueCount > 0 && (
          <span className="shrink-0 rounded-full bg-[#FCEBEF] px-2 py-0.5 text-[10.5px] font-bold text-[#C84A67] tabular-nums dark:bg-[#3A1E27] dark:text-[#F38BA3]">
            {dueCount}
          </span>
        )}
        {item.id === 'tutor' && (
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${
              isVip
                ? 'bg-[#362B16] text-[#F2C55C]'
                : 'bg-[#F3EBFC] text-[#7B48C4] dark:bg-[#2B1F3F] dark:text-[#C69CF8]'
            }`}
          >
            {isVip ? 'PRO' : 'AI'}
          </span>
        )}
      </button>
    );
  };

  return (
    <>
      {mobileOpen && <button className="fixed inset-0 z-40 bg-black/45 lg:hidden" onClick={onClose} aria-label="Đóng menu" />}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-screen w-[238px] flex-col border-r border-border/60 bg-surface px-3 py-3.5 shadow-xs transition-transform duration-200 ease-out lg:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}
        aria-label="Menu chính"
      >
        {/* Branded DuDu Hán Ngữ Card (matches Figma Page 4 & 6) */}
        <div className="flex shrink-0 items-center justify-between gap-1.5">
          <button
            onClick={() => onNavigate('home')}
            className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl border p-2 text-left transition-[transform,border-color,background-color] duration-200 active:scale-[0.98] ${
              isVip
                ? 'border-[#C99B42]/55 bg-[#16271E] hover:border-[#F2C55C]'
                : 'border-[#D7E6D8] bg-[#F2F7F1] hover:border-accent/40 dark:border-border/70 dark:bg-subtle/80'
            }`}
            aria-label="Về trang chủ"
          >
            <span className={`h-9 w-9 shrink-0 overflow-hidden rounded-full border-2 shadow-xs ${isVip ? 'border-[#E3B452]' : 'border-white dark:border-border'}`}>
              <img src="/images/widgets/panda-boba-chill.jpg" alt="DuDu Panda" className="h-full w-full object-cover" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 truncate font-brand text-[17px] font-extrabold leading-tight tracking-tight">
                <span className={isVip ? 'text-[#FFF7E6]' : 'text-[#1D3E2A] dark:text-text-primary'}>DuDu</span>
                {isVip ? (
                  <span className="rounded-full bg-[#F2C55C] px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase leading-none text-[#132119]">
                    VIP
                  </span>
                ) : (
                  <span className="text-[13px] font-bold text-[#B8762E] dark:text-warm">Hán Ngữ</span>
                )}
              </span>
              <span className="block truncate text-[10.5px] font-medium text-text-muted">
                {isVip ? 'Imperial Jade Edition' : 'Gói Miễn Phí · Free'}
              </span>
            </span>
          </button>
          <button onClick={onClose} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-text-muted transition-[background-color,color] duration-200 ease-out hover:bg-subtle hover:text-text-primary lg:hidden" aria-label="Đóng menu">
            <Icon.X />
          </button>
        </div>

        <nav aria-label="Menu chính" className="mt-3 flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
          <div className="px-3 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-text-muted">Chính</div>
          <div className="space-y-0.5">
            {NAV_ITEMS.map(renderNavBtn)}
          </div>
          <div className="mb-1 mt-3.5 px-3 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-text-muted">Luyện tập</div>
          <div className="space-y-0.5">
            {primaryPractice.map(renderNavBtn)}
            <button type="button" onClick={() => setMoreOpen((v) => !v)} aria-expanded={moreOpen} className="flex w-full items-center gap-2.5 rounded-2xl px-3 py-2 text-left text-[13px] font-medium text-text-muted transition-[background-color,color] duration-200 hover:bg-subtle/80 hover:text-text-primary">
              <Icon.ChevronRight className={`h-4 w-4 transition-transform duration-200 ease-out ${moreOpen ? 'rotate-90' : ''}`} />
              <span className="truncate">{moreOpen ? 'Thu gọn kỹ năng' : `Kỹ năng khác (${secondaryPractice.length})`}</span>
            </button>
            {moreOpen && (
              <div className="space-y-0.5 pl-1.5">
                {secondaryPractice.map(renderNavBtn)}
              </div>
            )}
          </div>
        </nav>

        <div className="mt-auto shrink-0 space-y-2 border-t border-border/50 pt-3">
          {onOpenVip && (
            isVip ? (
              <button
                type="button"
                onClick={onOpenVip}
                className="w-full rounded-2xl border border-[#C99B42]/60 bg-[#16271E] px-3 py-2.5 text-left shadow-xs transition-[transform,border-color,background-color] duration-200 hover:border-[#F2C55C] hover:bg-[#1C3226] active:scale-[0.98]"
              >
                <span className="flex items-center gap-2">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#332914] text-[#F2C55C]">
                    <CrownIcon className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-brand text-[13px] font-extrabold text-[#F2C55C]">DuDu · VIP #1</span>
                    <span className="block truncate text-[10.5px] text-[#B8CEBF]">2× XP Boost · AI Pro Bật</span>
                  </span>
                </span>
              </button>
            ) : (
              <div className="rounded-2xl border border-[#243B2D] bg-[#14241B] p-3 text-[#FAF4E8] shadow-sm">
                <div className="flex items-center gap-2">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#352A15] text-[#F2C55C]">
                    <CrownIcon className="h-3.5 w-3.5" />
                  </span>
                  <span className="font-brand text-[14px] font-extrabold text-[#F2C55C]">Lên DuDuVip</span>
                </div>
                <button
                  type="button"
                  onClick={onOpenVip}
                  className="mt-2.5 w-full rounded-full bg-[#F2C55C] py-1.5 text-center text-[11.5px] font-extrabold text-[#132119] transition-[background-color,transform] duration-150 hover:bg-[#FFD675] active:scale-[0.98]"
                >
                  Mở khóa giao diện VIP →
                </button>
              </div>
            )
          )}
          {cloud?.serverAvailable && !cloud.authenticated && (
            <button onClick={() => { onClose(); onOpenAuth?.('login'); }} className="btn-outline flex w-full items-center justify-center gap-2 rounded-full py-2 text-xs">
              <Icon.Cloud className="h-4 w-4 text-accent" />
              <span>Đăng nhập đồng bộ</span>
            </button>
          )}
          <button onClick={() => onNavigate('dashboard')} className="flex w-full min-w-0 items-center gap-2.5 rounded-2xl p-2 text-left transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:bg-subtle active:scale-[0.98]">
            <span className={`h-9 w-9 shrink-0 overflow-hidden rounded-full border ${isVip ? 'border-[#E3B452]' : 'border-border/60 bg-accent-2-subtle'}`}>
              <img src="/images/widgets/panda-cheer-jiayou.jpg" alt="Ảnh đại diện học viên" className="h-full w-full object-cover" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-text-primary">{cloud?.user?.displayName || progress.profile?.name || 'Học viên'}</span>
              <span className="block truncate text-[11px] text-text-muted">{cloud?.authenticated ? `@${cloud.user?.username} · ${cloud.syncState === 'syncing' ? 'Đang đồng bộ' : 'Đám mây'}` : `${isVip ? 'DuDuVip' : 'Tài khoản Free'} · Lv.${Math.max(1, Math.floor((progress.xp || 0) / 250) + 1)}`}</span>
            </span>
            <Icon.Settings className="h-[17px] w-[17px] shrink-0 text-text-muted" />
          </button>
        </div>
      </aside>
    </>
  );
}

function WordOfTheDayCard({ isVip, panelClass }) {
  const daySeed = new Date().getDate() + new Date().getMonth() * 31;
  const [offset, setOffset] = useState(0);
  const [saved, setSaved] = useState(false);
  const word = DAILY_GOLD_WORDS[(daySeed + offset) % DAILY_GOLD_WORDS.length];

  return (
    <section className={panelClass}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <NavDuotoneIcon id="learn" isVip={isVip} size="sm" />
          <h3 className="text-[13.5px] font-bold text-text-primary">Từ vựng Vàng hôm nay</h3>
        </div>
        <button
          type="button"
          onClick={() => setSaved((v) => !v)}
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-[background-color,color] duration-150 ${
            saved
              ? 'bg-success-subtle text-success'
              : 'bg-accent-purple-subtle text-accent-purple hover:opacity-90'
          }`}
        >
          {saved ? 'Đã lưu ✓' : '+ Lưu'}
        </button>
      </div>
      <div className="mt-2.5 flex items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <span className="font-hanzi text-2xl font-bold text-text-primary" lang="zh-Hans">{word.zh}</span>
          <span className="font-mono text-xs font-medium text-accent">{word.pinyin}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => speak(word.zh, 'zh-CN', 0.85)}
            aria-label={`Nghe từ ${word.zh}`}
            className="grid h-7 w-7 place-items-center rounded-full border border-border/60 bg-subtle text-accent transition-colors hover:bg-accent-subtle"
          >
            <SoundWaveIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => { setOffset((n) => n + 1); setSaved(false); }}
            aria-label="Đổi từ vựng vàng"
            className="grid h-7 w-7 place-items-center rounded-full border border-border/60 bg-subtle text-text-muted transition-colors hover:text-text-primary"
          >
            <Icon.Refresh className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">{word.vi}</p>
    </section>
  );
}

export function RightPanel({ progress, onNavigate, pomodoro, showStackedBelowXl = false, isVip = false }) {
  const goal = Math.max(1, Number(progress.dailyGoal) || 20);
  const done = Math.max(0, Number(progress.todayCount) || 0);
  const goalPercent = Math.min(100, Math.round((done / goal) * 100));
  const circumference = 2 * Math.PI * 38;
  const dueCount = getDueEntries(progress.srs || {}, ALL_GLOSSARY_ENTRIES).length;
  const lastSeven = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    const key = localDate(date);
    return { key, label: ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][date.getDay()], active: Boolean(progress.studyDays?.[key]?.questions || progress.studyDays?.[key]?.xp), today: index === 6 };
  });
  const monday = new Date();
  monday.setHours(12, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const thisWeekXp = Number(progress.weeklyXP?.[getWeekKey(monday)]) || 0;
  const streakTarget = progress.streak < 3 ? 3 : progress.streak < 7 ? 7 : 10;
  const panelClass = `rounded-3xl border bg-surface px-5 py-4 shadow-sm transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:shadow-md ${
    isVip ? 'border-[#C99B42]/40 hover:border-[#F2C55C]/65' : 'border-border/60 hover:border-border-strong'
  }`;
  const asideClass = showStackedBelowXl
    ? 'mx-auto w-full max-w-[840px] px-4 pb-24 pt-2 sm:px-6 lg:px-8 lg:pb-12 xl:mx-0 xl:w-full xl:max-w-none xl:shrink-0 xl:px-0 xl:pb-20 xl:pt-5'
    : 'hidden w-full shrink-0 pb-20 pt-5 xl:block';
  return (
    <aside className={asideClass} aria-label="Bảng tiến độ">
      <div className={showStackedBelowXl ? 'grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-1 xl:gap-3.5' : 'space-y-3.5'}>
        <section className={panelClass}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {isVip ? <CrownIcon className="h-[17px] w-[17px] text-[#F2C55C]" /> : <Icon.Target className="h-[17px] w-[17px] text-accent" />}
              <h2 className="font-serif text-[16px] font-semibold text-text-primary">
                {isVip ? 'Mục tiêu VIP hôm nay' : 'Tiến độ hôm nay'}
              </h2>
            </div>
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${isVip ? 'bg-[#332A15] text-[#F2C55C]' : 'bg-subtle text-text-muted'}`}>
              {isVip ? '2× XP' : `${thisWeekXp} XP tuần`}
            </span>
          </div>

          <div className="mt-3 flex items-center gap-4">
            <div className="relative h-[80px] w-[80px] shrink-0">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 100 100" role="img" aria-label={`Đã đạt ${goalPercent}% mục tiêu hôm nay`}>
                <defs>
                  <linearGradient id="goalRing" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="var(--accent)" />
                    <stop offset="100%" stopColor="var(--accent-2)" />
                  </linearGradient>
                </defs>
                <circle cx="50" cy="50" r="38" fill="none" stroke="var(--bg-tertiary)" strokeWidth="7.5" />
                <circle cx="50" cy="50" r="38" fill="none" stroke="url(#goalRing)" strokeWidth="7.5" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - goalPercent / 100)} style={{ '--ring-length': circumference }} className="animate-ring-progress" />
              </svg>
              <span className="absolute inset-0 grid place-items-center font-sans text-[15px] font-bold text-text-primary tabular-nums">{goalPercent}%</span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="flex items-baseline gap-1 whitespace-nowrap font-sans tabular-nums">
                <span className="text-2xl font-bold leading-none tracking-tight text-text-primary">{done}</span>
                <span className="text-sm font-medium text-text-muted">/ {goal}</span>
              </p>
              <p className="mt-1 text-xs text-text-muted">câu hôm nay</p>
              <p className="mt-1.5 text-xs font-semibold text-accent">{goalPercent >= 100 ? 'Đã hoàn thành!' : goalPercent >= 60 ? 'Sắp chạm mục tiêu!' : done === 0 ? 'Bắt đầu một câu nào!' : 'Cố lên, sắp xong rồi!'}</p>
            </div>
          </div>

          <div className="mt-3 border-t border-border/50 pt-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Icon.Flame className="h-3.5 w-3.5 text-accent-orange" />
                <span className="text-xs font-semibold text-text-primary tabular-nums">Chuỗi {progress.streak} ngày</span>
                <span title="Khiên tự động giữ chuỗi nếu lỡ nghỉ 1 ngày" className="inline-flex items-center gap-1 rounded-full bg-accent-2-subtle px-2 py-0.5 text-[10px] font-semibold text-accent-2 tabular-nums">
                  <ShieldCheckIcon className="h-3 w-3" />
                  <span>{isVip ? 'Vô hạn' : `${progress.streakFreezes ?? 1}/1 Free`}</span>
                </span>
              </div>
              <span className="text-[11px] font-medium text-text-muted">7 ngày qua</span>
            </div>
            <div className="mt-2 grid grid-cols-7 gap-1">
              {lastSeven.map((day) => (
                <div key={day.key} className="text-center">
                  <span className="block text-[10px] font-medium uppercase text-text-muted">{day.label}</span>
                  <span title={day.key} className={`mx-auto mt-1.5 grid h-7 w-7 place-items-center rounded-full border ${day.active ? 'border-accent bg-accent text-[var(--on-accent)] shadow-xs' : day.today ? 'streak-today border-accent bg-accent-subtle/60 text-accent dark:bg-accent/15' : 'border-border/80 bg-bg-tertiary/70 text-text-muted dark:border-white/15 dark:bg-white/[0.06]'}`}>{day.active && <Icon.Check className="h-3.5 w-3.5" />}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-border/50 pt-2.5 text-[11px] text-text-muted">
              <span className="truncate tabular-nums">{progress.achievements.length} huy hiệu · mốc {streakTarget} ngày</span>
              <button type="button" onClick={() => onNavigate('dashboard')} className="shrink-0 rounded-full px-1.5 py-0.5 font-semibold text-accent transition-[background-color,color,transform] duration-200 ease-out hover:bg-accent-subtle hover:text-accent-hover active:scale-[0.98] focus-visible:ring-2">Chi tiết →</button>
            </div>
          </div>
        </section>

        <div className="space-y-3.5">
          <section className={dueCount > 0 ? 'rounded-3xl border border-accent/25 bg-accent-subtle/75 px-5 py-4 shadow-sm transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:border-accent/40 hover:shadow-md' : panelClass}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className={`text-[11px] font-semibold uppercase tracking-wider ${dueCount > 0 ? 'text-accent' : 'text-text-muted'}`}>Ôn tập thông minh</p>
                <h3 className="mt-1 font-sans text-base font-semibold leading-snug text-text-primary tabular-nums">{dueCount > 0 ? `${dueCount} từ đến hạn` : 'Chưa có từ cần ôn'}</h3>
                <p className="mt-1 text-pretty text-xs leading-relaxed text-text-secondary">{dueCount > 0 ? 'Ôn đúng lúc giúp nhớ lâu gấp đôi.' : 'Đọc xong một bài, từ mới sẽ tự vào lịch ôn.'}</p>
              </div>
              <NavDuotoneIcon id="review" isVip={isVip} size="md" />
            </div>
            <button type="button" onClick={() => onNavigate('review')} className={`${dueCount > 0 ? 'btn-primary' : 'btn-soft'} mt-3 w-full rounded-full py-2 text-xs active:scale-[0.98] focus-visible:ring-2`}>
              {dueCount > 0 ? 'Ôn ngay' : 'Xem sổ ôn tập'}
            </button>
          </section>

          {pomodoro && <PomodoroCard pomodoro={pomodoro} />}

          <WordOfTheDayCard isVip={isVip} panelClass={panelClass} />
        </div>
      </div>
    </aside>
  );
}
