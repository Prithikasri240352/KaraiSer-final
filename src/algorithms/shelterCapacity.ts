import {
  ComputedHabitation,
  ComputedShelter,
  FacilityCondition,
  PowerCondition,
  ShelterBase,
} from '../types/aazhisentra';
import { haversineDistanceKm } from './geoUtils';

function conditionMultiplier(cond: FacilityCondition): number {
  if (cond === 'Adequate') return 1.0;
  if (cond === 'Limited') return 0.72;
  return 0.35;
}

function powerMultiplier(power: PowerCondition): number {
  if (power === 'Grid + Backup') return 1.0;
  if (power === 'Generator Only') return 0.85;
  return 0.55;
}

export function evaluateShelters(
  shelters: ShelterBase[],
  habitations: ComputedHabitation[]
): ComputedShelter[] {
  const redZones = habitations.filter((h) => h.isRedZone || h.riskScore >= 60);

  return shelters
    .map((s) => {
      // Scientific carrying capacity constraints:
      // 15 L/person/day water standard; 20 persons/sanitation unit; infrastructure derated by power reliability
      const waterSupportedCapacity = Math.floor(
        (s.waterLitresPerDay / 15) * conditionMultiplier(s.waterStatus)
      );
      const sanitationSupportedCapacity = Math.floor(
        s.sanitationUnits * 20 * conditionMultiplier(s.sanitationStatus)
      );
      const infrastructureSupportedCapacity = Math.floor(
        s.infrastructureCapacity * powerMultiplier(s.electricityStatus)
      );

      const safeOperationalCapacity = Math.max(
        0,
        Math.min(
          s.physicalCapacity,
          waterSupportedCapacity,
          sanitationSupportedCapacity,
          infrastructureSupportedCapacity
        )
      );

      const availableCapacity = Math.max(0, safeOperationalCapacity - s.currentOccupancy);
      const isOverCapacity = s.currentOccupancy > safeOperationalCapacity;
      const occupancyPercent =
        safeOperationalCapacity > 0
          ? Math.round((s.currentOccupancy / safeOperationalCapacity) * 100)
          : 100;

      // Determine binding bottleneck
      let limitingFactor: ComputedShelter['limitingFactor'] = 'Physical';
      if (safeOperationalCapacity === waterSupportedCapacity) {
        limitingFactor = 'Water';
      } else if (safeOperationalCapacity === sanitationSupportedCapacity) {
        limitingFactor = 'Sanitation';
      } else if (safeOperationalCapacity === infrastructureSupportedCapacity) {
        limitingFactor = 'Infrastructure';
      }

      // Distance from closest hazard / red zone
      let minDistanceFromRedZoneKm = 12;
      if (redZones.length > 0) {
        minDistanceFromRedZoneKm = Math.min(
          ...redZones.map((rz) => haversineDistanceKm(s.lat, s.lng, rz.lat, rz.lng))
        );
      }
      minDistanceFromRedZoneKm = Math.round(minDistanceFromRedZoneKm * 10) / 10;

      // Hazard distance suitability: ideal buffer is 2.5 - 10 km (far enough from flood basin, reachable for evacuees)
      const hazardSafetyScore =
        minDistanceFromRedZoneKm < 1.5
          ? 45
          : minDistanceFromRedZoneKm < 3.0
          ? 78
          : minDistanceFromRedZoneKm <= 12
          ? 96
          : 82;

      const waterScore = s.waterStatus === 'Adequate' ? 95 : s.waterStatus === 'Limited' ? 65 : 25;
      const sanScore =
        s.sanitationStatus === 'Adequate' ? 95 : s.sanitationStatus === 'Limited' ? 65 : 25;
      const foodScore = Math.min(100, Math.round((s.foodStockDays / 7) * 100));
      const powerScore =
        s.electricityStatus === 'Grid + Backup'
          ? 98
          : s.electricityStatus === 'Generator Only'
          ? 74
          : 30;
      const medicalScore = s.healthcareAvailable ? s.healthcareScore : Math.min(50, s.healthcareScore);

      const suitabilityScore = Math.round(
        hazardSafetyScore * 0.16 +
          s.structuralSafety * 0.18 +
          waterScore * 0.15 +
          sanScore * 0.14 +
          medicalScore * 0.13 +
          foodScore * 0.1 +
          powerScore * 0.06 +
          s.accessibilityRating * 0.08
      );

      const safetyWarnings: string[] = [];
      if (isOverCapacity) {
        safetyWarnings.push(
          `CRITICAL: Current occupancy (${s.currentOccupancy}) exceeds Safe Operational Capacity (${safeOperationalCapacity})`
        );
      } else if (occupancyPercent >= 88) {
        safetyWarnings.push(
          `Approaching saturation (${occupancyPercent}% occupied; ${availableCapacity} slots left)`
        );
      }
      if (s.waterStatus !== 'Adequate') {
        safetyWarnings.push(`Water supply ${s.waterStatus} — caps safe capacity at ${waterSupportedCapacity}`);
      }
      if (s.sanitationStatus !== 'Adequate') {
        safetyWarnings.push(
          `Sanitation ${s.sanitationStatus} — caps safe capacity at ${sanitationSupportedCapacity}`
        );
      }
      if (s.electricityStatus === 'Outage') {
        safetyWarnings.push(
          `Power outage derates infrastructure capacity to ${infrastructureSupportedCapacity}`
        );
      }
      if (!s.healthcareAvailable) {
        safetyWarnings.push('No onsite clinical triage unit — redirect high-medical-need evacuees');
      }
      if (s.foodStockDays <= 2) {
        safetyWarnings.push(`Low food reserves (${s.foodStockDays} days remaining)`);
      }

      return {
        ...s,
        waterSupportedCapacity,
        sanitationSupportedCapacity,
        infrastructureSupportedCapacity,
        safeOperationalCapacity,
        availableCapacity,
        occupancyPercent,
        limitingFactor,
        suitabilityScore,
        minDistanceFromRedZoneKm,
        safetyWarnings,
        isOverCapacity,
      };
    })
    .sort((a, b) => b.suitabilityScore - a.suitabilityScore);
}
