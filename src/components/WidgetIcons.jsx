export function WeatherArtIcon({ kind = 'sunny', className = 'h-10 w-10' }) {
  if (kind === 'sunny') {
    return (
      <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
        <circle cx="24" cy="24" r="10.5" fill="#F8B84E" stroke="#DF8E23" strokeWidth="2" />
        <circle cx="21" cy="21" r="3" fill="#FFF3C4" opacity="0.85" />
        <g stroke="#E79C2B" strokeWidth="2.6" strokeLinecap="round">
          <path d="M24 5v4.5M24 38.5V43M5 24h4.5M38.5 24H43" />
          <path d="M10.6 10.6l3.2 3.2M34.2 34.2l3.2 3.2M37.4 10.6l-3.2 3.2M13.8 34.2l-3.2 3.2" />
        </g>
      </svg>
    );
  }
  if (kind === 'cloudy') {
    return (
      <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
        <circle cx="31" cy="17" r="7.5" fill="#F7BC57" stroke="#DC8F26" strokeWidth="1.8" />
        <path
          d="M14.5 36.5H34a7.5 7.5 0 0 0 .8-14.95A10.2 10.2 0 0 0 15.6 18.8 8.2 8.2 0 0 0 14.5 36.5Z"
          fill="#F6F9FC"
          stroke="#9AB0C4"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path d="M15 31.5h15" stroke="#DDE7F0" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'storm') {
    return (
      <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
        <path
          d="M13 30.5h22a7 7 0 0 0 .7-13.95A9.6 9.6 0 0 0 17.5 14a7.6 7.6 0 0 0-4.5 16.5Z"
          fill="#6E8298"
          stroke="#485B70"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        <path
          d="M25.5 26.5L19.5 36h5l-2 7.5 8.5-10.5h-5l2-6.5h-2.5Z"
          fill="#F9C54B"
          stroke="#D68E1E"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M14.5 35l-1.5 4M35 35l-1.5 4" stroke="#6298D2" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'snow') {
    return (
      <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
        <path
          d="M13.5 30.5h21a7 7 0 0 0 .7-13.95A9.5 9.5 0 0 0 17.2 14a7.5 7.5 0 0 0-3.7 16.5Z"
          fill="#EEF5FB"
          stroke="#8FB0CC"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        <g stroke="#6DA8D6" strokeWidth="2" strokeLinecap="round">
          <path d="M16 35.5v5M13.8 36.8l4.4 2.5M18.2 36.8l-4.4 2.5" />
          <path d="M25 36.5v5M22.8 37.8l4.4 2.5M27.2 37.8l-4.4 2.5" />
          <path d="M33.5 35.5v5M31.3 36.8l4.4 2.5M35.7 36.8l-4.4 2.5" />
        </g>
      </svg>
    );
  }
  // rain
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <path
        d="M13.5 30h21.2a7 7 0 0 0 .7-13.95A9.5 9.5 0 0 0 17.3 13.5 7.5 7.5 0 0 0 13.5 30Z"
        fill="#DCE8F4"
        stroke="#7D9BB8"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <g stroke="#4A8BC6" strokeWidth="2.5" strokeLinecap="round">
        <path d="M16.5 34.5l-2 6" />
        <path d="M24.5 34.5l-2 6" />
        <path d="M32.5 34.5l-2 6" />
      </g>
    </svg>
  );
}

export function ChiliIcon({ active = true, spicyRed = false, className = 'h-4 w-4' }) {
  const body = active ? (spicyRed ? '#FF574A' : '#E87A3E') : '#8C9790';
  const bodyOpacity = active ? 1 : 0.28;
  const stem = active ? '#49A36B' : '#8C9790';
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M16.5 3.5C15.6 4.2 15.2 5.4 15.4 6.6"
        stroke={stem}
        strokeOpacity={bodyOpacity}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M13.2 6.8C14.7 5.8 16.8 6.1 17.8 7.5C18.9 9.1 18.4 12.1 16.4 15.1C14.2 18.4 10.2 20.6 5.9 20.5C4.8 20.5 4.4 19.3 5.2 18.6C7.8 16.4 9.7 13.7 10.9 10.6C11.5 9.0 12.1 7.6 13.2 6.8Z"
        fill={body}
        fillOpacity={bodyOpacity}
      />
      {active && (
        <path
          d="M14.3 9.2C13.6 11.4 12.3 13.6 10.4 15.5"
          stroke="#FFD2B8"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeOpacity="0.72"
        />
      )}
    </svg>
  );
}

export function CrownIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M3.5 17.5L5.2 7.5L9.6 11.6L12 5.5L14.4 11.6L18.8 7.5L20.5 17.5H3.5Z"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path d="M5 20H19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function SparkBadgeIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 2.5L14.3 9.2L21 11.5L14.3 13.8L12 20.5L9.7 13.8L3 11.5L9.7 9.2L12 2.5Z"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <circle cx="19" cy="5" r="1.4" fill="currentColor" />
    </svg>
  );
}

export function ChatBubbleIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M5 6.5C5 5.12 6.12 4 7.5 4H17.5C18.88 4 20 5.12 20 6.5V14.5C20 15.88 18.88 17 17.5 17H10.5L6 20V17H7.5C6.12 17 5 15.88 5 14.5V6.5Z"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="9.8" cy="10.5" r="1.1" fill="currentColor" />
      <circle cx="12.8" cy="10.5" r="1.1" fill="currentColor" />
      <circle cx="15.8" cy="10.5" r="1.1" fill="currentColor" />
    </svg>
  );
}

export function WarningTriangleIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 3L21 19.2C21.4 19.9 20.9 20.8 20.1 20.8H3.9C3.1 20.8 2.6 19.9 3 19.2L12 3Z"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M12 9.5V14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="17.2" r="1.1" fill="currentColor" />
    </svg>
  );
}

export function SoundWaveIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4.5 9.5H8.5L13.5 5.5V18.5L8.5 14.5H4.5C3.95 14.5 3.5 14.05 3.5 13.5V10.5C3.5 9.95 3.95 9.5 4.5 9.5Z"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path d="M16.8 8.8C17.8 9.7 18.4 10.8 18.4 12C18.4 13.2 17.8 14.3 16.8 15.2" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M19.3 6.3C21 7.8 22 9.8 22 12C22 14.2 21 16.2 19.3 17.7" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

export function RefreshSpinIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M20 11A8 8 0 0 0 6.3 5.7L4 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 4V8H8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 13A8 8 0 0 0 17.7 18.3L20 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20 20V16H16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function MapPinIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11Z"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="10" r="2.2" fill="currentColor" />
    </svg>
  );
}

export function ThumbsUpIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M7 10.5V20H4.5A1.5 1.5 0 0 1 3 18.5v-6.5A1.5 1.5 0 0 1 4.5 10.5H7Zm0 0 3.4-6.1A2 2 0 0 1 14 5.4V9.5h4.3a2 2 0 0 1 2 2.4l-1.1 6.2A2.2 2.2 0 0 1 17 20H7"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function QuestionSparkIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9.2" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.8" />
      <path d="M9.5 9.2a2.6 2.6 0 0 1 5 1c0 1.6-2.5 2-2.5 3.6" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="12" cy="17.2" r="1.1" fill="currentColor" />
    </svg>
  );
}

export function ShieldCheckIcon({ className = 'h-3.5 w-3.5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 3L19.5 6.2V11.8C19.5 16.4 16.3 19.9 12 21.2C7.7 19.9 4.5 16.4 4.5 11.8V6.2L12 3Z"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M8.8 12.2L11 14.4L15.4 9.8" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
