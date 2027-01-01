import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import styles from '../styles/Dashboard.module.css';
import dynamic from 'next/dynamic';
import {
  Brain, User, LogOut, CheckCircle2, Target, Search,
  Camera, BookOpen, ChartColumn, Layers, Sparkles,
  Swords, Wind, SquareRadical, Store, Trophy, Flame,
  Library, History, ShieldCheck, Home,
  Coins, Play, Pause, Square, Timer, ListChecks, ArrowRight,
} from 'lucide-react';
import { localDateKey } from '../lib/uiLogic';
import ThemeToggle from './ThemeToggle';

const VoiceMentor = dynamic(() => import('./VoiceMentor'), { ssr: false });
const NotificationBell = dynamic(() => import('./NotificationBell'), { ssr: false });

// Ek feature, ek entry. AI sirf JARVIS (voice mentor) aur photo
// scanning (Photo AI Hub / /solve) ke liye hai — question
// generation, examiner aur AI flashcards band hain; practice ke
// sawal database (question bank) se aate hain.
const CARDS = [
  { path: 'photo-ai', group: 'solve-doubts', icon: Camera, title: 'Photo AI Hub', badge: '2-in-1', badgeColor: '#0B2A5B', description: 'Scan a question photo and get a step-by-step or NCERT-style solution.', cta: 'Open Hub' },
  { path: 'practice', group: 'practice-test', icon: BookOpen, title: 'Start Practice', description: 'Practice Physics, Chemistry and Maths with questions from the reviewed question bank.', cta: 'Practice now' },
  { path: 'questions', group: 'practice-test', icon: Library, title: 'Question Bank', description: 'Browse the reviewed question bank by subject and topic.', cta: 'Open questions' },
  { path: 'mock-test', group: 'practice-test', icon: Target, title: 'NTA Mock Test', badge: 'Server-scored', badgeColor: '#0B2A5B', description: 'NTA-style mock test with server-side scoring. The question bank is still growing — not a full 75-question paper yet.', cta: 'Start Mock Test' },
  { path: 'assessment', group: 'practice-test', icon: Brain, title: 'Diagnostic Assessment', badge: 'Server-scored', badgeColor: '#0B2A5B', description: '30-question diagnostic across Physics, Chemistry and Maths with a subject-wise breakdown. No coins, no rank prediction.', cta: 'Start assessment' },
  { path: 'battle', group: 'practice-test', icon: Swords, title: '1v1 Battle', description: 'Quiz battles against other students. Questions come from our built-in bank.', cta: 'Find match' },
  { path: 'progress', group: 'revise-review', icon: ChartColumn, title: 'View Progress', description: 'Track your real quiz performance with weekly activity and analytics.', cta: 'View stats' },
  { path: 'revision?tab=mistakes', group: 'revise-review', icon: Sparkles, title: 'Mistake Bank', description: 'Revise your wrong answers using spaced repetition, scheduled 3, 7 and 14 days later.', cta: 'Revise now' },
  { path: 'formulas', group: 'revise-review', icon: SquareRadical, title: 'Formula Library', description: 'Quick-reference cheat sheets for Physics, Chemistry and Maths formulas.', cta: 'View formulas' },
  { path: 'results', group: 'revise-review', icon: History, title: 'Quiz Results', description: 'See your latest quiz result with explanations, or open a past attempt.', cta: 'View results' },
  { path: 'store', group: 'rewards-wellbeing', icon: Store, title: 'Rewards Store', badge: 'Coins', badgeColor: '#92400E', description: 'Spend your JEE Coins on avatars and unlockable features.', cta: 'Visit store' },
  { path: 'leaderboard', group: 'rewards-wellbeing', icon: Trophy, title: 'Leaderboard', description: 'See how your JEE Coins rank against other students.', cta: 'View rankings' },
  { path: 'wellness', group: 'rewards-wellbeing', icon: Wind, title: 'Wellness Mode', description: 'Focus timers and breathing guides to manage stress while you study.', cta: 'Open wellness' },
];

// Admin card sirf tab judta hai jab backend overview call se
// admin access confirm ho jaaye (pages/dashboard.js probe karta
// hai) — normal user ko link dikha kar 403 nahi khilaya jaata.
const CARD_GROUPS = [
  { id: 'solve-doubts', title: 'Solve doubts', description: 'Photo scanning and JARVIS voice help.' },
  { id: 'practice-test', title: 'Practice and test', description: 'Daily practice from the question bank, mocks and battles.' },
  { id: 'revise-review', title: 'Revise and review', description: 'Your mistake bank, formulas and past results.' },
  { id: 'rewards-wellbeing', title: 'Rewards and wellbeing', description: 'Coins, rankings and a calmer study break.' },
  { id: 'admin', title: 'Admin', description: 'Only visible with admin access.' },
];

const ADMIN_CARD = { path: 'admin', group: 'admin', icon: ShieldCheck, title: 'Admin Panel', badge: 'Admin', badgeColor: '#0B2A5B', description: 'Review pending questions, see platform counts and the user list.', cta: 'Open admin panel' };

// Persistent navigation ke 5 main section — desktop par sidebar
// ke MENU mein, tablet par pill patti, mobile par bottom nav.
// Teeno jagah yahi 5 item, yahi kram.
const NAV_ITEMS = [
  { href: '/dashboard', icon: Home, label: 'Dashboard' },
  { href: '/practice', icon: BookOpen, label: 'Practice' },
  { href: '/revision', icon: Layers, label: 'Revision' },
  { href: '/progress', icon: ChartColumn, label: 'Progress' },
  { href: '/profile', icon: User, label: 'Profile' },
];

// Sidebar ka WORKSPACE section — asal feature routes, taaki
// desktop par har feature ek click par ho. Tablet/mobile par
// ye nahi dikhta; wahan 5-item nav aur dashboard card hi entry
// hain. Route band nahi hue, sirf sidebar se pahunch badhi hai.
const WORKSPACE_ITEMS = [
  { href: '/photo-ai', icon: Camera, label: 'Photo AI Hub' },
  { href: '/mock-test', icon: Target, label: 'NTA Mock Test' },
  { href: '/questions', icon: Library, label: 'Question Bank' },
  { href: '/battle', icon: Swords, label: '1v1 Battle' },
  { href: '/leaderboard', icon: Trophy, label: 'Leaderboard' },
  { href: '/store', icon: Store, label: 'Rewards Store' },
  { href: '/wellness', icon: Wind, label: 'Wellness' },
];

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Bada number count-up ke saath; reduced-motion par seedha asal value.
function CountUp({ value, suffix = '' }) {
  const target = Number(value) || 0;
  const [shown, setShown] = useState(0);
  const fromRef = useRef(0);

  useEffect(() => {
    const from = fromRef.current;
    let raf = 0;
    const start = performance.now();
    const duration = prefersReducedMotion() || from === target ? 0 : 700;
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

// Asal quiz activity (quizDates se); khaali din 0 hi dikhta hai.
function quizCountsByDay(quizDates) {
  const counts = {};
  (quizDates || []).forEach((value) => {
    const key = localDateKey(value);
    if (key) counts[key] = (counts[key] || 0) + 1;
  });
  return counts;
}

function lastSevenDays(counts) {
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

function lastFourWeeks(counts) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Array.from({ length: 4 }, (_, weekIndex) => {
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
}

// Activity ka EK card: 7-din aur 4-hafte ek hi jagah, toggle se.
// Pehle ye do alag chart card the jo ek hi data do baar dikhate the.
function StudyActivity({ quizDates }) {
  const [view, setView] = useState('days');
  const counts = quizCountsByDay(quizDates);
  const days = lastSevenDays(counts);
  const weeks = lastFourWeeks(counts);
  const weekTotal = days.reduce((sum, day) => sum + day.count, 0);
  const monthTotal = weeks.reduce((sum, week) => sum + week.total, 0);
  const activeDays = weeks.reduce((sum, week) => sum + week.activeDays, 0);
  const bestDay = Math.max(0, ...weeks.flatMap((week) => week.days.map((day) => day.count)));
  const maxDay = Math.max(1, ...days.map((day) => day.count));
  const maxWeek = Math.max(1, ...weeks.map((week) => week.total));

  return (
    <section className={`${styles.bentoCard} ${styles.span7} ${styles.rise}`} style={{ animationDelay: '0.16s' }} aria-labelledby="study-activity-title">
      <div className={styles.cardHead}>
        <h2 id="study-activity-title" className={styles.cardHeadTitle}>
          <ChartColumn aria-hidden="true" size={19} /> Study activity
        </h2>
        <div className={styles.segmented} role="group" aria-label="Activity range">
          <button
            type="button"
            className={`${styles.segmentedBtn} ${view === 'days' ? styles.segmentedBtnActive : ''}`}
            aria-pressed={view === 'days'}
            onClick={() => setView('days')}
          >
            Last 7 days
          </button>
          <button
            type="button"
            className={`${styles.segmentedBtn} ${view === 'weeks' ? styles.segmentedBtnActive : ''}`}
            aria-pressed={view === 'weeks'}
            onClick={() => setView('weeks')}
          >
            Last 4 weeks
          </button>
        </div>
      </div>

      {view === 'days' ? (
        <>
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
                      height: day.count === 0 ? '8px' : `${Math.max(14, (day.count / maxDay) * 100)}%`,
                      animationDelay: `${0.2 + index * 0.05}s`,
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
            {weekTotal > 0
              ? `${weekTotal} quiz${weekTotal === 1 ? '' : 'zes'} in the last 7 days. Each bar is the number you actually completed that day.`
              : 'No quizzes in the last 7 days yet — finish one practice quiz and today’s bar will rise.'}
          </p>
        </>
      ) : (
        <>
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
                    style={{ width: week.total === 0 ? '6px' : `${Math.max(8, (week.total / maxWeek) * 100)}%`, animationDelay: `${0.1 + index * 0.06}s` }}
                  />
                </div>
                <span className={styles.weekCount}>{week.total}</span>
              </div>
            ))}
          </div>
          <div className={styles.weekStats}>
            <span><strong>{activeDays}</strong> active days</span>
            <span><strong>{bestDay}</strong> best day</span>
            <span><strong>{monthTotal}</strong> quizzes in 4 weeks</span>
          </div>
          <p className={styles.chartNote}>
            {monthTotal > 0
              ? 'Your weekly rhythm from completed quizzes.'
              : 'No quizzes in the last 4 weeks yet — finish one and this week will light up.'}
          </p>
        </>
      )}
    </section>
  );
}

// Roz ka personal study plan — asal data se banta hai:
// 1) weak area sabse pehle (backlog ki prathmikta),
// 2) phir woh chapter jo abhi tak attempt nahi hue,
//    teeno subject baari-baari taaki ek hi subject na bhare.
// Daily goal plan ka aakaar tay karta hai (har kadam 10-sawal
// ki topic practice hai); goal ke number sirf donut card par
// dikhte hain, yahan dohre nahi. Streak ka number stat card
// par hai; yahan sirf uske hisaab ki ek saaf line.
function buildStudyPlan({ weaknesses, remainingChapters, dailyGoal }) {
  const items = (weaknesses || []).slice(0, 3).map((item) => ({
    id: `weak-${item.subject}-${item.topic}`,
    kind: 'Weak area',
    kindClass: 'kindWeak',
    title: `Practise ${item.topic}`,
    meta: `${item.subject} · ${item.accuracy}% accuracy in ${item.attempts} attempts · 10 questions`,
    subject: item.subject,
    action: `practice?subject=${encodeURIComponent(item.subject || '')}`,
  }));

  if (Array.isArray(remainingChapters)) {
    const bySubject = new Map();
    remainingChapters.forEach((chapter) => {
      if (!bySubject.has(chapter.subject)) bySubject.set(chapter.subject, []);
      bySubject.get(chapter.subject).push(chapter);
    });
    const queues = [...bySubject.values()];
    let added = true;
    while (items.length < 5 && added) {
      added = false;
      queues.forEach((queue) => {
        if (items.length < 5 && queue.length > 0) {
          const chapter = queue.shift();
          items.push({
            id: `new-${chapter.subject}-${chapter.topic}`,
            kind: 'New chapter',
            kindClass: 'kindNew',
            title: `Start ${chapter.topic}`,
            meta: `${chapter.subject} · Not attempted yet · 10 questions`,
            subject: chapter.subject,
            action: `practice?subject=${encodeURIComponent(chapter.subject || '')}`,
          });
          added = true;
        }
      });
    }
  }

  // Goal bacha hai toh plan utne kadam ka jitne aaj ke bache
  // sawalon mein samaayein; goal poora ho toh sirf 2 halke kadam.
  let limit = 5;
  if (dailyGoal && dailyGoal.goal) {
    limit = dailyGoal.reached
      ? 2
      : Math.max(1, Math.min(5, Math.round(dailyGoal.remaining / 10)));
  }
  return items.slice(0, limit);
}

function StudyPlan({ weaknesses, remainingChapters, dailyGoal, dailyStreak, hasActivity, handleCardClick }) {
  const items = hasActivity
    ? buildStudyPlan({ weaknesses, remainingChapters, dailyGoal })
    : [];
  const allAttempted = Array.isArray(remainingChapters) && remainingChapters.length === 0;

  const streakLine = dailyStreak > 0
    ? 'Finish the first step to keep your streak going.'
    : 'Finish the first step to start a new streak.';

  return (
    <section className={`${styles.bentoCard} ${styles.span7} ${styles.rise}`} style={{ animationDelay: '0.1s' }} aria-labelledby="study-plan-title">
      <div className={styles.cardHead}>
        <h2 id="study-plan-title" className={styles.cardHeadTitle}>
          <ListChecks aria-hidden="true" size={19} /> Today’s study plan
        </h2>
        {items.length > 0 && (
          <span className={styles.headChip}>{items.length} step{items.length === 1 ? '' : 's'}</span>
        )}
      </div>

      {items.length > 0 ? (
        <>
          <p className={styles.planSub}>
            Built from your weak areas first, then chapters you have not attempted yet. {streakLine}
          </p>
          <ol className={styles.planList}>
            {items.map((item, index) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={styles.planRow}
                  onClick={() => handleCardClick(item.action)}
                  aria-label={`Step ${index + 1}: ${item.title}. ${item.meta}. Open practice.`}
                >
                  <span className={styles.planIndex} aria-hidden="true">{index + 1}</span>
                  <span className={styles.taskMain}>
                    <span className={styles.taskTitle}>{item.title}</span>
                    <span className={styles.taskMeta}>{item.meta}</span>
                  </span>
                  <span className={`${styles.pastelChip} ${styles[item.kindClass]}`}>{item.kind}</span>
                  <ArrowRight aria-hidden="true" size={17} className={styles.planArrow} />
                </button>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <div className={styles.emptyState}>
          {hasActivity && allAttempted ? (
            <>
              <p>
                You have attempted every chapter and no weak areas are flagged right now.
                Keep your edge with a mock test, or revise your mistake bank.
              </p>
              <div className={styles.emptyActions}>
                <button type="button" className={styles.navyBtn} onClick={() => handleCardClick('mock-test')}>
                  Take a mock test
                </button>
                <button type="button" className={styles.ghostBtn} onClick={() => handleCardClick('revision?tab=mistakes')}>
                  Open mistake bank
                </button>
              </div>
            </>
          ) : (
            <>
              <p>
                We do not have enough of your data yet to build a personal plan.
                Take the diagnostic assessment first — your weak areas and remaining
                chapters will shape tomorrow’s plan.
              </p>
              <div className={styles.emptyActions}>
                <button type="button" className={styles.navyBtn} onClick={() => handleCardClick('assessment')}>
                  Take the diagnostic assessment
                </button>
                <button type="button" className={styles.ghostBtn} onClick={() => handleCardClick('practice')}>
                  Start a practice quiz
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

// Daily goal ki EK jagah yahi donut hai. Accuracy sirf stat
// card mein hai — donut use dohraata nahi, goal na ho toh
// imaandaar khaali ring + goal set karne ka kadam.
function DailyGoalDonut({ dailyGoal, handleCardClick }) {
  const hasGoal = Boolean(dailyGoal && dailyGoal.goal);
  const percent = hasGoal ? Math.max(0, Math.min(100, dailyGoal.percent || 0)) : 0;
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - percent / 100);

  return (
    <section className={`${styles.bentoCard} ${styles.span5} ${styles.rise}`} style={{ animationDelay: '0.13s' }} aria-labelledby="daily-goal-title">
      <div className={styles.cardHead}>
        <h2 id="daily-goal-title" className={styles.cardHeadTitle}>
          <Target aria-hidden="true" size={19} /> Daily goal
        </h2>
      </div>
      <div className={styles.donutWrap}>
        <div
          className={styles.donutBox}
          role="img"
          aria-label={hasGoal
            ? `Daily goal ${percent}% complete. ${dailyGoal.done} of ${dailyGoal.goal} questions done.`
            : 'No daily goal set yet.'}
        >
          <svg className={styles.donutSvg} width="148" height="148" viewBox="0 0 148 148" aria-hidden="true">
            <circle className={styles.donutTrack} cx="74" cy="74" r={radius} fill="none" strokeWidth="14" />
            {hasGoal && (
              <circle
                className={styles.donutArc}
                cx="74" cy="74" r={radius} fill="none"
                strokeWidth="14" strokeLinecap="round"
                strokeDasharray={circumference} strokeDashoffset={offset}
              />
            )}
          </svg>
          <div className={styles.donutCenter} aria-hidden="true">
            <span className={styles.donutValue}>
              {hasGoal ? <CountUp value={percent} suffix="%" /> : '—'}
            </span>
            <span className={styles.donutLabel}>{hasGoal ? 'of today’s goal' : 'no goal set'}</span>
          </div>
        </div>
        <div className={styles.legend}>
          {hasGoal ? (
            <>
              <div className={styles.legendRow}>
                <span className={`${styles.legendDot} ${styles.legendDotDone}`} aria-hidden="true" />
                Done
                <span className={styles.legendValue}>{dailyGoal.done} questions</span>
              </div>
              <div className={styles.legendRow}>
                <span className={`${styles.legendDot} ${styles.legendDotLeft}`} aria-hidden="true" />
                Remaining
                <span className={styles.legendValue}>{dailyGoal.remaining} questions</span>
              </div>
              <p className={styles.legendNote}>
                {dailyGoal.reached
                  ? 'Goal reached for today. Well done.'
                  : 'Counted from the quizzes you complete today.'}
              </p>
            </>
          ) : (
            <>
              <p className={styles.legendNote}>
                Set a daily question goal and this ring will track today’s progress.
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
    <section className={`${styles.bentoCard} ${styles.span5} ${styles.rise}`} style={{ animationDelay: '0.19s' }} aria-labelledby="study-tracker-title">
      <div className={styles.cardHead}>
        <h2 id="study-tracker-title" className={styles.cardHeadTitle}>
          <Timer aria-hidden="true" size={19} /> Study time tracker
        </h2>
        <span className={styles.headChip}>Session timer</span>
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
            <Pause aria-hidden="true" size={22} fill="currentColor" />
          </button>
        ) : (
          <button type="button" className={`${styles.roundBtn} ${styles.roundBtnPrimary}`} onClick={start} aria-label={elapsed > 0 ? 'Resume session timer' : 'Start session timer'}>
            <Play aria-hidden="true" size={22} fill="currentColor" />
          </button>
        )}
        <button
          type="button"
          className={`${styles.roundBtn} ${styles.roundBtnGhost}`}
          onClick={stop}
          disabled={elapsed === 0 && !running}
          aria-label="Stop and reset session timer"
        >
          <Square aria-hidden="true" size={18} fill="currentColor" />
        </button>
        <span className={styles.trackerState} role="status">
          {running && <span className={styles.pulseDot} aria-hidden="true" />}
          {stateLabel}
        </span>
      </div>
    </section>
  );
}

export default function DashboardLayout({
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
  remainingChapters = null,
  studentName = null,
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

  // Cmd/Ctrl+K search par le jaata hai.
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

  // Coins aur accuracy ki ek hi jagah stat card hai (topbar
  // pill gaya, donut sirf daily goal ka hai). Streak stat card
  // ke saath sidebar ke neeche bhi dikhta hai — dono jagah wahi
  // asal dailyStreak number, koi alag hisaab nahi.
  const statCards = [
    {
      icon: Coins, tone: 'statIconGold', title: 'JEE Coins',
      // Balance na mile toh null -> '—', nakli 0 kabhi nahi.
      value: stats.jeeCoins ?? null, suffix: '',
      sub: stats.jeeCoins == null
        ? 'Your coin balance could not load yet'
        : 'Spend them in the Rewards Store',
    },
    {
      icon: Flame, tone: 'statIconOrange', title: 'Day streak',
      value: dailyStreak || 0, suffix: '',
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

  // MENU, WORKSPACE aur tablet pill — ek hi link banawat,
  // active haal pathname se (workspace route bhi pehchana
  // jaata hai). Label alag span mein hai taaki lamba label
  // ek line mein ellipsis se kate, layout na bigde.
  const renderNavLinks = (items) => items.map(({ href, icon: Icon, label }) => (
    <Link
      key={href}
      href={href}
      className="app-nav-link"
      aria-current={pathname === href ? 'page' : undefined}
    >
      <Icon size={19} aria-hidden="true" className={styles.sideNavIcon} />
      <span className={styles.sideNavLabel}>{label}</span>
    </Link>
  ));

  const todayLabel = new Intl.DateTimeFormat('en-IN', {
    weekday: 'long', day: 'numeric', month: 'long',
  }).format(new Date());
  // Naam asal studentName se; na ho toh imaandaar fallback
  // 'Student' — nakli naam kabhi nahi. Sidebar mein pura naam
  // (ellipsis ke saath), topbar mein pehla naam.
  const trimmedName = typeof studentName === 'string' ? studentName.trim() : '';
  const displayName = trimmedName || 'Student';
  const firstName = trimmedName ? trimmedName.split(/\s+/)[0] : null;
  const avatarInitial = [...displayName][0].toUpperCase();

  return (
    <div className={styles.shell}>
      {/* Sidebar (desktop): upar brand, beech mein scroll hone
          wala MENU + WORKSPACE, neeche chipka streak card aur
          user row. Tablet par pill nav, mobile par bottom nav
          — wahi 5 main section. */}
      <aside className={styles.sidebar}>
        <Link href="/dashboard" className={styles.logo} aria-label="JEE Solver — Study dashboard">
          <span className={styles.logoMark} aria-hidden="true">
            <Brain className={styles.logoIcon} aria-hidden="true" />
          </span>
          <span className={styles.logoText}>
            <span className={styles.logoName}>JEE Solver</span>
            <span className={styles.logoSub}>Study dashboard</span>
          </span>
        </Link>

        <div className={styles.sideScroll}>
          <p className={styles.sideLabel}>MENU</p>
          <nav className="app-nav" aria-label="Main sections">
            {renderNavLinks(NAV_ITEMS)}
          </nav>

          <p className={`${styles.sideLabel} ${styles.sideLabelSpaced}`}>WORKSPACE</p>
          <nav className="app-nav" aria-label="Workspace">
            {renderNavLinks(WORKSPACE_ITEMS)}
          </nav>
        </div>

        <div className={styles.sideBottom}>
          <div className={styles.sideStreak}>
            <span className={styles.sideStreakIcon} aria-hidden="true">
              <Flame size={20} aria-hidden="true" />
            </span>
            <span className={styles.sideStreakText}>
              <span className={styles.sideStreakValue}>{dailyStreak || 0}-day streak</span>
              <span className={styles.sideStreakSub}>
                {dailyStreak > 0
                  ? 'Keep it going today.'
                  : 'Start with one quiz today.'}
              </span>
            </span>
          </div>

          <Link
            href="/profile"
            className={styles.sideUser}
            aria-label={`Open your profile, ${displayName}`}
          >
            <span className={styles.sideAvatar} aria-hidden="true">{avatarInitial}</span>
            <span className={styles.sideUserText}>
              <span className={styles.sideUserName} title={displayName}>{displayName}</span>
              <span className={styles.sideUserRole}>JEE Aspirant</span>
            </span>
            <ArrowRight size={16} aria-hidden="true" className={styles.sideUserArrow} />
          </Link>
        </div>
      </aside>

      <main className={styles.container}>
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

        {/* Top bar — search, theme, bell, profile, logout.
            Coins pill nahi: coins stat card mein ek baar. */}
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
            <ThemeToggle className={styles.themeToggle} />
            <NotificationBell />
            <button
              type="button"
              className={styles.avatarBtn}
              onClick={() => handleCardClick('profile')}
              aria-label="Open your profile"
            >
              <span className={styles.avatarCircle}>
                <User aria-hidden="true" size={19} />
              </span>
              {firstName && (
                <span className={styles.avatarText} aria-hidden="true">
                  <span className={styles.avatarName}>{firstName}</span>
                  <span className={styles.avatarRole}>JEE Aspirant</span>
                </span>
              )}
            </button>
            <button type="button" className={`${styles.navBtn} ${styles.navBtnLogout}`} onClick={handleLogout} disabled={logoutBusy} aria-busy={logoutBusy}>
              <LogOut aria-hidden="true" size={16} /> {logoutBusy ? 'Logging out…' : 'Log out'}
            </button>
          </div>
        </div>

        {/* Tablet pill nav (sidebar chhupta hai toh ye dikhta hai) */}
        <div className={styles.pillNavWrap}>
          <nav className="app-nav" aria-label="Main sections">
            {renderNavLinks(NAV_ITEMS)}
          </nav>
        </div>

        {/* Header par koi button nahi — practice/progress ke
            entry unke card aur nav mein pehle se hain. */}
        <header className={`${styles.header} ${styles.rise}`} style={{ animationDelay: '0.04s' }}>
          <h1 className={styles.headerTitle}>Dashboard</h1>
          <p className={styles.subtitle}>{todayLabel} · Here is where you stand today.</p>
        </header>

        <section className={styles.statsSection} aria-labelledby="dashboard-stats-title">
          <h2 id="dashboard-stats-title" className={styles.statsTitle}>Your stats (recent quizzes)</h2>
          <div className={styles.statsGrid}>
            {statCards.map(({ icon: Icon, tone, title, value, suffix, chip, chipClass, sub }, index) => (
              <div
                key={title}
                className={`${styles.statCard} ${styles.rise}`}
                style={{ animationDelay: `${0.06 + index * 0.04}s` }}
              >
                <div className={styles.statTop}>
                  <span className={`${styles.statIcon} ${styles[tone]}`}><Icon aria-hidden="true" size={21} /></span>
                  {chip && (
                    <span className={`${styles.deltaChip} ${chipClass ? styles[chipClass] : ''}`}>{chip}</span>
                  )}
                </div>
                <h3 className={styles.statCardTitle}>{title}</h3>
                <p className={styles.statCardValue}>
                  {value === null || value === undefined
                    ? '—'
                    : <CountUp value={value} suffix={suffix} />}
                </p>
                <p className={styles.statSub}>{sub}</p>
              </div>
            ))}
          </div>
        </section>

        <div className={styles.bentoGrid}>
          <StudyPlan
            weaknesses={weaknesses}
            remainingChapters={remainingChapters}
            dailyGoal={dailyGoal}
            dailyStreak={dailyStreak}
            hasActivity={(stats.problemsSolved ?? 0) > 0 || weaknesses.length > 0}
            handleCardClick={handleCardClick}
          />
          <DailyGoalDonut dailyGoal={dailyGoal} handleCardClick={handleCardClick} />
          <StudyActivity quizDates={quizDates} />
          <StudyTracker />
        </div>

        {normalizedQuery && visibleCards.length === 0 ? (
          <div className={styles.searchEmpty} role="status">
            <p style={{ margin: '0 0 12px' }}>
              No feature matches “{query.trim()}”. Try “mock”, “photo” or “revision” — or clear the search to see all {allCards.length} features.
            </p>
            <button
              type="button"
              className={styles.ghostBtn}
              onClick={() => { setQuery(''); searchRef.current?.focus(); }}
            >
              Clear search
            </button>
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
                  {groupCards.map(({ path, icon: Icon, title, badge, badgeColor, description, cta }) => (
                    <button
                      type="button"
                      key={path}
                      aria-label={`${title}. ${cta}`}
                      className={styles.dashboardCard}
                      onClick={() => handleCardClick(path)}
                    >
                      <span className={styles.cardIcon}><Icon aria-hidden="true" size={23} /></span>
                      <span className={styles.cardTitle} style={{ display: 'block' }}>
                        {title}
                        {badge && <span className="badge" style={{ background: badgeColor, color: 'var(--white)', marginLeft: 8, verticalAlign: 'middle' }}>{badge}</span>}
                      </span>
                      <span className={styles.cardDescription} style={{ display: 'block' }}>{description}</span>
                      <span className={styles.cardCta} style={{ display: 'block' }}>
                        {cta} <ArrowRight aria-hidden="true" size={15} className={styles.ctaArrow} />
                      </span>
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
        <div className="app-bottom-nav-spacer" aria-hidden="true" />
      </main>

      {/* Mobile bottom navigation — 5 main section. */}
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
