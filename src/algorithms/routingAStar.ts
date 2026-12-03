import { EvaluatedRoadEdge, RoadNode, RouteResult } from '../types/aazhisentra';
import { haversineDistanceKm } from './geoUtils';

interface AdjEntry {
  to: string;
  edge: EvaluatedRoadEdge;
}

export function planRouteAStar(
  nodes: RoadNode[],
  edges: EvaluatedRoadEdge[],
  originNodeId: string,
  destinationNodeId: string
): RouteResult {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const origin = nodeMap.get(originNodeId);
  const dest = nodeMap.get(destinationNodeId);

  if (!origin || !dest) {
    return {
      found: false,
      algorithm: 'A*',
      originNodeId,
      destinationNodeId,
      pathNodeIds: [],
      pathEdgeIds: [],
      totalDistanceKm: 0,
      totalTravelTimeMin: 0,
      totalCost: Infinity,
      averageFloodRisk: 0,
      summary: 'Invalid origin or destination node.',
    };
  }

  const adj = new Map<string, AdjEntry[]>();
  for (const n of nodes) adj.set(n.id, []);
  for (const e of edges) {
    if (e.isBlocked || !Number.isFinite(e.effectiveCost)) continue;
    adj.get(e.from)?.push({ to: e.to, edge: e });
    adj.get(e.to)?.push({ to: e.from, edge: e });
  }

  const heuristic = (nodeId: string): number => {
    const n = nodeMap.get(nodeId);
    if (!n) return 0;
    return haversineDistanceKm(n.lat, n.lng, dest.lat, dest.lng) * 1.2;
  };

  const openSet = new Set<string>([originNodeId]);
  const cameFrom = new Map<string, { prevNode: string; edge: EvaluatedRoadEdge }>();
  const gScore = new Map<string, number>();
  const fScore = new Map<string, number>();

  for (const n of nodes) {
    gScore.set(n.id, Infinity);
    fScore.set(n.id, Infinity);
  }
  gScore.set(originNodeId, 0);
  fScore.set(originNodeId, heuristic(originNodeId));

  while (openSet.size > 0) {
    let current = '';
    let lowestF = Infinity;
    for (const id of openSet) {
      const f = fScore.get(id) ?? Infinity;
      if (f < lowestF) {
        lowestF = f;
        current = id;
      }
    }

    if (!current || lowestF === Infinity) break;

    if (current === destinationNodeId) {
      const pathNodeIds: string[] = [current];
      const pathEdgeIds: string[] = [];
      let totalDistanceKm = 0;
      let totalTravelTimeMin = 0;
      let riskSum = 0;
      let cursor = current;

      while (cameFrom.has(cursor)) {
        const step = cameFrom.get(cursor)!;
        pathEdgeIds.unshift(step.edge.id);
        pathNodeIds.unshift(step.prevNode);
        totalDistanceKm += step.edge.distanceKm;
        totalTravelTimeMin += step.edge.effectiveTravelTimeMin;
        riskSum += step.edge.floodRiskPenalty;
        cursor = step.prevNode;
      }

      const avgRisk = pathEdgeIds.length > 0 ? riskSum / pathEdgeIds.length : 0;
      const totalCost = Math.round((gScore.get(destinationNodeId) ?? 0) * 100) / 100;

      return {
        found: true,
        algorithm: 'A*',
        originNodeId,
        destinationNodeId,
        pathNodeIds,
        pathEdgeIds,
        totalDistanceKm: Math.round(totalDistanceKm * 10) / 10,
        totalTravelTimeMin: Math.round(totalTravelTimeMin * 10) / 10,
        totalCost,
        averageFloodRisk: Math.round(avgRisk * 100) / 100,
        summary: `A* safe path from ${origin.name} to ${dest.name}: ${pathEdgeIds.length} road segments, ${(
          Math.round(totalDistanceKm * 10) / 10
        ).toFixed(1)} km, ~${Math.round(totalTravelTimeMin)} min.`,
      };
    }

    openSet.delete(current);
    const neighbors = adj.get(current) ?? [];

    for (const { to, edge } of neighbors) {
      const tentativeG = (gScore.get(current) ?? Infinity) + edge.effectiveCost;
      if (tentativeG < (gScore.get(to) ?? Infinity)) {
        cameFrom.set(to, { prevNode: current, edge });
        gScore.set(to, tentativeG);
        fScore.set(to, tentativeG + heuristic(to));
        openSet.add(to);
      }
    }
  }

  return {
    found: false,
    algorithm: 'A*',
    originNodeId,
    destinationNodeId,
    pathNodeIds: [],
    pathEdgeIds: [],
    totalDistanceKm: 0,
    totalTravelTimeMin: 0,
    totalCost: Infinity,
    averageFloodRisk: 1,
    summary: `No passable route found from ${origin.name} to ${dest.name} under current road blockages.`,
  };
}
