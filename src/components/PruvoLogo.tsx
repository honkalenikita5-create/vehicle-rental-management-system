interface PruvoLogoProps {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { icon: 'w-7 h-7', text: 'text-base', tagline: 'text-[11px]' },
  md: { icon: 'w-8 h-8', text: 'text-xl', tagline: 'text-xs' },
  lg: { icon: 'w-10 h-10', text: 'text-2xl', tagline: 'text-xs' },
} as const;

export function PruvoLogo({
  variant = 'dark',
  size = 'md',
  showTagline = false,
  className = '',
}: PruvoLogoProps) {
  const s = SIZE_MAP[size];
  const isLight = variant === 'light';

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <svg
        viewBox="0 0 40 40"
        fill="none"
        aria-hidden="true"
        className={`${s.icon} shrink-0`}
      >
        <rect
          width="40"
          height="40"
          rx="10"
          fill={isLight ? '#1D4ED8' : '#0F172A'}
        />
        {/* Subtle forward-motion road lane + geometric P mobility mark */}
        <path
          d="M8.5 29L13.5 14"
          stroke={isLight ? '#93C5FD' : '#3B82F6'}
          strokeWidth="2.75"
          strokeLinecap="round"
        />
        <path
          d="M12.5 29L18.5 11H26C30.2 11 32.5 13.4 32.5 16.9C32.5 20.6 29.8 23.1 25.2 23.1H18.5L16.5 29H12.5Z"
          fill="#FFFFFF"
        />
        <path
          d="M20.2 19.2H24.9C27.1 19.2 28.4 18.2 28.4 16.8C28.4 15.5 27.1 14.6 24.9 14.6H21.6L20.2 19.2Z"
          fill={isLight ? '#1D4ED8' : '#0F172A'}
        />
      </svg>

      <span className="inline-flex flex-col leading-none">
        <span
          className={`${s.text} font-extrabold uppercase tracking-[0.16em] whitespace-nowrap ${
            isLight ? 'text-white' : 'text-slate-950'
          }`}
        >
          PRUVO
        </span>
        {showTagline && (
          <span
            className={`mt-1 ${s.tagline} font-medium tracking-normal whitespace-nowrap ${
              isLight ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            Your Journey. Your Choice. Your PRUVO.
          </span>
        )}
      </span>
    </span>
  );
}
