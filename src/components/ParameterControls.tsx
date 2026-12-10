import React, { useState } from 'react';
import { ChevronDown, ChevronRight, ShieldCheck, ShieldOff } from 'lucide-react';
import type { SimulationOutput, SimulationParams, TrackGeometry } from '../engine/propulsionEngine.ts';
import { DESTINATION_PRESETS } from '../engine/trajectoryCalculator.ts';
import type { DestinationId } from '../engine/trajectoryCalculator.ts';

interface ParameterControlsProps {
  params: SimulationParams;
  output: SimulationOutput;
  destination: DestinationId;
  onChange: (patch: Partial<SimulationParams>) => void;
  onDestinationChange: (dest: DestinationId) => void;
}

interface SliderControlProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  formatValue?: (v: number) => string;
  onChange: (value: number) => void;
  hint?: string;
}

const SliderControl: React.FC<SliderControlProps> = ({
  id,
  label,
  value,
  min,
  max,
  step,
  unit,
  formatValue,
  onChange,
  hint,
}) => {
  const display = formatValue ? formatValue(value) : String(value);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium text-slate-300">
          {label}
        </label>
        <span className="text-xs font-mono tabular-nums text-cyan-300 whitespace-nowrap shrink-0">
          {display}
          {unit ? <span className="text-slate-400 ml-1">{unit}</span> : null}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="telemetry-slider w-full h-5"
      />
      {hint && <p className="text-[11px] text-slate-500 leading-tight">{hint}</p>}
    </div>
  );
};

export const ParameterControls: React.FC<ParameterControlsProps> = ({
  params,
  output,
  destination,
  onChange,
  onDestinationChange,
}) => {
  const [openSections, setOpenSections] = useState({
    harvester: true,
    momentum: true,
    cascade: true,
    mission: true,
  });

  const toggle = (key: keyof typeof openSections) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  // Log-scale helper for ambient plasma density (10^5 to 10^9)
  const densityExp = Math.log10(Math.max(1e5, Math.min(1e9, params.ambientDensity)));

  const geometries: Array<{ id: TrackGeometry; label: string; factor: string }> = [
    { id: 'circle', label: 'Circle', factor: 'G=1.00' },
    { id: 'hexagon', label: 'Hexagon', factor: 'G=0.86' },
    { id: 'triangle', label: 'Triangle', factor: 'G=0.72' },
  ];

  return (
    <aside className="bg-[#0B0E17] border border-slate-800 rounded-md divide-y divide-slate-800">
      <div className="px-4 py-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Propulsion Parameters</h2>
          <p className="text-xs text-slate-400">Three-loop calibration controls</p>
        </div>
        <button
          type="button"
          onClick={() => onChange({ autoSafetyThrottle: !params.autoSafetyThrottle })}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
            params.autoSafetyThrottle
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-600'
          }`}
          aria-pressed={params.autoSafetyThrottle}
        >
          {params.autoSafetyThrottle ? (
            <ShieldCheck className="w-3.5 h-3.5" />
          ) : (
            <ShieldOff className="w-3.5 h-3.5" />
          )}
          Governor: {params.autoSafetyThrottle ? 'ON' : 'OFF'}
        </button>
      </div>

      {/* Section 1: Concept 3 — Harvester */}
      <div>
        <button
          type="button"
          onClick={() => toggle('harvester')}
          className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-slate-900/60 transition-colors"
        >
          <span className="text-xs font-semibold text-slate-200">
            01. Ambient Field &amp; Particle Harvester
          </span>
          {openSections.harvester ? (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronRight className="w-4 h-4 text-slate-400" />
          )}
        </button>
        {openSections.harvester && (
          <div className="px-4 pb-4 pt-1 space-y-3.5">
            <SliderControl
              id="scoop-radius"
              label="Scoop Radius"
              value={params.scoopRadius}
              min={5}
              max={200}
              step={1}
              unit="m"
              formatValue={(v) => v.toFixed(0)}
              onChange={(v) => onChange({ scoopRadius: v })}
            />
            <SliderControl
              id="magnetic-field"
              label="Magnetic Field Strength"
              value={params.magneticFieldStrength}
              min={0.5}
              max={22}
              step={0.1}
              unit="T"
              formatValue={(v) => v.toFixed(1)}
              onChange={(v) => onChange({ magneticFieldStrength: v })}
            />
            <SliderControl
              id="ambient-density"
              label="Ambient Proton Density"
              value={densityExp}
              min={5}
              max={9}
              step={0.05}
              unit="p/m³"
              formatValue={(exp) => Math.pow(10, exp).toExponential(2)}
              onChange={(exp) => onChange({ ambientDensity: Math.pow(10, exp) })}
            />
            <SliderControl
              id="relative-velocity"
              label="Relative Plasma Velocity"
              value={params.relativeVelocity}
              min={1000}
              max={120000}
              step={500}
              unit="km/s"
              formatValue={(v) => (v / 1000).toFixed(1)}
              onChange={(v) => onChange({ relativeVelocity: v })}
            />
            <SliderControl
              id="recycle-efficiency"
              label="Point B Waste Recycle"
              value={params.recycleEfficiency * 100}
              min={0}
              max={95}
              step={0.5}
              unit="%"
              formatValue={(v) => v.toFixed(1)}
              onChange={(v) => onChange({ recycleEfficiency: v / 100 })}
            />
          </div>
        )}
      </div>

      {/* Section 2: Concept 2 — Momentum Loops */}
      <div>
        <button
          type="button"
          onClick={() => toggle('momentum')}
          className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-slate-900/60 transition-colors"
        >
          <span className="text-xs font-semibold text-slate-200">
            02. Geometric Momentum Loops
          </span>
          {openSections.momentum ? (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronRight className="w-4 h-4 text-slate-400" />
          )}
        </button>
        {openSections.momentum && (
          <div className="px-4 pb-4 pt-1 space-y-3.5">
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-300">Track Geometry</span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#07090E] border border-slate-800 rounded">
                {geometries.map((g) => {
                  const active = params.trackGeometry === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => onChange({ trackGeometry: g.id })}
                      className={`px-2 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      <div>{g.label}</div>
                      <div className="text-[10px] font-mono text-slate-400">{g.factor}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="loop-desync" className="text-xs font-medium text-slate-300">
                  Loop Desync Offset
                </label>
                <div className="flex items-center gap-2">
                  {Math.abs(params.loopDesyncOffset) > 0.01 && (
                    <button
                      type="button"
                      onClick={() => onChange({ loopDesyncOffset: 0 })}
                      className="text-[11px] font-mono text-cyan-400 hover:text-cyan-300 underline"
                    >
                      Zero
                    </button>
                  )}
                  <span className="text-xs font-mono tabular-nums text-cyan-300">
                    {params.loopDesyncOffset >= 0 ? '+' : ''}
                    {params.loopDesyncOffset.toFixed(2)} rad/s
                  </span>
                </div>
              </div>
              <input
                id="loop-desync"
                type="range"
                min={-5}
                max={5}
                step={0.05}
                value={params.loopDesyncOffset}
                onChange={(e) => onChange({ loopDesyncOffset: parseFloat(e.target.value) })}
                className="telemetry-slider w-full h-5"
              />
              <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500">
                <span>ω₁: {output.omegaLoop1.toFixed(1)} rad/s</span>
                <span>ω₂: {output.omegaLoop2.toFixed(1)} rad/s</span>
              </div>
            </div>

            <SliderControl
              id="omega-base"
              label="Base Angular Speed"
              value={params.omegaLoopBase}
              min={20}
              max={400}
              step={2}
              unit="rad/s"
              formatValue={(v) => v.toFixed(0)}
              onChange={(v) => onChange({ omegaLoopBase: v })}
            />

            <div className="grid grid-cols-2 gap-3">
              <SliderControl
                id="loop-mass"
                label="Working Mass"
                value={params.loopMass}
                min={50}
                max={1500}
                step={10}
                unit="kg"
                formatValue={(v) => v.toFixed(0)}
                onChange={(v) => onChange({ loopMass: v })}
              />
              <SliderControl
                id="loop-radius"
                label="Loop Radius"
                value={params.loopRadius}
                min={1}
                max={10}
                step={0.1}
                unit="m"
                formatValue={(v) => v.toFixed(1)}
                onChange={(v) => onChange({ loopRadius: v })}
              />
            </div>
          </div>
        )}
      </div>

      {/* Section 3: Concept 1 — Wave Cascade & Gimbal */}
      <div>
        <button
          type="button"
          onClick={() => toggle('cascade')}
          className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-slate-900/60 transition-colors"
        >
          <span className="text-xs font-semibold text-slate-200">
            03. Resonant Wave Cascade &amp; Gimbal
          </span>
          {openSections.cascade ? (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronRight className="w-4 h-4 text-slate-400" />
          )}
        </button>
        {openSections.cascade && (
          <div className="px-4 pb-4 pt-1 space-y-3.5">
            <SliderControl
              id="return-loop-length"
              label="Return Loop Length"
              value={params.returnLoopLength}
              min={1}
              max={30}
              step={0.1}
              unit="m"
              formatValue={(v) => v.toFixed(1)}
              onChange={(v) => onChange({ returnLoopLength: v })}
            />

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="spark-freq" className="text-xs font-medium text-slate-300">
                  Spark Frequency
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onChange({ sparkFrequency: Math.round(output.naturalHarmonicHz) })
                    }
                    className="text-[11px] font-mono text-cyan-400 hover:text-cyan-300 underline"
                    title="Set Spark Frequency equal to natural harmonic frequency"
                  >
                    Match fₙ
                  </button>
                  <span className="text-xs font-mono tabular-nums text-cyan-300">
                    {params.sparkFrequency.toFixed(0)} Hz
                  </span>
                </div>
              </div>
              <input
                id="spark-freq"
                type="range"
                min={500}
                max={20000}
                step={10}
                value={params.sparkFrequency}
                onChange={(e) => onChange({ sparkFrequency: parseFloat(e.target.value) })}
                className="telemetry-slider w-full h-5"
              />
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                <span>fₙ = {output.naturalHarmonicHz.toFixed(0)} Hz</span>
                <span>Q = {output.resonanceGainQ.toFixed(1)}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-300">Harmonic Mode (n)</span>
              <div className="grid grid-cols-4 gap-1 p-1 bg-[#07090E] border border-slate-800 rounded">
                {[1, 2, 3, 4].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => onChange({ harmonicMode: n })}
                    className={`py-1.5 text-xs font-mono rounded transition-colors ${
                      params.harmonicMode === n
                        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    n={n}
                  </button>
                ))}
              </div>
            </div>

            <SliderControl
              id="point-b-cancel"
              label="Point B Phase Cancellation"
              value={params.cancellationEfficiency * 100}
              min={80}
              max={99.9}
              step={0.1}
              unit="%"
              formatValue={(v) => v.toFixed(1)}
              onChange={(v) => onChange({ cancellationEfficiency: v / 100 })}
            />

            <div className="pt-1 border-t border-slate-800/80 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-300">3D Thrust Gimbal</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChange({ gimbalPitchDeg: 0, gimbalYawDeg: 0 })}
                    className="px-2 py-1 text-[11px] font-mono rounded border border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                  >
                    0° Axial
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange({ gimbalPitchDeg: 0, gimbalYawDeg: 90 })}
                    className="px-2 py-1 text-[11px] font-mono rounded border border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                  >
                    90° Park
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <SliderControl
                  id="gimbal-pitch"
                  label="Gimbal Pitch"
                  value={params.gimbalPitchDeg}
                  min={-90}
                  max={90}
                  step={1}
                  unit="°"
                  formatValue={(v) => `${v > 0 ? '+' : ''}${v}`}
                  onChange={(v) => onChange({ gimbalPitchDeg: v })}
                />
                <SliderControl
                  id="gimbal-yaw"
                  label="Gimbal Yaw"
                  value={params.gimbalYawDeg}
                  min={-90}
                  max={90}
                  step={1}
                  unit="°"
                  formatValue={(v) => `${v > 0 ? '+' : ''}${v}`}
                  onChange={(v) => onChange({ gimbalYawDeg: v })}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Section 4: Vessel & Target Destination */}
      <div>
        <button
          type="button"
          onClick={() => toggle('mission')}
          className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-slate-900/60 transition-colors"
        >
          <span className="text-xs font-semibold text-slate-200">
            04. Vessel Mass &amp; Target Destination
          </span>
          {openSections.mission ? (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronRight className="w-4 h-4 text-slate-400" />
          )}
        </button>
        {openSections.mission && (
          <div className="px-4 pb-4 pt-1 space-y-3.5">
            <SliderControl
              id="ship-mass"
              label="Ship Dry Mass"
              value={params.shipDryMassKg}
              min={5000}
              max={250000}
              step={1000}
              unit="t"
              formatValue={(v) => (v / 1000).toFixed(0)}
              onChange={(v) => onChange({ shipDryMassKg: v })}
            />

            <div className="space-y-1.5">
              <label htmlFor="target-destination" className="block text-xs font-medium text-slate-300">
                Brachistochrone Target
              </label>
              <select
                id="target-destination"
                value={destination}
                onChange={(e) => onDestinationChange(e.target.value as DestinationId)}
                className="w-full bg-[#07090E] border border-slate-700 rounded px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
              >
                {DESTINATION_PRESETS.map((dest) => (
                  <option key={dest.id} value={dest.id}>
                    {dest.name} ({dest.distanceMeters.toExponential(2)} m)
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
