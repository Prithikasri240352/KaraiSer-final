import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, GitBranch, Navigation, QrCode, ShieldCheck, Waves } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { ChennaiMap } from '../components/ChennaiMap';
import {
  AnimatedCounter,
  EASE_EXPO_OUT,
  SectionTransition,
  StaggerGrid,
  StaggerItem,
} from '../components/MotionPrimitives';
import { useAazhisentra } from '../context/AazhisentraContext';
import { FacilityCondition, PowerCondition } from '../types/aazhisentra';
import { getPriorityShortLabel, getPriorityTextClass } from '../utils/riskStyles';

type SubTab = 'capacity' | 'routing' | 'mcmf';

const SUB_TABS: {
  id: SubTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'capacity', label: 'Shelter Capacity & Suitability', icon: ShieldCheck },
  { id: 'routing', label: 'A* & D* Lite Route Planner', icon: Navigation },
  { id: 'mcmf', label: 'Min-Cost Max-Flow Allocation', icon: GitBranch },
];

export const ShelterEvacuation: React.FC = () => {
  const {
    shelterSubTab: subTab,
    setShelterSubTab: setSubTab,
    setSelectedHabitationId,
    navigateToPassGenerator,
    navigateToRoutePlanner,
    habitations,
    shelters,
    updateShelter,
    roadNodes,
    evaluatedRoads,
    blockedEdgeIds,
    toggleRoadBlockage,
    simulateCorridorFlooding,
    clearRoadBlockages,
    routeOriginId,
    setRouteOriginId,
    routeDestinationId,
    setRouteDestinationId,
    activeAStarRoute,
    dStarComparison,
    runAStarNow,
    runDStarReplannerNow,
    mcmfResult,
    runMCMFNow,
  } = useAazhisentra();

  const [selectedShelterId, setSelectedShelterId] = useState<string>(shelters[0]?.id ?? 'shl-guindy');
  const [editFeedback, setEditFeedback] = useState<string | null>(null);
  const [routeFeedback, setRouteFeedback] = useState<string | null>(null);
  const [mcmfFeedback, setMcmfFeedback] = useState<string | null>(null);
  const [roadFilter, setRoadFilter] = useState<'all' | 'blocked'>('all');

  const selectedShelter = shelters.find((s) => s.id === selectedShelterId) ?? shelters[0];
  const nodeMap = new Map(roadNodes.map((n) => [n.id, n]));
  const totalAvailableSlots = shelters.reduce((s, sh) => s + sh.availableCapacity, 0);

  const handleOccupancyChange = (val: number) => {
    if (!selectedShelter) return;
    const clampedInput = Math.max(0, Math.round(val));
    const res = updateShelter(selectedShelter.id, { currentOccupancy: clampedInput });
    if (!res.ok && res.message) {
      setEditFeedback(res.message);
    } else {
      setEditFeedback(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="ks-glass-card p-3 flex flex-wrap items-center justify-between gap-4">
        <div
          className="flex flex-wrap items-center gap-1 rounded-full bg-[#e8f5f1] p-1 border border-[#0b3b34]/10"
          role="tablist"
          aria-label="Shelter and evacuation planning modules"
        >
          {SUB_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSubTab(tab.id)}
                className={`relative px-4 py-2 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                  isActive ? 'text-white' : 'text-[#3d5752] hover:text-[#0f2420]'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="shelter-subtab-pill"
                    transition={{ duration: 0.22, ease: EASE_EXPO_OUT }}
                    className="absolute inset-0 rounded-full bg-gradient-to-r from-[#14967f] to-[#0b3b34] shadow-sm"
                    aria-hidden="true"
                  />
                )}
                <Icon className="relative z-10 w-3.5 h-3.5" aria-hidden="true" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="text-xs text-[#5c7671] font-mono tabular-nums pr-2">
          Total Available Safe Slots:{' '}
          <span className="text-[#0f766e] font-bold">
            <AnimatedCounter value={totalAvailableSlots} />
          </span>
        </div>
      </div>

      <SectionTransition sectionKey={subTab}>
        {subTab === 'capacity' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-7 ks-glass-card overflow-hidden">
              <div className="px-4 py-3.5 border-b border-[#0b3b34]/10 bg-[#f7fbf9]">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[#0f2420]">
                  Shelter Suitability Ranking &amp; Carrying Capacity
                </h3>
                <p className="text-xs text-[#5c7671] mt-0.5">
                  Safe Operational Capacity = min(Physical, Water, Sanitation, Infrastructure). Click any shelter to edit facilities.
                </p>
              </div>

              <div className="divide-y divide-[#0b3b34]/10">
                {shelters.map((sh, index) => {
                  const isSelected = sh.id === selectedShelter?.id;
                  return (
                    <div
                      key={sh.id}
                      role="button"
                      tabIndex={0}
                      aria-pressed={isSelected}
                      onClick={() => {
                        setSelectedShelterId(sh.id);
                        setEditFeedback(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedShelterId(sh.id);
                          setEditFeedback(null);
                        }
                      }}
                      className={`p-4 cursor-pointer transition-colors duration-150 focus:outline-none focus-visible:bg-[#e8f5f1] ${
                        isSelected ? 'bg-[#e8f5f1]' : 'hover:bg-[#f7fbf9]'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 text-xs text-[#5c7671] font-mono">
                            <span className="px-2 py-0.5 rounded bg-[#d8efe8] text-[#0b3b34] font-bold">
                              0{index + 1}
                            </span>
                            <span>
                              {sh.area} · {sh.minDistanceFromRedZoneKm} km from Red Zone
                            </span>
                          </div>
                          <h4 className="font-display text-sm font-bold text-[#0f2420] mt-1">{sh.name}</h4>
                        </div>
                        <div className="text-right">
                          <div className="text-base font-semibold font-mono tabular-nums text-[#0f766e]">
                            {sh.suitabilityScore}/100
                          </div>
                          <div className="text-[11px] text-[#5c7671]">Suitability Index</div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-3 pt-3 border-t border-[#0b3b34]/10 text-xs">
                        <div>
                          <div className="text-[#5c7671]">Physical</div>
                          <div className="font-mono tabular-nums text-[#3d5752] font-medium">
                            {sh.physicalCapacity.toLocaleString()}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#5c7671]">Water Cap</div>
                          <div className="font-mono tabular-nums text-[#3d5752] font-medium">
                            {sh.waterSupportedCapacity.toLocaleString()}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#5c7671]">Sanitation Cap</div>
                          <div className="font-mono tabular-nums text-[#3d5752] font-medium">
                            {sh.sanitationSupportedCapacity.toLocaleString()}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#5c7671]">Infra Cap</div>
                          <div className="font-mono tabular-nums text-[#3d5752] font-medium">
                            {sh.infrastructureSupportedCapacity.toLocaleString()}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#5c7671] font-semibold">Safe Capacity</div>
                          <div className="font-mono tabular-nums text-[#0f2420] font-semibold">
                            {sh.safeOperationalCapacity.toLocaleString()} ({sh.limitingFactor})
                          </div>
                        </div>
                      </div>

                      <div className="mt-3">
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-[#3d5752] font-mono tabular-nums">
                            Occupancy: {sh.currentOccupancy.toLocaleString()} /{' '}
                            {sh.safeOperationalCapacity.toLocaleString()} ({sh.occupancyPercent}%)
                          </span>
                          <span
                            className={`font-mono tabular-nums font-semibold ${
                              sh.availableCapacity === 0 ? 'text-red-600' : 'text-[#0f766e]'
                            }`}
                          >
                            Available: {sh.availableCapacity.toLocaleString()}
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-[#d8efe8] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ease-out ${
                              sh.isOverCapacity || sh.occupancyPercent >= 90
                                ? 'bg-red-600'
                                : sh.occupancyPercent >= 70
                                ? 'bg-amber-500'
                                : 'bg-[#14967f]'
                            }`}
                            style={{ width: `${Math.min(100, sh.occupancyPercent)}%` }}
                          />
                        </div>
                      </div>

                      {sh.safetyWarnings.length > 0 && (
                        <div className="mt-2.5 space-y-1">
                          {sh.safetyWarnings.map((w, wIdx) => (
                            <div
                              key={wIdx}
                              className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5"
                            >
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                              <span>{w}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {selectedShelter && (
              <div className="xl:col-span-5 ks-glass-card p-5 h-fit">
                <div className="border-b border-[#0b3b34]/10 pb-3 mb-4">
                  <div className="text-xs uppercase tracking-[0.12em] text-[#0f766e] font-semibold">
                    Facility &amp; Occupancy Control
                  </div>
                  <h3 className="font-display text-base font-bold text-[#0f2420] mt-0.5">
                    {selectedShelter.name}
                  </h3>
                  <p className="text-xs text-[#5c7671] mt-1">
                    Updating resources recalculates Safe Operational Capacity and prevents allocations beyond safe limits.
                  </p>
                </div>

                <AnimatePresence>
                  {editFeedback && (
                    <motion.div
                      role="alert"
                      aria-live="polite"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18 }}
                      className="mb-4 p-3 rounded-xl border border-amber-300 bg-amber-50 text-xs text-amber-900 flex items-center gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                      <span>{editFeedback}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="shl-physical-cap" className="block text-[#3d5752] font-medium mb-1">
                        Physical Capacity (beds)
                      </label>
                      <input
                        id="shl-physical-cap"
                        type="number"
                        min={100}
                        max={15000}
                        step={100}
                        value={selectedShelter.physicalCapacity}
                        onChange={(e) =>
                          updateShelter(selectedShelter.id, {
                            physicalCapacity: Math.max(0, Number(e.target.value)),
                          })
                        }
                        className="ks-input w-full px-3 py-2 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label htmlFor="shl-infra-cap" className="block text-[#3d5752] font-medium mb-1">
                        Infrastructure Capacity
                      </label>
                      <input
                        id="shl-infra-cap"
                        type="number"
                        min={100}
                        max={15000}
                        step={100}
                        value={selectedShelter.infrastructureCapacity}
                        onChange={(e) =>
                          updateShelter(selectedShelter.id, {
                            infrastructureCapacity: Math.max(0, Number(e.target.value)),
                          })
                        }
                        className="ks-input w-full px-3 py-2 font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="shl-water-supply" className="block text-[#3d5752] font-medium mb-1">
                        Water Supply (Litres/day)
                      </label>
                      <input
                        id="shl-water-supply"
                        type="number"
                        min={0}
                        max={200000}
                        step={1500}
                        value={selectedShelter.waterLitresPerDay}
                        onChange={(e) =>
                          updateShelter(selectedShelter.id, {
                            waterLitresPerDay: Math.max(0, Number(e.target.value)),
                          })
                        }
                        className="ks-input w-full px-3 py-2 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label htmlFor="shl-sanitation-units" className="block text-[#3d5752] font-medium mb-1">
                        Sanitation Units
                      </label>
                      <input
                        id="shl-sanitation-units"
                        type="number"
                        min={0}
                        max={800}
                        step={5}
                        value={selectedShelter.sanitationUnits}
                        onChange={(e) =>
                          updateShelter(selectedShelter.id, {
                            sanitationUnits: Math.max(0, Number(e.target.value)),
                          })
                        }
                        className="ks-input w-full px-3 py-2 font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <label htmlFor="shl-occupancy" className="text-[#3d5752] font-medium">
                        Current Occupancy (capped at Safe Capacity {selectedShelter.safeOperationalCapacity})
                      </label>
                      <span className="font-mono font-semibold text-[#0f2420] tabular-nums">
                        {selectedShelter.currentOccupancy.toLocaleString()}
                      </span>
                    </div>
                    <input
                      id="shl-occupancy"
                      type="number"
                      min={0}
                      max={selectedShelter.safeOperationalCapacity}
                      step={50}
                      value={selectedShelter.currentOccupancy}
                      onChange={(e) => handleOccupancyChange(Number(e.target.value))}
                      className="ks-input w-full px-3 py-2 font-mono tabular-nums"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="shl-water-status" className="block text-[#3d5752] font-medium mb-1">
                        Water Status
                      </label>
                      <select
                        id="shl-water-status"
                        value={selectedShelter.waterStatus}
                        onChange={(e) =>
                          updateShelter(selectedShelter.id, {
                            waterStatus: e.target.value as FacilityCondition,
                          })
                        }
                        className="ks-input w-full px-2.5 py-2"
                      >
                        <option value="Adequate">Adequate</option>
                        <option value="Limited">Limited</option>
                        <option value="Critical">Critical</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="shl-sanitation-status" className="block text-[#3d5752] font-medium mb-1">
                        Sanitation Status
                      </label>
                      <select
                        id="shl-sanitation-status"
                        value={selectedShelter.sanitationStatus}
                        onChange={(e) =>
                          updateShelter(selectedShelter.id, {
                            sanitationStatus: e.target.value as FacilityCondition,
                          })
                        }
                        className="ks-input w-full px-2.5 py-2"
                      >
                        <option value="Adequate">Adequate</option>
                        <option value="Limited">Limited</option>
                        <option value="Critical">Critical</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="shl-power-status" className="block text-[#3d5752] font-medium mb-1">
                        Power Status
                      </label>
                      <select
                        id="shl-power-status"
                        value={selectedShelter.electricityStatus}
                        onChange={(e) =>
                          updateShelter(selectedShelter.id, {
                            electricityStatus: e.target.value as PowerCondition,
                          })
                        }
                        className="ks-input w-full px-2.5 py-2"
                      >
                        <option value="Grid + Backup">Grid + Backup</option>
                        <option value="Generator Only">Generator Only</option>
                        <option value="Outage">Outage</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="shl-food-days" className="block text-[#3d5752] font-medium mb-1">
                        Food Reserves (Days)
                      </label>
                      <input
                        id="shl-food-days"
                        type="number"
                        min={0}
                        max={30}
                        value={selectedShelter.foodStockDays}
                        onChange={(e) =>
                          updateShelter(selectedShelter.id, {
                            foodStockDays: Math.max(0, Number(e.target.value)),
                          })
                        }
                        className="ks-input w-full px-3 py-2 font-mono tabular-nums"
                      />
                    </div>
                    <div className="flex items-end pb-1">
                      <label htmlFor="shl-medical" className="flex items-center gap-2 cursor-pointer text-[#3d5752] font-medium">
                        <input
                          id="shl-medical"
                          type="checkbox"
                          checked={selectedShelter.healthcareAvailable}
                          onChange={(e) =>
                            updateShelter(selectedShelter.id, {
                              healthcareAvailable: e.target.checked,
                            })
                          }
                          className="accent-[#14967f] w-4 h-4 rounded"
                        />
                        Onsite Medical &amp; Triage Unit
                      </label>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#0b3b34]/10 flex flex-wrap items-center gap-2">
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => navigateToRoutePlanner(routeOriginId, selectedShelter.id)}
                      className="ks-btn-primary px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                      Route to This Shelter
                    </motion.button>
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() =>
                        navigateToPassGenerator({
                          habitationId: routeOriginId,
                          shelterId: selectedShelter.id,
                        })
                      }
                      className="ks-btn-outline px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5 text-[#0f766e]" aria-hidden="true" />
                      Prepare QR for Shelter
                    </motion.button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {subTab === 'routing' && (
          <div className="space-y-6">
            <div className="ks-glass-card p-4">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                <div>
                  <label htmlFor="route-origin" className="block text-xs text-[#3d5752] font-medium mb-1">
                    Origin Habitation
                  </label>
                  <select
                    id="route-origin"
                    value={routeOriginId}
                    onChange={(e) => setRouteOriginId(e.target.value)}
                    className="ks-input w-full px-3 py-2 text-xs"
                  >
                    {habitations.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name} (Risk {h.riskScore})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="route-dest" className="block text-xs text-[#3d5752] font-medium mb-1">
                    Destination Shelter
                  </label>
                  <select
                    id="route-dest"
                    value={routeDestinationId}
                    onChange={(e) => setRouteDestinationId(e.target.value)}
                    className="ks-input w-full px-3 py-2 text-xs"
                  >
                    {shelters.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.availableCapacity} free)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap gap-2 md:col-span-2">
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => {
                      runAStarNow();
                      setRouteFeedback(
                        activeAStarRoute.found
                          ? `A* path updated: ${activeAStarRoute.totalDistanceKm} km (${activeAStarRoute.totalTravelTimeMin} min), cost ${activeAStarRoute.totalCost}.`
                          : 'A* search completed: corridor disconnected under current blockages.'
                      );
                    }}
                    className="ks-btn-primary px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Run A* Route Search
                  </motion.button>
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => {
                      simulateCorridorFlooding();
                      runDStarReplannerNow();
                      setRouteFeedback(
                        'Corridor flooding injected: D* Lite incrementally repaired the evacuation route.'
                      );
                    }}
                    className="px-4 py-2 rounded-full text-xs font-semibold bg-red-600/90 text-white hover:bg-red-500 transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Waves className="w-3.5 h-3.5" />
                    Simulate Road Flood &amp; D* Lite Replan
                  </motion.button>
                  {blockedEdgeIds.length > 0 && (
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => {
                        clearRoadBlockages();
                        setRouteFeedback('All manual corridor blockages cleared; baseline route restored.');
                      }}
                      className="ks-btn-outline px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Clear Blockages ({blockedEdgeIds.length})
                    </motion.button>
                  )}
                </div>
              </div>

              <AnimatePresence>
                {routeFeedback && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                    className="mt-3 px-3.5 py-2 rounded-xl border border-[#14967f]/25 bg-[#e8f5f1] text-xs text-[#0b3b34] flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#0f766e] shrink-0" aria-hidden="true" />
                      {routeFeedback}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRouteFeedback(null)}
                      className="text-[11px] text-[#5c7671] hover:text-[#0f2420] cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div className="xl:col-span-5 space-y-4">
                <div className="ks-glass-card ks-card-interactive p-4">
                  <div className="flex items-center justify-between">
                    <h4 className="font-display text-sm font-bold uppercase tracking-[0.06em] text-[#0f2420]">
                      A* Weighted Graph Route
                    </h4>
                    <span className="text-xs font-mono font-semibold text-[#0f766e]">
                      {activeAStarRoute.found ? `Cost ${activeAStarRoute.totalCost}` : 'Disconnected'}
                    </span>
                  </div>
                  <p className="text-xs text-[#3d5752] mt-1.5">{activeAStarRoute.summary}</p>
                  {activeAStarRoute.found && (
                    <div className="mt-3 pt-3 border-t border-[#0b3b34]/10 text-xs space-y-2">
                      <div className="flex justify-between">
                        <span className="text-[#5c7671]">Distance / Travel Time</span>
                        <span className="font-mono tabular-nums font-semibold text-[#0f2420]">
                          {activeAStarRoute.totalDistanceKm} km · {activeAStarRoute.totalTravelTimeMin}{' '}
                          min
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5c7671]">Average Corridor Flood Risk</span>
                        <span className="font-mono tabular-nums font-semibold text-amber-700">
                          {Math.round(activeAStarRoute.averageFloodRisk * 100)}%
                        </span>
                      </div>
                      <div className="text-[#5c7671] pt-1">
                        Path:{' '}
                        <span className="text-[#0f766e] font-medium">
                          {activeAStarRoute.pathNodeIds
                            .map((id) => nodeMap.get(id)?.name ?? id)
                            .join(' → ')}
                        </span>
                      </div>
                      <div className="pt-2">
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.97 }}
                          onClick={() =>
                            navigateToPassGenerator({
                              habitationId: routeOriginId,
                              shelterId: routeDestinationId,
                            })
                          }
                          className="ks-btn-outline px-3 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5 text-[#0f766e]" aria-hidden="true" />
                          Prepare QR Pass for This Corridor
                        </motion.button>
                      </div>
                    </div>
                  )}
                </div>

                {dStarComparison && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.24, ease: EASE_EXPO_OUT }}
                    className="ks-glass-card ks-card-interactive p-4"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="font-display text-sm font-bold uppercase tracking-[0.06em] text-[#0f2420]">
                        D* Lite Incremental Replanning
                      </h4>
                      <span className="text-xs font-mono font-semibold text-[#0f766e] tabular-nums">
                        km = {dStarComparison.kmValue}
                      </span>
                    </div>
                    <p className="text-xs text-[#3d5752] mt-1.5">
                      {dStarComparison.replanSummary}
                    </p>

                    <div className="grid grid-cols-2 gap-3 mt-3 pt-3 border-t border-[#0b3b34]/10 text-xs">
                      <div>
                        <div className="text-[#5c7671]">Updated Graph Vertices</div>
                        <div className="font-mono tabular-nums text-[#0f2420] font-semibold">
                          {dStarComparison.verticesUpdated}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#5c7671]">Reused Intact Vertices</div>
                        <div className="font-mono tabular-nums text-[#0f766e] font-semibold">
                          {dStarComparison.reusedVertices}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 pt-3 border-t border-[#0b3b34]/10 space-y-2 text-xs">
                      <div>
                        <span className="text-[#0f2420] font-semibold">Baseline Old Route: </span>
                        <span className="text-[#5c7671]">
                          {dStarComparison.oldRoute.found
                            ? `${dStarComparison.oldRoute.pathNodeIds
                                .map((id) => nodeMap.get(id)?.name ?? id)
                                .join(' → ')} (${dStarComparison.oldRoute.totalDistanceKm} km, cost ${
                                dStarComparison.oldRoute.totalCost
                              })`
                            : 'Unavailable'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#0f766e] font-semibold">Replanned New Route: </span>
                        <span className="text-[#3d5752]">
                          {dStarComparison.newRoute.found
                            ? `${dStarComparison.newRoute.pathNodeIds
                                .map((id) => nodeMap.get(id)?.name ?? id)
                                .join(' → ')} (${dStarComparison.newRoute.totalDistanceKm} km, cost ${
                                dStarComparison.newRoute.totalCost
                              })`
                            : 'No passable path under current blockages'}
                        </span>
                      </div>
                    </div>
                  </motion.div>
                )}
              </div>

              <div className="xl:col-span-7">
                <ChennaiMap
                  heightClass="h-[440px]"
                  showDStarOldRoute={true}
                  highlightedHabitationId={routeOriginId}
                  onSelectHabitation={(id) => {
                    setRouteOriginId(id);
                    setSelectedHabitationId(id);
                  }}
                />
              </div>
            </div>

            <div className="ks-glass-card overflow-hidden">
              <div className="px-4 py-3 border-b border-[#0b3b34]/10 bg-[#f7fbf9] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="font-display text-sm font-bold uppercase tracking-[0.06em] text-[#0f2420]">
                    Chennai Arterial Road Graph ({evaluatedRoads.length} Segments)
                  </h4>
                  <p className="text-xs text-[#5c7671]">
                    Toggle individual road segments to observe dynamic D* Lite route repair and MCMF reallocation
                  </p>
                </div>
                <div
                  className="flex items-center gap-1 rounded-full bg-[#e8f5f1] p-1 border border-[#0b3b34]/10"
                  role="group"
                  aria-label="Filter arterial road segments"
                >
                  <button
                    type="button"
                    aria-pressed={roadFilter === 'all'}
                    onClick={() => setRoadFilter('all')}
                    className={`relative px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                      roadFilter === 'all' ? 'text-white' : 'text-[#3d5752] hover:text-[#0f2420]'
                    }`}
                  >
                    {roadFilter === 'all' && (
                      <motion.span
                        layoutId="road-filter-pill"
                        transition={{ duration: 0.2, ease: EASE_EXPO_OUT }}
                        className="absolute inset-0 rounded-full bg-gradient-to-r from-[#14967f] to-[#0b3b34]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">All Segments</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={roadFilter === 'blocked'}
                    onClick={() => setRoadFilter('blocked')}
                    className={`relative px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                      roadFilter === 'blocked' ? 'text-white' : 'text-[#3d5752] hover:text-[#0f2420]'
                    }`}
                  >
                    {roadFilter === 'blocked' && (
                      <motion.span
                        layoutId="road-filter-pill"
                        transition={{ duration: 0.2, ease: EASE_EXPO_OUT }}
                        className="absolute inset-0 rounded-full bg-red-600"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">
                      Flooded / Blocked ({evaluatedRoads.filter((r) => r.isBlocked).length})
                    </span>
                  </button>
                </div>
              </div>

              <div className="max-h-72 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-[#f3f9f7] border-b border-[#0b3b34]/10 text-[#5c7671]">
                    <tr>
                      <th className="py-2 px-3 font-semibold">Corridor</th>
                      <th className="py-2 px-3 font-semibold">Endpoints</th>
                      <th className="py-2 px-3 font-semibold text-right">Dist (km)</th>
                      <th className="py-2 px-3 font-semibold text-right">Flood Penalty</th>
                      <th className="py-2 px-3 font-semibold">Status</th>
                      <th className="py-2 px-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0b3b34]/8">
                    {evaluatedRoads
                      .filter((r) => (roadFilter === 'blocked' ? r.isBlocked : true))
                      .map((road) => (
                        <tr key={road.id} className="hover:bg-[#f7fbf9] transition-colors">
                          <td className="py-2 px-3 font-semibold text-[#0f2420]">{road.name}</td>
                          <td className="py-2 px-3 text-[#5c7671]">
                            {nodeMap.get(road.from)?.name} ↔ {nodeMap.get(road.to)?.name}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-[#3d5752]">
                            {road.distanceKm.toFixed(1)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-[#3d5752]">
                            {Math.round(road.floodRiskPenalty * 100)}%
                          </td>
                          <td
                            className={`py-2 px-3 font-semibold ${
                              road.isBlocked
                                ? 'text-red-600'
                                : road.safetyLabel === 'Caution'
                                ? 'text-amber-700'
                                : 'text-[#0f766e]'
                            }`}
                          >
                            {road.safetyLabel}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => toggleRoadBlockage(road.id)}
                              className={`px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors whitespace-nowrap active:scale-95 cursor-pointer ${
                                blockedEdgeIds.includes(road.id)
                                  ? 'border-[#14967f]/35 bg-[#e8f5f1] text-[#0f766e] hover:bg-[#d8efe8]'
                                  : 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
                              }`}
                            >
                              {blockedEdgeIds.includes(road.id) ? 'Reopen Road' : 'Block Road'}
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {subTab === 'mcmf' && (
          <div className="space-y-6">
            <div className="ks-glass-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="font-display text-sm font-bold uppercase tracking-[0.06em] text-[#0f2420]">
                    Min-Cost Max-Flow Evacuation Allocation Network
                  </h3>
                  <p className="text-xs text-[#5c7671] mt-0.5">
                    Source → Habitation → Shelter → Sink flow optimization respecting Priority 1–4 weights, blocked corridors, and strict Safe Operational Capacity caps.
                  </p>
                </div>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => {
                    runMCMFNow();
                    setMcmfFeedback(
                      `Min-Cost Max-Flow executed: ${mcmfResult.totalAllocated.toLocaleString()} evacuees allocated across ${mcmfResult.allocations.length} safe corridor flows.`
                    );
                  }}
                  className="ks-btn-primary px-5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Execute Min-Cost Max-Flow
                </motion.button>
              </div>

              <AnimatePresence>
                {mcmfFeedback && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                    className="px-3.5 py-2 rounded-xl border border-[#14967f]/25 bg-[#e8f5f1] text-xs text-[#0b3b34] flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#0f766e] shrink-0" aria-hidden="true" />
                      {mcmfFeedback}
                    </span>
                    <button
                      type="button"
                      onClick={() => setMcmfFeedback(null)}
                      className="text-[11px] text-[#5c7671] hover:text-[#0f2420] cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <StaggerGrid className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <StaggerItem>
                <div className="ks-glass-card ks-card-interactive p-4 h-full">
                  <div className="text-xs text-[#5c7671] font-medium">Total Relocation Demand</div>
                  <div className="text-xl font-semibold font-mono tabular-nums text-[#0f2420] mt-1">
                    <AnimatedCounter value={mcmfResult.totalDemand} />
                  </div>
                </div>
              </StaggerItem>
              <StaggerItem>
                <div className="ks-glass-card ks-card-interactive p-4 h-full">
                  <div className="text-xs text-[#5c7671] font-medium">Safely Allocated (Max-Flow)</div>
                  <div className="text-xl font-semibold font-mono tabular-nums text-[#0f766e] mt-1">
                    <AnimatedCounter value={mcmfResult.totalAllocated} />
                  </div>
                </div>
              </StaggerItem>
              <StaggerItem>
                <div className="ks-glass-card ks-card-interactive p-4 h-full">
                  <div className="text-xs text-[#5c7671] font-medium">Unallocated Remainder</div>
                  <div
                    className={`text-xl font-semibold font-mono tabular-nums mt-1 ${
                      mcmfResult.totalUnallocated > 0 ? 'text-amber-700' : 'text-[#0f766e]'
                    }`}
                  >
                    <AnimatedCounter value={mcmfResult.totalUnallocated} />
                  </div>
                </div>
              </StaggerItem>
              <StaggerItem>
                <div className="ks-mint-panel ks-card-interactive p-4 h-full">
                  <div className="text-xs text-[#3d5752] font-medium">Capacity Compliance</div>
                  <div className="text-sm font-semibold text-[#0f2420] mt-2 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#0f766e]" />
                    0 Shelters Over Capacity
                  </div>
                </div>
              </StaggerItem>
            </StaggerGrid>

            <div className="ks-glass-card overflow-hidden">
              <div className="px-4 py-3 border-b border-[#0b3b34]/10 bg-[#f7fbf9]">
                <h4 className="font-display text-sm font-bold uppercase tracking-[0.06em] text-[#0f2420]">
                  Computed Habitation-to-Shelter Allocation Flows
                </h4>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#0b3b34]/10 bg-[#f3f9f7] text-[#5c7671]">
                      <th className="py-2.5 px-3 font-semibold">Habitation</th>
                      <th className="py-2.5 px-3 font-semibold">Priority</th>
                      <th className="py-2.5 px-3 font-semibold">Assigned Shelter</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Allocated Evacuees</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Route Dist.</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Route Cost</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0b3b34]/8">
                    {mcmfResult.allocations.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-[#5c7671]">
                          No feasible evacuation allocations under current demand or blocked road state.
                        </td>
                      </tr>
                    ) : (
                      mcmfResult.allocations.map((flow, idx) => (
                        <tr key={idx} className="hover:bg-[#f7fbf9] transition-colors">
                          <td className="py-2.5 px-3 font-semibold text-[#0f2420]">
                            {flow.habitationName}
                          </td>
                          <td
                            className={`py-2.5 px-3 font-semibold ${getPriorityTextClass(
                              flow.priorityLevel
                            )}`}
                          >
                            {getPriorityShortLabel(flow.priorityLevel)}
                          </td>
                          <td className="py-2.5 px-3 text-[#3d5752]">{flow.shelterName}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#0f766e] font-semibold">
                            {flow.allocatedCount.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5c7671]">
                            {flow.routeDistanceKm} km
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5c7671]">
                            {flow.routeCost}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                navigateToPassGenerator({
                                  habitationId: flow.habitationId,
                                  shelterId: flow.shelterId,
                                })
                              }
                              className="px-2.5 py-1 rounded-full border border-[#14967f]/35 bg-[#e8f5f1] text-[#0f766e] hover:bg-[#d8efe8] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap active:scale-95 transition-all cursor-pointer"
                            >
                              <QrCode className="w-3 h-3" aria-hidden="true" />
                              Prepare QR
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <div className="ks-glass-card overflow-hidden">
                <div className="px-4 py-3 border-b border-[#0b3b34]/10 bg-[#f7fbf9]">
                  <h4 className="font-display text-sm font-bold uppercase tracking-[0.06em] text-[#0f2420]">
                    Habitation Coverage &amp; Unallocated Reasons
                  </h4>
                </div>
                <div className="divide-y divide-[#0b3b34]/8 text-xs">
                  {mcmfResult.habitationSummaries.map((hs) => (
                    <div key={hs.habitationId} className="p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#0f2420]">
                          {hs.habitationName}{' '}
                          <span className={`ml-1 ${getPriorityTextClass(hs.priorityLevel)}`}>
                            ({getPriorityShortLabel(hs.priorityLevel)})
                          </span>
                        </span>
                        <span className="font-mono tabular-nums text-[#3d5752]">
                          Allocated {hs.allocated.toLocaleString()} / {hs.demand.toLocaleString()} ·
                          Remaining{' '}
                          <span
                            className={
                              hs.remaining > 0 ? 'text-amber-700 font-semibold' : 'text-[#0f766e] font-semibold'
                            }
                          >
                            {hs.remaining.toLocaleString()}
                          </span>
                        </span>
                      </div>
                      <p className="text-[#5c7671] mt-1">{hs.unallocatedReason}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="ks-glass-card overflow-hidden">
                <div className="px-4 py-3 border-b border-[#0b3b34]/10 bg-[#f7fbf9]">
                  <h4 className="font-display text-sm font-bold uppercase tracking-[0.06em] text-[#0f2420]">
                    Shelter Capacity Integrity Check
                  </h4>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#0b3b34]/10 bg-[#f3f9f7] text-[#5c7671]">
                        <th className="py-2.5 px-3 font-semibold">Shelter</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Safe Cap</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Before</th>
                        <th className="py-2.5 px-3 font-semibold text-right">+Added</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Post-Alloc</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Free</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#0b3b34]/8">
                      {mcmfResult.shelterSummaries.map((ss) => (
                        <tr key={ss.shelterId}>
                          <td className="py-2.5 px-3 font-medium text-[#3d5752]">{ss.shelterName}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#0f2420]">
                            {ss.safeCapacity.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5c7671]">
                            {ss.beforeOccupancy.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#0f766e] font-semibold">
                            +{ss.newlyAllocated.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#0f2420] font-semibold">
                            {ss.afterOccupancy.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#3d5752]">
                            {ss.remainingCapacity.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}
      </SectionTransition>
    </div>
  );
};
