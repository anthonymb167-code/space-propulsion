import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import type { SimulationOutput, SimulationParams, TrackGeometry } from '../engine/propulsionEngine.ts';

interface PropulsionSchematicProps {
  params: SimulationParams;
  output: SimulationOutput;
  onResetGimbal?: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  size: number;
}

function getPolygonPoints(
  cx: number,
  cy: number,
  radius: number,
  geometry: TrackGeometry,
  rotationOffset = 0
): Array<{ x: number; y: number }> {
  const sides = geometry === 'triangle' ? 3 : geometry === 'hexagon' ? 6 : 48;
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < sides; i++) {
    const angle = rotationOffset + (i / sides) * Math.PI * 2 - Math.PI / 2;
    pts.push({
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    });
  }
  return pts;
}

function samplePolygonPoint(
  pts: Array<{ x: number; y: number }>,
  tNormalized: number
): { x: number; y: number } {
  const n = pts.length;
  const wrapped = ((tNormalized % 1) + 1) % 1;
  const scaled = wrapped * n;
  const idx = Math.floor(scaled);
  const frac = scaled - idx;
  const p0 = pts[idx % n];
  const p1 = pts[(idx + 1) % n];
  return {
    x: p0.x + (p1.x - p0.x) * frac,
    y: p0.y + (p1.y - p0.y) * frac,
  };
}

export const PropulsionSchematic: React.FC<PropulsionSchematicProps> = ({
  params,
  output,
  onResetGimbal,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [showFieldLines, setShowFieldLines] = useState(true);
  const [cursorCoords, setCursorCoords] = useState<{ x: number; y: number } | null>(null);

  const latestRef = useRef({ params, output, isPaused, showFieldLines });
  latestRef.current = { params, output, isPaused, showFieldLines };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const intakeParticles: Particle[] = Array.from({ length: 42 }, (_, i) => ({
      x: (i / 42) * 0.34,
      y: ((i * 37) % 100) / 100,
      vx: 0.18 + ((i * 13) % 10) * 0.015,
      vy: 0,
      phase: i * 0.4,
      size: 1.5 + (i % 3) * 0.6,
    }));

    let animId = 0;
    let simTime = 0;
    let lastTimestamp = performance.now();

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(320, Math.floor(rect.width));
      const h = Math.max(300, Math.floor(rect.height));
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
      lastTimestamp = now;

      const { params: p, output: out, isPaused: paused, showFieldLines: fields } = latestRef.current;
      if (!paused && !reducedMotion) {
        simTime += dt;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;

      ctx.save();
      ctx.scale(dpr, dpr);

      // Clear background
      ctx.fillStyle = '#07090E';
      ctx.fillRect(0, 0, w, h);

      // Subtle telemetry grid
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.45)';
      ctx.lineWidth = 1;
      const gridStep = 36;
      ctx.beginPath();
      for (let gx = 0; gx <= w; gx += gridStep) {
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
      }
      for (let gy = 0; gy <= h; gy += gridStep) {
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
      }
      ctx.stroke();

      // Zone anchor coordinates
      const cy = h * 0.48;
      const scoopX = w * 0.14;
      const loopX = w * 0.43;
      const cascadeX = w * 0.72;
      const pointBX = w * 0.82;

      const scoopHalfH = Math.min(h * 0.34, Math.max(36, 28 + (p.scoopRadius / 200) * (h * 0.25)));
      const loopRadiusPx = Math.min(h * 0.24, Math.max(46, 36 + (p.loopRadius / 10) * (h * 0.12)));

      // Determine semantic colors from overload state
      const statusColor =
        out.overallStatus === 'critical'
          ? '#EF4444'
          : out.overallStatus === 'warning'
            ? '#F59E0B'
            : '#06B6D4';

      const harmonicOverload = out.overloads.find((o) => o.id === 'harmonic')?.utilizationPct ?? 0;
      const structuralOverload = out.overloads.find((o) => o.id === 'structural')?.utilizationPct ?? 0;
      const magneticOverload = out.overloads.find((o) => o.id === 'magnetic')?.utilizationPct ?? 0;
      const gyroOverload = out.overloads.find((o) => o.id === 'gyroscopic')?.utilizationPct ?? 0;

      // ================================================================
      // CONCEPT 3: Ambient Field & Particle Harvester (Left)
      // ================================================================
      if (fields) {
        const bNorm = Math.min(1, p.magneticFieldStrength / 22);
        const magColor =
          magneticOverload >= 100
            ? 'rgba(239, 68, 68, 0.32)'
            : magneticOverload >= 85
              ? 'rgba(245, 158, 11, 0.30)'
              : `rgba(6, 182, 212, ${0.14 + bNorm * 0.24})`;

        // Magnetic funnel lines
        for (let k = -2; k <= 2; k++) {
          const offset = k * 0.38;
          ctx.beginPath();
          ctx.moveTo(w * 0.02, cy + offset * scoopHalfH * 1.35);
          ctx.bezierCurveTo(
            scoopX * 0.7,
            cy + offset * scoopHalfH * 1.1,
            scoopX * 1.35,
            cy + offset * 28,
            loopX - loopRadiusPx * 0.85,
            cy + offset * 14
          );
          ctx.strokeStyle = magColor;
          ctx.lineWidth = 1.25;
          ctx.stroke();
        }
      }

      // Scoop aperture cone
      ctx.beginPath();
      ctx.moveTo(scoopX - 18, cy - scoopHalfH);
      ctx.lineTo(scoopX + 46, cy - 18);
      ctx.lineTo(scoopX + 46, cy + 18);
      ctx.lineTo(scoopX - 18, cy + scoopHalfH);
      ctx.strokeStyle = magneticOverload >= 100 ? '#EF4444' : magneticOverload >= 85 ? '#F59E0B' : '#22D3EE';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Proton stream particles entering scoop
      const speedScale = 0.6 + (p.relativeVelocity / 120000) * 1.9;
      const densityCount = Math.max(
        10,
        Math.min(42, Math.round(12 + ((Math.log10(p.ambientDensity) - 5) / 4) * 30))
      );

      for (let i = 0; i < densityCount; i++) {
        const pt = intakeParticles[i];
        if (!paused && !reducedMotion) {
          pt.x += pt.vx * speedScale * dt;
          if (pt.x > 0.36) {
            pt.x = 0.01;
          }
        }
        const px = pt.x * w;
        const progress = Math.min(1, Math.max(0, (px - w * 0.02) / (loopX - loopRadiusPx - w * 0.02)));
        const funnelY = (pt.y - 0.5) * 2 * scoopHalfH * (1 - progress * 0.82);
        const py = cy + funnelY + Math.sin(simTime * 5 + pt.phase) * 2.5;

        ctx.beginPath();
        ctx.arc(px, py, pt.size, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.fill();
      }

      // Conduit from Concept 3 -> Concept 2
      ctx.beginPath();
      ctx.moveTo(scoopX + 46, cy);
      ctx.lineTo(loopX - loopRadiusPx, cy);
      ctx.strokeStyle = '#0891B2';
      ctx.lineWidth = 3;
      ctx.stroke();

      // ================================================================
      // CONCEPT 2: Geometric Momentum Loops (Center)
      // ================================================================
      const outerPts = getPolygonPoints(loopX, cy, loopRadiusPx, p.trackGeometry, 0);
      const innerPts = getPolygonPoints(loopX, cy, loopRadiusPx * 0.72, p.trackGeometry, 0);

      // Draw tracks
      const drawPoly = (pts: Array<{ x: number; y: number }>, stroke: string, width: number) => {
        ctx.beginPath();
        pts.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.closePath();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = width;
        ctx.stroke();
      };

      const trackStroke =
        structuralOverload >= 100
          ? '#EF4444'
          : structuralOverload >= 85
            ? '#F59E0B'
            : '#334155';
      drawPoly(outerPts, trackStroke, 2.5);
      drawPoly(innerPts, '#1E293B', 2);

      // Corner shock pulses for polygon tracks
      if (p.trackGeometry !== 'circle') {
        const cornerCount = outerPts.length;
        const shockColor =
          structuralOverload >= 100
            ? 'rgba(239, 68, 68, 0.85)'
            : structuralOverload >= 85
              ? 'rgba(245, 158, 11, 0.8)'
              : 'rgba(245, 158, 11, 0.45)';
        for (let c = 0; c < cornerCount; c++) {
          const pt = outerPts[c];
          const pulse = 3 + Math.abs(Math.sin(simTime * 6 + c)) * 4 * (1 - out.geometryFactor) * 3;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pulse, 0, Math.PI * 2);
          ctx.strokeStyle = shockColor;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }

      // Counter-rotating mass nodes on Loop 1 (CW) and Loop 2 (CCW)
      const nodesPerLoop = 10;
      const w1Speed = out.omegaLoop1 * 0.0045;
      const w2Speed = out.omegaLoop2 * 0.0045;

      for (let i = 0; i < nodesPerLoop; i++) {
        const t1 = (i / nodesPerLoop + simTime * w1Speed) % 1;
        const pos1 = samplePolygonPoint(outerPts, t1);
        ctx.beginPath();
        ctx.arc(pos1.x, pos1.y, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = '#22D3EE';
        ctx.fill();

        const t2 = (i / nodesPerLoop - simTime * w2Speed + 100) % 1;
        const pos2 = samplePolygonPoint(innerPts, t2);
        ctx.beginPath();
        ctx.arc(pos2.x, pos2.y, 2.8, 0, Math.PI * 2);
        ctx.fillStyle = gyroOverload >= 85 ? '#F59E0B' : '#38BDF8';
        ctx.fill();
      }

      // Gyroscopic torque desync arc at loop center
      if (Math.abs(p.loopDesyncOffset) > 0.05) {
        const arcSpan = Math.min(Math.PI * 1.6, (gyroOverload / 100) * Math.PI);
        const sign = p.loopDesyncOffset >= 0 ? 1 : -1;
        ctx.beginPath();
        ctx.arc(
          loopX,
          cy,
          loopRadiusPx * 0.34,
          -Math.PI / 2,
          -Math.PI / 2 + sign * arcSpan,
          sign < 0
        );
        ctx.strokeStyle = gyroOverload >= 100 ? '#EF4444' : gyroOverload >= 85 ? '#F59E0B' : '#94A3B8';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      // ================================================================
      // CONCEPT 1: Resonant Wave Cascade & Point B Gate (Right)
      // ================================================================
      const cascadeStart = loopX + loopRadiusPx;
      const resonatorLenPx = Math.max(55, Math.min(pointBX - cascadeStart, 45 + p.returnLoopLength * 2.5));
      const resEnd = cascadeStart + resonatorLenPx;

      // Resonator chamber rails
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(cascadeStart, cy - 28, resonatorLenPx, 56);

      // Standing wave inside resonator
      const qNorm = Math.min(1.2, out.resonanceGainQ / 130);
      const waveColor =
        harmonicOverload >= 100 ? '#EF4444' : harmonicOverload >= 85 ? '#F59E0B' : '#06B6D4';
      const waveAmp = 7 + qNorm * 16;

      ctx.beginPath();
      const waveSteps = 64;
      for (let s = 0; s <= waveSteps; s++) {
        const frac = s / waveSteps;
        const wx = cascadeStart + frac * resonatorLenPx;
        const envelope = Math.sin(frac * Math.PI * p.harmonicMode);
        const carrier = Math.cos(simTime * (8 + p.sparkFrequency / 1200) - frac * 6);
        const wy = cy + envelope * carrier * waveAmp;
        if (s === 0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
      ctx.strokeStyle = waveColor;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Point B Phase Cancellation Gate
      ctx.beginPath();
      ctx.moveTo(resEnd, cy - 38);
      ctx.lineTo(resEnd, cy + 38);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Backward leak indicator if cancellationEfficiency is low
      const backLeak = 1 - p.cancellationEfficiency;
      if (backLeak > 0.015) {
        const leakLen = backLeak * 180;
        ctx.beginPath();
        ctx.moveTo(resEnd - 4, cy);
        ctx.lineTo(resEnd - 4 - leakLen, cy);
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.7)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Waste Energy Recycle Loop (Concept 1 Point B -> Concept 3 Intake Spark)
      if (p.recycleEfficiency > 0.01) {
        const recycleAlpha = 0.25 + p.recycleEfficiency * 0.65;
        ctx.beginPath();
        ctx.moveTo(resEnd, cy - 38);
        ctx.bezierCurveTo(
          resEnd,
          cy - loopRadiusPx - 52,
          scoopX + 46,
          cy - loopRadiusPx - 52,
          scoopX + 46,
          cy - 18
        );
        ctx.strokeStyle = `rgba(16, 185, 129, ${recycleAlpha})`;
        ctx.lineWidth = 1.6 + p.recycleEfficiency * 1.4;
        ctx.setLineDash([6, 5]);
        ctx.lineDashOffset = -simTime * 38;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // ================================================================
      // 3D Gimbal Thrust Vector Projection (Far Right)
      // ================================================================
      const nozzleX = resEnd + 20;
      const nozzleY = cy;

      // Gimbal sphere wireframe ring
      ctx.beginPath();
      ctx.arc(nozzleX, nozzleY, 18, 0, Math.PI * 2);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Project 3D unit thrust vector onto 2D schematic canvas
      // Ship +Axial is right (+X on canvas), Lateral Yaw shifts depth/vertical-perspective, Pitch shifts vertical (-Y)
      const pitchRad = (p.gimbalPitchDeg * Math.PI) / 180;
      const yawRad = (p.gimbalYawDeg * Math.PI) / 180;

      const vx3d = Math.cos(pitchRad) * Math.cos(yawRad); // forward axial
      const vy3d = Math.cos(pitchRad) * Math.sin(yawRad); // lateral port/starboard
      const vz3d = Math.sin(pitchRad); // vertical dorsal/ventral

      // Isometric-like 3D -> 2D projection on canvas
      const thrustScale = Math.min(105, Math.max(38, 35 + Math.log10(Math.max(10, out.netThrustNewtons)) * 13));
      const projDx = (vx3d * 0.95 - vy3d * 0.42) * thrustScale;
      const projDy = (-vz3d * 0.92 + vy3d * 0.48) * thrustScale;

      const tipX = nozzleX + projDx;
      const tipY = nozzleY + projDy;

      // Reference axial dotted line
      ctx.beginPath();
      ctx.moveTo(nozzleX, nozzleY);
      ctx.lineTo(nozzleX + thrustScale, nozzleY);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);

      // Component dashed guides
      ctx.beginPath();
      ctx.moveTo(nozzleX + vx3d * 0.95 * thrustScale, nozzleY);
      ctx.lineTo(tipX, tipY);
      ctx.strokeStyle = 'rgba(6, 182, 212, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Primary 3D Thrust Vector Arrow
      if (out.netThrustNewtons > 0) {
        const angle = Math.atan2(projDy, projDx);
        ctx.beginPath();
        ctx.moveTo(nozzleX, nozzleY);
        ctx.lineTo(tipX, tipY);
        ctx.strokeStyle = out.thrustVector.isParallelParking ? '#10B981' : statusColor;
        ctx.lineWidth = 3.2;
        ctx.stroke();

        // Arrowhead
        const headLen = 10;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(
          tipX - headLen * Math.cos(angle - Math.PI / 6),
          tipY - headLen * Math.sin(angle - Math.PI / 6)
        );
        ctx.lineTo(
          tipX - headLen * Math.cos(angle + Math.PI / 6),
          tipY - headLen * Math.sin(angle + Math.PI / 6)
        );
        ctx.closePath();
        ctx.fillStyle = out.thrustVector.isParallelParking ? '#10B981' : statusColor;
        ctx.fill();
      }

      // ================================================================
      // Inset 3D Gimbal Triad (Top Right Corner)
      // ================================================================
      const triadCx = w - 68;
      const triadCy = 66;
      const triadR = 34;

      ctx.beginPath();
      ctx.arc(triadCx, triadCy, triadR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fill();
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Triad axes
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Axial (+X)
      ctx.beginPath();
      ctx.moveTo(triadCx, triadCy);
      ctx.lineTo(triadCx + 24, triadCy);
      ctx.strokeStyle = '#64748B';
      ctx.stroke();
      ctx.fillStyle = '#94A3B8';
      ctx.fillText('FWD', triadCx + 32, triadCy);

      // Vertical (+Z)
      ctx.beginPath();
      ctx.moveTo(triadCx, triadCy);
      ctx.lineTo(triadCx, triadCy - 24);
      ctx.strokeStyle = '#64748B';
      ctx.stroke();
      ctx.fillText('P+', triadCx, triadCy - 30);

      // Lateral (+Y oblique)
      ctx.beginPath();
      ctx.moveTo(triadCx, triadCy);
      ctx.lineTo(triadCx - 16, triadCy + 16);
      ctx.strokeStyle = '#64748B';
      ctx.stroke();
      ctx.fillText('Y+', triadCx - 23, triadCy + 22);

      // Live vector inside triad
      const tVecX = (vx3d * 0.9 - vy3d * 0.55) * 26;
      const tVecY = (-vz3d * 0.9 + vy3d * 0.55) * 26;
      ctx.beginPath();
      ctx.moveTo(triadCx, triadCy);
      ctx.lineTo(triadCx + tVecX, triadCy + tVecY);
      ctx.strokeStyle = out.thrustVector.isParallelParking ? '#10B981' : '#22D3EE';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(triadCx + tVecX, triadCy + tVecY, 3, 0, Math.PI * 2);
      ctx.fillStyle = out.thrustVector.isParallelParking ? '#10B981' : '#22D3EE';
      ctx.fill();

      // ================================================================
      // Recycle & Point B Inline Annotations
      // ================================================================
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#10B981';
      ctx.fillText(
        `Recycle ${(p.recycleEfficiency * 100).toFixed(0)}%`,
        (scoopX + 46 + resEnd) / 2,
        Math.max(18, cy - loopRadiusPx - 58)
      );

      ctx.fillStyle = '#E2E8F0';
      ctx.fillText('Pt B', resEnd, cy + 50);

      ctx.restore();
      animId = requestAnimationFrame(draw);
    };

    animId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(animId);
      observer.disconnect();
    };
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setCursorCoords({
      x: Math.round(e.clientX - rect.left),
      y: Math.round(e.clientY - rect.top),
    });
  };

  return (
    <section className="bg-[#0B0E17] border border-slate-800 rounded-md overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-800">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Three-Loop Propulsion Schematic &amp; 3D Gimbal Vector
          </h2>
          <p className="text-xs text-slate-400">
            Real-time particle harvesting, counter-rotating momentum reservoir, and Point B phase-canceled exhaust
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFieldLines((v) => !v)}
            className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
              showFieldLines
                ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
            }`}
          >
            Field Lines
          </button>

          {onResetGimbal && (params.gimbalPitchDeg !== 0 || params.gimbalYawDeg !== 0) && (
            <button
              type="button"
              onClick={onResetGimbal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-700 bg-slate-900 text-slate-300 hover:text-white hover:border-slate-600 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Zero Gimbal
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsPaused((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            {isPaused ? 'Resume' : 'Pause'}
          </button>
        </div>
      </div>

      <div ref={containerRef} className="relative w-full h-[320px] sm:h-[360px]">
        <canvas
          ref={canvasRef}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setCursorCoords(null)}
          className="w-full h-full block cursor-crosshair"
        />

        {/* HUD Telemetry Corner Readouts */}
        <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-slate-300 bg-[#07090E]/85 border border-slate-800 px-2.5 py-1 rounded">
          <span>
            F<sub>net</sub>: {(output.netThrustNewtons / 1000).toFixed(2)} kN
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>
            Q<sub>res</sub>: {output.resonanceGainQ.toFixed(1)}
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>
            f<sub>n</sub>: {output.naturalHarmonicHz.toFixed(0)} Hz
          </span>
          {cursorCoords && (
            <>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="text-slate-400">
                ({cursorCoords.x}, {cursorCoords.y})
              </span>
            </>
          )}
        </div>

        {/* 3D Gimbal Decomposition Readout */}
        <div className="pointer-events-none absolute bottom-3 right-3 text-[11px] font-mono tabular-nums bg-[#07090E]/85 border border-slate-800 px-3 py-2 rounded space-y-0.5">
          <div className="text-slate-400 flex items-center justify-between gap-4">
            <span>Axial (Fwd):</span>
            <span className="text-slate-100">{(output.thrustVector.axialNewtons / 1000).toFixed(2)} kN</span>
          </div>
          <div className="text-slate-400 flex items-center justify-between gap-4">
            <span>Lateral (Yaw {params.gimbalYawDeg}°):</span>
            <span className="text-cyan-300">{(output.thrustVector.lateralNewtons / 1000).toFixed(2)} kN</span>
          </div>
          <div className="text-slate-400 flex items-center justify-between gap-4">
            <span>Vertical (Pitch {params.gimbalPitchDeg}°):</span>
            <span className="text-cyan-300">{(output.thrustVector.verticalNewtons / 1000).toFixed(2)} kN</span>
          </div>
          {output.thrustVector.isParallelParking && (
            <div className="pt-1 text-emerald-400 font-medium">
              ● Lateral Translation Mode (Parallel Park)
            </div>
          )}
        </div>
      </div>

      {/* Evenly spaced 3-column schematic zone legend */}
      <div className="grid grid-cols-3 gap-2 sm:gap-4 px-3 sm:px-4 py-2.5 border-t border-slate-800 bg-[#07090E] text-[10px] sm:text-xs font-medium text-slate-400 text-center">
        <div className="leading-snug min-w-0">
          Concept 3 · Harvester Scoop
        </div>
        <div className="leading-snug min-w-0">
          Concept 2 · {params.trackGeometry.charAt(0).toUpperCase() + params.trackGeometry.slice(1)} Loop (G={output.geometryFactor.toFixed(2)})
        </div>
        <div className="leading-snug min-w-0">
          Concept 1 · Resonant Cascade &amp; Point B
        </div>
      </div>
    </section>
  );
};
