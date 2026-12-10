import React, { useEffect, useMemo, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import type { EnduranceMissionResult, EnduranceTick } from '../engine/missionRunner.ts';
import { runEnduranceMission } from '../engine/missionRunner.ts';
import type { SimulationOutput, SimulationParams } from '../engine/propulsionEngine.ts';
import {
  DESTINATION_PRESETS,
  formatDurationCompact,
  solveBrachistochroneTrajectory,
} from '../engine/trajectoryCalculator.ts';
import type { DestinationId } from '../engine/trajectoryCalculator.ts';

interface EnduranceTrajectoryPanelProps {
  params: SimulationParams;
  output: SimulationOutput;
  destination: DestinationId;
}

export const EnduranceTrajectoryPanel: React.FC<EnduranceTrajectoryPanelProps> = ({
  params,
  output,
  destination,
}) => {
  const [missionHours, setMissionHours] = useState<number>(168);
  const [missionResult, setMissionResult] = useState<EnduranceMissionResult | null>(null);
  const [visibleHour, setVisibleHour] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isLoadingServer, setIsLoadingServer] = useState<boolean>(false);
  const [hoverHour, setHoverHour] = useState<number | null>(null);

  // Instantaneous trajectory preview + post-endurance sustained trajectory
  const instantTrajectory = useMemo(
    () =>
      solveBrachistochroneTrajectory(
        output.netThrustNewtons,
        params.shipDryMassKg,
        destination
      ),
    [output.netThrustNewtons, params.shipDryMassKg, destination]
  );

  const enduranceTrajectory = useMemo(() => {
    if (!missionResult) return null;
    return solveBrachistochroneTrajectory(
      missionResult.averageThrustNewtons,
      params.shipDryMassKg,
      destination
    );
  }, [missionResult, params.shipDryMassKg, destination]);

  const activeTrajectory = enduranceTrajectory ?? instantTrajectory;

  const allDestinationComparisons = useMemo(() => {
    const thrustForCalc = missionResult
      ? missionResult.averageThrustNewtons
      : output.netThrustNewtons;
    return DESTINATION_PRESETS.map((preset) =>
      solveBrachistochroneTrajectory(thrustForCalc, params.shipDryMassKg, preset.id)
    );
  }, [missionResult, output.netThrustNewtons, params.shipDryMassKg]);

  const handleRunMission = async () => {
    setIsLoadingServer(true);
    let result: EnduranceMissionResult;

    try {
      const response = await fetch('/api/simulate/endurance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          params,
          hours: missionHours,
          destination,
        }),
      });
      if (response.ok) {
        const data = (await response.json()) as { endurance: EnduranceMissionResult };
        result = data.endurance;
      } else {
        result = runEnduranceMission(params, missionHours);
      }
    } catch {
      result = runEnduranceMission(params, missionHours);
    } finally {
      setIsLoadingServer(false);
    }

    setMissionResult(result);
    setVisibleHour(1);
    setHoverHour(null);
    setIsPlaying(true);
  };

  // Smooth hour-by-hour playback animation
  useEffect(() => {
    if (!isPlaying || !missionResult) return;

    const timer = window.setInterval(() => {
      setVisibleHour((prev) => {
        if (prev >= missionResult.totalHours) {
          setIsPlaying(false);
          return missionResult.totalHours;
        }
        return prev + 2;
      });
    }, 36);

    return () => window.clearInterval(timer);
  }, [isPlaying, missionResult]);

  const displayedTicks = useMemo(() => {
    if (!missionResult) return [];
    const cap = Math.min(visibleHour, missionResult.ticks.length);
    return missionResult.ticks.slice(0, cap);
  }, [missionResult, visibleHour]);

  const latestTick: EnduranceTick | null =
    displayedTicks.length > 0 ? displayedTicks[displayedTicks.length - 1] : null;

  const inspectedTick: EnduranceTick | null = useMemo(() => {
    if (!missionResult || displayedTicks.length === 0) return null;
    if (hoverHour !== null) {
      const found = displayedTicks.find((t) => t.hour === hoverHour);
      if (found) return found;
    }
    return latestTick;
  }, [missionResult, displayedTicks, hoverHour, latestTick]);

  // SVG Chart geometry
  const chartW = 720;
  const chartH = 220;
  const padL = 56;
  const padR = 48;
  const padT = 18;
  const padB = 28;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const maxThrust = useMemo(() => {
    if (!missionResult) return Math.max(1000, output.netThrustNewtons * 1.15);
    const peak = Math.max(missionResult.peakThrustNewtons, 100);
    return peak * 1.15;
  }, [missionResult, output.netThrustNewtons]);

  const thrustPath = useMemo(() => {
    if (displayedTicks.length === 0 || !missionResult) return '';
    return displayedTicks
      .map((t, idx) => {
        const x = padL + ((t.hour - 1) / Math.max(1, missionResult.totalHours - 1)) * plotW;
        const y = padT + plotH - (t.sustainedThrustNewtons / maxThrust) * plotH;
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [displayedTicks, missionResult, maxThrust, plotW, plotH]);

  const fatiguePath = useMemo(() => {
    if (displayedTicks.length === 0 || !missionResult) return '';
    return displayedTicks
      .map((t, idx) => {
        const x = padL + ((t.hour - 1) / Math.max(1, missionResult.totalHours - 1)) * plotW;
        const y = padT + plotH - (t.cumulativeFatiguePct / 100) * plotH;
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [displayedTicks, missionResult, plotW, plotH]);

  const handleChartMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!missionResult || displayedTicks.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * chartW;
    const norm = Math.max(0, Math.min(1, (relX - padL) / plotW));
    const targetHour = Math.round(1 + norm * (missionResult.totalHours - 1));
    const clamped = Math.min(displayedTicks.length, Math.max(1, targetHour));
    setHoverHour(clamped);
  };

  return (
    <section className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* Left 7 cols: Multi-Hour Endurance Playback */}
      <div className="xl:col-span-7 bg-[#0B0E17] border border-slate-800 rounded-md p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Multi-Hour Endurance Playback
            </h2>
            <p className="text-xs text-slate-400">
              Sustained thrust vs. cumulative nonlinear hull fatigue ({missionHours}h profile)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center p-0.5 bg-[#07090E] border border-slate-800 rounded">
              {[24, 72, 168].map((hrs) => (
                <button
                  key={hrs}
                  type="button"
                  onClick={() => setMissionHours(hrs)}
                  className={`px-2.5 py-1 text-xs font-mono rounded transition-colors ${
                    missionHours === hrs
                      ? 'bg-slate-800 text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {hrs}h
                </button>
              ))}
            </div>

            {missionResult && (
              <button
                type="button"
                onClick={() => {
                  if (visibleHour >= missionResult.totalHours) {
                    setVisibleHour(1);
                    setIsPlaying(true);
                  } else {
                    setIsPlaying((p) => !p);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    Pause
                  </>
                ) : visibleHour >= missionResult.totalHours ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5" />
                    Replay
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    Resume
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={handleRunMission}
              disabled={isLoadingServer}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              {isLoadingServer ? 'Simulating...' : 'Run Endurance Mission'}
            </button>
          </div>
        </div>

        {/* Dual-line SVG Chart */}
        <div className="bg-[#07090E] border border-slate-800/90 rounded p-3">
          {!missionResult ? (
            <div className="h-[220px] flex flex-col items-center justify-center text-center px-4">
              <p className="text-xs text-slate-300 font-medium">
                Ready to execute {missionHours}-hour endurance simulation
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md">
                Click &ldquo;Run Endurance Mission&rdquo; to evaluate hourly thermal creep, nonlinear structural fatigue, and Auto-Safety Throttle governor interventions.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                <div className="flex items-center gap-4">
                  <span className="text-cyan-400">― Sustained Thrust (kN)</span>
                  <span className="text-amber-400">--- Cumulative Fatigue (%)</span>
                </div>
                {inspectedTick && (
                  <div className="text-slate-300 flex flex-wrap items-center gap-2">
                    <span>Hour {inspectedTick.hour}/{missionResult.totalHours}</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-cyan-300">
                      {(inspectedTick.sustainedThrustNewtons / 1000).toFixed(2)} kN
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className="text-amber-300">
                      Fatigue {inspectedTick.cumulativeFatiguePct.toFixed(1)}%
                    </span>
                    <span className="text-slate-600">·</span>
                    <span>Geom: {inspectedTick.activeGeometry}</span>
                  </div>
                )}
              </div>

              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full h-[210px] overflow-visible select-none cursor-crosshair"
                onMouseMove={handleChartMouseMove}
                onMouseLeave={() => setHoverHour(null)}
              >
                {/* Horizontal gridlines */}
                {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                  const y = padT + plotH * (1 - frac);
                  const thrustLabel = ((maxThrust * frac) / 1000).toFixed(1);
                  const fatigueLabel = `${Math.round(frac * 100)}%`;
                  return (
                    <g key={frac}>
                      <line
                        x1={padL}
                        y1={y}
                        x2={padL + plotW}
                        y2={y}
                        stroke="#1E293B"
                        strokeWidth={1}
                      />
                      <text
                        x={padL - 8}
                        y={y + 3}
                        textAnchor="end"
                        fill="#64748B"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {thrustLabel}
                      </text>
                      <text
                        x={padL + plotW + 8}
                        y={y + 3}
                        textAnchor="start"
                        fill="#64748B"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {fatigueLabel}
                      </text>
                    </g>
                  );
                })}

                {/* X-axis hour ticks */}
                {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                  const x = padL + plotW * frac;
                  const hr = Math.max(1, Math.round(1 + frac * (missionResult.totalHours - 1)));
                  return (
                    <text
                      key={frac}
                      x={x}
                      y={chartH - 6}
                      textAnchor="middle"
                      fill="#64748B"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {hr}h
                    </text>
                  );
                })}

                {/* Governor intervention markers */}
                {displayedTicks
                  .filter((t) => t.governorEngaged)
                  .map((t) => {
                    const x =
                      padL +
                      ((t.hour - 1) / Math.max(1, missionResult.totalHours - 1)) * plotW;
                    return (
                      <line
                        key={`gov-${t.hour}`}
                        x1={x}
                        y1={padT}
                        x2={x}
                        y2={padT + plotH}
                        stroke="rgba(16, 185, 129, 0.28)"
                        strokeWidth={1}
                      />
                    );
                  })}

                {/* Curves */}
                {thrustPath && (
                  <path
                    d={thrustPath}
                    fill="none"
                    stroke="#06B6D4"
                    strokeWidth={2.2}
                    strokeLinejoin="round"
                  />
                )}
                {fatiguePath && (
                  <path
                    d={fatiguePath}
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth={2}
                    strokeDasharray="5 3"
                    strokeLinejoin="round"
                  />
                )}

                {/* Hover Crosshair */}
                {inspectedTick && (
                  <g>
                    {(() => {
                      const cx =
                        padL +
                        ((inspectedTick.hour - 1) /
                          Math.max(1, missionResult.totalHours - 1)) *
                          plotW;
                      const cyThrust =
                        padT +
                        plotH -
                        (inspectedTick.sustainedThrustNewtons / maxThrust) * plotH;
                      const cyFatigue =
                        padT + plotH - (inspectedTick.cumulativeFatiguePct / 100) * plotH;
                      return (
                        <>
                          <line
                            x1={cx}
                            y1={padT}
                            x2={cx}
                            y2={padT + plotH}
                            stroke="#475569"
                            strokeWidth={1}
                            strokeDasharray="3 3"
                          />
                          <circle cx={cx} cy={cyThrust} r={4} fill="#06B6D4" />
                          <circle cx={cx} cy={cyFatigue} r={4} fill="#F59E0B" />
                        </>
                      );
                    })()}
                  </g>
                )}
              </svg>

              {/* Hour scrubber + Summary bar */}
              <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-1 min-w-[180px]">
                  <span className="text-[11px] font-mono text-slate-400">Scrub:</span>
                  <input
                    type="range"
                    min={1}
                    max={missionResult.totalHours}
                    value={Math.min(visibleHour, missionResult.totalHours)}
                    onChange={(e) => {
                      setIsPlaying(false);
                      setVisibleHour(parseInt(e.target.value, 10));
                    }}
                    className="telemetry-slider flex-1 h-4"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
                  <span className="text-slate-400">
                    Avg Thrust:{' '}
                    <strong className="text-slate-100">
                      {(missionResult.averageThrustNewtons / 1000).toFixed(2)} kN
                    </strong>
                  </span>
                  <span className="text-slate-700">·</span>
                  <span className="text-slate-400">
                    Hull Integrity:{' '}
                    <strong
                      className={
                        missionResult.finalHullIntegrityPct <= 25
                          ? 'text-red-400'
                          : missionResult.finalHullIntegrityPct <= 70
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                      }
                    >
                      {missionResult.finalHullIntegrityPct.toFixed(1)}%
                    </strong>
                  </span>
                  <span className="text-slate-700">·</span>
                  <span className="text-slate-400">
                    Governor Actions:{' '}
                    <strong className="text-emerald-300">
                      {missionResult.governorInterventionCount}
                    </strong>
                  </span>
                </div>
              </div>

              {inspectedTick && inspectedTick.interventions.length > 0 && (
                <div className="text-[11px] font-mono text-emerald-300 bg-emerald-950/25 border border-emerald-500/30 rounded px-2.5 py-1.5">
                  Hour {inspectedTick.hour} Governor: {inspectedTick.interventions.join(' · ')}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right 5 cols: Relativistic Brachistochrone Trajectory Solver */}
      <div className="xl:col-span-5 bg-[#0B0E17] border border-slate-800 rounded-md p-4 flex flex-col justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-100">
              Relativistic Brachistochrone Trajectory
            </h2>
            <span className="text-[11px] font-mono text-slate-400">
              {missionResult ? 'Endurance Avg Thrust' : 'Instantaneous Thrust'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Continuous flip-and-burn transfer to {activeTrajectory.destination.name} ({activeTrajectory.destination.distanceMeters.toExponential(2)} m)
          </p>
        </div>

        {/* Highlighted Selected Destination Metrics */}
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-[#07090E] border border-slate-800 rounded p-3">
            <div className="text-[11px] text-slate-400">Shipboard Proper Time</div>
            <div className="text-xl font-mono font-semibold tabular-nums text-cyan-300 mt-1">
              {formatDurationCompact(activeTrajectory.shipProperSeconds)}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
              τ/t = {activeTrajectory.timeDilationRatio.toFixed(4)}
            </div>
          </div>

          <div className="bg-[#07090E] border border-slate-800 rounded p-3">
            <div className="text-[11px] text-slate-400">Earth Observer Time</div>
            <div className="text-xl font-mono font-semibold tabular-nums text-slate-100 mt-1">
              {formatDurationCompact(activeTrajectory.earthObserverSeconds)}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
              γ<sub>mid</sub> = {activeTrajectory.lorentzGammaMidpoint.toFixed(4)}
            </div>
          </div>

          <div className="bg-[#07090E] border border-slate-800 rounded p-3">
            <div className="text-[11px] text-slate-400">Midpoint Flip Velocity</div>
            <div className="text-lg font-mono font-semibold tabular-nums text-slate-100 mt-1">
              {activeTrajectory.midpointVelocityPctC.toFixed(2)}% c
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
              {activeTrajectory.midpointVelocityKms.toFixed(0)} km/s
            </div>
          </div>

          <div className="bg-[#07090E] border border-slate-800 rounded p-3">
            <div className="text-[11px] text-slate-400">Continuous Acceleration</div>
            <div className="text-lg font-mono font-semibold tabular-nums text-slate-100 mt-1">
              {activeTrajectory.accelerationMS2.toFixed(3)} m/s²
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
              {activeTrajectory.accelerationG.toFixed(4)} g ({(params.shipDryMassKg / 1000).toFixed(0)} t hull)
            </div>
          </div>
        </div>

        {/* All-Destination Comparison Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 font-medium">
                <th className="py-1.5 pr-2">Target</th>
                <th className="py-1.5 px-2 text-right">Flip %c</th>
                <th className="py-1.5 px-2 text-right">Earth Time</th>
                <th className="py-1.5 pl-2 text-right">Ship Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
              {allDestinationComparisons.map((sol) => {
                const isSelected = sol.destination.id === destination;
                return (
                  <tr
                    key={sol.destination.id}
                    className={isSelected ? 'bg-cyan-500/10 text-cyan-200' : 'text-slate-300'}
                  >
                    <td className="py-1.5 pr-2 font-sans font-medium whitespace-nowrap">
                      {sol.destination.name}
                    </td>
                    <td className="py-1.5 px-2 text-right">
                      {sol.midpointVelocityPctC.toFixed(2)}%
                    </td>
                    <td className="py-1.5 px-2 text-right whitespace-nowrap">
                      {formatDurationCompact(sol.earthObserverSeconds)}
                    </td>
                    <td className="py-1.5 pl-2 text-right whitespace-nowrap">
                      {formatDurationCompact(sol.shipProperSeconds)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
