import React from 'react';

// Shared imaandaar loading / error(retry) / empty states —
// har data page ek hi bhasha bole, bare "Loading..." text na ho.
// Rang/naap globals.css ke design tokens se aate hain.
//
// Loading ke do roop:
//   <LoadingState />                     spinner + label
//   <LoadingState variant="skeleton" />  skeleton cards
//   <SkeletonState rows={3} />           wahi, seedha naam se
// Skeleton data screens (dashboard/progress/leaderboard/store)
// ke liye hai — layout pehle se tay rehta hai, data aane par
// screen hilti nahi. Purana API (label/message/onRetry/title/
// children) bilkul waisa hi hai.
const wrap = {
  textAlign: 'center',
  padding: 'var(--space-16) var(--space-4)',
  color: 'var(--color-text)',
  fontFamily: 'var(--font-sans)',
  fontSize: 'var(--text-base)',
  lineHeight: 'var(--leading-body)',
};

export function SkeletonState({ label = 'Loading…', rows = 3 }) {
  const count = Math.max(1, Math.min(6, rows || 3));
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        fontFamily: 'var(--font-sans)',
        padding: 'var(--space-8) var(--space-4)',
        maxWidth: 'var(--container)',
        marginInline: 'auto',
        width: '100%',
      }}
    >
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">
        <div className="skeleton skeleton-title" />
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))',
            gap: 'var(--space-4)',
          }}
        >
          {Array.from({ length: count }).map((_, index) => (
            <div key={index} className="skeleton-card">
              <div className="skeleton skeleton-text" style={{ width: '45%' }} />
              <div className="skeleton skeleton-text" />
              <div className="skeleton skeleton-text" style={{ width: '70%', marginBottom: 0 }} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function LoadingState({ label = 'Loading…', variant, rows }) {
  if (variant === 'skeleton') {
    return <SkeletonState label={label} rows={rows} />;
  }
  return (
    <div style={wrap} role="status" aria-live="polite">
      <span
        aria-hidden="true"
        className="spin"
        style={{
          display: 'inline-block',
          width: 28,
          height: 28,
          marginBottom: 'var(--space-4)',
          borderRadius: 'var(--radius-full)',
          border: '3px solid var(--color-border-strong)',
          borderTopColor: 'var(--color-text-link)',
        }}
      />
      <p style={{ margin: 0 }}>{label}</p>
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div style={wrap} role="alert">
      <p style={{ color: 'var(--color-error)', margin: 0 }}>
        {message || 'Something went wrong. Please check your connection and try again.'}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="btn-secondary"
          style={{ marginTop: 'var(--space-4)' }}
        >
          Try Again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, message, children }) {
  return (
    <div style={wrap}>
      {title && (
        <h2
          style={{
            color: 'var(--color-text-strong)',
            fontSize: 'var(--text-xl)',
            lineHeight: 'var(--leading-tight)',
            margin: '0 0 var(--space-2)',
          }}
        >
          {title}
        </h2>
      )}
      {message && <p style={{ margin: 0 }}>{message}</p>}
      {children}
    </div>
  );
}
