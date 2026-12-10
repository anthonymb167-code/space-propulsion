import {
  PropulsionInputs,
  SimulationOutput,
  stepPropulsionSimulation,
} from './propulsionEngine';

export interface MissionStepLog {
  hour: number;
  netThrustN: number;
  resonanceGainQ: number;
  cumulativeFatiguePct: number;
  autoThrottleEngaged: boolean;
  throttleActions: string[];
  peakOverloadDomain: string;
  peakOverloadPct: number;
  utilization: {
    thermalPct: number;
    structuralStressPct: number;
    magneticCoilPct: number;
    harmonicRunawayPct: number;
    gyroTorquePct: number;
  };
  status: 'NOMINAL' | 'THROTTLED' | 'HULL_FAILURE';
}

export function runEnduranceMission(
  initialConfig: PropulsionInputs,
  missionHours: number = 96,
  autoSafetyThrottle: boolean = true
): MissionStepLog[] {
  const logs: MissionStepLog[] = [];
  const currentConfig: PropulsionInputs = JSON.parse(JSON.stringify(initialConfig));
  let cumulativeFatiguePct = 0;

  for (let hour = 1; hour <= missionHours; hour++) {
    let result: SimulationOutput = stepPropulsionSimulation(currentConfig, 3600);
    const throttleActions: string[] = [];
    let autoThrottleEngaged = false;

    const u = result.overloads.utilization;
    const domains = [
      { name: 'Thermal Load', pct: u.thermalPct },
      { name: 'Structural Stress', pct: u.structuralStressPct },
      { name: 'Magnetic Quench', pct: u.magneticCoilPct },
      { name: 'Harmonic Runaway', pct: u.harmonicRunawayPct },
      { name: 'Gyro Desync', pct: u.gyroTorquePct },
    ];

    domains.sort((a, b) => b.pct - a.pct);
    const highest = domains[0];

    // Automated Safety Governor engages at >= 85% threshold
    if (autoSafetyThrottle && highest.pct >= 85) {
      autoThrottleEngaged = true;

      if (u.harmonicRunawayPct >= 85 || u.magneticCoilPct >= 85) {
        currentConfig.returnLoopLength += 0.08;
        throttleActions.push('Detuned returnLoopLength (+0.08m) to damp Q-gain');
      }

      if (u.thermalPct >= 85) {
        currentConfig.cancellationEfficiency = Math.min(
          0.999,
          currentConfig.cancellationEfficiency + 0.01
        );
        currentConfig.magneticFieldStrength *= 0.92;
        throttleActions.push('Reduced scoop field (-8%) & boosted Point B cancellation');
      }

      if (u.gyroTorquePct >= 85) {
        const avgOmega = (currentConfig.omegaLoop1 + currentConfig.omegaLoop2) / 2;
        currentConfig.omegaLoop1 = avgOmega;
        currentConfig.omegaLoop2 = avgOmega;
        throttleActions.push('Synchronized counter-rotating loops (Δω = 0)');
      }

      if (u.structuralStressPct >= 85 && currentConfig.trackGeometry !== 'circle') {
        currentConfig.trackGeometry = 'circle';
        throttleActions.push('Morphed track geometry to circle to eliminate vertex shock');
      }

      // Re-evaluate step after governor adjustments
      result = stepPropulsionSimulation(currentConfig, 3600);
    }

    // Nonlinear cumulative metal fatigue (Miner's Rule approximation)
    const stressRatio = result.overloads.utilization.structuralStressPct / 100;
    const thermalFactor = Math.max(1, result.overloads.utilization.thermalPct / 75);
    const hourlyDamagePct = Math.pow(stressRatio, 3) * 0.45 * thermalFactor;
    cumulativeFatiguePct = Math.min(100, cumulativeFatiguePct + hourlyDamagePct);

    const updatedU = result.overloads.utilization;
    const updatedPeak = Math.max(
      updatedU.thermalPct,
      updatedU.structuralStressPct,
      updatedU.magneticCoilPct,
      updatedU.harmonicRunawayPct,
      updatedU.gyroTorquePct
    );

    let status: MissionStepLog['status'] = 'NOMINAL';
    if (cumulativeFatiguePct >= 100 || result.overloads.isCriticalFailure) {
      status = 'HULL_FAILURE';
    } else if (autoThrottleEngaged) {
      status = 'THROTTLED';
    }

    logs.push({
      hour,
      netThrustN: Number(result.netThrustNewtons.toFixed(4)),
      resonanceGainQ: Number(result.resonanceGainQ.toFixed(2)),
      cumulativeFatiguePct: Number(cumulativeFatiguePct.toFixed(2)),
      autoThrottleEngaged,
      throttleActions,
      peakOverloadDomain: highest.name,
      peakOverloadPct: Number(updatedPeak.toFixed(1)),
      utilization: updatedU,
      status,
    });

    if (status === 'HULL_FAILURE') {
      break;
    }
  }

  return logs;
}
