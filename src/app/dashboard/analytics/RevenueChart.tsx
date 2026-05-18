"use client";

import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer,
} from "recharts";
import { formatNaira } from "@/utils/formatters";

interface DataPoint { date: string; revenue: number; label: string; }

interface Props { data: DataPoint[]; }

function CustomTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ value: number }>; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-border rounded-xl px-3 py-2 shadow-card text-sm">
      <div className="text-text-muted text-xs mb-1">{label}</div>
      <div className="font-bold text-brand-green">{formatNaira(Math.round(payload[0].value) * 100)}</div>
    </div>
  );
}

export default function RevenueChart({ data }: Props) {
  const hasData = data.some((d) => d.revenue > 0);

  if (!hasData) {
    return (
      <div className="h-48 flex items-center justify-center">
        <p className="text-text-muted text-sm">No revenue in the last 30 days</p>
      </div>
    );
  }

  // Show fewer X-axis labels on small screens
  const tickInterval = Math.floor(data.length / 6);

  return (
    <div className="h-52">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="revenueGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#0D6E4B" stopOpacity={0.2} />
              <stop offset="95%" stopColor="#0D6E4B" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2DDD5" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "#6B6560" }}
            axisLine={false}
            tickLine={false}
            interval={tickInterval}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "#6B6560" }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v: number) => `₦${(v / 1000).toFixed(0)}k`}
            width={48}
          />
          <Tooltip content={<CustomTooltip />} />
          <Area
            type="monotone"
            dataKey="revenue"
            stroke="#0D6E4B"
            strokeWidth={2}
            fill="url(#revenueGradient)"
            dot={false}
            activeDot={{ r: 4, fill: "#0D6E4B", strokeWidth: 0 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
