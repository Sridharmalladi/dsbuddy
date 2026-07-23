import { cn } from "@/lib/utils";

interface LogoProps {
  className?: string;
  /** Size of the cloud icon in px */
  iconSize?: number;
  /** text-sm (nav) or text-xl (auth panel) etc */
  wordmarkClass?: string;
  /** Force white text — for dark brand panel */
  light?: boolean;
}

// Face is fixed-dark regardless of app theme — same reasoning as the
// "buddy" pill below: it sits on a fixed mint-green fill, so a theme-driven
// color (e.g. background-cutout) would render as white eyes in light mode.
const FACE_COLOR = "#15131C";

function CloudIcon({ size, className }: { size: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="7" y="16" width="18" height="8" rx="4" fill="#6FE0A8" />
      <circle cx="11" cy="15" r="5" fill="#6FE0A8" />
      <circle cx="17" cy="12" r="6.5" fill="#6FE0A8" />
      <circle cx="23" cy="15.5" r="4.7" fill="#6FE0A8" />
      <circle cx="13" cy="16.5" r="1.4" fill={FACE_COLOR} />
      <circle cx="20" cy="16.5" r="1.4" fill={FACE_COLOR} />
      <path
        d="M13.5 19.5 Q16.5 22 19.5 19.5"
        stroke={FACE_COLOR}
        strokeWidth="1.5"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Logo({ className, iconSize = 26, wordmarkClass, light = false }: LogoProps) {
  const color = light ? "text-white" : "text-foreground";

  return (
    <div className={cn("flex items-center gap-2 select-none", className)}>
      <CloudIcon size={iconSize} className={color} />
      <span className={cn("font-display font-bold tracking-tight flex items-baseline gap-0.5", wordmarkClass ?? "text-sm", color)}>
        ds
        <span className="rounded-md bg-[#6FE0A8] px-1.5 text-[#15131C]">buddy</span>
      </span>
    </div>
  );
}
