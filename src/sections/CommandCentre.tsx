import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Navigation, QrCode } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { ChennaiMap } from '../components/ChennaiMap';
import {
  AnimatedCounter,
  EASE_EXPO_OUT,
  InteractiveCard,
  StaggerGrid,
  StaggerItem,
} from '../components/MotionPrimitives';
import { SimulationBar } from '../components/SimulationBar';
import { useAazhisentra } from '../context/AazhisentraContext';
import { getPriorityShortLabel, getPriorityTextClass, getRiskTextClass } from '../utils/riskStyles';

export const CommandCentre: React.FC = () => {
  const {
    habitations,
    shelters,
    mcmfResult,
    setActiveSection,
    blockedEdgeIds,
    selectedHabitationId,
    setSelectedHabitationId,
    navigateToRoutePlanner,
    navigateToPassGenerator,
  } = useAazhisentra();

  const metrics = useMemo(() => {
    const totalHabitations = habitations.length;
    const criticalRedZones = habitations.filter((h) => h.isRedZone).length;
    const exposedPopulation = habitations
      .filter((h) => h.riskScore >= 40)
      .reduce((sum, h) => sum + h.population, 0);
    const immediateRelocationPop = habitations
      .filter((h) => h.priorityLevel === 1)
      .reduce((sum, h) => sum + h.relocationDemand, 0);
    const totalSafeCapacity = shelters.reduce((sum, s) => sum + s.safeOperationalCapacity, 0);
    const totalOccupancy = shelters.reduce((sum, s) => sum + s.currentOccupancy, 0);
    const allocatedPop = mcmfResult.totalAllocated;

    return {
      totalHabitations,
      criticalRedZones,
      exposedPopulation,
      immediateRelocationPop,
      totalSafeCapacity,
      totalOccupancy,
      allocatedPop,
    };
  }, [habitations, shelters, mcmfResult]);

  const riskDistData = useMemo(() => {
    const cats = [
      { label: 'Critical / Red Zone', fill: '#EF4444' },
      { label: 'Very High', fill: '#F97316' },
      { label: 'High', fill: '#F59E0B' },
      { label: 'Moderate', fill: '#EAB308' },
      { label: 'Low', fill: '#14967F' },
    ];
    return cats.map((c) => ({
      category: c.label === 'Critical / Red Zone' ? 'Red Zone' : c.label,
      count: habitations.filter((h) => h.riskCategory === c.label).length,
      fill: c.fill,
    }));
  }, [habitations]);

  const vulnerabilityChartData = useMemo(
    () =>
      [...habitations]
        .sort((a, b) => b.riskScore - a.riskScore)
        .map((h) => ({
          name: h.name,
          Risk: h.riskScore,
          Vulnerability: h.vulnerabilityScore,
        })),
    [habitations]
  );

  const shelterChartData = useMemo(
    () =>
      shelters.map((s) => ({
        name: s.area,
        Occupancy: s.currentOccupancy,
        Available: s.availableCapacity,
      })),
    [shelters]
  );

  const rankedHabitations = useMemo(
    () =>
      [...habitations].sort(
        (a, b) => a.priorityLevel - b.priorityLevel || b.riskScore - a.riskScore
      ),
    [habitations]
  );

  const utilizationPercent = Math.round(
    (metrics.totalOccupancy / Math.max(1, metrics.totalSafeCapacity)) * 100
  );

  return (
    <div className="space-y-6">
      {/* Interactive Staggered KPI Strip — Reference Mint-Ice + White + Pine-Teal Featured Card */}
      <StaggerGrid className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
        <StaggerItem>
          <InteractiveCard
            onClick={() => setActiveSection('hazard-intelligence')}
            className="ks-mint-panel p-4 h-full block"
          >
            <div className="text-[11px] uppercase tracking-[0.08em] text-[#3d5752] font-semibold">
              Monitored Zones
            </div>
            <div className="text-2xl font-bold text-[#0f2420] font-mono tabular-nums mt-1.5">
              <AnimatedCounter value={metrics.totalHabitations} />
            </div>
            <div className="text-[11px] text-[#0f766e] font-medium mt-1">Chennai District →</div>
          </InteractiveCard>
        </StaggerItem>

        <StaggerItem>
          <InteractiveCard
            onClick={() => setActiveSection('hazard-intelligence')}
            className="ks-glass-card p-4 h-full block"
          >
            <div className="text-[11px] uppercase tracking-[0.08em] text-[#5c7671] font-semibold">
              Critical Red Zones
            </div>
            <div
              className={`text-2xl font-bold font-mono tabular-nums mt-1.5 ${
                metrics.criticalRedZones > 0 ? 'text-red-600' : 'text-[#0f766e]'
              }`}
            >
              <AnimatedCounter value={metrics.criticalRedZones} />
            </div>
            <div className="text-[11px] text-[#5c7671] mt-1">Risk Score 80–100</div>
          </InteractiveCard>
        </StaggerItem>

        <StaggerItem>
          <InteractiveCard
            onClick={() => setActiveSection('relocation-assessment')}
            className="ks-glass-card p-4 h-full block"
          >
            <div className="text-[11px] uppercase tracking-[0.08em] text-[#5c7671] font-semibold">
              Exposed Population
            </div>
            <div className="text-2xl font-bold text-[#0f2420] font-mono tabular-nums mt-1.5">
              <AnimatedCounter value={metrics.exposedPopulation} />
            </div>
            <div className="text-[11px] text-[#5c7671] mt-1">High to Critical Zones</div>
          </InteractiveCard>
        </StaggerItem>

        <StaggerItem>
          <InteractiveCard
            onClick={() => setActiveSection('relocation-assessment')}
            className="ks-glass-card p-4 h-full block"
          >
            <div className="text-[11px] uppercase tracking-[0.08em] text-[#5c7671] font-semibold">
              Immediate Evacuees
            </div>
            <div className="text-2xl font-bold text-red-600 font-mono tabular-nums mt-1.5">
              <AnimatedCounter value={metrics.immediateRelocationPop} />
            </div>
            <div className="text-[11px] text-[#5c7671] mt-1">Priority 1 Demand</div>
          </InteractiveCard>
        </StaggerItem>

        <StaggerItem>
          <InteractiveCard
            onClick={() => setActiveSection('shelter-evacuation')}
            className="ks-glass-card p-4 h-full block"
          >
            <div className="text-[11px] uppercase tracking-[0.08em] text-[#5c7671] font-semibold">
              Safe Capacity
            </div>
            <div className="text-2xl font-bold text-[#0f2420] font-mono tabular-nums mt-1.5">
              <AnimatedCounter value={metrics.totalSafeCapacity} />
            </div>
            <div className="text-[11px] text-[#5c7671] mt-1">5 Active Shelters</div>
          </InteractiveCard>
        </StaggerItem>

        <StaggerItem>
          <InteractiveCard
            onClick={() => setActiveSection('shelter-evacuation')}
            className="ks-glass-card p-4 h-full block"
          >
            <div className="text-[11px] uppercase tracking-[0.08em] text-[#5c7671] font-semibold">
              Shelter Occupancy
            </div>
            <div className="text-2xl font-bold text-[#3d5752] font-mono tabular-nums mt-1.5">
              <AnimatedCounter value={metrics.totalOccupancy} />
            </div>
            <div className="text-[11px] text-[#5c7671] mt-1 font-mono tabular-nums">
              <AnimatedCounter value={utilizationPercent} />% utilized
            </div>
          </InteractiveCard>
        </StaggerItem>

        <StaggerItem>
          <InteractiveCard
            onClick={() => setActiveSection('shelter-evacuation')}
            className="ks-emerald-surface p-4 h-full block text-white"
          >
            <div className="text-[11px] uppercase tracking-[0.08em] text-[#c8e6df] font-semibold">
              Allocated Flow
            </div>
            <div className="text-2xl font-bold text-white font-mono tabular-nums mt-1.5">
              <AnimatedCounter value={metrics.allocatedPop} />
            </div>
            <div className="text-[11px] text-[#c8e6df] mt-1 font-mono tabular-nums">
              MCMF of <AnimatedCounter value={mcmfResult.totalDemand} /> demand
            </div>
          </InteractiveCard>
        </StaggerItem>
      </StaggerGrid>

      {/* Simulation Bar */}
      <SimulationBar />

      {/* Primary Visual Anchor: Map + Interactive Priority Watchlist */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-8">
          <ChennaiMap
            heightClass="h-[460px]"
            highlightedHabitationId={selectedHabitationId}
            onSelectHabitation={(id) => setSelectedHabitationId(id)}
          />
        </div>

        <div className="xl:col-span-4 ks-glass-card flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#0b3b34]/10 bg-[#f7fbf9]">
            <div>
              <h3 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[#0f2420]">
                Relocation Priority Queue
              </h3>
              <p className="text-xs text-[#5c7671]">
                {blockedEdgeIds.length} road segment(s) blocked · click zone to focus
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('relocation-assessment')}
              className="group text-xs text-[#0f766e] hover:text-[#0b3b34] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 underline underline-offset-4 transition-colors cursor-pointer"
            >
              Full Assessment
              <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
            </button>
          </div>

          <div className="divide-y divide-[#0b3b34]/8 flex-1 overflow-y-auto">
            {rankedHabitations.map((hab) => {
              const isSelected = selectedHabitationId === hab.id;
              return (
                <div
                  key={hab.id}
                  className={`transition-colors duration-150 ${
                    isSelected ? 'bg-[#e8f5f1]' : 'hover:bg-[#f7fbf9]'
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedHabitationId(hab.id)}
                    className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-semibold text-[#0f2420]">
                        <span>{hab.name}</span>
                        <span className="text-xs font-mono text-[#5c7671] font-normal">
                          {hab.zoneCode}
                        </span>
                      </div>
                      <div className="text-xs text-[#5c7671] mt-0.5 flex flex-wrap items-center gap-x-2">
                        <span className={getPriorityTextClass(hab.priorityLevel)}>
                          {getPriorityShortLabel(hab.priorityLevel)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Depth {hab.effectiveFloodDepthM.toFixed(2)}m
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Demand {hab.relocationDemand.toLocaleString()}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`text-base font-semibold font-mono tabular-nums ${getRiskTextClass(
                          hab.riskCategory
                        )}`}
                      >
                        <AnimatedCounter value={hab.riskScore} />
                      </div>
                      <div className="text-[11px] text-[#5c7671]">Risk / 100</div>
                    </div>
                  </button>

                  <AnimatePresence initial={false}>
                    {isSelected && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.18, ease: EASE_EXPO_OUT }}
                        className="overflow-hidden px-4 pb-3"
                      >
                        <div className="pt-2 border-t border-[#14967f]/20 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveSection('hazard-intelligence')}
                            className="ks-btn-outline px-2.5 py-1 text-[11px] cursor-pointer"
                          >
                            Hazard Details
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              navigateToRoutePlanner(hab.id, hab.recommendedShelterId)
                            }
                            className="ks-btn-emerald-outline px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Navigation className="w-3 h-3" aria-hidden="true" />
                            <span>Route</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              navigateToPassGenerator({
                                habitationId: hab.id,
                                shelterId: hab.recommendedShelterId ?? undefined,
                              })
                            }
                            className="ks-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <QrCode className="w-3 h-3" aria-hidden="true" />
                            <span>Prepare QR</span>
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Analytics Charts Row Harmonized to Reference Pine-Teal & Mint-Ice Palette */}
      <StaggerGrid className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <StaggerItem>
          <div className="ks-glass-card ks-card-interactive p-5 h-full">
            <h3 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[#0f2420]">
              Flood Risk Category Distribution
            </h3>
            <p className="text-xs text-[#5c7671] mb-4">Habitation count across severity tiers</p>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={riskDistData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(11,59,52,0.08)" />
                  <XAxis dataKey="category" tick={{ fill: '#5c7671', fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fill: '#5c7671', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: 'rgba(20,150,127,0.3)',
                      borderRadius: '10px',
                      color: '#0f2420',
                      boxShadow: '0 8px 24px rgba(11,59,52,0.1)',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" name="Habitations" radius={[4, 4, 0, 0]}>
                    {riskDistData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </StaggerItem>

        <StaggerItem>
          <div className="ks-cream ks-card-interactive p-5 h-full">
            <h3 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[#0f2420]">
              Hazard Risk vs. Vulnerability
            </h3>
            <p className="text-xs text-[#3d5752] mb-4">Normalized 0–100 index by habitation</p>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={vulnerabilityChartData}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(11,59,52,0.08)" />
                  <XAxis dataKey="name" tick={{ fill: '#3d5752', fontSize: 10 }} />
                  <YAxis domain={[0, 100]} tick={{ fill: '#3d5752', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: 'rgba(20,150,127,0.3)',
                      borderRadius: '10px',
                      color: '#0f2420',
                      boxShadow: '0 8px 24px rgba(11,59,52,0.1)',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', color: '#0f2420' }} />
                  <Bar dataKey="Risk" fill="#14967f" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Vulnerability" fill="#0b3b34" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </StaggerItem>

        <StaggerItem>
          <div className="ks-glass-card ks-card-interactive p-5 h-full">
            <h3 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[#0f2420]">
              Shelter Occupancy vs. Safe Capacity
            </h3>
            <p className="text-xs text-[#5c7671] mb-4">
              Constrained by physical, water, sanitation &amp; power limits
            </p>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={shelterChartData} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(11,59,52,0.08)" />
                  <XAxis dataKey="name" tick={{ fill: '#5c7671', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#5c7671', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: 'rgba(20,150,127,0.3)',
                      borderRadius: '10px',
                      color: '#0f2420',
                      boxShadow: '0 8px 24px rgba(11,59,52,0.1)',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', color: '#3d5752' }} />
                  <Bar dataKey="Occupancy" stackId="a" fill="#89a6a0" />
                  <Bar dataKey="Available" stackId="a" fill="#14967f" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </StaggerItem>
      </StaggerGrid>
    </div>
  );
};
