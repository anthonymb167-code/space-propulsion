import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  DEFAULT_PARAMS,
  evaluatePropulsionState,
} from './src/engine/propulsionEngine.ts';
import type { SimulationParams } from './src/engine/propulsionEngine.ts';
import { runEnduranceMission } from './src/engine/missionRunner.ts';
import { solveBrachistochroneTrajectory } from './src/engine/trajectoryCalculator.ts';
import type { DestinationId } from './src/engine/trajectoryCalculator.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const RUNS_FILE = '/tmp/wave_propulsion_runs.json';

export interface EngineeringPreset {
  id: string;
  name: string;
  summary: string;
  params: SimulationParams;
  destination: DestinationId;
}

export interface SavedTelemetryRun {
  id: string;
  label: string;
  createdAt: string;
  destination: DestinationId;
  params: SimulationParams;
  netThrustNewtons: number;
  maxUtilizationPct: number;
  shipProperSeconds: number;
}

const ENGINEERING_PRESETS: EngineeringPreset[] = [
  {
    id: 'nominal-cruise',
    name: 'Nominal Cruise (Detuned)',
    summary: 'Balanced 3-loop configuration maintaining ~72% peak utilization for multi-day transfers.',
    params: { ...DEFAULT_PARAMS },
    destination: 'mars',
  },
  {
    id: 'resonant-overdrive',
    name: 'Resonant Peak (Overload Test)',
    summary: 'Exact harmonic match (Q = 150) pushing thermal, magnetic, and harmonic limits past 100%.',
    params: {
      ...DEFAULT_PARAMS,
      scoopRadius: 72,
      magneticFieldStrength: 13.5,
      sparkFrequency: 4250,
      returnLoopLength: 4.0,
      cancellationEfficiency: 0.94,
      recycleEfficiency: 0.72,
    },
    destination: 'jupiter',
  },
  {
    id: 'parallel-parking',
    name: 'Parallel Parking (90° Lateral)',
    summary: 'Full 90° yaw gimbal decomposition delivering pure sideways thrust without hull rotation.',
    params: {
      ...DEFAULT_PARAMS,
      gimbalYawDeg: 90,
      gimbalPitchDeg: 0,
      sparkFrequency: 4130,
    },
    destination: 'mars',
  },
  {
    id: 'triangle-shock',
    name: 'Triangular Track High-Stress',
    summary: 'Triangle loop geometry (G = 0.72) with high angular velocity and gyroscopic desync.',
    params: {
      ...DEFAULT_PARAMS,
      trackGeometry: 'triangle',
      omegaLoopBase: 235,
      loopDesyncOffset: 2.35,
      sparkFrequency: 4180,
    },
    destination: 'pluto',
  },
  {
    id: 'interstellar-relay',
    name: 'Alpha Centauri Relativistic',
    summary: 'High-aperture 145 m magnetic scoop tuned for sustained sub-relativistic acceleration.',
    params: {
      ...DEFAULT_PARAMS,
      scoopRadius: 145,
      ambientDensity: 8e6,
      relativeVelocity: 42000,
      magneticFieldStrength: 12.2,
      sparkFrequency: 4070,
      cancellationEfficiency: 0.992,
      recycleEfficiency: 0.91,
      autoSafetyThrottle: true,
    },
    destination: 'alpha_centauri',
  },
];

function readSavedRuns(): SavedTelemetryRun[] {
  try {
    if (fs.existsSync(RUNS_FILE)) {
      const raw = fs.readFileSync(RUNS_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Fallback to empty store if /tmp is inaccessible
  }
  return [];
}

function writeSavedRuns(runs: SavedTelemetryRun[]): void {
  try {
    fs.writeFileSync(RUNS_FILE, JSON.stringify(runs.slice(0, 25), null, 2), 'utf-8');
  } catch {
    // Non-fatal persistence fallback
  }
}

let memoryRuns: SavedTelemetryRun[] = readSavedRuns();

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: '3-loop-wave-propulsion-simulator' });
  });

  app.get('/api/presets', (_req, res) => {
    res.json({ presets: ENGINEERING_PRESETS });
  });

  app.post('/api/simulate/endurance', (req, res) => {
    const body = req.body as {
      params?: Partial<SimulationParams>;
      hours?: number;
      destination?: DestinationId;
    };

    const mergedParams: SimulationParams = {
      ...DEFAULT_PARAMS,
      ...(body?.params ?? {}),
    };
    const hours = typeof body?.hours === 'number' ? Math.max(1, Math.min(168, body.hours)) : 168;
    const destination: DestinationId = body?.destination ?? 'mars';

    const instantaneous = evaluatePropulsionState(mergedParams);
    const endurance = runEnduranceMission(mergedParams, hours);
    const trajectory = solveBrachistochroneTrajectory(
      endurance.averageThrustNewtons,
      mergedParams.shipDryMassKg,
      destination
    );

    res.json({
      instantaneous,
      endurance,
      trajectory,
    });
  });

  app.get('/api/runs', (_req, res) => {
    res.json({ runs: memoryRuns });
  });

  app.post('/api/runs', (req, res) => {
    const body = req.body as {
      label?: string;
      params?: SimulationParams;
      destination?: DestinationId;
    };

    if (!body?.params) {
      res.status(400).json({ error: 'Missing simulation parameters' });
      return;
    }

    const mergedParams: SimulationParams = { ...DEFAULT_PARAMS, ...body.params };
    const destination: DestinationId = body.destination ?? 'mars';
    const state = evaluatePropulsionState(mergedParams);
    const trajectory = solveBrachistochroneTrajectory(
      state.netThrustNewtons,
      mergedParams.shipDryMassKg,
      destination
    );

    const run: SavedTelemetryRun = {
      id: `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      label:
        typeof body.label === 'string' && body.label.trim().length > 0
          ? body.label.trim().slice(0, 64)
          : `${mergedParams.trackGeometry.toUpperCase()} · ${state.netThrustNewtons.toFixed(0)} N`,
      createdAt: new Date().toISOString(),
      destination,
      params: mergedParams,
      netThrustNewtons: state.netThrustNewtons,
      maxUtilizationPct: state.maxUtilizationPct,
      shipProperSeconds: trajectory.shipProperSeconds,
    };

    memoryRuns = [run, ...memoryRuns].slice(0, 25);
    writeSavedRuns(memoryRuns);
    res.status(201).json({ run });
  });

  app.delete('/api/runs/:id', (req, res) => {
    const id = req.params.id;
    memoryRuns = memoryRuns.filter((r) => r.id !== id);
    writeSavedRuns(memoryRuns);
    res.json({ deleted: id });
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`3-Loop Wave Propulsion Simulator listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
