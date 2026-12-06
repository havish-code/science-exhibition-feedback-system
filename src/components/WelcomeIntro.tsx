import { useEffect, useState } from 'react';
import { ArrowRight, FlaskConical, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

interface WelcomeIntroProps {
  schoolName: string;
  exhibitionTitle: string;
  projectName: string;
}

export function WelcomeIntro({
  schoolName,
  exhibitionTitle,
  projectName,
}: WelcomeIntroProps) {
  const [visible, setVisible] = useState<boolean>(true);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setReducedMotion(prefersReduced);

    const timer = window.setTimeout(() => {
      setVisible(false);
    }, prefersReduced ? 1000 : 7000);

    return () => window.clearTimeout(timer);
  }, []);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          data-testid="welcome-intro-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={`Welcome to ${schoolName}`}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.02 }}
          transition={{ duration: reducedMotion ? 0.15 : 0.45, ease: 'easeInOut' }}
          className="no-print fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-[#071122] px-6 text-white"
        >
          {/* Ambient radial glow & subtle scientific grid */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_25%_20%,rgba(56,189,248,0.22),transparent_48%),radial-gradient(circle_at_80%_75%,rgba(37,99,235,0.26),transparent_52%)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-20 [background-image:linear-gradient(to_right,rgba(148,163,184,0.16)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.16)_1px,transparent_1px)] [background-size:44px_44px]"
          />

          <div className="relative z-10 max-w-xl w-full text-center">
            {/* Animated Orbital Science Crest */}
            <motion.div
              initial={reducedMotion ? false : { scale: 0.72, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
              className="relative mx-auto mb-6 flex h-24 w-24 items-center justify-center"
            >
              {!reducedMotion && (
                <motion.div
                  aria-hidden="true"
                  animate={{ rotate: 360 }}
                  transition={{ duration: 8, repeat: Infinity, ease: 'linear' }}
                  className="absolute inset-0 rounded-full border border-dashed border-[#38BDF8]/50"
                />
              )}
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2563EB] to-[#0891B2] shadow-lg shadow-sky-500/25 ring-1 ring-white/20">
                <FlaskConical className="h-8 w-8 text-white" aria-hidden="true" />
              </div>
            </motion.div>

            {/* Welcome Eyebrow */}
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15, duration: 0.4 }}
              className="inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-400/10 px-4 py-1 text-xs font-semibold uppercase tracking-[0.22em] text-[#38BDF8] mb-4"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Welcome
            </motion.div>

            {/* School Name Headline */}
            <motion.h2
              initial={reducedMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25, duration: 0.5 }}
              className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white leading-tight"
            >
              {schoolName}
            </motion.h2>

            {/* Exhibition & Project Subtitle */}
            <motion.p
              initial={reducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4, duration: 0.45 }}
              className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed"
            >
              {exhibitionTitle ? `${exhibitionTitle} · ` : ''}
              <span className="font-semibold text-sky-200">{projectName}</span>
            </motion.p>

            {/* Animated progress sweep */}
            <div className="mx-auto mt-7 h-1 w-48 overflow-hidden rounded-full bg-slate-800">
              <motion.div
                initial={{ width: '0%' }}
                animate={{ width: '100%' }}
                transition={{ duration: reducedMotion ? 0.4 : 2.1, ease: 'easeInOut' }}
                className="h-full rounded-full bg-gradient-to-r from-[#38BDF8] to-[#2563EB]"
              />
            </div>

            <motion.div
              initial={reducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.45, duration: 0.4 }}
              className="mt-6 flex flex-col items-center gap-3"
            >
              <button
                type="button"
                onClick={() => setVisible(false)}
                className="inline-flex items-center gap-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer backdrop-blur-sm"
              >
                Enter Exhibition Feedback
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
