export type TrackGeometry = 'circle' | 'hexagon' | 'triangle';

export interface SimulationParams {
  // Concept 3 — Ambient Field & Particle Harvester (Supply)
  scoopRadius: number; // meters (5..200)
  ambientDensity: number; // protons / m^3 (1e5..1e9)
  relativeVelocity: number; // m/s (1000..120000)
  magneticFieldStrength: number; // Tesla (0.5..22)
  recycleEfficiency: number; // 0.0..0.95

  // Concept 2 — Geometric Momentum Loops (Reservoir & Stability)
  loopMass: number; // kg (50..1500)
  omegaLoopBase: number; // rad/s (20..400)
  loopDesyncOffset: number; // rad/s (-5.0..+5.0)
  loopRadius: number; // meters (1.0..10.0)
  trackGeometry: TrackGeometry;

  // Concept 1 — Resonant Wave Cascade & Gimbaled Exhaust (Thrust)
  sparkFrequency: number; // Hz (500..20000)
  returnLoopLength: number; // meters (1.0..30.0)
  harmonicMode: number; // 1..4
  cancellationEfficiency: number; // 0.80..0.999
  gimbalPitchDeg: number; // -90..+90
  gimbalYawDeg: number; // -90..+90

  // Spacecraft & Safety Governor
  shipDryMassKg: number; // kg (5000..500000)
  autoSafetyThrottle: boolean;
}

export type OverloadSeverity = 'nominal' | 'warning' | 'critical';

export interface OverloadMetric {
  id: 'thermal' | 'structural' | 'magnetic' | 'harmonic' | 'gyroscopic';
  label: string;
  value: number;
  limit: number;
  unit: string;
  utilizationPct: number;
  severity: OverloadSeverity;
  detail: string;
}

export interface ThrustVector3D {
  axialNewtons: number;
  lateralNewtons: number;
  verticalNewtons: number;
  totalNewtons: number;
  lateralFraction: number;
  isParallelParking: boolean;
}

export interface SimulationOutput {
  // Concept 3 Outputs
  scoopAreaM2: number;
  protonCaptureRate: number;
  protonMassFluxKgS: number;
  harvestedKineticPowerW: number;
  inducedHarvesterPowerW: number;
  recycledPowerW: number;
  totalSupplyPowerW: number;

  // Concept 2 Outputs
  geometryFactor: number;
  cornerShockFactor: number;
  omegaLoop1: number;
  omegaLoop2: number;
  momentOfInertiaKgM2: number;
  storedKineticEnergyJ: number;
  gyroTorqueImbalanceNm: number;

  // Concept 1 Outputs
  naturalHarmonicHz: number;
  resonanceGainQ: number;
  cascadePowerW: number;
  photonThrustN: number;
  plasmaWaveThrustN: number;
  netThrustNewtons: number;
  accelerationMS2: number;
  thrustVector: ThrustVector3D;

  // 5-Phase Overload Outputs
  coreTemperatureK: number;
  plateStressMPa: number;
  peakMagneticFieldT: number;
  overloads: OverloadMetric[];
  maxUtilizationPct: number;
  overallStatus: OverloadSeverity;
}

export const PROTON_MASS_KG = 1.6726e-27;
export const SPEED_OF_LIGHT = 299_792_458;
export const WAVE_PROPAGATION_SPEED = 34_000;

export const OVERLOAD_LIMITS = {
  thermalK: 3000,
  structuralMPa: 900,
  magneticT: 22,
  harmonicQ: 130,
  gyroTorqueNm: 5000,
} as const;

export const GEOMETRY_FACTORS: Record<TrackGeometry, number> = {
  circle: 1.0,
  hexagon: 0.86,
  triangle: 0.72,
};

export const DEFAULT_PARAMS: SimulationParams = {
  scoopRadius: 45,
  ambientDensity: 5e6,
  relativeVelocity: 28000,
  magneticFieldStrength: 9.5,
  recycleEfficiency: 0.82,
  loopMass: 320,
  omegaLoopBase: 180,
  loopDesyncOffset: 0.4,
  loopRadius: 3.5,
  trackGeometry: 'circle',
  sparkFrequency: 4100,
  returnLoopLength: 4.0,
  harmonicMode: 1,
  cancellationEfficiency: 0.965,
  gimbalPitchDeg: 0,
  gimbalYawDeg: 0,
  shipDryMassKg: 25000,
  autoSafetyThrottle: false,
};

export function classifySeverity(pct: number): OverloadSeverity {
  if (pct >= 100) return 'critical';
  if (pct >= 85) return 'warning';
  return 'nominal';
}

export function evaluatePropulsionState(params: SimulationParams): SimulationOutput {
  const scoopRadius = Math.max(1, params.scoopRadius);
  const ambientDensity = Math.max(1e3, params.ambientDensity);
  const relativeVelocity = Math.max(100, params.relativeVelocity);
  const magneticField = Math.max(0.1, params.magneticFieldStrength);
  const recycleEff = Math.min(0.95, Math.max(0, params.recycleEfficiency));

  const loopMass = Math.max(10, params.loopMass);
  const loopRadius = Math.max(0.5, params.loopRadius);
  const omegaLoop1 = Math.max(1, params.omegaLoopBase + params.loopDesyncOffset / 2);
  const omegaLoop2 = Math.max(1, params.omegaLoopBase - params.loopDesyncOffset / 2);

  const G = GEOMETRY_FACTORS[params.trackGeometry];
  const cornerShockFactor = 1 - G;

  const returnLoopLength = Math.max(0.5, params.returnLoopLength);
  const harmonicMode = Math.max(1, Math.round(params.harmonicMode));
  const sparkFrequency = Math.max(50, params.sparkFrequency);
  const cancelEff = Math.min(0.999, Math.max(0.8, params.cancellationEfficiency));
  const shipMass = Math.max(500, params.shipDryMassKg);

  // --- Concept 3: Ambient Field & Particle Harvester ---
  const scoopAreaM2 = Math.PI * scoopRadius * scoopRadius;
  const protonCaptureRate = ambientDensity * scoopAreaM2 * relativeVelocity;
  const protonMassFluxKgS = protonCaptureRate * PROTON_MASS_KG;
  const harvestedKineticPowerW = 0.5 * protonMassFluxKgS * relativeVelocity * relativeVelocity;

  // MHD inductive field power across magnetic scoop throat
  const mhdCouplingConst = 2.0e-7;
  const densityCoupling = Math.pow(ambientDensity / 5e6, 0.35);
  const inducedHarvesterPowerW =
    mhdCouplingConst * Math.pow(magneticField * relativeVelocity * scoopRadius, 2) * densityCoupling;

  // --- Concept 2: Geometric Momentum Loops ---
  const momentOfInertiaKgM2 = 0.5 * loopMass * loopRadius * loopRadius;
  const storedKineticEnergyJ =
    0.5 * momentOfInertiaKgM2 * (omegaLoop1 * omegaLoop1 + omegaLoop2 * omegaLoop2) * G;
  const gyroTorqueImbalanceNm = Math.abs(momentOfInertiaKgM2 * (omegaLoop1 - omegaLoop2));

  // --- Concept 1: Resonant Wave Cascade ---
  const naturalHarmonicHz = (harmonicMode * WAVE_PROPAGATION_SPEED) / (2 * returnLoopLength);
  const detuningRatio = (sparkFrequency - naturalHarmonicHz) / naturalHarmonicHz;
  const dampingWidth = 0.045;
  const peakQ = 150 * (0.7 + 0.3 * G);
  const resonanceGainQ = 1 + (peakQ - 1) / (1 + Math.pow(detuningRatio / dampingWidth, 2));

  const reservoirBoost = Math.pow(1 + storedKineticEnergyJ / 5e7, 0.25);
  const cascadeMultiplier = (1 + 0.08 * resonanceGainQ) * G * reservoirBoost;

  // Self-consistent closed-loop energy recycling from Point B waste stream
  const wasteFraction = 1 - cancelEff * 0.85;
  const baseHarvestPowerW = harvestedKineticPowerW + inducedHarvesterPowerW;
  // Geometric series closed-loop gain capped cleanly for physical stability
  const feedbackGain = Math.min(0.82, Math.max(0, wasteFraction * recycleEff * 1.15));
  const totalSupplyPowerW = baseHarvestPowerW / (1 - feedbackGain);
  const recycledPowerW = totalSupplyPowerW - baseHarvestPowerW;

  const cascadePowerW = totalSupplyPowerW * cascadeMultiplier;

  // Active phase cancellation at Point B prevents backward reflection
  const directionalAsymmetry = 2 * cancelEff - 1;
  const photonThrustN = (cascadePowerW * directionalAsymmetry) / SPEED_OF_LIGHT;
  const plasmaWaveThrustN =
    (cascadePowerW * cancelEff * directionalAsymmetry) / WAVE_PROPAGATION_SPEED;
  const netThrustNewtons = Math.max(0, photonThrustN + plasmaWaveThrustN);
  const accelerationMS2 = netThrustNewtons / shipMass;

  // 3D Gimbal Decomposition
  const pitchRad = (params.gimbalPitchDeg * Math.PI) / 180;
  const yawRad = (params.gimbalYawDeg * Math.PI) / 180;
  const axialNewtons = netThrustNewtons * Math.cos(pitchRad) * Math.cos(yawRad);
  const lateralNewtons = netThrustNewtons * Math.cos(pitchRad) * Math.sin(yawRad);
  const verticalNewtons = netThrustNewtons * Math.sin(pitchRad);

  const lateralMag = Math.hypot(lateralNewtons, verticalNewtons);
  const lateralFraction = netThrustNewtons > 0 ? lateralMag / netThrustNewtons : 0;
  const isParallelParking = lateralFraction >= 0.85 && netThrustNewtons > 0;

  // --- 5-Phase Overload & Failure System ---
  // 1. Thermal Core Load (vs. 3000 K limit)
  const uncanceledWaveHeatW = cascadePowerW * (1 - cancelEff);
  const unrecycledWasteHeatW = cascadePowerW * wasteFraction * (1 - recycleEff);
  const cornerFrictionHeatW = storedKineticEnergyJ * cornerShockFactor * 0.08;
  const totalThermalHeatW = uncanceledWaveHeatW + unrecycledWasteHeatW + cornerFrictionHeatW;
  const radiativeConductance = 4.31e-6; // epsilon * sigma * A_rad (W/K^4)
  const coreTemperatureK = Math.pow(
    Math.pow(280, 4) + totalThermalHeatW / radiativeConductance,
    0.25
  );
  const thermalPct = (coreTemperatureK / OVERLOAD_LIMITS.thermalK) * 100;

  // 2. Structural Plate Fatigue (vs. 900 MPa limit)
  const wavePressureMPa = (cascadePowerW / 1e6) * 0.32 * (1 + 2.6 * cornerShockFactor);
  const peakTangentialV = Math.max(omegaLoop1, omegaLoop2) * loopRadius;
  const hoopStressMPa = (loopMass * peakTangentialV * peakTangentialV) / (1e6 * 0.48);
  const plateStressMPa = wavePressureMPa + hoopStressMPa * (1 + 1.45 * cornerShockFactor);
  const structuralPct = (plateStressMPa / OVERLOAD_LIMITS.structuralMPa) * 100;

  // 3. Magnetic Coil Quench (vs. 22 Tesla limit)
  const cascadeSurgeT =
    0.018 * resonanceGainQ * Math.sqrt(magneticField) * (1.35 - 0.35 * cancelEff);
  const peakMagneticFieldT = magneticField + cascadeSurgeT;
  const magneticPct = (peakMagneticFieldT / OVERLOAD_LIMITS.magneticT) * 100;

  // 4. Harmonic Runaway (vs. 130 max stability threshold)
  const harmonicPct = (resonanceGainQ / OVERLOAD_LIMITS.harmonicQ) * 100;

  // 5. Gyroscopic Torque Desync (vs. 5000 N·m limit)
  const gyroPct = (gyroTorqueImbalanceNm / OVERLOAD_LIMITS.gyroTorqueNm) * 100;

  const overloads: OverloadMetric[] = [
    {
      id: 'thermal',
      label: 'Thermal Core Load',
      value: coreTemperatureK,
      limit: OVERLOAD_LIMITS.thermalK,
      unit: 'K',
      utilizationPct: thermalPct,
      severity: classifySeverity(thermalPct),
      detail: 'Trapped wave & unrecycled waste heat vs. 3000 K core limit',
    },
    {
      id: 'structural',
      label: 'Structural Plate Fatigue',
      value: plateStressMPa,
      limit: OVERLOAD_LIMITS.structuralMPa,
      unit: 'MPa',
      utilizationPct: structuralPct,
      severity: classifySeverity(structuralPct),
      detail: `Wave pressure + ${(cornerShockFactor * 100).toFixed(0)}% corner shock vs. 900 MPa`,
    },
    {
      id: 'magnetic',
      label: 'Magnetic Coil Quench',
      value: peakMagneticFieldT,
      limit: OVERLOAD_LIMITS.magneticT,
      unit: 'T',
      utilizationPct: magneticPct,
      severity: classifySeverity(magneticPct),
      detail: 'Scoop field + inductive cascade surge vs. 22 T quench ceiling',
    },
    {
      id: 'harmonic',
      label: 'Harmonic Runaway',
      value: resonanceGainQ,
      limit: OVERLOAD_LIMITS.harmonicQ,
      unit: 'Q',
      utilizationPct: harmonicPct,
      severity: classifySeverity(harmonicPct),
      detail: `Resonance gain vs. 130 stability ceiling (fₙ = ${naturalHarmonicHz.toFixed(0)} Hz)`,
    },
    {
      id: 'gyroscopic',
      label: 'Gyroscopic Torque Desync',
      value: gyroTorqueImbalanceNm,
      limit: OVERLOAD_LIMITS.gyroTorqueNm,
      unit: 'N·m',
      utilizationPct: gyroPct,
      severity: classifySeverity(gyroPct),
      detail: 'Counter-rotation torque imbalance |I·(ω₁ − ω₂)| vs. 5000 N·m',
    },
  ];

  const maxUtilizationPct = Math.max(...overloads.map((o) => o.utilizationPct));
  const overallStatus = classifySeverity(maxUtilizationPct);

  return {
    scoopAreaM2,
    protonCaptureRate,
    protonMassFluxKgS,
    harvestedKineticPowerW,
    inducedHarvesterPowerW,
    recycledPowerW,
    totalSupplyPowerW,
    geometryFactor: G,
    cornerShockFactor,
    omegaLoop1,
    omegaLoop2,
    momentOfInertiaKgM2,
    storedKineticEnergyJ,
    gyroTorqueImbalanceNm,
    naturalHarmonicHz,
    resonanceGainQ,
    cascadePowerW,
    photonThrustN,
    plasmaWaveThrustN,
    netThrustNewtons,
    accelerationMS2,
    thrustVector: {
      axialNewtons,
      lateralNewtons,
      verticalNewtons,
      totalNewtons: netThrustNewtons,
      lateralFraction,
      isParallelParking,
    },
    coreTemperatureK,
    plateStressMPa,
    peakMagneticFieldT,
    overloads,
    maxUtilizationPct,
    overallStatus,
  };
}
