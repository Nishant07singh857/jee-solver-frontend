// pages/admin.js — Admin Panel.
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

const NO_REDIRECT = { redirectOnAuthRequired: false };

const shell = {
  minHeight: '100vh',
  background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #0f172a 100%)',
  color: '#e2e8f0',
  fontFamily: "'Inter', sans-serif",
  padding: '24px 16px 64px',
};
const wrap = { maxWidth: 980, margin: '0 auto' };
const card = {
  background: 'rgba(30,41,59,0.7)',
  border: '1px solid rgba(255,255,255,0.08)',
  borderRadius: 16,
  padding: 20,
  marginBottom: 20,
};
const primaryBtn = {
  background: 'linear-gradient(to right,#4f46e5,#7c3aed)', /* white AA 6.29/5.70 */
  color: '#fff', border: 'none', borderRadius: 10,
  padding: '10px 18px', fontWeight: 700, cursor: 'pointer',
  minHeight: 44,
};
const ghostBtn = {
  background: 'rgba(255,255,255,0.06)', color: '#cbd5e1',
  border: '1px solid rgba(255,255,255,0.14)', borderRadius: 10,
  padding: '10px 18px', fontWeight: 600, cursor: 'pointer',
  minHeight: 44,
};
const errorBox = {
  color: '#fca5a5', background: 'rgba(239,68,68,0.1)',
  border: '1px solid rgba(239,68,68,0.35)', borderRadius: 12,
  padding: '12px 16px',
};

function SectionError({ message, onRetry }) {
  return (
    <div role="alert" style={errorBox}>
      <p style={{ margin: '0 0 10px' }}>{message}</p>
      <button type="button" style={ghostBtn} onClick={onRetry}>Retry</button>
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
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(null);
  const dialogRef = useRef(null);
  const triggerRef = useRef(null);
  const reviewHeadingRef = useRef(null);
  const [actionNote, setActionNote] = useState('');
  const [actionError, setActionError] = useState('');
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const loadReview = useCallback(async () => {
    setReviewError('');
    try {
      const res = await apiGet(
        `${API_BASE_URL}/admin/questions/review`, {}, NO_REDIRECT
      );
      if (mountedRef.current) setReview(normalizeReviewQuestions(res.data));
    } catch (err) {
      if (!mountedRef.current) return;
      setReview([]);
      setReviewError(apiErrorMessage(
        err, 'The review queue could not load. Please try again.'
      ));
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setUsersError('');
    try {
      const res = await apiGet(`${API_BASE_URL}/admin/users`, {}, NO_REDIRECT);
      if (mountedRef.current) setUsers(normalizeAdminUsers(res.data));
    } catch (err) {
      if (!mountedRef.current) return;
      setUsers([]);
      setUsersError(apiErrorMessage(
        err, 'The user list could not load. Please try again.'
      ));
    }
  }, []);

  const loadAll = useCallback(async () => {
    setRefreshing(true);
    setPhase('loading');
    setPhaseError('');
    setReview(null);
    setUsers(null);
    try {
      const res = await apiGet(`${API_BASE_URL}/admin/overview`, {}, NO_REDIRECT);
      if (!mountedRef.current) return;
      setCounts(normalizeOverview(res.data));
      setPhase('ready');
      setUpdatedAt(new Date());
      loadReview();
      loadUsers();
    } catch (err) {
      if (!mountedRef.current) return;
      if (isForbiddenError(err)) {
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
    const onKey = (e) => { if (e.key === 'Escape') closeConfirm(); };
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
        {},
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
        `That question could not be ${action === 'approve' ? 'approved' : 'rejected'}. It is still in the queue — check your connection and try again.`
      );
      setActionError(msg);
      toast(msg, 'error');
    } finally {
      if (mountedRef.current) { setActionBusyId(null); setBusyAction(''); }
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

  return (
    <main style={shell}>
      <Head><title>Admin Panel | JEE Solver</title></Head>
      <div style={wrap}>
        <p style={{ margin: '0 0 16px' }}>
          <Link href="/dashboard" className="tap-target" style={{ color: '#a5b4fc', fontWeight: 600, display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>
            ← Dashboard
          </Link>
        </p>
        <div style={{
          display: 'flex', justifyContent: 'space-between',
          alignItems: 'center', gap: 12, flexWrap: 'wrap',
        }}>
          <h1 style={{ fontSize: '1.9rem', margin: 0 }}>Admin Panel</h1>
          {phase === 'ready' && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              {updatedAt && (
                <span style={{ color: '#94a3b8', fontSize: '0.85rem' }}>
                  Updated {updatedAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
                </span>
              )}
              <button type="button" style={ghostBtn} onClick={loadAll} disabled={refreshing} aria-busy={refreshing}>
                {refreshing ? 'Refreshing…' : 'Refresh'}
              </button>
            </span>
          )}
        </div>

        {phase === 'loading' && (
          <p role="status" style={{ color: '#94a3b8', marginTop: 24 }}>
            Checking admin access…
          </p>
        )}

        {phase === 'forbidden' && (
          <div role="alert" style={{ ...card, marginTop: 24 }}>
            <h2 style={{ marginTop: 0 }}>You do not have admin access</h2>
            <p style={{ color: '#cbd5e1', lineHeight: 1.7 }}>
              Admin access nahi hai for this account. This panel is
              only for the product operator — if you believe your account
              should have admin access, ask the owner to grant it, then
              sign in again.
            </p>
            <Link href="/dashboard" style={{ color: '#a5b4fc', fontWeight: 700 }}>
              Back to your dashboard →
            </Link>
          </div>
        )}

        {phase === 'auth' && (
          <div role="alert" style={{ ...card, marginTop: 24 }}>
            <h2 style={{ marginTop: 0 }}>Sign-in required</h2>
            <p style={{ color: '#cbd5e1', lineHeight: 1.7 }}>
              Your session could not be verified, so admin data cannot load.
              Sign in again and reopen this panel.
            </p>
            <Link
              href={`/login?next=${encodeURIComponent('/admin')}`}
              style={{ color: '#a5b4fc', fontWeight: 700 }}
            >
              Go to sign in →
            </Link>
          </div>
        )}

        {phase === 'error' && (
          <div style={{ marginTop: 24 }}>
            <SectionError message={phaseError} onRetry={loadAll} />
          </div>
        )}

        {phase === 'ready' && (
          <>
            <section aria-labelledby="admin-overview" style={{ ...card, marginTop: 24 }}>
              <h2 id="admin-overview" style={{ marginTop: 0 }}>Overview</h2>
              <p style={{ color: '#94a3b8', marginTop: 0 }}>All-time totals returned by the server, as of the last refresh.</p>
              {counts.length === 0 ? (
                <p style={{ color: '#94a3b8' }}>
                  The server did not return any counts yet.
                </p>
              ) : (
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))',
                  gap: 12,
                }}>
                  {counts.map((c) => (
                    <div key={c.key} style={{
                      background: 'rgba(99,102,241,0.12)',
                      border: '1px solid rgba(99,102,241,0.25)',
                      borderRadius: 12, padding: 16,
                    }}>
                      <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#a5b4fc' }}>
                        {c.value.toLocaleString('en-IN')}
                      </div>
                      <div style={{ color: '#94a3b8', fontSize: '0.9rem' }}>{c.label}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section aria-labelledby="admin-review" style={card}>
              <h2 id="admin-review" ref={reviewHeadingRef} tabIndex={-1} style={{ marginTop: 0 }}>
                Question review queue
                {review ? ` (${review.length})` : ''}
              </h2>
              {actionNote && (
                <p role="status" style={{ color: '#4ade80' }}>{actionNote}</p>
              )}
              {actionError && (
                <p role="alert" style={errorBox}>{actionError}</p>
              )}
              {review === null && !reviewError && (
                <p role="status" style={{ color: '#94a3b8' }}>Loading review queue…</p>
              )}
              {reviewError && (
                <SectionError message={reviewError} onRetry={loadReview} />
              )}
              {review !== null && !reviewError && review.length === 0 && (
                <p style={{ color: '#94a3b8' }}>
                  No questions are waiting for review. New AI-generated
                  questions will appear here before students can see them.
                </p>
              )}
              {review !== null && review.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <label htmlFor="admin-review-search" style={{ display: 'block', fontWeight: 600, marginBottom: 6 }}>
                    Search the review queue
                  </label>
                  <input
                    id="admin-review-search" type="search" value={reviewSearch}
                    onChange={(e) => setReviewSearch(e.target.value)}
                    placeholder="Subject, topic or question text"
                    aria-describedby="admin-review-search-count"
                    style={{ width: '100%', minHeight: 44, borderRadius: 10, border: '1px solid rgba(255,255,255,0.25)', background: 'rgba(15,23,42,0.8)', color: '#f1f5f9', padding: '10px 14px' }}
                  />
                  <p id="admin-review-search-count" role="status" style={{ color: '#94a3b8', fontSize: '0.85rem', margin: '6px 0 0' }}>
                    {visibleReview.length} of {review.length} question{review.length === 1 ? '' : 's'} shown
                  </p>
                </div>
              )}
              {review !== null && review.length > 0 && visibleReview.length === 0 && (
                <p style={{ color: '#94a3b8' }}>
                  No question matches “{reviewSearch}”.{' '}
                  <button type="button" style={{ ...ghostBtn, minHeight: 44 }} onClick={() => setReviewSearch('')}>
                    Clear search
                  </button>
                </p>
              )}
              {visibleReview.map((q) => (
                <article key={q.id} style={{
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: 12, padding: 16, marginBottom: 12,
                  background: 'rgba(15,23,42,0.5)',
                }}>
                  <p style={{ margin: '0 0 8px', color: '#94a3b8', fontSize: '0.85rem' }}>
                    {[q.subject, q.topic, q.status].filter(Boolean).join(' · ')}
                    {q.createdAt
                      ? ` · ${new Date(q.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`
                      : ''}
                  </p>
                  <p style={{ margin: '0 0 10px', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                    {q.question}
                  </p>
                  {q.options.length > 0 && (
                    <ol type="A" style={{ margin: '0 0 10px', paddingLeft: 22, color: '#cbd5e1', lineHeight: 1.6 }}>
                      {q.options.map((opt, i) => (
                        <li key={i} style={opt === q.correctAnswer ? { color: '#4ade80', fontWeight: 700 } : undefined}>
                          {opt}{opt === q.correctAnswer ? ' ✓ (marked correct)' : ''}
                        </li>
                      ))}
                    </ol>
                  )}
                  {q.correctAnswer && q.options.length === 0 && (
                    <p style={{ color: '#4ade80' }}>Marked correct: {q.correctAnswer}</p>
                  )}
                  {q.explanation && (
                    <p style={{ color: '#94a3b8', lineHeight: 1.6 }}>
                      Explanation: {q.explanation}
                    </p>
                  )}
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
                    <button
                      type="button"
                      style={{ ...primaryBtn, opacity: actionBusyId === q.id ? 0.6 : 1 }}
                      disabled={actionBusyId === q.id}
                      aria-busy={actionBusyId === q.id && busyAction === 'approve'}
                      onClick={(e) => openConfirm(q, 'approve', e)}
                    >
                      {actionBusyId === q.id && busyAction === 'approve' ? 'Approving…' : 'Approve'}
                    </button>
                    <button
                      type="button"
                      style={{
                        ...ghostBtn,
                        color: '#fca5a5',
                        borderColor: 'rgba(239,68,68,0.4)',
                        opacity: actionBusyId === q.id ? 0.6 : 1,
                      }}
                      disabled={actionBusyId === q.id}
                      aria-busy={actionBusyId === q.id && busyAction === 'reject'}
                      onClick={(e) => openConfirm(q, 'reject', e)}
                    >
                      {actionBusyId === q.id && busyAction === 'reject' ? 'Rejecting…' : 'Reject'}
                    </button>
                  </div>
                </article>
              ))}
            </section>

            <section aria-labelledby="admin-users" style={card}>
              <h2 id="admin-users" style={{ marginTop: 0 }}>
                Users{users ? ` (${users.length})` : ''}
              </h2>
              {users === null && !usersError && (
                <p role="status" style={{ color: '#94a3b8' }}>Loading users…</p>
              )}
              {usersError && (
                <SectionError message={usersError} onRetry={loadUsers} />
              )}
              {users !== null && !usersError && users.length === 0 && (
                <p style={{ color: '#94a3b8' }}>No users returned by the server yet.</p>
              )}
              {users !== null && users.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <label htmlFor="admin-user-search" style={{ display: 'block', fontWeight: 600, marginBottom: 6 }}>
                    Search users
                  </label>
                  <input
                    id="admin-user-search" type="search" value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Name or email"
                    aria-describedby="admin-user-search-count"
                    style={{ width: '100%', minHeight: 44, borderRadius: 10, border: '1px solid rgba(255,255,255,0.25)', background: 'rgba(15,23,42,0.8)', color: '#f1f5f9', padding: '10px 14px' }}
                  />
                  <p id="admin-user-search-count" role="status" style={{ color: '#94a3b8', fontSize: '0.85rem', margin: '6px 0 0' }}>
                    {visibleUsers.length} of {users.length} user{users.length === 1 ? '' : 's'} shown
                  </p>
                </div>
              )}
              {users !== null && users.length > 0 && visibleUsers.length === 0 && (
                <p style={{ color: '#94a3b8' }}>
                  No user matches “{userSearch}”.{' '}
                  <button type="button" style={ghostBtn} onClick={() => setUserSearch('')}>Clear search</button>
                </p>
              )}
              {users !== null && visibleUsers.length > 0 && (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <caption style={{ textAlign: 'left', color: '#94a3b8', paddingBottom: 8 }}>
                      Registered users as returned by the server
                    </caption>
                    <thead>
                      <tr>
                        {['Name', 'Email', 'Coins', 'Streak', 'Role', 'Joined'].map((h) => (
                          <th key={h} scope="col" style={{
                            textAlign: 'left', padding: '8px 10px',
                            borderBottom: '1px solid rgba(255,255,255,0.2)',
                            color: '#a5b4fc',
                          }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {visibleUsers.map((u) => (
                        <tr key={u.id}>
                          <td style={{ padding: '8px 10px' }}>{u.name || '—'}</td>
                          <td style={{ padding: '8px 10px' }}>{u.email || '—'}</td>
                          <td style={{ padding: '8px 10px' }}>{u.coins ?? '—'}</td>
                          <td style={{ padding: '8px 10px' }}>{u.streak ?? '—'}</td>
                          <td style={{ padding: '8px 10px' }}>
                            {u.isAdmin ? 'Admin' : 'Student'}
                            {u.disabled ? ' · disabled' : ''}
                          </td>
                          <td style={{ padding: '8px 10px' }}>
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
          style={{
            position: 'fixed', inset: 0, zIndex: 300,
            background: 'rgba(2,6,23,0.72)', display: 'flex',
            alignItems: 'center', justifyContent: 'center', padding: 16,
          }}
          onClick={(e) => { if (e.target === e.currentTarget) closeConfirm(); }}
        >
          <div
            ref={dialogRef} role="dialog" aria-modal="true"
            aria-labelledby="admin-confirm-title"
            aria-describedby="admin-confirm-desc"
            style={{ ...card, maxWidth: 520, width: '100%', marginBottom: 0, background: '#1e293b' }}
          >
            <h2 id="admin-confirm-title" style={{ marginTop: 0 }}>
              {pendingAction.action === 'approve' ? 'Approve this question?' : 'Reject this question?'}
            </h2>
            <p id="admin-confirm-desc" style={{ color: '#cbd5e1', lineHeight: 1.6 }}>
              {pendingAction.action === 'approve'
                ? 'It will leave the review queue and students will be able to see it. Check the marked correct answer once more before you confirm.'
                : 'It will leave the review queue and students will not see it. This cannot be undone from this panel, so confirm only if you are sure.'}
            </p>
            <p style={{ color: '#94a3b8', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
              {String(pendingAction.question.question || '').slice(0, 240)}
            </p>
            {pendingAction.action === 'reject' && (
              <div style={{ marginBottom: 16 }}>
                <label htmlFor="admin-reject-reason" style={{ display: 'block', fontWeight: 600, marginBottom: 6 }}>
                  Reason for rejecting (optional)
                </label>
                <textarea
                  id="admin-reject-reason" data-autofocus value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  rows={3} maxLength={300}
                  aria-describedby="admin-reject-reason-help"
                  placeholder="For example: wrong correct answer, or unclear wording"
                  style={{ width: '100%', minHeight: 44, borderRadius: 10, border: '1px solid rgba(255,255,255,0.25)', background: 'rgba(15,23,42,0.8)', color: '#f1f5f9', padding: '10px 14px' }}
                />
                <p id="admin-reject-reason-help" style={{ color: '#94a3b8', fontSize: '0.85rem', margin: '6px 0 0' }}>
                  The reason is shown in your confirmation message so you can keep a record of why.
                </p>
              </div>
            )}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <button type="button" style={ghostBtn} onClick={closeConfirm}>
                Cancel
              </button>
              <button
                type="button"
                data-autofocus={pendingAction.action === 'approve' ? true : undefined}
                style={pendingAction.action === 'approve'
                  ? primaryBtn
                  : { ...primaryBtn, background: '#b91c1c' }}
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
