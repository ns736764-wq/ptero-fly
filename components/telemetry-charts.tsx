"use client";

import { useSyncExternalStore } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type TelemetrySample = {
  time: string;
  cpu: number;
  memoryMiB: number;
  rxKiB: number;
  txKiB: number;
};

const emptySubscribe = () => () => {};

function ChartFrame({
  title,
  valueLabel,
  accent,
  secondaryAccent,
  gradientId,
  dataKey,
  secondaryKey,
  unit,
  samples,
  domainMax,
}: {
  title: string;
  valueLabel: string;
  accent: string;
  secondaryAccent?: string;
  gradientId: string;
  dataKey: keyof TelemetrySample;
  secondaryKey?: keyof TelemetrySample;
  unit: string;
  samples: TelemetrySample[];
  domainMax?: number;
}) {
  const isClient = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const values = samples.map((s) => Number(s[dataKey] ?? 0));
  const avgVal = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const peakVal = values.length ? Math.max(...values) : null;
  const deltaVal = values.length >= 2 ? values[values.length - 1] - values[0] : null;
  const trendLabel =
    deltaVal === null
      ? "—"
      : `${deltaVal >= 0 ? "+" : ""}${deltaVal.toFixed(1)} ${unit}`;

  return (
    <div className="rounded-xl border border-[#23283b] bg-[#0e111a]/90 p-4 shadow-lg shadow-black/25 backdrop-blur-md">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">{title}</h3>
        <span className="font-mono text-xs font-medium text-white tabular-nums">{valueLabel}</span>
      </div>

      <div className="mb-3 grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-[#1f2436] bg-[#07090f]/80 px-2.5 py-1.5">
          <div className="text-[10px] text-slate-400">Latest avg</div>
          <div className="mt-0.5 font-mono text-xs font-semibold text-white tabular-nums">
            {avgVal !== null ? `${avgVal.toFixed(1)} ${unit}` : "—"}
          </div>
        </div>
        <div className="rounded-lg border border-[#1f2436] bg-[#07090f]/80 px-2.5 py-1.5">
          <div className="text-[10px] text-slate-400">Period peak</div>
          <div className="mt-0.5 font-mono text-xs font-semibold text-amber-300 tabular-nums">
            {peakVal !== null ? `${peakVal.toFixed(1)} ${unit}` : "—"}
          </div>
        </div>
        <div className="rounded-lg border border-[#1f2436] bg-[#07090f]/80 px-2.5 py-1.5">
          <div className="text-[10px] text-slate-400">Trend</div>
          <div
            className={`mt-0.5 font-mono text-xs font-semibold tabular-nums ${
              deltaVal === null
                ? "text-slate-400"
                : deltaVal > 0
                  ? "text-amber-300"
                  : "text-emerald-300"
            }`}
          >
            {trendLabel}
          </div>
        </div>
      </div>

      <div className="h-[136px] w-full">
        {isClient ? (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <AreaChart data={samples} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={accent} stopOpacity={0.35} />
                  <stop offset="95%" stopColor={accent} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#1e2436" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="time"
                tick={{ fill: "#64748b", fontSize: 10 }}
                axisLine={false}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                tick={{ fill: "#64748b", fontSize: 10 }}
                axisLine={false}
                tickLine={false}
                domain={domainMax ? [0, domainMax] : [0, "auto"]}
                tickFormatter={(v: number) => `${v}${unit}`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0a0d14",
                  borderColor: "#272d40",
                  borderRadius: "8px",
                  fontSize: "12px",
                  color: "#f8fafc",
                }}
                formatter={(value, name) => [
                  `${Number(value ?? 0).toFixed(1)} ${unit}`,
                  name === secondaryKey ? "Outbound" : title,
                ]}
              />
              <Area
                type="monotone"
                dataKey={dataKey}
                stroke={accent}
                strokeWidth={2}
                fillOpacity={1}
                fill={`url(#${gradientId})`}
                isAnimationActive={false}
              />
              {secondaryKey && secondaryAccent && (
                <Area
                  type="monotone"
                  dataKey={secondaryKey}
                  stroke={secondaryAccent}
                  strokeWidth={1.75}
                  fillOpacity={0.08}
                  fill={secondaryAccent}
                  isAnimationActive={false}
                />
              )}
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-[#23283b] text-xs text-slate-500">
            Loading telemetry chart…
          </div>
        )}
      </div>
    </div>
  );
}

export function TelemetryCharts({
  samples,
  cpuLimit,
  memoryLimitMiB,
  currentCpu,
  currentMemoryLabel,
  currentNetworkLabel,
}: {
  samples: TelemetrySample[];
  cpuLimit?: number;
  memoryLimitMiB?: number;
  currentCpu: string;
  currentMemoryLabel: string;
  currentNetworkLabel: string;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <ChartFrame
        title="CPU Load"
        valueLabel={currentCpu}
        accent="#14b8a6"
        gradientId="cpuGrad"
        dataKey="cpu"
        unit="%"
        samples={samples}
        domainMax={cpuLimit && cpuLimit > 0 ? cpuLimit : undefined}
      />
      <ChartFrame
        title="Memory"
        valueLabel={currentMemoryLabel}
        accent="#8b5cf6"
        gradientId="memGrad"
        dataKey="memoryMiB"
        unit=" MiB"
        samples={samples}
        domainMax={memoryLimitMiB && memoryLimitMiB > 0 ? memoryLimitMiB : undefined}
      />
      <ChartFrame
        title="Network I/O"
        valueLabel={currentNetworkLabel}
        accent="#38bdf8"
        secondaryAccent="#f59e0b"
        gradientId="netGrad"
        dataKey="rxKiB"
        secondaryKey="txKiB"
        unit=" KiB"
        samples={samples}
      />
    </div>
  );
}
