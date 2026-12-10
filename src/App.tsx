import React, { useEffect, useMemo, useState } from 'react';
import { BookmarkPlus, RotateCcw, Trash2 } from 'lucide-react';
import {
  DEFAULT_PARAMS,
  evaluatePropulsionState,
} from './engine/propulsionEngine.ts';
import type { SimulationParams } from './engine/propulsionEngine.ts';
import { formatDurationCompact } from './engine/trajectoryCalculator.ts';
import type { DestinationId } from './engine/trajectoryCalculator.ts';
import { PropulsionSchematic } from './components/PropulsionSchematic.tsx';
import { ParameterControls } from './components/ParameterControls.tsx';
import { OverloadPanel } from './components/OverloadPanel.tsx';
import { EnduranceTrajectoryPanel } from './components/EnduranceTrajectoryPanel.tsx';

interface EngineeringPreset {
  id: string;
  name: string;
  summary: string;
  params: SimulationParams;
  destination: DestinationId;
}

interface SavedTelemetryRun {
  id: string;
  label: string;
  createdAt: string;
  destination: DestinationId;
  params: SimulationParams;
  netThrustNewtons: number;
  maxUtilizationPct: number;
  shipProperSeconds: number;
}

function formatPower(watts: number): string {
  if (watts >= 1e9) return `${(watts / 1e9).toFixed(2)} GW`;
  if (watts >= 1e6) return `${(watts / 1e6).toFixed(2)} MW`;
  if (watts >= 1e3) return `${(watts / 1e3).toFixed(1)} kW`;
  return `${watts.toFixed(0)} W`;
}

export default function App() {
  const [params, setParams] = useState<SimulationParams>(() => ({ ...DEFAULT_PARAMS }));
  const [destination, setDestination] = useState<DestinationId>('mars');
  const [presets, setPresets] = useState<EngineeringPreset[]>([]);
  const [activePresetId, setActivePresetId] = useState<string>('nominal-cruise');
  const [savedRuns, setSavedRuns] = useState<SavedTelemetryRun[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const output = useMemo(() => evaluatePropulsionState(params), [params]);

  useEffect(() => {
    let active = true;
    fetch('/api/presets')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { presets?: EngineeringPreset[] } | null) => {
        if (active && data?.presets) {
          setPresets(data.presets);
        }
      })
      .catch(() => {
        // Silent fallback if backend presets unavailable
      });

    fetch('/api/runs')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { runs?: SavedTelemetryRun[] } | null) => {
        if (active && data?.runs) {
          setSavedRuns(data.runs);
        }
      })
      .catch(() => {
        // Silent fallback
      });

    return () => {
      active = false;
    };
  }, []);

  const handleParamChange = (patch: Partial<SimulationParams>) => {
    setActivePresetId('custom');
    setParams((prev) => ({ ...prev, ...patch }));
  };

  const handleSelectPreset = (presetId: string) => {
    const preset = presets.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(preset.id);
    setParams({ ...preset.params });
    setDestination(preset.destination);
  };

  const handleResetDefaults = () => {
    setActivePresetId('nominal-cruise');
    setParams({ ...DEFAULT_PARAMS });
    setDestination('mars');
  };

  const handleSaveSnapshot = async () => {
    setIsSaving(true);
    try {
      const res = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          params,
          destination,
          label: `${params.trackGeometry.charAt(0).toUpperCase() + params.trackGeometry.slice(1)} · Q=${output.resonanceGainQ.toFixed(0)}`,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { run?: SavedTelemetryRun };
        if (data.run) {
          setSavedRuns((prev) => [data.run!, ...prev].slice(0, 25));
        }
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRun = async (id: string) => {
    setSavedRuns((prev) => prev.filter((r) => r.id !== id));
    try {
      await fetch(`/api/runs/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch {
      // Ignore network error on cleanup
    }
  };

  return (
    <div className="min-h-screen bg-[#07090E] text-slate-100 flex flex-col">
      {/* 3-Zone Top Navigation Bar */}
      <header className="border-b border-slate-800 bg-[#0B0E17]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-sm sm:text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0 truncate max-w-[240px] sm:max-w-none"
          >
            3-Loop Wave Propulsion R&amp;D Simulator
          </a>

          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-400">
            <a
              href="#schematic"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Schematic
            </a>
            <a
              href="#overload"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Overload
            </a>
            <a
              href="#endurance"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Endurance
            </a>
            <a
              href="#snapshots"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Saved Runs
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleSaveSnapshot}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              {isSaving ? 'Saving...' : 'Save Snapshot'}
            </button>
          </div>
        </div>
      </header>

      {/* Workspace Preset & Telemetry Strip */}
      <div id="top" className="border-b border-slate-800/80 bg-[#07090E]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>Propellantless State-Transformation Drive</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-300">
              Capture {(output.protonCaptureRate / 1e11).toFixed(2)}×10¹¹ p/s
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-300">
              Recycled {formatPower(output.recycledPowerW)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {presets.length > 0 && (
              <select
                aria-label="Load engineering preset"
                value={activePresetId}
                onChange={(e) => handleSelectPreset(e.target.value)}
                className="bg-[#0B0E17] border border-slate-700 rounded px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
              >
                {activePresetId === 'custom' && (
                  <option value="custom">Custom Configuration</option>
                )}
                {presets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    Preset: {preset.name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-700 bg-[#0B0E17] text-slate-300 hover:text-white hover:border-slate-600 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Defaults
            </button>
          </div>
        </div>
      </div>

      {/* Main Split Console */}
      <main className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 flex-1 space-y-5">
        {/* 4-Column Primary KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-[#0B0E17] border border-slate-800 rounded-md p-3.5">
            <div className="text-xs text-slate-400">Net Unidirectional Thrust</div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-cyan-300 mt-1">
              {(output.netThrustNewtons / 1000).toFixed(2)}
              <span className="text-xs font-normal text-slate-400 ml-1.5">kN</span>
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
              Photon {output.photonThrustN.toFixed(2)} N · Plasma {(output.plasmaWaveThrustN / 1000).toFixed(2)} kN
            </div>
          </div>

          <div className="bg-[#0B0E17] border border-slate-800 rounded-md p-3.5">
            <div className="text-xs text-slate-400">Harvester &amp; Cascade Power</div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-slate-100 mt-1">
              {formatPower(output.cascadePowerW)}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
              Supply {formatPower(output.totalSupplyPowerW)} · Recycle {(params.recycleEfficiency * 100).toFixed(0)}%
            </div>
          </div>

          <div className="bg-[#0B0E17] border border-slate-800 rounded-md p-3.5">
            <div className="text-xs text-slate-400">Momentum Loop Reservoir</div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-slate-100 mt-1">
              {(output.storedKineticEnergyJ / 1e6).toFixed(2)}
              <span className="text-xs font-normal text-slate-400 ml-1.5">MJ</span>
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
              {params.trackGeometry.charAt(0).toUpperCase() + params.trackGeometry.slice(1)} (G={output.geometryFactor.toFixed(2)}) · Torque {output.gyroTorqueImbalanceNm.toFixed(0)} N·m
            </div>
          </div>

          <div className="bg-[#0B0E17] border border-slate-800 rounded-md p-3.5">
            <div className="text-xs text-slate-400">Harmonic Resonance Gain</div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-slate-100 mt-1">
              {output.resonanceGainQ.toFixed(1)}
              <span className="text-xs font-normal text-slate-400 ml-1.5">Q</span>
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
              Natural fₙ = {output.naturalHarmonicHz.toFixed(0)} Hz (Mode n={params.harmonicMode})
            </div>
          </div>
        </section>

        {/* Asymmetric Split: Left Parameter Column + Right Main Telemetry Stage */}
        <div className="grid grid-cols-1 lg:grid-cols-[356px_minmax(0,1fr)] gap-5 items-start">
          <ParameterControls
            params={params}
            output={output}
            destination={destination}
            onChange={handleParamChange}
            onDestinationChange={setDestination}
          />

          <div className="space-y-5 min-w-0">
            <div id="schematic">
              <PropulsionSchematic
                params={params}
                output={output}
                onResetGimbal={() => handleParamChange({ gimbalPitchDeg: 0, gimbalYawDeg: 0 })}
              />
            </div>

            <div id="overload">
              <OverloadPanel
                overloads={output.overloads}
                maxUtilizationPct={output.maxUtilizationPct}
                overallStatus={output.overallStatus}
                autoSafetyThrottle={params.autoSafetyThrottle}
              />
            </div>

            <div id="endurance">
              <EnduranceTrajectoryPanel
                params={params}
                output={output}
                destination={destination}
              />
            </div>

            {/* Saved Bench Telemetry Runs */}
            <section
              id="snapshots"
              className="bg-[#0B0E17] border border-slate-800 rounded-md p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    Saved R&amp;D Telemetry Snapshots
                  </h2>
                  <p className="text-xs text-slate-400">
                    Stored propulsion bench configurations for cross-run comparison
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {savedRuns.length} saved
                </span>
              </div>

              {savedRuns.length === 0 ? (
                <p className="text-xs text-slate-500 py-3">
                  No snapshots saved yet. Use &ldquo;Save Snapshot&rdquo; in the top bar to store the active parameter set.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400 font-medium">
                        <th className="py-2 pr-3">Configuration</th>
                        <th className="py-2 px-3">Destination</th>
                        <th className="py-2 px-3 text-right">Thrust</th>
                        <th className="py-2 px-3 text-right">Peak Load</th>
                        <th className="py-2 px-3 text-right">Ship Time</th>
                        <th className="py-2 pl-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                      {savedRuns.map((run) => (
                        <tr key={run.id} className="hover:bg-slate-900/40">
                          <td className="py-2 pr-3 font-sans font-medium text-slate-200 whitespace-nowrap">
                            {run.label}
                          </td>
                          <td className="py-2 px-3 font-sans text-slate-400 whitespace-nowrap">
                            {run.destination.replace('_', ' ')}
                          </td>
                          <td className="py-2 px-3 text-right text-cyan-300">
                            {(run.netThrustNewtons / 1000).toFixed(2)} kN
                          </td>
                          <td
                            className={`py-2 px-3 text-right ${
                              run.maxUtilizationPct >= 100
                                ? 'text-red-400'
                                : run.maxUtilizationPct >= 85
                                  ? 'text-amber-400'
                                  : 'text-emerald-400'
                            }`}
                          >
                            {run.maxUtilizationPct.toFixed(1)}%
                          </td>
                          <td className="py-2 px-3 text-right text-slate-300">
                            {formatDurationCompact(run.shipProperSeconds)}
                          </td>
                          <td className="py-2 pl-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setActivePresetId('custom');
                                  setParams({ ...run.params });
                                  setDestination(run.destination);
                                }}
                                className="font-sans text-xs text-cyan-400 hover:text-cyan-300 underline"
                              >
                                Load
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${run.label}`}
                                onClick={() => handleDeleteRun(run.id)}
                                className="text-slate-500 hover:text-red-400 p-1 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
