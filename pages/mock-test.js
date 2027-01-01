import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import {
    saveAttempt, loadAttempt, clearAttempt, MOCK_ATTEMPT_KEY,
} from '../lib/attemptStorage';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Clock, Lock } from 'lucide-react';
import { apiPost } from '../lib/apiAuth';
import { API_BASE_URL } from '../lib/config';
import { useUnlocks } from '../lib/useUnlocks';
import { clampIndex } from '../lib/uiLogic';
import { getCurrentUid } from '../lib/sessionCleanup';
import { apiErrorMessage } from '../lib/backendError';
import { toast } from '../lib/toast';

// P2: mock test ab poora server-scored hai.
// - POST /users/mock/start {difficulty} -> attemptId + sawal BINA
//   answer key ke (pehle local JSON se sawal aate the jismein
//   correctAnswer browser mein hi tha, aur "75 sawal" ka dawa tha
//   jabki bank mein kul 29 hain — ab jitne sawal server deta hai
//   utne hi dikhte hain).
// - POST /users/mock/submit {attemptId, answers:[{questionId,
//   selectedIndex}]} -> score/coins server tay karta hai.
//   Client-asserted correct-count wala purana /users/mock-claim
//   rasta frontend se hata diya gaya hai.
// - Advanced mock hard_mock unlock ke peeche hai: unlock na ho toh
//   button band (locked) dikhta hai, server bhi gate karta hai.
const MockTestPage = () => {
    const authState = useAuthGuard();
    const router = useRouter();
    const {
        itemState, isUnlocked,
        loading: unlockLoading, error: unlockError, refresh: refreshUnlocks,
    } = useUnlocks({ enabled: isAuthReady(authState) });
    const hardMock = itemState('hard_mock');
    const hardMockUnlocked = isUnlocked('hard_mock');
    const hardMockAvailable = hardMock?.status === 'available';
    // "Coming soon" sirf tab jab server sach mein wahi kahe —
    // loading/error par woh dawa jhooth hoga (audit round 2).
    const hardMockComingSoon = hardMock?.status === 'coming_soon';

    const [phase, setPhase] = useState('start'); // start | loading | test
    const [startError, setStartError] = useState('');
    const [attemptId, setAttemptId] = useState(null);
    const [questions, setQuestions] = useState([]);
    const [currentIdx, setCurrentIdx] = useState(0);
    const [timeLeft, setTimeLeft] = useState(180 * 60);
    const [answers, setAnswers] = useState({}); // idx -> selected option index
    // Har sawal par asal samay (seconds, screen par dikhte hue) —
    // mock analysis mein galti ki wajah ke andaze ke liye server
    // ko jaata hai. Scoring se iska koi lena-dena nahi.
    const [timeSpent, setTimeSpent] = useState({}); // idx -> seconds
    const [status, setStatus] = useState({});
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState('');
    const submittedRef = useRef(false);
    const submitRef = useRef(null);
    const [resumed, setResumed] = useState(false);
    const [confirmingSubmit, setConfirmingSubmit] = useState(false);
    const [confirmingLeave, setConfirmingLeave] = useState(false);
    const [confirmingDiscard, setConfirmingDiscard] = useState(false);
    const submitBtnRef = useRef(null);
    const leaveBtnRef = useRef(null);
    const closeLeave = useCallback(() => {
        setConfirmingLeave(false);
        leaveBtnRef.current?.focus();
    }, []);
    useEffect(() => {
        if (!confirmingLeave) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') closeLeave(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [confirmingLeave, closeLeave]);
    const questionHeadingRef = useRef(null);
    const navFocusRef = useRef(false);
    useEffect(() => {
        if (navFocusRef.current) {
            navFocusRef.current = false;
            questionHeadingRef.current?.focus();
        }
    }, [currentIdx]);
    const [expiresAtMs, setExpiresAtMs] = useState(null);
    const resumeCheckedRef = useRef(false);

    // Flows audit: refresh par attempt gayab ho jaata tha. Saved
    // attempt (expiry ke saath) localStorage se wapas lao — server
    // attempt authoritative rehta hai, ye sirf mehnat bachata hai.
    useEffect(() => {
        if (!isAuthReady(authState) || resumeCheckedRef.current) return;
        resumeCheckedRef.current = true;
        const saved = loadAttempt(window.localStorage, MOCK_ATTEMPT_KEY, Date.now(), getCurrentUid());
        if (!saved) return;
        // localStorage external system hai; usse state sync karna
        // hi is effect ka kaam hai (SSR par ye data hai hi nahi).
        /* eslint-disable react-hooks/set-state-in-effect */
        setAttemptId(saved.attemptId);
        setQuestions(saved.questions);
        setAnswers(saved.answers || {});
        setTimeSpent(saved.timeSpent || {});
        setStatus(saved.status || {});
        setCurrentIdx(clampIndex(saved.currentIdx || 0, saved.questions.length));
        setExpiresAtMs(saved.expiresAtMs || null);
        if (saved.expiresAtMs) {
            setTimeLeft(Math.max(0, Math.round((saved.expiresAtMs - Date.now()) / 1000)));
        }
        submittedRef.current = false;
        setResumed(true);
        setPhase('test');
        /* eslint-enable react-hooks/set-state-in-effect */
    }, [authState]);

    // Har badlaav par saved copy taaza rakho.
    useEffect(() => {
        if (phase !== 'test' || !attemptId || questions.length === 0) return;
        saveAttempt(window.localStorage, MOCK_ATTEMPT_KEY, {
            attemptId, questions, answers, status, currentIdx, expiresAtMs,
            timeSpent,
        }, getCurrentUid());
    }, [phase, attemptId, questions, answers, status, currentIdx, expiresAtMs, timeSpent]);

    // Test ke beech tab band/refresh par chetaavni.
    useEffect(() => {
        if (phase !== 'test') return undefined;
        const onBeforeUnload = (e) => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', onBeforeUnload);
        return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }, [phase]);

    const discardSavedAttempt = () => {
        if (submitting) return;
        setConfirmingDiscard(false);
        toast('Saved mock attempt discarded. You can start a fresh test.', 'success');
        clearAttempt(window.localStorage, MOCK_ATTEMPT_KEY);
        setResumed(false);
        setAttemptId(null);
        setQuestions([]);
        setAnswers({});
        setTimeSpent({});
        setStatus({});
        setCurrentIdx(0);
        setConfirmingSubmit(false);
        setPhase('start');
    };

    const startTest = async (difficulty) => {
        setPhase('loading');
        setStartError('');
        try {
            const res = await apiPost(`${API_BASE_URL}/users/mock/start`, { difficulty });
            const data = res.data;
            if (!data.attemptId || !Array.isArray(data.questions) || data.questions.length === 0) {
                throw new Error('The mock test could not start because no questions were returned. Please try again.');
            }
            setAttemptId(data.attemptId);
            setQuestions(data.questions);
            setTimeLeft(data.durationSeconds || 180 * 60);
            setExpiresAtMs(
                data.expiresAtEpoch
                    ? data.expiresAtEpoch * 1000
                    : Date.now() + (data.durationSeconds || 180 * 60) * 1000
            );
            setResumed(false);
            const initialStatus = {};
            data.questions.forEach((q, i) => {
                initialStatus[i] = i === 0 ? 'not_answered' : 'not_visited';
            });
            setStatus(initialStatus);
            setAnswers({});
            setTimeSpent({});
            setCurrentIdx(0);
            submittedRef.current = false;
            setPhase('test');
        } catch (err) {
            // Timeout par attempt server par ban bhi sakta hai —
            // pakka dawa nahi kar sakte ki attempt bacha hai.
            setStartError(apiErrorMessage(err, 'We could not confirm whether your mock test started — an attempt may already exist on the server. Refresh this page to check before starting again.'));
            setPhase('start');
        }
    };

    const submitTest = useCallback(async () => {
        if (submittedRef.current || !attemptId) return;
        submittedRef.current = true;
        setSubmitting(true);
        setSubmitError('');
        // Flows audit: Save & Next dabaye bina chuna gaya jawab
        // (khaas kar aakhri sawal) pehle null jaata tha. Ab jo
        // option chuna hai woh submit mein shaamil hai, status
        // chahe kuch bhi ho; Clear kiya gaya jawab hi unattempted
        // hai (answers se hata diya jaata hai).
        const payloadAnswers = questions.map((q, i) => ({
            questionId: q.id,
            selectedIndex: answers[i] !== undefined ? answers[i] : null,
            // Samay sirf tab bhejo jab asal mein naapa gaya ho —
            // purane resumed attempt mein na ho toh server andaza
            // nahi lagayega, nakli 0 nahi jaayega.
            ...(typeof timeSpent[i] === 'number'
                ? { timeSpentSeconds: Math.min(10800, Math.round(timeSpent[i])) }
                : {}),
        }));
        try {
            const res = await apiPost(`${API_BASE_URL}/users/mock/submit`, {
                attemptId,
                answers: payloadAnswers,
            });
            // Server result + sawal (review ke liye) results page ko.
            clearAttempt(window.localStorage, MOCK_ATTEMPT_KEY);
            sessionStorage.setItem(
                'mockResults',
                JSON.stringify({ ...res.data, questions, ownerUid: getCurrentUid() })
            );
            toast('Mock test submitted. Here is your result.', 'success');
            router.push('/mock-results');
        } catch (err) {
            submittedRef.current = false;
            setSubmitting(false);
            const msg = apiErrorMessage(err, 'Your mock test could not be submitted. Your answers are still here — check your connection and press Submit again.'); setSubmitError(msg); toast(msg, 'error');
        }
    }, [attemptId, questions, answers, timeSpent, router]);

    // Per-question samay: jo sawal screen par hai usi ka clock
    // chalta hai; tab chhupa ho toh nahi (woh samay sawal par
    // nahi laga). Har second state badalta hai — saved attempt
    // bhi usi rhythm par taaza hota hai, refresh par samay bachta hai.
    useEffect(() => {
        if (phase !== 'test') return undefined;
        const tick = () => {
            if (document.visibilityState !== 'visible') return;
            setTimeSpent((prev) => ({
                ...prev,
                [currentIdx]: (prev[currentIdx] || 0) + 1,
            }));
        };
        const timer = setInterval(tick, 1000);
        return () => clearInterval(timer);
    }, [phase, currentIdx]);

    // Timer submitTest ke badalte identity par reset na ho, isliye ref.
    useEffect(() => {
        submitRef.current = submitTest;
    }, [submitTest]);

    useEffect(() => {
        if (phase !== 'test') return undefined;
        const tick = () => {
            const next = expiresAtMs
                ? Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000))
                : null;
            if (next !== null) {
                setTimeLeft(next);
                if (next <= 0 && submitRef.current) submitRef.current();
            } else {
                setTimeLeft((prev) => {
                    if (prev <= 1) {
                        if (submitRef.current) submitRef.current();
                        return 0;
                    }
                    return prev - 1;
                });
            }
        };
        const timer = setInterval(tick, 500);
        tick();
        return () => clearInterval(timer);
    }, [phase, expiresAtMs]);

    const formatTime = (seconds) => {
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = seconds % 60;
        return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    };

    const handleOptionSelect = (optionIndex) => {
        // Confirm-submit stale na rahe (panel F9).
        setConfirmingSubmit(false);
        setAnswers((prev) => ({ ...prev, [currentIdx]: optionIndex }));
    };

    const updateStatus = (idx, newStatus) => {
        setStatus((prev) => ({ ...prev, [idx]: newStatus }));
    };

    const navigateTo = (idx) => {
        setConfirmingSubmit(false);
        if (idx !== currentIdx) navFocusRef.current = true;
        if (status[currentIdx] === 'not_visited' || status[currentIdx] === 'not_answered') {
            updateStatus(currentIdx, answers[currentIdx] !== undefined ? 'answered' : 'not_answered');
        }
        setCurrentIdx(idx);
        if (status[idx] === 'not_visited') {
            updateStatus(idx, 'not_answered');
        }
    };

    const handleSaveAndNext = () => {
        updateStatus(currentIdx, answers[currentIdx] !== undefined ? 'answered' : 'not_answered');
        if (currentIdx < questions.length - 1) navigateTo(currentIdx + 1);
    };

    const handleClearResponse = () => {
        setConfirmingSubmit(false);
        const newAnswers = { ...answers };
        delete newAnswers[currentIdx];
        setAnswers(newAnswers);
        updateStatus(currentIdx, 'not_answered');
    };

    const handleMarkForReviewAndNext = () => {
        updateStatus(currentIdx, answers[currentIdx] !== undefined ? 'answered_review' : 'review');
        if (currentIdx < questions.length - 1) navigateTo(currentIdx + 1);
    };

    if (!isAuthReady(authState)) {
        return (
            <main role="status" style={{ minHeight: '100vh', background: 'var(--app-bg-image), var(--app-bg)', color: 'var(--app-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Inter', sans-serif", padding: 24, textAlign: 'center' }}>
                <Head>
                    <title>JEE Mock Test | JEE Solver</title>
                </Head>
                <p>Checking your sign-in…</p>
            </main>
        );
    }

    if (phase !== 'test') {
        return (
            <main style={{ minHeight: '100vh', background: 'linear-gradient(135deg, var(--app-bg) 0%, var(--app-bg) 60%, var(--app-bg) 100%)', fontFamily: "'Inter', sans-serif", color: 'var(--app-ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
                <Head>
                    <title>Mock test | JEE Solver</title>
                </Head>
                <div style={{ maxWidth: '560px', width: '100%', textAlign: 'center' }}>
                    <div aria-hidden="true" style={{ fontSize: '3.5rem', marginBottom: '16px' }}>🎯</div>
                    <h1 style={{ fontSize: '2rem', fontWeight: 800, margin: '0 0 12px' }}>NTA-style mock test</h1>
                    <div role="status" style={{ textAlign: 'left', background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '14px', padding: '16px 20px', margin: '0 0 20px', lineHeight: 1.8, color: 'var(--app-ink)' }}>
                        <p style={{ margin: 0 }}><strong>Time:</strong> up to 3 hours — the exact timer and question count appear when the test starts, before you answer anything.</p>
                        <p style={{ margin: 0 }}><strong>Marking:</strong> +4 for a correct answer, −1 for a wrong one, 0 if you leave it blank.</p>
                        <p style={{ margin: 0 }}><strong>Questions:</strong> from the server bank, which is still growing — this is not a full 75-question JEE Main paper yet.</p>
                        <p style={{ margin: 0 }}><strong>Leaving:</strong> you can leave mid-test; answers are saved on this device and the timer keeps running.</p>
                    </div>
                    <p style={{ color: 'var(--app-muted)', lineHeight: 1.7, margin: '0 0 28px' }}>
                        Coins (50 + 2 per correct answer) are awarded by the server, once per day. They are a bonus — the score and review are the real result.
                    </p>
                    {startError && (
                        <p role="alert" style={{ color: 'var(--app-alert)', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '12px', padding: '12px 16px', marginBottom: '20px' }}>
                            {startError}
                        </p>
                    )}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        <button type="button"
                            onClick={() => startTest('standard')}
                            disabled={phase === 'loading'}
                            style={{ padding: '16px', background: 'linear-gradient(135deg, var(--app-blue), var(--app-blue))', border: 'none', borderRadius: '14px', color: '#fff', fontSize: '1rem', fontWeight: 700, cursor: phase === 'loading' ? 'wait' : 'pointer' }}
                        >
                            {phase === 'loading' ? 'Starting your test…' : 'Start mock test'}
                        </button>
                        {unlockLoading ? (
                            <div role="status" style={{ padding: '16px', background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '14px', color: 'var(--app-muted)', fontWeight: 600 }}>
                                Checking unlock state…
                            </div>
                        ) : unlockError ? (
                            <div role="alert" style={{ padding: '16px', background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '14px', color: 'var(--app-muted)', fontWeight: 600 }}>
                                <p style={{ margin: '0 0 12px' }}>
                                    Your unlock state could not load, so we cannot tell whether the advanced mock test is unlocked for you. The standard test above still works.
                                </p>
                                <button type="button" onClick={() => refreshUnlocks()}
                                    style={{ minHeight: 48, padding: '12px 20px', borderRadius: 12, border: 'none', background: 'var(--app-blue)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                                    Retry
                                </button>
                            </div>
                        ) : hardMockAvailable && hardMockUnlocked ? (
                            <button type="button"
                                onClick={() => startTest('advanced')}
                                disabled={phase === 'loading'}
                                style={{ padding: '16px', background: 'linear-gradient(135deg, #b91c1c, #991b1b)', border: 'none', borderRadius: '14px', color: '#fff', fontSize: '1rem', fontWeight: 700, cursor: phase === 'loading' ? 'wait' : 'pointer' }}
                            >
                                Start advanced mock test
                            </button>
                        ) : (
                            <div style={{ padding: '16px', background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '14px', color: 'var(--app-muted)', fontWeight: 600 }}>
                                <Lock size={16} style={{ verticalAlign: 'middle', marginRight: '8px' }} />
                                Advanced mock test — {hardMockAvailable ? 'locked. You can unlock it in the rewards store, or start the standard test above.' : hardMockComingSoon ? 'coming soon. The standard test above is ready now.' : 'not available right now. The standard test above is ready now.'}
                                {hardMockAvailable && (
                                    <>
                                        {' '}
                                        <Link href="/store" className="tap-target" style={{ color: 'var(--app-amber-text)' }}>Open rewards store →</Link>
                                    </>
                                )}
                            </div>
                        )}
                        <Link href="/dashboard" className="tap-target" style={{ color: 'var(--app-text)', textDecoration: 'none', fontWeight: 600, minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                            ← Back to dashboard
                        </Link>
                    </div>
                </div>
            </main>
        );
    }

    const currentQ = questions[currentIdx];
    const counts = {
        not_visited: Object.values(status).filter((s) => s === 'not_visited').length,
        not_answered: Object.values(status).filter((s) => s === 'not_answered').length,
        answered: Object.values(status).filter((s) => s === 'answered').length,
        review: Object.values(status).filter((s) => s === 'review').length,
        answered_review: Object.values(status).filter((s) => s === 'answered_review').length,
    };

    return (
        <main className="nta-container">
            <Head>
                <title>Mock test in progress | JEE Solver</title>
                <style>{`
                    body { margin: 0; font-family: 'Inter', Arial, sans-serif; background: #f0f0f0; }
                    .nta-container { display: flex; flex-direction: column; height: 100vh; height: 100dvh; }
                    .top-bar { background: #1e3a8a; color: white; padding: 10px 20px; display: flex; justify-content: space-between; align-items: center; }
                    .timer-box { font-size: 1.2rem; font-weight: bold; display: flex; align-items: center; gap: 8px; }
                    .main-content { display: flex; flex: 1; overflow: hidden; }
                    .left-panel { flex: 3; display: flex; flex-direction: column; background: white; color: #000; margin: 10px; border-radius: 4px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
                    .question-header { padding: 15px; border-bottom: 1px solid #ccc; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 6px 12px; font-weight: bold; font-size: 1.1rem; color: #1e3a8a; overflow-wrap: anywhere; }
                    .question-body { padding: 20px; flex: 1; overflow-y: auto; font-size: 1.1rem; color: #222; overflow-wrap: anywhere; min-width: 0; }
                    .option-item span { overflow-wrap: anywhere; min-width: 0; }
                    .options-list { margin-top: 20px; }
                    .option-item { margin-bottom: 8px; min-height: 48px; display: flex; align-items: center; gap: 10px; cursor: pointer; color: #222; padding: 8px; border-radius: 8px; }
                    .option-item:hover { background: #eef2ff; }
                    .option-item input { width: 22px; height: 22px; flex-shrink: 0; }
                    .option-item input { margin-top: 5px; }
                    .bottom-bar { padding: 15px; padding-bottom: calc(15px + env(safe-area-inset-bottom)); border-top: 1px solid #ccc; display: flex; justify-content: space-between; background: #f9f9f9; position: sticky; bottom: 0; z-index: 60; box-shadow: 0 -8px 24px rgba(15,23,42,0.18); } .btn-save { background: #1d4ed8 !important; color: #fff !important; font-weight: 800 !important; min-height: 52px; } .option-item:has(input:checked) { background: #dbeafe; border: 2px solid #1d4ed8; font-weight: 700; }
                    .btn { min-height: 48px; padding: 10px 16px; border: 1px solid #ccc; border-radius: 4px; cursor: pointer; font-weight: bold; }
                    .btn-save { background: #15803d; color: white; border: none; } /* white 5.02:1 */
                    .btn-clear { background: white; color: #333; }
                    .btn-review { background: #a16207; color: white; border: none; } /* white AA */
                    .right-panel { flex: 1; background: white; color: #000; margin: 10px 10px 10px 0; border-radius: 4px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); display: flex; flex-direction: column; }
                    .profile-section { padding: 10px; text-align: center; border-bottom: 1px solid #ccc; color: #333; }
                    .status-legend { padding: 10px; display: grid; grid-template-columns: 1fr 1fr; gap: 10px; font-size: 0.85rem; border-bottom: 1px solid #ccc; color: #444; }
                    .legend-item { display: flex; align-items: center; gap: 5px; }
                    .badge { width: 30px; height: 30px; display: flex; justify-content: center; align-items: center; border-radius: 4px; color: white; font-weight: bold; }
                    .b-not_visited { background: #e2e8f0; color: #333; }
                    .b-not_answered { background: #b91c1c; color: #fff; border-radius: 50% 50% 0 0; }
                    .b-answered { background: #15803d; color: #fff; border-radius: 50% 50% 0 0; clip-path: polygon(50% 0%, 100% 50%, 100% 100%, 0 100%, 0 50%); }
                    .b-review { background: #7e22ce; color: #fff; border-radius: 50%; }
                    .b-answered_review { background: #7e22ce; color: #fff; border-radius: 50%; position: relative; }
                    .b-answered_review::after { content: '✓'; position: absolute; bottom: -5px; right: -5px; background: #15803d; border-radius: 50%; width: 16px; height: 15px; font-size: 12px; display: flex; align-items: center; justify-content: center; }
                    .palette-section { padding: 15px; overflow-y: auto; flex: 1; }
                    .palette-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; }
                    .palette-btn { width: 44px; height: 44px; border: none; cursor: pointer; font-weight: bold; display: flex; justify-content: center; align-items: center; }
                    .submit-section { padding: 15px; border-top: 1px solid #ccc; text-align: center; position: sticky; bottom: 0; background: white; }
                    .btn-submit { min-height: 52px; background: #2563eb; color: white; width: 100%; padding: 10px; border: none; border-radius: 4px; font-weight: bold; cursor: pointer; font-size: 1.1rem; }
                    /* Responsive Layout */
                    @media (max-width: 1024px) {
                        .main-content { flex-direction: column; overflow-y: auto; }
                        .left-panel { flex: none; min-height: 60vh; margin-bottom: 0; }
                        .right-panel { flex: none; margin: 10px; }
                        .palette-grid { grid-template-columns: repeat(10, 1fr); }
                        .bottom-bar { flex-wrap: wrap; gap: 10px; }
                        .bottom-bar > div { width: 100%; display: flex; flex-wrap: wrap; gap: 5px; }
                        .bottom-bar .btn { flex: 1 1 calc(33.333% - 7px); min-width: 0; text-align: center; font-size: 0.85rem; padding: 10px 5px; white-space: normal; overflow-wrap: anywhere; }
                        .palette-btn { width: 100%; height: auto; aspect-ratio: 1 / 1; min-height: 44px; }
                        .bottom-bar > button { width: 100%; margin-top: 10px; }
                    }
                    @media (max-width: 600px) {
                        .palette-grid { grid-template-columns: repeat(6, 1fr); gap: 8px; }
                        .palette-btn { width: 100%; height: auto; aspect-ratio: 1 / 1; }
                        .question-body { padding: 16px; }
                        .bottom-bar { padding: 12px; }
                        .top-bar h2 { font-size: 1.1rem; }
                        .timer-box { font-size: 1rem; }
                        .status-legend { grid-template-columns: 1fr; }
                    }
                `}</style>
            </Head>

            <div className="top-bar" style={{ flexWrap: 'wrap', gap: 10 }}>
                <h1 style={{ fontSize: '1.25rem', margin: 0 }}>Mock test ({questions.length} questions)</h1>
                <div className="timer-box" role="timer" aria-label={`Time remaining ${formatTime(timeLeft)}`}
                    style={timeLeft <= 300 ? { color: '#FCA5A5' } : undefined}>
                    <Clock size={24} aria-hidden="true" />
                    <span>{formatTime(timeLeft)}{timeLeft <= 300 && timeLeft > 0 ? ' — under 5 minutes left' : ''}</span>
                </div>
                <button type="button" ref={leaveBtnRef} onClick={() => setConfirmingLeave(true)}
                    style={{ minHeight: 48, padding: '10px 18px', borderRadius: 8, border: '1px solid var(--app-border)', background: 'transparent', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                    Leave test
                </button>
            </div>
            <span role="status" className="sr-only">
                {timeLeft <= 60 && timeLeft > 0 ? 'Less than 1 minute left. The test will submit automatically.' : timeLeft <= 300 && timeLeft > 240 ? 'About 5 minutes left.' : ''}
            </span>
            {confirmingLeave && (
                <div role="alertdialog" aria-labelledby="mock-leave-title" aria-describedby="mock-leave-desc"
                    style={{ background: '#fffbeb', color: '#78350f', padding: '14px 20px', fontWeight: 600 }}>
                    <p id="mock-leave-title" style={{ margin: '0 0 6px', fontWeight: 800 }}>Leave this mock test?</p>
                    <p id="mock-leave-desc" style={{ margin: '0 0 12px' }}>
                        Your answers are saved on this device, so you can resume from this page.
                        The timer keeps running while you are away, and the test auto-submits when it ends.
                    </p>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <button type="button" autoFocus onClick={closeLeave}
                            style={{ minHeight: 48, padding: '12px 18px', borderRadius: 8, border: 'none', background: '#1e3a8a', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                            Stay in test
                        </button>
                        <button type="button" onClick={() => router.push('/dashboard')}
                            style={{ minHeight: 48, padding: '12px 18px', borderRadius: 8, border: '1px solid #92400e', background: 'transparent', color: '#78350f', fontWeight: 700, cursor: 'pointer' }}>
                            Leave to dashboard
                        </button>
                    </div>
                </div>
            )}

            {resumed && (
                <div role="status" style={{ background: '#fffbeb', color: '#92400e', padding: '12px 20px', fontWeight: 600, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span>Resumed your in-progress mock test — your saved answers and remaining time are restored.</span>
                    {confirmingDiscard ? (
                        <>
                            <span>Discard this saved attempt and all its answers? This cannot be undone.</span>
                            <button type="button" onClick={discardSavedAttempt} disabled={submitting} style={{ minHeight: 48, padding: '10px 16px', borderRadius: 8, border: 'none', background: '#b91c1c', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                                Yes, discard it
                            </button>
                            <button type="button" autoFocus onClick={() => setConfirmingDiscard(false)} style={{ minHeight: 48, padding: '10px 16px', borderRadius: 8, border: '1px solid #92400e', background: 'transparent', color: '#78350f', fontWeight: 700, cursor: 'pointer' }}>
                                Keep my attempt
                            </button>
                        </>
                    ) : (
                        <button type="button" onClick={() => setConfirmingDiscard(true)} disabled={submitting} style={{ minHeight: 48, padding: '10px 16px', borderRadius: 8, border: '1px solid #92400e', background: 'transparent', color: '#78350f', fontWeight: 700, cursor: 'pointer' }}>
                            Discard and start over
                        </button>
                    )}
                </div>
            )}
            {submitError && (
                <div role="alert" style={{ background: '#fef2f2', color: '#991b1b', padding: '12px 20px', fontWeight: 600 }}>
                    {submitError}
                </div>
            )}

            <div className="main-content">
                <div className="left-panel">
                    <div className="question-header">
                        <span>Question {currentIdx + 1} of {questions.length}</span>
                        <span>{currentQ?.subject || 'Subject'}{currentQ?.topic ? ` · ${currentQ.topic}` : ''} · Checked after submit — full solution review right after</span>
                    </div>
                    <div className="question-body">
                        <fieldset style={{ border: 'none', margin: 0, padding: 0 }}>
                            <legend style={{ whiteSpace: 'pre-wrap', marginBottom: '20px', fontWeight: 600 }}>
                                <span ref={questionHeadingRef} tabIndex={-1} style={{ display: 'block' }}>
                                    {currentQ?.question}
                                </span>
                            </legend>
                            <div className="options-list">
                                {currentQ?.options?.map((opt, i) => (
                                    <label key={i} className="option-item">
                                        <input
                                            type="radio"
                                            name="option"
                                            checked={answers[currentIdx] === i}
                                            onChange={() => handleOptionSelect(i)}
                                        />
                                        <span><strong>{'ABCD'[i] || i + 1}.</strong> {opt}</span>
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                    </div>
                    <div className="bottom-bar">
                        <div style={{ display: 'flex', gap: '10px' }}>
                            {currentIdx === questions.length - 1 ? (
                                <button type="button" className="btn btn-save" onClick={() => { handleSaveAndNext(); submitBtnRef.current?.focus(); submitBtnRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }}>
                                    Save &amp; review before submit
                                </button>
                            ) : (
                                <button type="button" className="btn btn-save" onClick={handleSaveAndNext}>Save &amp; next</button>
                            )}
                            <button type="button" className="btn btn-clear" onClick={handleClearResponse}>Clear answer</button>
                            <button type="button" className="btn btn-review" onClick={handleMarkForReviewAndNext}>Mark for review &amp; next</button>
                        </div>
                        {currentIdx < questions.length - 1 && (
                            <button type="button" className="btn btn-clear" onClick={() => navigateTo(currentIdx + 1)}>Skip to next question</button>
                        )}
                    </div>
                </div>

                <div className="right-panel">
                    <div className="profile-section">
                        <h2>Test profile</h2>
                        <p>Total questions: {questions.length}</p>
                        <p>Maximum score: {questions.length * 4}</p>
                    </div>
                    <div className="status-legend">
                        <div className="legend-item"><div className="badge b-not_visited">{counts.not_visited}</div> Not visited</div>
                        <div className="legend-item"><div className="badge b-not_answered">{counts.not_answered}</div> Not answered</div>
                        <div className="legend-item"><div className="badge b-answered">{counts.answered}</div> Answered</div>
                        <div className="legend-item"><div className="badge b-review">{counts.review}</div> Marked for review</div>
                        <div className="legend-item" style={{ gridColumn: '1 / -1' }}><div className="badge b-answered_review">{counts.answered_review}</div> Answered &amp; Marked for review</div>
                    </div>
                    <div className="palette-section">
                        <h2>Question palette</h2>
                        <div className="palette-grid">
                            {questions.map((_, i) => (
                                <button type="button"
                                    key={i}
                                    className={`palette-btn b-${status[i]}`}
                                    onClick={() => navigateTo(i)}
                                    aria-label={`Go to question ${i + 1}, ${(status[i] || 'not visited').replace(/_/g, ' ')}`}
                                    aria-current={currentIdx === i ? 'true' : undefined}
                                    style={{ border: currentIdx === i ? '2px solid black' : 'none' }}
                                >
                                    {i + 1}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="submit-section">
                        <button type="button" ref={submitBtnRef} className="btn-submit" aria-busy={submitting} onClick={() => confirmingSubmit ? submitTest() : setConfirmingSubmit(true)} disabled={submitting}>
                            {submitting ? 'Submitting…' : confirmingSubmit ? `Confirm submit — ${Object.keys(answers).length} of ${questions.length} answered, ${questions.length - Object.keys(answers).length} blank` : 'Submit test'}
                        </button>
                        {confirmingSubmit && !submitting && (
                            <button type="button" onClick={() => setConfirmingSubmit(false)}
                                style={{ width: '100%', minHeight: 48, marginTop: 8, padding: '10px', borderRadius: 4, border: '1px solid #999', background: 'white', color: '#222', fontWeight: 700, cursor: 'pointer' }}>
                                Keep answering
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </main>
    );
};

export default MockTestPage;
