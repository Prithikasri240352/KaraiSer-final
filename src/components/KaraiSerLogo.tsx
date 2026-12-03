import React, { useId } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { EASE_EXPO_OUT } from './MotionPrimitives';

interface KaraiSerLogoProps {
  compact?: boolean;
  subtitle?: string;
  /** true = dark ink on light mint/white canvas; false = crisp white + mint-teal on dark pine cover */
  inverted?: boolean;
  size?: 'sm' | 'md' | 'lg';
  animated?: boolean;
  className?: string;
}

const FULL_HEIGHT_CLASS: Record<NonNullable<KaraiSerLogoProps['size']>, string> = {
  sm: 'h-7',
  md: 'h-8',
  lg: 'h-11 sm:h-12',
};

const MARK_HEIGHT_CLASS: Record<NonNullable<KaraiSerLogoProps['size']>, string> = {
  sm: 'h-7',
  md: 'h-8',
  lg: 'h-10',
};

/**
 * Preserves the exact KaraiSer symbol geometry (house-apex K + location pin cutout +
 * 4 layered flood wave bands + 'araiSer' wordmark) while adapting colors cleanly to
 * the Reference Pine-Teal (#0B3B34) -> Jade (#14967F) -> Bright Mint (#2EC4A6) palette.
 */
export const KaraiSerLogo: React.FC<KaraiSerLogoProps> = ({
  compact = false,
  subtitle,
  inverted = true,
  size = 'md',
  animated = true,
  className = '',
}) => {
  const prefersReduced = useReducedMotion();
  const uid = useId().replace(/:/g, '');
  const clipId = `ks-k-clip-${uid}`;
  const pinMaskId = `ks-pin-mask-${uid}`;

  const heightClass = compact ? MARK_HEIGHT_CLASS[size] : FULL_HEIGHT_CLASS[size];

  // Reference Pine-Jade-Mint gradient bands
  const waveColors = inverted
    ? ['#06241e', '#0b3b34', '#14967f', '#2ec4a6']
    : ['#14967f', '#2ec4a6', '#5eead4', '#ccfbf1'];

  const wordPrimary = inverted ? '#0f2420' : '#ffffff';
  const wordAccent = inverted ? '#14967f' : '#2ec4a6';

  return (
    <motion.div
      initial={animated && !prefersReduced ? { opacity: 0, y: -4 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: EASE_EXPO_OUT }}
      className={`inline-flex items-center gap-3 shrink-0 group select-none ${className}`}
    >
      <div
        className={`relative flex items-center justify-center shrink-0 transition-transform duration-200 ease-out group-hover:scale-[1.03] ${
          compact
            ? `p-1.5 rounded-xl border ${
                inverted
                  ? 'bg-[#e8f5f1] border-[#14967f]/25 shadow-[0_2px_10px_rgba(15,118,110,0.08)] group-hover:border-[#14967f]/45'
                  : 'bg-[#0b3b34] border-[#2ec4a6]/35 shadow-[0_0_18px_rgba(46,196,166,0.18)] group-hover:border-[#2ec4a6]/60'
              }`
            : ''
        }`}
      >
        {compact ? (
          <svg
            viewBox="0 0 221 266"
            className={`${heightClass} w-auto block`}
            role="img"
            aria-label="KaraiSer Flood Intelligent System emblem"
          >
            <defs>
              <clipPath id={clipId}>
                <path d="M10 46 L48 8 L86 46 L68 46 L68 124 L138 32 L198 32 L112 140 L206 258 L142 258 L68 164 L68 258 L28 258 L28 46 Z" />
              </clipPath>
              <mask id={pinMaskId}>
                <rect x="0" y="0" width="221" height="266" fill="white" />
                <path
                  d="M48 64 C37 64 29 72.5 29 83 C29 97.5 48 117 48 117 C48 117 67 97.5 67 83 C67 72.5 59 64 48 64 Z"
                  fill="black"
                />
                <circle cx="48" cy="83" r="6.5" fill="white" />
              </mask>
            </defs>

            <g clipPath={`url(#${clipId})`} mask={`url(#${pinMaskId})`}>
              <rect x="0" y="0" width="221" height="266" fill={waveColors[0]} />
              <path
                d="M-10 105 Q32 95 72 108 T154 106 T235 104 L235 270 L-10 270 Z"
                fill={waveColors[1]}
              />
              <path
                d="M-10 152 Q36 142 78 156 T162 152 T235 150 L235 270 L-10 270 Z"
                fill={waveColors[2]}
              />
              <path
                d="M-10 200 Q34 190 80 204 T165 200 T235 198 L235 270 L-10 270 Z"
                fill={waveColors[3]}
              />
            </g>
          </svg>
        ) : (
          <svg
            viewBox="0 0 607 266"
            className={`${heightClass} w-auto block`}
            role="img"
            aria-label="KaraiSer Flood Intelligent System"
          >
            <defs>
              <clipPath id={clipId}>
                <path d="M10 46 L48 8 L86 46 L68 46 L68 124 L138 32 L198 32 L112 140 L206 258 L142 258 L68 164 L68 258 L28 258 L28 46 Z" />
              </clipPath>
              <mask id={pinMaskId}>
                <rect x="0" y="0" width="221" height="266" fill="white" />
                <path
                  d="M48 64 C37 64 29 72.5 29 83 C29 97.5 48 117 48 117 C48 117 67 97.5 67 83 C67 72.5 59 64 48 64 Z"
                  fill="black"
                />
                <circle cx="48" cy="83" r="6.5" fill="white" />
              </mask>
            </defs>

            <g clipPath={`url(#${clipId})`} mask={`url(#${pinMaskId})`}>
              <rect x="0" y="0" width="221" height="266" fill={waveColors[0]} />
              <path
                d="M-10 105 Q32 95 72 108 T154 106 T235 104 L235 270 L-10 270 Z"
                fill={waveColors[1]}
              />
              <path
                d="M-10 152 Q36 142 78 156 T162 152 T235 150 L235 270 L-10 270 Z"
                fill={waveColors[2]}
              />
              <path
                d="M-10 200 Q34 190 80 204 T165 200 T235 198 L235 270 L-10 270 Z"
                fill={waveColors[3]}
              />
            </g>

            <text
              x="220"
              y="248"
              fontFamily="Outfit, Plus Jakarta Sans, system-ui, sans-serif"
              fontSize="126"
              fontWeight="700"
              letterSpacing="-2"
            >
              <tspan fill={wordPrimary}>arai</tspan>
              <tspan fill={wordAccent}>Ser</tspan>
            </text>
          </svg>
        )}
      </div>

      {!compact && subtitle && (
        <div
          className={`pl-3 border-l min-w-0 ${
            inverted ? 'border-[#0b3b34]/15' : 'border-[#2ec4a6]/30'
          }`}
        >
          <div
            className={`text-[11px] font-sans font-semibold tracking-[0.1em] uppercase whitespace-nowrap leading-tight ${
              inverted ? 'text-[#3d5752]' : 'text-[#c8e6df]'
            }`}
          >
            {subtitle}
          </div>
        </div>
      )}
    </motion.div>
  );
};
