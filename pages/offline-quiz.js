import React, { useState, useRef, useEffect } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { ArrowLeft, Home, ChevronLeft, ChevronRight, BookOpen, CheckCircle, XCircle, Lightbulb, WifiOff, Shuffle } from 'lucide-react';
import physicsQuestions from '../data/physicsQuestions.json';
import chemistryQuestions from '../data/chemistryQuestions.json';
import mathsQuestions from '../data/mathsQuestions.json';
import { safePercent } from '../lib/uiLogic';
import { apiPost } from '../lib/apiAuth';
import { API_BASE_URL } from '../lib/config';
import { buildOfflineResultPayload, newAttemptId } from '../lib/quizResultRecord';

// Flatten local JSON questions as fallback
const getLocalFallback = () => [physicsQuestions, chemistryQuestions, mathsQuestions]
    .flatMap((bank) => Object.entries(bank || {}).flatMap(([year, qs]) =>
        qs.map((q) => ({ ...q, _source: 'local', _year: year }))));

// Helper to chunk array
const chunkArray = (array, size) => {
    const result = [];
    for (let i = 0; i < array.length; i += size) {
        result.push(array.slice(i, i + size));
    }
    return result;
};

// Helper to shuffle array
const shuffleArray = (array) => {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
};


// Mobile layout (360/390px): inline styles ko media query se
// override karne ke liye class + !important, rang wahi.
const OFFLINE_MOBILE_CSS = `
    .offline-qtext, .offline-opt-text, .offline-explanation { overflow-wrap: anywhere; }
    @media (max-width: 640px) {
        .offline-page { padding: 0.75rem !important; }
        .offline-header { padding: 0.75rem !important; gap: 0.5rem !important; margin-bottom: 1.25rem !important; }
        .offline-title { font-size: 1.15rem !important; min-width: 0; overflow-wrap: anywhere; text-align: center; }
        .offline-card { padding: 1.25rem 1rem !important; }
        .offline-result { padding: 2rem 1.25rem !important; }
        .offline-navbtn { padding: 0.75rem 1rem !important; }
        .offline-backbtn { padding: 8px 10px !important; }
        .offline-subject-card { padding: 1.25rem 0.75rem !important; min-width: 0; }
        .offline-qmeta { flex-wrap: wrap; gap: 8px; }
        .offline-qtext { font-size: 1.1rem !important; }
    }
`;

const OfflineQuizPage = () => {
    const router = useRouter();
    const [step, setStep] = useState('select'); // select | select_sets | quiz | result
    // Sirf bundled local bank (29 sawal, teeno subject). Pehle ye page
    // Firestore `questions` collection padhta tha, lekin rules use
    // server-only rakhte hain (answer key wahan hai) — production mein
    // woh fetch hamesha permission-denied hota tha. Ab koi jhootha
    // fetch nahi: offline matlab asal mein local.
    // Hydration fix: shuffle useState initializer mein tha, isliye
    // server prerender aur client hydration par alag order banta
    // tha (React #425/#418). Bank ab deterministic order mein hai;
    // shuffle sirf user ke Quick/Randomized action par hota hai,
    // aur Set 1 har visit wahi rehta hai.
    const [allQuestions] = useState(() => getLocalFallback());
    const [activeQuestions, setActiveQuestions] = useState([]);
    const [selectedSubject, setSelectedSubject] = useState(null);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [userAnswers, setUserAnswers] = useState({});
    const [showHint, setShowHint] = useState(false);
    const [showExplanation, setShowExplanation] = useState(false);
    const [savedNote, setSavedNote] = useState('');
    // idle | saving | saved | auth (guest) | error
    const [saveState, setSaveState] = useState('idle');
    const [confirmLeave, setConfirmLeave] = useState(false);
    const questionRef = useRef(null);
    useEffect(() => {
        if (step === 'quiz' && questionRef.current) questionRef.current.focus({ preventScroll: true });
    }, [currentIndex, step]);

    // ── Start Quiz ────────────────────────────────────────────────────────
    const startQuiz = (selectedQs) => {
        attemptIdRef.current = null;
        setSavedNote('');
        setSaveState('idle');
        setActiveQuestions(selectedQs);
        setCurrentIndex(0);
        setUserAnswers({});
        setShowHint(false);
        setShowExplanation(false);
        setConfirmLeave(false);
        setStep('quiz');
    };

    const handleAnswer = (option) => {
        const q = activeQuestions[currentIndex];
        if (userAnswers[q.id]) return;
        const isCorrect = option === q.correctAnswer;
        setUserAnswers(prev => ({ ...prev, [q.id]: { selected: option, isCorrect } }));
        setShowExplanation(true);
        setShowHint(false);
    };

    // History server likhta hai: client quizResults create kar hi
    // nahi sakta (rules forge-proof deny). Online ho toh bank ids
    // + indexes /questions/offline-result jaate hain, server apne
    // bank se re-score karke record likhta hai. Asal offline ho
    // toh imaandaar note — jhootha "saved" kabhi nahi.
    const attemptIdRef = React.useRef(null);
    const saveResult = async () => {
        if (saveState === 'saving' || saveState === 'saved') return;
        setSaveState('saving');
        try {
            if (!attemptIdRef.current) attemptIdRef.current = newAttemptId();
            const answersByKey = {};
            activeQuestions.forEach((q) => {
                const mine = userAnswers[q.id];
                if (mine) {
                    answersByKey[q.id] = {
                        selectedIndex: q.options.indexOf(mine.selected),
                    };
                }
            });
            const payload = buildOfflineResultPayload({
                attemptId: attemptIdRef.current,
                questions: activeQuestions,
                answersByKey,
                keyOf: (q) => q.id,
                timeSpentSeconds: 0,
            });
            // redirectOnAuthRequired: false — ye page public hai.
            // Guest Finish dabaye toh pehle hard redirect /login
            // par le jaata tha aur result gayab ho jaata tha (F1b).
            // Ab result screen rehti hai, neeche imaandaar login
            // ka option milta hai.
            await apiPost(
                `${API_BASE_URL}/questions/offline-result`,
                payload,
                {},
                { redirectOnAuthRequired: false }
            );
            setSaveState('saved');
            setSavedNote('Saved to your quiz history.');
        } catch (err) {
            console.error('Offline result save failed:', err);
            if (err.code === 'AUTH_REQUIRED') {
                setSaveState('auth');
                setSavedNote('This result is not saved yet — log in to save it to your history. Your score above is final either way.');
            } else {
                setSaveState('error');
                setSavedNote('Could not save this result to your history (you may be offline). Your score above is final either way.');
            }
        }
    };

    const goNext = () => {
        if (currentIndex < activeQuestions.length - 1) {
            setCurrentIndex(p => p + 1);
            setShowHint(false);
            setShowExplanation(!!userAnswers[activeQuestions[currentIndex + 1]?.id]);
        } else {
            setStep('result');
            saveResult();
        }
    };

    const goPrev = () => {
        if (currentIndex > 0) {
            const prevQ = activeQuestions[currentIndex - 1];
            setCurrentIndex(p => p - 1);
            setShowHint(false);
            setShowExplanation(!!userAnswers[prevQ?.id]);
        }
    };

    const getScore = () => Object.values(userAnswers).filter(a => a.isCorrect).length;

    // ── GROUP questions by subject ─────────────────────────────────────────
    const grouped = allQuestions.reduce((acc, q) => {
        const key = q.subject || 'General';
        if (!acc[key]) acc[key] = [];
        acc[key].push(q);
        return acc;
    }, {});

    // ─────────────────────────────────────────────────────────────────────
    // SELECT SUBJECT SCREEN
    // ─────────────────────────────────────────────────────────────────────
    if (step === 'select') {
        return (
            <main className="offline-page" style={S.page}>
                <Head><title>Offline Quiz | JEE Solver</title></Head>
                <div className="offline-header" style={S.header}>
                    <button type="button" className="offline-backbtn" style={S.backBtn} onClick={() => router.push('/practice')}>
                        <ArrowLeft size={18} /> Back
                    </button>
                    <h1 className="offline-title" style={S.pageTitle}><span aria-hidden="true">📚</span> Offline question bank</h1>
                    <button type="button" aria-label="Go to dashboard" style={S.homeBtn} onClick={() => router.push('/dashboard')}>
                        <Home size={18} />
                    </button>
                </div>

                <div style={S.selectWrap}>
                    <div style={S.sourceBadge}>
                        <WifiOff size={14} /> Bundled offline bank • {allQuestions.length} questions (Physics, Chemistry, Maths)
                    </div>
                    <p style={S.subtitle}>Select a subject to choose a quiz set. Quick mixed and randomised sets shuffle the questions to keep it fresh.</p>
                    <p style={{ color: 'var(--app-text)', fontSize: '0.95rem', lineHeight: 1.6, maxWidth: 560, margin: '0 auto 1.5rem' }}>
                        How it works: each answer is checked immediately and locks once chosen,
                        so pick carefully. If you are not signed in, you can still play —
                        you will be asked to log in at the end only if you want the result saved.
                    </p>

                    <div style={S.cardsGrid}>
                        <button type="button" className="offline-subject-card" style={{ ...S.subjectCard, borderColor: 'rgba(37, 99, 235,0.4)', background: 'rgba(37, 99, 235,0.1)' }}
                            onClick={() => startQuiz(shuffleArray(allQuestions).slice(0, 15))}>
                            <div style={S.cardIcon} aria-hidden="true">🔀</div>
                            <div style={S.cardTitle}>Quick mixed test</div>
                            <div style={S.cardCount}>{Math.min(15, allQuestions.length)} random questions</div>
                        </button>

                        {Object.entries(grouped).map(([subject, qs]) => (
                            <button type="button" key={subject} className="offline-subject-card" style={S.subjectCard} onClick={() => {
                                setSelectedSubject(subject);
                                setStep('select_sets');
                            }}>
                                <div style={S.cardIcon}>
                                    {subject === 'Physics' ? '⚛️' : subject === 'Chemistry' ? '🧪' : subject === 'Maths' ? '📐' : '📝'}
                                </div>
                                <div style={S.cardTitle}>{subject}</div>
                                <div style={S.cardCount}>{qs.length} questions</div>
                                <div style={S.cardMeta}>Divided into sets →</div>
                            </button>
                        ))}
                    </div>
                </div>
                <style>{`@keyframes spin { to { transform: rotate(360deg); } }` + OFFLINE_MOBILE_CSS}</style>
            </main>
        );
    }

    // ─────────────────────────────────────────────────────────────────────
    // SELECT SETS SCREEN
    // ─────────────────────────────────────────────────────────────────────
    if (step === 'select_sets') {
        const subjectQs = grouped[selectedSubject] || [];
        const SET_SIZE = 10;
        const sets = chunkArray(subjectQs, SET_SIZE);

        return (
            <main className="offline-page" style={S.page}>
                <Head><title>{`${selectedSubject} Sets | JEE Solver`}</title></Head>
                <div className="offline-header" style={S.header}>
                    <button type="button" className="offline-backbtn" style={S.backBtn} onClick={() => setStep('select')}>
                        <ArrowLeft size={18} /> Back
                    </button>
                    <h1 className="offline-title" style={S.pageTitle}>{selectedSubject} question sets</h1>
                    <button type="button" aria-label="Go to dashboard" style={S.homeBtn} onClick={() => router.push('/dashboard')}>
                        <Home size={18} />
                    </button>
                </div>

                <div style={S.selectWrap}>
                    <p style={S.subtitle}>We&apos;ve divided the {subjectQs.length} questions into sets of {SET_SIZE} to make practicing easier.</p>
                    
                    <div style={S.cardsGrid}>
                        <button type="button" className="offline-subject-card" style={{ ...S.subjectCard, background: 'rgba(245,158,11,0.1)', borderColor: 'rgba(245,158,11,0.3)' }}
                            onClick={() => startQuiz(shuffleArray(subjectQs).slice(0, SET_SIZE))}>
                            <div style={S.cardIcon}><Shuffle size={28} color="#fbbf24" /></div>
                            <div style={S.cardTitle}>Randomised set</div>
                            <div style={S.cardCount}>{Math.min(SET_SIZE, subjectQs.length)} questions</div>
                        </button>

                        {sets.map((setQs, i) => (
                            <button type="button" key={i} className="offline-subject-card" style={S.subjectCard} onClick={() => startQuiz(setQs)}>
                                <div style={S.cardIcon} aria-hidden="true">📚</div>
                                <div style={S.cardTitle}>Set {i + 1}</div>
                                <div style={S.cardCount}>{setQs.length} questions</div>
                            </button>
                        ))}
                    </div>
                </div>
                <style>{OFFLINE_MOBILE_CSS}</style>
            </main>
        );
    }

    // ─────────────────────────────────────────────────────────────────────
    // RESULT SCREEN
    // ─────────────────────────────────────────────────────────────────────
    if (step === 'result') {
        const score = getScore();
        const total = activeQuestions.length;
        const pct = safePercent(score, total);
        const emoji = pct >= 80 ? '🏆' : pct >= 60 ? '👍' : '📖';
        const grade = pct >= 80 ? 'Excellent work.' : pct >= 60 ? 'Good job — review the misses to push higher.' : 'Every attempt counts. Review the answers, then try again.';
        return (
            <main className="offline-page" style={{ ...S.page, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Head><title>Result | JEE Solver</title></Head>
                <div className="offline-result" style={S.resultCard}>
                    <div aria-hidden="true" style={{ fontSize: '4rem', marginBottom: '0.75rem' }}>{emoji}</div>
                    <h1 style={S.resultTitle}>Quiz complete</h1>
                    <p style={{ color: 'var(--app-muted)', marginBottom: '1.5rem' }}>{grade}</p>
                    {saveState === 'saving' && <p role="status" style={{ color: 'var(--app-muted)', fontSize: '0.88rem' }}>Saving to your history…</p>}
                    {savedNote && saveState !== 'saving' && <p role="status" style={{ color: 'var(--app-muted)', fontSize: '0.88rem' }}>{savedNote}</p>}
                    {saveState === 'auth' && (
                        <button type="button" style={{ ...S.btnPrimary, width: '100%', marginTop: '0.75rem' }}
                            onClick={() => router.push(`/login?next=${encodeURIComponent('/offline-quiz')}`)}>
                            Log in to save this result
                        </button>
                    )}
                    {saveState === 'error' && (
                        <button type="button" style={{ ...S.btnPrimary, width: '100%', marginTop: '0.75rem' }}
                            onClick={saveResult}>
                            Retry saving to history
                        </button>
                    )}
                    <div style={S.scoreBox}>
                        <div style={S.scoreNum}>{score}/{total}</div>
                        <div style={{ color: 'var(--app-muted)' }}>{pct}% accuracy</div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '1.5rem' }}>
                        <button type="button" style={S.btnPrimary} onClick={() => startQuiz(shuffleArray(activeQuestions))}>Retry set (shuffled)</button>
                        <button type="button" style={S.btnSecondary} onClick={() => { setStep('quiz'); setCurrentIndex(0); setShowExplanation(true); }}>Review answers</button>
                        <button type="button" style={S.btnGhost} onClick={() => setStep('select')}>Back to subjects</button>
                    </div>
                </div>
                <style>{OFFLINE_MOBILE_CSS}</style>
            </main>
        );
    }

    // ─────────────────────────────────────────────────────────────────────
    // QUIZ SCREEN
    // ─────────────────────────────────────────────────────────────────────
    const q = activeQuestions[currentIndex];
    if (!q) return null;
    const answered = userAnswers[q.id];
    const progress = ((currentIndex + 1) / activeQuestions.length) * 100;

    return (
        <main className="offline-page" style={S.page}>
            <Head><title>Offline Quiz | JEE Solver</title></Head>

            {/* Header */}
            <div className="offline-header" style={S.quizHeader}>
                <button type="button" className="offline-backbtn" style={S.backBtn} onClick={() => {
                    if (Object.keys(userAnswers).length > 0 && !confirmLeave) { setConfirmLeave(true); return; }
                    setConfirmLeave(false);
                    setStep(selectedSubject ? 'select_sets' : 'select');
                }}>
                    <ArrowLeft size={18} /> {confirmLeave ? 'Tap again to leave' : 'Back'}
                </button>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                    <span style={S.offlineBadge}>Offline bank · instant check</span>
                    <span style={{ fontWeight: 700, color: 'var(--app-ink)' }}>{q.subject || 'Questions'}</span>
                </div>
                <button type="button" aria-label="Go to dashboard" style={S.homeBtn} onClick={() => router.push('/dashboard')}>
                    <Home size={18} />
                </button>
            </div>

            {confirmLeave && (
                <p role="alert" style={{ maxWidth: 750, margin: '0 auto 1rem', color: 'var(--app-amber-text)', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.35)', borderRadius: 12, padding: '12px 16px' }}>
                    Leave this set? Answers you have given in this attempt will be cleared and no result will be saved.
                    Tap “Tap again to leave” to confirm, or keep answering to stay.
                </p>
            )}

            {/* Progress */}
            <div style={S.progressWrap}>
                <div style={S.progressBar} role="progressbar" aria-label="Quiz progress"
                    aria-valuemin={0} aria-valuemax={activeQuestions.length} aria-valuenow={currentIndex + 1}
                    aria-valuetext={`Question ${currentIndex + 1} of ${activeQuestions.length}`}>
                    <div style={{ ...S.progressFill, width: `${progress}%` }} />
                </div>
                <span style={{ color: 'var(--app-muted)', fontSize: '0.9rem', whiteSpace: 'nowrap' }}>
                    {currentIndex + 1} / {activeQuestions.length}
                </span>
            </div>

            {/* Card */}
            <div className="offline-card" style={S.card}>
                <div className="offline-qmeta" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                    <span style={S.qNum}>Q{currentIndex + 1}</span>
                    {q.topic && <span style={S.topicTag}>{q.topic}</span>}
                </div>

                <h2 ref={questionRef} tabIndex={-1} className="offline-qtext" style={S.qText}>{q.question}</h2>

                {/* Options */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.25rem' }}>
                    {q.options.map((opt, i) => {
                        let bg = 'var(--app-card)';
                        let border = 'var(--app-border-strong)';
                        let color = 'var(--app-ink)';
                        let icon = null;

                        if (answered) {
                            if (opt === q.correctAnswer) {
                                bg = 'var(--app-teal-soft)'; border = '#15803d'; color = 'var(--app-teal)';
                                icon = <CheckCircle size={18} style={{ color: '#22c55e', flexShrink: 0 }} />;
                            } else if (opt === answered.selected && !answered.isCorrect) {
                                bg = 'var(--app-alert-soft)'; border = '#dc2626'; color = 'var(--app-alert)';
                                icon = <XCircle size={18} style={{ color: '#ef4444', flexShrink: 0 }} />;
                            } else {
                                bg = 'var(--app-card-2)'; border = 'var(--app-border)'; color = 'var(--app-muted)';
                            }
                        }

                        return (
                            <button type="button" key={i}
                                aria-label={`Option ${String.fromCharCode(65 + i)}: ${opt}${answered ? (opt === q.correctAnswer ? ' (correct answer)' : opt === answered.selected ? ' (your answer)' : '') : ''}`}
                                style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '1rem 1.25rem', minHeight: 52, border: `2px solid ${border}`, borderRadius: '12px', background: bg, color, fontSize: '1rem', textAlign: 'left', cursor: answered ? 'default' : 'pointer', transition: 'all 0.25s', width: '100%' }}
                                onClick={() => handleAnswer(opt)}
                                disabled={!!answered}
                            >
                                <span style={{ fontWeight: 700, minWidth: '22px', color: answered ? color : 'var(--app-muted)' }}>{String.fromCharCode(65 + i)}.</span>
                                <span className="offline-opt-text" style={{ flex: 1, minWidth: 0 }}>{opt}</span>
                                {answered && opt === q.correctAnswer && <strong style={{ color: 'var(--app-teal)', whiteSpace: 'nowrap' }}>✓ Correct answer</strong>}
                                {answered && opt === answered.selected && !answered.isCorrect && <strong style={{ color: 'var(--app-alert)', whiteSpace: 'nowrap' }}>✗ Your answer</strong>}
                                {icon}
                            </button>
                        );
                    })}
                </div>

                {/* Result banner */}
                {answered && (
                    <div role="status" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.9rem 1.25rem', borderRadius: '10px', border: `1px solid ${answered.isCorrect ? '#22c55e' : '#ef4444'}`, background: answered.isCorrect ? 'rgba(22,163,74,0.12)' : 'rgba(220,38,38,0.12)', marginBottom: '1rem', fontSize: '0.95rem', color: 'var(--app-ink)' }}>
                        {answered.isCorrect
                            ? <><CheckCircle size={20} style={{ color: '#22c55e' }} /><strong style={{ color: 'var(--app-teal)' }}>Correct.</strong> Nice work.</>
                            : <><XCircle size={20} style={{ color: '#ef4444' }} /><span>Not quite — the correct answer is <strong style={{ color: 'var(--app-teal)' }}>{q.correctAnswer}</strong>. Read the explanation, then move on.</span></>
                        }
                    </div>
                )}

                {/* Hint */}
                {!answered && q.hint && (
                    <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
                        <button type="button" aria-expanded={showHint} aria-controls="offline-hint"
                            style={{ background: 'none', border: 'none', color: 'var(--app-blue-text)', cursor: 'pointer', fontSize: '0.95rem', display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '10px 14px', minHeight: 44, borderRadius: '8px' }}
                            onClick={() => setShowHint(h => !h)}>
                            <Lightbulb size={16} /> {showHint ? 'Hide hint' : 'Show hint'}
                        </button>
                        {showHint && (
                            <div id="offline-hint" style={{ marginTop: '0.75rem', background: 'rgba(167,139,250,0.1)', border: '1px solid rgba(167,139,250,0.25)', borderRadius: '10px', padding: '1rem', fontSize: '0.9rem', color: 'var(--app-blue-text)', textAlign: 'left' }}>
                                <span aria-hidden="true">💡</span> {q.hint}
                            </div>
                        )}
                    </div>
                )}

                {/* Explanation */}
                {answered && showExplanation && q.explanation && (
                    <div style={{ background: 'var(--app-amber-soft)', border: '1px solid rgba(245,158,11,0.25)', borderRadius: '12px', padding: '1.25rem', marginBottom: '1.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                            <BookOpen size={18} style={{ color: 'var(--app-amber-text)' }} />
                            <strong style={{ color: 'var(--app-amber-text)', fontSize: '1rem' }}>Solution</strong>
                        </div>
                        <div className="offline-explanation" style={{ color: 'var(--app-text)', lineHeight: 1.75, fontSize: '0.95rem' }}>
                            {q.explanation.split('\n').map((line, i) => (
                                <p key={i} style={{ margin: '0.25rem 0' }}>{line}</p>
                            ))}
                        </div>
                    </div>
                )}

                {/* Navigation */}
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', marginTop: '1.25rem', position: 'sticky', bottom: 'calc(10px + env(safe-area-inset-bottom))', zIndex: 60, background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: 16, padding: 10, boxShadow: '0 12px 32px rgba(15,23,42,0.22)' }}>
                    <button type="button" className="offline-navbtn" style={{ ...S.navBtn, background: 'var(--app-card)', color: 'var(--app-ink)', opacity: currentIndex === 0 ? 0.4 : 1 }}
                        onClick={goPrev} disabled={currentIndex === 0}>
                        <ChevronLeft size={20} /> Previous
                    </button>
                    <button type="button" className="offline-navbtn" style={{ ...S.navBtn, background: !answered ? 'var(--app-card-2)' : '#1d4ed8', color: !answered ? 'var(--app-ink)' : '#ffffff', border: !answered ? '2px dashed var(--app-border-strong)' : '2px solid #1d4ed8', opacity: 1, flex: 1, justifyContent: 'center', fontWeight: 800, fontSize: '1.05rem', marginLeft: 'auto' }}
                        onClick={goNext} disabled={!answered} aria-label={currentIndex === activeQuestions.length - 1 ? 'Finish quiz' : 'Next question'}
                        aria-describedby={!answered ? 'offline-next-help' : undefined}>
                        {currentIndex === activeQuestions.length - 1 ? 'Finish' : 'Next question'} <ChevronRight size={20} />
                    </button>
                </div>
                {!answered && (
                    <p id="offline-next-help" style={{ color: 'var(--app-muted)', fontSize: '0.9rem', textAlign: 'right', margin: '8px 0 0' }}>
                        Next question yahin dikhega — pehle ek option chuno, jawab lock hote hi solution turant milega.
                    </p>
                )}
            </div>

            <style>{`
                @keyframes spin { to { transform: rotate(360deg); } }
                body { margin: 0; background: var(--app-bg); font-family: 'Inter', sans-serif; }
                * { box-sizing: border-box; }
            ` + OFFLINE_MOBILE_CSS}</style>
        </main>
    );
};

// ── Styles ────────────────────────────────────────────────────────────────
const S = {
    page: { minHeight: '100vh', background: 'linear-gradient(135deg,var(--app-bg) 0%,var(--app-bg) 50%,var(--app-bg) 100%)', color: 'var(--app-ink)', padding: '1rem' },
    centered: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '80vh' },
    header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', padding: '1rem 1.5rem', background: 'var(--app-card)', borderRadius: '14px', marginBottom: '2rem', border: '1px solid var(--app-border)', backdropFilter: 'blur(10px)' },
    quizHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', padding: '1rem 1.5rem', background: 'var(--app-card)', borderRadius: '14px', marginBottom: '1.5rem', border: '1px solid var(--app-border)', backdropFilter: 'blur(10px)' },
    pageTitle: { margin: 0, fontSize: '1.4rem', fontWeight: 700, background: 'linear-gradient(to right,var(--app-ink),var(--app-blue-text))', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' },
    backBtn: { display: 'flex', alignItems: 'center', gap: '6px', minHeight: 44, background: 'var(--app-card)', border: '1px solid var(--app-border)', color: 'var(--app-blue-text)', borderRadius: '8px', padding: '8px 14px', cursor: 'pointer', fontSize: '0.9rem' },
    homeBtn: { display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: 44, minHeight: 44, background: 'var(--app-card)', border: '1px solid var(--app-border)', color: 'var(--app-text)', borderRadius: '8px', padding: '8px', cursor: 'pointer' },
    offlineBadge: { fontSize: '0.75rem', background: 'rgba(34,197,94,0.12)', color: 'var(--app-teal)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: '20px', padding: '2px 10px', fontWeight: 700 },
    warnBanner: { background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.25)', borderRadius: '10px', padding: '0.75rem 1.25rem', color: 'var(--app-amber-text)', fontSize: '0.9rem', marginBottom: '1rem', maxWidth: '700px', margin: '0 auto 1rem' },
    selectWrap: { maxWidth: '700px', margin: '0 auto', textAlign: 'center' },
    sourceBadge: { display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(37, 99, 235,0.12)', color: 'var(--app-blue-text)', border: '1px solid rgba(37, 99, 235,0.25)', borderRadius: '20px', padding: '5px 14px', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.75rem' },
    subtitle: { color: 'var(--app-muted)', fontSize: '1rem', marginBottom: '1.5rem' },
    cardsGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: '1rem', textAlign: 'center' },
    subjectCard: { background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '16px', padding: '1.75rem 1rem', cursor: 'pointer', transition: 'all 0.3s', color: 'var(--app-ink)' },
    cardIcon: { fontSize: '2rem', marginBottom: '0.5rem' },
    cardTitle: { fontSize: '1.05rem', fontWeight: 700, color: 'var(--app-blue-text)', marginBottom: '0.3rem' },
    cardCount: { fontSize: '0.9rem', color: 'var(--app-teal)', fontWeight: 600 },
    cardMeta: { fontSize: '0.8rem', color: 'var(--app-muted)', marginTop: '0.2rem' },
    progressWrap: { display: 'flex', alignItems: 'center', gap: '1rem', maxWidth: '750px', margin: '0 auto 1.5rem' },
    progressBar: { flex: 1, height: '8px', background: 'var(--app-card-2)', borderRadius: '4px', overflow: 'hidden' },
    progressFill: { height: '100%', background: 'linear-gradient(to right,var(--app-blue),var(--app-blue))', borderRadius: '4px', transition: 'width 0.5s ease' },
    card: { maxWidth: '750px', margin: '0 auto', background: 'var(--app-card)', borderRadius: '20px', padding: '2rem', border: '1px solid var(--app-border)', backdropFilter: 'blur(10px)' },
    qNum: { background: 'linear-gradient(to right,var(--app-blue),var(--app-blue))', borderRadius: '8px', padding: '4px 12px', fontSize: '0.85rem', fontWeight: 700, color: 'white' },
    topicTag: { background: 'rgba(245,158,11,0.1)', color: 'var(--app-amber-text)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: '20px', padding: '4px 12px', fontSize: '0.8rem', fontWeight: 600 },
    qText: { fontSize: '1.2rem', lineHeight: 1.65, marginBottom: '1.75rem', fontWeight: 500, whiteSpace: 'pre-wrap' },
    navBtn: { display: 'flex', alignItems: 'center', gap: '6px', minHeight: 48, padding: '0.75rem 1.5rem', borderRadius: '12px', border: 'none', fontSize: '1rem', fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s' },
    resultCard: { background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '24px', padding: '3rem 2.5rem', textAlign: 'center', maxWidth: '420px', width: '100%' },
    resultTitle: { fontSize: '1.8rem', fontWeight: 800, margin: '0 0 0.25rem', color: 'var(--app-ink)' },
    scoreBox: { background: 'rgba(37, 99, 235,0.12)', border: '1px solid rgba(37, 99, 235,0.25)', borderRadius: '16px', padding: '1.5rem', margin: '1rem 0' },
    scoreNum: { fontSize: '3rem', fontWeight: 900, color: 'var(--app-blue-text)' },
    btnPrimary: { background: 'linear-gradient(to right,var(--app-blue),var(--app-blue))', color: 'white', border: 'none', minHeight: 48, padding: '0.9rem', borderRadius: '12px', fontSize: '1rem', fontWeight: 700, cursor: 'pointer' },
    btnSecondary: { minHeight: 48, background: 'rgba(245,158,11,0.12)', color: 'var(--app-amber-text)', border: '1px solid rgba(245,158,11,0.25)', padding: '0.9rem', borderRadius: '12px', fontSize: '1rem', fontWeight: 600, cursor: 'pointer' },
    btnGhost: { minHeight: 48, background: 'var(--app-card)', color: 'var(--app-text)', border: '1px solid var(--app-border)', padding: '0.9rem', borderRadius: '12px', fontSize: '1rem', cursor: 'pointer' },
};

export default OfflineQuizPage;
