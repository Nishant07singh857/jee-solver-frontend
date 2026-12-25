import React, { useEffect, useState } from 'react';
import { safePercent } from '../lib/uiLogic';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { gsap } from 'gsap';
import { Award, CheckCircle, XCircle, Target, Repeat, LayoutDashboard, ArrowLeft, Home, BookOpen } from 'lucide-react';
import dynamic from 'next/dynamic';
const ResultsPie = dynamic(() => import('../components/ResultsPie'), { ssr: false, loading: () => <p role="status" style={{ color: '#cbd5e1' }}>Loading chart…</p> });
import { auth, db, isFirebaseInitialized } from '../lib/firebase';
import { collection, query, where, getDocs, doc, getDoc, orderBy, limit, startAfter } from 'firebase/firestore';
import { resultHistoryRow, mergeHistoryRows, historyDateLabel } from '../lib/resultsHistory';
import { startParticleBackground } from '../lib/particleBackground';

const ResultsPage = () => {
    const [resultsData, setResultsData] = useState(null);
    const [loading, setLoading] = useState(() => Boolean(isFirebaseInitialized && auth && db));
    const [error, setError] = useState(() => (!isFirebaseInitialized || !auth || !db)
        ? 'Sign-in is unavailable on this deployment (Firebase is not configured), so your results cannot load.'
        : null);
    const [indexError, setIndexError] = useState(false);
    const [reviewFilter, setReviewFilter] = useState('all');
    // M-12 history list: wahi server-written quizResults, paginated.
    const [historyRows, setHistoryRows] = useState([]);
    const [historyStatus, setHistoryStatus] = useState('loading'); // loading|ready|error
    const [historyHasMore, setHistoryHasMore] = useState(false);
    const [historyLoadingMore, setHistoryLoadingMore] = useState(false);
    const historyCursorRef = React.useRef(null);
    const currentUserRef = React.useRef(null);
    const canvasRef = React.useRef(null);
    const router = useRouter();
    const quizIdParam = router.query.quizId;
    const quizId = Array.isArray(quizIdParam) ? quizIdParam[0] : quizIdParam;

    // Three.js background: shared helper sahi cleanup (rAF cancel +
    // dispose) aur reduced-motion/data-saver skip ke saath (M-5).
    // Canvas sirf result state mein render hota hai, isliye
    // resultsData aane par shuru karo.
    useEffect(() => {
        if (!resultsData || !canvasRef.current) return undefined;
        return startParticleBackground(canvasRef.current);
    }, [resultsData]);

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
            tl.fromTo(".results-summary-card", { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 0.8, stagger: 0.15, delay: 0.3 })
              .fromTo(".question-review-card", { opacity: 0, y: 50 }, { opacity: 1, y: 0, duration: 0.6, stagger: 0.1 }, "-=0.5");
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
            <h2 id="results-history-title" className="text-2xl font-bold text-white mb-4">Your past results</h2>
            {historyStatus === 'loading' && (
                <p role="status" className="text-slate-300">Loading your result history…</p>
            )}
            {historyStatus === 'error' && (
                <div role="alert" className="bg-white/5 border border-white/10 rounded-2xl p-6">
                    <p className="text-slate-200 mb-4">
                        Your result history could not load. This does not mean your past
                        results are gone — check your connection and try again.
                    </p>
                    <button
                        type="button"
                        onClick={() => currentUserRef.current && loadHistory(currentUserRef.current)}
                        className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-6 rounded-lg"
                        style={{ minHeight: 48 }}
                    >
                        Try again
                    </button>
                </div>
            )}
            {historyStatus === 'ready' && historyRows.length === 0 && (
                <p className="text-slate-300">No past results yet. Completed quizzes will appear here, newest first.</p>
            )}
            {historyRows.length > 0 && (
                <>
                    <ul className="grid gap-3" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                        {historyRows.map((row) => (
                            <li key={row.id}>
                                <Link
                                    href={`/results?quizId=${encodeURIComponent(row.id)}`}
                                    aria-current={quizId === row.id ? 'page' : undefined}
                                    className="flex flex-wrap items-center justify-between gap-3 bg-slate-800/60 hover:bg-slate-800/80 border border-white/10 rounded-2xl px-5 py-4 text-slate-100"
                                    style={{ minHeight: 56, textDecoration: 'none' }}
                                >
                                    <span>
                                        <span className="font-bold block">{row.title}</span>
                                        {historyDateLabel(row.completedAt) && (
                                            <span className="text-sm text-slate-400">{historyDateLabel(row.completedAt)}</span>
                                        )}
                                    </span>
                                    {row.percent !== null ? (
                                        <span className="font-black text-emerald-300">
                                            {row.correct}/{row.total} · {row.percent}%
                                        </span>
                                    ) : (
                                        <span className="text-sm text-slate-400">Open result →</span>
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
                            className="mt-4 bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-white font-bold py-3 px-6 rounded-lg border border-white/15"
                            style={{ minHeight: 48 }}
                        >
                            {historyLoadingMore ? 'Loading older results…' : 'Load older results'}
                        </button>
                    ) : (
                        <p role="status" className="text-slate-400 mt-4 text-sm">
                            Showing all {historyRows.length} saved result{historyRows.length === 1 ? '' : 's'}.
                        </p>
                    )}
                </>
            )}
        </section>
    );

    if (loading) {
        return (
            <main className="min-h-screen bg-slate-900 text-gray-200 font-sans p-4 sm:p-8 flex items-center justify-center">
                <Head>
                    <title>Quiz results | JEE Solver</title>
                </Head>
                <div className="text-center w-full max-w-md" role="status">
                    <p>Loading your results…</p>
                    <div aria-hidden="true" className="skeleton mt-4" style={{ height: 180, borderRadius: 20, background: 'rgba(255,255,255,0.08)' }} />
                </div>
            </main>
        );
    }

    if (indexError) {
        // M-2: student ko Firebase Console ka index link kabhi nahi —
        // woh operator ka kaam hai aur project id leak karta tha.
        // Imaandaar retry message hi sahi hai.
        return (
            <main className="min-h-screen bg-slate-900 text-gray-200 font-sans p-4 sm:p-8 flex items-center justify-center">
                <Head>
                    <title>Quiz results | JEE Solver</title>
                </Head>
                <div className="text-center max-w-md mx-auto">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-8">
                        <h1 className="text-2xl font-bold text-white mb-2">Results could not load</h1>
                        <p className="text-gray-300 mb-6">Something on our side is not ready yet, so your results cannot load right now. Please try again in a few minutes — your completed quizzes are safe.</p>
                        <div className="flex flex-col gap-3">
                            <button
                                type="button"
                                onClick={() => window.location.reload()}
                                className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-6 rounded-lg transition-all"
                            >
                                Try again
                            </button>
                            <button
                                type="button"
                                onClick={handleDashboard}
                                className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-3 px-6 rounded-lg transition-all"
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
            <main className="min-h-screen bg-slate-900 text-gray-200 font-sans p-4 sm:p-8 flex items-center justify-center">
                <Head>
                    <title>Quiz results | JEE Solver</title>
                </Head>
                <div className="text-center max-w-md mx-auto">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-8">
                        <Target size={48} className="text-blue-400 mx-auto mb-4" />
                        <h1 className="text-2xl font-bold text-white mb-2">No quiz results yet</h1>
                        <p className="text-gray-300 mb-6">You haven&apos;t completed any quizzes yet. Complete a quiz to see your results here.</p>
                        <div className="flex flex-col gap-3">
                            <button type="button" 
                                onClick={handlePractice}
                                className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-6 rounded-lg transition-all flex items-center justify-center gap-2"
                            >
                                <BookOpen size={18} /> Start practice
                            </button>
                            <Link
                                href="/progress"
                                className="tap-target justify-center bg-gray-600 hover:bg-gray-700 text-white font-bold py-3 px-6 rounded-lg transition-all"
                            >
                                View progress
                            </Link>
                            <button type="button"
                                onClick={handleDashboard}
                                className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-3 px-6 rounded-lg transition-all flex items-center justify-center gap-2"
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
            <main className="min-h-screen bg-slate-900 text-gray-200 font-sans p-4 sm:p-8 flex items-center justify-center">
                <Head>
                    <title>Quiz results | JEE Solver</title>
                </Head>
                <div className="text-center max-w-md mx-auto">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-8">
                        <XCircle size={48} className="text-red-500 mx-auto mb-4" />
                        <h1 className="text-2xl font-bold text-white mb-2">Could not load your results</h1>
                        <p className="text-gray-300 mb-6">{error || "Your results could not load. Try again in a moment."}</p>
                        <div className="flex flex-col gap-3">
                            <button type="button" 
                                onClick={() => window.location.reload()}
                                className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-6 rounded-lg transition-all"
                            >
                                Try again
                            </button>
                            <Link
                                href="/progress"
                                className="tap-target justify-center bg-gray-600 hover:bg-gray-700 text-white font-bold py-3 px-6 rounded-lg transition-all"
                            >
                                View progress
                            </Link>
                            <button type="button" 
                                onClick={handleDashboard}
                                className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-3 px-6 rounded-lg transition-all"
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
    if (scorePercentage >= 90) { grade = "Outstanding"; gradeColor = "text-yellow-400"; heading = "Excellent result"; }
    else if (scorePercentage >= 75) { grade = "Great job"; gradeColor = "text-blue-300"; heading = "Strong result"; }
    else if (scorePercentage >= 50) { grade = "Good effort"; gradeColor = "text-green-400"; heading = "Good progress — review the misses"; }
    else { grade = "Keep going — review is where marks come from"; gradeColor = "text-orange-300"; heading = "This one was tough — let us fix the gaps"; }
    const filteredReview = reviewQuestions
        .map((q, index) => ({ q, index }))
        .filter(({ q }) => reviewFilter === 'all'
            || (reviewFilter === 'wrong' && !q.isCorrect && q.userAnswer)
            || (reviewFilter === 'unattempted' && !q.isCorrect && !q.userAnswer)
            || (reviewFilter === 'correct' && q.isCorrect));

    return (
        <>
            <Head>
                <title>Quiz results | JEE Solver</title>
            </Head>

            {/* Interactive Background */}
            <canvas
                aria-hidden="true"
                id="animation-canvas" 
                ref={canvasRef} 
                style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: '100%',
                    zIndex: 0,
                    opacity: 0.6
                }}
            ></canvas>

            <main className="min-h-screen relative z-10 font-sans p-4 sm:p-8 overflow-hidden">
                {/* Floating ambient orbs */}
                <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-blue-600/20 rounded-full blur-[100px] -z-10 pointer-events-none"></div>
                <div className="absolute bottom-0 left-0 w-[500px] h-[500px] bg-purple-600/20 rounded-full blur-[100px] -z-10 pointer-events-none"></div>

                <div className="max-w-6xl mx-auto">
                    {/* Header */}
                    <header className="flex flex-wrap items-center justify-between gap-4 mb-12">
                        <button type="button"
                            onClick={handleDashboard}
                            className="flex items-center gap-2 min-h-[44px] text-slate-200 hover:text-white bg-white/5 hover:bg-white/10 px-4 py-2 rounded-full backdrop-blur-md border border-white/10 transition-all"
                        >
                            <ArrowLeft size={18} />
                            Back to dashboard
                        </button>
                        <h1 className="text-3xl sm:text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-blue-300 to-purple-300 text-center">
                            {heading}
                        </h1>
                        <div className="w-24 hidden sm:block" aria-hidden="true"></div>
                    </header>

                    {/* Summary Section */}
                    <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-12">
                        {/* Score Card */}
                        <div className="results-summary-card relative overflow-hidden bg-gradient-to-br from-slate-800/80 to-slate-900/80 backdrop-blur-xl border border-white/10 rounded-3xl p-8 text-center flex flex-col justify-center items-center group">
                            <div className="absolute inset-0 bg-gradient-to-t from-blue-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
                            
                            <Award size={48} className="text-yellow-400 mb-4 drop-shadow-[0_0_15px_rgba(250,204,21,0.5)]" />
                            
                            <div className="relative">
                                <svg className="w-40 h-40 transform -rotate-90">
                                    <circle cx="80" cy="80" r="70" stroke="currentColor" strokeWidth="8" fill="transparent" className="text-slate-700" />
                                    <circle cx="80" cy="80" r="70" stroke="currentColor" strokeWidth="8" fill="transparent" 
                                        strokeDasharray={440} 
                                        strokeDashoffset={440 - (440 * scorePercentage) / 100}
                                        className="text-blue-500 transition-all duration-1000 ease-out" 
                                    />
                                </svg>
                                <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-center">
                                    <p className="text-4xl font-black text-white">{scorePercentage}<span className="text-2xl text-slate-400">%</span></p>
                                </div>
                            </div>
                            
                            <h2 className={`mt-6 text-xl font-bold ${gradeColor}`}>{grade}</h2>
                            <p className="text-sm text-slate-300 mt-2 font-medium">
                                {resultsData.quizTitle || "JEE practice session"}
                            </p>
                        </div>

                        {/* Stats Card */}
                        <div className="results-summary-card bg-gradient-to-br from-slate-800/80 to-slate-900/80 backdrop-blur-xl border border-white/10 rounded-3xl p-8 flex flex-col justify-center gap-6">
                            <h2 className="text-xl font-bold text-white mb-2 border-b border-white/10 pb-4">Performance summary</h2>
                            
                            <div className="flex items-center justify-between p-4 bg-white/5 rounded-2xl border border-white/5">
                                <div className="flex items-center gap-3">
                                    <div className="p-2 bg-blue-500/20 rounded-lg"><Target size={20} className="text-blue-400" /></div>
                                    <p className="text-slate-300 font-medium">Questions attempted</p>
                                </div>
                                <span className="text-xl font-black text-white">{attemptedCount} / {resultsData.totalQuestions}</span>
                            </div>

                            <div className="flex items-center justify-between p-4 bg-white/5 rounded-2xl border border-emerald-500/20">
                                <div className="flex items-center gap-3">
                                    <div className="p-2 bg-emerald-500/20 rounded-lg"><CheckCircle size={20} className="text-emerald-400" /></div>
                                    <p className="text-slate-300 font-medium">Correct answers</p>
                                </div>
                                <span className="text-xl font-black text-emerald-400">{resultsData.correctAnswers}</span>
                            </div>

                            <div className="flex items-center justify-between p-4 bg-white/5 rounded-2xl border border-red-500/20">
                                <div className="flex items-center gap-3">
                                    <div className="p-2 bg-red-500/20 rounded-lg"><XCircle size={20} className="text-red-400" /></div>
                                    <p className="text-slate-300 font-medium">Incorrect answers</p>
                                </div>
                                <span className="text-xl font-black text-red-400">{incorrectCount}</span>
                            </div>
                        </div>

                        {/* Visual Breakdown Card */}
                        <div className="results-summary-card bg-gradient-to-br from-slate-800/80 to-slate-900/80 backdrop-blur-xl border border-white/10 rounded-3xl p-8 flex flex-col">
                            <h2 className="text-xl font-bold text-white mb-4 border-b border-white/10 pb-4">Visual breakdown</h2>
                            <div className="flex-1 flex items-center justify-center">
                                <ResultsPie data={pieChartData} colors={COLORS} />
                            </div>
                        </div>
                    </section>

                    {/* Detailed Question Review */}
                    <section className="mb-12">
                        <div className="flex items-center gap-3 mb-4">
                            <BookOpen size={24} className="text-blue-300" />
                            <h2 className="text-2xl font-bold text-white">Question review</h2>
                        </div>
                        <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label="Filter question review">
                            {[
                                ['all', `All (${reviewQuestions.length})`],
                                ['wrong', `Wrong (${incorrectCount})`],
                                ['unattempted', `Unattempted (${unattemptedCount})`],
                                ['correct', `Correct (${resultsData.correctAnswers})`],
                            ].map(([value, label]) => (
                                <button key={value} type="button" aria-pressed={reviewFilter === value}
                                    onClick={() => setReviewFilter(value)}
                                    className={`min-h-[44px] px-4 py-2 rounded-full font-bold border transition-all ${reviewFilter === value ? 'bg-blue-600 text-white border-blue-600' : 'bg-white/5 text-slate-200 border-white/15 hover:bg-white/10'}`}>
                                    {label}
                                </button>
                            ))}
                        </div>
                        <p role="status" className="text-slate-300 mb-6">
                            Showing {filteredReview.length} of {reviewQuestions.length} questions.
                        </p>
                        {filteredReview.length === 0 && (
                            <p className="text-slate-300 mb-6">No questions in this group — try another filter above.</p>
                        )}
                        
                        <div className="grid gap-6">
                            {filteredReview.map(({ q, index }) => (
                                    <div
                                        key={index}
                                        className={`question-review-card relative overflow-hidden bg-slate-800/60 backdrop-blur-md rounded-2xl p-6 transition-all border-l-4 ${
                                            q.isCorrect
                                                ? "border-emerald-500 shadow-[0_0_20px_rgba(16,185,129,0.05)] hover:bg-slate-800/80"
                                                : "border-red-500 shadow-[0_0_20px_rgba(239,68,68,0.05)] hover:bg-slate-800/80"
                                        }`}
                                    >
                                        <div className="flex gap-4">
                                            <div className="flex-shrink-0 mt-1">
                                                {q.isCorrect ? (
                                                    <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center">
                                                        <CheckCircle size={18} className="text-emerald-400" />
                                                    </div>
                                                ) : (
                                                    <div className="w-8 h-8 rounded-full bg-red-500/20 flex items-center justify-center">
                                                        <XCircle size={18} className="text-red-400" />
                                                    </div>
                                                )}
                                            </div>
                                            <div className="flex-1">
                                                <div className="flex items-center gap-3 mb-3">
                                                    <span className="text-xs font-bold px-2 py-1 bg-slate-700 text-slate-200 rounded-md">Question {index + 1}</span>
                                                    {!q.isCorrect && <span className="text-xs font-bold px-2 py-1 bg-red-500/20 text-red-300 rounded-md tracking-wider">{q.userAnswer ? 'Mistake to review' : 'Unattempted'}</span>}
                                                </div>
                                                <p className="font-semibold text-lg text-slate-100 mb-6 leading-relaxed">
                                                    {q.question}
                                                </p>
                                                
                                                <div className="grid sm:grid-cols-2 gap-4">
                                                    <div className={`p-4 rounded-xl border ${q.isCorrect ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-red-500/10 border-red-500/20'}`}>
                                                        <p className="text-sm text-slate-300 font-medium mb-1 uppercase tracking-wider">Your answer</p>
                                                        <p className={`font-mono font-medium ${q.isCorrect ? 'text-emerald-300' : 'text-red-300'}`}>
                                                            {q.userAnswer || 'Not answered'}
                                                        </p>
                                                    </div>

                                                    {!q.isCorrect && (
                                                        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                                                            <p className="text-sm text-slate-300 font-medium mb-1 uppercase tracking-wider">Correct answer</p>
                                                            <p className="font-mono font-medium text-emerald-300">
                                                                {q.correctAnswer}
                                                            </p>
                                                        </div>
                                                    )}
                                                </div>
                                                {q.explanation && (
                                                    <div className="mt-4 p-4 rounded-xl bg-blue-500/10 border border-blue-500/20">
                                                        <p className="text-sm text-slate-300 font-medium mb-1 uppercase tracking-wider">Explanation</p>
                                                        <p className="text-slate-200 leading-relaxed">{q.explanation}</p>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                ))}
                        </div>
                    </section>

                    {historySection}

                    {/* Action Buttons */}
                    <footer className="mt-12 flex flex-col sm:flex-row flex-wrap justify-center items-center gap-4 pb-12">
                        <Link href="/revision?tab=mistakes"
                            className="w-full sm:w-auto min-h-[52px] bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold py-4 px-10 rounded-full flex items-center justify-center gap-3 transition-all">
                            <BookOpen size={20} /> Revise my mistakes
                        </Link>
                        <button type="button"
                            onClick={handleRetry}
                            className="w-full sm:w-auto min-h-[52px] bg-slate-800 hover:bg-slate-700 text-white font-bold py-4 px-10 rounded-full flex items-center justify-center gap-3 transition-all border border-white/15"
                        >
                            <Repeat size={20} /> Start a new practice quiz
                        </button>
                        <button type="button"
                            onClick={handleDashboard}
                            className="w-full sm:w-auto min-h-[52px] bg-transparent hover:bg-white/10 text-slate-200 font-bold py-4 px-10 rounded-full flex items-center justify-center gap-3 transition-all"
                        >
                            <LayoutDashboard size={20} /> Back to dashboard
                        </button>
                    </footer>
                </div>
            </main>

            <style jsx global>{`
                body {
                    background: #020617;
                }
                /* Custom scrollbar */
                ::-webkit-scrollbar {
                    width: 8px;
                }
                ::-webkit-scrollbar-track {
                    background: rgba(15, 23, 42, 0.5);
                }
                ::-webkit-scrollbar-thumb {
                    background: linear-gradient(to bottom, #3b82f6, #8b5cf6);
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
