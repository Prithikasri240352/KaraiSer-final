import {
  AllocationFlow,
  ComputedHabitation,
  ComputedShelter,
  EvaluatedRoadEdge,
  HabitationAllocationSummary,
  MCMFResult,
  PriorityLevel,
  RoadNode,
  ShelterAllocationSummary,
} from '../types/aazhisentra';
import { planRouteAStar } from './routingAStar';

interface FlowEdge {
  to: number;
  rev: number;
  cap: number;
  flow: number;
  cost: number;
}

function priorityCostBonus(level: PriorityLevel): number {
  switch (level) {
    case 1:
      return 3000;
    case 2:
      return 1500;
    case 3:
      return 450;
    case 4:
      return 0;
  }
}

export function runMinCostMaxFlowAllocation(
  habitations: ComputedHabitation[],
  shelters: ComputedShelter[],
  nodes: RoadNode[],
  edges: EvaluatedRoadEdge[]
): MCMFResult {
  const orderedHabs = [...habitations].sort((a, b) => a.priorityLevel - b.priorityLevel);
  const N_H = orderedHabs.length;
  const N_S = shelters.length;

  const SRC = 0;
  const H_OFFSET = 1;
  const S_OFFSET = 1 + N_H;
  const SNK = 1 + N_H + N_S;
  const V = SNK + 1;

  const graph: FlowEdge[][] = Array.from({ length: V }, () => []);

  const addEdge = (from: number, to: number, cap: number, cost: number): number => {
    const fwdIdx = graph[from].length;
    const revIdx = graph[to].length;
    graph[from].push({ to, rev: revIdx, cap, flow: 0, cost });
    graph[to].push({ to: from, rev: fwdIdx, cap: 0, flow: 0, cost: -cost });
    return fwdIdx;
  };

  // Source -> Habitation edges
  for (let i = 0; i < N_H; i++) {
    const hab = orderedHabs[i];
    if (hab.relocationDemand > 0) {
      addEdge(SRC, H_OFFSET + i, hab.relocationDemand, 0);
    }
  }

  // Habitation -> Shelter edges (respecting blocked roads & priority levels)
  const routeCache = new Map<string, ReturnType<typeof planRouteAStar>>();
  const habShelterEdgeRef: {
    hIdx: number;
    sIdx: number;
    edgeIdx: number;
    route: ReturnType<typeof planRouteAStar>;
  }[] = [];

  for (let i = 0; i < N_H; i++) {
    const hab = orderedHabs[i];
    if (hab.relocationDemand <= 0) continue;

    for (let j = 0; j < N_S; j++) {
      const shelter = shelters[j];
      if (shelter.availableCapacity <= 0) continue;

      const route = planRouteAStar(nodes, edges, hab.id, shelter.id);
      routeCache.set(`${hab.id}->${shelter.id}`, route);
      if (!route.found) continue;

      // Composite cost prioritizes high-priority habitations, safer shorter routes, and higher shelter suitability
      const cost = Math.round(
        route.totalCost * 10 - priorityCostBonus(hab.priorityLevel) + (100 - shelter.suitabilityScore) * 0.8
      );
      const edgeIdx = addEdge(H_OFFSET + i, S_OFFSET + j, hab.relocationDemand, cost);
      habShelterEdgeRef.push({ hIdx: i, sIdx: j, edgeIdx, route });
    }
  }

  // Shelter -> Sink edges strictly capped at availableCapacity (prevents overcapacity)
  for (let j = 0; j < N_S; j++) {
    const shelter = shelters[j];
    if (shelter.availableCapacity > 0) {
      addEdge(S_OFFSET + j, SNK, shelter.availableCapacity, 0);
    }
  }

  // Successive Shortest Augmenting Path with SPFA
  let totalAllocated = 0;
  while (true) {
    const dist = new Array<number>(V).fill(Infinity);
    const inQueue = new Array<boolean>(V).fill(false);
    const parentNode = new Array<number>(V).fill(-1);
    const parentEdge = new Array<number>(V).fill(-1);

    dist[SRC] = 0;
    const queue: number[] = [SRC];
    inQueue[SRC] = true;

    while (queue.length > 0) {
      const u = queue.shift()!;
      inQueue[u] = false;

      for (let idx = 0; idx < graph[u].length; idx++) {
        const e = graph[u][idx];
        if (e.cap - e.flow > 0 && dist[u] + e.cost < dist[e.to]) {
          dist[e.to] = dist[u] + e.cost;
          parentNode[e.to] = u;
          parentEdge[e.to] = idx;
          if (!inQueue[e.to]) {
            queue.push(e.to);
            inQueue[e.to] = true;
          }
        }
      }
    }

    if (!Number.isFinite(dist[SNK])) break;

    // Determine bottleneck along augmenting path
    let push = Infinity;
    let curr = SNK;
    while (curr !== SRC) {
      const p = parentNode[curr];
      const idx = parentEdge[curr];
      const e = graph[p][idx];
      push = Math.min(push, e.cap - e.flow);
      curr = p;
    }

    if (push <= 0 || !Number.isFinite(push)) break;

    curr = SNK;
    while (curr !== SRC) {
      const p = parentNode[curr];
      const idx = parentEdge[curr];
      const e = graph[p][idx];
      e.flow += push;
      graph[curr][e.rev].flow -= push;
      curr = p;
    }
    totalAllocated += push;
  }

  // Extract allocations
  const allocations: AllocationFlow[] = [];
  const allocatedByHab = new Map<string, number>();
  const allocatedByShelter = new Map<string, number>();

  for (const ref of habShelterEdgeRef) {
    const edge = graph[H_OFFSET + ref.hIdx][ref.edgeIdx];
    if (edge.flow > 0) {
      const hab = orderedHabs[ref.hIdx];
      const shelter = shelters[ref.sIdx];
      allocations.push({
        habitationId: hab.id,
        habitationName: hab.name,
        priorityLevel: hab.priorityLevel,
        shelterId: shelter.id,
        shelterName: shelter.name,
        allocatedCount: edge.flow,
        routeDistanceKm: ref.route.totalDistanceKm,
        routeCost: ref.route.totalCost,
        pathNodeIds: ref.route.pathNodeIds,
      });
      allocatedByHab.set(hab.id, (allocatedByHab.get(hab.id) ?? 0) + edge.flow);
      allocatedByShelter.set(shelter.id, (allocatedByShelter.get(shelter.id) ?? 0) + edge.flow);
    }
  }

  const totalRemainingShelterCap = shelters.reduce((sum, s) => sum + s.availableCapacity, 0);

  const habitationSummaries: HabitationAllocationSummary[] = orderedHabs.map((hab) => {
    const allocated = allocatedByHab.get(hab.id) ?? 0;
    const remaining = Math.max(0, hab.relocationDemand - allocated);

    let unallocatedReason = 'Fully allocated within safe shelter carrying capacity.';
    if (hab.relocationDemand === 0) {
      unallocatedReason = 'Priority 4 monitoring only — no relocation demand generated.';
    } else if (remaining > 0) {
      // Check if any passable route existed
      const anyReachable = shelters.some((s) => routeCache.get(`${hab.id}->${s.id}`)?.found);
      if (!anyReachable) {
        unallocatedReason = 'All evacuation corridors from this habitation are blocked or flooded.';
      } else if (totalAllocated >= totalRemainingShelterCap) {
        unallocatedReason =
          'District shelter safe operational capacity exhausted; requires staging expansion or inter-district transfer.';
      } else {
        unallocatedReason =
          'Reachable shelters hit safe capacity limits after prioritizing higher-urgency zones.';
      }
    }

    return {
      habitationId: hab.id,
      habitationName: hab.name,
      priorityLevel: hab.priorityLevel,
      priorityLabel: hab.priorityLabel,
      demand: hab.relocationDemand,
      allocated,
      remaining,
      unallocatedReason,
    };
  });

  const shelterSummaries: ShelterAllocationSummary[] = shelters.map((s) => {
    const newlyAllocated = allocatedByShelter.get(s.id) ?? 0;
    const afterOccupancy = s.currentOccupancy + newlyAllocated;
    return {
      shelterId: s.id,
      shelterName: s.name,
      safeCapacity: s.safeOperationalCapacity,
      beforeOccupancy: s.currentOccupancy,
      newlyAllocated,
      afterOccupancy,
      remainingCapacity: Math.max(0, s.safeOperationalCapacity - afterOccupancy),
    };
  });

  const totalDemand = orderedHabs.reduce((sum, h) => sum + h.relocationDemand, 0);

  return {
    allocations,
    habitationSummaries,
    shelterSummaries,
    totalDemand,
    totalAllocated,
    totalUnallocated: Math.max(0, totalDemand - totalAllocated),
    executedAt: new Date().toISOString(),
  };
}
