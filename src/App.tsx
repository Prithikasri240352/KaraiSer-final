import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Building2,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  RotateCcw,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { AuthScreen } from './components/AuthScreen';
import { BrandedLoader } from './components/BrandedLoader';
import { KaraiSerLogo } from './components/KaraiSerLogo';
import { LandingPage } from './components/LandingPage';
import { AnimatedCounter, EASE_EXPO_OUT, SectionTransition } from './components/MotionPrimitives';
import { AazhisentraProvider, useAazhisentra } from './context/AazhisentraContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DEMO_DATA_DISCLAIMER } from './data/chennaiData';
import { CommandCentre } from './sections/CommandCentre';
import { EmergencyOperations } from './sections/EmergencyOperations';
import { HazardIntelligence } from './sections/HazardIntelligence';
import { RelocationAssessment } from './sections/RelocationAssessment';
import { ShelterEvacuation } from './sections/ShelterEvacuation';
import { NavSection } from './types/aazhisentra';

const NAV_ITEMS: {
  id: NavSection;
  index: string;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'command-centre', index: '01', label: 'Command Centre', subtitle: 'District Overview & GIS', icon: Activity },
  { id: 'hazard-intelligence', index: '02', label: 'Hazard Intelligence', subtitle: 'Red Zone Scoring', icon: AlertOctagon },
  { id: 'relocation-assessment', index: '03', label: 'Relocation Assessment', subtitle: 'Vulnerability & Priority', icon: Users },
  { id: 'shelter-evacuation', index: '04', label: 'Shelter & Evacuation', subtitle: 'Capacity, A*/D* & MCMF', icon: Building2 },
  { id: 'emergency-operations', index: '05', label: 'Emergency Operations', subtitle: 'Offline QR & Reports', icon: Radio },
];

const DashboardShell: React.FC = () => {
  const { activeSection, setActiveSection, habitations, resetAllDemoData } = useAazhisentra();
  const { session, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const activeNav = NAV_ITEMS.find((item) => item.id === activeSection) ?? NAV_ITEMS[0];
  const redZoneCount = habitations.filter((h) => h.isRedZone).length;

  const handleNavClick = (id: NavSection) => {
    setActiveSection(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#f3f9f7] text-[#0f2420] flex relative overflow-x-clip ks-arch-grid">
      <a
        href="#workspace-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[150] focus:px-4 focus:py-2 focus:rounded-full focus:bg-[#14967f] focus:text-white focus:text-xs focus:font-semibold"
      >
        Skip to workspace content
      </a>

      {/* Top mint-teal hairline matching reference Slides 2–9 */}
      <div
        className="pointer-events-none fixed top-0 left-0 w-full h-[2px] z-50 opacity-85"
        style={{ background: 'linear-gradient(to right, #2ec4a6, #14967f 45%, transparent 80%)' }}
        aria-hidden="true"
      />

      {/* Mobile backdrop */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 bg-[#06241e]/35 backdrop-blur-sm z-40 lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* ── LIGHT SIDEBAR — Crisp White + Mint-Ice Active Rail + Hexagonal Icons ── */}
      <aside
        aria-label="Workspace navigation sidebar"
        className={`no-print fixed lg:static inset-y-0 left-0 z-50 shrink-0 bg-white text-[#0f2420] flex flex-col transition-[width,transform] duration-250 ease-out lg:translate-x-0 border-r border-[#0b3b34]/10 shadow-[4px_0_24px_rgba(11,59,52,0.05)] ${
          sidebarCollapsed ? 'lg:w-[76px] w-72' : 'w-72'
        } ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div
          className={`h-16 bg-[#f7fbf9] border-b border-[#0b3b34]/10 flex items-center shrink-0 ${
            sidebarCollapsed ? 'lg:justify-center px-3 justify-between' : 'justify-between px-4'
          }`}
        >
          <KaraiSerLogo
            compact={sidebarCollapsed}
            size="sm"
            subtitle={sidebarCollapsed ? undefined : 'Flood Intelligent System'}
          />
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 text-[#5c7671] hover:text-[#0f766e] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav
          className="flex-1 py-3.5 px-2.5 space-y-1.5 overflow-y-auto overflow-x-hidden"
          aria-label="Primary Workspace Navigation"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeSection;
            return (
              <button
                key={item.id}
                type="button"
                title={sidebarCollapsed ? `${item.index} ${item.label}` : undefined}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => handleNavClick(item.id)}
                className={`group relative w-full text-left py-2.5 rounded-xl flex items-center transition-colors duration-150 cursor-pointer ${
                  sidebarCollapsed ? 'lg:justify-center lg:px-2 px-3 gap-3' : 'px-3 gap-3'
                } ${
                  isActive
                    ? 'text-[#06241e]'
                    : 'text-[#3d5752] hover:text-[#0f2420] hover:bg-[#e8f5f1]/60'
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="sidebar-active-step"
                    transition={{ duration: 0.22, ease: EASE_EXPO_OUT }}
                    className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#e8f5f1] via-[#f3f9f7] to-white border border-[#14967f]/35 shadow-[0_3px_12px_rgba(15,118,110,0.08)]"
                    aria-hidden="true"
                  />
                )}

                {!sidebarCollapsed && (
                  <span
                    className={`relative z-10 font-mono text-[11px] font-bold tabular-nums w-5 shrink-0 ${
                      isActive ? 'text-[#0f766e]' : 'text-[#5c7671]'
                    }`}
                  >
                    {item.index}
                  </span>
                )}

                <span
                  className={`relative z-10 w-8 h-7 flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                    isActive
                      ? 'ks-hex-badge text-white shadow-sm'
                      : 'ks-hex-badge-soft text-[#0f766e]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                </span>

                {!sidebarCollapsed && (
                  <div className="relative z-10 min-w-0">
                    <div
                      className={`text-xs font-semibold truncate ${
                        isActive ? 'text-[#0f2420]' : ''
                      }`}
                    >
                      {item.label}
                    </div>
                    <div
                      className={`text-[11px] truncate ${
                        isActive ? 'text-[#0f766e] font-medium' : 'text-[#5c7671]'
                      }`}
                    >
                      {item.subtitle}
                    </div>
                  </div>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-[#0b3b34]/10 bg-[#f7fbf9] space-y-3 text-xs">
          {!sidebarCollapsed && (
            <div className="space-y-1.5 px-1">
              <div className="flex items-center justify-between text-[#5c7671]">
                <span>Study Area</span>
                <span className="text-[#0f2420] font-semibold">Chennai District</span>
              </div>
              <div className="flex items-center justify-between text-[#5c7671]">
                <span>Red Zones</span>
                <span
                  className={`font-mono tabular-nums font-bold ${
                    redZoneCount > 0 ? 'text-red-600' : 'text-[#0f766e]'
                  }`}
                >
                  <AnimatedCounter value={redZoneCount} /> / {habitations.length}
                </span>
              </div>
            </div>
          )}

          {!sidebarCollapsed && (
            <div
              className="h-px"
              style={{ background: 'linear-gradient(to right, rgba(20,150,127,0.35), transparent)' }}
            />
          )}

          {session && (
            <div
              className={`flex items-center gap-2.5 ${
                sidebarCollapsed ? 'lg:justify-center justify-between' : 'justify-between'
              }`}
            >
              {!sidebarCollapsed && (
                <div className="flex items-center gap-2.5 min-w-0">
                  {session.photoUrl ? (
                    <img
                      src={session.photoUrl}
                      alt={session.fullName}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full object-cover border border-[#14967f]/40 shrink-0"
                    />
                  ) : (
                    <div
                      className="w-7 h-7 rounded-full bg-[#e8f5f1] border border-[#14967f]/35 text-[#0b3b34] font-display font-bold text-xs flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      {session.fullName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0f2420] truncate">
                      {session.fullName}
                    </div>
                    <div className="text-[11px] text-[#5c7671] truncate">{session.role}</div>
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={() => void logout()}
                title="Sign out"
                aria-label="Sign out"
                className="p-2 rounded-xl border border-[#0b3b34]/12 bg-white text-[#5c7671] hover:border-[#14967f]/45 hover:text-[#0f766e] hover:bg-[#e8f5f1] transition-all duration-150 shrink-0 active:scale-95 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* ── MAIN WORKSPACE CONTENT SHELL ── */}
      <div className="flex-1 min-w-0 flex flex-col relative z-10">
        <header className="no-print h-16 px-4 sm:px-6 border-b border-[#0b3b34]/10 bg-white/95 backdrop-blur-md flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 rounded-lg border border-[#0b3b34]/12 bg-white text-[#3d5752] hover:text-[#0f766e] hover:border-[#14967f]/40 transition-colors"
            >
              <Menu className="w-4 h-4" />
            </button>

            <KaraiSerLogo compact size="sm" animated={false} className="lg:hidden" />

            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden lg:flex p-1.5 rounded-lg border border-[#0b3b34]/12 bg-white text-[#3d5752] hover:text-[#0f766e] hover:border-[#14967f]/40 transition-colors cursor-pointer"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeNav.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: EASE_EXPO_OUT }}
                className="flex items-center gap-3 min-w-0"
                aria-live="polite"
              >
                <span className="font-mono text-sm font-bold text-[#0f766e] tabular-nums shrink-0">
                  {activeNav.index}
                  <span className="text-[#5c7671] font-normal">
                    /{NAV_ITEMS.length.toString().padStart(2, '0')}
                  </span>
                </span>

                <div className="text-xs text-[#5c7671] truncate pl-3 border-l border-[#0b3b34]/10">
                  <span className="hidden md:inline">KaraiSer Flood Intelligent System</span>
                  <span className="mx-2 text-[#6e8782] hidden md:inline" aria-hidden="true">/</span>
                  <span className="text-[#0f2420] font-semibold">{activeNav.label}</span>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={resetAllDemoData}
              className="group ks-btn-outline px-3.5 py-1.5 text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 transition-transform duration-300 group-hover:-rotate-90" aria-hidden="true" />
              <span className="hidden sm:inline">Reset Demo</span>
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="group hidden sm:flex ks-btn-primary px-4 py-1.5 text-xs items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        <div className="no-print px-4 sm:px-6 py-2 bg-[#e8f5f1] border-b border-[#14967f]/15 flex items-center gap-2 text-xs text-[#3d5752]">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-[#0f766e]" aria-hidden="true" />
          <span className="text-[11px]">{DEMO_DATA_DISCLAIMER}</span>
        </div>

        <main id="workspace-main" className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          <SectionTransition sectionKey={activeSection}>
            {activeSection === 'command-centre' && <CommandCentre />}
            {activeSection === 'hazard-intelligence' && <HazardIntelligence />}
            {activeSection === 'relocation-assessment' && <RelocationAssessment />}
            {activeSection === 'shelter-evacuation' && <ShelterEvacuation />}
            {activeSection === 'emergency-operations' && <EmergencyOperations />}
          </SectionTransition>
        </main>
      </div>
    </div>
  );
};

/* ─────────────────────────────────────────────────────────────
   ROOT GATE — Landing Page <-> Auth Screen <-> Workspace
───────────────────────────────────────────────────────────── */
const RootGate: React.FC = () => {
  const { session } = useAuth();
  const prefersReduced = useReducedMotion();
  const [booting, setBooting] = useState(!prefersReduced);
  const [authView, setAuthView] = useState<'login' | 'signup' | null>(null);
  const [transitionMessage, setTransitionMessage] = useState<string | null>(null);
  const prevSessionRef = useRef(session);

  useEffect(() => {
    if (prefersReduced) {
      setBooting(false);
      return;
    }
    const timer = window.setTimeout(() => setBooting(false), 580);
    return () => window.clearTimeout(timer);
  }, [prefersReduced]);

  useEffect(() => {
    const hadSession = Boolean(prevSessionRef.current);
    const hasSession = Boolean(session);
    prevSessionRef.current = session;
    if (!hadSession && hasSession && !prefersReduced) {
      setTransitionMessage('Entering KaraiSer Flood Intelligent System');
      const timer = window.setTimeout(() => setTransitionMessage(null), 560);
      return () => window.clearTimeout(timer);
    }
    if (hadSession && !hasSession) {
      setAuthView(null);
    }
    return undefined;
  }, [session, prefersReduced]);

  return (
    <>
      <AnimatePresence>
        {(booting || transitionMessage) && (
          <BrandedLoader
            key="ks-branded-loader"
            message={transitionMessage ?? 'Loading KaraiSer Flood Intelligent System'}
          />
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait" initial={false}>
        {!session ? (
          authView === null ? (
            <motion.div
              key="landing-gate"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.24, ease: EASE_EXPO_OUT }}
            >
              <LandingPage
                onOpenAuth={(mode = 'login') => {
                  setAuthView(mode);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            </motion.div>
          ) : (
            <motion.div
              key="auth-gate"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.24, ease: EASE_EXPO_OUT }}
            >
              <AuthScreen
                initialMode={authView}
                onBackToLanding={() => {
                  setAuthView(null);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            </motion.div>
          )
        ) : (
          <motion.div
            key="dashboard-gate"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: EASE_EXPO_OUT }}
          >
            <AazhisentraProvider>
              <DashboardShell />
            </AazhisentraProvider>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f3f9f7] text-[#0f2420] flex items-center justify-center p-6">
          <div className="ks-glass-card max-w-md w-full p-7 text-center space-y-4">
            <h1 className="font-display text-xl font-bold text-[#0f2420]">
              KaraiSer Flood Intelligent System
            </h1>
            <p className="text-sm text-[#3d5752]">
              An unexpected interface error occurred. Reload to restore the operations workspace.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="ks-btn-primary px-6 py-2.5 text-sm font-semibold cursor-pointer"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <MotionConfig reducedMotion="user">
        <AuthProvider>
          <RootGate />
        </AuthProvider>
      </MotionConfig>
    </AppErrorBoundary>
  );
}
