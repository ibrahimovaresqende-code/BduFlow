export function BrandLogo({
  className = '',
  lightText = false,
  size = 'md',
}: {
  className?: string;
  lightText?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  const iconDim = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-[17px]';

  return (
    <span className={`inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0 ${className}`}>
      <svg
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconDim} shrink-0`}
        aria-hidden="true"
      >
        <rect
          width="36"
          height="36"
          rx="9"
          fill={lightText ? '#102A4C' : '#0B1F3A'}
        />
        {lightText && (
          <rect
            x="0.5"
            y="0.5"
            width="35"
            height="35"
            rx="8.5"
            stroke="#22D3EE"
            strokeOpacity="0.28"
          />
        )}
        <path d="M18 7.5L8 12.4V14.2H28V12.4L18 7.5Z" fill="#ECFEFF" />
        <rect x="10.5" y="16" width="2.8" height="9.5" rx="1" fill="#FFFFFF" />
        <rect x="16.6" y="16" width="2.8" height="9.5" rx="1" fill="#CFFAFE" />
        <path
          d="M22.7 16H25.5V22.2C25.5 24.3 23.8 26 21.7 26H10.5"
          stroke="#22D3EE"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx="24.1" cy="24.5" r="2.2" fill="#22D3EE" />
      </svg>
      <span
        className={`font-display font-bold tracking-tight ${textSize} ${
          lightText ? 'text-white' : 'text-[#0B1F3A]'
        }`}
      >
        Bdu<span className={lightText ? 'text-[#22D3EE]' : 'text-[#0891B2]'}>Flow</span>
      </span>
    </span>
  );
}
