// pages/admin.js — Admin Panel (premium light shell).
//
// Backend admin API (Bearer token, normal user ko 403):
//   GET  /admin/overview
//   GET  /admin/questions/review
//   POST /admin/questions/{id}/approve | /reject
//   GET  /admin/users
//
// Imaandaari ke niyam:
// - Page _app central gate + useAuthGuard ke peeche hai (guest
//   seedha /login?next=/admin).
// - 403 aaye toh saaf "admin access nahi hai" — koi nakli data,
//   koi khaali dashboard ka dikhawa nahi.
// - Har section ke loading / error (retry ke saath) / empty
//   state alag hain; ek section fail ho toh baaki chalte hain.
// - Approve/reject ke baad sawal queue se hat-ta hai sirf server
//   success par; fail par wahi rehta hai aur error dikhta hai.
// - Charts (pill bars, role donut, subject bars) aur stat cards
//   sirf asal server data se bante hain — koi nakli delta, trend
//   ya series nahi; chip par imaandaar "All-time total" likha hai.
import { useCallback, useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import { apiGet, apiPost } from '../lib/apiAuth';
import { API_BASE_URL } from '../lib/config';
import { apiErrorMessage } from '../lib/backendError';
import { toast } from '../lib/toast';
import {
  isForbiddenError,
  isAuthRequiredError,
  adminAccessErrorMessage,
  normalizeOverview,
  normalizeReviewQuestions,
  normalizeAdminUsers,
} from '../lib/adminPanel';
import { CountUp, PillBars, RoleDonut, subjectRows } from '../components/premium/AdminPremium';
import styles from '../styles/AdminPremium.module.css';
import ThemeToggle from '../components/ThemeToggle';
import StepwiseExplanation from '../components/StepwiseExplanation';
import {
  validateExplanationFormat,
  EXPLANATION_FORMAT,
} from '../lib/explanationSteps';

const NO_REDIRECT = { redirectOnAuthRequired: false };

// Chhote inline stroke icons (koi icon font / emoji nahi).
function Icon({ d, size = 20 }) {
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true" focusable="false"
    >
      {d}
    </svg>
  );
}
const ICONS = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  checkSquare: <><rect x="3" y="3" width="18" height="18" rx="4" /><path d="m8.5 12.5 2.5 2.5 5-5.5" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M3 20c.8-3.2 3-5 6-5s5.2 1.8 6 5" /><path d="M16 5.2a3.5 3.5 0 0 1 0 5.9M18.5 15.4c1.3.7 2.2 2 2.6 3.9" /></>,
  home: <><path d="m4 11 8-7 8 7" /><path d="M6 9.5V20h12V9.5" /></>,
  refresh: <><path d="M20 12a8 8 0 1 1-2.3-5.6" /><path d="M20 3v4h-4" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" /></>,
  bell: <><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 3h-15Z" /><path d="M10 21a2.2 2.2 0 0 0 4 0" /></>,
  shield: <><path d="M12 3 5 5.8v5.4c0 4.6 3 7.8 7 9.8 4-2 7-5.2 7-9.8V5.8Z" /><path d="m9 11.5 2.2 2.2L15.5 9.5" /></>,
  layers: <><path d="m12 3 9 5-9 5-9-5Z" /><path d="m3 13 9 5 9-5" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  check: <path d="m4.5 12.5 5 5 10-11" />,
  x: <><path d="M6 6l12 12M18 6 6 18" /></>,
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.2" fill="currentColor" /></>,
  trophy: <><path d="M7 4h10v5a5 5 0 0 1-10 0Z" /><path d="M7 5H4a3 3 0 0 0 3.2 4M17 5h3a3 3 0 0 1-3.2 4M12 14v3M8.5 20h7M12 17v3" /></>,
  coins: <><circle cx="9" cy="9" r="6" /><path d="M14.5 5.6A6 6 0 1 1 9 15" /></>,
  chart: <><path d="M4 20V10M10 20V4M16 20v-8M22 20H2" /></>,
  arrowRight: <><path d="M4 12h15M14 6l6 6-6 6" /></>,
};

function statIcon(label) {
  const key = label.toLowerCase();
  if (key.includes('user')) return ICONS.users;
  if (key.includes('pending')) return ICONS.clock;
  if (key.includes('approved')) return ICONS.check;
  if (key.includes('rejected')) return ICONS.x;
  if (key.includes('question')) return ICONS.layers;
  if (key.includes('quiz')) return ICONS.target;
  if (key.includes('battle')) return ICONS.trophy;
  if (key.includes('coin')) return ICONS.coins;
  return ICONS.chart;
}

function SectionError({ message, onRetry, busy = false }) {
  return (
    <div role="alert" className={styles.errorBox}>
      <p>{message}</p>
      <button
        type="button" className={styles.ghostBtn} onClick={onRetry}
        disabled={busy} aria-busy={busy}
      >
        <Icon d={ICONS.refresh} size={17} /> {busy ? 'Retrying…' : 'Retry'}
      </button>
      {busy && <p role="status">Loading again…</p>}
    </div>
  );
}

// Import ki client-side buniyadi jaanch: har sawal mein subject,
// topic, question, theek 4 options, sahi answer aur proper
// step-wise explanation hona chahiye. Explanation ka pakka format:
// Given, Concept/Formula, Step 1, Step 2..., Final answer,
// Common mistake — backend bhi yahi jaanchta hai, isliye galti
// yahin, field ke paas, server par bhejne se pehle dikh jaati hai.
// Galti English mein, sawal number ke saath.
function validateImportQuestions(questions) {
  const problems = [];
  questions.forEach((q, i) => {
    const n = i + 1;
    if (!q || typeof q !== 'object') {
      problems.push(`Question ${n}: each entry must be an object.`);
      return;
    }
    if (!String(q.subject || '').trim()) problems.push(`Question ${n}: subject is missing.`);
    if (!String(q.topic || '').trim()) problems.push(`Question ${n}: topic is missing.`);
    if (!String(q.question || '').trim()) problems.push(`Question ${n}: question text is missing.`);
    const explanationCheck = validateExplanationFormat(q.explanation);
    if (!explanationCheck.ok) {
      problems.push(
        explanationCheck.missing.length > 0
          ? `Question ${n}: explanation must be step-wise — missing ${explanationCheck.missing.join(', ')}. Use this format: ${EXPLANATION_FORMAT}`
          : `Question ${n}: explanation sections are out of order. Use this format: ${EXPLANATION_FORMAT}`
      );
    }
    const options = Array.isArray(q.options) ? q.options : null;
    if (!options || options.length !== 4
      || options.some((o) => !String(o ?? '').trim())) {
      problems.push(`Question ${n}: options must contain exactly 4 non-empty choices.`);
      return;
    }
    const idx = q.answer_index ?? q.answerIndex;
    if (idx !== undefined && idx !== null) {
      if (!Number.isInteger(idx) || idx < 0 || idx > 3) {
        problems.push(`Question ${n}: answer_index must be a whole number from 0 to 3.`);
      }
    } else if (q.correctAnswer !== undefined && q.correctAnswer !== null
      && String(q.correctAnswer).trim() !== '') {
      const ok = Number.isInteger(q.correctAnswer)
        ? q.correctAnswer >= 0 && q.correctAnswer <= 3
        : options.some((o) => String(o).trim() === String(q.correctAnswer).trim());
      if (!ok) {
        problems.push(`Question ${n}: correctAnswer must match one of the 4 options.`);
      }
    } else {
      problems.push(`Question ${n}: give answer_index (0 to 3) or correctAnswer.`);
    }
  });
  return problems;
}

function Skeleton({ rows = 3 }) {
  return (
    <div className={styles.skeleton} aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i} className={styles.skeletonBar}
          style={{ width: `${92 - i * 14}%` }}
        />
      ))}
    </div>
  );
}

export default function AdminPage() {
  const authState = useAuthGuard();
  // loading | forbidden | auth | error | ready
  const [phase, setPhase] = useState('loading');
  const [phaseError, setPhaseError] = useState('');
  const [counts, setCounts] = useState([]);
  const [review, setReview] = useState(null); // null=loading
  const [reviewError, setReviewError] = useState('');
  const [users, setUsers] = useState(null);
  const [usersError, setUsersError] = useState('');
  const [actionBusyId, setActionBusyId] = useState(null);
  const [busyAction, setBusyAction] = useState('');
  // AD1: approve/reject seedha nahi — pehle confirm dialog
  // (reject par wajah), phir action, phir toast.
  const [pendingAction, setPendingAction] = useState(null); // {question, action}
  const [rejectReason, setRejectReason] = useState('');
  const [reviewSearch, setReviewSearch] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [topSearch, setTopSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');
  const [reviewLoading, setReviewLoading] = useState(false);
  const [usersLoading, setUsersLoading] = useState(false);
  const [importError, setImportError] = useState(false);
  const hasLoadedRef = useRef(false);
  const [updatedAt, setUpdatedAt] = useState(null);
  const dialogRef = useRef(null);
  const triggerRef = useRef(null);
  const reviewHeadingRef = useRef(null);
  const topSearchRef = useRef(null);
  const [actionNote, setActionNote] = useState('');
  // Roz 100 sawal import: JSON paste -> pending_review queue.
  const [importText, setImportText] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importResult, setImportResult] = useState('');
  const [actionError, setActionError] = useState('');
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // Top bar ki pill search asal hai: ek hi search review queue aur
  // users dono ko filter karti hai, teeno search box sync rehte
  // hain. Cmd/Ctrl+K usi par focus le jaata hai.
  const setAllSearch = useCallback((value) => {
    setTopSearch(value);
    setReviewSearch(value);
    setUserSearch(value);
  }, []);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        topSearchRef.current?.focus();
        topSearchRef.current?.select?.();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const loadReview = useCallback(async () => {
    setReviewLoading(true);
    try {
      const res = await apiGet(
        `${API_BASE_URL}/admin/questions/review`, {}, NO_REDIRECT
      );
      if (mountedRef.current) {
        setReview(normalizeReviewQuestions(res.data));
        setReviewError('');
      }
    } catch (err) {
      if (!mountedRef.current) return;
      // Purana data rakho — error ke saath wahi dikhta rahe.
      setReview((prev) => prev ?? []);
      setReviewError(apiErrorMessage(
        err, 'The review queue could not load. Please try again.'
      ));
    } finally {
      if (mountedRef.current) setReviewLoading(false);
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const res = await apiGet(`${API_BASE_URL}/admin/users`, {}, NO_REDIRECT);
      if (mountedRef.current) {
        setUsers(normalizeAdminUsers(res.data));
        setUsersError('');
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setUsers((prev) => prev ?? []);
      setUsersError(apiErrorMessage(
        err, 'The user list could not load. Please try again.'
      ));
    } finally {
      if (mountedRef.current) setUsersLoading(false);
    }
  }, []);

  const loadAll = useCallback(async () => {
    setRefreshing(true);
    // Refresh par purana data screen par rakho — poora skeleton
    // sirf pehli load par (audit round 2).
    if (!hasLoadedRef.current) {
      setPhase('loading');
      setReview(null);
      setUsers(null);
    }
    setPhaseError('');
    setRefreshError('');
    try {
      const res = await apiGet(`${API_BASE_URL}/admin/overview`, {}, NO_REDIRECT);
      if (!mountedRef.current) return;
      setCounts(normalizeOverview(res.data));
      hasLoadedRef.current = true;
      setPhase('ready');
      setUpdatedAt(new Date());
      loadReview();
      loadUsers();
    } catch (err) {
      if (!mountedRef.current) return;
      if (hasLoadedRef.current && !isForbiddenError(err)
        && !isAuthRequiredError(err)) {
        // Refresh fail: purana data waisa hi, sirf note dikhao.
        setRefreshError(
          'Refresh could not finish, so the numbers below may be out of date. '
          + 'Check your connection and tap Refresh again.'
        );
      } else if (isForbiddenError(err)) {
        setPhase('forbidden');
      } else if (isAuthRequiredError(err)) {
        setPhase('auth');
      } else {
        setPhase('error');
        // 404/500 par sirf "Not Found" nahi: access check fail
        // hua hai, access ka faisla nahi — imaandaar sandesh.
        setPhaseError(adminAccessErrorMessage(err));
      }
    } finally {
      if (mountedRef.current) setRefreshing(false);
    }
  }, [loadReview, loadUsers]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial server fetch
    if (isAuthReady(authState)) loadAll();
  }, [authState, loadAll]);

  const closeConfirm = () => {
    setPendingAction(null);
    triggerRef.current?.focus?.();
  };

  // Dialog khulne par focus andar, band hone par trigger par wapas.
  useEffect(() => {
    if (!pendingAction) return undefined;
    const el = dialogRef.current?.querySelector(
      '[data-autofocus]') || dialogRef.current?.querySelector('button');
    el?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') { closeConfirm(); return; }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      // Focus trap: Tab dialog ke andar hi ghoome.
      const focusables = Array.from(dialogRef.current.querySelectorAll(
        'button:not([disabled]), textarea, input, [href], [tabindex]:not([tabindex="-1"])'
      )).filter((node) => node.offsetParent !== null);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [pendingAction]);

  const openConfirm = (question, action, event) => {
    triggerRef.current = event?.currentTarget || null;
    setRejectReason('');
    setPendingAction({ question, action });
  };

  const actOnQuestion = async (question, action, reason = '') => {
    if (actionBusyId !== null) return;
    setActionBusyId(question.id);
    setBusyAction(action);
    setActionNote('');
    setActionError('');
    try {
      await apiPost(
        `${API_BASE_URL}/admin/questions/${encodeURIComponent(question.id)}/${action}`,
        action === 'reject' && reason ? { reason } : {},
        {},
        NO_REDIRECT
      );
      if (!mountedRef.current) return;
      setReview((prev) => (prev || []).filter((q) => q.id !== question.id));
      setCounts((prev) => prev.map((c) => (
        c.label === 'Pending review'
          ? { ...c, value: Math.max(0, c.value - 1) }
          : c
      )));
      const note = action === 'approve'
        ? 'Question approved. Students can now see it in the bank.'
        : `Question rejected and removed from the queue.${reason ? ` Reason noted: ${reason}` : ''} This cannot be undone from here.`;
      setActionNote(note);
      toast(note, 'success');
      // Item hat gaya — focus queue heading par, khoya nahi (AD2).
      reviewHeadingRef.current?.focus();
    } catch (err) {
      if (!mountedRef.current) return;
      const msg = apiErrorMessage(
        err,
        `We could not confirm whether that question was ${action === 'approve' ? 'approved' : 'rejected'} — it may or may not have gone through. It is still shown in the queue here; refresh the queue to check its real state before trying again.`
      );
      setActionError(msg);
      toast(msg, 'error');
    } finally {
      if (mountedRef.current) { setActionBusyId(null); setBusyAction(''); }
    }
  };

  const importQuestions = async () => {
    if (importBusy) return;
    let parsed;
    try {
      parsed = JSON.parse(importText);
    } catch {
      setImportError(true);
      setImportResult('That is not valid JSON. Paste a list like: [{"subject":"Physics","topic":"Optics","question":"...","options":["a","b","c","d"],"answer_index":0,"explanation":"Given: ... Concept/Formula: ... Step 1: ... Step 2: ... Final answer: ... Common mistake: ..."}]');
      return;
    }
    const questions = Array.isArray(parsed) ? parsed : parsed?.questions;
    if (!Array.isArray(questions) || questions.length === 0) {
      setImportError(true);
      setImportResult('The question list is empty. Paste a JSON list of questions first.');
      return;
    }
    if (questions.length > 100) {
      setImportError(true);
      setImportResult('Import at most 100 questions at a time — please shorten the list.');
      return;
    }
    const problems = validateImportQuestions(questions);
    if (problems.length > 0) {
      setImportError(true);
      setImportResult(
        `Nothing was imported. Fix ${problems.length} problem${problems.length === 1 ? '' : 's'} first: `
        + problems.slice(0, 5).join(' ')
        + (problems.length > 5 ? ` (and ${problems.length - 5} more)` : '')
      );
      return;
    }
    setImportBusy(true);
    setImportError(false);
    setImportResult('');
    try {
      const res = await apiPost(
        `${API_BASE_URL}/admin/questions/import`,
        { questions }, {}, NO_REDIRECT
      );
      const d = res.data || {};
      const invalid = Array.isArray(d.invalid) ? d.invalid : [];
      setImportError(false);
      setImportResult(
        `Import finished: ${d.imported ?? 0} new questions are in pending review, ` +
        `${d.duplicates ?? 0} duplicates were held back, ${invalid.length} invalid were held back` +
        (invalid.length
          ? ` (${invalid.map((r) => `#${r.index}: ${r.reason}`).join('; ')})`
          : '') +
        '. Students will see them only after you approve them.'
      );
      if ((d.imported ?? 0) > 0) { setImportText(''); loadReview(); }
    } catch (err) {
      setImportError(true);
      setImportResult(apiErrorMessage(
        err, 'We could not confirm that import — some questions may already be in pending review. Refresh the review queue to check before importing again.'
      ));
    } finally {
      if (mountedRef.current) setImportBusy(false);
    }
  };

  const visibleReview = (review || []).filter((q) => {
    const needle = reviewSearch.trim().toLowerCase();
    if (!needle) return true;
    return [q.subject, q.topic, q.question].filter(Boolean)
      .join(' ').toLowerCase().includes(needle);
  });
  const visibleUsers = (users || []).filter((u) => {
    const needle = userSearch.trim().toLowerCase();
    if (!needle) return true;
    return [u.name, u.email].filter(Boolean)
      .join(' ').toLowerCase().includes(needle);
  });

  const ready = phase === 'ready';
  const pendingCount = review
    ? review.length
    : (counts.find((c) => c.label === 'Pending review')?.value ?? null);

  const scrollToReview = () => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('admin-review-section')
      ?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <main className={styles.shell}>
      <Head><title>Admin Panel | JEE Solver</title></Head>

      {/* Safed sidebar: logo, MENU, WORKSPACE, navy promo card */}
      <aside className={styles.sidebar}>
        <Link href="/dashboard" className={styles.logoRow} aria-label="JEE Solver dashboard">
          <span className={styles.logoMark} aria-hidden="true">J</span>
          <span className={styles.logoText}>
            <span className={styles.logoName}>JEE Solver</span>
            <span className={styles.logoSub}>Admin Panel</span>
          </span>
        </Link>
        {ready && (
          <>
            <p className={styles.navLabel}>MENU</p>
            <nav className={styles.navRow} aria-label="Admin sections">
              <a
                href="#admin-overview"
                className={`${styles.navItem} ${styles.navItemActive}`}
                aria-current="true"
              >
                <Icon d={ICONS.grid} size={19} />
                <span className={styles.navText}>Overview</span>
              </a>
              <a href="#admin-review-section" className={styles.navItem}>
                <Icon d={ICONS.checkSquare} size={19} />
                <span className={styles.navText}>Question review</span>
                {pendingCount !== null && pendingCount > 0 && (
                  <span className={styles.navBadge}>{pendingCount}</span>
                )}
              </a>
              <a href="#admin-users-section" className={styles.navItem}>
                <Icon d={ICONS.users} size={19} />
                <span className={styles.navText}>Users</span>
                {users && users.length > 0 && (
                  <span className={`${styles.navBadge} ${styles.navBadgeSoft}`}>
                    {users.length}
                  </span>
                )}
              </a>
            </nav>
          </>
        )}
        <p className={styles.navLabel}>WORKSPACE</p>
        <nav
          className={`${styles.navRow} ${styles.navRowWorkspace}`}
          aria-label="Workspace"
        >
          <Link href="/dashboard" className={styles.navItem}>
            <Icon d={ICONS.home} size={19} />
            <span className={styles.navText}>Dashboard</span>
          </Link>
          <Link href="/" className={styles.navItem}>
            <Icon d={ICONS.layers} size={19} />
            <span className={styles.navText}>Home page</span>
          </Link>
        </nav>
        <div className={styles.promo}>
          <p className={styles.promoTitle}>Question review</p>
          <p className={styles.promoText}>
            {ready && pendingCount !== null
              ? pendingCount > 0
                ? `${pendingCount} question${pendingCount === 1 ? '' : 's'} waiting for your approval before students can see them.`
                : 'Queue is clear. New AI-generated questions will wait here for your approval.'
              : 'AI-generated questions wait here for approval before students can see them.'}
          </p>
          {ready ? (
            <a href="#admin-review-section" className={styles.promoBtn}>
              Open queue <Icon d={ICONS.arrowRight} size={16} />
            </a>
          ) : (
            <Link
              href="/dashboard"
              className={`${styles.promoBtn} ${styles.promoBtnIcon}`}
              aria-label="Back to dashboard"
              title="Back to dashboard"
            >
              <Icon d={ICONS.home} size={19} />
            </Link>
          )}
        </div>
      </aside>

      <div className={styles.main}>
        {/* Top bar: pill search (CmdK), bell, avatar */}
        <div className={styles.topbar}>
          <div className={styles.searchPill}>
            <Icon d={ICONS.search} size={18} />
            <input
              ref={topSearchRef}
              type="search"
              value={topSearch}
              onChange={(e) => setAllSearch(e.target.value)}
              placeholder={ready ? 'Search queue & users…' : 'Search (once admin data loads)'}
              aria-label="Search review queue and users"
              disabled={!ready}
            />
            <kbd className={styles.kbd} aria-hidden="true">⌘K</kbd>
          </div>
          <div className={styles.topSpacer} />
          <ThemeToggle className={styles.themeToggle} />
          {ready && (
            <button
              type="button"
              className={styles.bellBtn}
              onClick={scrollToReview}
              aria-label={pendingCount
                ? `Question review queue, ${pendingCount} pending`
                : 'Question review queue'}
            >
              <Icon d={ICONS.bell} size={20} />
              {pendingCount !== null && pendingCount > 0 && (
                <span className={styles.bellBadge} aria-hidden="true">
                  {pendingCount}
                </span>
              )}
            </button>
          )}
          <div className={styles.avatarWrap}>
            <span className={styles.avatar} aria-hidden="true">
              <Icon d={ICONS.shield} size={20} />
            </span>
            <span className={styles.avatarMeta}>
              <span className={styles.avatarName}>Admin Panel</span>
              <br />
              <span className={styles.avatarSub}>
                {ready ? 'Operator access' : 'JEE Solver'}
              </span>
            </span>
          </div>
        </div>

        {/* Page header: bold title, grey subtitle, ghost + navy pill */}
        <div className={`${styles.pageHead} ${styles.rise}`}>
          <div>
            <h1 className={styles.pageTitle}>Admin Panel</h1>
            <p className={styles.pageSub}>
              JEE Solver ke asal server totals, question review queue aur
              registered users — sab ek jagah, sirf asal data ke saath.
            </p>
          </div>
          {ready && (
            <div className={styles.headActions}>
              {updatedAt && (
                <span className={styles.updatedAt}>
                  Updated {updatedAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
                </span>
              )}
              <button
                type="button" className={styles.ghostBtn}
                onClick={loadAll} disabled={refreshing} aria-busy={refreshing}
              >
                <span className={refreshing ? styles.spin : undefined} style={{ display: 'inline-flex' }}>
                  <Icon d={ICONS.refresh} size={17} />
                </span>
                {refreshing ? 'Refreshing…' : 'Refresh'}
              </button>
              <a href="#admin-review-section" className={styles.primaryBtn}>
                <Icon d={ICONS.checkSquare} size={17} />
                Review queue{review ? ` (${review.length})` : ''}
              </a>
            </div>
          )}
        </div>

        {phase === 'loading' && (
          <div className={`${styles.card} ${styles.stateCard} ${styles.rise}`} style={{ '--d': '80ms' }}>
            <p role="status" className={styles.loadingNote}>
              Checking admin access…
            </p>
            <Skeleton rows={4} />
          </div>
        )}

        {phase === 'forbidden' && (
          <div role="alert" className={`${styles.card} ${styles.stateCard} ${styles.rise}`} style={{ '--d': '80ms' }}>
            <div className={styles.stateIcon}><Icon d={ICONS.shield} size={26} /></div>
            <h2 className={styles.stateTitle}>You do not have admin access</h2>
            <p className={styles.stateText}>
              Admin access nahi hai for this account. This panel is
              only for the product operator — if you believe your account
              should have admin access, ask the owner to grant it, then
              sign in again.
            </p>
            <Link href="/dashboard" className={styles.primaryBtn}>
              Back to your dashboard <Icon d={ICONS.arrowRight} size={16} />
            </Link>
          </div>
        )}

        {phase === 'auth' && (
          <div role="alert" className={`${styles.card} ${styles.stateCard} ${styles.rise}`} style={{ '--d': '80ms' }}>
            <div className={styles.stateIcon}><Icon d={ICONS.shield} size={26} /></div>
            <h2 className={styles.stateTitle}>Sign-in required</h2>
            <p className={styles.stateText}>
              Your session could not be verified, so admin data cannot load.
              Sign in again and reopen this panel.
            </p>
            <Link
              href={`/login?next=${encodeURIComponent('/admin')}`}
              className={styles.primaryBtn}
            >
              Go to sign in <Icon d={ICONS.arrowRight} size={16} />
            </Link>
          </div>
        )}

        {phase === 'error' && (
          <div className={`${styles.stateCard} ${styles.rise}`} style={{ '--d': '80ms' }}>
            <SectionError message={phaseError} onRetry={loadAll} />
          </div>
        )}

        {ready && refreshError && (
          <div role="alert" className={styles.errorBox} style={{ marginBottom: 16 }}>
            <p style={{ margin: 0 }}>{refreshError}</p>
          </div>
        )}

        {ready && (
          <>
            {/* Stat bento: pehla navy gradient, baaki safed */}
            <section id="admin-overview" aria-labelledby="admin-overview-title" className={styles.section} style={{ marginTop: 0 }}>
              <div className={styles.sectionHead}>
                <div>
                  <h2 id="admin-overview-title" className={styles.sectionTitle}>Overview</h2>
                  <p className={styles.sectionSub}>
                    All-time totals returned by the server, as of the last refresh.
                  </p>
                </div>
              </div>
              {counts.length === 0 ? (
                <div className={styles.card}>
                  <p className={styles.emptyNote}>
                    The server did not return any counts yet.
                  </p>
                </div>
              ) : (
                <div className={styles.statGrid}>
                  {counts.map((c, i) => (
                    <div
                      key={c.key}
                      className={`${styles.statCard} ${i === 0 ? styles.statHero : ''} ${styles.rise}`}
                      style={{ '--d': `${i * 80}ms` }}
                    >
                      <div className={styles.statTop}>
                        <span className={styles.statIcon}>
                          <Icon d={statIcon(c.label)} size={21} />
                        </span>
                        <span className={styles.deltaChip}>All-time total</span>
                      </div>
                      <CountUp value={c.value} className={styles.statValue} />
                      <div className={styles.statLabel}>{c.label}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Chart bento row: pill bars + donut + subject bars */}
            <div className={styles.chartGrid}>
              <div className={`${styles.card} ${styles.chartCard} ${styles.rise}`} style={{ '--d': '120ms' }}>
                <h3 className={styles.chartTitle}>Overview counts</h3>
                <p className={styles.chartSub}>
                  Server totals, sabse bade count ke hisaab se.
                </p>
                {counts.length === 0 ? (
                  <p className={styles.emptyNote}>
                    The server did not return any counts yet.
                  </p>
                ) : (
                  <PillBars
                    rows={counts.map((c) => ({ key: c.key, label: c.label, value: c.value }))}
                    ariaLabel="Overview counts"
                  />
                )}
              </div>

              <div className={`${styles.card} ${styles.chartCard} ${styles.rise}`} style={{ '--d': '200ms' }}>
                <h3 className={styles.chartTitle}>Users by role</h3>
                <p className={styles.chartSub}>
                  Registered users ki asal admin / student ginati.
                </p>
                {users === null && !usersError && (
                  <>
                    <p role="status" className={styles.loadingNote}>Loading users…</p>
                    <Skeleton rows={3} />
                  </>
                )}
                {usersError && (
                  <SectionError message={usersError} onRetry={loadUsers} busy={usersLoading} />
                )}
                {users !== null && !usersError && !usersLoading && users.length === 0 && (
                  <p className={styles.emptyNote}>
                    No users returned by the server yet.
                  </p>
                )}
                {users !== null && users.length > 0 && (
                  <RoleDonut users={users} />
                )}
              </div>

              <div className={`${styles.card} ${styles.chartCard} ${styles.rise}`} style={{ '--d': '280ms' }}>
                <h3 className={styles.chartTitle}>Review queue by subject</h3>
                <p className={styles.chartSub}>
                  Approval ke intezaar mein khade sawal, subject ke hisaab se.
                </p>
                {review === null && !reviewError && (
                  <>
                    <p role="status" className={styles.loadingNote}>Loading review queue…</p>
                    <Skeleton rows={3} />
                  </>
                )}
                {reviewError && (
                  <SectionError message={reviewError} onRetry={loadReview} busy={reviewLoading} />
                )}
                {review !== null && !reviewError && !reviewLoading && review.length === 0 && (
                  <p className={styles.emptyNote}>
                    No questions are waiting for review.
                  </p>
                )}
                {review !== null && review.length > 0 && (
                  <PillBars
                    rows={subjectRows(review)}
                    ariaLabel="Review queue questions by subject"
                  />
                )}
              </div>
            </div>

            {/* Roz 100 sawal import */}
            <section aria-labelledby="admin-import-title" className={styles.section}>
              <div className={styles.sectionHead}>
                <div>
                  <h2 id="admin-import-title" className={styles.sectionTitle}>Import daily questions (up to 100)</h2>
                  <p className={styles.sectionSub}>
                    Paste a JSON list — every question is validated and
                    de-duplicated into pending review. Students never see
                    a question before you approve it. The topic must be a
                    syllabus unit.
                  </p>
                </div>
              </div>
              <div className={styles.card}>
                <label htmlFor="admin-import-json" className={styles.emptyNote}>
                  Questions JSON: subject, topic, question, options (exactly 4),
                  answer_index (0 to 3) or correctAnswer, explanation.
                  Every explanation must be in proper step-wise detail:
                  Given, Concept/Formula, Step 1, Step 2 and further steps,
                  Final answer, Common mistake — in that order. An explanation
                  without this format will not be imported.
                </label>
                <textarea
                  id="admin-import-json"
                  value={importText}
                  onChange={(e) => { setImportText(e.target.value); setImportError(false); }}
                  rows={8}
                  aria-invalid={importError ? true : undefined}
                  aria-describedby={importResult ? 'admin-import-help admin-import-result' : 'admin-import-help'}
                  style={{ width: '100%', marginTop: 8 }}
                  placeholder='[{"subject":"Physics","topic":"Optics","question":"...","options":["a","b","c","d"],"answer_index":0,"explanation":"Given: ... Concept/Formula: ... Step 1: ... Step 2: ... Final answer: ... Common mistake: ..."}]'
                />
                <p id="admin-import-help" className={styles.emptyNote} style={{ marginTop: 8 }}>
                  Each question needs a subject, a topic, exactly 4 options and
                  an answer_index from 0 to 3 (or a correctAnswer matching one option).
                  The explanation of every question must follow this exact
                  step-wise format: {EXPLANATION_FORMAT} Problems — including
                  a missing explanation section — are reported right here,
                  next to this field, before anything is sent.
                </p>
                {importResult && (
                  <p
                    id="admin-import-result"
                    role={importError ? 'alert' : 'status'}
                    className={styles.emptyNote}
                    style={{
                      marginTop: 8,
                      ...(importError
                        ? {
                          color: 'var(--app-alert)',
                          background: 'var(--app-alert-soft)',
                          border: '1px solid var(--app-alert)',
                          borderRadius: 10,
                          padding: '10px 12px',
                          fontWeight: 600,
                        }
                        : {}),
                    }}
                  >
                    {importResult}
                  </p>
                )}
                <button
                  type="button"
                  onClick={importQuestions}
                  disabled={importBusy || !importText.trim()}
                  aria-busy={importBusy}
                  style={{ marginTop: 8 }}
                >
                  {importBusy ? 'Importing…' : 'Import questions'}
                </button>
              </div>
            </section>

            {/* Review queue list card */}
            <section
              id="admin-review-section" aria-labelledby="admin-review"
              className={`${styles.card} ${styles.section} ${styles.rise}`}
              style={{ '--d': '160ms' }}
            >
              <div className={styles.sectionHead}>
                <div>
                  <h2
                    id="admin-review" ref={reviewHeadingRef} tabIndex={-1}
                    className={styles.sectionTitle}
                  >
                    Question review queue
                  </h2>
                  <p className={styles.sectionSub}>
                    Approve karne par sawal students ko dikhega; reject par
                    queue se hat jayega.
                  </p>
                </div>
                {review && (
                  <span className={styles.countChip}>
                    {review.length} pending
                  </span>
                )}
              </div>
              {actionNote && (
                <p role="status" className={styles.successNote}>{actionNote}</p>
              )}
              {actionError && (
                <div role="alert" className={styles.errorBox} style={{ marginBottom: 16 }}>
                  <p style={{ margin: 0 }}>{actionError}</p>
                </div>
              )}
              {review === null && !reviewError && (
                <>
                  <p role="status" className={styles.loadingNote}>Loading review queue…</p>
                  <Skeleton rows={4} />
                </>
              )}
              {reviewError && (
                <SectionError message={reviewError} onRetry={loadReview} busy={reviewLoading} />
              )}
              {reviewLoading && review !== null && !reviewError && (
                <p role="status" className={styles.loadingNote}>Refreshing review queue…</p>
              )}
              {review !== null && !reviewError && !reviewLoading && review.length === 0 && (
                <p className={styles.emptyNote}>
                  No questions are waiting for review. New AI-generated
                  questions will appear here before students can see them.
                </p>
              )}
              {review !== null && review.length > 0 && (
                <div className={styles.searchBox}>
                  <label htmlFor="admin-review-search" className={styles.searchLabel}>
                    Search the review queue
                  </label>
                  <div className={styles.searchInputWrap}>
                    <Icon d={ICONS.search} size={18} />
                    <input
                      id="admin-review-search" type="search" value={reviewSearch}
                      onChange={(e) => setAllSearch(e.target.value)}
                      placeholder="Subject, topic or question text"
                      aria-describedby="admin-review-search-count"
                    />
                  </div>
                  <p id="admin-review-search-count" role="status" className={styles.searchCount}>
                    {visibleReview.length} of {review.length} question{review.length === 1 ? '' : 's'} shown
                  </p>
                </div>
              )}
              {review !== null && review.length > 0 && visibleReview.length === 0 && (
                <p className={styles.emptyNote}>
                  No question matches “{reviewSearch}”.{' '}
                  <button type="button" className={styles.ghostBtn} onClick={() => setAllSearch('')}>
                    Clear search
                  </button>
                </p>
              )}
              {visibleReview.map((q, qi) => (
                <article
                  key={q.id}
                  className={`${styles.questionCard} ${styles.rise}`}
                  style={{ '--d': `${Math.min(qi, 6) * 60}ms` }}
                >
                  <div className={styles.chipRow}>
                    {q.subject && (
                      <span className={`${styles.pastelChip} ${styles.chipBlue}`}>{q.subject}</span>
                    )}
                    {q.topic && (
                      <span className={`${styles.pastelChip} ${styles.chipSky}`}>{q.topic}</span>
                    )}
                    {q.status && (
                      <span className={`${styles.pastelChip} ${styles.chipAmber}`}>{q.status}</span>
                    )}
                    {q.createdAt && (
                      <span className={styles.metaText}>
                        {new Date(q.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                    )}
                  </div>
                  <p className={styles.questionText}>{q.question}</p>
                  {q.options.length > 0 && (
                    <ol className={styles.options}>
                      {q.options.map((opt, i) => (
                        <li
                          key={i}
                          className={`${styles.option} ${opt === q.correctAnswer ? styles.optionCorrect : ''}`}
                        >
                          <span className={styles.optionKey} aria-hidden="true">
                            {String.fromCharCode(65 + i)}.
                          </span>
                          <span>
                            {opt}{opt === q.correctAnswer ? ' ✓ (marked correct)' : ''}
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                  {q.correctAnswer && q.options.length === 0 && (
                    <p className={styles.explanation} style={{ color: 'var(--app-teal)', fontWeight: 700 }}>
                      Marked correct: {q.correctAnswer}
                    </p>
                  )}
                  {q.explanation && (
                    <div className={styles.explanation}>
                      <p style={{ margin: '0 0 8px', fontWeight: 700 }}>Explanation:</p>
                      <StepwiseExplanation text={q.explanation} />
                    </div>
                  )}
                  <div className={styles.actionRow}>
                    <button
                      type="button"
                      className={styles.blueBtn}
                      disabled={actionBusyId === q.id}
                      aria-busy={actionBusyId === q.id && busyAction === 'approve'}
                      onClick={(e) => openConfirm(q, 'approve', e)}
                    >
                      <Icon d={ICONS.check} size={17} />
                      {actionBusyId === q.id && busyAction === 'approve' ? 'Approving…' : 'Approve'}
                    </button>
                    <button
                      type="button"
                      className={styles.dangerBtn}
                      disabled={actionBusyId === q.id}
                      aria-busy={actionBusyId === q.id && busyAction === 'reject'}
                      onClick={(e) => openConfirm(q, 'reject', e)}
                    >
                      <Icon d={ICONS.x} size={17} />
                      {actionBusyId === q.id && busyAction === 'reject' ? 'Rejecting…' : 'Reject'}
                    </button>
                  </div>
                </article>
              ))}
            </section>

            {/* Users list card */}
            <section
              id="admin-users-section" aria-labelledby="admin-users"
              className={`${styles.card} ${styles.section} ${styles.rise}`}
              style={{ '--d': '220ms' }}
            >
              <div className={styles.sectionHead}>
                <div>
                  <h2 id="admin-users" className={styles.sectionTitle}>Users</h2>
                  <p className={styles.sectionSub}>
                    Registered users, jaisa server ne bheja.
                  </p>
                </div>
                {users && (
                  <span className={styles.countChip}>{users.length} total</span>
                )}
              </div>
              {users === null && !usersError && (
                <>
                  <p role="status" className={styles.loadingNote}>Loading users…</p>
                  <Skeleton rows={4} />
                </>
              )}
              {usersError && (
                <SectionError message={usersError} onRetry={loadUsers} busy={usersLoading} />
              )}
              {usersLoading && users !== null && !usersError && (
                <p role="status" className={styles.loadingNote}>Refreshing users…</p>
              )}
              {users !== null && !usersError && !usersLoading && users.length === 0 && (
                <p className={styles.emptyNote}>No users returned by the server yet.</p>
              )}
              {users !== null && users.length > 0 && (
                <div className={styles.searchBox}>
                  <label htmlFor="admin-user-search" className={styles.searchLabel}>
                    Search users
                  </label>
                  <div className={styles.searchInputWrap}>
                    <Icon d={ICONS.search} size={18} />
                    <input
                      id="admin-user-search" type="search" value={userSearch}
                      onChange={(e) => setAllSearch(e.target.value)}
                      placeholder="Name or email"
                      aria-describedby="admin-user-search-count"
                    />
                  </div>
                  <p id="admin-user-search-count" role="status" className={styles.searchCount}>
                    {visibleUsers.length} of {users.length} user{users.length === 1 ? '' : 's'} shown
                  </p>
                </div>
              )}
              {users !== null && users.length > 0 && visibleUsers.length === 0 && (
                <p className={styles.emptyNote}>
                  No user matches “{userSearch}”.{' '}
                  <button type="button" className={styles.ghostBtn} onClick={() => setAllSearch('')}>
                    Clear search
                  </button>
                </p>
              )}
              {users !== null && visibleUsers.length > 0 && (
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <caption>
                      Registered users as returned by the server
                    </caption>
                    <thead>
                      <tr>
                        {['Name', 'Email', 'Coins', 'Streak', 'Role', 'Joined'].map((h) => (
                          <th key={h} scope="col">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {visibleUsers.map((u) => (
                        <tr key={u.id}>
                          <td>
                            <span className={styles.userCell}>
                              <span className={styles.userAvatar} aria-hidden="true">
                                {(u.name || u.email || '?').charAt(0).toUpperCase()}
                              </span>
                              {u.name || '—'}
                            </span>
                          </td>
                          <td className={styles.mutedCell}>{u.email || '—'}</td>
                          <td className={styles.numCell}>{u.coins ?? '—'}</td>
                          <td className={styles.numCell}>{u.streak ?? '—'}</td>
                          <td>
                            <span className={`${styles.pastelChip} ${u.isAdmin ? styles.roleAdmin : styles.roleStudent}`}>
                              {u.isAdmin ? 'Admin' : 'Student'}
                            </span>
                            {u.disabled && (
                              <>
                                {' '}
                                <span className={`${styles.pastelChip} ${styles.chipAmber}`}>
                                  disabled
                                </span>
                              </>
                            )}
                          </td>
                          <td className={styles.mutedCell}>
                            {u.createdAt
                              ? new Date(u.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {pendingAction && (
        <div
          className={styles.overlay}
          onClick={(e) => { if (e.target === e.currentTarget) closeConfirm(); }}
        >
          <div
            ref={dialogRef} role="dialog" aria-modal="true"
            aria-labelledby="admin-confirm-title"
            aria-describedby="admin-confirm-desc"
            className={styles.dialog}
          >
            <h2 id="admin-confirm-title" className={styles.dialogTitle}>
              {pendingAction.action === 'approve' ? 'Approve this question?' : 'Reject this question?'}
            </h2>
            <p id="admin-confirm-desc" className={styles.dialogText}>
              {pendingAction.action === 'approve'
                ? 'It will leave the review queue and students will be able to see it. Check the marked correct answer once more before you confirm.'
                : 'It will leave the review queue and students will not see it. This cannot be undone from this panel, so confirm only if you are sure.'}
            </p>
            <p className={styles.dialogQuote}>
              {String(pendingAction.question.question || '').slice(0, 240)}
            </p>
            {pendingAction.action === 'reject' && (
              <div style={{ marginBottom: 4 }}>
                <label htmlFor="admin-reject-reason" className={styles.searchLabel}>
                  Reason for rejecting (optional)
                </label>
                <textarea
                  id="admin-reject-reason" data-autofocus value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  rows={3} maxLength={300}
                  aria-describedby="admin-reject-reason-help"
                  placeholder="For example: wrong correct answer, or unclear wording"
                  className={styles.textarea}
                />
                <p id="admin-reject-reason-help" className={styles.helpText}>
                  The reason is shown in your confirmation message so you can keep a record of why.
                </p>
              </div>
            )}
            <div className={styles.dialogActions}>
              <button type="button" className={styles.ghostBtn} onClick={closeConfirm}>
                Cancel
              </button>
              <button
                type="button"
                data-autofocus={pendingAction.action === 'approve' ? true : undefined}
                className={pendingAction.action === 'approve'
                  ? styles.blueBtn
                  : `${styles.dangerBtn} ${styles.dangerSolid}`}
                onClick={() => {
                  const { question, action } = pendingAction;
                  const reason = rejectReason.trim();
                  setPendingAction(null);
                  actOnQuestion(question, action, reason);
                }}
              >
                {pendingAction.action === 'approve' ? 'Yes, approve' : 'Yes, reject'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
