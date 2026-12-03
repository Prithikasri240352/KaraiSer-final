import {
  ComputedHabitation,
  HabitationBase,
  PriorityLevel,
  RiskCategory,
  RiskFactorBreakdown,
  SimulationControls,
  VulnerabilityBreakdown,
} from '../types/aazhisentra';

function clamp(val: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, val));
}

export function getRiskCategory(score: number): RiskCategory {
  if (score >= 80) return 'Critical / Red Zone';
  if (score >= 60) return 'Very High';
  if (score >= 40) return 'High';
  if (score >= 20) return 'Moderate';
  return 'Low';
}

export function getPriorityLabel(level: PriorityLevel): string {
  switch (level) {
    case 1:
      return 'Priority 1: Immediate evacuation';
    case 2:
      return 'Priority 2: Urgent relocation';
    case 3:
      return 'Priority 3: Planned relocation';
    case 4:
      return 'Priority 4: Monitoring';
  }
}

export function evaluateHabitations(
  habitations: HabitationBase[],
  sim: SimulationControls,
  blockedEdgeCountByHabitation: Record<string, number> = {}
): ComputedHabitation[] {
  return habitations.map((h) => {
    const effectiveRainfallMmHr = Math.max(
      0,
      Math.round((h.baselineRainfallMmHr * sim.rainfallMultiplier + sim.additionalRainfallMmHr) * 10) / 10
    );

    // Additional flood depth scales directly from simulation depth slider + excess rainfall nonlinearity
    const rainfallDeltaRatio = (effectiveRainfallMmHr - h.baselineRainfallMmHr) / 100;
    const drainagePenaltyFactor = 1 + (100 - h.drainageCondition) / 150;
    const simulatedDepthGain = Math.max(-h.baselineFloodDepthM * 0.6, rainfallDeltaRatio * 0.45 * drainagePenaltyFactor);
    const effectiveFloodDepthM = Math.max(
      0,
      Math.round((h.baselineFloodDepthM + sim.additionalFloodDepthM + simulatedDepthGain) * 100) / 100
    );

    // Weighted Flood-Risk Scoring Factors (0-100 each)
    const rainfallNorm = clamp((effectiveRainfallMmHr / 160) * 100);
    const depthNorm = clamp((effectiveFloodDepthM / 1.8) * 100);
    const historyNorm = clamp((h.historicalFloodFrequency / 10) * 100);
    const elevationNorm = clamp(((14 - Math.min(14, h.elevationM)) / 14) * 100);
    const drainageNorm = clamp(100 - h.drainageCondition);
    const popExposureNorm = clamp((h.populationDensity / 25000) * 100);
    const waterProxNorm = clamp(((2.0 - Math.min(2.0, h.waterBodyProximityKm)) / 2.0) * 100);

    const riskFactors: RiskFactorBreakdown = {
      rainfall: Math.round(rainfallNorm * 0.22),
      floodDepth: Math.round(depthNorm * 0.24),
      historicalFrequency: Math.round(historyNorm * 0.14),
      elevation: Math.round(elevationNorm * 0.14),
      drainage: Math.round(drainageNorm * 0.1),
      populationExposure: Math.round(popExposureNorm * 0.08),
      waterProximity: Math.round(waterProxNorm * 0.08),
    };

    const rawRisk =
      rainfallNorm * 0.22 +
      depthNorm * 0.24 +
      historyNorm * 0.14 +
      elevationNorm * 0.14 +
      drainageNorm * 0.1 +
      popExposureNorm * 0.08 +
      waterProxNorm * 0.08;

    const riskScore = Math.round(clamp(rawRisk));
    const riskCategory = getRiskCategory(riskScore);
    const isRedZone = riskScore >= 80;

    // Road accessibility degrades under rising flood depth and nearby blocked edges
    const localBlockageCount = blockedEdgeCountByHabitation[h.id] ?? 0;
    const effectiveRoadAccessibility = clamp(
      Math.round(h.roadAccessibility - Math.max(0, effectiveFloodDepthM - 0.5) * 26 - localBlockageCount * 15)
    );
    const effectiveEmergencyAccessibility = clamp(
      Math.round(h.emergencyAccessibility - Math.max(0, effectiveFloodDepthM - 0.5) * 22 - localBlockageCount * 10)
    );

    // Vulnerability Assessment (0-100)
    const floodExposureV = clamp(riskScore * 0.65 + depthNorm * 0.35);
    const densityV = clamp((h.populationDensity / 24000) * 100);
    const elderlyPct = (h.vulnerableCounts.elderly / h.population) * 100;
    const childrenPct = (h.vulnerableCounts.children / h.population) * 100;
    const pwdPct = (h.vulnerableCounts.pwd / h.population) * 100;

    const elderlyV = clamp((elderlyPct / 18) * 100);
    const childrenV = clamp((childrenPct / 24) * 100);
    const pwdV = clamp((pwdPct / 5) * 100);
    const roadDeficitV = clamp(100 - effectiveRoadAccessibility);
    const emergencyDeficitV = clamp(100 - effectiveEmergencyAccessibility);

    const vulnerabilityFactors: VulnerabilityBreakdown = {
      floodExposure: Math.round(floodExposureV * 0.28),
      populationDensity: Math.round(densityV * 0.14),
      elderlyShare: Math.round(elderlyV * 0.14),
      childrenShare: Math.round(childrenV * 0.12),
      pwdShare: Math.round(pwdV * 0.12),
      roadAccessDeficit: Math.round(roadDeficitV * 0.1),
      emergencyAccessDeficit: Math.round(emergencyDeficitV * 0.1),
    };

    const vulnerabilityScore = Math.round(
      clamp(
        floodExposureV * 0.28 +
          densityV * 0.14 +
          elderlyV * 0.14 +
          childrenV * 0.12 +
          pwdV * 0.12 +
          roadDeficitV * 0.1 +
          emergencyDeficitV * 0.1
      )
    );

    // Relocation Priority Engine (4 levels)
    let priorityLevel: PriorityLevel = 4;
    if (
      isRedZone ||
      effectiveFloodDepthM >= 1.25 ||
      (riskScore >= 72 && vulnerabilityScore >= 72)
    ) {
      priorityLevel = 1;
    } else if (riskScore >= 60 || vulnerabilityScore >= 65 || effectiveFloodDepthM >= 0.85) {
      priorityLevel = 2;
    } else if (riskScore >= 40 || vulnerabilityScore >= 46) {
      priorityLevel = 3;
    } else {
      priorityLevel = 4;
    }

    const priorityLabel = getPriorityLabel(priorityLevel);

    // Relocation demand: Priority 1 requires immediate evacuation of high-exposure + vulnerable residents
    // (scaled realistically to operational evacuation cohort so shelter capacities can be tested cleanly)
    const vulnerableTotal =
      h.vulnerableCounts.elderly + h.vulnerableCounts.children + h.vulnerableCounts.pwd;
    let relocationDemand = 0;
    if (priorityLevel === 1) {
      relocationDemand = Math.round(Math.max(vulnerableTotal * 0.65, h.population * 0.24));
    } else if (priorityLevel === 2) {
      relocationDemand = Math.round(vulnerableTotal * 0.35);
    } else if (priorityLevel === 3) {
      relocationDemand = Math.round(vulnerableTotal * 0.14);
    } else {
      relocationDemand = 0;
    }

    // Transparent explanation of why relocation is required
    const priorityReasons: string[] = [];
    if (isRedZone) {
      priorityReasons.push(
        `Critical Red Zone hazard score (${riskScore}/100) exceeding 80 threshold`
      );
    } else if (riskScore >= 60) {
      priorityReasons.push(`Elevated flood hazard score (${riskScore}/100)`);
    }
    if (effectiveFloodDepthM >= 1.25) {
      priorityReasons.push(
        `Severe inundation depth (${effectiveFloodDepthM.toFixed(2)} m) poses life-safety & ground-floor submersion risk`
      );
    } else if (effectiveFloodDepthM >= 0.7) {
      priorityReasons.push(`Rising standing water (${effectiveFloodDepthM.toFixed(2)} m) near ${h.primaryWaterBody}`);
    }
    if (effectiveRoadAccessibility < 40) {
      priorityReasons.push(
        `Severely degraded road egress (${effectiveRoadAccessibility}/100 accessibility)`
      );
    }
    if (h.drainageCondition < 35) {
      priorityReasons.push(`Low drainage capacity (${h.drainageCondition}/100) slows flood recession`);
    }
    if (vulnerabilityScore >= 65) {
      priorityReasons.push(
        `High vulnerable cohort (${vulnerableTotal.toLocaleString()} elderly, children, and PwD) with vulnerability ${vulnerabilityScore}/100`
      );
    }
    if (priorityReasons.length === 0) {
      priorityReasons.push(
        `Elevation (${h.elevationM} m) and drainage (${h.drainageCondition}/100) remain within manageable tolerances under current rainfall`
      );
    }

    return {
      ...h,
      effectiveRainfallMmHr,
      effectiveFloodDepthM,
      effectiveRoadAccessibility,
      riskScore,
      riskCategory,
      isRedZone,
      riskFactors,
      vulnerabilityScore,
      vulnerabilityFactors,
      priorityLevel,
      priorityLabel,
      relocationDemand,
      priorityReasons,
      recommendedShelterId: null,
    };
  });
}
