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
import {
  isForbiddenError,
  isAuthRequiredError,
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
  background: 'linear-gradient(to right,#6366f1,#8b5cf6)',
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
    setPhase('loading');
    setPhaseError('');
    setReview(null);
    setUsers(null);
    try {
      const res = await apiGet(`${API_BASE_URL}/admin/overview`, {}, NO_REDIRECT);
      if (!mountedRef.current) return;
      setCounts(normalizeOverview(res.data));
      setPhase('ready');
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
        setPhaseError(apiErrorMessage(
          err, 'The admin panel could not load. Please try again.'
        ));
      }
    }
  }, [loadReview, loadUsers]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial server fetch
    if (isAuthReady(authState)) loadAll();
  }, [authState, loadAll]);

  const actOnQuestion = async (question, action) => {
    if (actionBusyId !== null) return;
    setActionBusyId(question.id);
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
      setActionNote(action === 'approve'
        ? 'Question approved and removed from the review queue.'
        : 'Question rejected and removed from the review queue.');
    } catch (err) {
      if (!mountedRef.current) return;
      setActionError(apiErrorMessage(
        err,
        `That question could not be ${action === 'approve' ? 'approved' : 'rejected'}. It is still in the queue — please try again.`
      ));
    } finally {
      if (mountedRef.current) setActionBusyId(null);
    }
  };

  return (
    <main style={shell}>
      <Head><title>Admin Panel | JEE Solver</title></Head>
      <div style={wrap}>
        <p style={{ margin: '0 0 16px' }}>
          <Link href="/dashboard" style={{ color: '#a5b4fc', fontWeight: 600 }}>
            ← Dashboard
          </Link>
        </p>
        <div style={{
          display: 'flex', justifyContent: 'space-between',
          alignItems: 'center', gap: 12, flexWrap: 'wrap',
        }}>
          <h1 style={{ fontSize: '1.9rem', margin: 0 }}>Admin Panel</h1>
          {phase === 'ready' && (
            <button type="button" style={ghostBtn} onClick={loadAll}>
              Refresh
            </button>
          )}
        </div>

        {phase === 'loading' && (
          <p role="status" style={{ color: '#94a3b8', marginTop: 24 }}>
            Checking admin access…
          </p>
        )}

        {phase === 'forbidden' && (
          <div role="alert" style={{ ...card, marginTop: 24 }}>
            <h2 style={{ marginTop: 0 }}>Admin access nahi hai</h2>
            <p style={{ color: '#cbd5e1', lineHeight: 1.7 }}>
              You do not have admin access for this account. This panel is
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
              <h2 id="admin-review" style={{ marginTop: 0 }}>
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
              {(review || []).map((q) => (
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
                      style={{ ...primaryBtn, opacity: actionBusyId !== null ? 0.6 : 1 }}
                      disabled={actionBusyId !== null}
                      aria-busy={actionBusyId === q.id}
                      onClick={() => actOnQuestion(q, 'approve')}
                    >
                      {actionBusyId === q.id ? 'Working…' : 'Approve'}
                    </button>
                    <button
                      type="button"
                      style={{
                        ...ghostBtn,
                        color: '#fca5a5',
                        borderColor: 'rgba(239,68,68,0.4)',
                        opacity: actionBusyId !== null ? 0.6 : 1,
                      }}
                      disabled={actionBusyId !== null}
                      aria-busy={actionBusyId === q.id}
                      onClick={() => actOnQuestion(q, 'reject')}
                    >
                      Reject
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
                      {users.map((u) => (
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
    </main>
  );
}
