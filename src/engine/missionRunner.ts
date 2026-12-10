import { evaluatePropulsionState } from './propulsionEngine.ts';
import type { SimulationParams, TrackGeometry } from './propulsionEngine.ts';

export interface EnduranceTick {
  hour: number;
  sustainedThrustNewtons: number;
  cumulativeFatiguePct: number;
  hourlyFatigueDelta: number;
  coreTemperatureK: number;
  resonanceGainQ: number;
  maxOverloadPct: number;
  activeGeometry: TrackGeometry;
  governorEngaged: boolean;
  interventions: string[];
  hullIntegrityPct: number;
}

export interface EnduranceMissionResult {
  totalHours: number;
  ticks: EnduranceTick[];
  finalParams: SimulationParams;
  averageThrustNewtons: number;
  peakThrustNewtons: number;
  finalCumulativeFatiguePct: number;
  finalHullIntegrityPct: number;
  governorInterventionCount: number;
  missionOutcome: 'nominal' | 'degraded' | 'failed';
}

export function runEnduranceMission(
  initialParams: SimulationParams,
  totalHours = 168
): EnduranceMissionResult {
  const clampedHours = Math.max(1, Math.min(168, Math.round(totalHours)));
  let workingParams: SimulationParams = { ...initialParams };
  let cumulativeFatiguePct = 0;
  let hullFailed = false;
  let governorInterventionCount = 0;

  const ticks: EnduranceTick[] = [];

  for (let hour = 1; hour <= clampedHours; hour++) {
    let state = evaluatePropulsionState(workingParams);
    const interventions: string[] = [];
    let governorEngaged = false;

    // Auto-Safety Throttle Governor when any domain >= 85%
    if (workingParams.autoSafetyThrottle && state.maxUtilizationPct >= 85 && !hullFailed) {
      governorEngaged = true;

      const harmonic = state.overloads.find((o) => o.id === 'harmonic');
      if (harmonic && harmonic.utilizationPct >= 85) {
        // Detune returnLoopLength slightly away from exact harmonic resonance
        const fn = state.naturalHarmonicHz;
        const shiftDir = workingParams.sparkFrequency >= fn ? -1 : 1;
        workingParams = {
          ...workingParams,
          returnLoopLength: Math.max(
            0.8,
            Math.min(30, Number((workingParams.returnLoopLength + shiftDir * 0.28).toFixed(2)))
          ),
        };
        interventions.push('Detuned return loop length');
      }

      const gyro = state.overloads.find((o) => o.id === 'gyroscopic');
      if (gyro && gyro.utilizationPct >= 85) {
        workingParams = {
          ...workingParams,
          loopDesyncOffset: Number((workingParams.loopDesyncOffset * 0.55).toFixed(3)),
        };
        interventions.push('Balanced counter-rotating ω₁/ω₂');
      }

      const structural = state.overloads.find((o) => o.id === 'structural');
      if (structural && structural.utilizationPct >= 85) {
        if (workingParams.trackGeometry !== 'circle') {
          const nextGeom: TrackGeometry =
            workingParams.trackGeometry === 'triangle' ? 'hexagon' : 'circle';
          workingParams = {
            ...workingParams,
            trackGeometry: nextGeom,
          };
          interventions.push(`Morphed track geometry to ${nextGeom}`);
        } else {
          workingParams = {
            ...workingParams,
            omegaLoopBase: Math.max(40, Number((workingParams.omegaLoopBase * 0.92).toFixed(1))),
          };
          interventions.push('Reduced loop angular velocity');
        }
      }

      const magnetic = state.overloads.find((o) => o.id === 'magnetic');
      if (magnetic && magnetic.utilizationPct >= 85) {
        workingParams = {
          ...workingParams,
          magneticFieldStrength: Math.max(
            1.5,
            Number((workingParams.magneticFieldStrength * 0.88).toFixed(2))
          ),
        };
        interventions.push('Reduced scoop magnetic field');
      }

      const thermal = state.overloads.find((o) => o.id === 'thermal');
      if (thermal && thermal.utilizationPct >= 85) {
        if (workingParams.recycleEfficiency < 0.94) {
          workingParams = {
            ...workingParams,
            recycleEfficiency: Math.min(0.95, Number((workingParams.recycleEfficiency + 0.03).toFixed(3))),
          };
          interventions.push('Boosted Point B waste recycling');
        } else {
          workingParams = {
            ...workingParams,
            magneticFieldStrength: Math.max(
              1.5,
              Number((workingParams.magneticFieldStrength * 0.9).toFixed(2))
            ),
          };
          interventions.push('Throttled harvester intake power');
        }
      }

      if (interventions.length > 0) {
        governorInterventionCount += 1;
        state = evaluatePropulsionState(workingParams);
      }
    }

    // Nonlinear structural fatigue accumulation:
    // (stressRatio^3) * 0.45 * thermalFactor
    const dominantStressPct = Math.max(
      state.overloads.find((o) => o.id === 'structural')?.utilizationPct ?? 0,
      state.maxUtilizationPct * 0.88
    );
    const stressRatio = dominantStressPct / 100;
    const thermalFactor = Math.max(0.5, state.coreTemperatureK / 1500);
    const hourlyFatigueDelta = Math.pow(stressRatio, 3) * 0.45 * thermalFactor;

    cumulativeFatiguePct = Math.min(100, cumulativeFatiguePct + hourlyFatigueDelta);

    // Check catastrophic failure or fatigue exhaustion
    if (cumulativeFatiguePct >= 100 || state.maxUtilizationPct >= 135) {
      hullFailed = true;
    }

    const hullIntegrityPct = hullFailed ? 0 : Math.max(0, 100 - cumulativeFatiguePct);
    const fatigueEfficiency = hullFailed
      ? 0
      : Math.max(0.25, 1 - Math.pow(cumulativeFatiguePct / 100, 1.8) * 0.45);

    const sustainedThrustNewtons = state.netThrustNewtons * fatigueEfficiency;

    ticks.push({
      hour,
      sustainedThrustNewtons,
      cumulativeFatiguePct,
      hourlyFatigueDelta,
      coreTemperatureK: state.coreTemperatureK,
      resonanceGainQ: state.resonanceGainQ,
      maxOverloadPct: state.maxUtilizationPct,
      activeGeometry: workingParams.trackGeometry,
      governorEngaged,
      interventions,
      hullIntegrityPct,
    });
  }

  const totalThrust = ticks.reduce((sum, t) => sum + t.sustainedThrustNewtons, 0);
  const averageThrustNewtons = ticks.length > 0 ? totalThrust / ticks.length : 0;
  const peakThrustNewtons = ticks.reduce(
    (max, t) => Math.max(max, t.sustainedThrustNewtons),
    0
  );
  const finalHullIntegrityPct = ticks[ticks.length - 1]?.hullIntegrityPct ?? 100;

  let missionOutcome: 'nominal' | 'degraded' | 'failed' = 'nominal';
  if (hullFailed || finalHullIntegrityPct <= 0) {
    missionOutcome = 'failed';
  } else if (cumulativeFatiguePct >= 35 || governorInterventionCount > 0) {
    missionOutcome = 'degraded';
  }

  return {
    totalHours: clampedHours,
    ticks,
    finalParams: workingParams,
    averageThrustNewtons,
    peakThrustNewtons,
    finalCumulativeFatiguePct: cumulativeFatiguePct,
    finalHullIntegrityPct,
    governorInterventionCount,
    missionOutcome,
  };
}
