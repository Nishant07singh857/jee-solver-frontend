import React from 'react';
import styles from '../styles/Dashboard.module.css';
import dynamic from 'next/dynamic';
import {
  Brain, User, LogOut, ChartLine, CheckCircle2, Clock, Target,
  Camera, BookOpen, ChartColumn, GraduationCap, Layers, Sparkles,
  Swords, Wind, SquareRadical, Store, Trophy, Flame,
  ScanLine, ClipboardCheck, Library, History, ShieldCheck,
} from 'lucide-react';
import { localDateKey } from '../lib/uiLogic';

const VoiceMentor = dynamic(() => import('./VoiceMentor'), { ssr: false });
const NotificationBell = dynamic(() => import('./NotificationBell'), { ssr: false });

const CARDS = [
  { path: 'photo-ai', icon: Camera, tone: 'cardBlue', title: 'Photo AI Hub', badge: '3-in-1 ✨', badgeColor: '#6366f1', description: 'Solve doubts, find mistakes in your attempt & get NCERT-style AI solutions — all in one place.', cta: 'Open Hub →' },
  { path: 'solve', icon: ScanLine, tone: 'cardBlue', title: 'Photo Doubt Solver', description: 'Upload a photo of a question and get a step-by-step AI solution.', cta: 'Solve a doubt →' },
  { path: 'examiner', icon: ClipboardCheck, tone: 'cardPurple', title: 'AI Examiner', description: 'Upload your handwritten attempt and find exactly where you went wrong.', cta: 'Check my attempt →' },
  { path: 'practice', icon: BookOpen, tone: 'cardGreen', title: 'Start Practice', description: 'Practice Physics, Chemistry & Maths with AI-generated questions.', cta: 'Practice now →' },
  { path: 'questions', icon: Library, tone: 'cardCyan', title: 'Question Generator & Bank', description: 'Generate AI questions on any topic, or browse the built-in question bank.', cta: 'Open questions →' },
  { path: 'mock-test', icon: Target, tone: 'cardRed', title: 'NTA Mock Test', badge: 'Server-scored', badgeColor: '#ef4444', description: 'NTA-style mock test with server-side scoring. The question bank is still growing — not a full 75-question paper yet.', cta: 'Start Mock Test →' },
  { path: 'progress', icon: ChartColumn, tone: 'cardYellow', title: 'View Progress', description: 'Track your real quiz performance with heatmaps and analytics.', cta: 'View stats →' },
  { path: 'assessment', icon: Brain, tone: 'cardPurple', title: 'Diagnostic Assessment', badge: 'Server-scored', badgeColor: '#7c3aed', description: '29-question diagnostic across Physics, Chemistry and Maths with a subject-wise breakdown. No coins, no rank prediction.', cta: 'Start assessment →' },
  { path: 'ncert-mock', icon: GraduationCap, tone: 'cardGreen', title: 'NCERT Mock Test', badge: 'AI ✨', badgeColor: '#10b981', description: 'Generate chapter-wise MCQs for NCERT topics with AI.', cta: 'Generate Test →' },
  { path: 'revision-shorts', icon: Layers, tone: 'cardPink', title: 'Revision Shorts', badge: 'NEW 🔥', badgeColor: '#db2777', description: 'Swipe through AI flashcards for quick revision.', cta: 'Start Swiping →' },
  { path: 'revision?tab=mistakes', icon: Sparkles, tone: 'cardRed', title: 'Mistake Bank 🧠', description: 'Revise your wrong answers using spaced repetition. Auto-scheduled 3, 7 & 14 days later.', cta: 'Revise now →' },
  { path: 'battle', icon: Swords, tone: 'cardPurple', title: '1v1 Battle', description: 'Quiz battles against other students. Questions come from our built-in bank.', cta: 'Find Match →' },
  { path: 'wellness', icon: Wind, tone: 'cardCyan', title: 'Wellness Mode', description: 'Use focus timers and breathing guides to manage stress and study effectively.', cta: 'Relax now →' },
  { path: 'formulas', icon: SquareRadical, tone: 'cardYellow', title: 'Formula Library', description: 'Quick-reference cheat sheets for all Physics, Chemistry & Maths formulas. Search instantly.', cta: 'View formulas →' },
  { path: 'store', icon: Store, tone: 'cardYellow', title: 'Rewards Store', badge: 'COINS 🪙', badgeColor: '#f59e0b', description: 'Spend your hard-earned JEE Coins on avatars and unlockable features.', cta: 'Visit Store →' },
  { path: 'leaderboard', icon: Trophy, tone: 'cardYellow', title: '🏆 Leaderboard', description: 'See top JEE warriors ranked by JEE Coins. Win battles and climb to the top!', cta: 'View rankings →' },
  // Panel F3 orphan fix: /results tak pehle koi UI link nahi tha
  // (/solve, /examiner, /questions ke card upar pehle se hain).
  { path: 'results', icon: History, tone: 'cardCyan', title: 'Quiz Results', description: 'See your latest quiz result with explanations, or open a past attempt from your history.', cta: 'View results →' },
];

// Admin card sirf tab judta hai jab backend overview call se
// admin access confirm ho jaaye (pages/dashboard.js probe karta
// hai) — normal user ko link dikha kar 403 nahi khilaya jaata.
const ADMIN_CARD = { path: 'admin', icon: ShieldCheck, tone: 'cardPurple', title: 'Admin Panel', badge: 'ADMIN', badgeColor: '#7c3aed', description: 'Review pending questions, see platform counts and the user list.', cta: 'Open admin panel →' };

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
      <div aria-hidden="true" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, fontSize: 11, color: '#94a3b8' }}>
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
}) {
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
            <p>Error: {error}</p>
            <button type="button" onClick={() => setError(null)} className={styles.dismissButton}>Dismiss</button>
          </div>
        )}

        <nav className={styles.nav} aria-label="Dashboard">
          <div className={styles.logo}>
            <Brain className={styles.logoIcon} aria-hidden="true" />
            <span>AI Analytics</span>
          </div>
          <div className={styles.navButtons}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'linear-gradient(135deg, #f59e0b, #fbbf24)', padding: '8px 16px', borderRadius: 30, boxShadow: '0 4px 15px rgba(245,158,11,0.3)', fontWeight: 900, color: '#78350f', marginRight: 10 }}>
              <span aria-hidden="true" style={{ fontSize: '1.2rem' }}>🪙</span>
              <span>{stats.jeeCoins || 0} Coins</span>
            </div>
            <NotificationBell />
            <button type="button" aria-label="Open your profile" className={styles.navBtn} onClick={() => handleCardClick('profile')}><User aria-hidden="true" /></button>
            <button type="button" aria-label="Log out" className={`${styles.navBtn} ${styles.navBtnLogout}`} onClick={handleLogout} disabled={logoutBusy} aria-busy={logoutBusy}>
              <LogOut aria-hidden="true" />
            </button>
          </div>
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

        <div className={styles.dashboardGrid}>
          {(isAdmin ? [...CARDS, ADMIN_CARD] : CARDS).map(({ path, icon: Icon, tone, title, badge, badgeColor, description, cta }) => (
            <button type="button" key={path} className={`${styles.dashboardCard} ${styles[tone] || ''}`} onClick={() => handleCardClick(path)}>
              <span className={styles.cardIcon}><Icon aria-hidden="true" /></span>
              <span className={styles.cardTitle} style={{ display: 'block' }}>
                {title}
                {badge && <span style={{ background: badgeColor, color: 'white', padding: '2px 6px', borderRadius: 12, fontSize: '0.65rem', fontWeight: 'bold', marginLeft: 8, verticalAlign: 'middle' }}>{badge}</span>}
              </span>
              <span className={styles.cardDescription} style={{ display: 'block' }}>{description}</span>
              <span className={styles.cardCta} style={{ display: 'block' }}>{cta}</span>
            </button>
          ))}
        </div>

        <footer className={styles.footer}>
          <p>© {new Date().getFullYear()} NISHANT SINGH RAGHUVANSHI</p>
        </footer>
      </div>
      <VoiceMentor />
    </>
  );
}
