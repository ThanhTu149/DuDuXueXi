import { useState } from 'react';
import useDialogA11y from '../lib/useDialogA11y.js';
import { Icon } from './StudyUi.jsx';
import { CrownIcon, ShieldCheckIcon, SparkBadgeIcon } from './WidgetIcons.jsx';

const PLANS = [
  {
    id: 'free',
    eyebrow: 'GÓI CƠ BẢN',
    name: 'DuDu Free',
    monthly: '0đ',
    yearly: '0đ',
    period: '/ mãi mãi',
    desc: 'Đủ dùng để làm quen và hoàn thành 10 bài giáo trình cơ bản.',
    features: [
      '10 bài Hán Ngữ Tập 2 đầy đủ',
      'Lịch ôn tập SM-2 tiêu chuẩn',
      '1 Khiên Streak Freeze bảo vệ chuỗi',
      'Gia sư Trúc AI theo hạn mức dùng chung mỗi ngày',
      'Đồng bộ tiến độ qua Cloud SQLite',
    ],
  },
  {
    id: 'vip',
    eyebrow: 'PHỔ BIẾN NHẤT · -40%',
    name: 'DuDuVip',
    monthly: '79.000đ',
    yearly: '49.000đ',
    period: '/ tháng',
    yearlyNote: '(588k/năm)',
    desc: 'Dành cho học viên muốn bứt tốc HSK 2–4 & giao diện Ngọc Lục Bảo độc quyền.',
    highlight: true,
    features: [
      'Giao diện Imperial Jade & Champagne Gold toàn app',
      'Gia sư Trúc AI Pro không giới hạn',
      'Nhập PDF / DOCX sinh bài học tự động 3×',
      'Chấm phát âm AI chi tiết từng thanh điệu',
      'Khiên Streak Freeze vô hạn + Huy hiệu Vương miện',
      'Mở khóa toàn bộ bộ từ lóng Gen Z & Chế độ Cay',
    ],
  },
  {
    id: 'team',
    eyebrow: 'TIẾT KIỆM · 3–5 BẠN',
    name: 'DuDuVip Nhóm',
    monthly: '45.000đ',
    yearly: '29.000đ',
    period: '/ bạn / tháng',
    desc: 'Lập nhóm bạn cùng lớp cày tiếng Trung, chia sẻ tài liệu chung.',
    features: [
      'Toàn bộ đặc quyền của gói DuDuVip',
      'Kho khóa học & tài liệu dùng chung cho nhóm',
      'Bảng xếp hạng & thử thách chuỗi riêng tư',
      'Quản lý thành viên linh hoạt trong 1 chạm',
      'Hỗ trợ xuất báo cáo tiến độ học tập',
    ],
  },
];

export default function DuDuVipModal({ isOpen, isVip, onClose, onSetVip }) {
  const [billing, setBilling] = useState('yearly');
  const trapRef = useDialogA11y(isOpen, onClose);

  if (!isOpen) return null;

  const activateVip = () => {
    onSetVip?.(true);
    onClose();
  };

  const switchToFree = () => {
    onSetVip?.(false);
    onClose();
  };

  return (
    <div
      className="modal-backdrop fixed inset-0 z-[130] flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm sm:p-5"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section
        ref={trapRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="duduvip-modal-title"
        className="animate-modal-in relative max-h-[92vh] w-full max-w-[960px] overflow-y-auto rounded-3xl border border-[#C99B42]/45 bg-[#FAF8F2] p-4 shadow-xl sm:p-6 dark:bg-[#0E1912]"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng bảng gói DuDuVip"
          className="absolute right-4 top-4 z-20 grid h-9 w-9 place-items-center rounded-full border border-white/20 bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-black/65"
        >
          <Icon.X className="h-4 w-4" />
        </button>

        {/* Hero Banner */}
        <div className="relative overflow-hidden rounded-3xl border border-[#C99B42]/40 bg-[#132119] px-6 py-6 text-[#FAF4E8] sm:px-8 sm:py-7">
          <img
            src="/images/hero-panda-banner-dark.webp"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[right_35%] opacity-85"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0F1C15]/95 via-[#0F1C15]/82 to-[#0F1C15]/25"
          />
          <div className="relative z-10 max-w-xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F2C55C] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#132119]">
                <CrownIcon className="h-3.5 w-3.5" />
                <span>Thành viên đặc quyền</span>
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#C99B42]/45 bg-[#1B2F23]/90 px-2.5 py-1 text-[11px] font-semibold text-[#F7D47A]">
                <SparkBadgeIcon className="h-3.5 w-3.5" />
                <span>Dùng thử giao diện VIP miễn phí</span>
              </span>
            </div>
            <h2 id="duduvip-modal-title" className="mt-3 font-brand text-2xl font-extrabold leading-tight text-white sm:text-3xl">
              Nâng cấp <span className="text-[#F2C55C]">DuDuVip</span> — Học nhanh gấp 3 lần
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#CDE0D4] sm:text-sm">
              Xem trước giao diện Ngọc Lục Bảo & Vàng Champagne miễn phí ngay hôm nay. Các quyền lợi trả phí bên dưới là lộ trình dự kiến và sẽ được kích hoạt khi DuDuVip chính thức mở bán.
            </p>
          </div>
        </div>

        {/* Billing Toggle */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-serif text-lg font-bold text-[#1B2820] dark:text-[#FAF4E8]">
            Chọn gói phù hợp với mục tiêu HSK của bạn
          </h3>
          <div className="inline-flex rounded-full border border-[#DDD5C7] bg-[#F1ECE2] p-1 dark:border-[#2B4335] dark:bg-[#16261D]">
            <button
              type="button"
              onClick={() => setBilling('monthly')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-[background-color,color] duration-150 ${
                billing === 'monthly'
                  ? 'bg-white text-[#1B2820] shadow-xs dark:bg-[#23392C] dark:text-white'
                  : 'text-[#5A665E] dark:text-[#A4BAA9]'
              }`}
            >
              Theo tháng
            </button>
            <button
              type="button"
              onClick={() => setBilling('yearly')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-[background-color,color] duration-150 ${
                billing === 'yearly'
                  ? 'bg-[#2E6B47] text-white shadow-xs dark:bg-[#F2C55C] dark:text-[#132119]'
                  : 'text-[#5A665E] dark:text-[#A4BAA9]'
              }`}
            >
              Theo năm · Tiết kiệm 40%
            </button>
          </div>
        </div>

        {/* 3 Pricing Cards */}
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {PLANS.map((plan) => {
            const price = billing === 'yearly' ? plan.yearly : plan.monthly;
            const isHighlight = Boolean(plan.highlight);
            return (
              <article
                key={plan.id}
                className={`flex flex-col justify-between rounded-3xl border p-5 transition-[transform,box-shadow] duration-200 ${
                  isHighlight
                    ? 'border-2 border-[#E3B452] bg-[#132119] text-[#FAF4E8] shadow-lg'
                    : 'border-[#E6DDD0] bg-white text-[#1B2820] shadow-xs dark:border-[#2A4234] dark:bg-[#15241C] dark:text-[#F4EFE4]'
                }`}
              >
                <div>
                  <span
                    className={`inline-block rounded-full px-2.5 py-1 text-[10.5px] font-extrabold uppercase tracking-wider ${
                      isHighlight
                        ? 'bg-[#F2C55C] text-[#132119]'
                        : 'bg-[#F2ECE2] text-[#5B6760] dark:bg-[#21352A] dark:text-[#B4C8BC]'
                    }`}
                  >
                    {plan.eyebrow}
                  </span>

                  <div className="mt-3 flex items-center gap-2">
                    {isHighlight && <CrownIcon className="h-5 w-5 text-[#F2C55C]" />}
                    <h4 className={`font-brand text-xl font-extrabold ${isHighlight ? 'text-[#FFF8EA]' : ''}`}>
                      {plan.name}
                    </h4>
                  </div>

                  <div className="mt-2 flex flex-wrap items-baseline gap-1.5">
                    <span className={`font-brand text-3xl font-extrabold tabular-nums ${isHighlight ? 'text-[#F2C55C]' : ''}`}>
                      {price}
                    </span>
                    <span className={`text-xs ${isHighlight ? 'text-[#B8CEBF]' : 'text-[#626E66] dark:text-[#9CB2A5]'}`}>
                      {plan.period} {billing === 'yearly' && plan.yearlyNote ? plan.yearlyNote : ''}
                    </span>
                  </div>

                  <p className={`mt-2 text-xs leading-relaxed ${isHighlight ? 'text-[#C4D6CB]' : 'text-[#5A675F] dark:text-[#AFC2B6]'}`}>
                    {plan.desc}
                  </p>

                  <ul className="mt-4 space-y-2 text-xs">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <span className={`mt-0.5 shrink-0 font-bold ${isHighlight ? 'text-[#F2C55C]' : 'text-[#2E6B47] dark:text-[#74C693]'}`}>
                          ✓
                        </span>
                        <span className={isHighlight ? 'text-[#E7F0EA]' : ''}>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-5">
                  {plan.id === 'free' ? (
                    <button
                      type="button"
                      onClick={switchToFree}
                      className={`w-full rounded-full py-2.5 text-xs font-bold transition-[background-color,transform] duration-150 active:scale-[0.98] ${
                        !isVip
                          ? 'bg-[#EFEAE0] text-[#5E6A62] dark:bg-[#22352A] dark:text-[#A8BCB0]'
                          : 'border border-[#D8CFC1] bg-white text-[#1B2820] hover:bg-[#F5F0E6] dark:border-[#345040] dark:bg-[#1E3226] dark:text-[#FAF4E8]'
                      }`}
                    >
                      {!isVip ? 'Đang sử dụng Free' : 'Chuyển về giao diện Free'}
                    </button>
                  ) : isHighlight ? (
                    <button
                      type="button"
                      onClick={activateVip}
                      className="w-full rounded-full bg-[#F2C55C] py-2.5 text-xs font-extrabold text-[#132119] shadow-sm transition-[background-color,transform] duration-150 hover:bg-[#FFD573] active:scale-[0.98]"
                    >
                      {isVip ? 'Đang xem trước giao diện DuDuVip ✓' : 'Xem trước giao diện DuDuVip →'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={activateVip}
                      className="w-full rounded-full bg-[#EAF3EC] py-2.5 text-xs font-bold text-[#255C3B] transition-[background-color,transform] duration-150 hover:bg-[#DCECE0] active:scale-[0.98] dark:bg-[#1F3428] dark:text-[#86D3A3] dark:hover:bg-[#284233]"
                    >
                      Xem trước giao diện nhóm
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {/* Footer trust strip */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E6DDD0] bg-white px-4 py-3 text-[11.5px] text-[#5A675F] dark:border-[#2A4234] dark:bg-[#14231B] dark:text-[#B5C9BC]">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <SparkBadgeIcon className="h-3.5 w-3.5 text-[#C68B3E]" />
            <span>Sắp ra mắt: thanh toán VietQR · MoMo · ZaloPay · Visa/Mastercard</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#2E6B47] dark:text-[#74C693]">
            <ShieldCheckIcon className="h-3.5 w-3.5" />
            <span>Hiện là bản xem trước giao diện · Không thu phí, không cần thẻ</span>
          </span>
        </div>
      </section>
    </div>
  );
}
