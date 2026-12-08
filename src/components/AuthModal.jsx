import { useEffect, useState } from 'react';
import { recoverAccountPassword } from '../lib/apiClient.js';
import { signInWithPassword, signUpWithPassword } from '../lib/cloudSync.js';
import useDialogA11y from '../lib/useDialogA11y.js';
import { Icon } from './StudyUi.jsx';
import { ShieldCheckIcon, SparkBadgeIcon } from './WidgetIcons.jsx';

export default function AuthModal({ isOpen, initialMode = 'login', onClose, onAuthenticated }) {
  const [mode, setMode] = useState(initialMode);
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showOnLeaderboard, setShowOnLeaderboard] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const trapRef = useDialogA11y(isOpen, onClose);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setError('');
      setNotice('');
      setPassword('');
      setConfirmPassword('');
      setRecoveryCode('');
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    if (mode === 'recover') {
      if (password !== confirmPassword) {
        setError('Mật khẩu xác nhận chưa khớp.');
        return;
      }
      setBusy(true);
      try {
        const res = await recoverAccountPassword({
          identifier: identifier.trim(),
          recoveryCode: recoveryCode.trim(),
          newPassword: password,
        });
        setRecoveryCode('');
        setConfirmPassword('');
        setPassword('');
        setMode('login');
        setNotice(res.message || 'Đã đặt lại mật khẩu. Hãy đăng nhập lại.');
      } catch (cause) {
        setError(cause?.message || 'Không khôi phục được tài khoản.');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (mode === 'register') {
      if (password !== confirmPassword) {
        setError('Mật khẩu xác nhận chưa khớp.');
        return;
      }
      setBusy(true);
      try {
        const user = await signUpWithPassword(
          { username: username.trim(), displayName: displayName.trim() || username.trim(), email: email.trim(), password, showOnLeaderboard },
          { onCloudDataApplied: onAuthenticated },
        );
        onAuthenticated?.({ user, justSignedUp: true });
        onClose();
      } catch (cause) {
        setError(cause?.message || 'Không tạo được tài khoản.');
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      const user = await signInWithPassword(
        { identifier: identifier.trim(), password },
        { onCloudDataApplied: onAuthenticated },
      );
      onAuthenticated?.({ user, justSignedIn: true });
      onClose();
    } catch (cause) {
      setError(cause?.message || 'Đăng nhập chưa thành công.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop fixed inset-0 z-[125] flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm sm:p-5"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section
        ref={trapRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        className="animate-modal-in grid max-h-[92vh] w-full max-w-[820px] overflow-hidden rounded-3xl border border-border bg-bg-secondary shadow-xl md:grid-cols-[340px_1fr]"
      >
        {/* Left Branded Split Artwork Panel (matches Figma Page 5) */}
        <div className="relative hidden flex-col justify-between overflow-hidden bg-[#132119] p-6 text-white md:flex">
          <img
            src={mode === 'register' ? '/images/hero-panda-banner-dark.webp' : '/images/hero-panda-banner.webp'}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[76%_center]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0E1A13]/40 via-[#0E1A13]/20 to-[#0B1510]/95"
          />

          <div className="relative z-10 inline-flex w-fit items-center gap-2 rounded-full bg-white/95 py-1.5 pl-1.5 pr-3.5 text-[#1B2820] shadow-md">
            <img
              src="/images/widgets/panda-boba-chill.jpg"
              alt="DuDu Panda"
              className="h-7 w-7 rounded-full object-cover"
            />
            <span className="font-brand text-[15px] font-extrabold leading-none">
              <span className="text-[#1D3B28]">DuDu</span>{' '}
              <span className="text-[#B8762E]">Hán Ngữ</span>
            </span>
          </div>

          <div className="relative z-10 rounded-2xl border border-white/15 bg-[#0F1C15]/90 p-4 shadow-lg backdrop-blur-md">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#F2C55C] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#132119]">
              <SparkBadgeIcon className="h-3 w-3" />
              <span>Đồng bộ đa thiết bị · Học mọi lúc</span>
            </span>
            <p className="mt-2 font-brand text-lg font-extrabold leading-snug text-white">
              Mỗi ngày 5 phút cùng Trúc — chinh phục tiếng Trung thật chill!
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5 text-[10.5px] font-semibold text-[#D6E6DC]">
              <span className="rounded-full bg-white/10 px-2.5 py-1">12,400+ học viên</span>
              <span className="rounded-full bg-white/10 px-2.5 py-1">Thuật toán SM-2</span>
              <span className="rounded-full bg-white/10 px-2.5 py-1">Gia sư Trúc AI</span>
            </div>
          </div>
        </div>

        {/* Right Form Column */}
        <div className="max-h-[92vh] overflow-y-auto p-6 sm:p-7">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-accent">Tài khoản DuDu</p>
              <h2 id="auth-modal-title" className="mt-1 font-brand text-2xl font-extrabold text-text-primary">
                {mode === 'login' ? 'Chào mừng trở lại!' : mode === 'recover' ? 'Khôi phục mật khẩu' : 'Tạo tài khoản mới'}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng cửa sổ tài khoản"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-bg-tertiary text-text-muted transition-colors hover:text-text-primary"
            >
              <Icon.X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-1 rounded-full border border-border/60 bg-bg-tertiary p-1" role="tablist" aria-label="Chế độ tài khoản">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => { setMode('login'); setError(''); }}
              className={`rounded-full py-2 text-sm font-semibold transition-[background-color,color] duration-150 ${mode === 'login' ? 'bg-bg-secondary text-accent shadow-xs' : 'text-text-muted hover:text-text-primary'}`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => { setMode('register'); setError(''); }}
              className={`rounded-full py-2 text-sm font-semibold transition-[background-color,color] duration-150 ${mode === 'register' ? 'bg-bg-secondary text-accent shadow-xs' : 'text-text-muted hover:text-text-primary'}`}
            >
              Đăng ký mới
            </button>
          </div>

          <form onSubmit={submit} className="mt-4 space-y-3.5">
            {(mode === 'login' || mode === 'recover') ? (
              <>
                <label className="block text-sm font-medium">
                  Tên đăng nhập hoặc email
                  <input
                    name="identifier"
                    autoFocus
                    required
                    autoComplete="username"
                    value={identifier}
                    onChange={(event) => setIdentifier(event.target.value)}
                    placeholder="vd: minhthu hoặc email@domain.com"
                    className="input mt-1.5 w-full rounded-xl"
                  />
                </label>
                {mode === 'recover' && (
                  <label className="block text-sm font-medium">
                    Mã khôi phục một lần
                    <input
                      name="recoveryCode"
                      required
                      value={recoveryCode}
                      onChange={(event) => setRecoveryCode(event.target.value)}
                      placeholder="XXXX-XXXX-XXXX-XXXX"
                      className="input mt-1.5 w-full rounded-xl font-mono uppercase tracking-wider"
                    />
                  </label>
                )}
              </>
            ) : (
              <>
                <label className="block text-sm font-medium">
                  Tên đăng nhập
                  <input
                    name="username"
                    autoFocus
                    required
                    minLength={3}
                    maxLength={32}
                    autoComplete="username"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    placeholder="3–32 ký tự (chữ, số, _ . -)"
                    className="input mt-1.5 w-full rounded-xl"
                  />
                </label>
                <label className="block text-sm font-medium">
                  Tên hiển thị
                  <input
                    name="displayName"
                    maxLength={60}
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    placeholder="Tên hiển thị trên hồ sơ & bảng xếp hạng"
                    className="input mt-1.5 w-full rounded-xl"
                  />
                </label>
                <label className="block text-sm font-medium">
                  Email <span className="font-normal text-text-muted">(không bắt buộc)</span>
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="ban@example.com"
                    className="input mt-1.5 w-full rounded-xl"
                  />
                </label>
              </>
            )}

            <label className="block text-sm font-medium">
              {mode === 'recover' ? 'Mật khẩu mới' : 'Mật khẩu'}
              <input
                name="password"
                type="password"
                required
                minLength={mode === 'login' ? undefined : 8}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={mode === 'login' ? 'Mật khẩu' : 'Ít nhất 8 ký tự'}
                className="input mt-1.5 w-full rounded-xl"
              />
            </label>

            {(mode === 'register' || mode === 'recover') && (
              <label className="block text-sm font-medium">
                Nhập lại mật khẩu
                <input
                  name="confirmPassword"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Nhập lại mật khẩu"
                  className="input mt-1.5 w-full rounded-xl"
                />
              </label>
            )}

            {mode === 'register' && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-bg-primary/60 px-3 py-2.5 text-sm">
                <input
                  type="checkbox"
                  name="showOnLeaderboard"
                  checked={showOnLeaderboard}
                  onChange={(event) => setShowOnLeaderboard(event.target.checked)}
                  className="mt-0.5 accent-[var(--accent)]"
                />
                <span>
                  <span className="font-semibold">Hiện tên tôi trên Bảng xếp hạng cộng đồng</span>
                  <span className="block text-xs text-text-muted">Người khác sẽ thấy tên hiển thị và XP của bạn. Có thể đổi bất cứ lúc nào trong Hồ sơ.</span>
                </span>
              </label>
            )}

            {notice && (
              <p role="status" className="rounded-xl bg-success-subtle px-3.5 py-2.5 text-sm text-success">
                {notice}
              </p>
            )}

            {error && (
              <p role="alert" className="rounded-xl bg-error-subtle px-3.5 py-2.5 text-sm text-error">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              aria-busy={busy}
              className="btn-primary inline-flex w-full items-center justify-center gap-2 rounded-full py-2.5"
            >
              {busy && <span className="spinner" aria-hidden="true" />}
              {busy
                ? (mode === 'login' ? 'Đang đăng nhập...' : mode === 'recover' ? 'Đang đặt lại...' : 'Đang tạo tài khoản...')
                : (mode === 'login' ? 'Đăng nhập & Đồng bộ Cloud →' : mode === 'recover' ? 'Đặt lại mật khẩu' : 'Tạo tài khoản & Đồng bộ →')}
            </button>

            <div className="flex items-start gap-2 rounded-xl border border-accent/20 bg-accent-subtle px-3 py-2.5 text-xs leading-relaxed text-text-secondary">
              <ShieldCheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <span>Tiến độ học, SRS, ghi chú và khóa học đang có trên máy sẽ được <strong>tự động gộp & sao lưu</strong> lên Cloud — không lo mất XP!</span>
            </div>

            {mode === 'login' && (
              <button
                type="button"
                onClick={() => { setMode('recover'); setError(''); setNotice(''); setPassword(''); setConfirmPassword(''); }}
                className="w-full text-center text-xs font-medium text-accent hover:underline"
              >
                Quên mật khẩu? Dùng mã khôi phục
              </button>
            )}
            {mode === 'recover' && (
              <button
                type="button"
                onClick={() => { setMode('login'); setError(''); setNotice(''); }}
                className="w-full text-center text-xs font-medium text-text-muted hover:text-text-primary"
              >
                ← Quay lại đăng nhập
              </button>
            )}
          </form>
        </div>
      </section>
    </div>
  );
}
