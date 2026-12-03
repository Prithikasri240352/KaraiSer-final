import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Compass,
  Menu,
  QrCode,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { evaluateHabitations } from '../algorithms/hazardEngine';
import { evaluateShelters } from '../algorithms/shelterCapacity';
import {
  CHENNAI_HABITATIONS,
  CHENNAI_SHELTERS,
  DEFAULT_SIMULATION_CONTROLS,
} from '../data/chennaiData';
import { SimulationControls } from '../types/aazhisentra';
import { KaraiSerLogo } from './KaraiSerLogo';
import { AnimatedCounter, EASE_EXPO_OUT, RevealOnScroll } from './MotionPrimitives';

interface LandingPageProps {
  onOpenAuth: (initialMode?: 'login' | 'signup') => void;
}

type PreviewScenario = 'baseline' | 'surge' | 'cyclone';

const SCENARIO_PRESETS: Record<
  PreviewScenario,
  { label: string; summary: string; controls: SimulationControls }
> = {
  baseline: {
    label: 'Baseline Monsoon',
    summary: 'Standard northeast monsoon conditions across Chennai flood basins.',
    controls: DEFAULT_SIMULATION_CONTROLS,
  },
  surge: {
    label: 'Northeast Surge',
    summary: 'Heavy sustained rainfall with rising drainage backflow in low-lying wards.',
    controls: {
      rainfallMultiplier: 1.35,
      additionalRainfallMmHr: 18,
      additionalFloodDepthM: 0.35,
    },
  },
  cyclone: {
    label: 'Extreme Cyclone',
    summary: 'Severe storm surge requiring immediate multi-zone shelter coordination.',
    controls: {
      rainfallMultiplier: 1.75,
      additionalRainfallMmHr: 42,
      additionalFloodDepthM: 0.75,
    },
  },
};

const CAPABILITIES = [
  {
    index: '01',
    title: 'Red Zone Detection',
    description:
      'Continuously scores rainfall intensity, flood depth, elevation, and drainage capacity to pinpoint high-risk neighborhoods before roads become impassable.',
    icon: ShieldAlert,
    highlight: '7-factor hazard evaluation across Chennai basins',
  },
  {
    index: '02',
    title: 'Vulnerable Household Triage',
    description:
      'Balances physical flood exposure with elderly, child, and disability demographics so rescue teams prioritize the households that need help earliest.',
    icon: Users,
    highlight: 'Clear 4-tier priority ranking with transparent reasons',
  },
  {
    index: '03',
    title: 'Safe-Capacity Routing & Allocation',
    description:
      'Verifies water, sanitation, and backup power limits at every relief center while dynamically rerouting convoys around flooded arterial corridors.',
    icon: Compass,
    highlight: 'Zero-overcapacity shelter assignment & dynamic rerouting',
  },
  {
    index: '04',
    title: 'Offline QR Relocation Passes',
    description:
      'Issues cryptographically signed evacuation passes that field coordinators can verify and check in at shelter gates even when cellular networks drop.',
    icon: QrCode,
    highlight: 'Works offline with duplicate check-in protection',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({ onOpenAuth }) => {
  const prefersReduced = useReducedMotion();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scenario, setScenario] = useState<PreviewScenario>('surge');
  const [selectedCapability, setSelectedCapability] = useState<string>('01');
  const [selectedZoneId, setSelectedZoneId] = useState<string>('hab-velachery');
  const [selectedShelterId, setSelectedShelterId] = useState<string>('shl-guindy');

  const previewData = useMemo(() => {
    const activePreset = SCENARIO_PRESETS[scenario];
    const habs = evaluateHabitations(CHENNAI_HABITATIONS, activePreset.controls);
    const shelters = evaluateShelters(CHENNAI_SHELTERS, habs);

    const redZones = habs.filter((h) => h.isRedZone).length;
    const priorityOneDemand = habs
      .filter((h) => h.priorityLevel === 1)
      .reduce((sum, h) => sum + h.relocationDemand, 0);
    const totalAvailableSlots = shelters.reduce((sum, s) => sum + s.availableCapacity, 0);
    const topZones = [...habs].sort((a, b) => b.riskScore - a.riskScore).slice(0, 4);
    const topShelters = shelters.slice(0, 3);

    return {
      summary: activePreset.summary,
      redZones,
      totalZones: habs.length,
      priorityOneDemand,
      totalAvailableSlots,
      topZones,
      topShelters,
    };
  }, [scenario]);

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen bg-[#f3f9f7] text-[#0f2420] flex flex-col overflow-x-clip">
      <a
        href="#main-landing-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[150] focus:px-4 focus:py-2 focus:rounded-full focus:bg-[#14967f] focus:text-white focus:text-xs focus:font-semibold"
      >
        Skip to main content
      </a>

      {/* ── Top Navigation Bar (Crisp White Corporate Header) ── */}
      <header className="sticky top-0 z-40 h-16 px-5 sm:px-10 bg-white/95 backdrop-blur-md border-b border-[#0b3b34]/10">
        <div className="max-w-[1320px] mx-auto h-full flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' });
            }}
            className="shrink-0 whitespace-nowrap"
          >
            <KaraiSerLogo
              size="sm"
              subtitle="KaraiSer Flood Intelligent System"
              animated={false}
            />
          </a>

          <nav
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#3d5752]"
            aria-label="Primary landing navigation"
          >
            {[
              { id: 'capabilities', label: 'Capabilities' },
              { id: 'scenario-preview', label: 'Scenario Preview' },
              { id: 'coverage', label: 'Coverage' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className="relative py-1 hover:text-[#0f766e] transition-colors whitespace-nowrap shrink-0 cursor-pointer group"
              >
                <span>{item.label}</span>
                <span
                  aria-hidden="true"
                  className="absolute left-0 right-0 -bottom-0.5 h-[2px] bg-[#2ec4a6] scale-x-0 group-hover:scale-x-100 transition-transform duration-200 origin-left rounded-full"
                />
              </button>
            ))}
            <button
              type="button"
              onClick={() => onOpenAuth('signup')}
              className="relative py-1 hover:text-[#0f766e] transition-colors whitespace-nowrap shrink-0 cursor-pointer group"
            >
              <span>Create Account</span>
              <span
                aria-hidden="true"
                className="absolute left-0 right-0 -bottom-0.5 h-[2px] bg-[#2ec4a6] scale-x-0 group-hover:scale-x-100 transition-transform duration-200 origin-left rounded-full"
              />
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hidden sm:inline-flex ks-btn-primary px-5 py-2 text-xs whitespace-nowrap shrink-0 items-center gap-2 cursor-pointer"
            >
              <span>Operator Sign In</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-controls="landing-mobile-menu"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="md:hidden p-2 rounded-xl border border-[#0b3b34]/15 text-[#3d5752] hover:text-[#0f766e] hover:border-[#14967f]/40 transition-colors"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.nav
              id="landing-mobile-menu"
              aria-label="Mobile navigation"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18, ease: EASE_EXPO_OUT }}
              className="md:hidden absolute left-0 right-0 top-16 bg-white border-b border-[#0b3b34]/10 px-5 py-4 space-y-3 shadow-xl"
            >
              <button
                type="button"
                onClick={() => scrollToSection('capabilities')}
                className="block w-full text-left py-2 text-sm font-medium text-[#0f2420] hover:text-[#14967f]"
              >
                Capabilities
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('scenario-preview')}
                className="block w-full text-left py-2 text-sm font-medium text-[#0f2420] hover:text-[#14967f]"
              >
                Scenario Preview
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('coverage')}
                className="block w-full text-left py-2 text-sm font-medium text-[#0f2420] hover:text-[#14967f]"
              >
                Coverage
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAuth('signup');
                }}
                className="block w-full text-left py-2 text-sm font-medium text-[#0f2420] hover:text-[#14967f]"
              >
                Create Account
              </button>
              <div className="pt-2 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAuth('login');
                  }}
                  className="ks-btn-primary w-full py-2.5 px-4 text-xs flex items-center justify-center gap-2"
                >
                  <span>Operator Sign In</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

      <main id="main-landing-content">
        {/* ── SECTION 1: REFERENCE SLIDE 1 DEEP PINE-TEAL COVER HERO ── */}
        <section
          id="top"
          className="relative ks-cover-hero text-white py-14 sm:py-20 lg:py-24 px-5 sm:px-10 overflow-hidden"
        >
          {/* Reference Slide 1: Diagonal translucent glass ribbons + dot-matrix accents */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-24 -top-20 w-[440px] h-[540px] -rotate-[22deg] bg-gradient-to-br from-[#2ec4a6]/18 via-[#14967f]/10 to-transparent border-r border-white/10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-[8%] -bottom-24 w-[420px] h-[420px] rotate-[24deg] bg-gradient-to-tr from-[#06241e]/60 via-[#125e53]/35 to-transparent border-l border-[#2ec4a6]/15"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none hidden sm:block absolute top-10 left-8 w-20 h-28 ks-dot-matrix-dark opacity-75"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none hidden md:block absolute bottom-10 right-10 w-24 h-20 ks-dot-matrix-dark opacity-75"
          />

          <div className="max-w-[1320px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center relative z-10">
            <motion.div
              initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: EASE_EXPO_OUT }}
              className="lg:col-span-6 space-y-6"
            >
              <div className="text-xs font-semibold text-[#c8e6df] uppercase tracking-[0.2em]">
                Chennai District · Flood Response Platform
              </div>

              <div>
                <h1 className="font-display font-black uppercase tracking-tight leading-[0.95] text-4xl sm:text-5xl xl:text-[58px] text-white">
                  KaraiSer Flood
                  <span className="block text-[#2ec4a6]">Intelligent System</span>
                </h1>
                {/* Signature Slide 1 thin bright mint horizontal underline */}
                <div className="mt-4 h-[3px] w-28 rounded-full bg-[#2ec4a6]" aria-hidden="true" />
              </div>

              <p className="text-base sm:text-lg text-[#c8e6df] leading-relaxed max-w-xl">
                KaraiSer Flood Intelligent System equips municipal response teams with one decisive
                command workspace to detect Red Zones early, prioritize vulnerable households,
                verify shelter carrying capacity, and coordinate safe evacuations.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="group ks-btn-hero-mint px-7 py-3.5 text-sm inline-flex items-center gap-2.5 cursor-pointer whitespace-nowrap"
                >
                  <span>Access Command Portal</span>
                  <ArrowRight
                    className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('scenario-preview')}
                  className="px-6 py-3.5 rounded-full text-sm font-semibold text-white border border-white/25 bg-white/10 hover:bg-white/18 hover:border-[#2ec4a6]/60 transition-all inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <span>Explore Live Scenarios</span>
                </button>
              </div>

              <div className="pt-5 border-t border-white/15 flex flex-wrap items-center gap-x-8 gap-y-3 text-sm">
                <div>
                  <div className="font-display font-bold text-2xl text-white tabular-nums">8 Zones</div>
                  <div className="text-xs text-[#c8e6df]">Continuous flood risk scoring</div>
                </div>
                <div>
                  <div className="font-display font-bold text-2xl text-[#2ec4a6] tabular-nums">
                    5 Shelters
                  </div>
                  <div className="text-xs text-[#c8e6df]">Water, power &amp; sanitation checked</div>
                </div>
                <div>
                  <div className="font-display font-bold text-2xl text-white tabular-nums">Offline QR</div>
                  <div className="text-xs text-[#c8e6df]">Signed gate verification</div>
                </div>
              </div>
            </motion.div>

            {/* Right Hero Visual — Reference Concentric Mint Frame + Angled Diagonal Ribbon */}
            <motion.div
              initial={prefersReduced ? { opacity: 1 } : { opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.1, ease: EASE_EXPO_OUT }}
              className="lg:col-span-6 relative flex items-center justify-center"
            >
              <div className="relative w-full max-w-[540px] py-4">
                {/* Diagonal bright teal ribbon behind visual frame */}
                <div
                  className="hidden sm:block absolute -right-4 top-2 w-40 h-72 rotate-[20deg] rounded-3xl bg-gradient-to-b from-[#2ec4a6]/35 to-[#14967f]/10 border border-[#2ec4a6]/25 pointer-events-none"
                  aria-hidden="true"
                />
                <div
                  className="hidden sm:block absolute -left-4 bottom-6 w-36 h-36 rounded-full border-8 border-[#2ec4a6]/20 pointer-events-none"
                  aria-hidden="true"
                />

                <div className="relative z-10 flex flex-col gap-4">
                  <div className="relative overflow-hidden rounded-[22px] border border-[#2ec4a6]/30 bg-white/95 backdrop-blur-md shadow-[0_26px_65px_rgba(2,24,20,0.45)] p-3 sm:p-4">
                    <div className="relative rounded-2xl overflow-hidden bg-gradient-to-b from-[#e8f5f1] to-white flex items-center justify-center">
                      <img
                        src="/assets/aistudio/Screenshot_2026-12-02_220003_f8541976.png"
                        alt="Emergency flood responders wading through inundated neighborhood"
                        referrerPolicy="no-referrer"
                        className="w-full h-auto aspect-[641/418] object-contain rounded-xl ks-float-slow"
                      />
                    </div>
                    <div className="mt-3 px-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#0f2420]">Chennai Basin Rapid Response</span>
                      <span className="font-mono text-[#0f766e] font-semibold tabular-nums">
                        13.0827° N · 80.2707° E
                      </span>
                    </div>
                  </div>

                  <div className="self-end w-full sm:w-[88%] rounded-2xl bg-white/96 backdrop-blur-md border border-[#2ec4a6]/35 p-4 shadow-xl flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs text-[#5c7671]">Active Scenario Readiness</div>
                      <div className="text-sm font-semibold text-[#0f2420] mt-0.5">
                        Zero-Overcapacity Shelter Allocation
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('login')}
                      className="ks-btn-hero-mint px-4 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Open Workspace
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* ── SECTION 2: CAPABILITIES (Slides 3 & 5 Crisp White + Mint-Ice Panels + Hex Icons) ── */}
        <section
          id="capabilities"
          className="bg-white text-[#0f2420] py-16 sm:py-24 px-5 sm:px-10 relative overflow-hidden border-t border-[#0b3b34]/8"
          aria-labelledby="capabilities-heading"
        >
          {/* Reference Slide 2/6 diagonal hatched stripe & dot-matrix top-right accent */}
          <div
            aria-hidden="true"
            className="pointer-events-none hidden lg:block absolute top-0 right-16 w-28 h-28 ks-dot-matrix opacity-70"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none hidden xl:block absolute -right-12 bottom-10 w-56 h-24 -rotate-[25deg] ks-hatched-teal"
          />

          <div className="max-w-[1320px] mx-auto relative z-10">
            <RevealOnScroll className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end mb-12">
              <div className="lg:col-span-7 space-y-3.5">
                <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#0f766e]">
                  Core Capabilities
                </div>
                <h2
                  id="capabilities-heading"
                  className="font-display font-black uppercase tracking-tight text-3xl sm:text-5xl text-[#0f2420] leading-[1.0]"
                >
                  Built For Fast,
                  <span className="block text-[#14967f]">Safe Evacuation</span>
                </h2>
                <div className="ks-heading-rule" aria-hidden="true" />
              </div>
              <div className="lg:col-span-5">
                <p className="text-sm sm:text-base text-[#3d5752] leading-relaxed">
                  Every workflow inside KaraiSer Flood Intelligent System turns rainfall, drainage,
                  road blockage, and shelter utility limits into immediate field decisions.
                </p>
              </div>
            </RevealOnScroll>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              {CAPABILITIES.map((cap, idx) => {
                const Icon = cap.icon;
                const isSelected = selectedCapability === cap.index;
                return (
                  <motion.article
                    key={cap.index}
                    initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 16 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    whileHover={prefersReduced ? undefined : { y: -5 }}
                    viewport={{ once: true, amount: 0.18 }}
                    transition={{ duration: 0.35, delay: idx * 0.06, ease: EASE_EXPO_OUT }}
                    onClick={() => setSelectedCapability(cap.index)}
                    className={`group relative rounded-2xl border p-6 flex flex-col justify-between cursor-pointer transition-all duration-200 ${
                      isSelected
                        ? 'border-[#14967f] bg-white shadow-[0_20px_44px_rgba(11,59,52,0.12)] ring-1 ring-[#2ec4a6]/35'
                        : 'border-[#14967f]/20 bg-[#e8f5f1]/75 hover:border-[#14967f]/45 hover:bg-white hover:shadow-[0_16px_34px_rgba(11,59,52,0.08)]'
                    }`}
                  >
                    <div>
                      {/* Slide 5 Mint-Ice Large Numeral + Slide 3 Hexagonal Jade Icon Badge */}
                      <div className="flex items-start justify-between gap-4 mb-5">
                        <div className="w-12 h-11 ks-hex-badge text-white flex items-center justify-center shadow-md shrink-0 transition-transform duration-200 group-hover:scale-105">
                          <Icon className="w-5 h-5" aria-hidden="true" />
                        </div>
                        <span className="font-display font-black text-4xl leading-none text-[#0b3b34]/20 group-hover:text-[#14967f]/45 transition-colors tabular-nums">
                          {cap.index}
                        </span>
                      </div>

                      <h3 className="font-display font-bold text-lg text-[#0f2420] mb-2">
                        {cap.title}
                      </h3>
                      <p className="text-sm text-[#3d5752] leading-relaxed mb-5">
                        {cap.description}
                      </p>
                    </div>

                    <div>
                      <div className="pt-3.5 border-t border-[#0b3b34]/10 text-xs font-semibold text-[#0f766e] flex items-start gap-2 mb-3">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{cap.highlight}</span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenAuth('login');
                        }}
                        className="w-full py-2 px-3.5 ks-chevron-strip bg-[#d8efe8] group-hover:bg-[#14967f] text-[#0b3b34] group-hover:text-white text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer"
                      >
                        <span>Open Capability</span>
                        <ArrowRight className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                      </button>
                    </div>
                  </motion.article>
                );
              })}
            </div>
          </div>
        </section>

        {/* ── SECTION 3: INTERACTIVE SCENARIO PREVIEW (Soft Mint-Mist Light Canvas) ── */}
        <section
          id="scenario-preview"
          className="bg-[#f3f9f7] text-[#0f2420] py-16 sm:py-24 px-5 sm:px-10 relative overflow-hidden border-y border-[#0b3b34]/8"
          aria-labelledby="scenario-preview-heading"
        >
          <div
            className="pointer-events-none absolute -right-24 top-10 w-[420px] h-[420px] rounded-full opacity-25 blur-[110px]"
            style={{ background: 'radial-gradient(circle, #2ec4a6 0%, transparent 70%)' }}
            aria-hidden="true"
          />

          <div className="max-w-[1320px] mx-auto relative z-10">
            <RevealOnScroll className="flex flex-wrap items-end justify-between gap-6 mb-10">
              <div className="space-y-3 max-w-2xl">
                <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#0f766e]">
                  Interactive Scenario Preview
                </div>
                <h2
                  id="scenario-preview-heading"
                  className="font-display font-black uppercase tracking-tight text-3xl sm:text-5xl text-[#0f2420] leading-[1.0]"
                >
                  Test Storm Conditions
                  <span className="block text-[#14967f]">Before Deployment</span>
                </h2>
                <div className="ks-heading-rule" aria-hidden="true" />
                <p className="text-sm sm:text-base text-[#3d5752]">{previewData.summary}</p>
              </div>

              <div
                className="inline-flex flex-wrap items-center gap-1.5 p-1.5 rounded-full bg-white border border-[#14967f]/25 shadow-sm"
                role="group"
                aria-label="Flood storm scenario preset"
              >
                {(Object.keys(SCENARIO_PRESETS) as PreviewScenario[]).map((key) => {
                  const active = scenario === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setScenario(key)}
                      className={`relative px-4 py-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        active ? 'text-white' : 'text-[#3d5752] hover:text-[#0f766e]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="landing-scenario-pill"
                          transition={{ duration: 0.22, ease: EASE_EXPO_OUT }}
                          className="absolute inset-0 rounded-full bg-gradient-to-r from-[#14967f] to-[#0b3b34]"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{SCENARIO_PRESETS[key].label}</span>
                    </button>
                  );
                })}
              </div>
            </RevealOnScroll>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8" aria-live="polite">
              <div className="ks-glass-card ks-card-interactive p-5">
                <div className="text-xs text-[#5c7671] font-medium">Monitored Chennai Zones</div>
                <div className="font-display font-bold text-3xl text-[#0f2420] tabular-nums mt-1.5">
                  <AnimatedCounter value={previewData.totalZones} />
                </div>
                <div className="text-xs text-[#5c7671] mt-1">Adyar, Pallikaranai &amp; Ennore basins</div>
              </div>

              <div className="ks-glass-card ks-card-interactive p-5">
                <div className="text-xs text-[#5c7671] font-medium">Critical Red Zones</div>
                <div
                  className={`font-display font-bold text-3xl tabular-nums mt-1.5 ${
                    previewData.redZones > 0 ? 'text-red-600' : 'text-[#0f766e]'
                  }`}
                >
                  <AnimatedCounter value={previewData.redZones} />
                </div>
                <div className="text-xs text-[#5c7671] mt-1">Risk score 80 or above</div>
              </div>

              <div className="ks-glass-card ks-card-interactive p-5">
                <div className="text-xs text-[#5c7671] font-medium">Priority 1 Evacuees</div>
                <div className="font-display font-bold text-3xl text-amber-700 tabular-nums mt-1.5">
                  <AnimatedCounter value={previewData.priorityOneDemand} />
                </div>
                <div className="text-xs text-[#5c7671] mt-1">Immediate relocation cohort</div>
              </div>

              <div className="ks-emerald-surface ks-card-interactive p-5">
                <div className="text-xs text-[#c8e6df] font-semibold">Available Shelter Slots</div>
                <div className="font-display font-bold text-3xl text-white tabular-nums mt-1.5">
                  <AnimatedCounter value={previewData.totalAvailableSlots} />
                </div>
                <div className="text-xs text-[#c8e6df] mt-1">Safe operational capacity</div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 ks-glass-card overflow-hidden">
                <div className="px-5 py-4 border-b border-[#0b3b34]/10 flex items-center justify-between gap-4 bg-[#f7fbf9]">
                  <div>
                    <h3 className="text-base font-bold text-[#0f2420]">Highest-Risk Habitations</h3>
                    <p className="text-xs text-[#5c7671]">
                      Evaluated output for {SCENARIO_PRESETS[scenario].label}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-[#0f766e] font-semibold">
                    Click zone to inspect
                  </span>
                </div>
                <div className="divide-y divide-[#0b3b34]/8">
                  {previewData.topZones.map((hab) => {
                    const isZoneOpen = selectedZoneId === hab.id;
                    return (
                      <div key={hab.id}>
                        <button
                          type="button"
                          aria-expanded={isZoneOpen}
                          onClick={() => setSelectedZoneId(hab.id)}
                          className={`w-full text-left px-5 py-3.5 flex items-center justify-between gap-4 transition-colors cursor-pointer ${
                            isZoneOpen ? 'bg-[#e8f5f1]' : 'hover:bg-[#f7fbf9]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#0f2420] truncate">
                              {hab.name}{' '}
                              <span className="font-mono text-xs font-normal text-[#5c7671]">
                                {hab.zoneCode}
                              </span>
                            </div>
                            <div className="text-xs text-[#5c7671] mt-0.5">
                              Flood depth {hab.effectiveFloodDepthM.toFixed(2)} m · Demand{' '}
                              <span className="font-mono tabular-nums text-[#0f2420] font-semibold">
                                {hab.relocationDemand.toLocaleString()}
                              </span>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div
                              className={`font-mono font-bold text-lg tabular-nums ${
                                hab.isRedZone
                                  ? 'text-red-600'
                                  : hab.riskScore >= 60
                                  ? 'text-orange-600'
                                  : 'text-[#0f766e]'
                              }`}
                            >
                              {hab.riskScore}
                            </div>
                            <div className="text-[11px] text-[#5c7671]">{hab.riskCategory}</div>
                          </div>
                        </button>
                        <AnimatePresence initial={false}>
                          {isZoneOpen && (
                            <motion.div
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                              transition={{ duration: 0.2, ease: EASE_EXPO_OUT }}
                              className="overflow-hidden bg-[#f3f9f7] border-t border-[#14967f]/15"
                            >
                              <div className="px-5 py-3 grid grid-cols-3 gap-3 text-xs">
                                <div>
                                  <div className="text-[#5c7671]">Water Basin</div>
                                  <div className="text-[#0f2420] font-semibold truncate">
                                    {hab.primaryWaterBody}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[#5c7671]">Vulnerability</div>
                                  <div className="font-mono text-[#0f766e] font-bold tabular-nums">
                                    {hab.vulnerabilityScore}/100
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[#5c7671]">Priority Tier</div>
                                  <div className="text-[#0f2420] font-semibold">
                                    P{hab.priorityLevel} · {hab.effectiveRainfallMmHr} mm/hr
                                  </div>
                                </div>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-5 ks-glass-card p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="text-base font-bold text-[#0f2420]">Top Ready Shelters</h3>
                      <p className="text-xs text-[#5c7671]">Click any center to inspect utilities</p>
                    </div>
                    <div className="w-9 h-8 ks-hex-badge-soft text-[#0f766e] flex items-center justify-center shrink-0">
                      <Building2 className="w-4 h-4" aria-hidden="true" />
                    </div>
                  </div>

                  <div className="space-y-3">
                    {previewData.topShelters.map((sh) => {
                      const isShOpen = selectedShelterId === sh.id;
                      return (
                        <button
                          key={sh.id}
                          type="button"
                          aria-pressed={isShOpen}
                          onClick={() => setSelectedShelterId(sh.id)}
                          className={`w-full text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                            isShOpen
                              ? 'bg-[#e8f5f1] border-[#14967f]/55 shadow-sm'
                              : 'bg-[#f7fbf9] border-[#0b3b34]/10 hover:border-[#14967f]/35'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-[#0f2420] truncate">
                              {sh.name}
                            </span>
                            <span className="font-mono text-xs font-bold text-[#0f766e] tabular-nums shrink-0">
                              {sh.suitabilityScore}/100
                            </span>
                          </div>
                          <div className="text-xs text-[#5c7671] mt-1 flex flex-wrap items-center gap-x-2">
                            <span>{sh.availableCapacity.toLocaleString()} slots open</span>
                            <span aria-hidden="true">·</span>
                            <span>Limit: {sh.limitingFactor}</span>
                            <span aria-hidden="true">·</span>
                            <span>{sh.electricityStatus}</span>
                          </div>
                          {isShOpen && (
                            <div className="mt-2.5 pt-2 border-t border-[#14967f]/20 grid grid-cols-3 gap-2 text-[11px] text-[#0f2420] font-medium">
                              <span>Water: {sh.waterStatus}</span>
                              <span>Sanitation: {sh.sanitationStatus}</span>
                              <span>Food: {sh.foodStockDays} days</span>
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-[#0b3b34]/10 flex items-center justify-between gap-4">
                  <span className="text-xs text-[#5c7671]">
                    Full interactive map, D* Lite rerouting &amp; QR passes inside the portal.
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="ks-btn-primary px-4 py-2 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Sign In
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── SECTION 4: DISTRICT COVERAGE & CTA (Crisp White Reference Band) ── */}
        <section
          id="coverage"
          className="bg-white text-[#0f2420] py-16 sm:py-24 px-5 sm:px-10 relative overflow-hidden"
          aria-labelledby="coverage-heading"
        >
          <div className="max-w-[1320px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center relative z-10">
            <RevealOnScroll className="lg:col-span-6 space-y-5">
              <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#0f766e]">
                Chennai District Coverage
              </div>
              <div>
                <h2
                  id="coverage-heading"
                  className="font-display font-black uppercase tracking-tight text-3xl sm:text-5xl text-[#0f2420] leading-[1.0]"
                >
                  Built For Field Teams
                  <span className="block text-[#14967f]">&amp; Command Centers</span>
                </h2>
                <div className="ks-heading-rule mt-4" aria-hidden="true" />
              </div>
              <p className="text-sm sm:text-base text-[#3d5752] leading-relaxed max-w-xl">
                From Velachery, Pallikaranai, and Mudichur flood basins to high-capacity relief hubs
                in Guindy, Anna Nagar, and Tambaram, KaraiSer Flood Intelligent System keeps shelter
                officers and command coordinators aligned from first rainfall alert through gate
                check-in.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="ks-btn-primary px-6 py-3 text-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  <span>Open Operator Login</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="ks-btn-light-outline px-6 py-3 text-sm cursor-pointer"
                >
                  Register New Officer
                </button>
              </div>
            </RevealOnScroll>

            <div className="lg:col-span-6 grid grid-cols-2 gap-4">
              {[
                {
                  val: '8',
                  label: 'Monitored Zones',
                  detail:
                    'Velachery, Pallikaranai, Mudichur, Ennore, Perungudi, Manali, Adyar & Saidapet',
                },
                {
                  val: '5',
                  label: 'Relief Shelter Hubs',
                  detail: 'Guindy, T. Nagar, Tambaram, Anna Nagar & Adyar capacity-checked centers',
                },
                {
                  val: '19',
                  label: 'Arterial Corridors',
                  detail: 'Click-to-block road network with instant flood detour recomputation',
                },
                {
                  val: '100%',
                  label: 'Offline Gate Ready',
                  detail: 'QR passes verify locally with zero dependency on live internet',
                },
              ].map((stat, idx) => (
                <motion.div
                  key={stat.label}
                  initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  whileHover={prefersReduced ? undefined : { y: -4, scale: 1.015 }}
                  viewport={{ once: true, amount: 0.25 }}
                  transition={{ duration: 0.3, delay: idx * 0.04, ease: EASE_EXPO_OUT }}
                  className={`rounded-2xl p-5 border transition-shadow ${
                    idx === 0 || idx === 3
                      ? 'ks-emerald-surface text-white border-transparent'
                      : 'ks-mint-panel text-[#0f2420]'
                  }`}
                >
                  <div className="font-display font-black text-3xl sm:text-4xl tabular-nums">
                    {stat.val}
                  </div>
                  <div
                    className={`text-sm font-bold mt-1 ${
                      idx === 0 || idx === 3 ? 'text-white' : 'text-[#0f2420]'
                    }`}
                  >
                    {stat.label}
                  </div>
                  <p
                    className={`text-xs mt-1.5 leading-relaxed ${
                      idx === 0 || idx === 3 ? 'text-[#c8e6df]' : 'text-[#3d5752]'
                    }`}
                  >
                    {stat.detail}
                  </p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* ── REFERENCE LIGHT FOOTER ── */}
      <footer className="bg-[#e8f5f1] border-t border-[#14967f]/18 py-10 px-5 sm:px-10 text-[#0f2420]">
        <div className="max-w-[1320px] mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-2">
            <KaraiSerLogo
              size="sm"
              subtitle="KaraiSer Flood Intelligent System"
              animated={false}
            />
            <p className="text-xs text-[#3d5752]">
              KaraiSer Flood Intelligent System · Chennai District, Tamil Nadu
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-[#3d5752]">
            <button
              type="button"
              onClick={() => scrollToSection('capabilities')}
              className="hover:text-[#0f766e] transition-colors cursor-pointer"
            >
              Capabilities
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('scenario-preview')}
              className="hover:text-[#0f766e] transition-colors cursor-pointer"
            >
              Scenario Preview
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('coverage')}
              className="hover:text-[#0f766e] transition-colors cursor-pointer"
            >
              Coverage
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="text-[#0f766e] font-semibold hover:text-[#0b3b34] transition-colors cursor-pointer"
            >
              Operator Sign In
            </button>
          </div>
        </div>

        <div className="max-w-[1320px] mx-auto mt-8 pt-6 border-t border-[#14967f]/15 flex flex-wrap items-center justify-between gap-4 text-xs text-[#5c7671]">
          <span>© 2026 KaraiSer Flood Intelligent System. All rights reserved.</span>
          <span>Demonstration planning environment — simulated Chennai District scenario</span>
        </div>
      </footer>
    </div>
  );
};
