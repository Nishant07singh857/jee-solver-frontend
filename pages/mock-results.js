import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import React, { useEffect, useSyncExternalStore } from 'react';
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

    useEffect(() => {
        if (!isAuthReady(authState)) return;
        if (!sessionStorage.getItem('mockResults')) {
            router.push('/dashboard');
        } else if (results?.corrupt) {
            sessionStorage.removeItem('mockResults');
        }
    }, [router, authState, results]);

    if (results?.corrupt) {
        return (
            <main style={{ background: '#0f172a', minHeight: '100vh' }}>
                <Head><title>Mock Test Results | JEE Solver</title></Head>
                <ErrorState message="This saved mock result is damaged and cannot be shown. Please take the mock again." onRetry={() => router.push('/mock-test')} />
            </main>
        );
    }

    if (!isAuthReady(authState) || !results) {
        return (
            <div role="status" style={{ color: '#cbd5e1', background: '#0f172a', minHeight: '100vh', textAlign: 'center', paddingTop: '80px', fontFamily: "'Inter', sans-serif" }}>
                <Head>
                    <title>Mock Test Results | JEE Solver</title>
                </Head>
                <p>{!isAuthReady(authState) ? 'Checking your sign-in…' : 'Loading results…'}</p>
            </div>
        );
    }

    const coinsAwarded = results.amountAwarded ?? results.coinsAwarded ?? 0;
    const questionById = {};
    (results.questions || []).forEach((q) => {
        questionById[q.id] = q;
    });
    const review = results.results || [];

    return (
        <div className="results-container">
            <Head>
                <title>Mock Test Results | JEE Solver</title>
                <style>{`
                    body { margin: 0; background: #0f172a; color: #f8fafc; font-family: 'Inter', sans-serif; }
                    .results-container { padding: 40px 20px; max-width: 1000px; margin: 0 auto; text-align: center; }
                    .header h1 { font-size: 2.5rem; background: linear-gradient(to right, #60a5fa, #a78bfa); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
                    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr)); gap: 20px; margin-top: 40px; }
                    .card { background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1); border-radius: 16px; padding: 30px; }
                    .score-text { font-size: 4rem; font-weight: 900; margin: 10px 0; color: #3b82f6; }
                    .stat-row { display: flex; justify-content: space-between; margin-bottom: 15px; font-size: 1.1rem; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 10px; }
                    .actions { margin-top: 40px; }
                    .btn-home { background: #3b82f6; color: white; border: none; padding: 15px 30px; border-radius: 8px; font-size: 1.2rem; font-weight: bold; cursor: pointer; display: inline-flex; align-items: center; gap: 10px; transition: transform 0.2s; }
                    .btn-home:hover { transform: scale(1.05); background: #2563eb; }
                `}</style>
            </Head>

            <div className="header">
                <h1>Test Analysis</h1>
                <p style={{ color: '#94a3b8', fontSize: '1.2rem' }}>
                    Server-scored result for your {results.total}-question mock test
                </p>
            </div>

            <div className="grid">
                <div className="card">
                    <Target size={40} color="#3b82f6" style={{ margin: '0 auto' }} />
                    <h2>Total Score</h2>
                    <div className="score-text">{results.score} <span style={{ fontSize: '1.5rem', color: '#94a3b8' }}>/ {results.maxScore}</span></div>
                    {coinsAwarded > 0 && (
                        <div style={{ marginTop: '10px', background: 'linear-gradient(135deg, rgba(245,158,11,0.2), rgba(180,83,9,0.3))', padding: '10px', borderRadius: '12px', display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#fbbf24', fontWeight: 'bold' }}>
                            <Coins size={20} />
                            +{coinsAwarded} JEE Coins Earned!
                        </div>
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
                    <h2 style={{ textAlign: 'center', marginBottom: '20px' }}><Award size={24} style={{ verticalAlign: 'middle', marginRight: '10px' }} /> Performance Stats</h2>
                    <div className="stat-row">
                        <span style={{ color: '#94a3b8' }}>Total Questions</span>
                        <strong>{results.total}</strong>
                    </div>
                    <div className="stat-row">
                        <span style={{ color: '#22c55e' }}>Correct (+4)</span>
                        <strong style={{ color: '#22c55e' }}>{results.correct}</strong>
                    </div>
                    <div className="stat-row">
                        <span style={{ color: '#ef4444' }}>Incorrect (−1)</span>
                        <strong style={{ color: '#ef4444' }}>{results.incorrect}</strong>
                    </div>
                    <div className="stat-row" style={{ border: 'none' }}>
                        <span style={{ color: '#94a3b8' }}>Unattempted</span>
                        <strong>{results.unattempted}</strong>
                    </div>
                </div>
            </div>

            {review.length > 0 && (
                <div style={{ marginTop: '40px', textAlign: 'left' }}>
                    <h2 style={{ textAlign: 'center' }}>Question Review</h2>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '20px' }}>
                        {review.map((r, i) => {
                            const q = questionById[r.questionId];
                            const yourAnswer =
                                r.selectedIndex === null || r.selectedIndex === undefined
                                    ? 'Not attempted'
                                    : q?.options?.[r.selectedIndex] ?? '—';
                            return (
                                <div key={r.questionId} className="card" style={{ textAlign: 'left' }}>
                                    <div style={{ color: '#94a3b8', fontSize: '0.85rem', marginBottom: '8px' }}>
                                        Q{i + 1} · {r.subject}{r.topic ? ` · ${r.topic}` : ''} ·{' '}
                                        <span style={{ color: r.isCorrect ? '#22c55e' : r.selectedIndex == null ? '#94a3b8' : '#ef4444', fontWeight: 700 }}>
                                            {r.isCorrect ? 'Correct (+4)' : r.selectedIndex == null ? 'Unattempted (0)' : 'Incorrect (−1)'}
                                        </span>
                                    </div>
                                    {q?.question && (
                                        <p style={{ whiteSpace: 'pre-wrap', margin: '0 0 12px' }}>{q.question}</p>
                                    )}
                                    <p style={{ margin: '0 0 6px', color: '#cbd5e1' }}>
                                        Your answer: <strong>{yourAnswer}</strong>
                                    </p>
                                    <p style={{ margin: '0 0 6px', color: '#22c55e' }}>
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

            <div className="actions" style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
                <Link href="/progress" className="btn-home tap-target" style={{ textDecoration: 'none' }}>
                    View My Progress
                </Link>
                <button type="button" className="btn-home" onClick={() => router.push('/dashboard')}>
                    <Home size={20} /> Back to Dashboard
                </button>
            </div>
        </div>
    );
};

export default MockResultsPage;
