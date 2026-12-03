import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  MapPin,
  Maximize2,
  Printer,
  QrCode,
  Radio,
  RefreshCw,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { verifyRelocationPassPayload } from '../algorithms/offlinePass';
import { KaraiSerLogo } from '../components/KaraiSerLogo';
import { AnimatedCounter, EASE_EXPO_OUT, SectionTransition } from '../components/MotionPrimitives';
import { useAazhisentra } from '../context/AazhisentraContext';
import { DEMO_DATA_DISCLAIMER } from '../data/chennaiData';
import { IssuedPassRecord, OfflineSyncEvent } from '../types/aazhisentra';
import { getPriorityShortLabel, getPriorityTextClass, getRiskTextClass } from '../utils/riskStyles';

type OpsTab = 'qr-pass' | 'reports';

const OPS_TABS: {
  id: OpsTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'qr-pass', label: 'Offline QR Relocation Pass & Sync', icon: QrCode },
  { id: 'reports', label: 'Operational Reports (CSV / Print)', icon: FileText },
];

export const EmergencyOperations: React.FC = () => {
  const {
    habitations,
    shelters,
    activeAStarRoute,
    dStarComparison,
    mcmfResult,
    roadNodes,
    passDraft,
    clearPassDraft,
    issuedPasses,
    checkedInPassIds,
    offlineQueue,
    syncedLedger,
    issuePass,
    checkInPass,
    relayViaBleOrWifi,
    syncOfflineEvents,
  } = useAazhisentra();

  const [opsTab, setOpsTab] = useState<OpsTab>('qr-pass');

  const [holderName, setHolderName] = useState('Lakshmi Narayanan (Family of 4)');
  const [headcount, setHeadcount] = useState(4);
  const [passHabId, setPassHabId] = useState(habitations[0]?.id ?? 'hab-velachery');
  const [passShelterId, setPassShelterId] = useState(shelters[0]?.id ?? 'shl-guindy');
  // Strictly starts null: QR code is generated ONLY when the user clicks "Generate Signed QR Pass"
  const [activePass, setActivePass] = useState<IssuedPassRecord | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [justGeneratedId, setJustGeneratedId] = useState<string | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);

  const [selectedVerifyPassId, setSelectedVerifyPassId] = useState<string>(
    issuedPasses[0]?.payload.passId ?? ''
  );
  const [scanCodeInput, setScanCodeInput] = useState('');
  const [relayChannel, setRelayChannel] =
    useState<OfflineSyncEvent['relayChannel']>('Local Storage');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyBanner, setVerifyBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [syncBanner, setSyncBanner] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const nodeMap = useMemo(() => new Map(roadNodes.map((n) => [n.id, n])), [roadNodes]);
  const selectedDraftHab = useMemo(
    () => habitations.find((h) => h.id === passHabId) ?? habitations[0],
    [habitations, passHabId]
  );
  const selectedDraftShelter = useMemo(
    () => shelters.find((s) => s.id === passShelterId) ?? shelters[0],
    [shelters, passShelterId]
  );

  useEffect(() => {
    if (!passDraft) return;
    setOpsTab('qr-pass');
    if (passDraft.holderName) setHolderName(passDraft.holderName);
    if (passDraft.headcount) setHeadcount(passDraft.headcount);
    setPassHabId(passDraft.habitationId);
    if (passDraft.shelterId) setPassShelterId(passDraft.shelterId);
    // Clear previous QR so the user explicitly clicks Generate Signed QR Pass
    setActivePass(null);
    setJustGeneratedId(null);
    clearPassDraft();
  }, [passDraft, clearPassDraft]);

  useEffect(() => {
    if (!selectedVerifyPassId && issuedPasses.length > 0) {
      setSelectedVerifyPassId(issuedPasses[0].payload.passId);
    }
  }, [issuedPasses, selectedVerifyPassId]);

  useEffect(() => {
    if (!qrModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQrModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [qrModalOpen]);

  const selectedVerifyPass = useMemo(() => {
    const trimmed = scanCodeInput.trim();
    if (trimmed) {
      const byPassId = issuedPasses.find(
        (p) => p.payload.passId.toLowerCase() === trimmed.toLowerCase()
      );
      if (byPassId) return byPassId;
    }
    return issuedPasses.find((p) => p.payload.passId === selectedVerifyPassId) ?? activePass ?? null;
  }, [scanCodeInput, issuedPasses, selectedVerifyPassId, activePass]);

  const resolvePayloadStringForVerification = (): string | null => {
    const trimmed = scanCodeInput.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      return trimmed;
    }
    if (trimmed) {
      const matched = issuedPasses.find(
        (p) => p.payload.passId.toLowerCase() === trimmed.toLowerCase()
      );
      if (matched) return JSON.stringify(matched.payload);
      return null;
    }
    if (selectedVerifyPass) {
      return JSON.stringify(selectedVerifyPass.payload);
    }
    return null;
  };

  const resetPendingQrPreview = () => {
    if (activePass) {
      setActivePass(null);
      setJustGeneratedId(null);
    }
  };

  const handleGeneratePass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holderName.trim()) return;
    setIsGenerating(true);
    try {
      const record = await issuePass({
        holderName,
        headcount,
        habitationId: passHabId,
        shelterId: passShelterId,
      });
      setActivePass(record);
      setJustGeneratedId(record.payload.passId);
      setSelectedVerifyPassId(record.payload.passId);
      setScanCodeInput('');
      setVerifyBanner(null);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleVerifyOnly = async () => {
    const payloadStr = resolvePayloadStringForVerification();
    if (!payloadStr) {
      setVerifyBanner({
        ok: false,
        text: 'Select an issued relocation pass or enter a valid Pass ID to verify.',
      });
      return;
    }
    setVerifyBusy(true);
    try {
      const res = await verifyRelocationPassPayload(payloadStr);
      setVerifyBanner({
        ok: res.valid,
        text: `${res.methodLabel}: ${res.reason}`,
      });
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleCheckIn = async () => {
    const payloadStr = resolvePayloadStringForVerification();
    if (!payloadStr) {
      setVerifyBanner({
        ok: false,
        text: 'Select an issued relocation pass or enter a valid Pass ID before check-in.',
      });
      return;
    }
    setVerifyBusy(true);
    try {
      const res = await checkInPass(payloadStr, relayChannel);
      setVerifyBanner({ ok: res.ok, text: res.message });
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleSync = () => {
    const res = syncOfflineEvents();
    setSyncBanner(
      `Sync simulator completed: ${res.syncedCount} new event(s) committed, ${res.suppressedCount} duplicate event(s) suppressed.`
    );
  };

  const copyPassSummary = (pass: IssuedPassRecord) => {
    const summary = [
      'KaraiSer Flood Intelligent System — Relocation Pass',
      `Pass ID: ${pass.payload.passId}`,
      `Holder: ${pass.payload.holderName}`,
      `Party Size: ${pass.payload.headcount} person(s)`,
      `Origin Zone: ${pass.payload.habitationName}`,
      `Assigned Shelter: ${pass.payload.shelterName}`,
      `Priority: ${getPriorityShortLabel(pass.payload.priorityLevel)}`,
      `Issued: ${new Date(pass.payload.issuedAt).toLocaleString()}`,
    ].join('\n');
    navigator.clipboard?.writeText(summary);
    setSelectedVerifyPassId(pass.payload.passId);
    setScanCodeInput(pass.payload.passId);
    setCopiedId(pass.payload.passId);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const downloadQrImage = (pass: IssuedPassRecord) => {
    const a = document.createElement('a');
    a.href = pass.qrDataUrl;
    a.download = `karaiser-pass-${pass.payload.passId}.png`;
    a.click();
  };

  const downloadCsvReport = () => {
    const lines: string[] = [];
    lines.push(`"KARAISER FLOOD INTELLIGENT SYSTEM - CHENNAI DISTRICT OPERATIONS REPORT"`);
    lines.push(`"Disclaimer","${DEMO_DATA_DISCLAIMER}"`);
    lines.push(`"Generated At","${new Date().toISOString()}"`);
    lines.push('');

    lines.push(
      '"SECTION 1: RED ZONE, VULNERABILITY & RELOCATION PRIORITY"\n"Zone Code","Habitation","Population","Rainfall (mm/hr)","Flood Depth (m)","Risk Score","Risk Category","Vulnerability Score","Priority Level","Relocation Demand"'
    );
    for (const h of habitations) {
      lines.push(
        `"${h.zoneCode}","${h.name}",${h.population},${h.effectiveRainfallMmHr},${h.effectiveFloodDepthM},${h.riskScore},"${h.riskCategory}",${h.vulnerabilityScore},"${h.priorityLabel}",${h.relocationDemand}`
      );
    }
    lines.push('');

    lines.push(
      '"SECTION 2: SHELTER CARRYING CAPACITY & SUITABILITY"\n"Shelter","Area","Physical Cap","Water Cap","Sanitation Cap","Infra Cap","Safe Operational Cap","Limiting Factor","Current Occupancy","Available Capacity","Suitability Score"'
    );
    for (const s of shelters) {
      lines.push(
        `"${s.name}","${s.area}",${s.physicalCapacity},${s.waterSupportedCapacity},${s.sanitationSupportedCapacity},${s.infrastructureSupportedCapacity},${s.safeOperationalCapacity},"${s.limitingFactor}",${s.currentOccupancy},${s.availableCapacity},${s.suitabilityScore}`
      );
    }
    lines.push('');

    lines.push(
      '"SECTION 3: MIN-COST MAX-FLOW ALLOCATIONS"\n"Habitation","Priority","Assigned Shelter","Allocated Evacuees","Route Distance (km)","Route Cost"'
    );
    for (const a of mcmfResult.allocations) {
      lines.push(
        `"${a.habitationName}","P${a.priorityLevel}","${a.shelterName}",${a.allocatedCount},${a.routeDistanceKm},${a.routeCost}`
      );
    }
    lines.push('');

    lines.push(
      '"SECTION 4: EVACUATION ROUTE RESULTS"\n"Algorithm","Origin","Destination","Found","Distance (km)","Travel Time (min)","Composite Cost","Path"'
    );
    lines.push(
      `"A*","${nodeMap.get(activeAStarRoute.originNodeId)?.name ?? ''}","${
        nodeMap.get(activeAStarRoute.destinationNodeId)?.name ?? ''
      }",${activeAStarRoute.found},${activeAStarRoute.totalDistanceKm},${
        activeAStarRoute.totalTravelTimeMin
      },${activeAStarRoute.totalCost},"${activeAStarRoute.pathNodeIds
        .map((id) => nodeMap.get(id)?.name ?? id)
        .join(' -> ')}"`
    );
    if (dStarComparison) {
      lines.push(
        `"D* Lite (Replanned)","${
          nodeMap.get(dStarComparison.newRoute.originNodeId)?.name ?? ''
        }","${nodeMap.get(dStarComparison.newRoute.destinationNodeId)?.name ?? ''}",${
          dStarComparison.newRoute.found
        },${dStarComparison.newRoute.totalDistanceKm},${
          dStarComparison.newRoute.totalTravelTimeMin
        },${dStarComparison.newRoute.totalCost},"${dStarComparison.newRoute.pathNodeIds
          .map((id) => nodeMap.get(id)?.name ?? id)
          .join(' -> ')}"`
      );
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `karaiser-flood-intelligent-system-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activePassCheckedIn = activePass
    ? checkedInPassIds.includes(activePass.payload.passId)
    : false;
  const selectedVerifyCheckedIn = selectedVerifyPass
    ? checkedInPassIds.includes(selectedVerifyPass.payload.passId)
    : false;

  return (
    <div className="space-y-6">
      <div className="no-print ks-glass-card p-3 flex flex-wrap items-center justify-between gap-4">
        <div
          className="flex flex-wrap items-center gap-1 rounded-full bg-[#e8f5f1] p-1 border border-[#0b3b34]/10"
          role="tablist"
          aria-label="Emergency operations views"
        >
          {OPS_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = opsTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setOpsTab(tab.id)}
                className={`relative px-4 py-2 rounded-full text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive ? 'text-white' : 'text-[#3d5752] hover:text-[#0f2420]'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="ops-subtab-pill"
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
          Passes Issued:{' '}
          <span className="text-[#0f2420] font-semibold">
            <AnimatedCounter value={issuedPasses.length} />
          </span>{' '}
          · Offline Queue:{' '}
          <span className="text-amber-700 font-semibold">
            <AnimatedCounter value={offlineQueue.length} />
          </span>{' '}
          · Synced:{' '}
          <span className="text-[#0f766e] font-semibold">
            <AnimatedCounter value={syncedLedger.length} />
          </span>
        </div>
      </div>

      <SectionTransition sectionKey={opsTab}>
        {opsTab === 'qr-pass' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* ── LEFT COLUMN: ISSUE & DISPLAY DIGITAL RELOCATION PASS ── */}
              <div className="xl:col-span-6 ks-glass-card p-5 sm:p-6 space-y-6">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0f766e]">
                    KaraiSer Flood Intelligent System
                  </div>
                  <h3 className="font-display text-base font-bold uppercase tracking-[0.04em] text-[#0f2420] mt-0.5">
                    Issue Digital QR Relocation Pass
                  </h3>
                  <p className="text-xs text-[#5c7671] mt-1">
                    Generates a signed offline evacuation pass with instant shelter reservation and gate verification.
                  </p>
                </div>

                <form onSubmit={handleGeneratePass} className="space-y-3.5 text-xs">
                  <div>
                    <label htmlFor="pass-holder-name" className="block text-[#3d5752] font-medium mb-1">
                      Evacuee / Household Lead Name
                    </label>
                    <input
                      id="pass-holder-name"
                      type="text"
                      required
                      value={holderName}
                      onChange={(e) => {
                        setHolderName(e.target.value);
                        resetPendingQrPreview();
                      }}
                      className="ks-input w-full px-3 py-2.5"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="pass-origin-hab" className="block text-[#3d5752] font-medium mb-1">
                        Origin Habitation
                      </label>
                      <select
                        id="pass-origin-hab"
                        value={passHabId}
                        onChange={(e) => {
                          setPassHabId(e.target.value);
                          resetPendingQrPreview();
                        }}
                        className="ks-input w-full px-2.5 py-2.5"
                      >
                        {habitations.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name} (P{h.priorityLevel})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="pass-target-shelter" className="block text-[#3d5752] font-medium mb-1">
                        Assigned Shelter
                      </label>
                      <select
                        id="pass-target-shelter"
                        value={passShelterId}
                        onChange={(e) => {
                          setPassShelterId(e.target.value);
                          resetPendingQrPreview();
                        }}
                        className="ks-input w-full px-2.5 py-2.5"
                      >
                        {shelters.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.area} ({s.availableCapacity} free)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="pass-headcount" className="block text-[#3d5752] font-medium mb-1">
                        Party Size
                      </label>
                      <input
                        id="pass-headcount"
                        type="number"
                        min={1}
                        max={25}
                        value={headcount}
                        onChange={(e) => {
                          setHeadcount(Math.max(1, Number(e.target.value)));
                          resetPendingQrPreview();
                        }}
                        className="ks-input w-full px-3 py-2.5 font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <motion.button
                      type="submit"
                      disabled={isGenerating}
                      aria-busy={isGenerating}
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.98 }}
                      className="ks-btn-primary px-5 py-2.5 text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {isGenerating ? 'Issuing Signed Pass...' : 'Generate Signed QR Pass'}
                      </span>
                    </motion.button>
                    {activePass && (
                      <button
                        type="button"
                        onClick={() => {
                          setActivePass(null);
                          setJustGeneratedId(null);
                        }}
                        className="ks-btn-outline px-4 py-2.5 text-xs font-medium cursor-pointer"
                      >
                        Prepare New Pass
                      </button>
                    )}
                  </div>
                </form>

                {/* ── POLISHED DIGITAL PASS CARD (Generated ONLY on button click) ── */}
                <AnimatePresence mode="wait">
                  {activePass ? (
                    <motion.div
                      key={activePass.payload.passId}
                      initial={{ opacity: 0, scale: 0.96, y: 10 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.97, y: -6 }}
                      transition={{ duration: 0.25, ease: EASE_EXPO_OUT }}
                      className="rounded-2xl border border-[#14967f]/25 bg-gradient-to-br from-white to-[#f3f9f7] overflow-hidden shadow-[0_14px_34px_rgba(11,59,52,0.09)]"
                    >
                      {/* Pass Top Header Bar — Reference Pine-Teal Gradient */}
                      <div className="px-4 py-3 bg-gradient-to-r from-[#0b3b34] via-[#125e53] to-[#14967f] text-white flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <ShieldCheck className="w-4 h-4 text-[#2ec4a6]" aria-hidden="true" />
                          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white">
                            KaraiSer Flood Intelligent System · Official Pass
                          </span>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            activePassCheckedIn
                              ? 'bg-[#2ec4a6] text-[#06241e]'
                              : justGeneratedId === activePass.payload.passId
                              ? 'bg-white/20 text-white border border-white/30'
                              : 'bg-white/15 text-[#c8e6df] border border-white/20'
                          }`}
                        >
                          {activePassCheckedIn ? 'Checked In at Shelter' : 'Newly Signed QR Pass'}
                        </span>
                      </div>

                      <div className="p-4 sm:p-5 flex flex-col sm:flex-row gap-5 items-start">
                        {/* Crisp White QR Tile + Quick Inspection */}
                        <div className="flex flex-col items-center gap-2 shrink-0 self-center sm:self-start">
                          <motion.button
                            type="button"
                            whileHover={{ scale: 1.03 }}
                            whileTap={{ scale: 0.98 }}
                            onClick={() => setQrModalOpen(true)}
                            title="Enlarge QR pass for gate scanning"
                            aria-label={`Enlarge QR code for pass ${activePass.payload.passId}`}
                            className="group relative bg-white p-2.5 rounded-2xl border border-[#14967f]/25 shadow-md cursor-pointer"
                          >
                            <img
                              src={activePass.qrDataUrl}
                              alt={`Scannable QR code for relocation pass ${activePass.payload.passId}`}
                              className="w-36 h-36 block"
                            />
                            <span className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-[#0b3b34]/90 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                              <Maximize2 className="w-3 h-3" aria-hidden="true" />
                            </span>
                          </motion.button>
                          <span className="text-[11px] text-[#5c7671] text-center">
                            Click QR to enlarge for scanner
                          </span>
                        </div>

                        {/* Human-Readable Formatted Pass Details */}
                        <div className="flex-1 min-w-0 w-full space-y-3 text-xs">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <div>
                              <div className="text-[11px] uppercase tracking-[0.1em] text-[#5c7671]">
                                Pass Reference
                              </div>
                              <div className="font-mono text-sm font-bold text-[#0f766e]">
                                {activePass.payload.passId}
                              </div>
                            </div>
                            <span
                              className={`text-xs font-semibold ${getPriorityTextClass(
                                activePass.payload.priorityLevel
                              )}`}
                            >
                              {getPriorityShortLabel(activePass.payload.priorityLevel)}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[#0b3b34]/10">
                            <div className="flex items-start gap-2">
                              <Users className="w-3.5 h-3.5 text-[#14967f] shrink-0 mt-0.5" aria-hidden="true" />
                              <div className="min-w-0">
                                <div className="text-[11px] text-[#5c7671]">Household Lead</div>
                                <div className="text-[#0f2420] font-semibold truncate">
                                  {activePass.payload.holderName}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-start gap-2">
                              <UserCheck className="w-3.5 h-3.5 text-[#14967f] shrink-0 mt-0.5" aria-hidden="true" />
                              <div>
                                <div className="text-[11px] text-[#5c7671]">Party Size</div>
                                <div className="text-[#0f2420] font-mono tabular-nums font-semibold">
                                  {activePass.payload.headcount} person(s)
                                </div>
                              </div>
                            </div>

                            <div className="flex items-start gap-2">
                              <MapPin className="w-3.5 h-3.5 text-[#14967f] shrink-0 mt-0.5" aria-hidden="true" />
                              <div className="min-w-0">
                                <div className="text-[11px] text-[#5c7671]">Origin Zone</div>
                                <div className="text-[#3d5752] font-medium truncate">
                                  {activePass.payload.habitationName}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-start gap-2">
                              <Building2 className="w-3.5 h-3.5 text-[#14967f] shrink-0 mt-0.5" aria-hidden="true" />
                              <div className="min-w-0">
                                <div className="text-[11px] text-[#5c7671]">Assigned Shelter</div>
                                <div className="text-[#3d5752] font-medium truncate">
                                  {activePass.payload.shelterName}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-start gap-2">
                              <CalendarClock className="w-3.5 h-3.5 text-[#14967f] shrink-0 mt-0.5" aria-hidden="true" />
                              <div>
                                <div className="text-[11px] text-[#5c7671]">Issued Time</div>
                                <div className="text-[#3d5752] font-mono text-[11px]">
                                  {new Date(activePass.payload.issuedAt).toLocaleString()}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-start gap-2">
                              <ShieldCheck className="w-3.5 h-3.5 text-[#14967f] shrink-0 mt-0.5" aria-hidden="true" />
                              <div>
                                <div className="text-[11px] text-[#5c7671]">Signature Standard</div>
                                <div className="text-[#0f766e] font-semibold">
                                  {activePass.payload.sigAlg === 'Ed25519'
                                    ? 'Ed25519 Cryptographic'
                                    : 'Verified Local SHA-256'}
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-2 pt-2 border-t border-[#0b3b34]/10">
                            <button
                              type="button"
                              onClick={() => downloadQrImage(activePass)}
                              className="ks-btn-primary px-3 py-1.5 text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Download className="w-3 h-3" aria-hidden="true" />
                              <span>Download QR</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => copyPassSummary(activePass)}
                              className="ks-btn-outline px-3 py-1.5 text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" aria-hidden="true" />
                              <span>
                                {copiedId === activePass.payload.passId
                                  ? 'Copied & Loaded'
                                  : 'Copy Pass Details'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => relayViaBleOrWifi(activePass.payload.passId, 'BLE Mesh Sim')}
                              className="ks-btn-outline px-3 py-1.5 text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Radio className="w-3 h-3" aria-hidden="true" />
                              <span>BLE Relay</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                relayViaBleOrWifi(activePass.payload.passId, 'Wi-Fi Direct Sim')
                              }
                              className="ks-btn-outline px-3 py-1.5 text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Radio className="w-3 h-3 text-[#0f766e]" aria-hidden="true" />
                              <span>Wi-Fi Direct</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="qr-staging-state"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.2, ease: EASE_EXPO_OUT }}
                      className="rounded-2xl border border-dashed border-[#14967f]/35 bg-[#f3f9f7] p-5 flex flex-col sm:flex-row items-center gap-5"
                    >
                      <div className="w-32 h-32 rounded-2xl border border-[#14967f]/25 bg-white shadow-sm flex flex-col items-center justify-center gap-2 shrink-0 text-center p-3">
                        <QrCode className="w-10 h-10 text-[#14967f]" aria-hidden="true" />
                        <span className="text-[11px] font-semibold text-[#3d5752] leading-tight">
                          QR Ready to Mint
                        </span>
                      </div>

                      <div className="flex-1 min-w-0 space-y-2 text-xs text-center sm:text-left">
                        <div className="font-display text-sm font-bold text-[#0f2420]">
                          Click &ldquo;Generate Signed QR Pass&rdquo; to Create Pass
                        </div>
                        <p className="text-[#5c7671] leading-relaxed">
                          QR codes are generated only on demand. Pending configuration:{' '}
                          <span className="text-[#0f2420] font-semibold">{holderName || 'Household'}</span> ({headcount}{' '}
                          person{headcount === 1 ? '' : 's'}) from{' '}
                          <span className="text-[#0f766e] font-semibold">
                            {selectedDraftHab?.name ?? passHabId}
                          </span>{' '}
                          to{' '}
                          <span className="text-[#0f766e] font-semibold">
                            {selectedDraftShelter?.area ?? passShelterId}
                          </span>
                          .
                        </p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* ── RIGHT COLUMN: USER-FRIENDLY SHELTER GATE VERIFICATION & CHECK-IN ── */}
              <div className="xl:col-span-6 ks-glass-card p-5 sm:p-6 space-y-5">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0f766e]">
                    Shelter Intake Desk
                  </div>
                  <h3 className="font-display text-base font-bold uppercase tracking-[0.04em] text-[#0f2420] mt-0.5">
                    Gate Pass Verification &amp; Check-In
                  </h3>
                  <p className="text-xs text-[#5c7671] mt-1">
                    Select an issued evacuation pass or enter a Pass ID to verify authenticity, enforce shelter capacity, and record arrival offline.
                  </p>
                </div>

                {/* Step 1: Select or Scan Pass ID */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label htmlFor="verify-select-pass" className="block text-[#3d5752] font-medium mb-1">
                      Select Issued Pass ({issuedPasses.length})
                    </label>
                    <select
                      id="verify-select-pass"
                      value={selectedVerifyPass?.payload.passId ?? ''}
                      onChange={(e) => {
                        setSelectedVerifyPassId(e.target.value);
                        setScanCodeInput('');
                        setVerifyBanner(null);
                      }}
                      className="ks-input w-full px-3 py-2.5"
                    >
                      {issuedPasses.length === 0 ? (
                        <option value="">No passes issued yet</option>
                      ) : (
                        issuedPasses.map((p) => (
                          <option key={p.payload.passId} value={p.payload.passId}>
                            {p.payload.passId} · {p.payload.holderName}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="verify-scan-id" className="block text-[#3d5752] font-medium mb-1">
                      Or Enter / Scan Pass ID
                    </label>
                    <div className="relative ks-field-group">
                      <ScanLine
                        className="w-4 h-4 ks-field-icon absolute left-3 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        id="verify-scan-id"
                        type="text"
                        value={scanCodeInput}
                        onChange={(e) => {
                          setScanCodeInput(e.target.value);
                          setVerifyBanner(null);
                        }}
                        placeholder="e.g. KS-CHN-..."
                        className="ks-input w-full pl-9 pr-3 py-2.5 font-mono"
                      />
                    </div>
                  </div>
                </div>

                {/* Quick-Select Interactive Pass Registry */}
                {issuedPasses.length > 0 && (
                  <div className="space-y-1.5 text-xs">
                    <div className="text-[11px] text-[#5c7671]">Recent Issued Passes — click to inspect</div>
                    <div className="flex flex-wrap gap-1.5">
                      {issuedPasses.slice(0, 5).map((p) => {
                        const isPicked = selectedVerifyPass?.payload.passId === p.payload.passId;
                        const isArrived = checkedInPassIds.includes(p.payload.passId);
                        return (
                          <motion.button
                            key={p.payload.passId}
                            type="button"
                            whileHover={{ y: -1 }}
                            whileTap={{ scale: 0.97 }}
                            aria-pressed={isPicked}
                            onClick={() => {
                              setSelectedVerifyPassId(p.payload.passId);
                              setActivePass(p);
                              setScanCodeInput('');
                              setVerifyBanner(null);
                            }}
                            className={`px-3 py-1.5 rounded-lg border text-[11px] font-mono transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                              isPicked
                                ? 'bg-[#e8f5f1] border-[#14967f]/50 text-[#0b3b34] font-semibold'
                                : 'bg-[#f3f9f7] border-[#0b3b34]/12 text-[#3d5752] hover:border-[#14967f]/40'
                            }`}
                          >
                            <span>{p.payload.passId}</span>
                            {isArrived && (
                              <CheckCircle2 className="w-3 h-3 text-[#0f766e]" aria-hidden="true" />
                            )}
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Step 2: Structured Pass Verification Card */}
                {selectedVerifyPass ? (
                  <div className="rounded-2xl border border-[#0b3b34]/10 bg-[#f7fbf9] p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] uppercase tracking-[0.1em] text-[#5c7671]">
                          Selected Pass Summary
                        </div>
                        <div className="text-sm font-bold text-[#0f2420] mt-0.5">
                          {selectedVerifyPass.payload.holderName}
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          selectedVerifyCheckedIn
                            ? 'bg-[#e8f5f1] text-[#0b3b34] border border-[#14967f]/35'
                            : 'bg-amber-100 text-amber-800 border border-amber-300'
                        }`}
                      >
                        {selectedVerifyCheckedIn ? 'Already Checked In' : 'Awaiting Gate Check-In'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#0b3b34]/10">
                      <div>
                        <div className="text-[#5c7671]">Pass ID</div>
                        <div className="font-mono text-[#0f766e] font-semibold mt-0.5 truncate">
                          {selectedVerifyPass.payload.passId}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#5c7671]">Origin Zone</div>
                        <div className="text-[#0f2420] font-medium mt-0.5 truncate">
                          {selectedVerifyPass.payload.habitationName}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#5c7671]">Target Shelter</div>
                        <div className="text-[#0f2420] font-medium mt-0.5 truncate">
                          {selectedVerifyPass.payload.shelterName}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#5c7671]">Evacuees</div>
                        <div className="font-mono text-[#0f2420] font-semibold mt-0.5">
                          {selectedVerifyPass.payload.headcount} person(s)
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#0b3b34]/10 bg-[#f7fbf9] p-4 text-xs text-[#5c7671]">
                    No relocation pass selected. Issue a new pass on the left or pick an existing pass above.
                  </div>
                )}

                {/* Step 3: Gate Instructions + Relay Mode + Actions */}
                <div className="rounded-xl border border-[#14967f]/25 bg-[#e8f5f1] p-3 text-xs text-[#3d5752]">
                  <span className="font-semibold text-[#0b3b34]">Gate Procedure:</span> Confirm the household lead name and party size match the QR pass before clicking Check In at Shelter.
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2">
                    <label htmlFor="gate-relay-mode" className="text-[#5c7671] font-medium">
                      Relay Channel:
                    </label>
                    <select
                      id="gate-relay-mode"
                      value={relayChannel}
                      onChange={(e) =>
                        setRelayChannel(e.target.value as OfflineSyncEvent['relayChannel'])
                      }
                      className="ks-input px-2.5 py-2"
                    >
                      <option value="Local Storage">Local Storage (Offline)</option>
                      <option value="BLE Mesh Sim">Simulated BLE Mesh Relay</option>
                      <option value="Wi-Fi Direct Sim">Simulated Wi-Fi Direct Relay</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={verifyBusy}
                      onClick={handleVerifyOnly}
                      className="ks-btn-outline px-4 py-2 font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      Verify Authenticity
                    </button>
                    <button
                      type="button"
                      disabled={verifyBusy}
                      onClick={handleCheckIn}
                      className="ks-btn-primary px-4 py-2 inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Confirm Shelter Check-In</span>
                    </button>
                  </div>
                </div>

                <AnimatePresence>
                  {verifyBanner && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.2, ease: EASE_EXPO_OUT }}
                      role={verifyBanner.ok ? 'status' : 'alert'}
                      className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                        verifyBanner.ok
                          ? 'border-[#14967f]/35 bg-[#e8f5f1] text-[#0b3b34]'
                          : 'border-red-300 bg-red-50 text-red-950'
                      }`}
                    >
                      {verifyBanner.ok ? (
                        <CheckCircle2 className="w-4 h-4 text-[#0f766e] shrink-0 mt-0.5" aria-hidden="true" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                      <span>{verifyBanner.text}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                {checkedInPassIds.length > 0 && (
                  <div className="pt-2 border-t border-[#0b3b34]/10 text-xs">
                    <div className="text-[#5c7671] mb-2">
                      Verified Shelter Arrivals ({checkedInPassIds.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {checkedInPassIds.map((pid) => (
                        <span
                          key={pid}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#e8f5f1] border border-[#14967f]/25 font-mono text-[11px] text-[#0b3b34]"
                        >
                          <CheckCircle2 className="w-3 h-3 text-[#0f766e]" aria-hidden="true" />
                          <span>{pid}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ── OFFLINE EVENT QUEUE & SYNC ── */}
            <div className="ks-glass-card overflow-hidden">
              <div className="px-4 py-3.5 border-b border-[#0b3b34]/10 bg-[#f7fbf9] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-bold uppercase tracking-[0.06em] text-[#0f2420]">
                    Offline Event Queue &amp; Synchronization Simulator
                  </h3>
                  <p className="text-xs text-[#5c7671]">
                    Events persist locally offline. Simulated BLE and Wi-Fi Direct relays enforce duplicate event suppression.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSync}
                  className="group ks-btn-primary px-5 py-2 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 transition-transform duration-300 group-hover:rotate-180" aria-hidden="true" />
                  <span>Run Sync Simulator ({offlineQueue.length} Queued)</span>
                </button>
              </div>

              <AnimatePresence>
                {syncBanner && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2 }}
                    role="status"
                    className="px-4 py-2.5 bg-[#e8f5f1] border-b border-[#14967f]/25 text-xs text-[#0b3b34]"
                  >
                    {syncBanner}
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#0b3b34]/10">
                <div className="p-4">
                  <div className="text-xs font-semibold text-[#3d5752] mb-2">
                    Pending Offline Queue ({offlineQueue.length})
                  </div>
                  {offlineQueue.length === 0 ? (
                    <p className="text-xs text-[#5c7671]">
                      No pending offline events. Issue a pass, relay via BLE, or check in an evacuee.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-56 overflow-y-auto text-xs">
                      {offlineQueue.map((ev) => (
                        <div
                          key={ev.eventId}
                          className="p-2.5 rounded-xl bg-[#f7fbf9] border border-[#0b3b34]/10 flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="font-mono text-[#0f2420] font-medium">
                              {ev.eventId} · {ev.eventType}
                            </div>
                            <div className="text-[#5c7671]">
                              Pass {ev.passId} → {ev.shelterName} ({ev.relayChannel})
                            </div>
                          </div>
                          <span className="text-amber-700 font-semibold font-mono text-[11px]">QUEUED</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-4">
                  <div className="text-xs font-semibold text-[#0f766e] mb-2">
                    Synchronized Command Ledger ({syncedLedger.length})
                  </div>
                  {syncedLedger.length === 0 ? (
                    <p className="text-xs text-[#5c7671]">
                      Synchronized events will appear here after running the Sync Simulator.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-56 overflow-y-auto text-xs">
                      {syncedLedger.map((ev) => (
                        <div
                          key={ev.eventId}
                          className="p-2.5 rounded-xl bg-[#f7fbf9] border border-[#0b3b34]/10 flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="font-mono text-[#0f2420] font-medium">
                              {ev.eventId} · {ev.eventType}
                            </div>
                            <div className="text-[#5c7671]">
                              Pass {ev.passId} → {ev.shelterName} ({ev.relayChannel})
                            </div>
                          </div>
                          <span
                            className={`font-mono font-semibold text-[11px] ${
                              ev.status === 'SYNCED' ? 'text-[#0f766e]' : 'text-amber-700'
                            }`}
                          >
                            {ev.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {opsTab === 'reports' && (
          <div className="space-y-6">
            <div className="no-print ks-glass-card p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.06em] text-[#0f2420]">
                  KaraiSer Flood Intelligent System · Situation &amp; Relocation Report
                </h3>
                <p className="text-xs text-[#5c7671] mt-0.5">{DEMO_DATA_DISCLAIMER}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={downloadCsvReport}
                  className="ks-btn-primary px-4 py-2 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="ks-btn-outline px-4 py-2 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Print Report</span>
                </button>
              </div>
            </div>

            <div className="print-surface ks-cream p-6 space-y-6 text-xs">
              <div className="border-b border-[#0b3b34]/12 pb-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0f766e]">
                    KaraiSer Flood Intelligent System
                  </div>
                  <h2 className="font-display text-2xl font-extrabold uppercase tracking-[0.04em] text-[#0f2420] mt-0.5">
                    Chennai District Flood Operations Report
                  </h2>
                  <p className="text-[#3d5752] mt-1">
                    {DEMO_DATA_DISCLAIMER} · Snapshot Timestamp:{' '}
                    <span className="font-mono">{new Date().toLocaleString()}</span>
                  </p>
                </div>
                <KaraiSerLogo
                  inverted
                  size="md"
                  subtitle="KaraiSer Flood Intelligent System"
                  animated={false}
                />
              </div>

              <div>
                <h4 className="font-display text-sm font-bold text-[#0f2420] mb-2">
                  1. Red Zone, Vulnerability &amp; Relocation Priority Summary
                </h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#0b3b34]/15 text-[#3d5752]">
                        <th className="py-2 px-2">Habitation</th>
                        <th className="py-2 px-2 text-right">Risk</th>
                        <th className="py-2 px-2">Category</th>
                        <th className="py-2 px-2 text-right">Vulnerability</th>
                        <th className="py-2 px-2">Priority</th>
                        <th className="py-2 px-2 text-right">Demand</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#0b3b34]/10">
                      {habitations.map((h) => (
                        <tr key={h.id}>
                          <td className="py-2 px-2 font-semibold text-[#0f2420]">{h.name}</td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums">{h.riskScore}</td>
                          <td className={`py-2 px-2 font-medium ${getRiskTextClass(h.riskCategory, true)}`}>
                            {h.riskCategory}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums">
                            {h.vulnerabilityScore}
                          </td>
                          <td className={`py-2 px-2 font-medium ${getPriorityTextClass(h.priorityLevel, true)}`}>
                            {getPriorityShortLabel(h.priorityLevel)}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums">
                            {h.relocationDemand.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h4 className="font-display text-sm font-bold text-[#0f2420] mb-2">
                  2. Shelter Carrying Capacity Assessment
                </h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#0b3b34]/15 text-[#3d5752]">
                        <th className="py-2 px-2">Shelter</th>
                        <th className="py-2 px-2 text-right">Safe Cap</th>
                        <th className="py-2 px-2">Limiting Factor</th>
                        <th className="py-2 px-2 text-right">Occupancy</th>
                        <th className="py-2 px-2 text-right">Available</th>
                        <th className="py-2 px-2 text-right">Suitability</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#0b3b34]/10">
                      {shelters.map((s) => (
                        <tr key={s.id}>
                          <td className="py-2 px-2 font-semibold text-[#0f2420]">{s.name}</td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums">
                            {s.safeOperationalCapacity.toLocaleString()}
                          </td>
                          <td className="py-2 px-2 text-[#3d5752]">{s.limitingFactor}</td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums">
                            {s.currentOccupancy.toLocaleString()}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-[#0f766e] font-semibold">
                            {s.availableCapacity.toLocaleString()}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums">
                            {s.suitabilityScore}/100
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h4 className="font-display text-sm font-bold text-[#0f2420] mb-2">
                    3. Min-Cost Max-Flow Allocation Summary
                  </h4>
                  <ul className="space-y-1.5 text-[#3d5752]">
                    {mcmfResult.allocations.map((a, idx) => (
                      <li key={idx} className="font-mono text-[11px]">
                        {a.habitationName} → {a.shelterName}: {a.allocatedCount.toLocaleString()} evacuees ({a.routeDistanceKm} km)
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="font-display text-sm font-bold text-[#0f2420] mb-2">
                    4. Active Route Optimization Results
                  </h4>
                  <p className="text-[#3d5752]">{activeAStarRoute.summary}</p>
                  {dStarComparison && (
                    <p className="text-[#3d5752] mt-2">{dStarComparison.replanSummary}</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </SectionTransition>

      {/* Enlarged QR Pass Inspection Modal with Smooth Backdrop & Scale Transition */}
      <AnimatePresence>
        {qrModalOpen && activePass && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setQrModalOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="qr-modal-title"
            className="fixed inset-0 z-[100] bg-[#06241e]/45 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.24, ease: EASE_EXPO_OUT }}
              onClick={(e) => e.stopPropagation()}
              className="ks-glass p-6 max-w-sm w-full text-center space-y-4"
            >
              <div className="flex items-center justify-between text-left">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0f766e]">
                    KaraiSer Flood Intelligent System
                  </div>
                  <div id="qr-modal-title" className="text-sm font-semibold text-[#0f2420] mt-0.5">
                    {activePass.payload.holderName}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setQrModalOpen(false)}
                  aria-label="Close QR inspection modal"
                  className="p-1.5 rounded-lg border border-[#0b3b34]/15 bg-white text-[#5c7671] hover:text-[#0f2420] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-[#14967f]/25 inline-block shadow-lg">
                <img
                  src={activePass.qrDataUrl}
                  alt={`QR Relocation Pass ${activePass.payload.passId}`}
                  className="w-56 h-56"
                />
              </div>

              <div className="text-xs text-[#3d5752] space-y-1">
                <div className="font-mono font-semibold text-[#0f766e]">
                  {activePass.payload.passId}
                </div>
                <div className="text-[#5c7671]">
                  {activePass.payload.habitationName} → {activePass.payload.shelterName} ·{' '}
                  {activePass.payload.headcount} person(s)
                </div>
              </div>

              <button
                type="button"
                onClick={() => downloadQrImage(activePass)}
                className="ks-btn-primary w-full py-2.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download QR Pass (PNG)</span>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
