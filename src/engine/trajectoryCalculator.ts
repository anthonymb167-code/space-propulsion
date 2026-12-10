import { SPEED_OF_LIGHT } from './propulsionEngine.ts';

export type DestinationId = 'mars' | 'jupiter' | 'pluto' | 'alpha_centauri';

export interface DestinationPreset {
  id: DestinationId;
  name: string;
  subtitle: string;
  distanceMeters: number;
  distanceAu: number;
}

export const DESTINATION_PRESETS: DestinationPreset[] = [
  {
    id: 'mars',
    name: 'Mars Closest',
    subtitle: 'Opposition Perihelion',
    distanceMeters: 5.46e10,
    distanceAu: 0.365,
  },
  {
    id: 'jupiter',
    name: 'Jupiter',
    subtitle: 'Outer Gas Giant Transfer',
    distanceMeters: 6.28e11,
    distanceAu: 4.198,
  },
  {
    id: 'pluto',
    name: 'Pluto',
    subtitle: 'Kuiper Belt Boundary',
    distanceMeters: 5.9e12,
    distanceAu: 39.44,
  },
  {
    id: 'alpha_centauri',
    name: 'Alpha Centauri',
    subtitle: 'Interstellar Nearest System',
    distanceMeters: 4.13e16,
    distanceAu: 276_073,
  },
];

export interface TrajectorySolution {
  destination: DestinationPreset;
  accelerationMS2: number;
  accelerationG: number;
  midpointFlipBeta: number; // fraction of c (0..1)
  midpointVelocityPctC: number; // 0..100%
  midpointVelocityKms: number;
  earthObserverSeconds: number;
  shipProperSeconds: number;
  timeDilationRatio: number;
  lorentzGammaMidpoint: number;
  isRelativistic: boolean;
}

export function formatDurationCompact(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '∞';
  const minute = 60;
  const hour = 3600;
  const day = 86400;
  const year = 365.25 * day;

  if (seconds < hour) {
    return `${(seconds / minute).toFixed(1)} min`;
  }
  if (seconds < day * 2) {
    return `${(seconds / hour).toFixed(2)} hr`;
  }
  if (seconds < year) {
    return `${(seconds / day).toFixed(2)} days`;
  }
  return `${(seconds / year).toFixed(3)} yr`;
}

export function solveBrachistochroneTrajectory(
  netThrustNewtons: number,
  shipDryMassKg: number,
  destinationId: DestinationId
): TrajectorySolution {
  const destination =
    DESTINATION_PRESETS.find((d) => d.id === destinationId) ?? DESTINATION_PRESETS[0];

  const mass = Math.max(100, shipDryMassKg);
  const thrust = Math.max(0, netThrustNewtons);
  const accelerationMS2 = thrust / mass;
  const accelerationG = accelerationMS2 / 9.80665;

  if (accelerationMS2 <= 1e-9) {
    return {
      destination,
      accelerationMS2: 0,
      accelerationG: 0,
      midpointFlipBeta: 0,
      midpointVelocityPctC: 0,
      midpointVelocityKms: 0,
      earthObserverSeconds: Infinity,
      shipProperSeconds: Infinity,
      timeDilationRatio: 1,
      lorentzGammaMidpoint: 1,
      isRelativistic: false,
    };
  }

  const d = destination.distanceMeters;
  const c = SPEED_OF_LIGHT;
  const halfDist = d / 2;

  // Dimensionless relativistic half-trip parameter chi = a * (d/2) / c^2
  const chi = (accelerationMS2 * halfDist) / (c * c);
  const gammaMid = 1 + chi;
  const betaMid = Math.sqrt(chi * chi + 2 * chi) / gammaMid;

  // Coordinate (Earth observer) brachistochrone flip-and-burn duration
  const earthObserverSeconds = ((2 * c) / accelerationMS2) * Math.sqrt(chi * chi + 2 * chi);

  // Shipboard proper time with high-precision small-chi branch
  let shipProperSeconds: number;
  if (chi < 1e-6) {
    const acoshApprox = Math.sqrt(2 * chi) * (1 - chi / 12 + (3 * chi * chi) / 160);
    shipProperSeconds = ((2 * c) / accelerationMS2) * acoshApprox;
  } else {
    shipProperSeconds = ((2 * c) / accelerationMS2) * Math.acosh(gammaMid);
  }

  const timeDilationRatio =
    earthObserverSeconds > 0 ? shipProperSeconds / earthObserverSeconds : 1;

  return {
    destination,
    accelerationMS2,
    accelerationG,
    midpointFlipBeta: betaMid,
    midpointVelocityPctC: betaMid * 100,
    midpointVelocityKms: (betaMid * c) / 1000,
    earthObserverSeconds,
    shipProperSeconds,
    timeDilationRatio,
    lorentzGammaMidpoint: gammaMid,
    isRelativistic: betaMid >= 0.05,
  };
}
