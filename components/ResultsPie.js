import React from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Legend } from 'recharts';

// P3: recharts (~100kB gz) sirf is chhote pie ke liye results page
// ke initial bundle mein tha — ab next/dynamic se lazy chunk.
export default function ResultsPie({ data, colors }) {
  const total = data.reduce((sum, entry) => sum + (Number(entry.value) || 0), 0);
  const percentOf = (value) => (total > 0 ? Math.round((Number(value) / total) * 100) : 0);
  return (
    <>
    <table className="sr-only">
      <caption>Result breakdown</caption>
      <tbody>
        {data.map((entry) => (
          <tr key={entry.name}><th scope="row">{entry.name}</th><td>{entry.value} ({percentOf(entry.value)}%)</td></tr>
        ))}
      </tbody>
    </table>
    <div aria-hidden="true">
    <ResponsiveContainer width="100%" height={200}>
      <PieChart>
        {/* Mobile par lambe label (naam: ginati (%)) kat-te the —
            chart par sirf %, naam + ginati + % neeche Legend mein hai. */}
        <Pie
          data={data} dataKey="value" nameKey="name" cx="50%" cy="50%"
          outerRadius={60} innerRadius={42} paddingAngle={8}
          label={({ x, y, value }) => (<text x={x} y={y} fill="var(--app-ink)" fontSize={13} fontWeight={700} textAnchor="middle">{`${percentOf(value)}%`}</text>)}
          labelLine={{ stroke: 'var(--app-border-strong)' }}
        >
          {data.map((entry, index) => (
            <Cell key={`cell-${index}`} fill={colors[index % colors.length]} stroke="rgba(255,255,255,0.1)" strokeWidth={2} />
          ))}
        </Pie>
        <Legend
          iconType="circle"
          wrapperStyle={{ paddingTop: '20px', color: 'var(--app-ink)' }}
          formatter={(value, entry) => (<span style={{ color: 'var(--app-ink)' }}>{`${value}: ${entry?.payload?.value ?? ''} (${percentOf(entry?.payload?.value)}%)`}</span>)}
        />
      </PieChart>
    </ResponsiveContainer>
    </div>
    </>
  );
}
