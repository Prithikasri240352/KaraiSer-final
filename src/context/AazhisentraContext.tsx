import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { runMinCostMaxFlowAllocation } from '../algorithms/allocationMCMF';
import { evaluateHabitations } from '../algorithms/hazardEngine';
import {
  createSignedRelocationPass,
  generateUniqueEventId,
  verifyRelocationPassPayload,
} from '../algorithms/offlinePass';
import { evaluateRoadNetwork } from '../algorithms/roadNetwork';
import { planRouteAStar } from '../algorithms/routingAStar';
import { runDStarLiteReplan } from '../algorithms/routingDStarLite';
import { evaluateShelters } from '../algorithms/shelterCapacity';
import {
  CHENNAI_HABITATIONS,
  CHENNAI_ROAD_EDGES,
  CHENNAI_ROAD_NODES,
  CHENNAI_SHELTERS,
  DEFAULT_SIMULATION_CONTROLS,
} from '../data/chennaiData';
import {
  ComputedHabitation,
  ComputedShelter,
  DStarComparisonResult,
  EvaluatedRoadEdge,
  IssuedPassRecord,
  MCMFResult,
  NavSection,
  OfflineSyncEvent,
  RoadNode,
  RouteResult,
  ShelterBase,
  SimulationControls,
} from '../types/aazhisentra';

const STORAGE_KEY = 'aazhisentra_state_v1';

interface PersistedState {
  simControls: SimulationControls;
  shelters: ShelterBase[];
  blockedEdgeIds: string[];
  routeOriginId: string;
  routeDestinationId: string;
  issuedPasses: IssuedPassRecord[];
  checkedInPassIds: string[];
  offlineQueue: OfflineSyncEvent[];
  syncedLedger: OfflineSyncEvent[];
}

function loadPersistedState(): PersistedState {
  const defaults: PersistedState = {
    simControls: DEFAULT_SIMULATION_CONTROLS,
    shelters: CHENNAI_SHELTERS,
    blockedEdgeIds: [],
    routeOriginId: 'hab-velachery',
    routeDestinationId: 'shl-guindy',
    issuedPasses: [],
    checkedInPassIds: [],
    offlineQueue: [],
    syncedLedger: [],
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    return {
      simControls: parsed.simControls ?? defaults.simControls,
      shelters:
        Array.isArray(parsed.shelters) && parsed.shelters.length === CHENNAI_SHELTERS.length
          ? parsed.shelters
          : defaults.shelters,
      blockedEdgeIds: Array.isArray(parsed.blockedEdgeIds) ? parsed.blockedEdgeIds : [],
      routeOriginId: parsed.routeOriginId ?? defaults.routeOriginId,
      routeDestinationId: parsed.routeDestinationId ?? defaults.routeDestinationId,
      issuedPasses: Array.isArray(parsed.issuedPasses) ? parsed.issuedPasses : [],
      checkedInPassIds: Array.isArray(parsed.checkedInPassIds) ? parsed.checkedInPassIds : [],
      offlineQueue: Array.isArray(parsed.offlineQueue) ? parsed.offlineQueue : [],
      syncedLedger: Array.isArray(parsed.syncedLedger) ? parsed.syncedLedger : [],
    };
  } catch {
    return defaults;
  }
}

export interface PassDraftSeed {
  holderName?: string;
  headcount?: number;
  habitationId: string;
  shelterId?: string;
  nonce: number;
}

interface AazhisentraContextValue {
  activeSection: NavSection;
  setActiveSection: (s: NavSection) => void;
  shelterSubTab: 'capacity' | 'routing' | 'mcmf';
  setShelterSubTab: (tab: 'capacity' | 'routing' | 'mcmf') => void;
  selectedHabitationId: string;
  setSelectedHabitationId: (id: string) => void;
  passDraft: PassDraftSeed | null;
  clearPassDraft: () => void;
  navigateToPassGenerator: (draft: {
    holderName?: string;
    headcount?: number;
    habitationId: string;
    shelterId?: string;
  }) => void;
  navigateToRoutePlanner: (originHabId: string, destShelterId?: string | null) => void;
  simControls: SimulationControls;
  setSimControls: React.Dispatch<React.SetStateAction<SimulationControls>>;
  habitations: ComputedHabitation[];
  shelters: ComputedShelter[];
  updateShelter: (shelterId: string, patch: Partial<ShelterBase>) => { ok: boolean; message?: string };
  roadNodes: RoadNode[];
  evaluatedRoads: EvaluatedRoadEdge[];
  blockedEdgeIds: string[];
  toggleRoadBlockage: (edgeId: string) => void;
  simulateCorridorFlooding: () => void;
  clearRoadBlockages: () => void;
  routeOriginId: string;
  setRouteOriginId: (id: string) => void;
  routeDestinationId: string;
  setRouteDestinationId: (id: string) => void;
  activeAStarRoute: RouteResult;
  dStarComparison: DStarComparisonResult | null;
  runAStarNow: () => void;
  runDStarReplannerNow: () => void;
  mcmfResult: MCMFResult;
  runMCMFNow: () => void;
  lastMcmfTimestamp: string;
  issuedPasses: IssuedPassRecord[];
  checkedInPassIds: string[];
  offlineQueue: OfflineSyncEvent[];
  syncedLedger: OfflineSyncEvent[];
  issuePass: (params: {
    holderName: string;
    headcount: number;
    habitationId: string;
    shelterId: string;
  }) => Promise<IssuedPassRecord>;
  checkInPass: (
    rawPayloadJson: string,
    relayChannel: OfflineSyncEvent['relayChannel']
  ) => Promise<{ ok: boolean; message: string }>;
  relayViaBleOrWifi: (passId: string, channel: 'BLE Mesh Sim' | 'Wi-Fi Direct Sim') => void;
  syncOfflineEvents: () => { syncedCount: number; suppressedCount: number };
  resetAllDemoData: () => void;
}

const AazhisentraContext = createContext<AazhisentraContextValue | null>(null);

export const AazhisentraProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initial = useMemo(() => loadPersistedState(), []);

  const [activeSection, setActiveSection] = useState<NavSection>('command-centre');
  const [shelterSubTab, setShelterSubTab] = useState<'capacity' | 'routing' | 'mcmf'>('capacity');
  const [selectedHabitationId, setSelectedHabitationId] = useState<string>('hab-velachery');
  const [passDraft, setPassDraft] = useState<PassDraftSeed | null>(null);
  const [simControls, setSimControls] = useState<SimulationControls>(initial.simControls);
  const [shelterBaseList, setShelterBaseList] = useState<ShelterBase[]>(initial.shelters);
  const [blockedEdgeIds, setBlockedEdgeIds] = useState<string[]>(initial.blockedEdgeIds);
  const [routeOriginId, setRouteOriginId] = useState<string>(initial.routeOriginId);
  const [routeDestinationId, setRouteDestinationId] = useState<string>(initial.routeDestinationId);
  const [issuedPasses, setIssuedPasses] = useState<IssuedPassRecord[]>(initial.issuedPasses);
  const [checkedInPassIds, setCheckedInPassIds] = useState<string[]>(initial.checkedInPassIds);
  const [offlineQueue, setOfflineQueue] = useState<OfflineSyncEvent[]>(initial.offlineQueue);
  const [syncedLedger, setSyncedLedger] = useState<OfflineSyncEvent[]>(initial.syncedLedger);
  const [manualRouteRunCounter, setManualRouteRunCounter] = useState(0);
  const [manualMcmfCounter, setManualMcmfCounter] = useState(0);

  // Persist to localStorage on every state update
  useEffect(() => {
    const payload: PersistedState = {
      simControls,
      shelters: shelterBaseList,
      blockedEdgeIds,
      routeOriginId,
      routeDestinationId,
      issuedPasses,
      checkedInPassIds,
      offlineQueue,
      syncedLedger,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors cleanly
    }
  }, [
    simControls,
    shelterBaseList,
    blockedEdgeIds,
    routeOriginId,
    routeDestinationId,
    issuedPasses,
    checkedInPassIds,
    offlineQueue,
    syncedLedger,
  ]);

  // Count adjacent blocked edges per habitation for dynamic road accessibility penalty
  const blockedCountByHab = useMemo(() => {
    const counts: Record<string, number> = {};
    const blockedSet = new Set(blockedEdgeIds);
    for (const edge of CHENNAI_ROAD_EDGES) {
      if (!blockedSet.has(edge.id)) continue;
      if (edge.from.startsWith('hab-')) counts[edge.from] = (counts[edge.from] ?? 0) + 1;
      if (edge.to.startsWith('hab-')) counts[edge.to] = (counts[edge.to] ?? 0) + 1;
    }
    return counts;
  }, [blockedEdgeIds]);

  const rawHabitations = useMemo(
    () => evaluateHabitations(CHENNAI_HABITATIONS, simControls, blockedCountByHab),
    [simControls, blockedCountByHab]
  );

  const shelters = useMemo(
    () => evaluateShelters(shelterBaseList, rawHabitations),
    [shelterBaseList, rawHabitations]
  );

  const evaluatedRoads = useMemo(
    () => evaluateRoadNetwork(CHENNAI_ROAD_NODES, CHENNAI_ROAD_EDGES, rawHabitations, blockedEdgeIds),
    [rawHabitations, blockedEdgeIds]
  );

  // Baseline unblocked roads for D* Lite old vs new comparison
  const unblockedBaselineRoads = useMemo(
    () => evaluateRoadNetwork(CHENNAI_ROAD_NODES, CHENNAI_ROAD_EDGES, rawHabitations, []),
    [rawHabitations]
  );

  // Attach best reachable shelter recommendation to each habitation
  const habitations = useMemo(() => {
    return rawHabitations.map((hab) => {
      let bestShelterId: string | null = null;
      let bestCost = Infinity;
      for (const sh of shelters) {
        if (sh.availableCapacity <= 0) continue;
        const route = planRouteAStar(CHENNAI_ROAD_NODES, evaluatedRoads, hab.id, sh.id);
        if (route.found) {
          const score = route.totalCost - sh.suitabilityScore * 0.25;
          if (score < bestCost) {
            bestCost = score;
            bestShelterId = sh.id;
          }
        }
      }
      return {
        ...hab,
        recommendedShelterId: bestShelterId,
      };
    });
  }, [rawHabitations, shelters, evaluatedRoads]);

  const activeAStarRoute = useMemo(() => {
    void manualRouteRunCounter;
    return planRouteAStar(CHENNAI_ROAD_NODES, evaluatedRoads, routeOriginId, routeDestinationId);
  }, [evaluatedRoads, routeOriginId, routeDestinationId, manualRouteRunCounter]);

  const dStarComparison = useMemo(() => {
    void manualRouteRunCounter;
    return runDStarLiteReplan(
      CHENNAI_ROAD_NODES,
      unblockedBaselineRoads,
      evaluatedRoads,
      routeOriginId,
      routeDestinationId,
      blockedEdgeIds
    );
  }, [
    unblockedBaselineRoads,
    evaluatedRoads,
    routeOriginId,
    routeDestinationId,
    blockedEdgeIds,
    manualRouteRunCounter,
  ]);

  const mcmfResult = useMemo(() => {
    void manualMcmfCounter;
    return runMinCostMaxFlowAllocation(habitations, shelters, CHENNAI_ROAD_NODES, evaluatedRoads);
  }, [habitations, shelters, evaluatedRoads, manualMcmfCounter]);

  const updateShelter = useCallback(
    (shelterId: string, patch: Partial<ShelterBase>): { ok: boolean; message?: string } => {
      let validationMessage: string | undefined;
      let valid = true;

      setShelterBaseList((prev) =>
        prev.map((s) => {
          if (s.id !== shelterId) return s;
          const next = { ...s, ...patch };
          // Evaluate candidate safe capacity so occupancy cannot exceed safe capacity
          const evaluated = evaluateShelters([next], rawHabitations)[0];
          if (
            patch.currentOccupancy !== undefined &&
            next.currentOccupancy > evaluated.safeOperationalCapacity
          ) {
            valid = false;
            validationMessage = `Cannot exceed Safe Operational Capacity (${evaluated.safeOperationalCapacity}). Clamped to safe limit.`;
            return { ...next, currentOccupancy: evaluated.safeOperationalCapacity };
          }
          return next;
        })
      );

      return { ok: valid, message: validationMessage };
    },
    [rawHabitations]
  );

  const toggleRoadBlockage = useCallback((edgeId: string) => {
    setBlockedEdgeIds((prev) =>
      prev.includes(edgeId) ? prev.filter((id) => id !== edgeId) : [...prev, edgeId]
    );
  }, []);

  const simulateCorridorFlooding = useCallback(() => {
    // Block primary road segment on current A* route or key flood-prone links so D* Lite immediately replans
    const route = planRouteAStar(
      CHENNAI_ROAD_NODES,
      unblockedBaselineRoads,
      routeOriginId,
      routeDestinationId
    );
    const candidateEdge = route.pathEdgeIds[0] ?? 'rd-1';
    setBlockedEdgeIds((prev) => {
      const next = new Set(prev);
      next.add(candidateEdge);
      next.add('rd-5'); // Velachery-Tambaram Rd (N)
      return Array.from(next);
    });
  }, [unblockedBaselineRoads, routeOriginId, routeDestinationId]);

  const clearRoadBlockages = useCallback(() => {
    setBlockedEdgeIds([]);
  }, []);

  const runAStarNow = useCallback(() => setManualRouteRunCounter((c) => c + 1), []);
  const runDStarReplannerNow = useCallback(() => setManualRouteRunCounter((c) => c + 1), []);
  const runMCMFNow = useCallback(() => setManualMcmfCounter((c) => c + 1), []);

  const clearPassDraft = useCallback(() => setPassDraft(null), []);

  const navigateToPassGenerator = useCallback(
    (draft: {
      holderName?: string;
      headcount?: number;
      habitationId: string;
      shelterId?: string;
    }) => {
      setSelectedHabitationId(draft.habitationId);
      setPassDraft({ ...draft, nonce: Date.now() });
      setActiveSection('emergency-operations');
    },
    []
  );

  const navigateToRoutePlanner = useCallback(
    (originHabId: string, destShelterId?: string | null) => {
      setSelectedHabitationId(originHabId);
      setRouteOriginId(originHabId);
      if (destShelterId) {
        setRouteDestinationId(destShelterId);
      }
      setManualRouteRunCounter((c) => c + 1);
      setShelterSubTab('routing');
      setActiveSection('shelter-evacuation');
    },
    []
  );

  const issuePass = useCallback(
    async (params: {
      holderName: string;
      headcount: number;
      habitationId: string;
      shelterId: string;
    }) => {
      const hab = habitations.find((h) => h.id === params.habitationId) ?? habitations[0];
      const sh = shelters.find((s) => s.id === params.shelterId) ?? shelters[0];
      const record = await createSignedRelocationPass({
        holderName: params.holderName,
        headcount: params.headcount,
        habitationId: hab.id,
        habitationName: hab.name,
        shelterId: sh.id,
        shelterName: sh.name,
        priorityLevel: hab.priorityLevel,
      });

      setIssuedPasses((prev) => [record, ...prev]);
      const evt: OfflineSyncEvent = {
        eventId: generateUniqueEventId(),
        eventType: 'PASS_ISSUED',
        passId: record.payload.passId,
        shelterId: sh.id,
        shelterName: sh.name,
        headcount: record.payload.headcount,
        relayChannel: 'Local Storage',
        createdAt: new Date().toISOString(),
        status: 'QUEUED_OFFLINE',
      };
      setOfflineQueue((prev) => [evt, ...prev]);
      return record;
    },
    [habitations, shelters]
  );

  const checkInPass = useCallback(
    async (rawPayloadJson: string, relayChannel: OfflineSyncEvent['relayChannel']) => {
      const verification = await verifyRelocationPassPayload(rawPayloadJson);
      if (!verification.valid || !verification.payload) {
        return { ok: false, message: `Check-in rejected: ${verification.reason}` };
      }

      const payload = verification.payload;
      if (checkedInPassIds.includes(payload.passId)) {
        return {
          ok: false,
          message: `Duplicate check-in blocked: Pass ${payload.passId} is already checked in.`,
        };
      }

      const targetShelter = shelters.find((s) => s.id === payload.shelterId);
      if (!targetShelter) {
        return { ok: false, message: 'Target shelter ID not found in system.' };
      }

      if (targetShelter.availableCapacity < payload.headcount) {
        return {
          ok: false,
          message: `Check-in rejected: ${targetShelter.name} has only ${targetShelter.availableCapacity} safe slots available (pass requests ${payload.headcount}).`,
        };
      }

      // Update shelter occupancy safely & record check-in
      setShelterBaseList((prev) =>
        prev.map((s) =>
          s.id === targetShelter.id
            ? { ...s, currentOccupancy: s.currentOccupancy + payload.headcount }
            : s
        )
      );
      setCheckedInPassIds((prev) => [...prev, payload.passId]);

      const evt: OfflineSyncEvent = {
        eventId: generateUniqueEventId(),
        eventType: 'SHELTER_CHECKIN',
        passId: payload.passId,
        shelterId: targetShelter.id,
        shelterName: targetShelter.name,
        headcount: payload.headcount,
        relayChannel,
        createdAt: new Date().toISOString(),
        status: 'QUEUED_OFFLINE',
      };
      setOfflineQueue((prev) => [evt, ...prev]);

      return {
        ok: true,
        message: `Checked in ${payload.holderName} (${payload.headcount} person(s)) at ${targetShelter.name}. Event ${evt.eventId} queued offline.`,
      };
    },
    [checkedInPassIds, shelters]
  );

  const relayViaBleOrWifi = useCallback(
    (passId: string, channel: 'BLE Mesh Sim' | 'Wi-Fi Direct Sim') => {
      const pass = issuedPasses.find((p) => p.payload.passId === passId);
      if (!pass) return;
      const evt: OfflineSyncEvent = {
        eventId: generateUniqueEventId(),
        eventType: 'BLE_RELAY',
        passId: pass.payload.passId,
        shelterId: pass.payload.shelterId,
        shelterName: pass.payload.shelterName,
        headcount: pass.payload.headcount,
        relayChannel: channel,
        createdAt: new Date().toISOString(),
        status: 'QUEUED_OFFLINE',
      };
      setOfflineQueue((prev) => [evt, ...prev]);
    },
    [issuedPasses]
  );

  const syncOfflineEvents = useCallback(() => {
    if (offlineQueue.length === 0) return { syncedCount: 0, suppressedCount: 0 };

    const existingEventIds = new Set(syncedLedger.map((e) => e.eventId));
    // Also suppress duplicate SHELTER_CHECKIN for the same passId if already synced
    const syncedCheckinPasses = new Set(
      syncedLedger
        .filter((e) => e.eventType === 'SHELTER_CHECKIN' && e.status === 'SYNCED')
        .map((e) => e.passId)
    );

    let syncedCount = 0;
    let suppressedCount = 0;
    const now = new Date().toISOString();
    const newlyProcessed: OfflineSyncEvent[] = [];

    for (const evt of offlineQueue) {
      const isDuplicateEvent = existingEventIds.has(evt.eventId);
      const isDuplicateCheckin =
        evt.eventType === 'SHELTER_CHECKIN' && syncedCheckinPasses.has(evt.passId);

      if (isDuplicateEvent || isDuplicateCheckin) {
        suppressedCount += 1;
        newlyProcessed.push({ ...evt, syncedAt: now, status: 'DUPLICATE_SUPPRESSED' });
      } else {
        existingEventIds.add(evt.eventId);
        if (evt.eventType === 'SHELTER_CHECKIN') syncedCheckinPasses.add(evt.passId);
        syncedCount += 1;
        newlyProcessed.push({ ...evt, syncedAt: now, status: 'SYNCED' });
      }
    }

    setSyncedLedger((prev) => [...newlyProcessed, ...prev]);
    setOfflineQueue([]);

    return { syncedCount, suppressedCount };
  }, [offlineQueue, syncedLedger]);

  const resetAllDemoData = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setSimControls(DEFAULT_SIMULATION_CONTROLS);
    setShelterBaseList(CHENNAI_SHELTERS);
    setBlockedEdgeIds([]);
    setRouteOriginId('hab-velachery');
    setRouteDestinationId('shl-guindy');
    setIssuedPasses([]);
    setCheckedInPassIds([]);
    setOfflineQueue([]);
    setSyncedLedger([]);
  }, []);

  const value: AazhisentraContextValue = {
    activeSection,
    setActiveSection,
    shelterSubTab,
    setShelterSubTab,
    selectedHabitationId,
    setSelectedHabitationId,
    passDraft,
    clearPassDraft,
    navigateToPassGenerator,
    navigateToRoutePlanner,
    simControls,
    setSimControls,
    habitations,
    shelters,
    updateShelter,
    roadNodes: CHENNAI_ROAD_NODES,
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
    lastMcmfTimestamp: mcmfResult.executedAt,
    issuedPasses,
    checkedInPassIds,
    offlineQueue,
    syncedLedger,
    issuePass,
    checkInPass,
    relayViaBleOrWifi,
    syncOfflineEvents,
    resetAllDemoData,
  };

  return <AazhisentraContext.Provider value={value}>{children}</AazhisentraContext.Provider>;
};

export function useAazhisentra(): AazhisentraContextValue {
  const ctx = useContext(AazhisentraContext);
  if (!ctx) throw new Error('useAazhisentra must be used within AazhisentraProvider');
  return ctx;
}
