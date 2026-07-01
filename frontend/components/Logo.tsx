import { cn } from "@/lib/utils";

interface LogoProps {
  className?: string;
  /** Size of the sparkline icon in px */
  iconSize?: number;
  /** text-sm (nav) or text-xl (auth panel) etc */
  wordmarkClass?: string;
  /** Force white text — for dark brand panel */
  light?: boolean;
}

function SparklineIcon({ size, className }: { size: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* trend line */}
      <polyline
        points="2,17 7,11 13,6 18,2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* data points */}
      <circle cx="2"  cy="17" r="2.2" fill="currentColor" />
      <circle cx="7"  cy="11" r="2.2" fill="currentColor" />
      <circle cx="13" cy="6"  r="2.2" fill="currentColor" />
      <circle cx="18" cy="2"  r="2.2" fill="currentColor" />
    </svg>
  );
}

export function Logo({ className, iconSize = 18, wordmarkClass, light = false }: LogoProps) {
  const color = light ? "text-white" : "text-foreground";
  const mutedColor = light ? "text-white/35" : "text-foreground/30";

  return (
    <div className={cn("flex items-center gap-2 select-none", className)}>
      <SparklineIcon size={iconSize} className={color} />
      <span className={cn("font-display font-semibold tracking-tight", wordmarkClass ?? "text-sm", color)}>
        ds
        <span className={mutedColor}>buddy</span>
      </span>
    </div>
  );
}
