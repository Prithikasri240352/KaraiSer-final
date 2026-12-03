export type NavSection =
  | 'command-centre'
  | 'hazard-intelligence'
  | 'relocation-assessment'
  | 'shelter-evacuation'
  | 'emergency-operations';

export type RiskCategory = 'Low' | 'Moderate' | 'High' | 'Very High' | 'Critical / Red Zone';

export type PriorityLevel = 1 | 2 | 3 | 4;

export interface VulnerableCounts {
  elderly: number;
  children: number;
  pwd: number;
}

export interface HabitationBase {
  id: string;
  name: string;
  zoneCode: string;
  lat: number;
  lng: number;
  population: number;
  populationDensity: number; // persons per sq.km
  baselineRainfallMmHr: number;
  baselineFloodDepthM: number;
  elevationM: number;
  drainageCondition: number; // 0-100 (higher = better drainage)
  historicalFloodFrequency: number; // major events over last 10 years (0-10)
  waterBodyProximityKm: number;
  vulnerableCounts: VulnerableCounts;
  roadAccessibility: number; // 0-100
  emergencyAccessibility: number; // 0-100
  primaryWaterBody: string;
}

export interface RiskFactorBreakdown {
  rainfall: number;
  floodDepth: number;
  historicalFrequency: number;
  elevation: number;
  drainage: number;
  populationExposure: number;
  waterProximity: number;
}

export interface VulnerabilityBreakdown {
  floodExposure: number;
  populationDensity: number;
  elderlyShare: number;
  childrenShare: number;
  pwdShare: number;
  roadAccessDeficit: number;
  emergencyAccessDeficit: number;
}

export interface ComputedHabitation extends HabitationBase {
  effectiveRainfallMmHr: number;
  effectiveFloodDepthM: number;
  effectiveRoadAccessibility: number;
  riskScore: number; // 0-100
  riskCategory: RiskCategory;
  isRedZone: boolean;
  riskFactors: RiskFactorBreakdown;
  vulnerabilityScore: number; // 0-100
  vulnerabilityFactors: VulnerabilityBreakdown;
  priorityLevel: PriorityLevel;
  priorityLabel: string;
  relocationDemand: number;
  priorityReasons: string[];
  recommendedShelterId: string | null;
}

export type FacilityCondition = 'Adequate' | 'Limited' | 'Critical';
export type PowerCondition = 'Grid + Backup' | 'Generator Only' | 'Outage';

export interface ShelterBase {
  id: string;
  name: string;
  area: string;
  lat: number;
  lng: number;
  physicalCapacity: number;
  waterLitresPerDay: number; // 15L/person/day operational standard
  sanitationUnits: number; // 20 persons/unit operational standard
  infrastructureCapacity: number;
  currentOccupancy: number;
  structuralSafety: number; // 0-100
  waterStatus: FacilityCondition;
  sanitationStatus: FacilityCondition;
  healthcareAvailable: boolean;
  healthcareScore: number; // 0-100
  foodStockDays: number;
  electricityStatus: PowerCondition;
  accessibilityRating: number; // 0-100
}

export interface ComputedShelter extends ShelterBase {
  waterSupportedCapacity: number;
  sanitationSupportedCapacity: number;
  infrastructureSupportedCapacity: number;
  safeOperationalCapacity: number;
  availableCapacity: number;
  occupancyPercent: number;
  limitingFactor: 'Physical' | 'Water' | 'Sanitation' | 'Infrastructure';
  suitabilityScore: number; // 0-100
  minDistanceFromRedZoneKm: number;
  safetyWarnings: string[];
  isOverCapacity: boolean;
}

export interface RoadNode {
  id: string;
  name: string;
  lat: number;
  lng: number;
  kind: 'habitation' | 'shelter' | 'junction';
  refId?: string;
}

export interface RoadEdge {
  id: string;
  from: string;
  to: string;
  name: string;
  distanceKm: number;
  baseTravelTimeMin: number;
  floodSusceptibility: number; // 0-1
}

export interface EvaluatedRoadEdge extends RoadEdge {
  isBlocked: boolean;
  floodRiskPenalty: number;
  effectiveCost: number;
  effectiveTravelTimeMin: number;
  safetyLabel: 'Passable' | 'Caution' | 'Flooded / Blocked';
}

export interface RouteResult {
  found: boolean;
  algorithm: 'A*' | 'D* Lite';
  originNodeId: string;
  destinationNodeId: string;
  pathNodeIds: string[];
  pathEdgeIds: string[];
  totalDistanceKm: number;
  totalTravelTimeMin: number;
  totalCost: number;
  averageFloodRisk: number;
  summary: string;
}

export interface DStarComparisonResult {
  oldRoute: RouteResult;
  newRoute: RouteResult;
  blockedEdgeIds: string[];
  verticesUpdated: number;
  reusedVertices: number;
  kmValue: number;
  replanSummary: string;
}

export interface AllocationFlow {
  habitationId: string;
  habitationName: string;
  priorityLevel: PriorityLevel;
  shelterId: string;
  shelterName: string;
  allocatedCount: number;
  routeDistanceKm: number;
  routeCost: number;
  pathNodeIds: string[];
}

export interface HabitationAllocationSummary {
  habitationId: string;
  habitationName: string;
  priorityLevel: PriorityLevel;
  priorityLabel: string;
  demand: number;
  allocated: number;
  remaining: number;
  unallocatedReason: string;
}

export interface ShelterAllocationSummary {
  shelterId: string;
  shelterName: string;
  safeCapacity: number;
  beforeOccupancy: number;
  newlyAllocated: number;
  afterOccupancy: number;
  remainingCapacity: number;
}

export interface MCMFResult {
  allocations: AllocationFlow[];
  habitationSummaries: HabitationAllocationSummary[];
  shelterSummaries: ShelterAllocationSummary[];
  totalDemand: number;
  totalAllocated: number;
  totalUnallocated: number;
  executedAt: string;
}

export interface RelocationPassPayload {
  passId: string;
  holderName: string;
  headcount: number;
  habitationId: string;
  habitationName: string;
  shelterId: string;
  shelterName: string;
  priorityLevel: PriorityLevel;
  issuedAt: string;
  sigAlg: 'Ed25519' | 'SHA256-DEMO-FALLBACK';
  publicKeyB64?: string;
  signature: string;
}

export interface IssuedPassRecord {
  payload: RelocationPassPayload;
  qrDataUrl: string;
}

export interface OfflineSyncEvent {
  eventId: string;
  eventType: 'PASS_ISSUED' | 'SHELTER_CHECKIN' | 'BLE_RELAY';
  passId: string;
  shelterId: string;
  shelterName: string;
  headcount: number;
  relayChannel: 'Local Storage' | 'BLE Mesh Sim' | 'Wi-Fi Direct Sim';
  createdAt: string;
  syncedAt?: string;
  status: 'QUEUED_OFFLINE' | 'SYNCED' | 'DUPLICATE_SUPPRESSED';
}

export interface SimulationControls {
  rainfallMultiplier: number; // 0.5 to 2.5 (1.0 = baseline)
  additionalRainfallMmHr: number; // -20 to +120
  additionalFloodDepthM: number; // -0.3 to +1.8
}
