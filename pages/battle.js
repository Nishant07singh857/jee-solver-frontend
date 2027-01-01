import React, { useState, useEffect, useRef, useCallback } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { auth, db, isFirebaseInitialized } from '../lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { Swords, Clock, CheckCircle, Zap } from 'lucide-react';
import { gsap } from 'gsap';
import { apiPost } from '../lib/apiAuth';
import { API_BASE_URL } from '../lib/config';
import { displayInitial } from '../lib/uiLogic';
import { apiErrorMessage } from '../lib/backendError';
import PageHeader from '../components/PageHeader';

// Server-scored 1v1 battle (P3). The server matchmakes, picks the
// questions (answer key never reaches the client -- no local question
// JSON is imported here), scores every answer against its own
// deadline, decides the winner and awards coins exactly once.
// This page only renders the public battle document (read-only
// realtime sync) and sends answer indexes to the backend.
// There is no bot and no rating system: matchmaking waits for a real
// player, and the waiting room expires server-side after 60 seconds.

const QUESTION_SECONDS = 30;

const BattlePage = () => {
    const router = useRouter();
    const [user, setUser] = useState(null);
    const [battleId, setBattleId] = useState(null);
    const [battleData, setBattleData] = useState(null);
    const [status, setStatus] = useState('finding'); // finding, waiting, playing, finished, cancelled
    const [error, setError] = useState(() => (!isFirebaseInitialized || !auth || !db)
        ? 'Sign-in is unavailable on this deployment (Firebase is not configured), so battles cannot start.'
        : '');
    const [selected, setSelected] = useState({ index: null, option: null });
    const [nowMs, setNowMs] = useState(() => Date.now());
    const [waitingSince, setWaitingSince] = useState(null);
    const [matchmaking, setMatchmaking] = useState(false);
    // Error banner ka action error ki kism par hai: advance fail
    // par Try again (advance dobara), sync fail par Reconnect.
    const [errorKind, setErrorKind] = useState(null);
    const errorKindRef = useRef(null);
    const [syncNonce, setSyncNonce] = useState(0);
    const [timerAnnouncement, setTimerAnnouncement] = useState('');
    const timerAnnouncedForRef = useRef(null);
    const [focusedOption, setFocusedOption] = useState({ question: null, option: 0 });
    const optionButtonRefs = useRef([]);
    const setBattleError = useCallback((message, kind = null) => {
        errorKindRef.current = kind;
        setErrorKind(kind);
        setError(message);
    }, []);

    const battleIdRef = useRef(null);
    const statusRef = useRef('finding');
    const matchmakeStartedRef = useRef(false);
    const advanceForRef = useRef(null);
    const matchmakingRef = useRef(false);
    const exitingRef = useRef(false);
    const [exiting, setExiting] = useState(false);
    const [confirmingLeave, setConfirmingLeave] = useState(false);
    const questionHeadingRef = useRef(null);
    const prevQuestionIndexRef = useRef(null);
    useEffect(() => {
        const idx = battleData?.currentQuestionIndex;
        if (status === 'playing' && idx !== undefined && prevQuestionIndexRef.current !== null && prevQuestionIndexRef.current !== idx) {
            questionHeadingRef.current?.focus();
        }
        if (idx !== undefined) prevQuestionIndexRef.current = idx;
    }, [battleData?.currentQuestionIndex, status]);
    const rematchForRef = useRef(null);

    const applyBattle = useCallback((data) => {
        if (!data) return;
        setBattleData(data);
        if (data.status) {
            setStatus(data.status);
            statusRef.current = data.status;
        }
        if (data.status === 'waiting') {
            setWaitingSince((prev) => prev || Date.now());
        }
    }, []);

    const matchmake = useCallback(async () => {
        if (matchmakingRef.current) return; // double-submit guard
        matchmakingRef.current = true;
        setMatchmaking(true);
        setBattleError('');
        try {
            const res = await apiPost(`${API_BASE_URL}/users/battle/matchmake`, {});
            const data = res.data;
            battleIdRef.current = data.battleId;
            setBattleId(data.battleId);
            rematchForRef.current = null;
            applyBattle(data);
        } catch (err) {
            console.error('Matchmaking failed', err);
            setBattleError('Could not start matchmaking. Check your connection and try again.');
            setStatus('finding');
            statusRef.current = 'finding';
            matchmakeStartedRef.current = false;
        } finally {
            matchmakingRef.current = false;
            setMatchmaking(false);
        }
    }, [applyBattle, setBattleError]);

    // Auth + first matchmake (once; the server call is refresh-safe).
    useEffect(() => {
        if (!isFirebaseInitialized || !auth || !db) return undefined;
        const unsubscribe = auth.onAuthStateChanged((currentUser) => {
            if (!currentUser) {
                const next = encodeURIComponent(router.asPath || '/battle');
                router.replace(`/login?next=${next}`);
                return;
            }
            setUser(currentUser);
            if (!matchmakeStartedRef.current) {
                matchmakeStartedRef.current = true;
                matchmake();
            }
        });
        return unsubscribe;
    }, [matchmake, router]);

    // Realtime read-only sync of the public battle document. All
    // writes happen on the server; firestore.rules deny client writes.
    useEffect(() => {
        if (!battleId || !db) return undefined;
        const unsubscribe = onSnapshot(
            doc(db, 'battles', battleId),
            (snap) => {
                if (snap.exists()) {
                    applyBattle(snap.data());
                    // Reconnect safal: sync error banner hatao.
                    if (errorKindRef.current === 'sync') setBattleError('');
                }
            },
            (err) => {
                console.error('Battle sync failed', err);
                setBattleError('Live sync interrupted. Your answers are still scored by the server.', 'sync');
            }
        );
        return unsubscribe;
    }, [battleId, applyBattle, syncNonce, setBattleError]);

    // Clock for the countdown / waiting elapsed display. The server
    // deadline is authoritative; this only renders time remaining.
    useEffect(() => {
        if (status !== 'playing' && status !== 'waiting') return undefined;
        const interval = setInterval(() => setNowMs(Date.now()), 250);
        return () => clearInterval(interval);
    }, [status]);

    const deadlineMs = battleData?.questionDeadlineEpoch
        ? battleData.questionDeadlineEpoch * 1000
        : null;
    const timer = deadlineMs
        ? Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000))
        : QUESTION_SECONDS;
    const currentIndex = battleData?.currentQuestionIndex ?? 0;
    const selectedOption = selected.index === currentIndex ? selected.option : null;
    const isPlayer1 = battleData && user && battleData.player1?.uid === user.uid;
    const myPlayer = battleData ? (isPlayer1 ? battleData.player1 : battleData.player2) : null;
    const bothAnswered = Boolean(
        battleData?.player1?.answered && battleData?.player2?.answered
    );

    // Timer har second screen reader ko nahi sunata (role=status
    // gaya): sirf aakhri 5 second par, har sawal ke liye ek baar,
    // sr-only announce hota hai.
    useEffect(() => {
        if (status !== 'playing') return;
        const key = `${battleIdRef.current}:${currentIndex}`;
        if (timer > 5 && timerAnnouncedForRef.current !== key) {
            setTimerAnnouncement('');
        }
        if (timer <= 5 && timer > 0 && timerAnnouncedForRef.current !== key) {
            timerAnnouncedForRef.current = key;
            setTimerAnnouncement(`Only ${timer} second${timer === 1 ? '' : 's'} left for this question.`);
        }
    }, [status, timer, currentIndex]);

    // Roving tabindex: naya sawal pehle (ya chune hue) option se
    // shuru — derived hai, effect se reset nahi hota.
    const focusedOptionIndex = focusedOption.question === currentIndex
        ? focusedOption.option
        : (selectedOption ?? 0);
    const setFocusedOptionIndex = (option) => {
        setFocusedOption({ question: currentIndex, option });
    };

    const advanceRetryRef = useRef(0);
    const advanceRef = useRef(null);
    const advance = useCallback(async () => {
        const id = battleIdRef.current;
        if (!id) return;
        try {
            const res = await apiPost(`${API_BASE_URL}/users/battle/${id}/advance`, {});
            advanceRetryRef.current = 0;
            if (errorKindRef.current === 'advance') setBattleError('');
            applyBattle(res.data);
        } catch (err) {
            console.error('Battle advance failed', err);
            // Flows audit: advanceForRef pehle set ho jaata tha, isliye
            // network fail par us sawal ke liye retry kabhi nahi hota
            // tha aur battle atak sakta tha. Ab key saaf karke
            // backoff ke saath dobara koshish hoti hai (server
            // advance idempotent hai).
            advanceForRef.current = null;
            if (advanceRetryRef.current < 5) {
                advanceRetryRef.current += 1;
                const delay = Math.min(1000 * 2 ** advanceRetryRef.current, 10000);
                setTimeout(() => {
                    if (battleIdRef.current === id && statusRef.current === 'playing') {
                        if (advanceRef.current) advanceRef.current();
                    }
                }, delay);
            } else {
                setBattleError('Connection problem — the battle could not move to the next question. Check your connection; your answers are scored by the server.', 'advance');
            }
        }
    }, [applyBattle, setBattleError]);
    useEffect(() => { advanceRef.current = advance; }, [advance]);

    // Banner ke action: advance fail par advance dobara (auto-retry
    // ki ginati reset karke), sync fail par listener dobara lagao.
    const retryAdvance = () => {
        advanceRetryRef.current = 0;
        advanceForRef.current = null;
        setBattleError('');
        advance();
    };
    const reconnectSync = () => {
        setBattleError('');
        setSyncNonce((nonce) => nonce + 1);
    };

    // Ask the server to move on when the deadline passes or both
    // answers are locked and the reveal window has elapsed. The
    // server decides whether it is actually due; this is idempotent.
    useEffect(() => {
        if (status !== 'playing' || !battleData) return;
        const revealDue = bothAnswered
            && battleData.bothAnsweredAtEpoch
            && nowMs >= battleData.bothAnsweredAtEpoch * 1000 + 2000;
        const deadlineDue = deadlineMs && nowMs >= deadlineMs;
        if (!revealDue && !deadlineDue) return;
        const key = `${battleIdRef.current}:${currentIndex}`;
        if (advanceForRef.current === key) return;
        advanceForRef.current = key;
        advance();
    }, [status, battleData, bothAnswered, deadlineMs, nowMs, currentIndex, advance]);

    // Waiting room expired with no opponent: re-queue honestly.
    // No bot is substituted.
    useEffect(() => {
        if (status !== 'waiting' || !battleData?.waitingExpiresAtEpoch) return;
        if (nowMs < battleData.waitingExpiresAtEpoch * 1000) return;
        if (rematchForRef.current === battleIdRef.current) return;
        rematchForRef.current = battleIdRef.current;
        setWaitingSince(Date.now());
        matchmake();
    }, [status, battleData, nowMs, matchmake]);

    const handleAnswer = async (optionIndex) => {
        if (!user || !battleData || status !== 'playing') return;
        if (myPlayer?.answered || selectedOption !== null || timer <= 0) return;
        setSelected({ index: currentIndex, option: optionIndex });
        setBattleError('');
        try {
            const res = await apiPost(
                `${API_BASE_URL}/users/battle/${battleIdRef.current}/answer`,
                { questionIndex: currentIndex, selectedIndex: optionIndex }
            );
            // Pehle lock par server points/isCorrect null bhejta hai
            // (reveal tak chhupa); UI woh fields padhta hi nahi —
            // score sirf battle state se, reveal ke baad badhta hai.
            if (res.data.battle) applyBattle(res.data.battle);
        } catch (err) {
            if (err?.response?.status === 410) {
                setBattleError('Time was up on the server, so that answer did not count.');
                advanceForRef.current = null;
                advance();
            } else {
                setSelected({ index: null, option: null });
                setBattleError(apiErrorMessage(err, 'Could not record your answer. Please try again.'));
            }
        }
    };

    // Naya sawal aane par animation.
    useEffect(() => {
        if (battleData?.currentQuestionIndex !== undefined && status === 'playing' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches && document.querySelector('.question-card')) {
            gsap.fromTo('.question-card',
                { opacity: 0, x: 50 },
                { opacity: 1, x: 0, duration: 0.5, ease: 'power3.out' }
            );
        }
    }, [battleData?.currentQuestionIndex, status]);

    // Radio options: arrow-key se focus ghumta hai (roving
    // tabindex), par jawab lock nahi hota — lock sirf Enter/Space
    // ya tap se, kyunki ek tap hi final hai.
    const onOptionsKeyDown = (event) => {
        const count = battleData?.questions?.[currentIndex]?.options?.length || 0;
        if (count === 0) return;
        let next = null;
        if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
            next = (focusedOptionIndex + 1) % count;
        } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
            next = (focusedOptionIndex - 1 + count) % count;
        } else if (event.key === 'Home') {
            next = 0;
        } else if (event.key === 'End') {
            next = count - 1;
        }
        if (next === null) return;
        event.preventDefault();
        setFocusedOptionIndex(next);
        optionButtonRefs.current[next]?.focus();
    };

    const exitBattle = async () => {
        // Playing battle chhodna forfeit hai — galti se tap par
        // pehle confirm karo.
        if (statusRef.current === 'playing' && !confirmingLeave) {
            setConfirmingLeave(true);
            return;
        }
        if (exitingRef.current) return;
        exitingRef.current = true;
        setExiting(true);
        const id = battleIdRef.current;
        if (id && (statusRef.current === 'waiting' || statusRef.current === 'playing')) {
            try {
                await apiPost(`${API_BASE_URL}/users/battle/${id}/leave`, {});
            } catch (err) {
                console.error('Leave battle failed', err);
            }
        }
        router.push('/dashboard');
    };

    const rematch = () => {
        setSelected({ index: null, option: null });
        setConfirmingLeave(false);
        setBattleData(null);
        setStatus('finding');
        statusRef.current = 'finding';
        setWaitingSince(Date.now());
        matchmake();
    };

    const waitingSeconds = waitingSince
        ? Math.max(0, Math.floor((nowMs - waitingSince) / 1000))
        : 0;
    const coinsEarned = battleData?.coinsAwarded && user
        ? battleData.coinsAwarded[user.uid] || 0
        : 0;
    const winnerName = battleData?.winnerUid
        ? (battleData.winnerUid === battleData.player1?.uid
            ? battleData.player1?.name
            : battleData.player2?.name)
        : null;

    return (
        <main className="battle-container">
            <Head>
                <title>1v1 Quiz Battle | JEE Solver</title>
                <style>{`
                    body { margin: 0; background: var(--app-bg-image), var(--app-bg); color: var(--app-ink); font-family: 'Inter', sans-serif; overflow-x: hidden; }
                    .battle-container { min-height: 100vh; max-width: var(--app-container-narrow); margin: 0 auto; padding: 24px 20px 48px; }
                    
                    .finding-screen { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 70vh; min-height: 70dvh; padding: 24px 0; box-sizing: border-box; }
                    .radar { width: 96px; height: 96px; border-radius: 50%; border: 2px solid var(--app-border); background: var(--app-card); display: flex; align-items: center; justify-content: center; box-shadow: var(--app-shadow); } }
                    
                    .vs-board { display: flex; justify-content: space-between; align-items: center; margin: 24px auto; background: var(--app-card); padding: 20px; border-radius: 20px; border: 1px solid var(--app-border); box-shadow: var(--app-shadow); }
                    .player-card { text-align: center; width: 30%; }
                    .p-avatar { color: #FFFFFF; width: 80px; height: 80px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 2rem; font-weight: bold; margin-bottom: 10px; }
                    .p1-av { background: var(--app-blue); }
                    .p2-av { background: #B91C1C; }
                    .score { font-size: 2.5rem; font-weight: 800; margin-top: 10px; }
                    .score.p1 { color: var(--app-blue-text); }
                    .score.p2 { color: var(--app-alert); }
                    .vs-text { font-size: 1.5rem; font-weight: 800; color: var(--app-muted); }
                    
                    .game-area { max-width: 800px; margin: 0 auto; }
                    .timer-bar { height: 10px; background: #334155; border-radius: 5px; overflow: hidden; margin-bottom: 20px; }
                    .timer-fill { height: 100%; background: var(--app-blue); transition: width 1s linear; }
                    
                    .question-card { background: var(--app-card); padding: 28px; border-radius: 20px; border: 1px solid var(--app-border); box-shadow: var(--app-shadow); margin-bottom: 20px; }
                    .q-header { display: flex; justify-content: space-between; margin-bottom: 20px; color: var(--app-muted); font-weight: 600; }
                    .q-text { font-size: 1.2rem; line-height: 1.6; margin-bottom: 30px; }
                    .options-grid { display: grid; gap: 15px; }
                    .option-btn { min-height: 56px; background: var(--app-card); border: 1px solid var(--app-border); padding: 15px 20px; border-radius: 12px; color: var(--app-ink); font-size: 1.1rem; cursor: pointer; text-align: left; transition: all 0.2s; }
                    .option-btn:hover:not(:disabled) { background: rgba(37, 99, 235,0.2); border-color: #2563EB; }
                    .option-btn.selected { background: rgba(37, 99, 235,0.4); border-color: #2563EB; }
                    .option-btn.correct { background: rgba(34,197,94,0.3); border-color: #22c55e; }
                    .option-btn.wrong { background: rgba(239,68,68,0.3); border-color: #ef4444; }
                    
                    .finished-screen { text-align: center; margin-top: 50px; }
                    .winner-text { font-size: clamp(28px, 3.4vw, 38px); overflow-wrap: anywhere; font-weight: 800; letter-spacing: -0.02em; margin: 20px 0; color: var(--app-ink); }
                    .btn-primary { min-height: 48px; background: var(--app-blue); color: white; border: none; padding: 12px 30px; font-size: 1.05rem; font-weight: 700; border-radius: 999px; cursor: pointer; margin-top: 30px; }
                    .btn-primary:hover:not(:disabled) { background: var(--app-blue-hover); }
                    .btn-primary:disabled { opacity: 1; cursor: wait; }
                    .btn-primary { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
                    .q-text, .option-btn { overflow-wrap: anywhere; }
                    .player-card h2 { overflow-wrap: anywhere; }
                    @media (max-width: 640px) {
                        .battle-container { padding: 12px; }
                        .vs-board { gap: 8px; padding: 16px 10px; margin: 24px auto; }
                        .player-card { flex: 1 1 0; width: auto; min-width: 0; }
                        .p-avatar { width: 64px; height: 64px; font-size: 1.6rem; }
                        .vs-text { flex-shrink: 0; }
                        .score { font-size: 2rem; }
                        .question-card { padding: 20px 16px; }
                        .q-header { flex-wrap: wrap; gap: 6px 12px; }
                        .btn-primary { padding: 15px 20px; font-size: 1.05rem; }
                    }
                `}</style>
            </Head>

            <PageHeader
                title="1v1 battle"
                subtitle="Answer faster than your opponent. Each answer locks once you tap it."
                onBack={exitBattle}
                backDisabled={exiting}
                backLabel={exiting ? 'Leaving…'
                    : status === 'playing'
                        ? (confirmingLeave ? 'Forfeit this battle? Tap again to leave' : '← Leave battle (forfeit)')
                        : (status === 'finding' || status === 'waiting') ? '← Cancel search'
                        : '← Dashboard'}
            />

            {error && (
                <div role="alert" style={{ maxWidth: '800px', margin: '20px auto 0', background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.5)', borderRadius: '12px', padding: '12px 16px', color: 'var(--app-alert)' }}>
                    {error}
                    {errorKind === 'advance' && (
                        <button type="button" onClick={retryAdvance} style={{ display: 'block', minHeight: 44, marginTop: 10, padding: '10px 20px', borderRadius: 999, border: 'none', background: '#b91c1c', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                            Try again
                        </button>
                    )}
                    {errorKind === 'sync' && (
                        <button type="button" onClick={reconnectSync} style={{ display: 'block', minHeight: 44, marginTop: 10, padding: '10px 20px', borderRadius: 999, border: 'none', background: '#b91c1c', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                            Reconnect
                        </button>
                    )}
                </div>
            )}

            {(status === 'finding' || status === 'waiting') && (!error || battleData) && (
                <div className="finding-screen" role="status" aria-live="polite">
                    <div aria-hidden="true" className="radar">
                        <Swords size={40} color="var(--app-blue-text)" />
                    </div>
                    <h2 style={{ marginTop: '30px', color: 'var(--app-blue-text)' }}>Searching for an opponent…</h2>
                    <p style={{ color: 'var(--app-text)', maxWidth: '520px', textAlign: 'center', lineHeight: 1.7 }}>
                        You will be matched with the next real player who joins.
                        There is no bot opponent and no rating system yet, so the
                        wait depends on another student being online — it can take
                        a while at quiet hours.
                        {status === 'waiting' && ` Waiting ${waitingSeconds} second${waitingSeconds === 1 ? '' : 's'} so far; your room refreshes automatically and re-queues if it expires.`}
                    </p>
                    <p style={{ color: 'var(--app-muted)', maxWidth: '520px', textAlign: 'center' }}>
                        How it works: each question gives you {QUESTION_SECONDS} seconds.
                        Tap an answer once and it locks — it cannot be changed, so read all options first.
                    </p>
                    <button type="button" className="btn-primary" onClick={exitBattle} disabled={exiting}>
                        {exiting ? 'Cancelling…' : 'Cancel search'}
                    </button>
                </div>
            )}
            {(status === 'finding' || status === 'waiting') && error && !battleData && (
                <div className="finding-screen">
                    <h2 style={{ color: 'var(--app-blue-text)' }}>Battle unavailable</h2>
                    <p style={{ color: 'var(--app-muted)', maxWidth: '480px', textAlign: 'center' }}>
                        Matchmaking has not started. Fix the problem above and try again.
                    </p>
                    <button type="button" className="btn-primary" disabled={matchmaking} onClick={() => { matchmakeStartedRef.current = true; matchmake(); }}>
                        {matchmaking ? 'Searching…' : 'Try again'}
                    </button>
                </div>
            )}

            {status === 'cancelled' && (
                <div className="finished-screen">
                    <h2 className="winner-text">Battle cancelled</h2>
                    <p style={{ fontSize: '1.2rem', color: 'var(--app-text)' }}>No opponent joined in time. No coins were awarded or deducted.</p>
                    <button type="button" className="btn-primary" onClick={() => router.push('/dashboard')}>Back to dashboard</button>
                </div>
            )}

            {(status === 'playing' || status === 'finished') && battleData?.player2 && (
                <>
                    <div className="vs-board">
                        <div className="player-card">
                            <div aria-hidden="true" className="p-avatar p1-av">{displayInitial(battleData.player1?.name)}</div>
                            <h2 style={{ overflowWrap: 'anywhere', fontSize: '1.1rem' }}>{battleData.player1.name} {user?.uid === battleData.player1.uid && '(You)'}</h2>
                            <div className="score p1"><span aria-hidden="true">{battleData.player1.score}</span><span className="sr-only">{battleData.player1.name} score {battleData.player1.score}</span></div>
                            {battleData.player1.answered && status === 'playing' && (
                                <p style={{ color: 'var(--app-teal)', fontWeight: 700 }}>
                                    <CheckCircle size={18} aria-hidden="true" style={{ verticalAlign: 'middle' }} /> Answered
                                </p>
                            )}
                        </div>
                        <div aria-hidden="true" className="vs-text">VS</div>
                        <div className="player-card">
                            <div aria-hidden="true" className="p-avatar p2-av">{displayInitial(battleData.player2?.name)}</div>
                            <h2 style={{ overflowWrap: 'anywhere', fontSize: '1.1rem' }}>{battleData.player2.name} {user?.uid === battleData.player2.uid && '(You)'}</h2>
                            <div className="score p2"><span aria-hidden="true">{battleData.player2.score}</span><span className="sr-only">{battleData.player2.name} score {battleData.player2.score}</span></div>
                            {battleData.player2.answered && status === 'playing' && (
                                <p style={{ color: 'var(--app-teal)', fontWeight: 700 }}>
                                    <CheckCircle size={18} aria-hidden="true" style={{ verticalAlign: 'middle' }} /> Answered
                                </p>
                            )}
                        </div>
                    </div>

                    <p role="status" aria-live="polite" className="sr-only">
                        {status === 'playing'
                            ? `Score: you ${myPlayer?.score ?? 0}. ${bothAnswered ? 'Both players have answered.' : myPlayer?.answered ? 'Your answer is locked. Waiting for your opponent.' : (isPlayer1 ? battleData.player2 : battleData.player1)?.answered ? 'Your opponent has answered. Your turn.' : ''}`
                            : ''}
                    </p>

                    {status === 'playing' && (
                        <div className="game-area">
                            <p style={{ textAlign: 'center', fontWeight: 800, fontSize: timer <= 5 ? '1.4rem' : '1.05rem', color: timer <= 5 ? 'var(--app-alert)' : 'var(--app-ink)', margin: '0 0 8px' }}>
                                {timer} second{timer === 1 ? '' : 's'} left{timer <= 5 && timer > 0 ? ' — answer now or it counts as blank' : ''}
                            </p>
                            <p role="status" aria-live="polite" className="sr-only">{timerAnnouncement}</p>
                            <div className="timer-bar" role="timer" aria-label={`${timer} seconds remaining`}>
                                <div className="timer-fill" style={{ width: `${(timer / QUESTION_SECONDS) * 100}%` }}></div>
                            </div>

                            <div className="question-card">
                                <div className="q-header">
                                    <span>Question {currentIndex + 1} of {battleData.questions.length}</span>
                                    <span><Clock size={16} aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: '5px' }} /> {timer}s</span>
                                </div>
                                <h2 ref={questionHeadingRef} tabIndex={-1} className="q-text" style={{ whiteSpace: 'pre-wrap' }}>
                                    {battleData.questions?.[currentIndex]?.question || 'Waiting for the next question…'}
                                </h2>
                                <p style={{ color: 'var(--app-text)', marginTop: '-16px', marginBottom: '20px' }}>
                                    One tap locks your answer — it cannot be changed.
                                </p>

                                <div className="options-grid" role="radiogroup" aria-label="Answer options" onKeyDown={onOptionsKeyDown}>
                                    {(battleData.questions?.[currentIndex]?.options || []).map((opt, i) => {
                                        let btnClass = 'option-btn';
                                        if (selectedOption === i) btnClass += ' selected';
                                        // Correct option is revealed by the server
                                        // only after both answers are locked.
                                        if (bothAnswered && battleData.revealedCorrectIndex !== null && battleData.revealedCorrectIndex !== undefined) {
                                            if (i === battleData.revealedCorrectIndex) btnClass += ' correct';
                                            else if (selectedOption === i) btnClass += ' wrong';
                                        }
                                        return (
                                            <button type="button"
                                                key={i}
                                                ref={(el) => { optionButtonRefs.current[i] = el; }}
                                                tabIndex={i === focusedOptionIndex ? 0 : -1}
                                                onFocus={() => setFocusedOptionIndex(i)}
                                                className={btnClass}
                                                role="radio"
                                                aria-checked={selectedOption === i}
                                                aria-label={`Option ${'ABCD'[i] || i + 1}: ${opt}${bothAnswered && battleData.revealedCorrectIndex === i ? ' (correct answer)' : ''}${bothAnswered && selectedOption === i && battleData.revealedCorrectIndex !== i ? ' (your answer, incorrect)' : ''}`}
                                                onClick={() => handleAnswer(i)}
                                                disabled={Boolean(myPlayer?.answered) || selectedOption !== null || timer <= 0}
                                            >
                                                <strong>{'ABCD'[i] || i + 1}.</strong> {opt}
                                                {bothAnswered && battleData.revealedCorrectIndex === i && <span> ✓ correct</span>}
                                                {bothAnswered && selectedOption === i && battleData.revealedCorrectIndex !== i && <span> ✗ your answer</span>}
                                            </button>
                                        );
                                    })}
                                </div>
                                {myPlayer?.answered && !bothAnswered && (
                                    <p role="status" style={{ color: 'var(--app-text)', marginTop: '16px' }}>Answer locked. Waiting for your opponent to answer…</p>
                                )}
                            </div>
                        </div>
                    )}

                    {status === 'finished' && (
                        <div className="finished-screen">
                            <Zap size={60} color="var(--app-amber-text)" aria-hidden="true" />
                            <h2 className="winner-text">
                                {winnerName ? `${winnerName} wins!` : "It's a tie!"}
                            </h2>
                            {battleData.finishReason === 'forfeit' && (
                                <p style={{ color: 'var(--app-text)' }}>The battle ended because a player left.</p>
                            )}
                            {coinsEarned > 0 && (
                                <p style={{ color: 'var(--app-amber-text)', fontWeight: 700 }}>Bonus: +{coinsEarned} JEE Coins earned.</p>
                            )}
                            <p style={{ fontSize: '1.1rem', color: 'var(--app-text)' }}>Scores and coins were decided by the server. Review the questions below, then rematch or revise your mistakes.</p>
                            {Array.isArray(battleData.questions) && battleData.questions.length > 0 && (
                                <div style={{ maxWidth: 800, margin: '24px auto', textAlign: 'left' }}>
                                    <h3>Questions in this battle</h3>
                                    <ol style={{ lineHeight: 1.8, color: 'var(--app-ink)', paddingLeft: '1.4rem' }}>
                                        {battleData.questions.map((q, i) => (
                                            <li key={i} style={{ marginBottom: 10, whiteSpace: 'pre-wrap' }}>{q.question}</li>
                                        ))}
                                    </ol>
                                    <p style={{ color: 'var(--app-muted)' }}>
                                        Correct answers are revealed question by question during the battle.
                                        Wrong ones are saved to your mistake bank for revision.
                                    </p>
                                </div>
                            )}
                            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', alignItems: 'center' }}>
                                <button type="button" className="btn-primary" onClick={rematch} disabled={matchmaking} aria-busy={matchmaking}>
                                    {matchmaking ? 'Finding opponent…' : 'Rematch — find a new opponent'}
                                </button>
                                <button type="button" onClick={() => router.push('/revision?tab=mistakes')}
                                    style={{ minHeight: 52, marginTop: 30, padding: '14px 24px', borderRadius: 12, border: '1px solid var(--app-border)', background: 'transparent', color: 'var(--app-ink)', fontWeight: 700, cursor: 'pointer' }}>
                                    Revise mistakes
                                </button>
                                <button type="button" onClick={exitBattle} disabled={exiting}
                                    style={{ minHeight: 52, marginTop: 30, padding: '14px 24px', borderRadius: 12, border: 'none', background: 'transparent', color: 'var(--app-blue-text)', fontWeight: 700, cursor: 'pointer' }}>
                                    {exiting ? 'Leaving…' : 'Back to dashboard'}
                                </button>
                            </div>
                        </div>
                    )}
                </>
            )}
        </main>
    );
};

export default BattlePage;
