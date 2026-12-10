import React from 'react';
import type { OverloadMetric, OverloadSeverity } from '../engine/propulsionEngine.ts';

interface OverloadPanelProps {
  overloads: OverloadMetric[];
  maxUtilizationPct: number;
  overallStatus: OverloadSeverity;
  autoSafetyThrottle: boolean;
}

function getStatusBadge(severity: OverloadSeverity): {
  glyph: string;
  label: string;
  textClass: string;
  barClass: string;
} {
  if (severity === 'critical') {
    return {
      glyph: '✖',
      label: 'Critical',
      textClass: 'text-red-400',
      barClass: 'bg-red-500',
    };
  }
  if (severity === 'warning') {
    return {
      glyph: '▲',
      label: 'Warning',
      textClass: 'text-amber-400',
      barClass: 'bg-amber-500',
    };
  }
  return {
    glyph: '●',
    label: 'Nominal',
    textClass: 'text-emerald-400',
    barClass: 'bg-emerald-500',
  };
}

function formatMetricNumber(val: number, id: OverloadMetric['id']): string {
  if (id === 'magnetic' || id === 'harmonic') return val.toFixed(1);
  return Math.round(val).toLocaleString();
}

export const OverloadPanel: React.FC<OverloadPanelProps> = ({
  overloads,
  maxUtilizationPct,
  overallStatus,
  autoSafetyThrottle,
}) => {
  const overallBadge = getStatusBadge(overallStatus);

  return (
    <section className="bg-[#0B0E17] border border-slate-800 rounded-md p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            5-Phase Multi-Domain Overload Matrix
          </h2>
          <p className="text-xs text-slate-400">
            Coupled failure thresholds across thermal, structural, magnetic, harmonic, and gyroscopic domains
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
          <span className="text-slate-400">
            Peak Load: <strong className="text-slate-100">{maxUtilizationPct.toFixed(1)}%</strong>
          </span>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <span className={`font-medium ${overallBadge.textClass}`}>
            {overallBadge.glyph} {overallBadge.label}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
        {overloads.map((metric) => {
          const badge = getStatusBadge(metric.severity);
          const clampedWidth = Math.min(100, Math.max(2, metric.utilizationPct));

          return (
            <div
              key={metric.id}
              className="bg-[#07090E] border border-slate-800/90 rounded p-3 flex flex-col justify-between gap-2.5"
            >
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium text-slate-200 leading-snug">
                    {metric.label}
                  </span>
                  <span className={`text-[11px] font-mono shrink-0 ${badge.textClass}`}>
                    {badge.glyph} {badge.label}
                  </span>
                </div>
                <div className="text-base font-mono font-semibold tabular-nums text-slate-100">
                  {formatMetricNumber(metric.value, metric.id)}
                  <span className="text-xs font-normal text-slate-400 ml-1">
                    / {metric.limit.toLocaleString()} {metric.unit}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="relative h-2 w-full bg-slate-900 rounded-sm overflow-hidden">
                  {/* 85% Warning Threshold Tick */}
                  <div
                    className="absolute top-0 bottom-0 w-px bg-slate-500/60 z-10"
                    style={{ left: '85%' }}
                    aria-hidden="true"
                  />
                  <div
                    className={`h-full transition-all duration-150 ${badge.barClass}`}
                    style={{ width: `${clampedWidth}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                  <span className={badge.textClass}>{metric.utilizationPct.toFixed(1)}%</span>
                  <span className="text-slate-500">Warn 85%</span>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 leading-tight">{metric.detail}</p>
            </div>
          );
        })}
      </div>

      {overallStatus !== 'nominal' && (
        <div
          className={`px-3 py-2 rounded border text-xs flex flex-wrap items-center justify-between gap-2 ${
            overallStatus === 'critical'
              ? 'bg-red-950/30 border-red-500/40 text-red-200'
              : 'bg-amber-950/30 border-amber-500/40 text-amber-200'
          }`}
        >
          <span>
            {overallStatus === 'critical'
              ? '✖ Critical overload detected (>= 100%). Sustained operation will accumulate rapid hull fatigue or cause failure.'
              : '▲ Elevated stress warning (>= 85%). Nonlinear structural fatigue accelerates steeply above nominal thresholds.'}
          </span>
          <span className="font-mono text-[11px] text-slate-300">
            {autoSafetyThrottle
              ? 'Auto-Safety Throttle Governor will actively detune during Endurance Run.'
              : 'Enable Auto-Safety Throttle Governor to stabilize endurance runs.'}
          </span>
        </div>
      )}
    </section>
  );
};
