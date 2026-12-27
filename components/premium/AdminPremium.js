// components/premium/AdminPremium.js — /admin premium panel ke
// presentational hisse: count-up number, pill bars, role donut,
// subject bars. Sab asal server data se bante hain — yahan koi
// nakli number, delta ya series nahi banti. Admin page ke alawa
// kahin istemal nahi hota (dashboard se takrao nahi).
import { useEffect, useRef, useState } from 'react';
import styles from '../../styles/AdminPremium.module.css';

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Bada bold number jo purani value se nayi value tak count karta
// hai (pehli baar 0 se). Reduced motion par seedha asal value.
export function CountUp({ value, className }) {
  const [shown, setShown] = useState(0);
  const fromRef = useRef(0);

  useEffect(() => {
    const target = Number.isFinite(value) ? value : 0;
    const from = fromRef.current;
    // Reduced motion par duration 0: pehle hi frame mein asal
    // value, koi count-up nahi.
    const duration = prefersReducedMotion() ? 0 : 950;
    let raf = 0;
    let start = null;
    const tick = (now) => {
      if (start === null) start = now;
      const t = duration === 0 ? 1 : Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const current = Math.round(from + (target - from) * eased);
      setShown(current);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        fromRef.current = target;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      fromRef.current = target;
    };
  }, [value]);

  return (
    <span className={className}>
      {shown.toLocaleString('en-IN')}
    </span>
  );
}

const BAR_TONES = [styles.barFill, styles.barFillAlt, styles.barFillSoft];

// Pill bars: har row label + asal value + sabse badi value ke
// hisaab se bar ki chaudai. rows = [{key, label, value}]
export function PillBars({ rows, ariaLabel }) {
  const max = rows.reduce((m, r) => Math.max(m, r.value), 0);
  return (
    <ul className={styles.barList} aria-label={ariaLabel}>
      {rows.map((row, i) => {
        const pct = max > 0 ? Math.max(3, Math.round((row.value / max) * 100)) : 0;
        return (
          <li key={row.key} className={styles.barRow}>
            <div className={styles.barMeta}>
              <span className={styles.barLabel}>{row.label}</span>
              <span className={styles.barValue}>
                {row.value.toLocaleString('en-IN')}
              </span>
            </div>
            <div className={styles.barTrack} aria-hidden="true">
              <div
                className={`${styles.barFill} ${i > 0 ? BAR_TONES[i % BAR_TONES.length] : ''}`}
                style={{ '--w': `${pct}%`, '--d': `${i * 90}ms` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// Review queue ke asal sawalon se subject-wise ginati.
export function subjectRows(review) {
  const counts = new Map();
  (review || []).forEach((q) => {
    const label = q.subject || 'Subject not provided';
    counts.set(label, (counts.get(label) || 0) + 1);
  });
  return [...counts.entries()]
    .map(([label, value]) => ({ key: label, label, value }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

// Users ki asal ginati se role donut: admin (navy) vs student
// (bright blue), beech mein bada total, saath mein legend.
export function RoleDonut({ users }) {
  const total = users.length;
  const admins = users.filter((u) => u.isAdmin).length;
  const students = total - admins;
  const radius = 68;
  const circumference = 2 * Math.PI * radius;
  const segments = [
    { key: 'student', name: 'Students', count: students, color: '#2563eb' },
    { key: 'admin', name: 'Admins', count: admins, color: '#0b2a5b' },
  ];
  let startAngle = -90;
  const arcs = segments.map((seg, i) => {
    const frac = total > 0 ? seg.count / total : 0;
    const arc = {
      ...seg,
      frac,
      rotate: startAngle,
      target: circumference * (1 - frac),
      delay: i * 160,
    };
    startAngle += frac * 360;
    return arc;
  });

  return (
    <div className={styles.donutWrap}>
      <div className={styles.donutSvgWrap}>
        <svg
          width="168" height="168" viewBox="0 0 168 168" role="img"
          aria-label={`Users by role: ${students} students, ${admins} admins, ${total} total`}
        >
          <circle
            className={styles.donutTrack}
            cx="84" cy="84" r={radius} fill="none"
            stroke="var(--app-card-2)" strokeWidth="20"
          />
          {arcs.filter((a) => a.count > 0).map((arc) => (
            <circle
              key={arc.key}
              className={`${styles.donutArc} ${arc.key === 'admin' ? styles.donutSegAdmin : styles.donutSegStudent}`}
              cx="84" cy="84" r={radius} fill="none"
              stroke={arc.color} strokeWidth="20" strokeLinecap="butt"
              strokeDasharray={circumference}
              strokeDashoffset={arc.target}
              transform={`rotate(${arc.rotate} 84 84)`}
              style={{ '--c': circumference, '--target': arc.target, '--d': `${arc.delay}ms` }}
            />
          ))}
        </svg>
        <div className={styles.donutCenter} aria-hidden="true">
          <div>
            <div className={styles.donutTotal}>
              <CountUp value={total} />
            </div>
            <div className={styles.donutTotalLabel}>Total users</div>
          </div>
        </div>
      </div>
      <ul className={styles.legend}>
        {segments.map((seg) => (
          <li key={seg.key} className={styles.legendRow}>
            <span
              className={`${styles.legendDot} ${seg.key === 'admin' ? styles.legendDotAdmin : styles.legendDotStudent}`}
              aria-hidden="true"
              style={{ background: seg.color }}
            />
            <span className={styles.legendName}>{seg.name}</span>
            <span className={styles.legendCount}>
              {seg.count.toLocaleString('en-IN')}
            </span>
            <span className={styles.legendPct}>
              {total > 0 ? `${Math.round((seg.count / total) * 100)}%` : '—'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
