import React from 'react';

// P3: shared imaandaar loading / error(retry) / empty states —
// har data page ek hi bhasha bole, bare "Loading..." text na ho.
const wrap = { textAlign: 'center', padding: '64px 20px', color: '#cbd5e1', fontFamily: "'Inter', sans-serif" };
export function LoadingState({ label = 'Loading…' }) {
  return <div style={wrap} role="status" aria-live="polite"><p>{label}</p></div>;
}
export function ErrorState({ message, onRetry }) {
  return (
    <div style={wrap} role="alert">
      <p style={{ color: '#fca5a5' }}>{message || 'Something went wrong. Please check your connection and try again.'}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} style={{ marginTop: 16, padding: '12px 24px', minHeight: 44, borderRadius: 12, border: '1px solid rgba(255,255,255,0.25)', background: 'rgba(255,255,255,0.06)', color: '#f1f5f9', fontWeight: 700, cursor: 'pointer' }}>Try Again</button>
      )}
    </div>
  );
}
export function EmptyState({ title, message, children }) {
  return (
    <div style={wrap}>
      {title && <h2 style={{ color: '#f1f5f9', margin: '0 0 8px' }}>{title}</h2>}
      {message && <p style={{ margin: 0, lineHeight: 1.7 }}>{message}</p>}
      {children}
    </div>
  );
}
