import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { KaraiSerLogo } from './KaraiSerLogo';
import { EASE_EXPO_OUT } from './MotionPrimitives';

interface BrandedLoaderProps {
  message?: string;
}

export const BrandedLoader: React.FC<BrandedLoaderProps> = ({
  message = 'Initializing KaraiSer Flood Intelligent System',
}) => {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: prefersReduced ? 0.05 : 0.28, ease: EASE_EXPO_OUT }}
      className="fixed inset-0 z-[120] ks-hero-gradient ks-arch-grid flex flex-col items-center justify-center px-6 select-none overflow-hidden"
      role="status"
      aria-live="polite"
      aria-label={message}
    >
      {/* Reference geometric corner dot-matrix accents */}
      <div className="pointer-events-none absolute top-8 left-8 w-24 h-24 ks-dot-matrix opacity-70" aria-hidden="true" />
      <div className="pointer-events-none absolute bottom-8 right-8 w-24 h-24 ks-dot-matrix opacity-70" aria-hidden="true" />

      {/* Mint-teal ambient glow */}
      <div
        className="pointer-events-none absolute w-[480px] h-[480px] rounded-full opacity-25 blur-[120px]"
        style={{ background: 'radial-gradient(circle, #2ec4a6 0%, transparent 70%)' }}
        aria-hidden="true"
      />

      <motion.div
        initial={prefersReduced ? { opacity: 1 } : { opacity: 0, scale: 0.94, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.4, ease: EASE_EXPO_OUT }}
        className="relative z-10 flex flex-col items-center text-center max-w-sm w-full"
      >
        {/* Concentric mint ring + white hexagonal emblem container matching reference Slides 3/6 */}
        <div className="relative w-28 h-28 flex items-center justify-center mb-6">
          {!prefersReduced && (
            <motion.span
              aria-hidden="true"
              animate={{ scale: [0.94, 1.12, 0.94], opacity: [0.5, 0.15, 0.5] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute inset-0 rounded-full border-2 border-[#2ec4a6]/45"
            />
          )}
          <div className="w-22 h-22 rounded-full bg-[#e8f5f1] border border-[#14967f]/25 flex items-center justify-center shadow-[0_16px_38px_rgba(11,59,52,0.12)]">
            <div className="w-16 h-16 rounded-2xl bg-white border border-[#14967f]/20 flex items-center justify-center shadow-sm">
              <KaraiSerLogo compact size="md" animated={false} />
            </div>
          </div>
        </div>

        <KaraiSerLogo size="md" animated={false} className="mb-2" />
        <div className="ks-heading-rule mx-auto my-2.5" aria-hidden="true" />
        <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#0f766e] mb-6">
          KaraiSer Flood Intelligent System
        </div>

        {/* Teal progress track */}
        <div className="w-52 h-1.5 rounded-full bg-[#0b3b34]/10 overflow-hidden mb-4">
          {prefersReduced ? (
            <div className="h-full w-full ks-pill-bar" />
          ) : (
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: '340%' }}
              transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
              className="h-full w-1/3 rounded-full bg-gradient-to-r from-[#2ec4a6] via-[#14967f] to-[#0b3b34]"
            />
          )}
        </div>

        <p className="text-xs font-medium tracking-wide text-[#3d5752]">
          {message}
        </p>
      </motion.div>
    </motion.div>
  );
};
