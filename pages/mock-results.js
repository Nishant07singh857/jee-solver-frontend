import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { Award, Target, Home, Coins } from 'lucide-react';
import { ErrorState } from '../components/PageStates';
import PageHeader from '../components/PageHeader';
import { getCurrentUid } from '../lib/sessionCleanup';
import {
    ReviewFilterBar, QuestionReviewCard, MistakeAnalysisSummary,
} from '../components/ResultsReview';
import { mistakeAnalysis } from '../lib/mistakeReason';
import { apiPost } from '../lib/apiAuth';
import { API_BASE_URL } from '../lib/config';
import { apiErrorMessage } from '../lib/backendError';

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
    // Student ki chuni wajah (questionId -> reason|null); server
    // result sessionStorage se aata hai, chunav wahi copy mein bhi
    // likhta hai taaki refresh par tag na ude.
    const [reasonOverrides, setReasonOverrides] = useState({});
    const [reasonBusyId, setReasonBusyId] = useState(null);
    const [reasonErrors, setReasonErrors] = useState({});

    const chooseReason = async (questionId, reason) => {
        if (!results?.attemptId || reasonBusyId) return;
        setReasonBusyId(questionId);
        setReasonErrors((prev) => ({ ...prev, [questionId]: '' }));
        try {
            await apiPost(`${API_BASE_URL}/users/mock/mistake-reason`, {
                attemptId: results.attemptId,
                questionId,
                reason,
            });
            setReasonOverrides((prev) => ({ ...prev, [questionId]: reason }));
            try {
                const raw = sessionStorage.getItem('mockResults');
                if (raw) {
                    const stored = JSON.parse(raw);
                    (stored.results || []).forEach((r) => {
                        if (r.questionId === questionId) r.mistakeReason = reason;
                    });
                    sessionStorage.setItem('mockResults', JSON.stringify(stored));
                    cachedRaw = null; // snapshot dobara padhe
                }
            } catch { /* copy taaza na ho toh bhi server par save hai */ }
        } catch (err) {
            setReasonErrors((prev) => ({
                ...prev,
                [questionId]: apiErrorMessage(
                    err,
                    'That reason could not save. Check your connection and tap again — the question is already in your mistake bank.'
                ),
            }));
        } finally {
            setReasonBusyId(null);
        }
    };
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
            <main style={{ background: 'var(--app-bg-image), var(--app-bg)', minHeight: '100vh' }}>
                <Head><title>Mock test results | JEE Solver</title></Head>
                <ErrorState message="This saved mock result is damaged and cannot be shown. Please take the mock again." onRetry={() => router.push('/mock-test')} />
            </main>
        );
    }

    if (!isAuthReady(authState)) {
        return (
            <main role="status" style={{ color: 'var(--app-text)', background: 'var(--app-bg-image), var(--app-bg)', minHeight: '100vh', textAlign: 'center', paddingTop: '80px', fontFamily: "'Inter', sans-serif" }}>
                <Head>
                    <title>Mock test results | JEE Solver</title>
                </Head>
                <p>Checking your sign-in…</p>
                <div aria-hidden="true" className="skeleton" style={{ height: 180, maxWidth: 640, margin: '24px auto', borderRadius: 16, background: 'var(--app-card)' }} />
            </main>
        );
    }

    if (!results) {
        return (
            <main style={{ color: 'var(--app-ink)', background: 'var(--app-bg-image), var(--app-bg)', minHeight: '100vh', padding: '24px 20px 48px', fontFamily: "'Inter', sans-serif" }}>
                <Head>
                    <title>Mock test results | JEE Solver</title>
                </Head>
                <div style={{ maxWidth: 'var(--app-container-narrow)', margin: '0 auto' }}>
                <PageHeader
                    title="No mock result yet"
                    subtitle="This page shows the result right after you submit a mock test. There is no saved result on this device yet — take a mock and your score, review and mistakes will appear here."
                />
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    <Link href="/mock-test" style={{ minHeight: 48, padding: '12px 26px', borderRadius: 999, background: 'var(--app-blue)', color: '#fff', fontWeight: 800, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
                        Start a mock test
                    </Link>
                    <Link href="/dashboard" style={{ minHeight: 48, padding: '12px 26px', borderRadius: 999, border: '1px solid var(--app-border)', color: 'var(--app-ink)', fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
                        Back to dashboard
                    </Link>
                </div>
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
    const entries = review.map((r, i) => {
        const q = questionById[r.questionId];
        return {
            key: r.questionId,
            index: i,
            subject: r.subject,
            topic: r.topic,
            status: r.isCorrect
                ? 'correct'
                : r.selectedIndex == null ? 'unattempted' : 'wrong',
            marksLabel: r.isCorrect ? '+4' : r.selectedIndex == null ? '0' : '−1',
            question: q?.question,
            options: q?.options,
            selectedIndex: r.selectedIndex,
            correctIndex: r.correctIndex,
            userAnswer:
                r.selectedIndex == null
                    ? null
                    : q?.options?.[r.selectedIndex] ?? null,
            correctAnswer: r.correctAnswer,
            explanation: r.explanation,
            timeSpentSeconds: r.timeSpentSeconds,
            suggestedReason: r.suggestedReason,
            mistakeReason:
                r.questionId in reasonOverrides
                    ? reasonOverrides[r.questionId]
                    : r.mistakeReason,
            isCorrect: r.isCorrect,
            attempted: r.selectedIndex != null,
        };
    });
    const visibleEntries = entries.filter((e) => (
        reviewFilter === 'all' ? true : e.status === reviewFilter
    ));
    const counts = {
        all: entries.length,
        wrong: entries.filter((e) => e.status === 'wrong').length,
        unattempted: entries.filter((e) => e.status === 'unattempted').length,
        correct: entries.filter((e) => e.status === 'correct').length,
    };
    const subjectSummary = {};
    review.forEach((r) => {
        const key = r.subject || 'Mixed';
        subjectSummary[key] = subjectSummary[key] || { total: 0, correct: 0 };
        subjectSummary[key].total += 1;
        if (r.isCorrect) subjectSummary[key].correct += 1;
    });
    const analysis = mistakeAnalysis(entries);

    return (
        <main className="results-container">
            <Head>
                <title>Mock test results | JEE Solver</title>
                <style>{`
                    body { margin: 0; background: var(--app-bg-image), var(--app-bg); color: var(--app-ink); font-family: 'Inter', sans-serif; }
                    .results-container { padding: 24px 20px 48px; max-width: var(--app-container); margin: 0 auto; }
                    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr)); gap: 20px; margin-top: 40px; }
                    .card { background: var(--app-card); border: 1px solid var(--app-border); border-radius: 20px; box-shadow: var(--app-shadow); padding: 28px; }
                    .score-text { font-size: 3.5rem; font-weight: 800; margin: 10px 0; color: var(--app-blue-text); }
                    .stat-row { display: flex; justify-content: space-between; margin-bottom: 15px; font-size: 1.1rem; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 10px; }
                    .actions { margin-top: 40px; }
                    .btn-home { min-height: 48px; background: var(--app-blue); color: white; border: none; padding: 12px 30px; border-radius: 999px; font-size: 1rem; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 10px; transition: transform 0.2s; }
                    .btn-home:hover { background: var(--app-blue-hover); }
                    .card, .card p, .stat-row { overflow-wrap: anywhere; min-width: 0; }
                    @media (max-width: 640px) {
                        .results-container { padding: 24px 16px; }
                        .card { padding: 18px; }
                        .score-text { font-size: 2.75rem; }
                        .stat-row { gap: 12px; flex-wrap: wrap; }
                    }
                `}</style>
            </Head>

            <PageHeader
                title="Test analysis"
                subtitle={`Server-scored result for your ${results.total}-question mock test.`}
            />

            <div className="grid">
                <div className="card" style={{ textAlign: 'center' }}>
                    <Target size={40} color="var(--app-blue-text)" aria-hidden="true" style={{ margin: '0 auto' }} />
                    <h2>Total score</h2>
                    <div className="score-text">{results.score} <span style={{ fontSize: '1.5rem', color: 'var(--app-muted)' }}>/ {results.maxScore}</span></div>
                    {coinsAwarded > 0 && (
                        <p style={{ marginTop: '10px', color: 'var(--app-amber-text)', fontSize: '0.95rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                            <Coins size={18} aria-hidden="true" />
                            Bonus: +{coinsAwarded} JEE Coins earned today.
                        </p>
                    )}
                    {coinsAwarded === 0 && results.coinAwardEligible === false && (
                        <div style={{ marginTop: '10px', color: 'var(--app-muted)', fontSize: '0.9rem' }}>
                            Mock-test coins are awarded once per day — today&apos;s were
                            already earned. This attempt was still scored.
                        </div>
                    )}
                    {coinsAwarded === 0 && results.unattempted > 0
                        && results.correct === 0 && results.incorrect === 0 && (
                        <div style={{ marginTop: '10px', color: 'var(--app-muted)', fontSize: '0.9rem' }}>
                            No questions attempted — no coins for an empty
                            submit, and today&apos;s coin award is still available.
                        </div>
                    )}
                    {results.alreadySubmitted && (
                        <div style={{ marginTop: '10px', color: 'var(--app-muted)', fontSize: '0.9rem' }}>
                            This attempt was already submitted; showing the stored result.
                        </div>
                    )}
                </div>

                <div className="card" style={{ textAlign: 'left' }}>
                    <h2 style={{ textAlign: 'center', marginBottom: '20px' }}><Award size={24} style={{ verticalAlign: 'middle', marginRight: '10px' }} /> Performance stats</h2>
                    <div className="stat-row">
                        <span style={{ color: 'var(--app-muted)' }}>Total questions</span>
                        <strong>{results.total}</strong>
                    </div>
                    <div className="stat-row">
                        <span style={{ color: 'var(--app-teal)' }}>Correct (+4)</span>
                        <strong style={{ color: 'var(--app-teal)' }}>{results.correct}</strong>
                    </div>
                    <div className="stat-row">
                        <span style={{ color: 'var(--app-alert)' }}>Incorrect (−1)</span>
                        <strong style={{ color: 'var(--app-alert)' }}>{results.incorrect}</strong>
                    </div>
                    <div className="stat-row" style={{ border: 'none' }}>
                        <span style={{ color: 'var(--app-muted)' }}>Unattempted</span>
                        <strong>{results.unattempted}</strong>
                    </div>
                </div>
            </div>

            {review.length > 0 && (
                <>
                    <MistakeAnalysisSummary
                        analysis={analysis}
                        mistakesSaved={results.mistakesSaved}
                    />
                    <div style={{ marginTop: '40px', textAlign: 'left' }}>
                        <h2 className="section-title">Question review</h2>
                        {Object.keys(subjectSummary).length > 0 && (
                            <p role="status" style={{ textAlign: 'center', color: 'var(--app-text)' }}>
                                {Object.entries(subjectSummary).map(([subject, v]) => `${subject}: ${v.correct}/${v.total} correct`).join(' · ')}
                            </p>
                        )}
                        <ReviewFilterBar
                            filter={reviewFilter}
                            onChange={setReviewFilter}
                            counts={counts}
                        />
                        <p role="status" style={{ textAlign: 'center', color: 'var(--app-muted)' }}>
                            Showing {visibleEntries.length} of {entries.length} questions.
                        </p>
                        {visibleEntries.length === 0 && (
                            <p role="status" style={{ textAlign: 'center', color: 'var(--app-text)' }}>
                                Nothing in this filter — that is good news. Try “All” to see the full review.
                            </p>
                        )}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '20px' }}>
                            {visibleEntries.map((entry) => (
                                <QuestionReviewCard
                                    key={entry.key}
                                    entry={entry}
                                    onChooseReason={
                                        results.attemptId
                                            ? (reason) => chooseReason(entry.key, reason)
                                            : undefined
                                    }
                                    reasonBusy={reasonBusyId === entry.key}
                                    reasonError={reasonErrors[entry.key]}
                                />
                            ))}
                        </div>
                    </div>
                </>
            )}

            <div className="actions" style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap', alignItems: 'center' }}>
                <Link href="/revision?tab=mistakes" className="btn-home tap-target" style={{ textDecoration: 'none', minHeight: 52 }}>
                    Revise my mistakes
                </Link>
                <Link href="/mock-test" style={{ color: 'var(--app-blue-text)', fontWeight: 700, minHeight: 48, display: 'inline-flex', alignItems: 'center' }}>
                    Take another mock
                </Link>
                <Link href="/progress" style={{ color: 'var(--app-blue-text)', fontWeight: 700, minHeight: 48, display: 'inline-flex', alignItems: 'center' }}>
                    View progress
                </Link>
                <button type="button" onClick={() => router.push('/dashboard')}
                    style={{ minHeight: 48, padding: '12px 18px', borderRadius: 999, border: '1px solid var(--app-border)', background: 'transparent', color: 'var(--app-ink)', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <Home size={20} aria-hidden="true" /> Dashboard
                </button>
            </div>
        </main>
    );
};

export default MockResultsPage;
