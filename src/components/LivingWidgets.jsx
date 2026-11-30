import { useEffect, useMemo, useState } from 'react';
import { ALL_GLOSSARY_ENTRIES } from '../data-loader.js';
import {
  CHINA_CITIES,
  GENZ_SLANG_CHILL,
  GENZ_SLANG_SPICY,
  PANDA_MOTIVATIONS,
  QUICK_QUIZ_FALLBACK,
  mapWmoCodeToWeather,
} from '../lib/livingWidgetsData.js';
import { speak } from '../lib/studyHelpers.js';
import { sounds } from '../lib/theme.js';
import {
  ChatBubbleIcon,
  ChiliIcon,
  CrownIcon,
  MapPinIcon,
  QuestionSparkIcon,
  RefreshSpinIcon,
  SoundWaveIcon,
  SparkBadgeIcon,
  ThumbsUpIcon,
  WarningTriangleIcon,
  WeatherArtIcon,
} from './WidgetIcons.jsx';

const WEATHER_CACHE_KEY = 'dudu-china-weather-v1';
const WEATHER_TTL_MS = 20 * 60 * 1000;

function formatChinaTime() {
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Shanghai',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
  } catch {
    return '09:30';
  }
}

function readCachedWeather() {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || Date.now() - parsed.fetchedAt > WEATHER_TTL_MS) return null;
    return parsed.data || null;
  } catch {
    return null;
  }
}

function ChinaWeatherWidget({ isVip, isVipLight = false }) {
  const [selectedId, setSelectedId] = useState('beijing');
  const [liveMap, setLiveMap] = useState(() => readCachedWeather() || {});
  const [chinaClock, setChinaClock] = useState(() => formatChinaTime());
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setChinaClock(formatChinaTime()), 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (Object.keys(liveMap).length >= CHINA_CITIES.length) return undefined;
    const controller = new AbortController();
    const lats = CHINA_CITIES.map((c) => c.lat).join(',');
    const lons = CHINA_CITIES.map((c) => c.lon).join(',');
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,relative_humidity_2m,weather_code&timezone=Asia%2FShanghai`;
    fetch(url, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!payload) return;
        const list = Array.isArray(payload) ? payload : [payload];
        const next = {};
        CHINA_CITIES.forEach((city, idx) => {
          const cur = list[idx]?.current;
          if (cur && typeof cur.temperature_2m === 'number') {
            next[city.id] = {
              temp: Math.round(cur.temperature_2m),
              humidity: Math.round(cur.relative_humidity_2m ?? city.fallbackHumidity),
              code: cur.weather_code ?? city.fallbackCode,
              live: true,
            };
          }
        });
        if (Object.keys(next).length) {
          setLiveMap(next);
          try {
            localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify({ fetchedAt: Date.now(), data: next }));
          } catch {
            // ignore storage quota errors
          }
        }
      })
      .catch(() => {
        // Offline or blocked — keep smooth curated fallback silently
      });
    return () => controller.abort();
  }, [liveMap]);

  const city = CHINA_CITIES.find((c) => c.id === selectedId) || CHINA_CITIES[0];
  const reading = liveMap[city.id] || {
    temp: city.fallbackTemp,
    humidity: city.fallbackHumidity,
    code: city.fallbackCode,
    live: false,
  };
  const weather = mapWmoCodeToWeather(reading.code);

  const handleSpeak = () => {
    setSpeaking(true);
    if (!speak(`${city.nameZh}今天${weather.zh}。${weather.phraseZh}`, 'zh-CN', 0.88, () => setSpeaking(false))) {
      setSpeaking(false);
    }
  };

  return (
    <article
      className={`flex flex-col justify-between overflow-hidden rounded-3xl border p-4 shadow-sm transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:shadow-md sm:p-5 ${
        isVip
          ? 'border-[#C99B42]/45 bg-[#132119] text-[#F5EFE2]'
          : isVipLight
            ? 'border-[#DFC487] bg-[#FFFDF7] text-text-primary'
            : 'border-border/60 bg-surface text-text-primary'
      }`}
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
                isVip
                  ? 'border border-[#C99B42]/40 bg-[#1E3327] text-[#F2C55C]'
                  : 'bg-accent-2-subtle text-accent-2'
              }`}
            >
              <MapPinIcon className="h-3.5 w-3.5" />
              <span>Thời tiết Trung Quốc</span>
            </span>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums ${
              isVip ? 'bg-[#1D3126] text-[#B9CDBF]' : 'bg-subtle text-text-muted'
            }`}
          >
            UTC+8 · {chinaClock}
          </span>
        </div>

        <div className="mt-3 flex gap-1.5" role="tablist" aria-label="Chọn thành phố Trung Quốc">
          {CHINA_CITIES.map((item) => {
            const active = item.id === city.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedId(item.id)}
                className={`flex-1 rounded-full px-2.5 py-1.5 text-xs font-semibold transition-[background-color,color,border-color,transform] duration-200 active:scale-[0.98] ${
                  active
                    ? isVip
                      ? 'bg-[#F2C55C] text-[#132119] shadow-xs'
                      : 'bg-accent text-[var(--on-accent)] shadow-xs'
                    : isVip
                      ? 'border border-[#2A4435] bg-[#1A2D22] text-[#C8D8CE] hover:bg-[#22392C]'
                      : 'border border-border/60 bg-subtle/70 text-text-secondary hover:bg-subtle hover:text-text-primary'
                }`}
              >
                {item.nameVi}
              </button>
            );
          })}
        </div>

        <div className="mt-3.5 flex items-center gap-3.5">
          <div
            className={`relative h-[92px] w-[92px] shrink-0 overflow-hidden rounded-2xl border-2 shadow-xs sm:h-[100px] sm:w-[100px] ${
              isVip ? 'border-[#E3B452]/70' : 'border-border/60'
            }`}
          >
            <img
              src={city.image}
              alt={`${city.nameVi} — ${city.landmark}`}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-300 ease-out hover:scale-105"
            />
            <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/55 px-1.5 py-0.5 font-hanzi text-[10px] font-semibold text-white backdrop-blur-xs">
              {city.nameZh}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className={`truncate font-brand text-lg font-extrabold leading-tight ${isVip ? 'text-[#FFF7E6]' : 'text-text-primary'}`}>
                  {city.nameVi}{' '}
                  <span className={`font-hanzi text-sm font-semibold ${isVip ? 'text-[#F2C55C]' : 'text-accent'}`} lang="zh-Hans">
                    {city.nameZh}
                  </span>
                </h3>
                <p className={`truncate text-[11px] ${isVip ? 'text-[#A8BEB0]' : 'text-text-muted'}`}>{city.landmark}</p>
              </div>
              <WeatherArtIcon kind={weather.kind} className="h-11 w-11 shrink-0" />
            </div>

            <div className="mt-2 flex flex-wrap items-baseline gap-2">
              <span className={`font-brand text-[28px] font-extrabold leading-none tabular-nums ${isVip ? 'text-[#FFD67B]' : 'text-text-primary'}`}>
                {reading.temp}°C
              </span>
              <span className={`text-xs font-semibold ${isVip ? 'text-[#E3EFE7]' : 'text-text-secondary'}`}>
                <span className="font-hanzi" lang="zh-Hans">{weather.zh}</span> · {weather.vi}
              </span>
            </div>
            <p className={`mt-1 text-[11px] ${isVip ? 'text-[#9BB5A5]' : 'text-text-muted'}`}>
              Độ ẩm {reading.humidity}% · {reading.live ? 'Trực tiếp' : 'Dự báo mẫu'}
            </p>
          </div>
        </div>
      </div>

      <div
        className={`mt-3.5 flex items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 ${
          isVip
            ? 'border-[#2B4637] bg-[#1A2D22]'
            : 'border-border/50 bg-subtle/60'
        }`}
      >
        <div className="min-w-0">
          <p className={`truncate font-hanzi text-[13px] font-medium ${isVip ? 'text-[#FAF4E8]' : 'text-text-primary'}`} lang="zh-Hans">
            {weather.phraseZh}
          </p>
          <p className={`truncate text-[11px] ${isVip ? 'text-[#A8BEB0]' : 'text-text-muted'}`}>{weather.phraseVi}</p>
        </div>
        <button
          type="button"
          onClick={handleSpeak}
          aria-label={`Nghe câu thời tiết ${city.nameVi}`}
          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1.5 text-[11px] font-semibold transition-[background-color,border-color,transform] duration-200 active:scale-95 ${
            isVip
              ? 'border-[#3C5F4B] bg-[#233B2E] text-[#F2C55C] hover:bg-[#2C4A3A]'
              : 'border-border/70 bg-surface text-accent hover:border-accent/40 hover:bg-accent-subtle'
          }`}
        >
          <SoundWaveIcon className="h-3.5 w-3.5" />
          <span>{speaking ? '...' : 'Nghe'}</span>
        </button>
      </div>
    </article>
  );
}

function PandaMotivationWidget({ isVip, isVipLight = false }) {
  const [index, setIndex] = useState(() => Math.floor(Math.random() * PANDA_MOTIVATIONS.length));
  const [speaking, setSpeaking] = useState(false);
  const quote = PANDA_MOTIVATIONS[index % PANDA_MOTIVATIONS.length];

  const shuffleQuote = () => {
    setIndex((prev) => {
      if (PANDA_MOTIVATIONS.length <= 1) return 0;
      let next = prev;
      while (next === prev) next = Math.floor(Math.random() * PANDA_MOTIVATIONS.length);
      return next;
    });
  };

  const handleSpeak = () => {
    setSpeaking(true);
    if (!speak(quote.zh, 'zh-CN', 0.85, () => setSpeaking(false))) {
      setSpeaking(false);
    }
  };

  return (
    <article
      className={`flex flex-col justify-between overflow-hidden rounded-3xl border p-4 shadow-sm transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:shadow-md sm:p-5 ${
        isVip
          ? 'border-[#C99B42]/45 bg-[#132119] text-[#F5EFE2]'
          : isVipLight
            ? 'border-[#DFC487] bg-[#FFFDF7] text-text-primary'
            : 'border-[#E8DFD1] bg-[#FFFBF5] text-text-primary dark:border-border/60 dark:bg-surface'
      }`}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
              isVip
                ? 'border border-[#C99B42]/40 bg-[#1E3327] text-[#F2C55C]'
                : 'bg-accent-subtle text-accent'
            }`}
          >
            {isVip ? <CrownIcon className="h-3.5 w-3.5" /> : <SparkBadgeIcon className="h-3.5 w-3.5" />}
            <span>Gấu Trúc Động Viên</span>
          </span>
          <button
            type="button"
            onClick={shuffleQuote}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-[background-color,border-color,transform] duration-200 active:scale-95 ${
              isVip
                ? 'border-[#314E3E] bg-[#1C3025] text-[#EBD18E] hover:bg-[#254031]'
                : 'border-border/70 bg-surface text-text-secondary hover:border-border-strong hover:text-text-primary'
            }`}
          >
            <RefreshSpinIcon className="h-3.5 w-3.5" />
            <span>Câu khác</span>
          </button>
        </div>

        <div className="mt-3.5 flex items-center gap-3.5">
          <div
            className={`relative h-[96px] w-[96px] shrink-0 overflow-hidden rounded-2xl border-2 shadow-xs sm:h-[104px] sm:w-[104px] ${
              isVip ? 'border-[#E3B452]/80' : 'border-[#EBD9C8] dark:border-border/70'
            }`}
          >
            <img
              src="/images/widgets/panda-cheer-jiayou.jpg"
              alt="Gấu trúc DuDu cầm cờ cổ vũ Gia Du"
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-300 ease-out hover:scale-105"
            />
          </div>

          <div className="min-w-0 flex-1">
            <span
              className={`inline-block rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                isVip
                  ? 'bg-[#253B2E] text-[#F2C55C]'
                  : 'bg-[#F2E9DC] text-[#7A5E3B] dark:bg-warm-subtle dark:text-warm'
              }`}
            >
              {quote.mood}
            </span>
            <p
              className={`mt-1.5 font-hanzi text-[19px] font-bold leading-snug ${isVip ? 'text-[#FFF7E6]' : 'text-text-primary'}`}
              lang="zh-Hans"
            >
              {quote.zh}
            </p>
            <p className={`mt-0.5 font-mono text-[11.5px] ${isVip ? 'text-[#9EC4AE]' : 'text-accent'}`}>
              {quote.pinyin}
            </p>
          </div>
        </div>
      </div>

      <div
        className={`mt-3.5 flex items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 ${
          isVip
            ? 'border-[#2D483A] bg-[#1B2E24]'
            : 'border-[#EAE0D2] bg-[#F7F0E6] dark:border-border/50 dark:bg-subtle/70'
        }`}
      >
        <p className={`text-xs font-medium leading-relaxed ${isVip ? 'text-[#E1ECE5]' : 'text-text-secondary'}`}>
          “{quote.vi}”
        </p>
        <button
          type="button"
          onClick={handleSpeak}
          aria-label="Nghe câu động viên"
          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1.5 text-[11px] font-semibold transition-[background-color,border-color,transform] duration-200 active:scale-95 ${
            isVip
              ? 'border-[#3C5F4B] bg-[#243C2F] text-[#F7D47A] hover:bg-[#2E4C3C]'
              : 'border-border/70 bg-surface text-accent hover:border-accent/40 hover:bg-accent-subtle'
          }`}
        >
          <SoundWaveIcon className="h-3.5 w-3.5" />
          <span>{speaking ? '...' : 'Nghe'}</span>
        </button>
      </div>
    </article>
  );
}

function buildQuickQuizQuestion(pool, excludeZh = '') {
  const safePool = pool.length >= 4 ? pool : QUICK_QUIZ_FALLBACK;
  const candidates = safePool.filter((item) => item.zh !== excludeZh);
  const picked = candidates[Math.floor(Math.random() * candidates.length)] || safePool[0];
  const distractors = safePool
    .filter((item) => item.zh !== picked.zh && item.vi !== picked.vi)
    .sort(() => Math.random() - 0.5)
    .slice(0, 3);
  const options = [picked, ...distractors].sort(() => Math.random() - 0.5);
  return { target: picked, options };
}

function QuickQuizWidget({ isVip, isVipLight = false }) {
  const pool = useMemo(() => {
    const words = (ALL_GLOSSARY_ENTRIES || [])
      .filter((e) => e.type === 'word' && e.word_zh && e.meaning_vi && e.word_zh.length <= 5)
      .slice(0, 60)
      .map((e) => ({
        zh: e.word_zh,
        pinyin: e.pinyin || '',
        vi: e.meaning_vi.split(';')[0].split('(')[0].trim(),
      }))
      .filter((item) => item.vi.length >= 2 && item.vi.length <= 36);
    return words.length >= 8 ? words : QUICK_QUIZ_FALLBACK;
  }, []);

  const [question, setQuestion] = useState(() => buildQuickQuizQuestion(pool));
  const [pickedZh, setPickedZh] = useState(null);
  const [miniStreak, setMiniStreak] = useState(0);

  const answered = pickedZh !== null;
  const isCorrect = answered && pickedZh === question.target.zh;

  const choose = (opt) => {
    if (answered) return;
    setPickedZh(opt.zh);
    if (opt.zh === question.target.zh) {
      setMiniStreak((s) => s + 1);
      try { sounds.correct(); } catch { /* ignore */ }
    } else {
      setMiniStreak(0);
      try { sounds.wrong(); } catch { /* ignore */ }
    }
  };

  const nextQuestion = () => {
    setPickedZh(null);
    setQuestion((prev) => buildQuickQuizQuestion(pool, prev.target.zh));
  };

  return (
    <article
      className={`overflow-hidden rounded-3xl border p-4 shadow-sm transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:shadow-md sm:p-5 ${
        isVip
          ? 'border-[#C99B42]/45 bg-[#132119] text-[#F5EFE2]'
          : isVipLight
            ? 'border-[#DFC487] bg-[#FFFDF7] text-text-primary'
            : 'border-border/60 bg-surface text-text-primary'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
              isCorrect
                ? 'bg-success-subtle text-success'
                : isVip
                  ? 'border border-[#C99B42]/40 bg-[#1E3327] text-[#F2C55C]'
                  : 'bg-accent-purple-subtle text-accent-purple'
            }`}
          >
            {isCorrect ? <ThumbsUpIcon className="h-3.5 w-3.5" /> : <QuestionSparkIcon className="h-3.5 w-3.5" />}
            <span>{isCorrect ? 'Chuẩn không cần chỉnh!' : 'Đố nhanh 10 giây'}</span>
          </span>
          {miniStreak > 0 && (
            <span className="rounded-full bg-warning-subtle px-2 py-0.5 text-[11px] font-bold text-warning tabular-nums">
              Chuỗi {miniStreak} đúng
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => speak(question.target.zh, 'zh-CN', 0.85)}
          aria-label={`Nghe từ ${question.target.zh}`}
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-[background-color,border-color,transform] duration-200 active:scale-95 ${
            isVip
              ? 'border-[#335241] bg-[#1E3227] text-[#F2C55C] hover:bg-[#274032]'
              : 'border-border/70 bg-subtle/70 text-accent hover:border-accent/40 hover:bg-accent-subtle'
          }`}
        >
          <SoundWaveIcon className="h-3.5 w-3.5" />
          <span>Nghe từ</span>
        </button>
      </div>

      <div className="mt-3.5 flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3.5 sm:w-[240px] sm:shrink-0">
          <div
            className={`relative h-[92px] w-[92px] shrink-0 overflow-hidden rounded-2xl border-2 shadow-xs transition-[border-color,transform] duration-300 ${
              isCorrect
                ? 'scale-[1.03] border-success'
                : isVip
                  ? 'border-[#E3B452]/75'
                  : 'border-border/60'
            }`}
          >
            <img
              src={isCorrect ? '/images/widgets/panda-thumbsup-win.jpg' : '/images/widgets/panda-thinking-quiz.jpg'}
              alt={isCorrect ? 'Gấu trúc DuDu giơ like tán thưởng' : 'Gấu trúc DuDu đang thắc mắc đố bạn'}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <p className={`text-[11px] font-semibold uppercase tracking-wider ${isVip ? 'text-[#A6BDB0]' : 'text-text-muted'}`}>
              Từ này nghĩa là gì?
            </p>
            <p className={`mt-1 font-hanzi text-3xl font-bold leading-tight ${isVip ? 'text-[#FFF7E8]' : 'text-text-primary'}`} lang="zh-Hans">
              {question.target.zh}
            </p>
            <p className={`mt-0.5 font-mono text-xs font-medium ${isVip ? 'text-[#F2C55C]' : 'text-accent'}`}>
              {question.target.pinyin}
            </p>
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <div className="grid grid-cols-2 gap-2">
            {question.options.map((opt) => {
              const isThisRight = opt.zh === question.target.zh;
              const isThisPicked = opt.zh === pickedZh;
              let btnStyle = isVip
                ? 'border-[#2D4738] bg-[#1B2E24] text-[#E6EFE9] hover:border-[#F2C55C]/60 hover:bg-[#233B2E]'
                : 'border-border/70 bg-subtle/50 text-text-primary hover:border-accent/50 hover:bg-accent-subtle/60';
              if (answered) {
                if (isThisRight) {
                  btnStyle = 'border-success bg-success-subtle text-success font-bold';
                } else if (isThisPicked) {
                  btnStyle = 'border-error bg-error-subtle text-error';
                } else {
                  btnStyle = isVip
                    ? 'border-[#253B2E] bg-[#17271F] text-[#7D9486] opacity-60'
                    : 'border-border/40 bg-subtle/40 text-text-muted opacity-60';
                }
              }
              return (
                <button
                  key={opt.zh}
                  type="button"
                  disabled={answered}
                  onClick={() => choose(opt)}
                  className={`min-h-[42px] truncate rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98] disabled:cursor-default ${btnStyle}`}
                >
                  {opt.vi}
                </button>
              );
            })}
          </div>

          {answered && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <p className={`text-xs font-semibold ${isCorrect ? 'text-success' : 'text-error'}`}>
                {isCorrect
                  ? 'Gấu trúc thả tim cực mạnh! Tiếp đà thắng nha!'
                  : `Đáp án chuẩn là "${question.target.vi}" — câu sau phục thù liền!`}
              </p>
              <button
                type="button"
                onClick={nextQuestion}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-[background-color,transform] duration-150 active:scale-95 ${
                  isVip
                    ? 'bg-[#F2C55C] text-[#132119] hover:bg-[#FFD67B]'
                    : 'bg-accent text-[var(--on-accent)] hover:bg-accent-hover'
                }`}
              >
                Câu tiếp →
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

function GenZSlangWidget({ isVip, isVipLight = false }) {
  const [spicyMode, setSpicyMode] = useState(false);
  const [chillIndex, setChillIndex] = useState(0);
  const [spicyIndex, setSpicyIndex] = useState(0);
  const [speaking, setSpeaking] = useState(false);

  const list = spicyMode ? GENZ_SLANG_SPICY : GENZ_SLANG_CHILL;
  const activeIdx = spicyMode ? spicyIndex : chillIndex;
  const item = list[activeIdx % list.length];
  const isDarkCard = spicyMode || isVip;

  const setActiveIdx = (idx) => {
    if (spicyMode) setSpicyIndex(idx);
    else setChillIndex(idx);
  };

  const handleShuffle = () => {
    const next = (activeIdx + 1) % list.length;
    setActiveIdx(next);
  };

  const handleSpeak = () => {
    setSpeaking(true);
    if (!speak(`${item.hanzi}。${item.exCn}`, 'zh-CN', 0.9, () => setSpeaking(false))) {
      setSpeaking(false);
    }
  };

  return (
    <article
      className={`overflow-hidden rounded-3xl border p-5 shadow-sm transition-[background-color,border-color,box-shadow] duration-300 sm:p-6 ${
        spicyMode
          ? 'border-[#C99B42]/55 bg-[#132119] text-[#F5EFE2] shadow-md'
          : isVip
            ? 'border-[#C99B42]/45 bg-[#132119] text-[#F5EFE2]'
            : isVipLight
              ? 'border-[#DFC487] bg-[#FFFDF7] text-text-primary'
              : 'border-[#E9DFD3] bg-[#FFFBF5] text-text-primary dark:border-border/60 dark:bg-surface'
      }`}
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-wider ${
            spicyMode
              ? 'border-[#A84238] bg-[#2B1B1A] text-[#F7D47A]'
              : isVip
                ? 'border-[#C99B42]/45 bg-[#1F3428] text-[#F2C55C]'
                : 'border-[#C7E2D0] bg-[#EBF5EE] text-[#235939] dark:border-accent/30 dark:bg-accent-subtle dark:text-accent'
          }`}
        >
          {spicyMode ? <CrownIcon className="h-3.5 w-3.5" /> : <SparkBadgeIcon className="h-3.5 w-3.5" />}
          <span>{spicyMode ? 'Khẩu nghiệp · Bản xứ 18+' : 'Slang Gen Z · Chill'}</span>
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={spicyMode}
            onClick={() => setSpicyMode((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-full border py-1 pl-3 pr-1.5 text-[11.5px] font-semibold transition-[background-color,border-color,color] duration-200 ${
              spicyMode
                ? 'border-[#D94B3D] bg-[#3A1C1A] text-[#FF9D94]'
                : isVip
                  ? 'border-[#314D3D] bg-[#1B2F24] text-[#C8D8CE] hover:border-[#C99B42]/60'
                  : 'border-[#DDD3C6] bg-[#F0E9DF] text-[#5B665F] hover:border-[#C9BDB0] dark:border-border dark:bg-subtle dark:text-text-secondary'
            }`}
          >
            <span>Chế độ Cay: {spicyMode ? 'BẬT' : 'TẮT'}</span>
            <span
              className={`relative inline-flex h-[18px] w-[34px] items-center rounded-full transition-colors duration-200 ${
                spicyMode ? 'bg-[#E34E40]' : 'bg-[#CFC5B8] dark:bg-border-strong'
              }`}
            >
              <span
                className={`h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform duration-200 ${
                  spicyMode ? 'translate-x-[18px]' : 'translate-x-[2px]'
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            onClick={handleShuffle}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-[11.5px] font-semibold transition-[background-color,border-color,transform] duration-200 active:scale-95 ${
              isDarkCard
                ? 'border-[#324F3F] bg-[#1D3126] text-[#EBD18E] hover:bg-[#274032]'
                : 'border-[#E5DACB] bg-surface text-text-secondary hover:border-border-strong hover:text-text-primary'
            }`}
          >
            <RefreshSpinIcon className="h-3.5 w-3.5" />
            <span>Đổi từ</span>
          </button>
        </div>
      </div>

      {/* Hero Row */}
      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
        <div
          className={`relative h-[126px] w-[126px] shrink-0 overflow-hidden rounded-2xl border-2 shadow-xs sm:h-[136px] sm:w-[136px] ${
            spicyMode
              ? 'border-[#E3B452]'
              : isVip
                ? 'border-[#C99B42]/70'
                : 'border-[#EEDBCC] dark:border-border/70'
          }`}
        >
          <img
            src={spicyMode ? '/images/widgets/panda-boba-spicy.jpg' : '/images/widgets/panda-boba-chill.jpg'}
            alt={spicyMode ? 'Gấu trúc Gen Z nhếch mép uống trà sữa' : 'Gấu trúc Gen Z đeo kính râm uống trà sữa'}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-300 ease-out hover:scale-105"
          />
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          {/* Spice Meter + Tag */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-0.5" aria-label={`Độ cay ${item.spiceLevel} trên 3`}>
              {[0, 1, 2].map((i) => (
                <ChiliIcon key={i} active={i < item.spiceLevel} spicyRed={spicyMode} className="h-4 w-4" />
              ))}
            </div>
            <span
              className={`text-[11.5px] font-semibold ${
                spicyMode ? 'text-[#FF867A]' : isVip ? 'text-[#E8B16D]' : 'text-[#B85D2A] dark:text-accent-orange'
              }`}
            >
              Độ cay {item.spiceLevel}/3 · {spicyMode ? (item.spiceLevel >= 3 ? 'Rất cay' : 'Cay vừa') : 'An toàn'}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                spicyMode
                  ? 'bg-[#2E1E1D] text-[#FF9E94]'
                  : isVip
                    ? 'bg-[#21352A] text-[#C5D8CC]'
                    : 'bg-[#F4ECE2] text-[#6A5B4B] dark:bg-subtle dark:text-text-muted'
              }`}
            >
              {item.tag}
            </span>
          </div>

          {/* Term + Pinyin + Shorthand */}
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h3
              className={`font-hanzi text-3xl font-bold leading-tight sm:text-[34px] ${
                isDarkCard ? 'text-[#FFF7E8]' : 'text-text-primary'
              }`}
              lang="zh-Hans"
            >
              {item.hanzi}
            </h3>
            <span className={`font-mono text-sm font-medium ${isDarkCard ? 'text-[#F2C55C]' : 'text-accent'}`}>
              {item.pinyin}
            </span>
            {item.shorthand && (
              <span
                className={`rounded-lg px-2 py-0.5 font-mono text-[11px] font-medium ${
                  isDarkCard
                    ? 'bg-[#293D32] text-[#F2C55C]'
                    : 'bg-[#EBF5EE] text-[#2E6B47] dark:bg-accent-subtle dark:text-accent'
                }`}
              >
                {item.shorthand}
              </span>
            )}
          </div>

          <p
            className={`font-brand text-[17px] font-bold leading-snug ${
              isDarkCard ? 'text-[#FFD67B]' : 'text-[#1E3A2A] dark:text-text-primary'
            }`}
          >
            {item.meaning}
          </p>
          <p className={`text-xs leading-relaxed ${isDarkCard ? 'text-[#BFCFC5]' : 'text-text-secondary'}`}>
            {item.desc}
          </p>
        </div>
      </div>

      {/* WeChat Example Box */}
      <div
        className={`mt-4 rounded-2xl border p-3.5 ${
          isDarkCard
            ? 'border-[#2D483A] bg-[#1B2E24]'
            : 'border-[#E8DDD0] bg-[#F7F0E6] dark:border-border/60 dark:bg-subtle/70'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className={`inline-flex items-center gap-1.5 text-[11.5px] font-semibold ${isDarkCard ? 'text-[#F2C55C]' : 'text-accent'}`}>
            <ChatBubbleIcon className="h-4 w-4" />
            <span>{spicyMode ? 'Tình huống đời thường' : 'Ví dụ chat WeChat'}</span>
          </div>
          <button
            type="button"
            onClick={handleSpeak}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-[background-color,border-color,transform] duration-150 active:scale-95 ${
              isDarkCard
                ? 'border-[#3D614D] bg-[#243C2F] text-[#F7D47A] hover:bg-[#2F4E3E]'
                : 'border-[#DCE8DF] bg-surface text-accent hover:border-accent/40 hover:bg-accent-subtle dark:border-border'
            }`}
          >
            <SoundWaveIcon className="h-3.5 w-3.5" />
            <span>{speaking ? 'Đang đọc...' : spicyMode ? 'Nghe tông giọng thật' : 'Nghe giọng thật'}</span>
          </button>
        </div>
        <p className={`mt-2 font-hanzi text-[15px] font-medium ${isDarkCard ? 'text-[#FAF4E8]' : 'text-text-primary'}`} lang="zh-Hans">
          {item.exCn}
        </p>
        <p className={`mt-0.5 font-mono text-[11.5px] ${isDarkCard ? 'text-[#9CC2AC]' : 'text-accent/90'}`}>
          {item.exPy}
        </p>
        <p className={`mt-1 text-xs ${isDarkCard ? 'text-[#D6E3DB]' : 'text-text-secondary'}`}>
          {item.exVi}
        </p>
      </div>

      {/* Culture Tip or Etiquette Warning */}
      <div
        className={`mt-3 flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-[11.5px] font-medium leading-relaxed ${
          spicyMode
            ? 'border-[#823730] bg-[#2E1B1A] text-[#F7C7C1]'
            : isVip
              ? 'border-[#2E4D3B] bg-[#192C22] text-[#C8DFD1]'
              : 'border-[#CBE3D3] bg-[#EEF6F0] text-[#29573C] dark:border-accent/30 dark:bg-accent-subtle/80 dark:text-accent'
        }`}
      >
        {spicyMode ? (
          <WarningTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#FF7D70]" />
        ) : (
          <SparkBadgeIcon className="mt-0.5 h-4 w-4 shrink-0" />
        )}
        <span>{spicyMode ? item.warning : item.tip}</span>
      </div>

      {/* Quick-Switch Pills */}
      <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
        {list.map((entry, idx) => {
          const selected = idx === activeIdx % list.length;
          return (
            <button
              key={entry.id}
              type="button"
              onClick={() => setActiveIdx(idx)}
              className={`rounded-full border px-3 py-1 text-xs transition-[background-color,border-color,color,transform] duration-150 active:scale-95 ${
                selected
                  ? spicyMode
                    ? 'border-[#D94B3D] bg-[#D94B3D] font-bold text-white'
                    : isVip
                      ? 'border-[#F2C55C] bg-[#F2C55C] font-bold text-[#132119]'
                      : 'border-accent bg-accent font-bold text-[var(--on-accent)]'
                  : isDarkCard
                    ? 'border-[#304D3D] bg-[#1C3025] font-medium text-[#D5E2DA] hover:border-[#4A705B] hover:bg-[#233C2E]'
                    : 'border-[#E4D9CB] bg-[#F4EDE4] font-medium text-[#3E4C44] hover:border-border-strong dark:border-border dark:bg-subtle dark:text-text-secondary'
              }`}
            >
              <span className="font-hanzi" lang="zh-Hans">{entry.hanzi}</span>
            </button>
          );
        })}
      </div>
    </article>
  );
}

export default function LivingWidgetsSection({ isVip = false, isDark = false, onToggleVip = null }) {
  const isVipDark = isVip && isDark;
  const isVipLight = isVip && !isDark;
  return (
    <section className="space-y-4" aria-label="Góc sống động cùng DuDu">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-serif text-[18px] font-bold text-text-primary">Góc sống động cùng DuDu</h2>
          <p className="text-xs text-text-muted">Thời tiết Trung Quốc, lời nhắn Gấu Trúc, đố nhanh 10s & tiếng lóng Gen Z mỗi ngày.</p>
        </div>
        {onToggleVip && (
          <button
            type="button"
            onClick={onToggleVip}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-[background-color,border-color,color,transform] duration-200 active:scale-95 ${
              isVipDark
                ? 'border-[#C99B42] bg-[#132119] text-[#F2C55C] shadow-xs hover:bg-[#1B2F24]'
                : isVipLight
                  ? 'border-[#DFC078] bg-[#FDF4DC] text-[#8F600D] shadow-xs hover:bg-[#FCEAC0]'
                  : 'border-border/70 bg-surface text-text-secondary hover:border-[#C99B42]/60 hover:text-text-primary'
            }`}
            title="Chuyển xem giao diện DuDu Free và DuDuVip"
          >
            <CrownIcon className={`h-3.5 w-3.5 ${isVipDark ? 'text-[#F2C55C]' : 'text-[#C48B1E]'}`} />
            <span>{isVip ? (isDark ? 'DuDuVip Tối đang bật' : 'DuDuVip Sáng đang bật') : 'Thử giao diện DuDuVip'}</span>
          </button>
        )}
      </div>

      {/* Row 1: China Weather + Panda Motivation */}
      <div className="grid gap-4 md:grid-cols-2">
        <ChinaWeatherWidget isVip={isVipDark} isVipLight={isVipLight} />
        <PandaMotivationWidget isVip={isVipDark} isVipLight={isVipLight} />
      </div>

      {/* Row 2: 10s Quick Quiz with 2-State Panda */}
      <QuickQuizWidget isVip={isVipDark} isVipLight={isVipLight} />

      {/* Row 3: Gen Z Chinese Slang & Spicy Mode */}
      <GenZSlangWidget isVip={isVipDark} isVipLight={isVipLight} />
    </section>
  );
}
