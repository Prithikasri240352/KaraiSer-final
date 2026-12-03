import React, { useMemo, useState } from 'react';
import { ArrowRight, Navigation, QrCode, Search } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChennaiMap } from '../components/ChennaiMap';
import { AnimatedCounter, EASE_EXPO_OUT } from '../components/MotionPrimitives';
import { SimulationBar } from '../components/SimulationBar';
import { useAazhisentra } from '../context/AazhisentraContext';
import { getPriorityShortLabel, getPriorityTextClass, getRiskTextClass } from '../utils/riskStyles';

type RiskFilter = 'all' | 'Critical / Red Zone' | 'Very High' | 'High' | 'Moderate';

export const HazardIntelligence: React.FC = () => {
  const {
    habitations,
    shelters,
    selectedHabitationId,
    setSelectedHabitationId,
    navigateToRoutePlanner,
    navigateToPassGenerator,
  } = useAazhisentra();

  const [riskFilter, setRiskFilter] = useState<RiskFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const sortedHabitations = useMemo(
    () => [...habitations].sort((a, b) => b.riskScore - a.riskScore),
    [habitations]
  );

  const filteredHabitations = useMemo(() => {
    return sortedHabitations.filter((h) => {
      if (riskFilter === 'Moderate') {
        if (h.riskCategory !== 'Moderate' && h.riskCategory !== 'Low') return false;
      } else if (riskFilter !== 'all' && h.riskCategory !== riskFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          h.name.toLowerCase().includes(q) ||
          h.zoneCode.toLowerCase().includes(q) ||
          h.primaryWaterBody.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [sortedHabitations, riskFilter, searchQuery]);

  const selectedHab = useMemo(
    () =>
      habitations.find((h) => h.id === selectedHabitationId) ??
      filteredHabitations[0] ??
      sortedHabitations[0],
    [habitations, selectedHabitationId, filteredHabitations, sortedHabitations]
  );

  const factorChartData = useMemo(() => {
    if (!selectedHab) return [];
    return [
      { factor: 'Flood Depth (24%)', points: selectedHab.riskFactors.floodDepth },
      { factor: 'Rainfall (22%)', points: selectedHab.riskFactors.rainfall },
      { factor: 'History (14%)', points: selectedHab.riskFactors.historicalFrequency },
      { factor: 'Elevation (14%)', points: selectedHab.riskFactors.elevation },
      { factor: 'Drainage (10%)', points: selectedHab.riskFactors.drainage },
      { factor: 'Pop. Density (8%)', points: selectedHab.riskFactors.populationExposure },
      { factor: 'Water Prox. (8%)', points: selectedHab.riskFactors.waterProximity },
    ];
  }, [selectedHab]);

  const shelterLookup = useMemo(() => new Map(shelters.map((s) => [s.id, s])), [shelters]);

  const categoryCounts = useMemo(
    () => ({
      all: habitations.length,
      red: habitations.filter((h) => h.riskCategory === 'Critical / Red Zone').length,
      veryHigh: habitations.filter((h) => h.riskCategory === 'Very High').length,
      high: habitations.filter((h) => h.riskCategory === 'High').length,
      mod: habitations.filter((h) => h.riskCategory === 'Moderate' || h.riskCategory === 'Low').length,
    }),
    [habitations]
  );

  const filterButtons: { id: RiskFilter; label: string }[] = [
    { id: 'all', label: `All (${categoryCounts.all})` },
    { id: 'Critical / Red Zone', label: `Red Zone (${categoryCounts.red})` },
    { id: 'Very High', label: `Very High (${categoryCounts.veryHigh})` },
    { id: 'High', label: `High (${categoryCounts.high})` },
    { id: 'Moderate', label: `Mod/Low (${categoryCounts.mod})` },
  ];

  return (
    <div className="space-y-6">
      <SimulationBar />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 ks-glass-card overflow-hidden">
          <div className="px-4 py-3.5 border-b border-[#0b3b34]/10 bg-[#f7fbf9] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[#0f2420]">
                  Red Zone Identification &amp; Weighted Risk Matrix
                </h3>
                <p className="text-xs text-[#5c7671]">
                  Click any habitation row to inspect factor contributions and launch evacuation actions
                </p>
              </div>
              <div className="text-xs text-[#0f766e] font-semibold font-mono tabular-nums">
                Red Zone Threshold: ≥ 80 / 100
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className="flex flex-wrap items-center gap-1 rounded-full bg-[#e8f5f1] p-1 border border-[#0b3b34]/10"
                role="group"
                aria-label="Filter weighted risk matrix by risk tier"
              >
                {filterButtons.map((btn) => {
                  const active = riskFilter === btn.id;
                  return (
                    <button
                      key={btn.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setRiskFilter(btn.id)}
                      className={`relative px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active ? 'text-white' : 'text-[#3d5752] hover:text-[#0f2420]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="hazard-risk-filter-pill"
                          transition={{ duration: 0.2, ease: EASE_EXPO_OUT }}
                          className="absolute inset-0 rounded-full bg-gradient-to-r from-[#14967f] to-[#0b3b34]"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{btn.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full sm:w-52">
                <Search className="w-3.5 h-3.5 text-[#5c7671] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search zone or basin..."
                  aria-label="Search habitations by name, zone code, or water body"
                  className="ks-input w-full pl-8 pr-3 py-1.5 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#0b3b34]/10 bg-[#f3f9f7] text-[#5c7671]">
                  <th className="py-2.5 px-3 font-semibold">Habitation</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Rain (mm/hr)</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Depth (m)</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Elev (m)</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Drainage</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Risk Score</th>
                  <th className="py-2.5 px-3 font-semibold">Category</th>
                  <th className="py-2.5 px-3 font-semibold">Priority</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0b3b34]/8">
                {filteredHabitations.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-[#5c7671]">
                      <div>No habitations match this risk filter.</div>
                      <button
                        type="button"
                        onClick={() => {
                          setRiskFilter('all');
                          setSearchQuery('');
                        }}
                        className="ks-btn-outline mt-3 px-3.5 py-1.5 text-xs"
                      >
                        Reset Risk Filters
                      </button>
                    </td>
                  </tr>
                ) : (
                  filteredHabitations.map((hab) => {
                    const isSelected = hab.id === selectedHab?.id;
                    return (
                      <tr
                        key={hab.id}
                        tabIndex={0}
                        aria-selected={isSelected}
                        onClick={() => setSelectedHabitationId(hab.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedHabitationId(hab.id);
                          }
                        }}
                        className={`cursor-pointer transition-colors duration-150 focus:outline-none focus-visible:bg-[#e8f5f1] ${
                          isSelected ? 'bg-[#e8f5f1]' : 'hover:bg-[#f7fbf9]'
                        }`}
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-[#0f2420]">{hab.name}</div>
                          <div className="text-[11px] text-[#5c7671]">{hab.primaryWaterBody}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#3d5752]">
                          {hab.effectiveRainfallMmHr}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#3d5752]">
                          {hab.effectiveFloodDepthM.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5c7671]">
                          {hab.elevationM.toFixed(1)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5c7671]">
                          {hab.drainageCondition}/100
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-semibold tabular-nums ${getRiskTextClass(
                            hab.riskCategory
                          )}`}
                        >
                          {hab.riskScore}
                        </td>
                        <td className={`py-2.5 px-3 font-medium ${getRiskTextClass(hab.riskCategory)}`}>
                          {hab.riskCategory}
                        </td>
                        <td className={`py-2.5 px-3 font-medium ${getPriorityTextClass(hab.priorityLevel)}`}>
                          {getPriorityShortLabel(hab.priorityLevel)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {selectedHab && (
          <div className="xl:col-span-5 ks-cream ks-card-interactive p-5 flex flex-col justify-between">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={selectedHab.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: EASE_EXPO_OUT }}
                className="flex-1 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-[#3d5752] font-mono">
                        {selectedHab.zoneCode} · Water proximity {selectedHab.waterBodyProximityKm} km
                      </div>
                      <h3 className="font-display text-lg font-bold text-[#0f2420] mt-0.5">
                        {selectedHab.name} Hazard Profile
                      </h3>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-bold font-mono tabular-nums text-[#0f2420]">
                        <AnimatedCounter value={selectedHab.riskScore} />/100
                      </div>
                      <div
                        className={`text-xs font-semibold ${
                          selectedHab.isRedZone ? 'text-red-700' : 'text-[#3d5752]'
                        }`}
                      >
                        {selectedHab.riskCategory}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3 mt-4 pt-3 border-t border-[#0b3b34]/12 text-xs">
                    <div>
                      <div className="text-[#5c7671]">Population</div>
                      <div className="font-mono tabular-nums text-[#0f2420] font-semibold mt-0.5">
                        {selectedHab.population.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#5c7671]">Road Egress</div>
                      <div className="font-mono tabular-nums text-[#0f2420] font-semibold mt-0.5">
                        {selectedHab.effectiveRoadAccessibility}/100
                      </div>
                    </div>
                    <div>
                      <div className="text-[#5c7671]">Recommended Shelter</div>
                      <div className="text-[#0f766e] font-semibold mt-0.5 truncate">
                        {selectedHab.recommendedShelterId
                          ? shelterLookup.get(selectedHab.recommendedShelterId)?.area ?? 'None'
                          : 'Blocked'}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={factorChartData}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 20, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(11,59,52,0.1)" />
                        <XAxis type="number" domain={[0, 25]} tick={{ fill: '#3d5752', fontSize: 10 }} />
                        <YAxis
                          dataKey="factor"
                          type="category"
                          width={118}
                          tick={{ fill: '#0f2420', fontSize: 10.5 }}
                        />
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
                        <Bar
                          dataKey="points"
                          name="Weighted Points"
                          fill="#14967f"
                          radius={[0, 4, 4, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="mt-3 pt-3 border-t border-[#0b3b34]/12 space-y-3">
                  <div className="text-xs text-[#3d5752]">
                    Historical floods (10 yr):{' '}
                    <span className="font-mono font-semibold text-[#0f2420]">
                      {selectedHab.historicalFloodFrequency} events
                    </span>{' '}
                    · Density:{' '}
                    <span className="font-mono font-semibold text-[#0f2420]">
                      {selectedHab.populationDensity.toLocaleString()}/km²
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() =>
                        navigateToRoutePlanner(selectedHab.id, selectedHab.recommendedShelterId)
                      }
                      className="ks-btn-primary px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                      Plan Evacuation Route
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </motion.button>
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() =>
                        navigateToPassGenerator({
                          habitationId: selectedHab.id,
                          shelterId: selectedHab.recommendedShelterId ?? undefined,
                        })
                      }
                      className="ks-btn-outline px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5 text-[#0f766e]" aria-hidden="true" />
                      Prepare QR Pass
                    </motion.button>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        )}
      </div>

      <ChennaiMap
        heightClass="h-[400px]"
        highlightedHabitationId={selectedHab?.id}
        onSelectHabitation={(id) => setSelectedHabitationId(id)}
      />
    </div>
  );
};
