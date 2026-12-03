import React from 'react';
import { CloudRain, RotateCcw, Waves } from 'lucide-react';
import { motion } from 'motion/react';
import { useAazhisentra } from '../context/AazhisentraContext';
import { DEFAULT_SIMULATION_CONTROLS } from '../data/chennaiData';

export const SimulationBar: React.FC = () => {
  const { simControls, setSimControls, habitations } = useAazhisentra();

  const applyPreset = (preset: 'normal' | 'monsoon' | 'cyclone') => {
    if (preset === 'normal') {
      setSimControls(DEFAULT_SIMULATION_CONTROLS);
    } else if (preset === 'monsoon') {
      setSimControls({
        rainfallMultiplier: 1.35,
        additionalRainfallMmHr: 18,
        additionalFloodDepthM: 0.35,
      });
    } else {
      setSimControls({
        rainfallMultiplier: 1.75,
        additionalRainfallMmHr: 42,
        additionalFloodDepthM: 0.75,
      });
    }
  };

  const isNormal =
    Math.abs(simControls.rainfallMultiplier - DEFAULT_SIMULATION_CONTROLS.rainfallMultiplier) <
      0.01 &&
    simControls.additionalRainfallMmHr === DEFAULT_SIMULATION_CONTROLS.additionalRainfallMmHr &&
    Math.abs(simControls.additionalFloodDepthM - DEFAULT_SIMULATION_CONTROLS.additionalFloodDepthM) <
      0.01;

  const isMonsoon =
    Math.abs(simControls.rainfallMultiplier - 1.35) < 0.01 &&
    simControls.additionalRainfallMmHr === 18 &&
    Math.abs(simControls.additionalFloodDepthM - 0.35) < 0.01;

  const isCyclone =
    Math.abs(simControls.rainfallMultiplier - 1.75) < 0.01 &&
    simControls.additionalRainfallMmHr === 42 &&
    Math.abs(simControls.additionalFloodDepthM - 0.75) < 0.01;

  const redZoneCount = habitations.filter((h) => h.isRedZone).length;

  return (
    <div className="ks-glass-card ks-card-interactive p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-sm font-bold uppercase tracking-[0.06em] text-[#0f2420]">
              Rainfall &amp; Inundation Simulation Controls
            </h3>
            <span
              className={`text-[11px] font-mono font-semibold tabular-nums ${
                redZoneCount >= 4
                  ? 'text-red-600'
                  : redZoneCount > 0
                  ? 'text-amber-700'
                  : 'text-[#0f766e]'
              }`}
            >
              · {redZoneCount} Active Red Zone{redZoneCount === 1 ? '' : 's'}
            </span>
          </div>
          <p className="text-xs text-[#5c7671] mt-0.5">
            Adjusting conditions recalculates Red Zones, vulnerability, relocation priority, road risk, and shelter recommendations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Weather scenario presets">
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            aria-pressed={isNormal}
            onClick={() => applyPreset('normal')}
            className={`px-3.5 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer ${
              isNormal ? 'ks-btn-primary font-semibold' : 'ks-btn-outline font-medium'
            }`}
          >
            Baseline Monsoon
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            aria-pressed={isMonsoon}
            onClick={() => applyPreset('monsoon')}
            className={`px-3.5 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer ${
              isMonsoon ? 'ks-btn-primary font-semibold' : 'ks-btn-outline font-medium'
            }`}
          >
            Northeast Surge
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            aria-pressed={isCyclone}
            onClick={() => applyPreset('cyclone')}
            className={`px-3.5 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer ${
              isCyclone ? 'ks-btn-primary font-semibold' : 'ks-btn-outline font-medium'
            }`}
          >
            Extreme Cyclone
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => setSimControls(DEFAULT_SIMULATION_CONTROLS)}
            className="group ks-btn-outline px-3 py-1.5 text-xs flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 transition-transform duration-300 group-hover:-rotate-90" aria-hidden="true" />
            <span>Reset</span>
          </motion.button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="group">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="sim-rainfall-mult" className="text-[#3d5752] font-medium flex items-center gap-1.5 cursor-pointer">
              <CloudRain className="w-3.5 h-3.5 text-[#14967f] transition-transform duration-200 group-hover:scale-110" aria-hidden="true" />
              Rainfall Intensity Multiplier
            </label>
            <span className="font-mono text-[#0f2420] font-semibold tabular-nums">
              {simControls.rainfallMultiplier.toFixed(2)}x
            </span>
          </div>
          <input
            id="sim-rainfall-mult"
            type="range"
            min={0.5}
            max={2.2}
            step={0.05}
            value={simControls.rainfallMultiplier}
            onChange={(e) =>
              setSimControls((prev) => ({
                ...prev,
                rainfallMultiplier: parseFloat(e.target.value),
              }))
            }
            className="w-full accent-[#14967f] cursor-pointer"
          />
          <div className="flex justify-between text-[11px] text-[#5c7671] mt-1 font-mono tabular-nums">
            <span>0.5x</span>
            <span>1.0x Base</span>
            <span>2.2x</span>
          </div>
        </div>

        <div className="group">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="sim-rainfall-offset" className="text-[#3d5752] font-medium flex items-center gap-1.5 cursor-pointer">
              <CloudRain className="w-3.5 h-3.5 text-[#14967f] transition-transform duration-200 group-hover:scale-110" aria-hidden="true" />
              Rainfall Anomaly Offset
            </label>
            <span className="font-mono text-[#0f2420] font-semibold tabular-nums">
              {simControls.additionalRainfallMmHr >= 0 ? '+' : ''}
              {simControls.additionalRainfallMmHr} mm/hr
            </span>
          </div>
          <input
            id="sim-rainfall-offset"
            type="range"
            min={-30}
            max={90}
            step={2}
            value={simControls.additionalRainfallMmHr}
            onChange={(e) =>
              setSimControls((prev) => ({
                ...prev,
                additionalRainfallMmHr: parseInt(e.target.value, 10),
              }))
            }
            className="w-full accent-[#14967f] cursor-pointer"
          />
          <div className="flex justify-between text-[11px] text-[#5c7671] mt-1 font-mono tabular-nums">
            <span>-30 mm/hr</span>
            <span>0</span>
            <span>+90 mm/hr</span>
          </div>
        </div>

        <div className="group">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="sim-flood-depth" className="text-[#3d5752] font-medium flex items-center gap-1.5 cursor-pointer">
              <Waves className="w-3.5 h-3.5 text-[#14967f] transition-transform duration-200 group-hover:scale-110" aria-hidden="true" />
              Flood Depth Surge Offset
            </label>
            <span className="font-mono text-[#0f2420] font-semibold tabular-nums">
              {simControls.additionalFloodDepthM >= 0 ? '+' : ''}
              {simControls.additionalFloodDepthM.toFixed(2)} m
            </span>
          </div>
          <input
            id="sim-flood-depth"
            type="range"
            min={-0.4}
            max={1.5}
            step={0.05}
            value={simControls.additionalFloodDepthM}
            onChange={(e) =>
              setSimControls((prev) => ({
                ...prev,
                additionalFloodDepthM: parseFloat(e.target.value),
              }))
            }
            className="w-full accent-[#14967f] cursor-pointer"
          />
          <div className="flex justify-between text-[11px] text-[#5c7671] mt-1 font-mono tabular-nums">
            <span>-0.40 m</span>
            <span>0.00 m</span>
            <span>+1.50 m</span>
          </div>
        </div>
      </div>
    </div>
  );
};
