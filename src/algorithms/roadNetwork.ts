import {
  ComputedHabitation,
  EvaluatedRoadEdge,
  RoadEdge,
  RoadNode,
} from '../types/aazhisentra';
import { haversineDistanceKm } from './geoUtils';

export function evaluateRoadNetwork(
  nodes: RoadNode[],
  edges: RoadEdge[],
  habitations: ComputedHabitation[],
  blockedEdgeIds: string[]
): EvaluatedRoadEdge[] {
  const blockedSet = new Set(blockedEdgeIds);
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  return edges.map((edge) => {
    const isManualBlocked = blockedSet.has(edge.id);
    const n1 = nodeMap.get(edge.from);
    const n2 = nodeMap.get(edge.to);

    // Compute localized flood depth influence from nearby habitations
    let nearbyFloodDepth = 0.25;
    if (n1 && n2) {
      const midLat = (n1.lat + n2.lat) / 2;
      const midLng = (n1.lng + n2.lng) / 2;
      let weightedSum = 0;
      let weightTotal = 0;
      for (const hab of habitations) {
        const d = haversineDistanceKm(midLat, midLng, hab.lat, hab.lng);
        const w = 1 / Math.pow(Math.max(0.4, d), 2);
        weightedSum += hab.effectiveFloodDepthM * w;
        weightTotal += w;
      }
      if (weightTotal > 0) {
        nearbyFloodDepth = weightedSum / weightTotal;
      }
    }

    const floodRiskPenalty = Math.min(
      1,
      Math.round((edge.floodSusceptibility * 0.55 + Math.min(1.5, nearbyFloodDepth) * 0.4) * 100) / 100
    );

    const isAutoFlooded = nearbyFloodDepth * edge.floodSusceptibility >= 1.28;
    const isBlocked = isManualBlocked || isAutoFlooded;

    const effectiveTravelTimeMin = isBlocked
      ? Infinity
      : Math.round(edge.baseTravelTimeMin * (1 + floodRiskPenalty * 0.85) * 10) / 10;

    const effectiveCost = isBlocked
      ? Infinity
      : Math.round((edge.distanceKm * 1.2 + effectiveTravelTimeMin * 0.45 + floodRiskPenalty * 14) * 100) /
        100;

    const safetyLabel: EvaluatedRoadEdge['safetyLabel'] = isBlocked
      ? 'Flooded / Blocked'
      : floodRiskPenalty >= 0.55
      ? 'Caution'
      : 'Passable';

    return {
      ...edge,
      isBlocked,
      floodRiskPenalty,
      effectiveCost,
      effectiveTravelTimeMin,
      safetyLabel,
    };
  });
}
