// components/PageHeader.js — andar wale har page ka ek hi header.
// Back pill ("← Dashboard") + solid page title + subtitle +
// actions. Pehle har page apna header banata tha: 8 roop,
// 4 label, heading 19–51px, kahin gradient kahin emoji nav.
// Ab roop yahin tay hai (styles/globals.css .page-header /
// .page-title / .back-pill); page sirf shabd deta hai.
//
// Props:
//   title     — h1 ka shabd (zaroori)
//   subtitle  — ek-do line ka saaf varnan (optional)
//   backHref  — default '/dashboard'
//   backLabel — default '← Dashboard'; destination alag ho
//               (jaise formulas public hai -> '← Home') toh
//               label bhi wahi batao
//   onBack    — button chahiye (step-back, leave-confirm)
//               toh ye do; backHref ignore hota hai
//   backDisabled — onBack ke saath, jaise leaving state
//   actions   — right side ke control (refresh, coins, search)
import Link from 'next/link';

export default function PageHeader({
  title,
  subtitle,
  backHref = '/dashboard',
  backLabel = '← Dashboard',
  onBack,
  backDisabled = false,
  actions,
}) {
  return (
    <header className="page-header">
      <div className="page-header-top">
        {onBack ? (
          <button
            type="button"
            className="back-pill"
            onClick={onBack}
            disabled={backDisabled}
            aria-busy={backDisabled || undefined}
          >
            {backLabel}
          </button>
        ) : (
          <Link href={backHref} className="back-pill">
            {backLabel}
          </Link>
        )}
        {actions ? <div className="page-header-actions">{actions}</div> : null}
      </div>
      <h1 className="page-title">{title}</h1>
      {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
    </header>
  );
}
