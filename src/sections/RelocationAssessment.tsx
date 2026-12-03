import React, { useMemo, useState } from 'react';
import { Activity, ArrowUpDown, Navigation, QrCode } from 'lucide-react';
import { motion } from 'motion/react';
import { AnimatedCounter, EASE_EXPO_OUT, StaggerGrid, StaggerItem } from '../components/MotionPrimitives';
import { SimulationBar } from '../components/SimulationBar';
import { useAazhisentra } from '../context/AazhisentraContext';
import { PriorityLevel } from '../types/aazhisentra';
import { getPriorityTextClass, getRiskTextClass } from '../utils/riskStyles';

type SortMode = 'priority' | 'risk' | 'vulnerability' | 'demand';

export const RelocationAssessment: React.FC = () => {
  const {
    habitations,
    shelters,
    setSelectedHabitationId,
    setActiveSection,
    navigateToRoutePlanner,
    navigateToPassGenerator,
  } = useAazhisentra();
  const [priorityFilter, setPriorityFilter] = useState<'all' | PriorityLevel>('all');
  const [sortBy, setSortBy] = useState<SortMode>('priority');
  const [searchTerm, setSearchTerm] = useState('');

  const shelterMap = useMemo(() => new Map(shelters.map((s) => [s.id, s])), [shelters]);

  const filtered = useMemo(() => {
    return [...habitations]
      .sort((a, b) => {
        if (sortBy === 'risk') return b.riskScore - a.riskScore || a.priorityLevel - b.priorityLevel;
        if (sortBy === 'vulnerability') {
          return b.vulnerabilityScore - a.vulnerabilityScore || b.riskScore - a.riskScore;
        }
        if (sortBy === 'demand') return b.relocationDemand - a.relocationDemand;
        return (
          a.priorityLevel - b.priorityLevel ||
          b.vulnerabilityScore - a.vulnerabilityScore ||
          b.riskScore - a.riskScore
        );
      })
      .filter((h) => {
        if (priorityFilter !== 'all' && h.priorityLevel !== priorityFilter) return false;
        if (searchTerm.trim()) {
          const q = searchTerm.toLowerCase();
          return h.name.toLowerCase().includes(q) || h.zoneCode.toLowerCase().includes(q);
        }
        return true;
      });
  }, [habitations, priorityFilter, searchTerm, sortBy]);

  const priorityCounts = useMemo(
    () => ({
      p1: habitations.filter((h) => h.priorityLevel === 1).length,
      p2: habitations.filter((h) => h.priorityLevel === 2).length,
      p3: habitations.filter((h) => h.priorityLevel === 3).length,
      p4: habitations.filter((h) => h.priorityLevel === 4).length,
    }),
    [habitations]
  );

  const filterOptions: { id: 'all' | PriorityLevel; label: string; hoverClass: string }[] = [
    { id: 'all', label: `All (${habitations.length})`, hoverClass: 'hover:text-[#0f2420]' },
    { id: 1, label: `P1 Immediate (${priorityCounts.p1})`, hoverClass: 'hover:text-red-700' },
    { id: 2, label: `P2 Urgent (${priorityCounts.p2})`, hoverClass: 'hover:text-orange-700' },
    { id: 3, label: `P3 Planned (${priorityCounts.p3})`, hoverClass: 'hover:text-amber-700' },
    { id: 4, label: `P4 Monitoring (${priorityCounts.p4})`, hoverClass: 'hover:text-[#0f766e]' },
  ];

  return (
    <div className="space-y-6">
      <SimulationBar />

      <div className="ks-glass-card p-4 flex flex-wrap items-center justify-between gap-4">
        <div
          className="flex flex-wrap items-center gap-1 rounded-full bg-[#e8f5f1] p-1 border border-[#0b3b34]/10"
          role="group"
          aria-label="Filter habitations by relocation priority"
        >
          {filterOptions.map((opt) => {
            const active = priorityFilter === opt.id;
            return (
              <button
                key={String(opt.id)}
                type="button"
                aria-pressed={active}
                onClick={() => setPriorityFilter(opt.id)}
                className={`relative px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'text-white' : `text-[#3d5752] ${opt.hoverClass}`
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="priority-filter-pill"
                    transition={{ duration: 0.22, ease: EASE_EXPO_OUT }}
                    className="absolute inset-0 rounded-full bg-gradient-to-r from-[#14967f] to-[#0b3b34] shadow-sm"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{opt.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <div className="flex items-center gap-1.5 rounded-full bg-[#f3f9f7] px-3 py-1.5 border border-[#0b3b34]/12">
            <ArrowUpDown className="w-3.5 h-3.5 text-[#14967f] shrink-0" aria-hidden="true" />
            <label htmlFor="reloc-sort" className="text-[11px] text-[#5c7671] whitespace-nowrap">
              Sort:
            </label>
            <select
              id="reloc-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              className="bg-transparent text-xs font-medium text-[#0f2420] focus:outline-none cursor-pointer"
            >
              <option value="priority" className="bg-white text-[#0f2420]">
                Priority Tier
              </option>
              <option value="risk" className="bg-white text-[#0f2420]">
                Highest Risk Score
              </option>
              <option value="vulnerability" className="bg-white text-[#0f2420]">
                Vulnerability Score
              </option>
              <option value="demand" className="bg-white text-[#0f2420]">
                Evacuee Demand
              </option>
            </select>
          </div>

          <label htmlFor="reloc-search" className="sr-only">
            Filter habitations by name or zone code
          </label>
          <input
            id="reloc-search"
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter by habitation or zone code..."
            className="ks-input px-3.5 py-2 text-xs w-full sm:w-60"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="ks-glass-card p-8 text-center"
        >
          <div className="text-sm font-medium text-[#0f2420]">No habitations match this filter</div>
          <p className="text-xs text-[#5c7671] mt-1">
            Clear the search filter or select All Priorities to inspect all 8 Chennai habitations.
          </p>
          <button
            type="button"
            onClick={() => {
              setPriorityFilter('all');
              setSearchTerm('');
            }}
            className="ks-btn-primary mt-4 px-5 py-2 text-xs font-semibold"
          >
            Reset Filters
          </button>
        </motion.div>
      ) : (
        <StaggerGrid
          key={`${priorityFilter}-${sortBy}-${searchTerm}`}
          className="ks-glass-card divide-y divide-[#0b3b34]/10 overflow-hidden"
          staggerDelay={0.03}
        >
          {filtered.map((hab, idx) => {
            const recShelter = hab.recommendedShelterId
              ? shelterMap.get(hab.recommendedShelterId)
              : null;

            return (
              <StaggerItem key={hab.id}>
                <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start transition-colors duration-150 hover:bg-[#f7fbf9]">
                  <div className="lg:col-span-4">
                    <div className="flex items-center gap-2 text-xs text-[#5c7671] font-mono tabular-nums">
                      <span className="px-2 py-0.5 rounded-md bg-[#e8f5f1] text-[#0f766e] font-bold">
                        0{idx + 1}
                      </span>
                      <span>{hab.zoneCode}</span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2 mt-1.5">
                      <h4 className="font-display text-base font-bold text-[#0f2420]">{hab.name}</h4>
                      <span className={`text-xs font-semibold ${getPriorityTextClass(hab.priorityLevel)}`}>
                        {hab.priorityLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-[#0b3b34]/10 text-xs">
                      <div>
                        <div className="text-[#5c7671]">Vulnerability</div>
                        <div className="text-sm font-semibold font-mono tabular-nums text-[#0f2420] mt-0.5">
                          <AnimatedCounter value={hab.vulnerabilityScore} />/100
                        </div>
                      </div>
                      <div>
                        <div className="text-[#5c7671]">Hazard Risk</div>
                        <div
                          className={`text-sm font-semibold font-mono tabular-nums mt-0.5 ${getRiskTextClass(
                            hab.riskCategory
                          )}`}
                        >
                          <AnimatedCounter value={hab.riskScore} />/100
                        </div>
                      </div>
                      <div>
                        <div className="text-[#5c7671]">Evacuee Demand</div>
                        <div className="text-sm font-semibold font-mono tabular-nums text-[#0f766e] mt-0.5">
                          <AnimatedCounter value={hab.relocationDemand} />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-4 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 text-xs">
                    <div>
                      <div className="text-[#5c7671]">Flood Exposure</div>
                      <div className="font-mono tabular-nums text-[#0f2420] font-medium">
                        {hab.effectiveFloodDepthM.toFixed(2)} m
                      </div>
                    </div>
                    <div>
                      <div className="text-[#5c7671]">Pop. Density</div>
                      <div className="font-mono tabular-nums text-[#0f2420] font-medium">
                        {hab.populationDensity.toLocaleString()}/km²
                      </div>
                    </div>
                    <div>
                      <div className="text-[#5c7671]">Elderly Cohort</div>
                      <div className="font-mono tabular-nums text-[#0f2420] font-medium">
                        {hab.vulnerableCounts.elderly.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#5c7671]">Children Cohort</div>
                      <div className="font-mono tabular-nums text-[#0f2420] font-medium">
                        {hab.vulnerableCounts.children.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#5c7671]">Persons w/ Disab.</div>
                      <div className="font-mono tabular-nums text-[#0f2420] font-medium">
                        {hab.vulnerableCounts.pwd.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#5c7671]">Road / EMS Access</div>
                      <div className="font-mono tabular-nums text-[#0f2420] font-medium">
                        {hab.effectiveRoadAccessibility} / {hab.emergencyAccessibility}
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-4 ks-cream-inset p-3.5 space-y-2.5">
                    <div>
                      <div className="text-xs font-semibold text-[#0f2420] mb-1.5">
                        Why Relocation Decision Triggered
                      </div>
                      <ul className="space-y-1 text-xs text-[#3d5752] list-disc pl-4">
                        {hab.priorityReasons.map((reason, rIdx) => (
                          <li key={rIdx}>{reason}</li>
                        ))}
                      </ul>
                      <div className="mt-2.5 pt-2 border-t border-[#0b3b34]/10 text-xs text-[#3d5752]">
                        Primary Shelter Target:{' '}
                        <span className="text-[#0f766e] font-semibold">
                          {recShelter
                            ? `${recShelter.name} (${recShelter.availableCapacity.toLocaleString()} slots free)`
                            : 'No reachable shelter with open capacity'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#0b3b34]/10">
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => navigateToRoutePlanner(hab.id, hab.recommendedShelterId)}
                        className="ks-btn-primary px-3 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Navigation className="w-3 h-3" aria-hidden="true" />
                        Plan Route
                      </motion.button>
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() =>
                          navigateToPassGenerator({
                            habitationId: hab.id,
                            shelterId: hab.recommendedShelterId ?? undefined,
                          })
                        }
                        className="ks-btn-outline px-2.5 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <QrCode className="w-3 h-3 text-[#0f766e]" aria-hidden="true" />
                        Prepare QR
                      </motion.button>
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => {
                          setSelectedHabitationId(hab.id);
                          setActiveSection('hazard-intelligence');
                        }}
                        className="px-2.5 py-1.5 rounded-full bg-transparent text-[#3d5752] hover:text-[#0f2420] hover:bg-[#e8f5f1] text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                      >
                        <Activity className="w-3 h-3" aria-hidden="true" />
                        Hazard Profile
                      </motion.button>
                    </div>
                  </div>
                </div>
              </StaggerItem>
            );
          })}
        </StaggerGrid>
      )}
    </div>
  );
};
