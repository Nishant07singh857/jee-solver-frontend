import React, { useEffect, useState } from 'react';
import { safePercent } from '../lib/uiLogic';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { gsap } from 'gsap';
import { Award, CheckCircle, XCircle, Target, Repeat, LayoutDashboard, Home, BookOpen } from 'lucide-react';
import dynamic from 'next/dynamic';
const ResultsPie = dynamic(() => import('../components/ResultsPie'), { ssr: false, loading: () => <p role="status" style={{ color: 'var(--app-text)' }}>Loading chart…</p> });
import { auth, db, isFirebaseInitialized } from '../lib/firebase';
import { collection, query, where, getDocs, doc, getDoc, setDoc, updateDoc, addDoc, serverTimestamp, orderBy, limit, startAfter } from 'firebase/firestore';
import {
    ReviewFilterBar, QuestionReviewCard, MistakeAnalysisSummary,
} from '../components/ResultsReview';
import { mistakeAnalysis, suggestMistakeReason } from '../lib/mistakeReason';
import { buildMistakePayload, mistakeDocId } from '../lib/mistakeBank';
import { normalizeSubject } from '../lib/quizContract';
import { resultHistoryRow, mergeHistoryRows, historyDateLabel } from '../lib/resultsHistory';
import PageHeader from '../components/PageHeader';

const ResultsPage = () => {
    const [resultsData, setResultsData] = useState(null);
    const [loading, setLoading] = useState(() => Boolean(isFirebaseInitialized && auth && db));
    const [error, setError] = useState(() => (!isFirebaseInitialized || !auth || !db)
        ? 'Sign-in is unavailable on this deployment (Firebase is not configured), so your results cannot load.'
        : null);
    const [indexError, setIndexError] = useState(false);
    const [reviewFilter, setReviewFilter] = useState('all');
    // Galti ki wajah (mock-results wala hi picker): chuna reason
    // mistakeBank doc par jaata hai — quiz ke galat sawal pehle se
    // wahan hote hain, chhode sawal tag karne par jud jaate hain.
    const [reasonByKey, setReasonByKey] = useState({});
    const [reasonBusyKey, setReasonBusyKey] = useState(null);
    const [reasonErrors, setReasonErrors] = useState({});
    const reasonDocIdsRef = React.useRef({});

    const chooseReason = async (entry, reason) => {
        const currentUser = currentUserRef.current;
        if (!currentUser || !db || reasonBusyKey) return;
        setReasonBusyKey(entry.key);
        setReasonErrors((prev) => ({ ...prev, [entry.key]: '' }));
        try {
            const deterministicId = mistakeDocId(currentUser.uid, entry.questionId);
            const knownId = deterministicId || reasonDocIdsRef.current[entry.key];
            if (knownId) {
                const ref = doc(db, 'mistakeBank', knownId);
                const existing = await getDoc(ref);
                if (existing.exists()) {
                    // Sirf wajah badlo; review schedule na chhedo.
                    await updateDoc(ref, { mistakeReason: reason });
                } else {
                    await setDoc(ref, {
                        ...buildMistakePayload({
                            userId: currentUser.uid,
                            questionId: entry.questionId,
                            question: entry.question,
                            options: entry.options,
                            correctAnswer: entry.correctAnswer,
                            userAnswer: entry.userAnswer || '',
                            explanation: entry.explanation || '',
                            subject: normalizeSubject(entry.subject),
                            topic: entry.topic || 'Unknown',
                            addedAt: serverTimestamp(),
                            reviewDates: [3, 7, 14].map((days) =>
                                new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()),
                        }),
                        mistakeReason: reason,
                        suggestedReason: entry.suggestedReason || null,
                        source: 'quiz-results',
                    });
                }
            } else {
                // Purana record bina stable questionId ke: ek baar
                // doc banao, id yaad rakho taaki dobara tag duplicate
                // na banaye.
                const created = await addDoc(collection(db, 'mistakeBank'), {
                    ...buildMistakePayload({
                        userId: currentUser.uid,
                        questionId: entry.questionId,
                        question: entry.question,
                        options: entry.options,
                        correctAnswer: entry.correctAnswer,
                        userAnswer: entry.userAnswer || '',
                        explanation: entry.explanation || '',
                        subject: normalizeSubject(entry.subject),
                        topic: entry.topic || 'Unknown',
                        addedAt: serverTimestamp(),
                        reviewDates: [3, 7, 14].map((days) =>
                            new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()),
                    }),
                    mistakeReason: reason,
                    suggestedReason: entry.suggestedReason || null,
                    source: 'quiz-results',
                });
                reasonDocIdsRef.current[entry.key] = created.id;
            }
            setReasonByKey((prev) => ({ ...prev, [entry.key]: reason }));
        } catch (err) {
            console.error('Mistake reason save failed:', err);
            setReasonErrors((prev) => ({
                ...prev,
                [entry.key]: 'That reason could not save. Check your connection and tap again.',
            }));
        } finally {
            setReasonBusyKey(null);
        }
    };
    // M-12 history list: wahi server-written quizResults, paginated.
    const [historyRows, setHistoryRows] = useState([]);
    const [historyStatus, setHistoryStatus] = useState('loading'); // loading|ready|error
    const [historyHasMore, setHistoryHasMore] = useState(false);
    const [historyLoadingMore, setHistoryLoadingMore] = useState(false);
    const historyCursorRef = React.useRef(null);
    const currentUserRef = React.useRef(null);
    const router = useRouter();
    const quizIdParam = router.query.quizId;
    const quizId = Array.isArray(quizIdParam) ? quizIdParam[0] : quizIdParam;

    const HISTORY_PAGE = 10;
    const fetchHistoryPage = React.useCallback(async (currentUser, afterDoc) => {
        const constraints = [
            collection(db, 'quizResults'),
            where('userId', '==', currentUser.uid),
            orderBy('completedAt', 'desc'),
        ];
        if (afterDoc) constraints.push(startAfter(afterDoc));
        // Ek extra row: agli page hai ya nahi, andaze se nahi.
        constraints.push(limit(HISTORY_PAGE + 1));
        const snap = await getDocs(query(...constraints));
        const docs = snap.docs.slice(0, HISTORY_PAGE);
        return {
            rows: docs
                .map((d) => resultHistoryRow(d.id, d.data()))
                .filter(Boolean),
            hasMore: snap.docs.length > HISTORY_PAGE,
            lastDoc: docs.length ? docs[docs.length - 1] : null,
        };
    }, []);

    const loadHistory = React.useCallback(async (currentUser) => {
        setHistoryStatus('loading');
        try {
            const page = await fetchHistoryPage(currentUser, null);
            historyCursorRef.current = page.lastDoc;
            setHistoryRows(page.rows);
            setHistoryHasMore(page.hasMore);
            setHistoryStatus('ready');
        } catch (err) {
            console.error('Results history load failed:', err);
            setHistoryStatus('error');
        }
    }, [fetchHistoryPage]);

    const loadMoreHistory = async () => {
        const currentUser = currentUserRef.current;
        if (!currentUser || historyLoadingMore || !historyHasMore) return;
        setHistoryLoadingMore(true);
        try {
            const page = await fetchHistoryPage(currentUser, historyCursorRef.current);
            historyCursorRef.current = page.lastDoc || historyCursorRef.current;
            setHistoryRows((prev) => mergeHistoryRows(prev, page.rows));
            setHistoryHasMore(page.hasMore);
        } catch (err) {
            console.error('Results history load-more failed:', err);
            setHistoryStatus('error');
        } finally {
            setHistoryLoadingMore(false);
        }
    };

    // ✅ Fetch quiz results data (display-only now, no extra progress saving here)
    useEffect(() => {
        // H-1: current user ko mount par seedha padhna race tha —
        // restore hone tak null rehta hai aur logged-in user bhi
        // /login bhej diya jaata tha. Ab onAuthStateChanged ka pehla
        // event hi faisla karta hai.
        if (!isFirebaseInitialized || !auth || !db) return undefined;
        let cancelled = false;
        const fetchResultsData = async (currentUser) => {
            try {
                setLoading(true);
                setIndexError(false);

                let results = null;

                // If we have a quizId from the URL, fetch that specific quiz result
                if (quizId) {
                    try {
                        const quizDoc = await getDoc(doc(db, 'quizResults', quizId));
                        if (quizDoc.exists()) {
                            const data = quizDoc.data();
                            // Verify this quiz belongs to the current user
                            if (data.userId === currentUser.uid) {
                                results = data;
                            } else {
                                setError("This result belongs to another account, so it cannot be shown here. Sign in with the account that took the quiz, or open your own progress.");
                                return;
                            }
                        } else {
                            setError("We could not find that quiz result. It may have been removed — open your progress to see your saved results.");
                            return;
                        }
                    } catch (err) {
                        console.error("Error fetching specific quiz:", err);
                        setError("Your results could not load. Check your connection and try again — your completed quizzes are safe.");
                        return;
                    }
                } else {
                    // Try to fetch the most recent quiz result
                    try {
                        const quizQuery = query(
                            collection(db, 'quizResults'),
                            where('userId', '==', currentUser.uid),
                            orderBy('completedAt', 'desc'),
                            limit(1)
                        );
                        
                        const quizSnapshot = await getDocs(quizQuery);
                        
                        if (!quizSnapshot.empty) {
                            results = { id: quizSnapshot.docs[0].id, ...quizSnapshot.docs[0].data() };
                        } else {
                            setError("noQuizResults");
                            return;
                        }
                    } catch (err) {
                        console.error("Error fetching quizzes:", err);
                        if (err.code === 'failed-precondition' && err.message.includes('index')) {
                            setIndexError(true);
                            setError("Your results could not load right now. Please try again in a few minutes.");
                        } else {
                            setError("Your results could not load. Check your connection and try again — your completed quizzes are safe.");
                        }
                        return;
                    }
                }

                setResultsData(results);
                
            } catch (error) {
                console.error('Error in fetchResultsData:', error);
                setError("Something went wrong while loading your results. Try again — your completed quizzes are safe.");
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        const unsubscribe = auth.onAuthStateChanged((currentUser) => {
            if (cancelled) return;
            if (!currentUser) {
                const next = encodeURIComponent(router.asPath || '/results');
                router.replace(`/login?next=${next}`);
                return;
            }
            currentUserRef.current = currentUser;
            fetchResultsData(currentUser);
            loadHistory(currentUser);
        });
        return () => {
            cancelled = true;
            unsubscribe();
        };
    }, [quizId, router, loadHistory]);

    useEffect(() => {
        if (!loading && resultsData) {
            // GSAP Animations
            const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
            const hasSummaryCard = Boolean(document.querySelector(".results-summary-card"));
            if (hasSummaryCard) tl.fromTo(".results-summary-card", { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 0.8, stagger: 0.15, delay: 0.3 });
            if (document.querySelector(".question-review-card")) tl.fromTo(".question-review-card", { opacity: 0, y: 50 }, { opacity: 1, y: 0, duration: 0.6, stagger: 0.1 }, hasSummaryCard ? "-=0.5" : 0.6);
        }
    }, [loading, resultsData]);

    const handleRetry = () => {
        // M-1: pehle ye /quiz/<quizId> jaata tha jo route hai hi
        // nahi (404). Retry ka matlab naya quiz hai — practice se
        // shuru hota hai.
        router.push('/practice');
    };

    const handleDashboard = () => router.push("/dashboard");
    const handlePractice = () => router.push("/practice");
    

    const historySection = (
        <section aria-labelledby="results-history-title" className="mb-12">
            <h2 id="results-history-title" className="text-2xl font-bold text-[var(--app-ink)] mb-4">Your past results</h2>
            {historyStatus === 'loading' && (
                <p role="status" className="text-[var(--app-text)]">Loading your result history…</p>
            )}
            {historyStatus === 'error' && (
                <div role="alert" className="app-card p-6">
                    <p className="text-[var(--app-ink)] mb-4">
                        Your result history could not load. This does not mean your past
                        results are gone — check your connection and try again.
                    </p>
                    <button
                        type="button"
                        onClick={() => currentUserRef.current && loadHistory(currentUserRef.current)}
                        className="bg-blue-600 hover:bg-blue-700 text-[#FFFFFF] font-bold py-3 px-6 rounded-full"
                        style={{ minHeight: 48 }}
                    >
                        Try again
                    </button>
                </div>
            )}
            {historyStatus === 'ready' && historyRows.length === 0 && (
                <div>
                    <p className="text-[var(--app-text)]">No past results yet. Completed quizzes will appear here, newest first.</p>
                    <Link href="/practice" className="bg-blue-600 hover:bg-blue-700 text-[#FFFFFF] font-bold py-3 px-6 rounded-full inline-flex items-center mt-4" style={{ minHeight: 48, textDecoration: 'none' }}>
                        Start practising
                    </Link>
                </div>
            )}
            {historyRows.length > 0 && (
                <>
                    <ul className="grid gap-3" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                        {historyRows.map((row) => (
                            <li key={row.id}>
                                <Link
                                    href={`/results?quizId=${encodeURIComponent(row.id)}`}
                                    aria-current={quizId === row.id ? 'page' : undefined}
                                    className="flex flex-wrap items-center justify-between gap-3 bg-[var(--app-card)] hover:app-card px-5 py-4 text-[var(--app-ink)]"
                                    style={{ minHeight: 56, textDecoration: 'none' }}
                                >
                                    <span>
                                        <span className="font-bold block">{row.title}</span>
                                        {historyDateLabel(row.completedAt) && (
                                            <span className="text-sm text-[var(--app-muted)]">{historyDateLabel(row.completedAt)}</span>
                                        )}
                                    </span>
                                    {row.percent !== null ? (
                                        <span className="font-extrabold text-[var(--app-teal)]">
                                            {row.correct}/{row.total} · {row.percent}%
                                        </span>
                                    ) : (
                                        <span className="text-sm text-[var(--app-muted)]">Open result →</span>
                                    )}
                                </Link>
                            </li>
                        ))}
                    </ul>
                    {historyHasMore ? (
                        <button
                            type="button"
                            onClick={loadMoreHistory}
                            disabled={historyLoadingMore}
                            aria-busy={historyLoadingMore}
                            className="mt-4 bg-[var(--app-card)] hover:bg-[var(--app-card-2)] disabled:opacity-60 text-[var(--app-ink)] font-bold py-3 px-6 rounded-full border border-[var(--app-border)]"
                            style={{ minHeight: 48 }}
                        >
                            {historyLoadingMore ? 'Loading older results…' : 'Load older results'}
                        </button>
                    ) : (
                        <p role="status" className="text-[var(--app-muted)] mt-4 text-sm">
                            Showing all {historyRows.length} saved result{historyRows.length === 1 ? '' : 's'}.
                        </p>
                    )}
                </>
            )}
        </section>
    );

    if (loading) {
        return (
            <main className="min-h-screen app-page-bg text-[var(--app-ink)] font-sans p-4 sm:p-8 flex items-center justify-center">
                <Head>
                    <title>Quiz results | JEE Solver</title>
                </Head>
                <div className="text-center w-full max-w-md" role="status">
                    <p>Loading your results…</p>
                    <div aria-hidden="true" className="skeleton mt-4" style={{ height: 180, borderRadius: 20, background: 'var(--app-card)' }} />
                </div>
            </main>
        );
    }

    if (indexError) {
        // M-2: student ko Firebase Console ka index link kabhi nahi —
        // woh operator ka kaam hai aur project id leak karta tha.
        // Imaandaar retry message hi sahi hai.
        return (
            <main className="min-h-screen app-page-bg text-[var(--app-ink)] font-sans p-4 sm:p-8 flex items-center justify-center">
                <Head>
                    <title>Quiz results | JEE Solver</title>
                </Head>
                <div className="text-center max-w-md mx-auto">
                    <div className="app-card p-8">
                        <h1 className="text-2xl font-bold text-[var(--app-ink)] mb-2">Results could not load</h1>
                        <p className="text-[var(--app-text)] mb-6">Something on our side is not ready yet, so your results cannot load right now. Please try again in a few minutes — your completed quizzes are safe.</p>
                        <div className="flex flex-col gap-3">
                            <button
                                type="button"
                                onClick={() => window.location.reload()}
                                className="bg-blue-600 hover:bg-blue-700 text-[#FFFFFF] font-bold py-3 px-6 rounded-full transition-all"
                            >
                                Try again
                            </button>
                            <button
                                type="button"
                                onClick={handleDashboard}
                                className="bg-[var(--app-card)] hover:bg-[var(--app-card-2)] text-[var(--app-ink)] border border-[var(--app-border)] font-bold py-3 px-6 rounded-full transition-all"
                            >
                                Back to dashboard
                            </button>
                        </div>
                    </div>
                </div>
            </main>
        );
    }

    if (error === "noQuizResults") {
        return (
            <main className="min-h-screen app-page-bg text-[var(--app-ink)] font-sans p-4 sm:p-8 flex items-center justify-center">
                <Head>
                    <title>Quiz results | JEE Solver</title>
                </Head>
                <div className="text-center max-w-md mx-auto">
                    <div className="app-card p-8">
                        <Target size={48} className="text-[var(--app-blue-text)] mx-auto mb-4" />
                        <h1 className="text-2xl font-bold text-[var(--app-ink)] mb-2">No quiz results yet</h1>
                        <p className="text-[var(--app-text)] mb-6">You haven&apos;t completed any quizzes yet. Complete a quiz to see your results here.</p>
                        <div className="flex flex-col gap-3">
                            <button type="button" 
                                onClick={handlePractice}
                                className="bg-blue-600 hover:bg-blue-700 text-[#FFFFFF] font-bold py-3 px-6 rounded-full transition-all flex items-center justify-center gap-2"
                            >
                                <BookOpen size={18} /> Start practice
                            </button>
                            <Link
                                href="/progress"
                                className="tap-target justify-center bg-[var(--app-card)] hover:bg-[var(--app-card-2)] text-[var(--app-ink)] border border-[var(--app-border)] font-bold py-3 px-6 rounded-full transition-all"
                            >
                                View progress
                            </Link>
                            <button type="button"
                                onClick={handleDashboard}
                                className="bg-[var(--app-card)] hover:bg-[var(--app-card-2)] text-[var(--app-ink)] border border-[var(--app-border)] font-bold py-3 px-6 rounded-full transition-all flex items-center justify-center gap-2"
                            >
                                <Home size={18} /> Back to dashboard
                            </button>
                        </div>
                    </div>
                </div>
            </main>
        );
    }

    if (error || !resultsData) {
        return (
            <main className="min-h-screen app-page-bg text-[var(--app-ink)] font-sans p-4 sm:p-8 flex items-center justify-center">
                <Head>
                    <title>Quiz results | JEE Solver</title>
                </Head>
                <div className="text-center max-w-md mx-auto">
                    <div className="app-card p-8">
                        <XCircle size={48} className="text-[var(--app-alert)] mx-auto mb-4" />
                        <h1 className="text-2xl font-bold text-[var(--app-ink)] mb-2">Could not load your results</h1>
                        <p className="text-[var(--app-text)] mb-6">{error || "Your results could not load. Try again in a moment."}</p>
                        <div className="flex flex-col gap-3">
                            <button type="button" 
                                onClick={() => window.location.reload()}
                                className="bg-blue-600 hover:bg-blue-700 text-[#FFFFFF] font-bold py-3 px-6 rounded-full transition-all"
                            >
                                Try again
                            </button>
                            <Link
                                href="/progress"
                                className="tap-target justify-center bg-[var(--app-card)] hover:bg-[var(--app-card-2)] text-[var(--app-ink)] border border-[var(--app-border)] font-bold py-3 px-6 rounded-full transition-all"
                            >
                                View progress
                            </Link>
                            <button type="button" 
                                onClick={handleDashboard}
                                className="bg-[var(--app-card)] hover:bg-[var(--app-card-2)] text-[var(--app-ink)] border border-[var(--app-border)] font-bold py-3 px-6 rounded-full transition-all"
                            >
                                Back to dashboard
                            </button>
                        </div>
                    </div>
                </div>
            </main>
        );
    }

    const scorePercentage = safePercent(resultsData.correctAnswers, resultsData.totalQuestions);
    const reviewQuestions = Array.isArray(resultsData.questions) ? resultsData.questions : [];
    const attemptedCount = reviewQuestions.length ? reviewQuestions.filter((q) => q.userAnswer !== undefined && q.userAnswer !== null && q.userAnswer !== '').length : resultsData.totalQuestions;
    const unattemptedCount = Math.max(0, resultsData.totalQuestions - attemptedCount);
    const incorrectCount = Math.max(0, attemptedCount - resultsData.correctAnswers);
    const pieChartData = [
        { name: 'Correct', value: resultsData.correctAnswers },
        { name: 'Incorrect', value: incorrectCount },
        ...(unattemptedCount > 0 ? [{ name: 'Unattempted', value: unattemptedCount }] : []),
    ].filter((entry) => entry.value > 0);
    const COLORS = ['#10b981', '#ef4444', '#64748b']; // Emerald, Red, Slate

    // Determine Grade/Message
    let grade = "";
    let gradeColor = "";
    let heading = "";
    if (scorePercentage >= 90) { grade = "Outstanding"; gradeColor = "text-[var(--app-amber-text)]"; heading = "Excellent result"; }
    else if (scorePercentage >= 75) { grade = "Great job"; gradeColor = "text-[var(--app-blue-text)]"; heading = "Strong result"; }
    else if (scorePercentage >= 50) { grade = "Good effort"; gradeColor = "text-[var(--app-teal)]"; heading = "Good progress — review the misses"; }
    else { grade = "Keep going — review is where marks come from"; gradeColor = "text-[var(--app-amber-text)]"; heading = "This one was tough — let us fix the gaps"; }
    // Shared review iskelet (components/ResultsReview) ke liye
    // normalized entries — mock-results bhi yahi shape deta hai.
    // Quiz record mein per-question samay nahi hota, isliye andaza
    // sirf jawab ki numeric nazdeeki se banta hai.
    const entries = reviewQuestions.map((q, index) => {
        const attempted = Boolean(q.userAnswer);
        const key = q.questionId ? String(q.questionId) : `q-${index}`;
        return {
            key,
            questionId: q.questionId,
            index,
            subject: q.subject,
            topic: q.topic,
            status: q.isCorrect ? 'correct' : attempted ? 'wrong' : 'unattempted',
            question: q.question,
            options: q.options,
            selectedIndex: null,
            correctIndex: null,
            userAnswer: q.userAnswer || null,
            correctAnswer: q.correctAnswer,
            explanation: q.explanation,
            timeSpentSeconds: undefined,
            suggestedReason: suggestMistakeReason({
                selectedText: q.userAnswer,
                correctText: q.correctAnswer,
                isCorrect: q.isCorrect,
                attempted,
            }),
            mistakeReason: key in reasonByKey ? reasonByKey[key] : (q.mistakeReason || null),
            isCorrect: Boolean(q.isCorrect),
            attempted,
        };
    });
    const filteredEntries = entries.filter((e) => (
        reviewFilter === 'all' ? true : e.status === reviewFilter
    ));
    const reviewCounts = {
        all: entries.length,
        wrong: entries.filter((e) => e.status === 'wrong').length,
        unattempted: entries.filter((e) => e.status === 'unattempted').length,
        correct: entries.filter((e) => e.status === 'correct').length,
    };
    const analysis = mistakeAnalysis(entries);

    return (
        <>
            <Head>
                <title>Quiz results | JEE Solver</title>
            </Head>

            <main className="min-h-screen app-page-bg font-sans p-4 sm:p-8">

                <div className="page-container">
                    <PageHeader
                        title={heading}
                        subtitle="Your score, what to review next, and every question from this quiz."
                        onBack={handleDashboard}
                    />

                    {/* Summary Section */}
                    <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-12">
                        {/* Score Card */}
                        <div className="results-summary-card app-card relative overflow-hidden p-8 text-center flex flex-col justify-center items-center group">
                            
                            <Award size={48} className="text-[var(--app-amber-text)] mb-4" />
                            
                            <div className="relative">
                                {/* Donut sirf sajawat hai — score ka number
                                    beech mein text mein hai hi. */}
                                <svg className="w-40 h-40 transform -rotate-90" aria-hidden="true" focusable="false">
                                    <circle cx="80" cy="80" r="70" stroke="currentColor" strokeWidth="8" fill="transparent" className="text-[var(--app-card-2)]" />
                                    <circle cx="80" cy="80" r="70" stroke="currentColor" strokeWidth="8" fill="transparent" 
                                        strokeDasharray={440} 
                                        strokeDashoffset={440 - (440 * scorePercentage) / 100}
                                        className="text-blue-500 transition-all duration-1000 ease-out" 
                                    />
                                </svg>
                                <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-center">
                                    <p className="text-4xl font-extrabold text-[var(--app-ink)]">{scorePercentage}<span className="text-2xl text-[var(--app-muted)]">%</span></p>
                                </div>
                            </div>
                            
                            <h2 className={`mt-6 text-xl font-bold ${gradeColor}`}>{grade}</h2>
                            <p className="text-sm text-[var(--app-text)] mt-2 font-medium">
                                {resultsData.quizTitle || "JEE practice session"}
                            </p>
                        </div>

                        {/* Stats Card */}
                        <div className="results-summary-card app-card p-8 flex flex-col justify-center gap-6">
                            <h2 className="text-xl font-bold text-[var(--app-ink)] mb-2 border-b border-[var(--app-border)] pb-4">Performance summary</h2>
                            
                            <div className="flex items-center justify-between p-4 rounded-[20px] border border-[var(--app-border)]">
                                <div className="flex items-center gap-3">
                                    <div className="p-2 bg-blue-500/20 rounded-full"><Target size={20} className="text-[var(--app-blue-text)]" /></div>
                                    <p className="text-[var(--app-text)] font-medium">Questions attempted</p>
                                </div>
                                <span className="text-xl font-extrabold text-[var(--app-ink)]">{attemptedCount} / {resultsData.totalQuestions}</span>
                            </div>

                            <div className="flex items-center justify-between p-4 rounded-[20px] border border-[var(--app-border)]">
                                <div className="flex items-center gap-3">
                                    <div className="p-2 bg-emerald-500/20 rounded-full"><CheckCircle size={20} className="text-[var(--app-teal)]" /></div>
                                    <p className="text-[var(--app-text)] font-medium">Correct answers</p>
                                </div>
                                <span className="text-xl font-extrabold text-[var(--app-teal)]">{resultsData.correctAnswers}</span>
                            </div>

                            <div className="flex items-center justify-between p-4 rounded-[20px] border border-[var(--app-border)]">
                                <div className="flex items-center gap-3">
                                    <div className="p-2 bg-red-500/20 rounded-full"><XCircle size={20} className="text-[var(--app-alert)]" /></div>
                                    <p className="text-[var(--app-text)] font-medium">Incorrect answers</p>
                                </div>
                                <span className="text-xl font-extrabold text-[var(--app-alert)]">{incorrectCount}</span>
                            </div>
                        </div>

                        {/* Visual Breakdown Card */}
                        <div className="results-summary-card app-card p-5 sm:p-8 flex flex-col min-w-0">
                            <h2 className="text-xl font-bold text-[var(--app-ink)] mb-4 border-b border-[var(--app-border)] pb-4">Visual breakdown</h2>
                            <div className="flex-1 flex items-center justify-center min-w-0 w-full">
                                <ResultsPie data={pieChartData} colors={COLORS} />
                            </div>
                        </div>
                    </section>

                    {/* Detailed Question Review — shared iskelet
                        mock-results ke saath (ResultsReview). */}
                    <MistakeAnalysisSummary analysis={analysis} />
                    <section className="mb-12" style={{ marginTop: 32 }}>
                        <div className="flex items-center gap-3 mb-4">
                            <BookOpen size={24} className="text-[var(--app-blue-text)]" />
                            <h2 className="text-2xl font-bold text-[var(--app-ink)]">Question review</h2>
                        </div>
                        <ReviewFilterBar
                            filter={reviewFilter}
                            onChange={setReviewFilter}
                            counts={reviewCounts}
                        />
                        <p role="status" className="text-[var(--app-text)]" style={{ textAlign: 'center', margin: '12px 0' }}>
                            Showing {filteredEntries.length} of {entries.length} questions.
                        </p>
                        {filteredEntries.length === 0 && (
                            <p className="text-[var(--app-text)] mb-6" style={{ textAlign: 'center' }}>No questions in this group — try another filter above.</p>
                        )}
                        <div className="grid gap-6">
                            {filteredEntries.map((entry) => (
                                <QuestionReviewCard
                                    key={entry.key}
                                    entry={entry}
                                    onChooseReason={(reason) => chooseReason(entry, reason)}
                                    reasonBusy={reasonBusyKey === entry.key}
                                    reasonError={reasonErrors[entry.key]}
                                />
                            ))}
                        </div>
                    </section>

                    {historySection}

                    {/* Action Buttons */}
                    <footer className="mt-12 flex flex-col sm:flex-row flex-wrap justify-center items-center gap-4 pb-12">
                        <Link href="/revision?tab=mistakes"
                            className="w-full sm:w-auto min-h-[52px] bg-[var(--app-blue)] hover:bg-[var(--app-blue-hover)] text-[#FFFFFF] font-bold py-4 px-10 rounded-full flex items-center justify-center gap-3 transition-all">
                            <BookOpen size={20} /> Revise my mistakes
                        </Link>
                        <button type="button"
                            onClick={handleRetry}
                            className="w-full sm:w-auto min-h-[52px] bg-[var(--app-card)] hover:bg-[var(--app-card-2)] text-[var(--app-ink)] font-bold py-4 px-10 rounded-full flex items-center justify-center gap-3 transition-all border border-[var(--app-border)]"
                        >
                            <Repeat size={20} /> Start a new practice quiz
                        </button>
                        <button type="button"
                            onClick={handleDashboard}
                            className="w-full sm:w-auto min-h-[52px] bg-transparent hover:bg-[var(--app-card)] text-[var(--app-ink)] font-bold py-4 px-10 rounded-full flex items-center justify-center gap-3 transition-all"
                        >
                            <LayoutDashboard size={20} /> Back to dashboard
                        </button>
                    </footer>
                </div>
            </main>

            <style jsx global>{`
                body {
                    background: var(--app-bg-image), var(--app-bg);
                }
                /* Custom scrollbar */
                ::-webkit-scrollbar {
                    width: 8px;
                }
                ::-webkit-scrollbar-track {
                    background: var(--app-card);
                }
                ::-webkit-scrollbar-thumb {
                    background: var(--app-border-strong);
                    border-radius: 4px;
                }
                .border-white\\/10 {
                    border-color: rgba(255, 255, 255, 0.1);
                }
            `}</style>
        </>
    );
};

export default ResultsPage;
