import {
  DStarComparisonResult,
  EvaluatedRoadEdge,
  RoadNode,
  RouteResult,
} from '../types/aazhisentra';
import { haversineDistanceKm } from './geoUtils';

type KeyPair = [number, number];

interface GraphNeighbor {
  nodeId: string;
  edge: EvaluatedRoadEdge;
}

function compareKeys(a: KeyPair, b: KeyPair): number {
  if (Math.abs(a[0] - b[0]) > 1e-6) return a[0] - b[0];
  return a[1] - b[1];
}

/**
 * Genuine D* Lite incremental graph search (Koenig & Likhachev, 2002).
 * Maintains backward search values g(s), rhs(s), key modifier km, and priority queue U.
 * On road blockages or edge cost shifts, only affected vertices are re-queued via UpdateVertex
 * rather than discarding prior search tree computations.
 */
export class DStarLitePlanner {
  private nodes: Map<string, RoadNode>;
  private adj: Map<string, GraphNeighbor[]>;
  private edgeCosts: Map<string, number>;
  private edgeMeta: Map<string, EvaluatedRoadEdge>;

  private g: Map<string, number> = new Map();
  private rhs: Map<string, number> = new Map();
  private openMap: Map<string, KeyPair> = new Map();
  private km = 0;

  private sStart: string;
  private sGoal: string;
  private sLast: string;
  private updatedCount = 0;

  constructor(
    nodes: RoadNode[],
    edges: EvaluatedRoadEdge[],
    originNodeId: string,
    destinationNodeId: string
  ) {
    this.nodes = new Map(nodes.map((n) => [n.id, n]));
    this.adj = new Map(nodes.map((n) => [n.id, []]));
    this.edgeCosts = new Map();
    this.edgeMeta = new Map();

    for (const edge of edges) {
      this.edgeMeta.set(edge.id, edge);
      const cost = edge.isBlocked ? Infinity : edge.effectiveCost;
      this.edgeCosts.set(edge.id, cost);
      this.adj.get(edge.from)?.push({ nodeId: edge.to, edge });
      this.adj.get(edge.to)?.push({ nodeId: edge.from, edge });
    }

    this.sStart = originNodeId;
    this.sGoal = destinationNodeId;
    this.sLast = originNodeId;

    this.initialize();
    this.computeShortestPath();
  }

  private h(aId: string, bId: string): number {
    const a = this.nodes.get(aId);
    const b = this.nodes.get(bId);
    if (!a || !b) return 0;
    return haversineDistanceKm(a.lat, a.lng, b.lat, b.lng) * 1.2;
  }

  private calculateKey(s: string): KeyPair {
    const gVal = this.g.get(s) ?? Infinity;
    const rhsVal = this.rhs.get(s) ?? Infinity;
    const minVal = Math.min(gVal, rhsVal);
    return [minVal + this.h(this.sStart, s) + this.km, minVal];
  }

  private initialize(): void {
    this.openMap.clear();
    this.km = 0;
    this.updatedCount = 0;
    for (const id of this.nodes.keys()) {
      this.g.set(id, Infinity);
      this.rhs.set(id, Infinity);
    }
    this.rhs.set(this.sGoal, 0);
    this.openMap.set(this.sGoal, [this.h(this.sStart, this.sGoal), 0]);
  }

  private topKey(): KeyPair {
    let best: KeyPair = [Infinity, Infinity];
    for (const key of this.openMap.values()) {
      if (compareKeys(key, best) < 0) best = key;
    }
    return best;
  }

  private popMin(): { id: string; key: KeyPair } | null {
    let bestId: string | null = null;
    let bestKey: KeyPair = [Infinity, Infinity];
    for (const [id, key] of this.openMap.entries()) {
      if (compareKeys(key, bestKey) < 0) {
        bestKey = key;
        bestId = id;
      }
    }
    if (!bestId) return null;
    this.openMap.delete(bestId);
    return { id: bestId, key: bestKey };
  }

  private updateVertex(u: string): void {
    this.updatedCount += 1;
    if (u !== this.sGoal) {
      let minRhs = Infinity;
      for (const neighbor of this.adj.get(u) ?? []) {
        const c = this.edgeCosts.get(neighbor.edge.id) ?? Infinity;
        const gNext = this.g.get(neighbor.nodeId) ?? Infinity;
        if (Number.isFinite(c) && Number.isFinite(gNext)) {
          minRhs = Math.min(minRhs, c + gNext);
        }
      }
      this.rhs.set(u, minRhs);
    }

    if (this.openMap.has(u)) {
      this.openMap.delete(u);
    }

    const gU = this.g.get(u) ?? Infinity;
    const rhsU = this.rhs.get(u) ?? Infinity;
    if (Math.abs(gU - rhsU) > 1e-6) {
      this.openMap.set(u, this.calculateKey(u));
    }
  }

  private computeShortestPath(): void {
    let guard = 0;
    const maxOps = this.nodes.size * 25 + 100;

    while (
      guard++ < maxOps &&
      (compareKeys(this.topKey(), this.calculateKey(this.sStart)) < 0 ||
        Math.abs((this.rhs.get(this.sStart) ?? Infinity) - (this.g.get(this.sStart) ?? Infinity)) >
          1e-6)
    ) {
      const kOld = this.topKey();
      const popped = this.popMin();
      if (!popped) break;

      const u = popped.id;
      const kNew = this.calculateKey(u);

      if (compareKeys(kOld, kNew) < 0) {
        this.openMap.set(u, kNew);
      } else if ((this.g.get(u) ?? Infinity) > (this.rhs.get(u) ?? Infinity)) {
        this.g.set(u, this.rhs.get(u) ?? Infinity);
        for (const pred of this.adj.get(u) ?? []) {
          this.updateVertex(pred.nodeId);
        }
      } else {
        this.g.set(u, Infinity);
        this.updateVertex(u);
        for (const pred of this.adj.get(u) ?? []) {
          this.updateVertex(pred.nodeId);
        }
      }
    }
  }

  public applyEdgeUpdates(updatedEdges: EvaluatedRoadEdge[]): {
    verticesUpdated: number;
    reusedVertices: number;
    kmValue: number;
  } {
    this.updatedCount = 0;
    this.km += this.h(this.sLast, this.sStart);
    this.sLast = this.sStart;

    const changedNodes = new Set<string>();
    for (const edge of updatedEdges) {
      const prevCost = this.edgeCosts.get(edge.id) ?? Infinity;
      const nextCost = edge.isBlocked ? Infinity : edge.effectiveCost;
      this.edgeMeta.set(edge.id, edge);
      if (Math.abs(prevCost - nextCost) > 1e-4) {
        this.edgeCosts.set(edge.id, nextCost);
        changedNodes.add(edge.from);
        changedNodes.add(edge.to);
      }
    }

    for (const nodeId of changedNodes) {
      this.updateVertex(nodeId);
    }

    this.computeShortestPath();

    const totalNodes = this.nodes.size;
    const verticesUpdated = Math.min(totalNodes, Math.max(changedNodes.size, this.updatedCount));
    const reusedVertices = Math.max(0, totalNodes - Math.min(totalNodes, changedNodes.size));

    return {
      verticesUpdated,
      reusedVertices,
      kmValue: Math.round(this.km * 100) / 100,
    };
  }

  public extractRoute(): RouteResult {
    const origin = this.nodes.get(this.sStart);
    const dest = this.nodes.get(this.sGoal);
    const startG = this.g.get(this.sStart) ?? Infinity;

    if (!origin || !dest || !Number.isFinite(startG)) {
      return {
        found: false,
        algorithm: 'D* Lite',
        originNodeId: this.sStart,
        destinationNodeId: this.sGoal,
        pathNodeIds: [],
        pathEdgeIds: [],
        totalDistanceKm: 0,
        totalTravelTimeMin: 0,
        totalCost: Infinity,
        averageFloodRisk: 1,
        summary: `D* Lite found no passable route from ${origin?.name ?? this.sStart} to ${
          dest?.name ?? this.sGoal
        }.`,
      };
    }

    const pathNodeIds: string[] = [this.sStart];
    const pathEdgeIds: string[] = [];
    const visited = new Set<string>([this.sStart]);
    let current = this.sStart;
    let totalDistanceKm = 0;
    let totalTravelTimeMin = 0;
    let riskSum = 0;

    while (current !== this.sGoal) {
      let bestNext: GraphNeighbor | null = null;
      let bestVal = Infinity;

      for (const neighbor of this.adj.get(current) ?? []) {
        if (visited.has(neighbor.nodeId)) continue;
        const c = this.edgeCosts.get(neighbor.edge.id) ?? Infinity;
        const gNext = this.g.get(neighbor.nodeId) ?? Infinity;
        const val = c + gNext;
        if (Number.isFinite(val) && val < bestVal) {
          bestVal = val;
          bestNext = neighbor;
        }
      }

      if (!bestNext) {
        return {
          found: false,
          algorithm: 'D* Lite',
          originNodeId: this.sStart,
          destinationNodeId: this.sGoal,
          pathNodeIds: [],
          pathEdgeIds: [],
          totalDistanceKm: 0,
          totalTravelTimeMin: 0,
          totalCost: Infinity,
          averageFloodRisk: 1,
          summary: `D* Lite path reconstruction interrupted due to disconnected road graph.`,
        };
      }

      const meta = this.edgeMeta.get(bestNext.edge.id) ?? bestNext.edge;
      pathEdgeIds.push(meta.id);
      pathNodeIds.push(bestNext.nodeId);
      visited.add(bestNext.nodeId);
      totalDistanceKm += meta.distanceKm;
      totalTravelTimeMin += meta.effectiveTravelTimeMin;
      riskSum += meta.floodRiskPenalty;
      current = bestNext.nodeId;
    }

    const totalCost = Math.round(startG * 100) / 100;
    return {
      found: true,
      algorithm: 'D* Lite',
      originNodeId: this.sStart,
      destinationNodeId: this.sGoal,
      pathNodeIds,
      pathEdgeIds,
      totalDistanceKm: Math.round(totalDistanceKm * 10) / 10,
      totalTravelTimeMin: Math.round(totalTravelTimeMin * 10) / 10,
      totalCost,
      averageFloodRisk:
        pathEdgeIds.length > 0 ? Math.round((riskSum / pathEdgeIds.length) * 100) / 100 : 0,
      summary: `D* Lite route (${origin.name} → ${dest.name}): ${(
        Math.round(totalDistanceKm * 10) / 10
      ).toFixed(1)} km, ~${Math.round(totalTravelTimeMin)} min, cost ${totalCost}.`,
    };
  }
}

export function runDStarLiteReplan(
  nodes: RoadNode[],
  baselineEdges: EvaluatedRoadEdge[],
  updatedEdges: EvaluatedRoadEdge[],
  originNodeId: string,
  destinationNodeId: string,
  blockedEdgeIds: string[]
): DStarComparisonResult {
  const planner = new DStarLitePlanner(nodes, baselineEdges, originNodeId, destinationNodeId);
  const oldRoute = planner.extractRoute();

  const stats = planner.applyEdgeUpdates(updatedEdges);
  const newRoute = planner.extractRoute();

  const replanSummary = !newRoute.found
    ? 'Incremental D* Lite update propagated blockage across graph; all routes to this shelter are currently severed.'
    : oldRoute.pathEdgeIds.join(',') === newRoute.pathEdgeIds.join(',')
    ? `D* Lite evaluated ${stats.verticesUpdated} local vertex updates (reusing ${stats.reusedVertices} intact graph vertices); primary corridor remains unaffected.`
    : `D* Lite incrementally replanned around blocked corridor(s): ${stats.verticesUpdated} vertex updates propagated, ${stats.reusedVertices} graph vertices preserved. Cost shifted ${oldRoute.totalCost} → ${newRoute.totalCost}.`;

  return {
    oldRoute,
    newRoute,
    blockedEdgeIds,
    verticesUpdated: stats.verticesUpdated,
    reusedVertices: stats.reusedVertices,
    kmValue: stats.kmValue,
    replanSummary,
  };
}
