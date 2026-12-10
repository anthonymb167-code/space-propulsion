import { calculateContinuousTrajectory } from './trajectoryCalculator';

export interface PropulsionBenchmark {
  systemName: string;
  category: string;
  thrustNewtons: number;
  specificImpulseSec: number;
  propellantRequiredKg: number;
  maxContinuousBurnHours: number;
  marsTransitDays: number;
  alphaCentauriYears: number | string;
  keyAdvantage: string;
  keyLimitation: string;
}

export function generatePropulsionBenchmarks(
  yourDriveThrustN: number,
  shipDryMassKg: number = 12000,
  marsDistanceMeters: number = 5.46e10,
  alphaCentauriMeters: number = 4.13e16
): PropulsionBenchmark[] {
  // 1. Your 3-Loop Wave Propulsion System
  const yourMars = calculateContinuousTrajectory({
    shipDryMassKg,
    continuousThrustN: yourDriveThrustN,
    distanceMeters: marsDistanceMeters,
  });

  const yourAlpha = calculateContinuousTrajectory({
    shipDryMassKg,
    continuousThrustN: yourDriveThrustN,
    distanceMeters: alphaCentauriMeters,
  });

  // 2. Modern Methalox Chemical Engine (High thrust, burns out in minutes)
  const chemThrustN = 2200000; // 2.2 MN
  const chemIsp = 350;
  const chemPropellantKg = 180000; // 180 tons of fuel for a Mars transfer

  // 3. Modern Hall-Effect Ion Thruster (High efficiency, tiny thrust, needs Xenon fuel)
  const ionThrustN = 5.4; // 5.4 N (high-power cluster)
  const ionIsp = 3000;
  const ionPropellantKg = 4500;
  const ionMars = calculateContinuousTrajectory({
    shipDryMassKg: shipDryMassKg + ionPropellantKg,
    continuousThrustN: ionThrustN,
    distanceMeters: marsDistanceMeters,
  });

  return [
    {
      systemName: '3-Loop Wave Cascade Drive (Your Design)',
      category: 'Propellantless State-Transformation',
      thrustNewtons: Number(yourDriveThrustN.toFixed(2)),
      specificImpulseSec: Infinity,
      propellantRequiredKg: 0,
      maxContinuousBurnHours: Infinity,
      marsTransitDays: yourMars.earthTravelDays,
      alphaCentauriYears: yourAlpha.shipProperYears,
      keyAdvantage: 'Zero onboard fuel tanks; harvests ambient space medium for endless acceleration.',
      keyLimitation: 'Requires active Point B wave cancellation and 5-domain overload management.',
    },
    {
      systemName: 'Methalox Staged-Combustion Engine',
      category: 'Chemical Rocket (Orbital Standard)',
      thrustNewtons: chemThrustN,
      specificImpulseSec: chemIsp,
      propellantRequiredKg: chemPropellantKg,
      maxContinuousBurnHours: 0.15, // ~9 minutes before tanks empty
      marsTransitDays: 210, // Standard Hohmann coasting transfer
      alphaCentauriYears: 'Impossible (Out of Fuel)',
      keyAdvantage: 'Massive instant thrust capable of lifting heavy payloads off Earth.',
      keyLimitation: '90%+ of launch mass is fuel; runs dry in minutes and must coast.',
    },
    {
      systemName: 'Hall-Effect Ion Thruster Cluster',
      category: 'Electric Plasma Propulsion',
      thrustNewtons: ionThrustN,
      specificImpulseSec: ionIsp,
      propellantRequiredKg: ionPropellantKg,
      maxContinuousBurnHours: 25000,
      marsTransitDays: ionMars.earthTravelDays,
      alphaCentauriYears: 'Impossible (Xenon Depleted)',
      keyAdvantage: 'Proven deep-space efficiency using solar/nuclear electricity.',
      keyLimitation: 'Still carries finite Xenon/Krypton gas tanks that eventually run out.',
    },
  ];
}
