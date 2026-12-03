import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Layers, MapPin, ShieldAlert } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAazhisentra } from '../context/AazhisentraContext';
import { getRiskColorHex } from '../utils/riskStyles';
import { EASE_EXPO_OUT } from './MotionPrimitives';

interface ChennaiMapProps {
  heightClass?: string;
  showDStarOldRoute?: boolean;
  highlightedHabitationId?: string;
  onSelectHabitation?: (habitationId: string) => void;
  onSelectShelter?: (shelterId: string) => void;
}

export const ChennaiMap: React.FC<ChennaiMapProps> = ({
  heightClass = 'h-[440px]',
  showDStarOldRoute = false,
  highlightedHabitationId,
  onSelectHabitation,
  onSelectShelter,
}) => {
  const {
    habitations,
    shelters,
    roadNodes,
    evaluatedRoads,
    blockedEdgeIds,
    activeAStarRoute,
    dStarComparison,
    toggleRoadBlockage,
    clearRoadBlockages,
  } = useAazhisentra();

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [viewMode, setViewMode] = useState<'leaflet' | 'schematic'>('leaflet');
  const [tileErrorCount, setTileErrorCount] = useState(0);

  useEffect(() => {
    if (viewMode !== 'leaflet' || !mapContainerRef.current) return;
    if (mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [13.025, 80.21],
      zoom: 11,
      zoomControl: true,
      attributionControl: true,
    });

    const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    });

    tileLayer.on('tileerror', () => {
      setTileErrorCount((c) => c + 1);
    });

    tileLayer.addTo(map);
    const layerGroup = L.layerGroup().addTo(map);

    mapInstanceRef.current = map;
    layerGroupRef.current = layerGroup;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      layerGroupRef.current = null;
    };
  }, [viewMode]);

  useEffect(() => {
    if (tileErrorCount >= 4 && viewMode === 'leaflet') {
      setViewMode('schematic');
    }
  }, [tileErrorCount, viewMode]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = layerGroupRef.current;
    if (!map || !group || viewMode !== 'leaflet') return;

    group.clearLayers();
    const nodeMap = new Map(roadNodes.map((n) => [n.id, n]));

    const activeRouteEdgeSet = new Set(
      (showDStarOldRoute && dStarComparison ? dStarComparison.newRoute : activeAStarRoute).pathEdgeIds
    );
    const oldRouteEdgeSet = new Set(
      showDStarOldRoute && dStarComparison ? dStarComparison.oldRoute.pathEdgeIds : []
    );

    for (const edge of evaluatedRoads) {
      const n1 = nodeMap.get(edge.from);
      const n2 = nodeMap.get(edge.to);
      if (!n1 || !n2) continue;

      const isActive = activeRouteEdgeSet.has(edge.id);
      const isOld = oldRouteEdgeSet.has(edge.id);

      let color = '#647974';
      let weight = 2.5;
      let dashArray: string | undefined;
      let opacity = 0.72;

      if (edge.isBlocked) {
        color = '#EF4444';
        weight = 3.5;
        dashArray = '6, 6';
        opacity = 0.95;
      } else if (isActive) {
        color = '#14967F';
        weight = 5;
        opacity = 1;
      } else if (isOld) {
        color = '#2EC4A6';
        weight = 3.5;
        dashArray = '5, 5';
        opacity = 0.92;
      } else if (edge.safetyLabel === 'Caution') {
        color = '#F59E0B';
        weight = 2.8;
        opacity = 0.78;
      }

      const line = L.polyline(
        [
          [n1.lat, n1.lng],
          [n2.lat, n2.lng],
        ],
        { color, weight, dashArray, opacity }
      );

      line.bindTooltip(
        `${edge.name} (${edge.distanceKm} km · ${edge.safetyLabel}) — Click to toggle blockage`,
        { sticky: true }
      );
      line.on('click', () => toggleRoadBlockage(edge.id));
      line.addTo(group);
    }

    for (const node of roadNodes) {
      if (node.kind !== 'junction') continue;
      L.circleMarker([node.lat, node.lng], {
        radius: 3.5,
        color: '#3d5752',
        fillColor: '#ffffff',
        fillOpacity: 1,
        weight: 1.5,
      })
        .bindTooltip(node.name)
        .addTo(group);
    }

    for (const hab of habitations) {
      if (hab.isRedZone || hab.riskScore >= 60) {
        const radiusM = hab.isRedZone ? 1650 : 1150;
        const haloColor = hab.isRedZone ? '#EF4444' : '#F97316';
        L.circle([hab.lat, hab.lng], {
          radius: radiusM,
          color: haloColor,
          weight: 1.2,
          opacity: 0.65,
          fillColor: haloColor,
          fillOpacity: hab.isRedZone ? 0.19 : 0.12,
        }).addTo(group);
      }
    }

    for (const hab of habitations) {
      const hex = getRiskColorHex(hab.riskCategory);
      const isHighlighted = highlightedHabitationId === hab.id;
      if (isHighlighted) {
        L.circleMarker([hab.lat, hab.lng], {
          radius: 15,
          color: '#2ec4a6',
          weight: 2.5,
          dashArray: '4, 4',
          fillColor: '#14967f',
          fillOpacity: 0.14,
        }).addTo(group);
      }
      const marker = L.circleMarker([hab.lat, hab.lng], {
        radius: hab.isRedZone || isHighlighted ? 9.5 : 8,
        color: isHighlighted ? '#0b3b34' : '#ffffff',
        weight: isHighlighted ? 3 : 2,
        fillColor: hex,
        fillOpacity: 0.95,
      });

      marker.bindPopup(`
        <div style="min-width:210px;font-size:12px;line-height:1.45;color:#3d5752;">
          <div style="font-weight:700;font-size:13px;margin-bottom:4px;color:#0f2420;">${hab.name} (${hab.zoneCode})</div>
          <div style="color:${hex};font-weight:700;margin-bottom:6px;">${hab.riskCategory} · Risk ${hab.riskScore}/100</div>
          <div>Flood Depth: <strong style="color:#0f2420;">${hab.effectiveFloodDepthM.toFixed(2)} m</strong> · Rain: <strong style="color:#0f2420;">${hab.effectiveRainfallMmHr} mm/hr</strong></div>
          <div>Vulnerability: <strong style="color:#0f2420;">${hab.vulnerabilityScore}/100</strong></div>
          <div>Priority: <strong style="color:#0f2420;">${hab.priorityLabel}</strong></div>
          <div>Relocation Demand: <strong style="color:#0f2420;">${hab.relocationDemand.toLocaleString()}</strong></div>
        </div>
      `);
      marker.on('click', () => onSelectHabitation?.(hab.id));
      marker.addTo(group);
    }

    for (const sh of shelters) {
      const icon = L.divIcon({
        className: '',
        html: `<div style="width:21px;height:21px;border-radius:6px;background:#0f766e;border:2px solid #ffffff;display:flex;align-items:center;justify-content:center;color:#FFFFFF;font-weight:700;font-size:11px;box-shadow:0 2px 8px rgba(11,59,52,0.28);">S</div>`,
        iconSize: [21, 21],
        iconAnchor: [10, 10],
      });

      const marker = L.marker([sh.lat, sh.lng], { icon });
      marker.bindPopup(`
        <div style="min-width:220px;font-size:12px;line-height:1.45;color:#3d5752;">
          <div style="font-weight:700;font-size:13px;margin-bottom:4px;color:#0f2420;">${sh.name}</div>
          <div>Safe Capacity: <strong style="color:#0f2420;">${sh.safeOperationalCapacity.toLocaleString()}</strong> (Limiting: ${sh.limitingFactor})</div>
          <div>Occupancy: <strong style="color:#0f2420;">${sh.currentOccupancy.toLocaleString()}</strong> · Available: <strong style="color:#0f766e;">${sh.availableCapacity.toLocaleString()}</strong></div>
          <div>Suitability: <strong style="color:#0f2420;">${sh.suitabilityScore}/100</strong> · Water: ${sh.waterStatus}</div>
        </div>
      `);
      marker.on('click', () => onSelectShelter?.(sh.id));
      marker.addTo(group);
    }
  }, [
    viewMode,
    habitations,
    shelters,
    roadNodes,
    evaluatedRoads,
    activeAStarRoute,
    dStarComparison,
    showDStarOldRoute,
    highlightedHabitationId,
    toggleRoadBlockage,
    onSelectHabitation,
    onSelectShelter,
  ]);

  const project = useMemo(() => {
    const minLat = 12.885;
    const maxLat = 13.245;
    const minLng = 80.04;
    const maxLng = 80.355;
    const width = 820;
    const height = 460;

    return (lat: number, lng: number) => {
      const x = ((lng - minLng) / (maxLng - minLng)) * (width - 80) + 40;
      const y = height - (((lat - minLat) / (maxLat - minLat)) * (height - 60) + 30);
      return { x, y };
    };
  }, []);

  const nodeMap = useMemo(() => new Map(roadNodes.map((n) => [n.id, n])), [roadNodes]);
  const activeRouteEdgeSet = useMemo(
    () =>
      new Set(
        (showDStarOldRoute && dStarComparison ? dStarComparison.newRoute : activeAStarRoute)
          .pathEdgeIds
      ),
    [showDStarOldRoute, dStarComparison, activeAStarRoute]
  );
  const oldRouteEdgeSet = useMemo(
    () => new Set(showDStarOldRoute && dStarComparison ? dStarComparison.oldRoute.pathEdgeIds : []),
    [showDStarOldRoute, dStarComparison]
  );

  return (
    <div className="ks-glass-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[#0b3b34]/10 bg-[#f7fbf9]">
        <div className="flex items-center gap-2 text-xs text-[#3d5752]">
          <MapPin className="w-3.5 h-3.5 text-[#14967f]" />
          <span className="font-bold text-[#0f2420] uppercase tracking-[0.06em]">
            Chennai District Flood &amp; Evacuation Map
          </span>
          <span className="text-[#6e8782]" aria-hidden="true">·</span>
          <span className="text-[#5c7671]">Click any road segment to toggle flood blockage</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {blockedEdgeIds.length > 0 && (
            <button
              type="button"
              onClick={clearRoadBlockages}
              className="px-3 py-1 rounded-full text-[11px] font-semibold bg-red-50 border border-red-300 text-red-700 hover:bg-red-100 transition-colors whitespace-nowrap cursor-pointer"
            >
              Reset {blockedEdgeIds.length} Blocked Road{blockedEdgeIds.length === 1 ? '' : 's'}
            </button>
          )}
          <div
            className="flex items-center gap-1 rounded-full bg-[#e8f5f1] p-1 border border-[#0b3b34]/10"
            role="group"
            aria-label="Map display mode"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'leaflet'}
              onClick={() => setViewMode('leaflet')}
              className={`relative px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'leaflet' ? 'text-white' : 'text-[#3d5752] hover:text-[#0f2420]'
              }`}
            >
              {viewMode === 'leaflet' && (
                <motion.span
                  layoutId="map-mode-pill"
                  transition={{ duration: 0.22, ease: EASE_EXPO_OUT }}
                  className="absolute inset-0 rounded-full bg-gradient-to-r from-[#14967f] to-[#0b3b34]"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">OSM Leaflet</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'schematic'}
              onClick={() => setViewMode('schematic')}
              className={`relative px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'schematic' ? 'text-white' : 'text-[#3d5752] hover:text-[#0f2420]'
              }`}
            >
              {viewMode === 'schematic' && (
                <motion.span
                  layoutId="map-mode-pill"
                  transition={{ duration: 0.22, ease: EASE_EXPO_OUT }}
                  className="absolute inset-0 rounded-full bg-gradient-to-r from-[#14967f] to-[#0b3b34]"
                  aria-hidden="true"
                />
              )}
              <Layers className="relative z-10 w-3 h-3" aria-hidden="true" />
              <span className="relative z-10">Vector Schematic</span>
            </button>
          </div>
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {viewMode === 'leaflet' ? (
          <motion.div
            key="view-leaflet"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className={`relative w-full ${heightClass} bg-[#e8f5f1]`}
          >
            <div ref={mapContainerRef} className="w-full h-full z-0" />
            {tileErrorCount > 0 && (
              <div className="absolute top-2 right-2 z-[500] rounded-xl bg-white/95 border border-[#14967f]/25 shadow-sm px-3 py-1.5 text-xs text-[#0f2420] flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-[#14967f]" />
                <span>Map tiles limited — Vector Schematic available</span>
              </div>
            )}
          </motion.div>
        ) : (
          <motion.div
            key="view-schematic"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className={`relative w-full ${heightClass} bg-[#f3f9f7] overflow-hidden`}
          >
            <svg viewBox="0 0 820 460" className="w-full h-full select-none">
              <path
                d="M 650 0 L 820 0 L 820 460 L 635 460 Q 655 320 675 215 Q 690 120 715 0 Z"
                fill="#dcf0e9"
                opacity="0.95"
              />
              <path
                d="M 635 460 Q 655 320 675 215 Q 690 120 715 0"
                fill="none"
                stroke="rgba(20,150,127,0.45)"
                strokeWidth="1.5"
              />
              <text x="722" y="235" fill="#0f766e" fontSize="10.5" opacity="0.75" fontWeight="700">
                BAY OF BENGAL
              </text>

              <path
                d="M 70 395 Q 260 365 440 318 Q 560 285 655 292"
                fill="none"
                stroke="#c7ddd6"
                strokeWidth="2.5"
                opacity="0.85"
              />
              <path
                d="M 140 85 Q 350 92 520 72 Q 615 62 695 52"
                fill="none"
                stroke="#c7ddd6"
                strokeWidth="2.2"
                opacity="0.85"
              />

              {evaluatedRoads.map((edge) => {
                const n1 = nodeMap.get(edge.from);
                const n2 = nodeMap.get(edge.to);
                if (!n1 || !n2) return null;
                const p1 = project(n1.lat, n1.lng);
                const p2 = project(n2.lat, n2.lng);
                const isActive = activeRouteEdgeSet.has(edge.id);
                const isOld = oldRouteEdgeSet.has(edge.id);

                let stroke = '#8da6a0';
                let strokeWidth = 2;
                let dash: string | undefined;
                if (edge.isBlocked) {
                  stroke = '#DC2626';
                  strokeWidth = 3;
                  dash = '6 5';
                } else if (isActive) {
                  stroke = '#14967F';
                  strokeWidth = 4.5;
                } else if (isOld) {
                  stroke = '#2EC4A6';
                  strokeWidth = 3;
                  dash = '4 4';
                } else if (edge.safetyLabel === 'Caution') {
                  stroke = '#D97706';
                  strokeWidth = 2.4;
                }

                return (
                  <g
                    key={edge.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${edge.name} (${edge.safetyLabel}) — toggle flood blockage`}
                    onClick={() => toggleRoadBlockage(edge.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleRoadBlockage(edge.id);
                      }
                    }}
                    className="cursor-pointer transition-opacity hover:opacity-80 focus:outline-none"
                  >
                    <line
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                      strokeDasharray={dash}
                      strokeLinecap="round"
                      className={isActive && !edge.isBlocked ? 'ks-route-flow' : undefined}
                    />
                    <title>{`${edge.name} (${edge.distanceKm} km · ${edge.safetyLabel}) — Click to toggle blockage`}</title>
                  </g>
                );
              })}

              {roadNodes
                .filter((n) => n.kind === 'junction')
                .map((n) => {
                  const pt = project(n.lat, n.lng);
                  return (
                    <circle
                      key={n.id}
                      cx={pt.x}
                      cy={pt.y}
                      r={3.5}
                      fill="#ffffff"
                      stroke="#3d5752"
                      strokeWidth={1.5}
                    >
                      <title>{n.name}</title>
                    </circle>
                  );
                })}

              {habitations.map((hab) => {
                const pt = project(hab.lat, hab.lng);
                const hex = getRiskColorHex(hab.riskCategory);
                const isHighlighted = highlightedHabitationId === hab.id;
                return (
                  <g
                    key={hab.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${hab.name}, risk score ${hab.riskScore}`}
                    onClick={() => onSelectHabitation?.(hab.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectHabitation?.(hab.id);
                      }
                    }}
                    className="cursor-pointer focus:outline-none"
                  >
                    {(hab.isRedZone || hab.riskScore >= 60) && (
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={hab.isRedZone ? 30 : 21}
                        fill={hex}
                        fillOpacity={hab.isRedZone ? 0.16 : 0.1}
                        stroke={hex}
                        strokeOpacity={0.55}
                        strokeWidth={1}
                      />
                    )}
                    {isHighlighted && (
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={15}
                        fill="rgba(20,150,127,0.14)"
                        stroke="#14967f"
                        strokeWidth={2}
                        strokeDasharray="4 3"
                      />
                    )}
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isHighlighted ? 9 : 7.5}
                      fill={hex}
                      stroke={isHighlighted ? '#0b3b34' : '#ffffff'}
                      strokeWidth={2}
                    />
                    <text
                      x={pt.x + 11}
                      y={pt.y + 4}
                      fill={isHighlighted ? '#0b3b34' : '#0f2420'}
                      stroke="#f3f9f7"
                      strokeWidth={3}
                      paintOrder="stroke"
                      fontSize="11"
                      fontWeight={isHighlighted ? '700' : '600'}
                    >
                      {hab.name} ({hab.riskScore})
                    </text>
                  </g>
                );
              })}

              {shelters.map((sh) => {
                const pt = project(sh.lat, sh.lng);
                return (
                  <g
                    key={sh.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${sh.name}, ${sh.availableCapacity} available slots`}
                    onClick={() => onSelectShelter?.(sh.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectShelter?.(sh.id);
                      }
                    }}
                    className="cursor-pointer focus:outline-none"
                  >
                    <rect
                      x={pt.x - 8}
                      y={pt.y - 8}
                      width={16}
                      height={16}
                      rx={4}
                      fill="#0f766e"
                      stroke="#ffffff"
                      strokeWidth={1.5}
                    />
                    <text
                      x={pt.x}
                      y={pt.y + 3.5}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="9.5"
                      fontWeight="700"
                    >
                      S
                    </text>
                    <text
                      x={pt.x + 12}
                      y={pt.y + 4}
                      fill="#0f766e"
                      stroke="#f3f9f7"
                      strokeWidth={3}
                      paintOrder="stroke"
                      fontSize="10.5"
                      fontWeight="600"
                    >
                      {sh.area} Shelter
                    </text>
                  </g>
                );
              })}
            </svg>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 border-t border-[#0b3b34]/10 bg-[#f7fbf9] text-xs text-[#3d5752]">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" />
          Critical Red Zone (80–100)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-orange-600 inline-block" />
          Very High / High (40–79)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
          Moderate (20–39)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#14967f] inline-block" />
          Low (0–19)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-[#0f766e] border border-white shadow-sm inline-block" />
          Safe Shelter
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-4 h-0.5 bg-[#14967f] inline-block" />
          Active Safe Route
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-4 h-0.5 bg-red-600 inline-block border-b border-dashed border-red-500" />
          Blocked / Flooded Road
        </span>
      </div>
    </div>
  );
};
