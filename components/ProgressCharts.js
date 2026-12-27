import React from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, LabelList,
  AreaChart, Area, CartesianGrid,
} from 'recharts';

// P3 final integration: recharts (~120 kB gz) progress page ke
// initial bundle mein tha jabki charts data aane ke baad hi dikhte
// hain. Ye component next/dynamic se lazy load hota hai (progress.js),
// isliye page ka initial JS halka ho gaya; chart markup/behaviour
// pehle jaisa hi hai.

function CustomTooltip({ active, payload, label }) {
  if (active && payload && payload.length) {
    return (
      <div className="custom-tooltip">
        <p className="tooltip-label">{label}</p>
        <p className="tooltip-value">{payload[0].value}% Accuracy</p>
      </div>
    );
  }
  return null;
}

function SrTable({ caption, rows }) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label}><th scope="row">{row.label}</th><td>{row.value}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

export function SubjectPerformanceChart({ data }) {
  return (
    <>
    <SrTable caption="Subject performance accuracy" rows={data.map((d) => ({ label: d.name, value: `${d.accuracy}% accuracy` }))} />
    <div aria-hidden="true">
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--app-border)" />
        <XAxis dataKey="name" stroke="var(--app-border-strong)" tick={{ fill: 'var(--app-muted)', fontSize: 12 }} />
        <YAxis stroke="var(--app-border-strong)" tick={{ fill: 'var(--app-muted)', fontSize: 12 }} domain={[0, 100]} unit="%" />
        <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(255, 255, 255, 0.05)' }} />
        <Bar dataKey="accuracy" radius={[10, 10, 0, 0]}>
          {/* C8: ank chart par hi — hover/tap ke bina bhi dikhe. */}
          <LabelList dataKey="accuracy" position="top" formatter={(v) => `${v}%`} fill="var(--app-text)" fontSize={12} />
          {data.map((entry, index) => (
            <Cell key={`cell-${index}`} fill={entry.color} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
    </div>
    </>
  );
}

export function WeeklyProgressChart({ data }) {
  return (
    <>
    <SrTable caption="Weekly progress" rows={data.map((d) => ({ label: d.day, value: `${d.accuracy}% accuracy, ${d.questions} questions` }))} />
    <div aria-hidden="true">
    <ResponsiveContainer width="100%" height={300}>
      <AreaChart data={data} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--app-border)" />
        <XAxis dataKey="day" stroke="var(--app-border-strong)" tick={{ fill: 'var(--app-muted)', fontSize: 12 }} />
        <YAxis stroke="var(--app-border-strong)" tick={{ fill: 'var(--app-muted)', fontSize: 12 }} domain={[0, 100]} unit="%" />
        <Tooltip content={<CustomTooltip />} cursor={{ stroke: 'rgba(255, 255, 255, 0.2)', strokeWidth: 1 }} />
        <Area type="monotone" dataKey="accuracy" stroke="var(--app-blue-text)" fill="url(#colorAccuracy)" fillOpacity={0.3} strokeWidth={3}>
          <LabelList dataKey="accuracy" position="top" formatter={(v) => `${v}%`} fill="var(--app-text)" fontSize={12} />
        </Area>
        <defs>
          <linearGradient id="colorAccuracy" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--app-blue-text)" stopOpacity={0.8} />
            <stop offset="95%" stopColor="var(--app-blue-text)" stopOpacity={0} />
          </linearGradient>
        </defs>
      </AreaChart>
    </ResponsiveContainer>
    </div>
    </>
  );
}
