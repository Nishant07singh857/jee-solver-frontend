import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { Award, Target, Home, Coins } from 'lucide-react';
import { ErrorState } from '../components/PageStates';
import { getCurrentUid } from '../lib/sessionCleanup';

// P2: result poora server se aata hai (POST /users/mock/submit ka
// response sessionStorage mein rakha jata hai). Purana client-side
// percentile/AIR predictor hata diya — woh 300-mark paper ke formula
// se 29-sawal ke test par nakli percentile/rank dikhata tha, aur
// cohort data hai hi nahi jisse asal percentile bane. Coins bhi
// server submit par hi mil jaate hain; yahan koi claim call nahi hai.
// sessionStorage ek external store hai — useSyncExternalStore se
// padho taaki SSR/hydration sahi rahe aur effect mein setState na ho.
let cachedRaw = null;
let cachedResults = null;
const subscribeMockResults = () => () => {};
const getMockResultsSnapshot = () => {
    const raw = sessionStorage.getItem('mockResults');
    if (raw !== cachedRaw) {
        cachedRaw = raw;
        try {
            const parsed = raw ? JSON.parse(raw) : null;
            const uid = getCurrentUid();
            cachedResults = parsed && typeof parsed === 'object' && Number.isFinite(Number(parsed.total))
                && (!parsed.ownerUid || !uid || parsed.ownerUid === uid)
                ? parsed
                : (raw ? { corrupt: true } : null);
        } catch (err) {
            console.error('Mock results parse failed:', err);
            cachedResults = { corrupt: true };
        }
    }
    return cachedResults;
};
const getMockResultsServerSnapshot = () => null;

const MockResultsPage = () => {
    const authState = useAuthGuard();
    const router = useRouter();
    const results = useSyncExternalStore(
        subscribeMockResults,
        getMockResultsSnapshot,
        getMockResultsServerSnapshot
    );

    const [reviewFilter, setReviewFilter] = useState('all');
    useEffect(() => {
        if (!isAuthReady(authState)) return;
        // MR1: result na ho toh chup-chaap redirect nahi — neeche
        // empty state samjhata hai aur mock ka rasta deta hai.
        if (results?.corrupt) {
            sessionStorage.removeItem('mockResults');
        }
    }, [authState, results]);

    if (results?.corrupt) {
        return (
            <main style={{ background: '#0f172a', minHeight: '100vh' }}>
                <Head><title>Mock test results | JEE Solver</title></Head>
                <ErrorState message="This saved mock result is damaged and cannot be shown. Please take the mock again." onRetry={() => router.push('/mock-test')} />
            </main>
        );
    }

    if (!isAuthReady(authState)) {
        return (
            <main role="status" style={{ color: '#cbd5e1', background: '#0f172a', minHeight: '100vh', textAlign: 'center', paddingTop: '80px', fontFamily: "'Inter', sans-serif" }}>
                <Head>
                    <title>Mock test results | JEE Solver</title>
                </Head>
                <p>Checking your sign-in…</p>
                <div aria-hidden="true" className="skeleton" style={{ height: 180, maxWidth: 640, margin: '24px auto', borderRadius: 16, background: 'rgba(255,255,255,0.08)' }} />
            </main>
        );
    }

    if (!results) {
        return (
            <main style={{ color: '#f1f5f9', background: '#0f172a', minHeight: '100vh', textAlign: 'center', padding: '80px 24px', fontFamily: "'Inter', sans-serif" }}>
                <Head>
                    <title>Mock test results | JEE Solver</title>
                </Head>
                <h1 style={{ fontSize: '1.8rem' }}>No mock result yet</h1>
                <p style={{ color: '#cbd5e1', lineHeight: 1.7, maxWidth: 520, margin: '12px auto 24px' }}>
                    This page shows the result right after you submit a mock test.
                    There is no saved result on this device yet — take a mock and
                    your score, review and mistakes will appear here.
                </p>
                <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
                    <Link href="/mock-test" style={{ minHeight: 52, padding: '14px 26px', borderRadius: 12, background: '#4f46e5', color: '#fff', fontWeight: 800, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
                        Start a mock test
                    </Link>
                    <Link href="/dashboard" style={{ minHeight: 52, padding: '14px 26px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.35)', color: '#e2e8f0', fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
                        Back to dashboard
                    </Link>
                </div>
            </main>
        );
    }

    const coinsAwarded = results.amountAwarded ?? results.coinsAwarded ?? 0;
    const questionById = {};
    (results.questions || []).forEach((q) => {
        questionById[q.id] = q;
    });
    const review = results.results || [];
    const visibleReview = review.filter((r) => (
        reviewFilter === 'all' ? true
            : reviewFilter === 'wrong' ? (!r.isCorrect && r.selectedIndex != null)
            : reviewFilter === 'unattempted' ? r.selectedIndex == null
            : r.isCorrect
    ));
    const subjectSummary = {};
    review.forEach((r) => {
        const key = r.subject || 'Mixed';
        subjectSummary[key] = subjectSummary[key] || { total: 0, correct: 0 };
        subjectSummary[key].total += 1;
        if (r.isCorrect) subjectSummary[key].correct += 1;
    });

    return (
        <main className="results-container">
            <Head>
                <title>Mock test results | JEE Solver</title>
                <style>{`
                    body { margin: 0; background: #0f172a; color: #f8fafc; font-family: 'Inter', sans-serif; }
                    .results-container { padding: 40px 20px; max-width: 1000px; margin: 0 auto; text-align: center; }
                    .header h1 { font-size: 2.5rem; background: linear-gradient(to right, #60a5fa, #a78bfa); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
                    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr)); gap: 20px; margin-top: 40px; }
                    .card { background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1); border-radius: 16px; padding: 30px; }
                    .score-text { font-size: 4rem; font-weight: 900; margin: 10px 0; color: #60a5fa; }
                    .stat-row { display: flex; justify-content: space-between; margin-bottom: 15px; font-size: 1.1rem; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 10px; }
                    .actions { margin-top: 40px; }
                    .btn-home { min-height: 52px; background: #2563eb; color: white; border: none; padding: 15px 30px; border-radius: 8px; font-size: 1.2rem; font-weight: bold; cursor: pointer; display: inline-flex; align-items: center; gap: 10px; transition: transform 0.2s; }
                    .btn-home:hover { background: #1d4ed8; }
                `}</style>
            </Head>

            <div className="header">
                <h1>Test analysis</h1>
                <p style={{ color: '#94a3b8', fontSize: '1.2rem' }}>
                    Server-scored result for your {results.total}-question mock test
                </p>
            </div>

            <div className="grid">
                <div className="card">
                    <Target size={40} color="#60a5fa" aria-hidden="true" style={{ margin: '0 auto' }} />
                    <h2>Total score</h2>
                    <div className="score-text">{results.score} <span style={{ fontSize: '1.5rem', color: '#94a3b8' }}>/ {results.maxScore}</span></div>
                    {coinsAwarded > 0 && (
                        <p style={{ marginTop: '10px', color: '#fbbf24', fontSize: '0.95rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                            <Coins size={18} aria-hidden="true" />
                            Bonus: +{coinsAwarded} JEE Coins earned today.
                        </p>
                    )}
                    {coinsAwarded === 0 && results.coinAwardEligible === false && (
                        <div style={{ marginTop: '10px', color: '#94a3b8', fontSize: '0.9rem' }}>
                            Mock-test coins are awarded once per day — today&apos;s were
                            already earned. This attempt was still scored.
                        </div>
                    )}
                    {coinsAwarded === 0 && results.unattempted > 0
                        && results.correct === 0 && results.incorrect === 0 && (
                        <div style={{ marginTop: '10px', color: '#94a3b8', fontSize: '0.9rem' }}>
                            No questions attempted — no coins for an empty
                            submit, and today&apos;s coin award is still available.
                        </div>
                    )}
                    {results.alreadySubmitted && (
                        <div style={{ marginTop: '10px', color: '#94a3b8', fontSize: '0.9rem' }}>
                            This attempt was already submitted; showing the stored result.
                        </div>
                    )}
                </div>

                <div className="card" style={{ textAlign: 'left' }}>
                    <h2 style={{ textAlign: 'center', marginBottom: '20px' }}><Award size={24} style={{ verticalAlign: 'middle', marginRight: '10px' }} /> Performance stats</h2>
                    <div className="stat-row">
                        <span style={{ color: '#94a3b8' }}>Total questions</span>
                        <strong>{results.total}</strong>
                    </div>
                    <div className="stat-row">
                        <span style={{ color: '#4ade80' }}>Correct (+4)</span>
                        <strong style={{ color: '#4ade80' }}>{results.correct}</strong>
                    </div>
                    <div className="stat-row">
                        <span style={{ color: '#f87171' }}>Incorrect (−1)</span>
                        <strong style={{ color: '#f87171' }}>{results.incorrect}</strong>
                    </div>
                    <div className="stat-row" style={{ border: 'none' }}>
                        <span style={{ color: '#94a3b8' }}>Unattempted</span>
                        <strong>{results.unattempted}</strong>
                    </div>
                </div>
            </div>

            {review.length > 0 && (
                <div style={{ marginTop: '40px', textAlign: 'left' }}>
                    <h2 style={{ textAlign: 'center' }}>Question review</h2>
                    {Object.keys(subjectSummary).length > 0 && (
                        <p role="status" style={{ textAlign: 'center', color: '#cbd5e1' }}>
                            {Object.entries(subjectSummary).map(([subject, v]) => `${subject}: ${v.correct}/${v.total} correct`).join(' · ')}
                        </p>
                    )}
                    <div role="group" aria-label="Filter review questions" style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap', marginTop: 16 }}>
                        {[['all', `All (${review.length})`], ['wrong', 'Wrong only'], ['unattempted', 'Unattempted'], ['correct', 'Correct']].map(([value, label]) => (
                            <button key={value} type="button" aria-pressed={reviewFilter === value}
                                onClick={() => setReviewFilter(value)}
                                style={{ minHeight: 48, padding: '10px 18px', borderRadius: 999, border: '1px solid rgba(255,255,255,0.35)', background: reviewFilter === value ? '#4f46e5' : 'transparent', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                                {label}
                            </button>
                        ))}
                    </div>
                    <p role="status" style={{ textAlign: 'center', color: '#94a3b8' }}>
                        Showing {visibleReview.length} of {review.length} questions.
                    </p>
                    {visibleReview.length === 0 && (
                        <p role="status" style={{ textAlign: 'center', color: '#cbd5e1' }}>
                            Nothing in this filter — that is good news. Try “All” to see the full review.
                        </p>
                    )}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '20px' }}>
                        {visibleReview.map((r) => {
                            const i = review.indexOf(r);
                            const q = questionById[r.questionId];
                            const yourAnswer =
                                r.selectedIndex === null || r.selectedIndex === undefined
                                    ? 'Not attempted'
                                    : q?.options?.[r.selectedIndex] ?? '—';
                            return (
                                <div key={r.questionId} className="card" style={{ textAlign: 'left' }}>
                                    <div style={{ color: '#94a3b8', fontSize: '0.85rem', marginBottom: '8px' }}>
                                        Q{i + 1} · {r.subject}{r.topic ? ` · ${r.topic}` : ''} ·{' '}
                                        <span style={{ color: r.isCorrect ? '#4ade80' : r.selectedIndex == null ? '#cbd5e1' : '#f87171', fontWeight: 700 }}>
                                            {r.isCorrect ? 'Correct (+4)' : r.selectedIndex == null ? 'Unattempted (0)' : 'Incorrect (−1)'}
                                        </span>
                                    </div>
                                    {q?.question && (
                                        <p style={{ whiteSpace: 'pre-wrap', margin: '0 0 12px' }}>{q.question}</p>
                                    )}
                                    <p style={{ margin: '0 0 6px', color: '#cbd5e1' }}>
                                        Your answer: <strong>{yourAnswer}</strong>
                                    </p>
                                    <p style={{ margin: '0 0 6px', color: '#4ade80' }}>
                                        Correct answer: <strong>{r.correctAnswer}</strong>
                                    </p>
                                    {r.explanation && (
                                        <p style={{ margin: 0, color: '#94a3b8', whiteSpace: 'pre-wrap' }}>{r.explanation}</p>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            <div className="actions" style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap', alignItems: 'center' }}>
                <Link href="/revision?tab=mistakes" className="btn-home tap-target" style={{ textDecoration: 'none', minHeight: 52 }}>
                    Revise my mistakes
                </Link>
                <Link href="/mock-test" style={{ color: '#a5b4fc', fontWeight: 700, minHeight: 48, display: 'inline-flex', alignItems: 'center' }}>
                    Take another mock
                </Link>
                <Link href="/progress" style={{ color: '#a5b4fc', fontWeight: 700, minHeight: 48, display: 'inline-flex', alignItems: 'center' }}>
                    View progress
                </Link>
                <button type="button" onClick={() => router.push('/dashboard')}
                    style={{ minHeight: 48, padding: '12px 18px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.35)', background: 'transparent', color: '#e2e8f0', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <Home size={20} aria-hidden="true" /> Dashboard
                </button>
            </div>
        </main>
    );
};

export default MockResultsPage;
