export interface DestinationPreset {
  name: string;
  distanceMeters: number;
}

export const DESTINATIONS: Record<string, DestinationPreset> = {
  MARS_CLOSEST: { name: 'Mars (Closest Approach)', distanceMeters: 5.46e10 },
  JUPITER: { name: 'Jupiter', distanceMeters: 6.28e11 },
  PLUTO: { name: 'Pluto (Kuiper Belt)', distanceMeters: 5.9e12 },
  ALPHA_CENTAURI: { name: 'Alpha Centauri (4.37 ly)', distanceMeters: 4.13e16 },
};

export interface TrajectoryInput {
  shipDryMassKg: number;
  continuousThrustN: number;
  distanceMeters: number;
}

export interface TrajectoryResult {
  accelerationMs2: number;
  accelerationG: number;
  peakVelocityMs: number;
  peakVelocityPctC: number;
  earthTravelDays: number;
  earthTravelYears: number;
  shipProperYears: number;
  flipPointDistanceMeters: number;
}

const C = 299792458; // Speed of light (m/s)
const G0 = 9.80665;  // Standard gravity (m/s^2)

export function calculateContinuousTrajectory(
  input: TrajectoryInput
): TrajectoryResult {
  const safeThrust = Math.max(1e-6, input.continuousThrustN);
  const accel = safeThrust / Math.max(1, input.shipDryMassKg);
  const halfDistance = input.distanceMeters / 2;

  // Relativistic brachistochrone formula (accelerate half-way, flip 180°, decelerate half-way)
  const alphaHalf = (accel * halfDistance) / Math.pow(C, 2);

  // Shipboard proper time (years)
  const properTimeHalfSec = (C / accel) * Math.acosh(1 + alphaHalf);
  const totalProperSec = 2 * properTimeHalfSec;

  // Earth observer coordinate time (days & years)
  const earthTimeHalfSec = (C / accel) * Math.sinh((accel * properTimeHalfSec) / C);
  const totalEarthSec = 2 * earthTimeHalfSec;

  // Peak velocity at midpoint flip
  const peakVel = C * Math.tanh((accel * properTimeHalfSec) / C);

  const earthDays = totalEarthSec / 86400;
  const earthYears = earthDays / 365.25;
  const shipYears = totalProperSec / (86400 * 365.25);

  return {
    accelerationMs2: Number(accel.toFixed(6)),
    accelerationG: Number((accel / G0).toFixed(6)),
    peakVelocityMs: Number(peakVel.toFixed(2)),
    peakVelocityPctC: Number(((peakVel / C) * 100).toFixed(4)),
    earthTravelDays: Number(earthDays.toFixed(2)),
    earthTravelYears: Number(earthYears.toFixed(3)),
    shipProperYears: Number(shipYears.toFixed(3)),
    flipPointDistanceMeters: halfDistance,
  };
}
