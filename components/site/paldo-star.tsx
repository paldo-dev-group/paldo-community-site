import { useId } from "react";

/** Points of a five-point star centred on (50, 52): outer radius `r`, inner radius `ir`. */
function starPoints(r: number, ir: number) {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? r : ir;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    pts.push(`${(50 + radius * Math.cos(angle)).toFixed(2)},${(52 + radius * Math.sin(angle)).toFixed(2)}`);
  }
  return pts.join(" ");
}

const OUTER = starPoints(44, 20);
const INNER = starPoints(30, 13.5);

/**
 * The Paldo star: a rounded gold star with a bevel and a small spark. Original artwork drawn
 * for this site. "Paldo" means a big win (jackpot) in Visayan, which is the idea.
 */
export function PaldoStar({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 100 120" className={className} role="presentation" focusable="false">
      <defs>
        <linearGradient id={`${id}-o`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FDE68A" />
          <stop offset="0.55" stopColor="#FBBF24" />
          <stop offset="1" stopColor="#D97706" />
        </linearGradient>
        <linearGradient id={`${id}-i`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FEF3C7" />
          <stop offset="1" stopColor="#FBBF24" />
        </linearGradient>
      </defs>
      <polygon points={OUTER} fill={`url(#${id}-o)`} stroke="#B45309" strokeWidth="3" strokeLinejoin="round" />
      <polygon points={INNER} fill={`url(#${id}-i)`} stroke="#F59E0B" strokeWidth="1.5" strokeLinejoin="round" opacity="0.95" />
      <path d="M50 30 L53 45 L48 45 Z" fill="#fff" opacity="0.55" />
      <path d="M78 18 l1.8 5.2 l5.2 1.8 l-5.2 1.8 l-1.8 5.2 l-1.8 -5.2 l-5.2 -1.8 l5.2 -1.8 Z" fill="#F8FAFC" />
    </svg>
  );
}
