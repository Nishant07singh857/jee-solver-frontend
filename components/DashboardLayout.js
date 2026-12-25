import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import styles from '../styles/Dashboard.module.css';
import dynamic from 'next/dynamic';
import {
  Brain, User, LogOut, ChartLine, CheckCircle2, Clock, Target,
  Camera, BookOpen, ChartColumn, GraduationCap, Layers, Sparkles,
  Swords, Wind, SquareRadical, Store, Trophy, Flame,
  ScanLine, ClipboardCheck, Library, History, ShieldCheck, Home,
} from 'lucide-react';
import { localDateKey } from '../lib/uiLogic';

const VoiceMentor = dynamic(() => import('./VoiceMentor'), { ssr: false });
const NotificationBell = dynamic(() => import('./NotificationBell'), { ssr: false });

const CARDS = [
  { path: 'photo-ai', group: 'solve-doubts', icon: Camera, tone: 'cardBlue', title: 'Photo AI Hub', badge: '3-in-1 ✨', badgeColor: '#4F46E5', description: 'Solve doubts, find mistakes in your attempt & get NCERT-style AI solutions — all in one place.', cta: 'Open Hub →' },
  { path: 'solve', group: 'solve-doubts', icon: ScanLine, tone: 'cardBlue', title: 'Photo Doubt Solver', description: 'Upload a photo of a question and get a step-by-step AI solution. This is the same solver as the first tab inside Photo AI Hub — use whichever you reach first.', cta: 'Solve a doubt →' },
  { path: 'examiner', group: 'solve-doubts', icon: ClipboardCheck, tone: 'cardPurple', title: 'AI Examiner', description: 'Upload your handwritten attempt and find exactly where you went wrong. Also available as a tab inside Photo AI Hub.', cta: 'Check my attempt →' },
  { path: 'practice', group: 'practice-test', icon: BookOpen, tone: 'cardGreen', title: 'Start Practice', description: 'Practice Physics, Chemistry & Maths with AI-generated questions.', cta: 'Practice now →' },
  { path: 'questions', group: 'practice-test', icon: Library, tone: 'cardCyan', title: 'Question Generator & Bank', description: 'Generate AI questions on any topic, or browse the built-in question bank.', cta: 'Open questions →' },
  { path: 'mock-test', group: 'practice-test', icon: Target, tone: 'cardRed', title: 'NTA Mock Test', badge: 'Server-scored', badgeColor: '#DC2626', description: 'NTA-style mock test with server-side scoring. The question bank is still growing — not a full 75-question paper yet.', cta: 'Start Mock Test →' },
  { path: 'progress', group: 'revise-review', icon: ChartColumn, tone: 'cardYellow', title: 'View Progress', description: 'Track your real quiz performance with heatmaps and analytics.', cta: 'View stats →' },
  { path: 'assessment', group: 'practice-test', icon: Brain, tone: 'cardPurple', title: 'Diagnostic Assessment', badge: 'Server-scored', badgeColor: '#6D28D9', description: '29-question diagnostic across Physics, Chemistry and Maths with a subject-wise breakdown. No coins, no rank prediction.', cta: 'Start assessment →' },
  { path: 'ncert-mock', group: 'practice-test', icon: GraduationCap, tone: 'cardGreen', title: 'NCERT Mock Test', badge: 'AI ✨', badgeColor: '#047857', description: 'Generate chapter-wise MCQs for NCERT topics with AI.', cta: 'Generate Test →' },
  { path: 'revision-shorts', group: 'revise-review', icon: Layers, tone: 'cardPink', title: 'Revision Shorts', badge: 'NEW 🔥', badgeColor: '#BE185D', description: 'Swipe through AI flashcards for quick revision.', cta: 'Start Swiping →' },
  { path: 'revision?tab=mistakes', group: 'revise-review', icon: Sparkles, tone: 'cardRed', title: 'Mistake Bank 🧠', description: 'Revise your wrong answers using spaced repetition. Auto-scheduled 3, 7 & 14 days later.', cta: 'Revise now →' },
  { path: 'battle', group: 'practice-test', icon: Swords, tone: 'cardPurple', title: '1v1 Battle', description: 'Quiz battles against other students. Questions come from our built-in bank.', cta: 'Find Match →' },
  { path: 'wellness', group: 'rewards-wellbeing', icon: Wind, tone: 'cardCyan', title: 'Wellness Mode', description: 'Use focus timers and breathing guides to manage stress and study effectively.', cta: 'Relax now →' },
  { path: 'formulas', group: 'revise-review', icon: SquareRadical, tone: 'cardYellow', title: 'Formula Library', description: 'Quick-reference cheat sheets for all Physics, Chemistry & Maths formulas. Search instantly.', cta: 'View formulas →' },
  { path: 'store', group: 'rewards-wellbeing', icon: Store, tone: 'cardYellow', title: 'Rewards Store', badge: 'COINS 🪙', badgeColor: '#B45309', description: 'Spend your hard-earned JEE Coins on avatars and unlockable features.', cta: 'Visit Store →' },
  { path: 'leaderboard', group: 'rewards-wellbeing', icon: Trophy, tone: 'cardYellow', title: '🏆 Leaderboard', description: 'See top JEE warriors ranked by JEE Coins. Win battles and climb to the top!', cta: 'View rankings →' },
  // Panel F3 orphan fix: /results tak pehle koi UI link nahi tha
  // (/solve, /examiner, /questions ke card upar pehle se hain).
  { path: 'results', group: 'revise-review', icon: History, tone: 'cardCyan', title: 'Quiz Results', description: 'See your latest quiz result with explanations, or open a past attempt from your history.', cta: 'View results →' },
];

// Admin card sirf tab judta hai jab backend overview call se
// admin access confirm ho jaaye (pages/dashboard.js probe karta
// hai) — normal user ko link dikha kar 403 nahi khilaya jaata.
// D1/G10: 17 cards ek bheed nahi — 4 samooh, har samooh ka
// saaf kaam. Order yahi hai jis kram mein student sochta hai:
// doubt suljhao -> practice/test -> revise/review -> rewards.
const CARD_GROUPS = [
  { id: 'solve-doubts', title: 'Solve doubts', description: 'Photo AI Hub has all three tools in one place. The direct cards below open the same tools on their own page.' },
  { id: 'practice-test', title: 'Practice and test', description: 'Daily practice, question generation, mocks and battles.' },
  { id: 'revise-review', title: 'Revise and review', description: 'Flashcards, your mistake bank, formulas and past results.' },
  { id: 'rewards-wellbeing', title: 'Rewards and wellbeing', description: 'Coins, rankings and a calmer study break.' },
  { id: 'admin', title: 'Admin', description: 'Only visible with admin access.' },
];

const ADMIN_CARD = { path: 'admin', group: 'admin', icon: ShieldCheck, tone: 'cardPurple', title: 'Admin Panel', badge: 'ADMIN', badgeColor: '#6D28D9', description: 'Review pending questions, see platform counts and the user list.', cta: 'Open admin panel →' };

// Persistent navigation ke 5 main section — desktop par upar
// ki patti (.app-nav), mobile par bottom nav (.app-bottom-nav),
// dono globals.css ke design-system classes se. Active section
// par aria-current="page" + mota text/nishaan (sirf rang nahi).
const NAV_ITEMS = [
  { href: '/dashboard', icon: Home, label: 'Dashboard' },
  { href: '/practice', icon: BookOpen, label: 'Practice' },
  { href: '/revision', icon: Layers, label: 'Revision' },
  { href: '/progress', icon: ChartColumn, label: 'Progress' },
  { href: '/profile', icon: User, label: 'Profile' },
];

function getLast91Days() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Array.from({ length: 91 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (90 - index));
    return localDateKey(date);
  });
}

function HeatmapWidget({ quizDates }) {
  const days = getLast91Days();
  const counts = {};
  (quizDates || []).forEach((value) => {
    const key = localDateKey(value);
    if (key) counts[key] = (counts[key] || 0) + 1;
  });
  const colorFor = (count) => {
    if (!count) return 'rgba(255,255,255,0.05)';
    if (count >= 5) return '#22c55e';
    if (count >= 3) return '#4ade80';
    if (count >= 2) return '#86efac';
    return '#bbf7d0';
  };
  const firstDay = new Date(`${days[0]}T00:00:00`).getDay();
  const paddedDays = [...Array(firstDay).fill(null), ...days];
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);

  return (
    <div>
      <div
        role="img"
        aria-label={`Quiz activity for the last 91 days. ${total} quizzes shown.`}
        style={{ display: 'grid', gridTemplateColumns: 'repeat(13, 1fr)', gap: '3px', overflowX: 'auto', paddingBottom: 4 }}
      >
        {Array.from({ length: 13 }).map((_, week) => (
          <div key={week} style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
            {Array.from({ length: 7 }).map((__, dayOfWeek) => {
              const date = paddedDays[week * 7 + dayOfWeek];
              const count = date ? counts[date] || 0 : 0;
              return (
                <div
                  key={dayOfWeek}
                  title={date ? `${date}: ${count} quiz${count === 1 ? '' : 'zes'}` : undefined}
                  style={{ width: 11, height: 11, borderRadius: 2, background: date ? colorFor(count) : 'transparent' }}
                />
              );
            })}
          </div>
        ))}
      </div>
      <div aria-hidden="true" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, fontSize: 12, color: 'var(--color-text-muted)' }}>
        <span>Less</span>
        {['rgba(255,255,255,0.05)', '#bbf7d0', '#86efac', '#4ade80', '#22c55e'].map((color) => (
          <span key={color} style={{ width: 11, height: 11, borderRadius: 2, background: color }} />
        ))}
        <span>More</span>
      </div>
    </div>
  );
}

export default function DashboardLayout({
  canvasRef,
  error,
  setError,
  stats = {},
  handleCardClick,
  handleLogout,
  logoutBusy = false,
  isAdmin = false,
  quizDates = [],
  dailyStreak = 0,
  weaknesses = [],
  dailyGoal = null,
  onRetry = null,
}) {
  const [retrying, setRetrying] = useState(false);
  const handleRetry = async () => {
    if (!onRetry || retrying) return;
    setRetrying(true);
    try { await onRetry(); } finally { setRetrying(false); }
  };
  const allCards = isAdmin ? [...CARDS, ADMIN_CARD] : CARDS;
  const router = useRouter();
  const pathname = (router && router.pathname) || '/dashboard';
  const statCards = [
    { icon: CheckCircle2, tone: 'statIconGreen', title: 'Problems Solved', value: stats.problemsSolved ?? 0 },
    { icon: Clock, tone: 'statIconYellow', title: 'Time Focused', value: stats.timeFocused ?? '0 Mins' },
    { icon: Target, tone: 'statIconCyan', title: 'Accuracy', value: stats.accuracy ?? '0%' },
  ];

  return (
    <>
      <canvas aria-hidden="true" id="animation-canvas" ref={canvasRef} className={styles.canvas} />
      <div className={styles.container}>
        {error && (
          <div className={styles.errorBanner} role="alert">
            <p>{error}</p>
            <div style={{ display: 'flex', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
              {onRetry && (
                <button type="button" onClick={handleRetry} disabled={retrying} aria-busy={retrying} className={styles.dismissButton}>
                  {retrying ? 'Retrying…' : 'Retry'}
                </button>
              )}
              <button type="button" onClick={() => setError(null)} className={styles.dismissButton} style={{ background: 'transparent', border: '1px solid rgba(254,202,202,0.6)', color: '#fecaca' }}>Dismiss</button>
            </div>
          </div>
        )}

        <nav className={styles.nav} aria-label="Dashboard">
          <Link
            href="/dashboard"
            className={styles.logo}
            aria-current={pathname === '/dashboard' ? 'page' : undefined}
            style={{ textDecoration: 'none', minHeight: 'var(--touch-target)' }}
          >
            <Brain className={styles.logoIcon} aria-hidden="true" />
            <span>JEE Solver</span>
          </Link>
          <div className={styles.navButtons}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--color-warning)', padding: '8px 16px', borderRadius: 'var(--radius-full)', fontWeight: 700, color: '#451a03', marginRight: 10 }}>
              <span aria-hidden="true" style={{ fontSize: '1.25rem' }}>🪙</span>
              <span>{stats.jeeCoins || 0} Coins</span>
            </div>
            <NotificationBell />
            <button type="button" className={styles.navBtn} style={{ width: 'auto', borderRadius: 999, padding: '0 16px', gap: 8, fontWeight: 600 }} onClick={() => handleCardClick('profile')}>
              <User aria-hidden="true" size={18} /> Profile
            </button>
            <button type="button" className={`${styles.navBtn} ${styles.navBtnLogout}`} style={{ width: 'auto', borderRadius: 999, padding: '0 16px', gap: 8, fontWeight: 600 }} onClick={handleLogout} disabled={logoutBusy} aria-busy={logoutBusy}>
              <LogOut aria-hidden="true" size={18} /> {logoutBusy ? 'Logging out…' : 'Log out'}
            </button>
          </div>
        </nav>

        {/* Persistent section navigation (desktop patti;
            mobile par neeche bottom nav, dono ek hi NAV_ITEMS). */}
        <nav className="app-nav" aria-label="Main sections" style={{ marginBottom: 'var(--space-6)' }}>
          {NAV_ITEMS.map(({ href, icon: Icon, label }) => (
            <Link
              key={href}
              href={href}
              className="app-nav-link"
              aria-current={pathname === href ? 'page' : undefined}
            >
              <Icon size={18} aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>

        <header className={styles.header}>
          <h1 className={styles.headerTitle}>Your Dashboard</h1>
          <p className={styles.subtitle}>Welcome back. Let&apos;s conquer your goals for today.</p>
        </header>

        <section className={styles.statsSection} aria-labelledby="dashboard-stats-title">
          <h2 id="dashboard-stats-title" className={styles.statsTitle}>
            <ChartLine aria-hidden="true" /> Your Stats (recent quizzes)
          </h2>
          <div className={styles.statsGrid}>
            {statCards.map(({ icon: Icon, tone, title, value }) => (
              <div key={title} className={styles.statCard}>
                <div className={styles[tone]}><Icon aria-hidden="true" /></div>
                <div>
                  <h3 className={styles.statCardTitle}>{title}</h3>
                  <p className={styles.statCardValue}>{value}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className={styles.insightsGrid} aria-label="Study insights">
          <div className={styles.insightCard}>
            <h2><Flame aria-hidden="true" /> Daily streak</h2>
            <p className={styles.streakValue}>{dailyStreak || 0} day{dailyStreak === 1 ? '' : 's'}</p>
            <p>Your server-recorded study streak.</p>
          </div>
          <div className={styles.insightCard}>
            <h2><Target aria-hidden="true" /> Daily goal</h2>
            {dailyGoal && dailyGoal.goal ? (
              <>
                <p className={styles.streakValue}>{dailyGoal.done} / {dailyGoal.goal} questions</p>
                <div role="progressbar" aria-valuemin={0} aria-valuemax={dailyGoal.goal} aria-valuenow={Math.min(dailyGoal.done, dailyGoal.goal)} aria-label="Daily goal progress" style={{ height: 8, background: 'rgba(255,255,255,0.1)', borderRadius: 4, overflow: 'hidden', margin: '8px 0' }}>
                  <div style={{ height: '100%', width: `${dailyGoal.percent}%`, background: '#22c55e' }} />
                </div>
                <p>{dailyGoal.reached ? 'Goal reached for today. Well done!' : `${dailyGoal.remaining} more question${dailyGoal.remaining === 1 ? '' : 's'} to reach today's goal.`}</p>
              </>
            ) : (
              <p>Set a daily question goal in your profile and it will be tracked here from your quiz results.</p>
            )}
          </div>
          <div className={styles.insightCard}>
            <h2>Quiz activity</h2>
            <HeatmapWidget quizDates={quizDates} />
          </div>
          <div className={styles.insightCard}>
            <h2>Focus areas</h2>
            {weaknesses.length > 0 ? (
              <ul>
                {weaknesses.map((item) => (
                  <li key={`${item.subject}-${item.topic}`}>
                    <strong>{item.topic}</strong>{item.subject ? ` (${item.subject})` : ''} — {item.accuracy}% over {item.attempts} attempts
                  </li>
                ))}
              </ul>
            ) : (
              <p>No weak topic is flagged yet. Complete a few quizzes and this will use your real attempts.</p>
            )}
          </div>
        </section>

        {CARD_GROUPS.map((group) => {
          const groupCards = allCards.filter((card) => card.group === group.id);
          if (groupCards.length === 0) return null;
          const headingId = `dashboard-group-${group.id}`;
          return (
            <section key={group.id} aria-labelledby={headingId}>
              <h2 id={headingId} style={{ fontSize: '1.4rem', margin: '40px 0 6px' }}>{group.title}</h2>
              <p style={{ color: 'var(--color-text-muted)', margin: '0 0 4px', lineHeight: 1.5 }}>{group.description}</p>
              <div className={styles.dashboardGrid} style={{ margin: '20px 0 8px' }}>
                {groupCards.map(({ path, icon: Icon, tone, title, badge, badgeColor, description, cta }) => (
                  <button type="button" key={path} aria-label={`${title}. ${cta.replace(' →', '')}`} className={`${styles.dashboardCard} ${styles[tone] || ''}`} onClick={() => handleCardClick(path)}>
                    <span className={styles.cardIcon}><Icon aria-hidden="true" /></span>
                    <span className={styles.cardTitle} style={{ display: 'block' }}>
                      {title}
                      {badge && <span className="badge" style={{ background: badgeColor, color: 'var(--white)', marginLeft: 8, verticalAlign: 'middle' }}>{badge}</span>}
                    </span>
                    <span className={styles.cardDescription} style={{ display: 'block' }}>{description}</span>
                    <span className={styles.cardCta} style={{ display: 'block' }}>{cta}</span>
                  </button>
                ))}
              </div>
            </section>
          );
        })}

        <footer className={styles.footer}>
          <p>© {new Date().getFullYear()} NISHANT SINGH RAGHUVANSHI</p>
        </footer>
        {/* Mobile bottom nav ke neeche content na chhupe */}
        <div className="app-bottom-nav-spacer" aria-hidden="true" />
      </div>

      {/* Mobile bottom navigation — 5 main section, safe-area
          padding globals.css mein hai. */}
      <nav className="app-bottom-nav" aria-label="Main sections">
        {NAV_ITEMS.map(({ href, icon: Icon, label }) => (
          <Link
            key={href}
            href={href}
            className="app-bottom-nav-link"
            aria-current={pathname === href ? 'page' : undefined}
          >
            <Icon size={22} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
      <div className="dashboard-voice-mentor">
        <VoiceMentor />
      </div>
      <style jsx global>{`
        /* Mobile: VoiceMentor FAB (bottom:30px) bottom nav
           (56px + safe-area) ke upar tairta tha aur nav ke
           dahine hisse ko dhakta tha. Dashboard par use nav
           ke upar uthao aur content spacer bhi badhao taaki
           aakhri card/footer FAB ke neeche na chhupe. */
        @media (max-width: 768px) {
          .dashboard-voice-mentor > div {
            bottom: calc(72px + env(safe-area-inset-bottom)) !important;
          }
          .app-bottom-nav-spacer {
            height: calc(148px + env(safe-area-inset-bottom));
          }
        }
      `}</style>
    </>
  );
}
