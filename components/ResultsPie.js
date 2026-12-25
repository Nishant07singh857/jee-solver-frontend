import React from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Legend } from 'recharts';

// P3: recharts (~100kB gz) sirf is chhote pie ke liye results page
// ke initial bundle mein tha — ab next/dynamic se lazy chunk.
export default function ResultsPie({ data, colors }) {
  return (
    <>
    <table className="sr-only">
      <caption>Result breakdown</caption>
      <tbody>
        {data.map((entry) => (
          <tr key={entry.name}><th scope="row">{entry.name}</th><td>{entry.value}</td></tr>
        ))}
      </tbody>
    </table>
    <div aria-hidden="true">
    <ResponsiveContainer width="100%" height={200}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} innerRadius={60} paddingAngle={8}>
          {data.map((entry, index) => (
            <Cell key={`cell-${index}`} fill={colors[index % colors.length]} stroke="rgba(255,255,255,0.1)" strokeWidth={2} />
          ))}
        </Pie>
        <Legend iconType="circle" wrapperStyle={{ paddingTop: '20px' }} />
      </PieChart>
    </ResponsiveContainer>
    </div>
    </>
  );
}
