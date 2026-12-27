import React from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, LabelList,
  CartesianGrid,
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
  // Dashboard wala hisaab: har din complete hue quizzes ki ginti
  // (lib/weeklyActivity), accuracy% nahi — ek naam, ek number.
  return (
    <>
    <SrTable caption="Quizzes completed in the last 7 days" rows={data.map((d) => ({ label: d.day, value: `${d.count} quiz${d.count === 1 ? '' : 'zes'} completed` }))} />
    <div aria-hidden="true">
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--app-border)" />
        <XAxis dataKey="day" stroke="var(--app-border-strong)" tick={{ fill: 'var(--app-muted)', fontSize: 12 }} />
        <YAxis stroke="var(--app-border-strong)" tick={{ fill: 'var(--app-muted)', fontSize: 12 }} allowDecimals={false} domain={[0, 'dataMax']} />
        <Tooltip
          cursor={{ fill: 'rgba(255, 255, 255, 0.05)' }}
          formatter={(value) => [`${value} quiz${value === 1 ? '' : 'zes'}`, 'Completed']}
          contentStyle={{ background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: 8, color: 'var(--app-ink)' }}
        />
        <Bar dataKey="count" radius={[10, 10, 0, 0]}>
          <LabelList dataKey="count" position="top" fill="var(--app-text)" fontSize={12} />
          {data.map((entry, index) => (
            <Cell key={`cell-${index}`} fill={entry.isToday ? '#2563EB' : 'var(--app-teal)'} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
    </div>
    </>
  );
}
