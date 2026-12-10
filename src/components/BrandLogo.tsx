import React, { useId } from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  subtitle?: string;
  variant?: 'dark' | 'light';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  sm: 'w-8 h-8',
  md: 'w-9 h-9',
  lg: 'w-11 h-11',
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  showText = false,
  subtitle,
  variant = 'dark',
  className = '',
}) => {
  const isDark = variant === 'dark';
  const clipId = useId();

  const trianglePath = 'M50 6 L88 86 L12 86 Z';
  const yCurvePath =
    'M45.5 86.5 C45.5 60 36 40 15 35.5 L15 25.5 C33 25 45 36 50 54 C55 36 67 25 85 25.5 L85 35.5 C64 40 54.5 60 54.5 86.5 Z';

  return (
    <div className={`inline-flex items-center gap-3 shrink-0 ${className}`}>
      <div
        className={`${SIZE_CLASSES[size]} rounded-xl flex items-center justify-center shrink-0 bg-white shadow-sm border ${
          isDark ? 'border-white/20' : 'border-slate-200'
        } p-1`}
      >
        <svg
          viewBox="0 0 100 92"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full"
          aria-label="Acharya logo"
        >
          <defs>
            <clipPath id={clipId}>
              <path d={trianglePath} />
            </clipPath>
          </defs>
          {/* Royal blue Acharya triangle */}
          <path d={trianglePath} fill="#1E2F7D" />
          {/* Saffron orange extending arcs */}
          <path d={yCurvePath} fill="#EE891B" />
          {/* White interior Y-curve clipped strictly inside the triangle */}
          <path d={yCurvePath} fill="#FFFFFF" clipPath={`url(#${clipId})`} />
        </svg>
      </div>

      {showText && (
        <div className="min-w-0">
          <div
            className={`font-display font-bold tracking-tight leading-tight whitespace-nowrap ${
              size === 'lg' ? 'text-lg' : 'text-base'
            } ${isDark ? 'text-white' : 'text-slate-900'}`}
          >
            Faculty Connect
          </div>
          {subtitle && (
            <div
              className={`text-[11px] font-medium leading-tight whitespace-nowrap ${
                isDark ? 'text-amber-300/95' : 'text-slate-500'
              }`}
            >
              {subtitle}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
