import { useEffect, useId, useRef, useState } from 'react';
import { EXTRA_NAV, Icon, NAV_ITEMS } from './StudyUi.jsx';

const artDir = '/images/duduvip-v2';
const iconSizes = {
  arrow: 16, audio: 17, chevron: 17, clock: 17, down: 16, file: 17,
  flame: 17, logout: 18, mic: 17, 'nav-dot': 8, 'nav-dot-active': 8,
  search: 18, sun: 17,
};

export function LightDashboardIcon({ name }) {
  const size = iconSizes[name];
  return <img src={`${artDir}/${name}.svg`} alt="" width={size} height={size} className="shrink-0" />;
}

export function LightDashboardHeader({ onMenu, onSearch, onThemeChange, hidden, progress = null, signedIn = false, onOpenAuth = null, onNavigate = null }) {
  return (
    <header className={`dudu-light-header app-header transition-transform duration-200 ${hidden ? '-translate-y-full' : ''}`}>
      <div className="dudu-light-header-inner">
        <button type="button" onClick={onMenu} className="dudu-light-theme px-3 lg:hidden" aria-label="Mở menu">
          <span className="space-y-1" aria-hidden="true"><span className="block h-px w-4 bg-current" /><span className="block h-px w-4 bg-current" /><span className="block h-px w-4 bg-current" /></span>
        </button>
        <button type="button" onClick={onSearch} className="dudu-light-search" aria-keyshortcuts="Control+K">
          <LightDashboardIcon name="search" />
          <span className="flex-1 truncate text-left">Tìm kiếm nhanh</span>
          <kbd className="hidden shrink-0 font-sans text-xs font-semibold sm:inline">Ctrl K</kbd>
        </button>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {progress && onNavigate && (
            <>
              <button type="button" onClick={() => onNavigate('dashboard')} className="dudu-light-theme hidden sm:inline-flex" aria-label={`Chuỗi ${Number(progress.streak) || 0} ngày`} title="Chuỗi ngày học">
                <LightDashboardIcon name="flame" />
                <span className="tabular-nums">{Number(progress.streak) || 0}</span>
              </button>
              <button type="button" onClick={() => onNavigate('dashboard')} className="dudu-light-theme hidden md:inline-flex" aria-label={`${Number(progress.xp) || 0} điểm XP`} title="Điểm XP">
                <Icon.Zap className="h-4 w-4 text-warning" />
                <span className="tabular-nums">{Number(progress.xp) || 0} XP</span>
              </button>
            </>
          )}
          <button type="button" onClick={() => onThemeChange('dark')} className="dudu-light-theme" aria-label="Chuyển sang giao diện Tối">
            <LightDashboardIcon name="sun" />
            <span className="hidden sm:inline">Giao diện sáng</span>
          </button>
          {!signedIn && onOpenAuth && (
            <button type="button" onClick={() => onOpenAuth('login')} className="btn-primary dudu-light-header-login">Đăng nhập</button>
          )}
        </div>
      </div>
    </header>
  );
}

function LightAccountMenu({ name, isVip, onSignOut, onCloseSidebar, onOpenProfile }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const logoutRef = useRef(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return undefined;
    logoutRef.current?.focus();
    const closeOutside = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const logout = async () => {
    setBusy(true);
    try {
      if (await onSignOut()) onCloseSidebar();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={containerRef} className="relative mt-auto" onBlur={(event) => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button ref={triggerRef} type="button" aria-label="Tài khoản" aria-controls={panelId} aria-expanded={open} onClick={() => setOpen((value) => !value)} className="dudu-light-account">
        <img src={`${artDir}/avatar.png`} alt="" width="38" height="38" className="shrink-0 rounded-full" />
        <span className="min-w-0 flex-1 text-left">
          <span className="block truncate text-sm font-bold text-text-primary">{name}</span>
          <span className="block text-xs text-text-secondary">Tài khoản</span>
        </span>
        <LightDashboardIcon name="down" />
      </button>
      {open && (
        <div className="dudu-light-account-panel" id={panelId}>
          <div className="flex min-w-0 items-center gap-2.5 px-2.5 py-1.5">
            <img src={`${artDir}/menu-avatar.png`} alt="" width="34" height="34" className="shrink-0 rounded-full" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-text-primary">{name}</p>
              <p className="text-xs text-text-secondary">{isVip ? 'Thành viên DuDuVIP' : 'Tài khoản DuDu'}</p>
            </div>
          </div>
          <div className="my-1.5 border-t border-border" />
          <button type="button" onClick={() => { setOpen(false); onOpenProfile?.(); onCloseSidebar(); }} className="dudu-light-menu-item">
            <Icon.User className="h-[18px] w-[18px]" />
            Hồ sơ & Cài đặt
          </button>
          <button ref={logoutRef} type="button" onClick={logout} disabled={busy} className="dudu-light-logout">
            <LightDashboardIcon name="logout" />
            {busy ? 'Đang đăng xuất…' : 'Đăng xuất'}
          </button>
        </div>
      )}
    </div>
  );
}

const PRIMARY_PRACTICE = ['community', 'tutor', 'exam', 'boss'];
const signedNav = [...NAV_ITEMS, ...EXTRA_NAV.filter(({ id }) => PRIMARY_PRACTICE.includes(id))];
const moreNav = EXTRA_NAV.filter(({ id }) => !PRIMARY_PRACTICE.includes(id));
const guestNav = [...NAV_ITEMS, ...EXTRA_NAV.filter(({ id }) => ['community', 'tutor'].includes(id))];

export function LightDashboardSidebar({ mobileOpen, onClose, onNavigate, user, isVip, onOpenVip, onSignOut, onOpenAuth, screen = 'home' }) {
  const signedIn = Boolean(user);
  const nav = signedIn ? signedNav : guestNav;
  const activeInMore = moreNav.some(({ id }) => id === screen);
  const [moreOpen, setMoreOpen] = useState(activeInMore);
  useEffect(() => { if (activeInMore) setMoreOpen(true); }, [activeInMore]);
  const go = (id) => { onNavigate(id); onClose(); };
  const renderItem = ({ id, label }) => (
    <button key={id} type="button" onClick={() => go(id)} aria-current={id === screen ? 'page' : undefined}>
      <LightDashboardIcon name={id === screen ? 'nav-dot-active' : 'nav-dot'} />
      {label}
    </button>
  );

  return (
    <>
      {mobileOpen && <button type="button" className="fixed inset-0 z-40 bg-black/45 lg:hidden" onClick={onClose} aria-label="Đóng menu" />}
      <aside className={`dudu-light-sidebar ${signedIn && isVip ? 'dudu-light-vip' : ''} ${mobileOpen ? 'visible translate-x-0' : 'invisible -translate-x-full'} lg:visible lg:translate-x-0`} aria-label="Menu chính">
        <div className="flex items-center">
          <button type="button" className="flex min-w-0 flex-1 items-center gap-2.5 pl-1.5 text-left" onClick={() => onNavigate('home')} aria-label="Về trang chủ">
            <img src={`${artDir}/logo.png`} alt="" width="44" height="44" className="shrink-0 rounded-full" />
            <span className="min-w-0">
              <span className="dudu-light-title block whitespace-nowrap text-xl leading-[1.15]">DuDu Hán Ngữ</span>
              {signedIn && isVip
                ? <span className="dudu-light-badge mt-1">DuDuVIP</span>
                : <span className="block text-xs text-text-secondary">Học tiếng Trung</span>}
            </span>
          </button>
          <button type="button" onClick={onClose} className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-text-secondary lg:hidden" aria-label="Đóng menu">
            <Icon.X className="h-4 w-4" />
          </button>
        </div>
        <nav className="dudu-light-nav" aria-label="Điều hướng học tập">
          {nav.map(renderItem)}
          {signedIn && (
            <>
              <button type="button" onClick={() => setMoreOpen((value) => !value)} aria-expanded={moreOpen} className="dudu-light-nav-more">
                <LightDashboardIcon name="nav-dot" />
                {moreOpen ? 'Thu gọn luyện tập' : `Kỹ năng khác (${moreNav.length})`}
              </button>
              {moreOpen && moreNav.map(renderItem)}
            </>
          )}
          {signedIn && !isVip && <button type="button" onClick={onOpenVip}>Xem trước DuDuVIP</button>}
        </nav>
        {signedIn
          ? <LightAccountMenu key={user.id} name={user.displayName || user.username || 'DuDu'} isVip={isVip} onSignOut={onSignOut} onCloseSidebar={onClose} onOpenProfile={() => onNavigate('dashboard')} />
          : onOpenAuth && (
            <div className="mt-auto grid gap-2">
              <button type="button" className="btn-primary dudu-light-primary w-full" onClick={() => { onOpenAuth('login'); onClose(); }}>Đăng nhập</button>
              <button type="button" className="btn-secondary dudu-light-secondary w-full" onClick={() => { onOpenAuth('register'); onClose(); }}>Tạo tài khoản</button>
            </div>
          )}
      </aside>
    </>
  );
}
