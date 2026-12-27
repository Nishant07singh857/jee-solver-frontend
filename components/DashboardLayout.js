import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import styles from '../styles/Dashboard.module.css';
import dynamic from 'next/dynamic';
import {
  Brain, User, LogOut, CheckCircle2, Target, Search,
  Camera, BookOpen, ChartColumn, GraduationCap, Layers, Sparkles,
  Swords, Wind, SquareRadical, Store, Trophy, Flame,
  ScanLine, ClipboardCheck, Library, History, ShieldCheck, Home,
  Coins, Play, Pause, Square, Check, TrendingUp, Timer,
} from 'lucide-react';
import { localDateKey } from '../lib/uiLogic';
import ThemeToggle from './ThemeToggle';

const VoiceMentor = dynamic(() => import('./VoiceMentor'), { ssr: false });
const NotificationBell = dynamic(() => import('./NotificationBell'), { ssr: false });

const CARDS = [
  { path: 'photo-ai', group: 'solve-doubts', icon: Camera, tone: 'cardBlue', title: 'Photo AI Hub', badge: '3-in-1 ✨', badgeColor: '#2563EB', description: 'Solve doubts, find mistakes in your attempt & get NCERT-style AI solutions — all in one place.', cta: 'Open Hub →' },
  { path: 'solve', group: 'solve-doubts', icon: ScanLine, tone: 'cardBlue', title: 'Photo Doubt Solver', description: 'Upload a photo of a question and get a step-by-step AI solution. This is the same solver as the first tab inside Photo AI Hub — use whichever you reach first.', cta: 'Solve a doubt →' },
  { path: 'examiner', group: 'solve-doubts', icon: ClipboardCheck, tone: 'cardBlue', title: 'AI Examiner', description: 'Upload your handwritten attempt and find exactly where you went wrong. Also available as a tab inside Photo AI Hub.', cta: 'Check my attempt →' },
  { path: 'practice', group: 'practice-test', icon: BookOpen, tone: 'cardGreen', title: 'Start Practice', description: 'Practice Physics, Chemistry & Maths with AI-generated questions.', cta: 'Practice now →' },
  { path: 'questions', group: 'practice-test', icon: Library, tone: 'cardCyan', title: 'Question Generator & Bank', description: 'Generate AI questions on any topic, or browse the built-in question bank.', cta: 'Open questions →' },
  { path: 'mock-test', group: 'practice-test', icon: Target, tone: 'cardBlue', title: 'NTA Mock Test', badge: 'Server-scored', badgeColor: '#0B2A5B', description: 'NTA-style mock test with server-side scoring. The question bank is still growing — not a full 75-question paper yet.', cta: 'Start Mock Test →' },
  { path: 'progress', group: 'revise-review', icon: ChartColumn, tone: 'cardYellow', title: 'View Progress', description: 'Track your real quiz performance with weekly activity and analytics.', cta: 'View stats →' },
  { path: 'assessment', group: 'practice-test', icon: Brain, tone: 'cardBlue', title: 'Diagnostic Assessment', badge: 'Server-scored', badgeColor: '#0B2A5B', description: '29-question diagnostic across Physics, Chemistry and Maths with a subject-wise breakdown. No coins, no rank prediction.', cta: 'Start assessment →' },
  { path: 'ncert-mock', group: 'practice-test', icon: GraduationCap, tone: 'cardGreen', title: 'NCERT Mock Test', badge: 'AI ✨', badgeColor: '#0F766E', description: 'Generate chapter-wise MCQs for NCERT topics with AI.', cta: 'Generate Test →' },
  { path: 'revision-shorts', group: 'revise-review', icon: Layers, tone: 'cardGreen', title: 'Revision Shorts', badge: 'NEW 🔥', badgeColor: '#0F766E', description: 'Swipe through AI flashcards for quick revision.', cta: 'Start Swiping →' },
  { path: 'revision?tab=mistakes', group: 'revise-review', icon: Sparkles, tone: 'cardBlue', title: 'Mistake Bank 🧠', description: 'Revise your wrong answers using spaced repetition. Auto-scheduled 3, 7 & 14 days later.', cta: 'Revise now →' },
  { path: 'battle', group: 'practice-test', icon: Swords, tone: 'cardBlue', title: '1v1 Battle', description: 'Quiz battles against other students. Questions come from our built-in bank.', cta: 'Find Match →' },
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

const ADMIN_CARD = { path: 'admin', group: 'admin', icon: ShieldCheck, tone: 'cardBlue', title: 'Admin Panel', badge: 'ADMIN', badgeColor: '#0B2A5B', description: 'Review pending questions, see platform counts and the user list.', cta: 'Open admin panel →' };

// Persistent navigation ke 5 main section — desktop par safed
// sidebar (.app-nav), tablet par pill patti, mobile par bottom
// nav (.app-bottom-nav). Active section par aria-current="page"
// + navy bhara hua (sirf rang nahi).
const NAV_ITEMS = [
  { href: '/dashboard', icon: Home, label: 'Dashboard' },
  { href: '/practice', icon: BookOpen, label: 'Practice' },
  { href: '/revision', icon: Layers, label: 'Revision' },
  { href: '/progress', icon: ChartColumn, label: 'Progress' },
  { href: '/profile', icon: User, label: 'Profile' },
];

// Sidebar WORKSPACE: asal feature shortcuts, pastel tile ke saath.
const WORKSPACE_ITEMS = [
  { path: 'photo-ai', icon: Camera, label: 'Photo AI Hub', tile: { background: '#E3ECFE', color: '#2563EB' } },
  { path: 'mock-test', icon: Target, label: 'NTA Mock Test', tile: { background: '#E3ECFE', color: '#1D4ED8' } },
  { path: 'revision-shorts', icon: Layers, label: 'Revision Shorts', tile: { background: '#CCFBF1', color: '#0F766E' } },
  { path: 'store', icon: Store, label: 'Rewards Store', tile: { background: '#FEF3C7', color: '#B45309' } },
];

const SUBJECT_CHIP = {
  Physics: 'chipBlue',
  Chemistry: 'chipGreen',
  Maths: 'chipPurple',
  Mathematics: 'chipPurple',
};

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Bada bold number count-up ke saath; reduced-motion par seedha asal value.
function CountUp({ value, suffix = '' }) {
  const target = Number(value) || 0;
  const [shown, setShown] = useState(0);
  const fromRef = useRef(0);

  useEffect(() => {
    const from = fromRef.current;
    let raf = 0;
    const start = performance.now();
    // Reduced-motion (ya value wahi) par ek hi frame mein asal value.
    const duration = prefersReducedMotion() || from === target ? 0 : 900;
    const tick = (now) => {
      const t = duration === 0 ? 1 : Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const current = Math.round(from + (target - from) * eased);
      fromRef.current = current;
      setShown(current);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  return <>{shown.toLocaleString('en-IN')}{suffix}</>;
}

function parsePercent(text) {
  const match = String(text ?? '').match(/(\d+(?:\.\d+)?)/);
  if (!match) return 0;
  return Math.max(0, Math.min(100, Math.round(Number(match[1]))));
}

// Pichhle 7 din ki asal quiz activity (quizDates se); khaali din 0 hi dikhta hai.
function lastSevenDays(quizDates) {
  const counts = {};
  (quizDates || []).forEach((value) => {
    const key = localDateKey(value);
    if (key) counts[key] = (counts[key] || 0) + 1;
  });
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (6 - index));
    const key = localDateKey(date);
    return {
      key,
      label: index === 6 ? 'Today' : dayNames[date.getDay()],
      count: counts[key] || 0,
      isToday: index === 6,
    };
  });
}

function StudyOverview({ quizDates }) {
  const days = lastSevenDays(quizDates);
  const total = days.reduce((sum, day) => sum + day.count, 0);
  const max = Math.max(1, ...days.map((day) => day.count));
  return (
    <section className={`${styles.bentoCard} ${styles.span7} ${styles.rise}`} style={{ animationDelay: '0.18s' }} aria-labelledby="study-overview-title">
      <div className={styles.cardHead}>
        <h2 id="study-overview-title" className={styles.cardHeadTitle}>
          <ChartColumn aria-hidden="true" size={20} color="#2563EB" /> Study overview
        </h2>
        <span className={styles.headChip}>{total} quiz{total === 1 ? '' : 'zes'} · last 7 days</span>
      </div>
      <div
        className={styles.chartArea}
        role="img"
        aria-label={`Quizzes completed in the last 7 days: ${days.map((day) => `${day.label} ${day.count}`).join(', ')}.`}
      >
        {days.map((day, index) => (
          <div key={day.key} className={styles.barCol}>
            <span className={`${styles.barValue} ${day.count === 0 ? styles.barValueZero : ''}`}>{day.count}</span>
            <div className={styles.barTrack}>
              <div
                className={`${styles.bar} ${day.isToday ? styles.barToday : day.count > 0 ? styles.barActive : ''}`}
                style={{
                  height: day.count === 0 ? '10px' : `${Math.max(16, (day.count / max) * 100)}%`,
                  animationDelay: `${0.25 + index * 0.07}s`,
                }}
              />
            </div>
          </div>
        ))}
      </div>
      <div className={styles.chartDays} aria-hidden="true">
        {days.map((day) => (
          <span key={day.key} className={`${styles.chartDay} ${day.isToday ? styles.chartDayToday : ''}`}>{day.label}</span>
        ))}
      </div>
      <p className={styles.chartNote}>
        {total > 0
          ? 'Each pill is the number of quizzes you actually completed that day.'
          : 'No quizzes in the last 7 days yet — finish one practice quiz and today’s pill will rise.'}
      </p>
    </section>
  );
}

function TodaysTasks({ dailyGoal, weaknesses, handleCardClick }) {
  const tasks = [];
  if (dailyGoal && dailyGoal.goal) {
    tasks.push({
      id: 'daily-goal',
      title: `Solve ${dailyGoal.goal} questions today`,
      meta: dailyGoal.reached
        ? `${dailyGoal.done}/${dailyGoal.goal} done — goal reached`
        : `${dailyGoal.done}/${dailyGoal.goal} done · ${dailyGoal.remaining} to go`,
      chip: 'Daily goal',
      chipClass: 'chipBlue',
      done: Boolean(dailyGoal.reached),
      action: 'practice',
    });
  }
  (weaknesses || []).forEach((item) => {
    tasks.push({
      id: `weak-${item.subject}-${item.topic}`,
      title: `Revise ${item.topic}`,
      meta: `${item.accuracy}% accuracy · ${item.attempts} attempts`,
      chip: item.subject || 'Focus area',
      chipClass: SUBJECT_CHIP[item.subject] || 'chipOrange',
      done: false,
      action: 'revision?tab=mistakes',
    });
  });

  return (
    <section className={`${styles.bentoCard} ${styles.span5} ${styles.rise}`} style={{ animationDelay: '0.24s' }} aria-labelledby="todays-tasks-title">
      <div className={styles.cardHead}>
        <h2 id="todays-tasks-title" className={styles.cardHeadTitle}>
          <CheckCircle2 aria-hidden="true" size={20} color="#2563EB" /> Today’s tasks
        </h2>
        {tasks.length > 0 && (
          <span className={styles.headChip}>{tasks.filter((task) => task.done).length}/{tasks.length} done</span>
        )}
      </div>
      {tasks.length > 0 ? (
        <ul className={styles.taskList}>
          {tasks.map((task) => (
            <li key={task.id}>
              <button
                type="button"
                className={styles.taskRow}
                onClick={() => handleCardClick(task.action)}
                aria-label={`${task.title}. ${task.meta}. Open.`}
              >
                <span className={`${styles.taskCheck} ${task.done ? styles.taskCheckDone : ''}`} aria-hidden="true">
                  {task.done && <Check size={15} strokeWidth={3.5} />}
                </span>
                <span className={styles.taskMain}>
                  <span className={`${styles.taskTitle} ${task.done ? styles.taskTitleDone : ''}`}>{task.title}</span>
                  <span className={styles.taskMeta}>{task.meta}</span>
                </span>
                <span className={`${styles.pastelChip} ${styles[task.chipClass]}`}>{task.chip}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className={styles.emptyState}>
          <p>
            No tasks yet. Set a daily question goal in your profile, or complete a few
            quizzes — your real focus areas will appear here.
          </p>
          <div className={styles.emptyActions}>
            <button type="button" className={styles.navyBtn} onClick={() => handleCardClick('practice')}>
              Start practice
            </button>
            <button type="button" className={styles.ghostBtn} onClick={() => handleCardClick('profile')}>
              Set daily goal
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function ProgressDonut({ dailyGoal, accuracy, handleCardClick }) {
  const hasGoal = Boolean(dailyGoal && dailyGoal.goal);
  const percent = hasGoal
    ? Math.max(0, Math.min(100, dailyGoal.percent || 0))
    : parsePercent(accuracy);
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - percent / 100);

  return (
    <section className={`${styles.bentoCard} ${styles.span4} ${styles.rise}`} style={{ animationDelay: '0.3s' }} aria-labelledby="progress-donut-title">
      <div className={styles.cardHead}>
        <h2 id="progress-donut-title" className={styles.cardHeadTitle}>
          <Target aria-hidden="true" size={20} color="#2563EB" /> {hasGoal ? 'Daily goal progress' : 'Your accuracy'}
        </h2>
      </div>
      <div className={styles.donutWrap}>
        <div
          className={styles.donutBox}
          role="img"
          aria-label={hasGoal
            ? `Daily goal ${percent}% complete. ${dailyGoal.done} of ${dailyGoal.goal} questions done.`
            : `Overall accuracy ${percent} percent from your recent quizzes.`}
        >
          <svg className={styles.donutSvg} width="148" height="148" viewBox="0 0 148 148" aria-hidden="true">
            <circle className={styles.donutTrack} cx="74" cy="74" r={radius} fill="none" stroke="var(--app-card-2)" strokeWidth="15" />
            <circle
              cx="74" cy="74" r={radius} fill="none"
              stroke="url(#donutGradient)" strokeWidth="15" strokeLinecap="round"
              strokeDasharray={circumference} strokeDashoffset={offset}
              style={{ transition: 'stroke-dashoffset 1s cubic-bezier(0.22, 0.61, 0.36, 1)' }}
            />
            <defs>
              <linearGradient id="donutGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop className={styles.donutStopA} offset="0%" stopColor="#3B82F6" />
                <stop className={styles.donutStopB} offset="100%" stopColor="var(--app-blue-text)" />
              </linearGradient>
            </defs>
          </svg>
          <div className={styles.donutCenter} aria-hidden="true">
            <span className={styles.donutValue}><CountUp value={percent} suffix="%" /></span>
            <span className={styles.donutLabel}>{hasGoal ? 'of today’s goal' : 'overall accuracy'}</span>
          </div>
        </div>
        <div className={styles.legend}>
          {hasGoal ? (
            <>
              <div className={styles.legendRow}>
                <span className={styles.legendDot} style={{ background: '#2563EB' }} aria-hidden="true" />
                Done
                <span className={styles.legendValue}>{dailyGoal.done} questions</span>
              </div>
              <div className={styles.legendRow}>
                <span className={styles.legendDot} style={{ background: 'var(--app-card-2)', border: '1px solid var(--app-border-strong)' }} aria-hidden="true" />
                Remaining
                <span className={styles.legendValue}>{dailyGoal.remaining} questions</span>
              </div>
              <p className={styles.legendNote}>
                {dailyGoal.reached
                  ? 'Goal reached for today. Well done!'
                  : 'Counted from the quizzes you complete today.'}
              </p>
            </>
          ) : (
            <>
              <div className={styles.legendRow}>
                <span className={styles.legendDot} style={{ background: '#2563EB' }} aria-hidden="true" />
                Accuracy
                <span className={styles.legendValue}>{percent}%</span>
              </div>
              <p className={styles.legendNote}>
                From your recent quizzes. Set a daily goal and this ring will track today instead.
              </p>
              <button type="button" className={styles.ghostBtn} onClick={() => handleCardClick('profile')}>
                Set daily goal
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

// Local session timer — sirf is page par tick karta hai,
// kahin save nahi hota, isliye label saaf hai.
function StudyTracker() {
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const accumulatedRef = useRef(0);
  const startedAtRef = useRef(null);

  useEffect(() => {
    if (!running) return undefined;
    const interval = setInterval(() => {
      setElapsed(accumulatedRef.current + (Date.now() - startedAtRef.current) / 1000);
    }, 200);
    return () => clearInterval(interval);
  }, [running]);

  const start = () => {
    startedAtRef.current = Date.now();
    setRunning(true);
  };
  const pause = () => {
    accumulatedRef.current += (Date.now() - startedAtRef.current) / 1000;
    setElapsed(accumulatedRef.current);
    setRunning(false);
  };
  const stop = () => {
    accumulatedRef.current = 0;
    startedAtRef.current = null;
    setElapsed(0);
    setRunning(false);
  };

  const totalSeconds = Math.floor(elapsed);
  const hh = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
  const mm = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
  const ss = String(totalSeconds % 60).padStart(2, '0');
  const stateLabel = running ? 'Focusing now' : elapsed > 0 ? 'Paused' : 'Ready when you are';

  return (
    <section className={`${styles.bentoCard} ${styles.trackerCard} ${styles.span4} ${styles.rise}`} style={{ animationDelay: '0.36s' }} aria-labelledby="study-tracker-title">
      <div className={styles.cardHead}>
        <h2 id="study-tracker-title" className={styles.cardHeadTitle}>
          <Timer aria-hidden="true" size={20} color="#93C5FD" /> Study time tracker
        </h2>
        <span className={styles.trackerChip}>Session timer</span>
      </div>
      <p className={styles.trackerTime} role="timer" aria-label={`Session timer ${hh} hours ${mm} minutes ${ss} seconds`}>
        {hh}:{mm}:{ss}
      </p>
      <p className={styles.trackerNote}>
        Times this study session on this page only — it is not saved to your account.
      </p>
      <div className={styles.trackerControls}>
        {running ? (
          <button type="button" className={`${styles.roundBtn} ${styles.roundBtnPrimary}`} onClick={pause} aria-label="Pause session timer">
            <Pause aria-hidden="true" size={24} fill="currentColor" />
          </button>
        ) : (
          <button type="button" className={`${styles.roundBtn} ${styles.roundBtnPrimary}`} onClick={start} aria-label={elapsed > 0 ? 'Resume session timer' : 'Start session timer'}>
            <Play aria-hidden="true" size={24} fill="currentColor" />
          </button>
        )}
        <button
          type="button"
          className={`${styles.roundBtn} ${styles.roundBtnGhost}`}
          onClick={stop}
          disabled={elapsed === 0 && !running}
          aria-label="Stop and reset session timer"
        >
          <Square aria-hidden="true" size={20} fill="currentColor" />
        </button>
        <span className={styles.trackerState} role="status">
          {running && <span className={styles.pulseDot} aria-hidden="true" />}
          {stateLabel}
        </span>
      </div>
    </section>
  );
}

// Quiz activity: GitHub-jaisi heatmap ki jagah premium weekly
// rhythm card — pichhle 4 hafte, asal quizDates se, nakli nahi.
function WeeklyActivity({ quizDates }) {
  const counts = {};
  (quizDates || []).forEach((value) => {
    const key = localDateKey(value);
    if (key) counts[key] = (counts[key] || 0) + 1;
  });
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const weeks = Array.from({ length: 4 }, (_, weekIndex) => {
    const days = Array.from({ length: 7 }, (_, dayIndex) => {
      const date = new Date(today);
      date.setDate(today.getDate() - ((3 - weekIndex) * 7 + (6 - dayIndex)));
      const key = localDateKey(date);
      return { key, count: counts[key] || 0 };
    });
    return {
      label: weekIndex === 3 ? 'This week' : `${3 - weekIndex} week${3 - weekIndex === 1 ? '' : 's'} ago`,
      days,
      total: days.reduce((sum, day) => sum + day.count, 0),
      activeDays: days.filter((day) => day.count > 0).length,
    };
  });
  const total = weeks.reduce((sum, week) => sum + week.total, 0);
  const activeDays = weeks.reduce((sum, week) => sum + week.activeDays, 0);
  const maxWeek = Math.max(1, ...weeks.map((week) => week.total));
  const bestDay = Math.max(0, ...weeks.flatMap((week) => week.days.map((day) => day.count)));

  return (
    <section className={`${styles.bentoCard} ${styles.span4} ${styles.rise}`} style={{ animationDelay: '0.42s' }} aria-labelledby="quiz-activity-title">
      <div className={styles.cardHead}>
        <h2 id="quiz-activity-title" className={styles.cardHeadTitle}>
          <Flame aria-hidden="true" size={20} color="#F59E0B" /> Quiz activity
        </h2>
        <span className={styles.headChip}>{total} in 4 weeks</span>
      </div>
      <div
        className={styles.weekList}
        role="img"
        aria-label={`Quiz activity for the last 4 weeks: ${weeks.map((week) => `${week.label} ${week.total} quizzes on ${week.activeDays} active days`).join(', ')}.`}
      >
        {weeks.map((week, index) => (
          <div key={week.label} className={styles.weekRow}>
            <span className={styles.weekLabel}>{week.label}</span>
            <div className={styles.weekTrack}>
              <div
                className={`${styles.weekFill} ${index === 3 ? styles.weekFillNow : ''}`}
                style={{ width: week.total === 0 ? '6px' : `${Math.max(10, (week.total / maxWeek) * 100)}%`, animationDelay: `${0.45 + index * 0.08}s` }}
              />
            </div>
            <span className={styles.weekCount}>{week.total}</span>
          </div>
        ))}
      </div>
      <div className={styles.weekStats}>
        <span><strong>{activeDays}</strong> active days</span>
        <span><strong>{bestDay}</strong> best day</span>
        <span><strong>{total}</strong> quizzes</span>
      </div>
      <p className={styles.chartNote}>
        {total > 0
          ? 'Your real weekly rhythm from completed quizzes — keep this week on top.'
          : 'No quizzes in the last 4 weeks yet — finish one and this week will light up.'}
      </p>
    </section>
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
  const [query, setQuery] = useState('');
  const searchRef = useRef(null);
  const handleRetry = async () => {
    if (!onRetry || retrying) return;
    setRetrying(true);
    try { await onRetry(); } finally { setRetrying(false); }
  };
  const allCards = isAdmin ? [...CARDS, ADMIN_CARD] : CARDS;
  const router = useRouter();
  const pathname = (router && router.pathname) || '/dashboard';

  // Cmd/Ctrl+K search par le jaata hai (reel wala pill search, asal kaam ke saath).
  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (searchRef.current) searchRef.current.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const normalizedQuery = query.trim().toLowerCase();
  const visibleCards = normalizedQuery
    ? allCards.filter((card) => `${card.title} ${card.description}`.toLowerCase().includes(normalizedQuery))
    : allCards;

  const statCards = [
    {
      icon: Coins, tone: 'statIconGold', navy: true, title: 'JEE Coins',
      value: stats.jeeCoins || 0, suffix: '',
      chip: 'Rewards Store →', chipAction: 'store',
      sub: 'Earn more with quizzes & battles',
    },
    {
      icon: Flame, tone: 'statIconOrange', title: 'Day streak',
      value: dailyStreak || 0, suffix: '',
      chip: 'Server-recorded', chipClass: 'deltaChipOrange',
      sub: dailyStreak === 1 ? '1 day of studying in a row' : `${dailyStreak || 0} days of studying in a row`,
    },
    {
      icon: CheckCircle2, tone: 'statIconGreen', title: 'Problems solved',
      value: stats.problemsSolved ?? 0, suffix: '',
      chip: stats.timeFocused ?? '0 Mins', chipClass: 'deltaChipGreen',
      sub: 'Time focused on recent quizzes',
    },
    {
      icon: Target, tone: 'statIconBlue', title: 'Accuracy',
      value: parsePercent(stats.accuracy ?? '0%'), suffix: '%',
      chip: weaknesses.length > 0 ? `${weaknesses.length} focus area${weaknesses.length === 1 ? '' : 's'}` : 'Recent quizzes',
      sub: 'Across your recent quizzes',
    },
  ];

  const navLinks = NAV_ITEMS.map(({ href, icon: Icon, label }) => (
    <Link
      key={href}
      href={href}
      className="app-nav-link"
      aria-current={pathname === href ? 'page' : undefined}
    >
      <Icon size={18} aria-hidden="true" />
      {label}
    </Link>
  ));

  return (
    <div className={styles.shell}>
      <canvas aria-hidden="true" id="animation-canvas" ref={canvasRef} className={styles.canvas} />

      {/* Safed sidebar — logo, MENU, WORKSPACE, neeche navy promo */}
      <aside className={styles.sidebar}>
        <Link
          href="/dashboard"
          className={styles.logo}
          aria-current={pathname === '/dashboard' ? 'page' : undefined}
        >
          <span className={styles.logoMark}>
            <Brain className={styles.logoIcon} aria-hidden="true" />
          </span>
          <span>JEE Solver</span>
        </Link>

        <p className={styles.sideLabel}>MENU</p>
        <nav className="app-nav" aria-label="Main sections">
          {navLinks}
        </nav>

        <p className={styles.sideLabel}>WORKSPACE</p>
        <div>
          {WORKSPACE_ITEMS.map(({ path, icon: Icon, label, tile }) => (
            <button key={path} type="button" className={styles.sideLink} onClick={() => handleCardClick(path)}>
              <span className={styles.sideDot} style={tile}>
                <Icon size={16} aria-hidden="true" />
              </span>
              {label}
            </button>
          ))}
        </div>

        <div className={styles.sidePromo}>
          <p className={styles.sidePromoTitle}>
            <Flame aria-hidden="true" size={19} color="#FDBA74" />
            {dailyStreak || 0} {dailyStreak === 1 ? 'day' : 'days'} streak
          </p>
          <p className={styles.sidePromoText}>
            {dailyGoal && dailyGoal.goal
              ? dailyGoal.reached
                ? 'Today’s goal is complete. Keep the streak alive tomorrow.'
                : `${dailyGoal.remaining} more question${dailyGoal.remaining === 1 ? '' : 's'} to finish today’s goal.`
              : 'One quiz a day keeps your streak alive. Start with today’s practice.'}
          </p>
          <button type="button" className={styles.sidePromoBtn} onClick={() => handleCardClick('practice')}>
            Practice now
          </button>
        </div>
      </aside>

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
              <button type="button" onClick={() => setError(null)} className={`${styles.dismissButton} ${styles.dismissGhost}`}>Dismiss</button>
            </div>
          </div>
        )}

        {/* Top bar — pill search (CmdK), coins, bell, avatar, logout */}
        <div className={`${styles.topbar} ${styles.rise}`}>
          <label className={styles.searchPill}>
            <Search aria-hidden="true" size={18} />
            <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
              Search features
            </span>
            <input
              ref={searchRef}
              type="search"
              className={styles.searchInput}
              placeholder="Search features…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Escape') setQuery(''); }}
              aria-label="Search features"
            />
            <kbd className={styles.searchKbd} aria-hidden="true">⌘K</kbd>
          </label>
          <div className={styles.topActions}>
            <span className={styles.coinPill} aria-label={`${stats.jeeCoins || 0} JEE Coins`}>
              <span aria-hidden="true">🪙</span>
              <span aria-hidden="true">{(stats.jeeCoins || 0).toLocaleString('en-IN')}</span>
            </span>
            <ThemeToggle className={styles.themeToggle} />
            <NotificationBell />
            <button
              type="button"
              className={styles.avatarBtn}
              onClick={() => handleCardClick('profile')}
              aria-label="Open your profile"
            >
              <span className={styles.avatarCircle}>
                <User aria-hidden="true" size={20} />
              </span>
              <span className={styles.avatarText} aria-hidden="true">
                <span className={styles.avatarName}>Student</span>
                <span className={styles.avatarRole}>JEE Aspirant</span>
              </span>
            </button>
            <button type="button" className={`${styles.navBtn} ${styles.navBtnLogout}`} onClick={handleLogout} disabled={logoutBusy} aria-busy={logoutBusy}>
              <LogOut aria-hidden="true" size={17} /> {logoutBusy ? 'Logging out…' : 'Log out'}
            </button>
          </div>
        </div>

        {/* Tablet pill nav (sidebar chhupta hai toh ye dikhta hai) */}
        <div className={styles.pillNavWrap}>
          <nav className="app-nav" aria-label="Main sections">
            {navLinks}
          </nav>
        </div>

        <header className={`${styles.header} ${styles.rise}`} style={{ animationDelay: '0.05s' }}>
          <div>
            <h1 className={styles.headerTitle}>Your Dashboard</h1>
            <p className={styles.subtitle}>Welcome back. Let’s conquer your goals for today.</p>
          </div>
          <div className={styles.headerActions}>
            <button type="button" className={styles.ghostBtn} onClick={() => handleCardClick('progress')}>
              <TrendingUp aria-hidden="true" size={17} /> View progress
            </button>
            <button type="button" className={styles.navyBtn} onClick={() => handleCardClick('practice')}>
              Start practice
            </button>
          </div>
        </header>

        <section className={styles.statsSection} aria-labelledby="dashboard-stats-title">
          <h2 id="dashboard-stats-title" className={styles.statsTitle}>Your stats (recent quizzes)</h2>
          <div className={styles.statsGrid}>
            {statCards.map(({ icon: Icon, tone, navy, title, value, suffix, chip, chipClass, chipAction, sub }, index) => (
              <div
                key={title}
                className={`${styles.statCard} ${navy ? styles.statNavy : ''} ${styles.rise}`}
                style={{ animationDelay: `${0.08 + index * 0.06}s` }}
              >
                <div className={styles.statTop}>
                  <span className={`${styles.statIcon} ${styles[tone]}`}><Icon aria-hidden="true" size={22} /></span>
                  {chipAction ? (
                    <button type="button" className={styles.deltaChip} onClick={() => handleCardClick(chipAction)}>
                      {chip}
                    </button>
                  ) : (
                    <span className={`${styles.deltaChip} ${chipClass ? styles[chipClass] : ''}`}>{chip}</span>
                  )}
                </div>
                <h3 className={styles.statCardTitle}>{title}</h3>
                <p className={styles.statCardValue}><CountUp value={value} suffix={suffix} /></p>
                <p className={styles.statSub}>{sub}</p>
              </div>
            ))}
          </div>
        </section>

        <div className={styles.bentoGrid}>
          <StudyOverview quizDates={quizDates} />
          <TodaysTasks dailyGoal={dailyGoal} weaknesses={weaknesses} handleCardClick={handleCardClick} />
          <ProgressDonut dailyGoal={dailyGoal} accuracy={stats.accuracy ?? '0%'} handleCardClick={handleCardClick} />
          <StudyTracker />
          <WeeklyActivity quizDates={quizDates} />
        </div>

        {normalizedQuery && visibleCards.length === 0 ? (
          <div className={styles.searchEmpty} role="status">
            No feature matches “{query.trim()}”. Try “mock”, “photo” or “revision” — or clear the search to see all {allCards.length} features.
          </div>
        ) : (
          CARD_GROUPS.map((group) => {
            const groupCards = visibleCards.filter((card) => card.group === group.id);
            if (groupCards.length === 0) return null;
            const headingId = `dashboard-group-${group.id}`;
            return (
              <section key={group.id} className={styles.groupSection} aria-labelledby={headingId}>
                <div className={styles.groupHead}>
                  <h2 id={headingId} className={styles.groupTitle}>{group.title}</h2>
                  <p className={styles.groupDesc}>{group.description}</p>
                </div>
                <div className={styles.dashboardGrid}>
                  {groupCards.map(({ path, icon: Icon, tone, title, badge, badgeColor, description, cta }, index) => (
                    <button
                      type="button"
                      key={path}
                      aria-label={`${title}. ${cta.replace(' →', '')}`}
                      className={`${styles.dashboardCard} ${styles[tone] || ''} ${styles.rise}`}
                      style={{ animationDelay: `${Math.min(index, 8) * 0.05}s` }}
                      onClick={() => handleCardClick(path)}
                    >
                      <span className={styles.cardIcon}><Icon aria-hidden="true" size={25} /></span>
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
          })
        )}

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
    </div>
  );
}
