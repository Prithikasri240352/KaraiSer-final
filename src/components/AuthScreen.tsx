import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  User,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { KaraiSerLogo } from './KaraiSerLogo';
import { EASE_EXPO_OUT } from './MotionPrimitives';

type AuthMode = 'login' | 'signup' | 'forgot';

interface AuthScreenProps {
  initialMode?: 'login' | 'signup';
  onBackToLanding?: () => void;
}

const MODE_TABS: { id: AuthMode; label: string }[] = [
  { id: 'login', label: 'Sign In' },
  { id: 'signup', label: 'Sign Up' },
  { id: 'forgot', label: 'Forgot' },
];

const GoogleMark: React.FC = () => (
  <svg
    className="w-[18px] h-[18px] shrink-0"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialMode = 'login',
  onBackToLanding,
}) => {
  const {
    rememberedEmail,
    login,
    loginWithGoogle,
    signup,
    requestPasswordReset,
    completePasswordReset,
  } = useAuth();
  const prefersReduced = useReducedMotion();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [identifier, setIdentifier] = useState(rememberedEmail || 'operator@karaiser.in');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('District Operations Officer');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [resetEmail, setResetEmail] = useState(rememberedEmail || 'operator@karaiser.in');
  const [resetCodeSent, setResetCodeSent] = useState<string | null>(null);
  const [enteredResetCode, setEnteredResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const anyLoading = loading || googleLoading;

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setNotice(null);
    setSuccessMsg(null);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await login({ identifier, password, rememberMe });
      if (!res.ok) setError(res.error ?? 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    setSuccessMsg(null);
    setGoogleLoading(true);
    try {
      const res = await loginWithGoogle(rememberMe);
      if (!res.ok) {
        if (res.cancelled) {
          setNotice(res.error ?? 'Google sign-in was cancelled.');
        } else {
          setError(res.error ?? 'Google authentication failed.');
        }
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleQuickDemoSignIn = async () => {
    setIdentifier('operator@karaiser.in');
    setPassword('karaiser2026');
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await login({ identifier: 'operator@karaiser.in', password: 'karaiser2026', rememberMe });
    } finally {
      setLoading(false);
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await signup({ fullName, email: identifier, role, password, rememberMe });
      if (!res.ok) setError(res.error ?? 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSuccessMsg(null);
    const res = requestPasswordReset(resetEmail);
    if (!res.ok) {
      setError(res.error ?? 'Could not locate operator account.');
      return;
    }
    setResetCodeSent(res.code ?? null);
    setSuccessMsg(`Recovery code for ${res.email}: ${res.code} — enter below.`);
  };

  const handleCompleteReset = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = completePasswordReset({
      identifier: resetEmail,
      code: enteredResetCode,
      newPassword,
    });
    if (!res.ok) {
      setError(res.error ?? 'Password reset failed.');
      return;
    }
    setResetCodeSent(null);
    setEnteredResetCode('');
    setNewPassword('');
    setMode('login');
    setIdentifier(resetEmail);
    setPassword('');
    setSuccessMsg('Password updated. Sign in with your new credentials.');
  };

  return (
    <div className="min-h-screen ks-hero-gradient ks-arch-grid text-[#0f2420] relative overflow-hidden flex flex-col">
      {/* ── INTEGRATED LIGHT BACKGROUND LAYER WITH LARGE BORDERLESS TRANSPARENT VISUAL ── */}
      <div
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
        aria-hidden="true"
      >
        {/* Reference Template Diagonal Angled Teal Ribbon & Hatched Accent */}
        <div className="hidden lg:block absolute -left-24 top-12 w-[360px] h-[540px] -rotate-[22deg] bg-gradient-to-br from-[#2ec4a6]/16 via-[#14967f]/8 to-transparent" />
        <div className="hidden lg:block absolute left-10 top-20 w-24 h-24 ks-dot-matrix opacity-65" />
        <div className="hidden lg:block absolute right-14 bottom-20 w-28 h-28 ks-dot-matrix opacity-55" />

        {/* Soft Radial Atmospheric Glows */}
        <div
          className="absolute -bottom-24 left-[-6%] w-[640px] h-[520px] rounded-full opacity-40 blur-[120px] ks-ambient-drift"
          style={{
            background:
              'radial-gradient(circle, rgba(46, 196, 166, 0.34) 0%, rgba(20, 150, 127, 0.12) 48%, transparent 74%)',
          }}
        />
        <div
          className="absolute top-14 right-[10%] w-[440px] h-[440px] rounded-full opacity-30 blur-[120px]"
          style={{ background: 'radial-gradient(circle, rgba(46, 196, 166, 0.32) 0%, transparent 70%)' }}
        />

        {/* Large Flood-Rescue Visual Integrated Directly Behind Login Content (no card, no frame, feathered blend) */}
        <motion.img
          initial={prefersReduced ? { opacity: 0.72 } : { opacity: 0, scale: 1.03, y: 14 }}
          animate={{ opacity: 0.78, scale: 1, y: 0 }}
          transition={{ duration: 0.7, ease: EASE_EXPO_OUT }}
          src="/assets/aistudio/Screenshot_2026-12-02_220003_f8541976.png"
          alt=""
          referrerPolicy="no-referrer"
          draggable={false}
          className="absolute left-1/2 -translate-x-1/2 lg:translate-x-0 lg:left-[-2%] xl:left-[1%] bottom-0 w-[135vw] sm:w-[95vw] lg:w-[60vw] xl:w-[56vw] max-w-[940px] h-auto aspect-[641/418] object-contain bg-transparent mix-blend-multiply ks-float-slow select-none"
          style={{
            maskImage:
              'radial-gradient(ellipse 88% 84% at 46% 62%, rgba(0,0,0,0.96) 52%, rgba(0,0,0,0.45) 78%, transparent 100%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 88% 84% at 46% 62%, rgba(0,0,0,0.96) 52%, rgba(0,0,0,0.45) 78%, transparent 100%)',
          }}
        />

        {/* Soft Mint-White Directional Veil Keeping Left Headline & Right Card Crisp */}
        <div
          className="hidden lg:block absolute inset-0"
          style={{
            background:
              'linear-gradient(105deg, rgba(243,249,247,0.52) 0%, rgba(243,249,247,0.18) 44%, rgba(255,255,255,0.82) 70%, rgba(243,249,247,0.94) 100%)',
          }}
        />
        <div
          className="lg:hidden absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(243,249,247,0.72) 0%, rgba(243,249,247,0.48) 38%, rgba(255,255,255,0.88) 72%, rgba(243,249,247,0.96) 100%)',
          }}
        />
      </div>

      {/* ── Top Navigation Bar ── */}
      <motion.header
        initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: EASE_EXPO_OUT }}
        className="relative z-30 h-16 px-5 sm:px-10 border-b border-[#0b3b34]/10 bg-white/88 backdrop-blur-md flex items-center justify-between gap-4"
      >
        <KaraiSerLogo
          size="sm"
          subtitle="KaraiSer Flood Intelligent System"
          animated={false}
        />

        <div className="flex items-center gap-4">
          {onBackToLanding && (
            <button
              type="button"
              onClick={onBackToLanding}
              className="ks-btn-outline px-4 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Overview</span>
            </button>
          )}
        </div>
      </motion.header>

      {/* ── Main Content Foreground Over Integrated Background Visual ── */}
      <main className="relative z-20 flex-1 max-w-[1320px] w-full mx-auto px-5 sm:px-10 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* ── LEFT: Focused Brand Welcome Over Integrated Background Visual ── */}
        <motion.section
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, x: -16 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, ease: EASE_EXPO_OUT }}
          className="lg:col-span-6 space-y-4 self-start lg:self-center pt-2 lg:pb-36"
          aria-labelledby="auth-brand-heading"
        >
          <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#0f766e]">
            Welcome to KaraiSer
          </div>

          <div>
            <h1
              id="auth-brand-heading"
              className="font-display font-black uppercase tracking-tight text-4xl sm:text-5xl xl:text-[54px] leading-[0.96] text-[#0f2420]"
            >
              KaraiSer
              <span className="block text-[#14967f] text-2xl sm:text-3xl xl:text-[34px] mt-1.5">
                Flood Intelligent System
              </span>
            </h1>
            <div className="ks-heading-rule mt-4" aria-hidden="true" />
          </div>

          <p className="text-sm sm:text-base text-[#3d5752] leading-relaxed max-w-md font-medium">
            Sign in to access Chennai District flood intelligence, evacuation routing, and shelter coordination.
          </p>
        </motion.section>

        {/* ── RIGHT: Crisp Frosted White Auth Card ── */}
        <section
          className="lg:col-span-6 flex justify-center lg:justify-end"
          aria-label="Authentication form"
        >
          <motion.div
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.45, delay: 0.08, ease: EASE_EXPO_OUT }}
            className="w-full max-w-[465px] ks-glass relative overflow-hidden"
          >
            {/* Reference Pine-Jade-Mint gradient top bar */}
            <div className="h-1.5 w-full bg-gradient-to-r from-[#2ec4a6] via-[#14967f] to-[#0b3b34]" />

            <div className="p-6 sm:p-8">
              <div className="flex items-start justify-between gap-4 mb-5">
                <div>
                  <div className="text-xs font-bold uppercase tracking-[0.14em] text-[#0f766e] mb-1">
                    {mode === 'login'
                      ? 'Operator Sign In'
                      : mode === 'signup'
                      ? 'Operator Registration'
                      : 'Credential Recovery'}
                  </div>
                  <h2 className="font-display font-bold text-2xl text-[#0f2420]">
                    {mode === 'login'
                      ? 'Welcome Back'
                      : mode === 'signup'
                      ? 'Create Operator Account'
                      : 'Reset Password'}
                  </h2>
                </div>
                <KaraiSerLogo
                  compact
                  size="md"
                  animated={false}
                  className={anyLoading ? 'animate-pulse' : ''}
                />
              </div>

              {/* Segmented Mode Switcher */}
              <div
                className="grid grid-cols-3 rounded-full border border-[#0b3b34]/10 bg-[#e8f5f1] p-1 mb-5"
                role="tablist"
                aria-label="Authentication mode"
              >
                {MODE_TABS.map((tab) => {
                  const isActive = mode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => switchMode(tab.id)}
                      className={`relative py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        isActive ? 'text-white' : 'text-[#3d5752] hover:text-[#0f2420]'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="auth-mode-pill"
                          transition={{ duration: 0.22, ease: EASE_EXPO_OUT }}
                          className="absolute inset-0 rounded-full bg-gradient-to-r from-[#14967f] to-[#0b3b34] shadow-sm"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Authentication Feedback Alerts */}
              <AnimatePresence mode="sync">
                {error && (
                  <motion.div
                    key="auth-error"
                    initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18, ease: EASE_EXPO_OUT }}
                    role="alert"
                    className="mb-4 p-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-800 flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </motion.div>
                )}
                {notice && (
                  <motion.div
                    key="auth-notice"
                    initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18, ease: EASE_EXPO_OUT }}
                    role="status"
                    className="mb-4 p-3 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-900 flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{notice}</span>
                  </motion.div>
                )}
                {successMsg && (
                  <motion.div
                    key="auth-success"
                    initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18, ease: EASE_EXPO_OUT }}
                    role="status"
                    className="mb-4 p-3 rounded-xl border border-[#14967f]/25 bg-[#e8f5f1] text-xs text-[#0b3b34] flex items-start gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#14967f] shrink-0 mt-0.5" />
                    <span>{successMsg}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* ── CONTINUE WITH GOOGLE CTA ── */}
              {(mode === 'login' || mode === 'signup') && (
                <div className="mb-5">
                  <motion.button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={anyLoading}
                    aria-busy={googleLoading}
                    whileHover={anyLoading || prefersReduced ? undefined : { y: -2, scale: 1.008 }}
                    whileTap={anyLoading || prefersReduced ? undefined : { scale: 0.985 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 26 }}
                    className="w-full py-2.5 px-5 rounded-full bg-white text-[#0f2420] font-semibold text-sm border border-[#0b3b34]/15 shadow-[0_4px_14px_rgba(11,59,52,0.06)] hover:bg-[#f3f9f7] hover:border-[#14967f] hover:shadow-[0_10px_24px_rgba(20,150,127,0.16)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14967f] transition-colors duration-150 flex items-center justify-center gap-3 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {googleLoading ? (
                      <>
                        <span className="w-4 h-4 border-2 border-[#0b3b34]/20 border-t-[#14967f] rounded-full animate-spin" />
                        <span>Connecting with Google...</span>
                      </>
                    ) : (
                      <>
                        <GoogleMark />
                        <span>Continue with Google</span>
                      </>
                    )}
                  </motion.button>

                  <div className="relative flex items-center gap-3 my-4" aria-hidden="true">
                    <div className="h-px flex-1 bg-[#0b3b34]/10" />
                    <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#5c7671]">
                      or with credentials
                    </span>
                    <div className="h-px flex-1 bg-[#0b3b34]/10" />
                  </div>
                </div>
              )}

              {/* ── AUTH FORMS ── */}
              <AnimatePresence mode="wait" initial={false}>
                {mode === 'login' && (
                  <motion.form
                    key="form-login"
                    initial={prefersReduced ? { opacity: 1 } : { opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, x: -10 }}
                    transition={{ duration: 0.2, ease: EASE_EXPO_OUT }}
                    onSubmit={handleLoginSubmit}
                    className="space-y-4"
                  >
                    <div>
                      <label
                        htmlFor="login-identifier"
                        className="block text-xs font-semibold text-[#3d5752] mb-1.5"
                      >
                        Email or Username
                      </label>
                      <div className="relative ks-field-group">
                        <Mail
                          className="w-4 h-4 ks-field-icon absolute left-3.5 top-1/2 -translate-y-1/2"
                          aria-hidden="true"
                        />
                        <input
                          id="login-identifier"
                          type="text"
                          required
                          autoComplete="username"
                          value={identifier}
                          onChange={(e) => setIdentifier(e.target.value)}
                          placeholder="operator@karaiser.in"
                          className="ks-input w-full pl-10 pr-3.5 py-2.5 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="login-password"
                          className="text-xs font-semibold text-[#3d5752]"
                        >
                          Password
                        </label>
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="text-xs font-semibold text-[#0f766e] hover:text-[#0b3b34] transition-colors cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="relative ks-field-group">
                        <Lock
                          className="w-4 h-4 ks-field-icon absolute left-3.5 top-1/2 -translate-y-1/2"
                          aria-hidden="true"
                        />
                        <input
                          id="login-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter password"
                          className="ks-input w-full pl-10 pr-10 py-2.5 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#5c7671] hover:text-[#0f766e] transition-colors cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-[#3d5752] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 accent-[#14967f] rounded"
                      />
                      Remember me on this workstation
                    </label>

                    <button
                      type="submit"
                      disabled={anyLoading}
                      aria-busy={loading}
                      className="group ks-btn-primary w-full py-3 px-5 text-sm flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {loading ? (
                        <>
                          <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          <span>Authenticating...</span>
                        </>
                      ) : (
                        <>
                          <span>Sign In to Workspace</span>
                          <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
                        </>
                      )}
                    </button>

                    <div className="pt-4 border-t border-[#0b3b34]/10 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-[#5c7671]">
                          Demo:{' '}
                          <span className="text-[#0f766e] font-semibold">operator@karaiser.in</span> /{' '}
                          <span className="text-[#0f766e] font-semibold">karaiser2026</span>
                        </span>
                        <button
                          type="button"
                          onClick={handleQuickDemoSignIn}
                          disabled={anyLoading}
                          className="ks-btn-emerald-outline px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          <span>Quick Demo</span>
                        </button>
                      </div>
                      <p className="text-xs text-[#5c7671] text-center">
                        New operator?{' '}
                        <button
                          type="button"
                          onClick={() => switchMode('signup')}
                          className="text-[#0f766e] hover:text-[#0b3b34] font-semibold transition-colors cursor-pointer"
                        >
                          Create an account
                        </button>
                      </p>
                    </div>
                  </motion.form>
                )}

                {mode === 'signup' && (
                  <motion.form
                    key="form-signup"
                    initial={prefersReduced ? { opacity: 1 } : { opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, x: -10 }}
                    transition={{ duration: 0.2, ease: EASE_EXPO_OUT }}
                    onSubmit={handleSignupSubmit}
                    className="space-y-3.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="signup-name"
                          className="block text-xs font-semibold text-[#3d5752] mb-1"
                        >
                          Full Name
                        </label>
                        <div className="relative ks-field-group">
                          <User
                            className="w-3.5 h-3.5 ks-field-icon absolute left-3 top-1/2 -translate-y-1/2"
                            aria-hidden="true"
                          />
                          <input
                            id="signup-name"
                            type="text"
                            required
                            autoComplete="name"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Priya Venkatesh"
                            className="ks-input w-full pl-9 pr-3 py-2 text-xs"
                          />
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="signup-role"
                          className="block text-xs font-semibold text-[#3d5752] mb-1"
                        >
                          Role
                        </label>
                        <div className="relative ks-field-group">
                          <ShieldCheck
                            className="w-3.5 h-3.5 ks-field-icon absolute left-3 top-1/2 -translate-y-1/2"
                            aria-hidden="true"
                          />
                          <input
                            id="signup-role"
                            type="text"
                            value={role}
                            onChange={(e) => setRole(e.target.value)}
                            placeholder="Shelter Officer"
                            className="ks-input w-full pl-9 pr-3 py-2 text-xs"
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="signup-email"
                        className="block text-xs font-semibold text-[#3d5752] mb-1"
                      >
                        Work Email
                      </label>
                      <div className="relative ks-field-group">
                        <Mail
                          className="w-3.5 h-3.5 ks-field-icon absolute left-3 top-1/2 -translate-y-1/2"
                          aria-hidden="true"
                        />
                        <input
                          id="signup-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={identifier}
                          onChange={(e) => setIdentifier(e.target.value)}
                          placeholder="name@karaiser.in"
                          className="ks-input w-full pl-9 pr-3 py-2 text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="signup-password"
                          className="block text-xs font-semibold text-[#3d5752] mb-1"
                        >
                          Password
                        </label>
                        <div className="relative ks-field-group">
                          <Lock
                            className="w-3.5 h-3.5 ks-field-icon absolute left-3 top-1/2 -translate-y-1/2"
                            aria-hidden="true"
                          />
                          <input
                            id="signup-password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={6}
                            autoComplete="new-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Min 6 chars"
                            className="ks-input w-full pl-9 pr-8 py-2 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-[#5c7671] hover:text-[#0f766e] transition-colors cursor-pointer"
                          >
                            {showPassword ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="signup-confirm-password"
                          className="block text-xs font-semibold text-[#3d5752] mb-1"
                        >
                          Confirm Password
                        </label>
                        <div className="relative ks-field-group">
                          <Lock
                            className="w-3.5 h-3.5 ks-field-icon absolute left-3 top-1/2 -translate-y-1/2"
                            aria-hidden="true"
                          />
                          <input
                            id="signup-confirm-password"
                            type={showConfirmPassword ? 'text' : 'password'}
                            required
                            minLength={6}
                            autoComplete="new-password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="Repeat password"
                            className="ks-input w-full pl-9 pr-8 py-2 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPassword((v) => !v)}
                            aria-label={
                              showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                            }
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-[#5c7671] hover:text-[#0f766e] transition-colors cursor-pointer"
                          >
                            {showConfirmPassword ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                    {password.length > 0 && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-[#5c7671]">
                          <span>Password Strength</span>
                          <span
                            className={
                              password.length >= 10
                                ? 'text-[#0f766e] font-semibold'
                                : password.length >= 6
                                ? 'text-amber-700 font-semibold'
                                : 'text-red-700 font-semibold'
                            }
                          >
                            {password.length >= 10
                              ? 'Strong'
                              : password.length >= 6
                              ? 'Good (6+ chars)'
                              : 'Too short'}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#0b3b34]/10 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-200 ${
                              password.length >= 10
                                ? 'w-full bg-[#14967f]'
                                : password.length >= 6
                                ? 'w-2/3 bg-amber-500'
                                : 'w-1/3 bg-red-500'
                            }`}
                          />
                        </div>
                      </div>
                    )}

                    <label className="flex items-center gap-2 text-xs text-[#3d5752] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 accent-[#14967f] rounded"
                      />
                      Keep me signed in on this device
                    </label>

                    <button
                      type="submit"
                      disabled={anyLoading}
                      aria-busy={loading}
                      className="group ks-btn-primary w-full py-3 px-5 text-sm flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {loading ? (
                        <>
                          <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          <span>Creating Account...</span>
                        </>
                      ) : (
                        <>
                          <span>Register &amp; Enter</span>
                          <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
                        </>
                      )}
                    </button>

                    <p className="text-xs text-[#5c7671] text-center pt-1">
                      Already registered?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="text-[#0f766e] hover:text-[#0b3b34] font-semibold transition-colors cursor-pointer"
                      >
                        Sign in
                      </button>
                    </p>
                  </motion.form>
                )}

                {mode === 'forgot' && (
                  <motion.div
                    key="form-forgot"
                    initial={prefersReduced ? { opacity: 1 } : { opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, x: -10 }}
                    transition={{ duration: 0.2, ease: EASE_EXPO_OUT }}
                    className="space-y-4"
                  >
                    {!resetCodeSent ? (
                      <form onSubmit={handleRequestReset} className="space-y-4">
                        <p className="text-xs text-[#5c7671] leading-relaxed">
                          Enter your registered operator email to generate a recovery verification code.
                        </p>
                        <div>
                          <label
                            htmlFor="forgot-email"
                            className="block text-xs font-semibold text-[#3d5752] mb-1.5"
                          >
                            Registered Email
                          </label>
                          <div className="relative ks-field-group">
                            <Mail
                              className="w-4 h-4 ks-field-icon absolute left-3.5 top-1/2 -translate-y-1/2"
                              aria-hidden="true"
                            />
                            <input
                              id="forgot-email"
                              type="email"
                              required
                              autoComplete="email"
                              value={resetEmail}
                              onChange={(e) => setResetEmail(e.target.value)}
                              placeholder="operator@karaiser.in"
                              className="ks-input w-full pl-10 pr-3.5 py-2.5 text-sm"
                            />
                          </div>
                        </div>
                        <button
                          type="submit"
                          className="ks-btn-primary w-full py-3 px-5 text-sm flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <span>Generate Recovery Code</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={handleCompleteReset} className="space-y-4">
                        <div>
                          <label
                            htmlFor="forgot-code"
                            className="block text-xs font-semibold text-[#3d5752] mb-1.5"
                          >
                            Recovery Code
                          </label>
                          <input
                            id="forgot-code"
                            type="text"
                            required
                            value={enteredResetCode}
                            onChange={(e) => setEnteredResetCode(e.target.value)}
                            placeholder="Enter code (e.g. KS-1234)"
                            className="ks-input w-full px-3.5 py-2.5 text-sm font-mono tracking-widest"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="forgot-new-password"
                            className="block text-xs font-semibold text-[#3d5752] mb-1.5"
                          >
                            New Password
                          </label>
                          <div className="relative ks-field-group">
                            <Lock
                              className="w-4 h-4 ks-field-icon absolute left-3.5 top-1/2 -translate-y-1/2"
                              aria-hidden="true"
                            />
                            <input
                              id="forgot-new-password"
                              type="password"
                              required
                              minLength={6}
                              autoComplete="new-password"
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              placeholder="Min 6 chars"
                              className="ks-input w-full pl-10 pr-3.5 py-2.5 text-sm"
                            />
                          </div>
                        </div>
                        <button
                          type="submit"
                          className="ks-btn-primary w-full py-3 px-5 text-sm flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <span>Reset Password</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </form>
                    )}

                    <p className="text-xs text-[#5c7671] text-center">
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="text-[#0f766e] hover:text-[#0b3b34] font-semibold transition-colors cursor-pointer"
                      >
                        ← Back to Sign In
                      </button>
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </section>
      </main>

      {/* ── Quiet Light Footer ── */}
      <footer className="relative z-20 py-3 px-5 sm:px-10 border-t border-[#0b3b34]/10 bg-white/85 backdrop-blur-sm flex flex-wrap items-center justify-between gap-3 text-xs text-[#5c7671]">
        <span>© 2026 KaraiSer Flood Intelligent System</span>
        <span>Chennai District Operations</span>
      </footer>
    </div>
  );
};
