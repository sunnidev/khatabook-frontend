import { cn } from '@/lib/utils';

interface BrandMarkProps {
  readonly compact?: boolean;
  readonly inverted?: boolean;
  readonly className?: string;
}

/**
 * Approved Ledger Green ruled-page mark (Phase 02 UX-201, docs/design/prototypes/assets/ledger.svg).
 * Always preserves the "KhataFlow" name in LTR even inside Urdu RTL layouts.
 */
export function BrandMark({ compact = false, inverted = false, className }: BrandMarkProps) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="34"
        height="34"
        viewBox="0 0 48 48"
        aria-hidden="true"
        className="h-[34px] w-[34px] shrink-0"
      >
        <rect width="48" height="48" rx="13" fill="#d7eb98" />
        <g
          fill="none"
          stroke="#194a39"
          strokeWidth="3"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <path d="M10 14l13 4 15-7v23l-15 6-13-5zM23 18v22" />
          <path d="m15 21 4 1m-4 5 4 1m9-7 6-3m-6 9 6-3" />
        </g>
      </svg>
      {!compact ? (
        <span
          dir="ltr"
          className={cn(
            'ltr-isolate text-xl font-bold tracking-tight',
            inverted ? 'text-rail-foreground' : 'text-foreground',
          )}
        >
          KhataFlow
        </span>
      ) : null}
    </span>
  );
}
