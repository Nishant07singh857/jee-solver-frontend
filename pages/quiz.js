import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { ChevronRight, ChevronLeft, Clock, Lightbulb, Sparkles, Bookmark, Home, ArrowLeft, MessageCircle, X, Send, PenTool, Trash2 } from 'lucide-react';
import dynamic from 'next/dynamic';
const SignatureCanvas = dynamic(() => import('react-signature-canvas'), { ssr: false, loading: () => <p role="status" style={{ color: '#cbd5e1', padding: 16 }}>Loading rough pad…</p> });
import { apiPost } from '../lib/apiAuth';
import { sanitizeHtml } from '../lib/sanitize';
import { API_BASE_URL } from '../lib/config';
// Firestore lazy hai: quiz first-load mein Firebase chunk nahi
// aata; bookmarks/mistake-bank/result-save par load hota hai.
let firebaseDbPromise = null;
function loadFirebaseDb() {
    if (!firebaseDbPromise) {
        firebaseDbPromise = Promise.all([
            import('../lib/firebase'),
            import('firebase/firestore'),
        ]).then(([fb, fs]) => ({
            auth: fb.auth,
            db: fb.db,
            collection: fs.collection,
            addDoc: fs.addDoc,
            serverTimestamp: fs.serverTimestamp,
            doc: fs.doc,
            setDoc: fs.setDoc,
            getDoc: fs.getDoc,
        }));
    }
    return firebaseDbPromise;
}
import {
    buildQuizSubmitPayload,
    normalizeQuizSubmitResult,
    normalizeSubject,
} from '../lib/quizContract';
import { countEnabledFlags, safePercent } from '../lib/uiLogic';
import { buildOfflineResultPayload, newAttemptId } from '../lib/quizResultRecord';
import { QUIZ_PROGRESS_KEY } from '../lib/attemptStorage';
import { getCurrentUid } from '../lib/sessionCleanup';
import { apiErrorMessage } from '../lib/backendError';

// Runtime fix (flows audit #3/#7/#12): quiz ab server-scored hai.
// - generate-quiz {sessionId, questions:[{id,question,options,
//   subject,topic}]} deta hai, answer browser mein NAHI aata.
// - Submit ek hi call hai: POST /questions/quiz-submit
//   {sessionId, answers:[{questionId, selectedIndex}]} — wahi
//   score + explanation + progress ek baar karta hai.
// - Per-answer record-progress aur client-side userProgress save
//   dono band (double-count tha, bookmark par triple).
// - Explanation prefetch band (har sawal rate budget khaata tha);
//   explanation submit ke baad server se aati hai.
// - Timer khatm hone par auto-submit hota hai.
// Built-in PYQ bank (practice ka JSON mode) online ho toh
// bank-quiz se server session laata hai (mode 'json' + sessionId):
// score/progress quiz-submit se server par, aur quizResults bhi
// server hi usi transaction mein likhta hai (client create rules
// mein deny hai — forge-proof) taaki dashboard/progress/results
// mein asal dikhe.
// Offline/server-unreachable fallback ke paas sessionId nahi hota
// (offlinePractice): score client par banta hai; history ke liye
// online hote hi /questions/offline-result server bank se
// re-score karke record likhta hai. userProgress NAHI badhta,
// coin nahi milta — UI ye saaf kehta hai.
const QuizPage = () => {
    const authState = useAuthGuard();
    const [quizData, setQuizData] = useState(null);
    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
    // key -> { selectedIndex, answer }
    const [userAnswers, setUserAnswers] = useState({});
    const [bookmarks, setBookmarks] = useState({});
    const [timeLeft, setTimeLeft] = useState(30 * 60);
    const [quizDurationSeconds, setQuizDurationSeconds] = useState(30 * 60);
    const [showHint, setShowHint] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState('');
    // normalizeQuizSubmitResult ka shape; null = abhi submit nahi
    const [submitResult, setSubmitResult] = useState(null);
    const submittedRef = useRef(false);
    const submitRef = useRef(null);

    const [questionTimings, setQuestionTimings] = useState({});
    const questionStartTimeRef = useRef(null);

    const [chatOpen, setChatOpen] = useState(false);
    const [chatMessages, setChatMessages] = useState([]);
    const [chatInput, setChatInput] = useState('');
    const [chatLoading, setChatLoading] = useState(false);
    const chatEndRef = useRef(null);

    const [showRoughPad, setShowRoughPad] = useState(false);
    const [bookmarkBusy, setBookmarkBusy] = useState(false);
    const bookmarkBusyRef = useRef(false);
    // Chup-chaap fail ki jagah imaandaar note (panel F8).
    const [bookmarkNote, setBookmarkNote] = useState('');
    const [mistakeNote, setMistakeNote] = useState('');

    // Panels Escape se band hon (chat pehle, phir rough pad).
    useEffect(() => {
        if (!chatOpen && !showRoughPad) return undefined;
        const onKey = (e) => {
            if (e.key !== 'Escape') return;
            if (chatOpen) setChatOpen(false);
            else setShowRoughPad(false);
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [chatOpen, showRoughPad]);
    const roughPadRef = useRef(null);

    const quizStartedAtRef = useRef(null);
    const deadlineRef = useRef(null);
    const [confirmingFinish, setConfirmingFinish] = useState(false);
    const router = useRouter();

    const getQuestionKey = (question = {}) => question.id ?? question.question;

    const loadBookmarks = useCallback(async () => {
        try {
            const { auth, db, doc, getDoc } = await loadFirebaseDb();
            const currentUser = auth?.currentUser;
            if (!currentUser || !db) return;
            const bookmarksDoc = await getDoc(doc(db, 'userBookmarks', currentUser.uid));
            if (bookmarksDoc.exists()) setBookmarks(bookmarksDoc.data());
        } catch (err) {
            console.error('Error loading bookmarks:', err);
            setBookmarkNote('Your saved bookmarks could not load, so bookmark icons may not reflect what is saved. The quiz itself is unaffected.');
        }
    }, []);

    // 1. Initial load — guard ready hone ke baad hi (guest par
    // sessionStorage/effects nahi chalte).
    useEffect(() => {
        if (!isAuthReady(authState)) return;
        const savedQuizData = sessionStorage.getItem('currentQuiz');
        if (!savedQuizData) {
            router.push('/practice');
            return;
        }
        try {
            const data = JSON.parse(savedQuizData);
            // Shared device: pichle user ka quiz restore mat karo.
            const uid = getCurrentUid();
            if (data.ownerUid && uid && data.ownerUid !== uid) {
                sessionStorage.removeItem('currentQuiz');
            sessionStorage.removeItem(QUIZ_PROGRESS_KEY);
                sessionStorage.removeItem(QUIZ_PROGRESS_KEY);
                router.push('/practice');
                return;
            }
            if (!Array.isArray(data.questions) || data.questions.length === 0) {
                setError('This quiz has no questions. Please start a new quiz from Practice.');
                setLoading(false);
                return;
            }
            quizStartedAtRef.current = new Date();
            data.questions = data.questions.map((q, idx) => ({
                ...q,
                id: q.id || `temp_${Date.now()}_${idx}`,
            }));
            const duration = Math.max(60, data.questions.length * 120);
            setQuizDurationSeconds(duration);
            // Deadline-based timer + resume: refresh par jawab, index
            // aur bacha hua samay wapas aata hai (pehle sab ud jaata tha).
            let deadlineMs = Date.now() + duration * 1000;
            try {
                const savedProgress = JSON.parse(sessionStorage.getItem(QUIZ_PROGRESS_KEY) || 'null');
                const sameQuiz = savedProgress
                    && savedProgress.quizKey === (data.sessionId || data.quizTitle || 'local')
                    && (!savedProgress.ownerUid || !uid || savedProgress.ownerUid === uid);
                if (sameQuiz) {
                    if (savedProgress.answers && typeof savedProgress.answers === 'object') {
                        setUserAnswers(savedProgress.answers);
                    }
                    if (typeof savedProgress.currentIndex === 'number') {
                        setCurrentQuestionIndex(Math.min(Math.max(0, savedProgress.currentIndex), data.questions.length - 1));
                    }
                    if (typeof savedProgress.deadlineMs === 'number' && savedProgress.deadlineMs > Date.now()) {
                        deadlineMs = savedProgress.deadlineMs;
                    }
                }
            } catch { /* corrupt progress: fresh start */ }
            deadlineRef.current = deadlineMs;
            setTimeLeft(Math.max(0, Math.round((deadlineMs - Date.now()) / 1000)));
            setQuizData(data);
            loadBookmarks();
            setLoading(false);
        } catch {
            setError('Invalid quiz data');
            setLoading(false);
        }
    }, [authState, router, loadBookmarks]);

    // 2. Timer + expiry par auto-submit
    useEffect(() => {
        if (!quizData || submitResult) return undefined;
        const tick = () => {
            const remaining = deadlineRef.current
                ? Math.max(0, Math.round((deadlineRef.current - Date.now()) / 1000))
                : 0;
            setTimeLeft(remaining);
            if (remaining <= 0 && submitRef.current) submitRef.current();
        };
        const timer = setInterval(tick, 500);
        tick();
        return () => clearInterval(timer);
    }, [quizData, submitResult]);

    // Jawab/index/deadline sessionStorage mein bachao (refresh resume).
    useEffect(() => {
        if (!quizData || submitResult) return;
        try {
            sessionStorage.setItem(QUIZ_PROGRESS_KEY, JSON.stringify({
                quizKey: quizData.sessionId || quizData.quizTitle || 'local',
                ownerUid: getCurrentUid(),
                answers: userAnswers,
                currentIndex: currentQuestionIndex,
                deadlineMs: deadlineRef.current,
            }));
        } catch { /* quota: resume na mile, quiz chale */ }
    }, [quizData, userAnswers, currentQuestionIndex, submitResult]);

    // Galti se tab band/refresh par chetaavni (jawab resume hote hain,
    // phir bhi server session expiry ka risk rehta hai).
    useEffect(() => {
        if (!quizData || submitResult) return undefined;
        const onBeforeUnload = (e) => {
            if (Object.keys(userAnswers).length > 0) {
                e.preventDefault();
                e.returnValue = '';
            }
        };
        window.addEventListener('beforeunload', onBeforeUnload);
        return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }, [quizData, submitResult, userAnswers]);

    // 3. Sawal badalne par UI reset. Explanation prefetch NAHI hota.
    useEffect(() => {
        if (!quizData?.questions) return;
        questionStartTimeRef.current = Date.now();
        setShowHint(false);
        setChatMessages([]);
    }, [currentQuestionIndex, quizData]);

    useEffect(() => {
        if (chatEndRef.current) {
            chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
        }
    }, [chatMessages]);

    const sendChatMessage = async () => {
        if (!chatInput.trim() || chatLoading) return;
        const currentQ = quizData?.questions[currentQuestionIndex];
        if (!currentQ) return;
        const userMsg = chatInput.trim();
        setChatInput('');
        setChatMessages((prev) => [...prev, { role: 'user', text: userMsg }]);
        setChatLoading(true);
        try {
            // Server quiz mein correctAnswer browser ke paas hai hi
            // nahi; khaali bhejte hain, tutor sawal se samjhata hai.
            const known = submitResult?.resultsById.get(String(currentQ.id));
            const response = await apiPost(`${API_BASE_URL}/questions/chat`, {
                doubt: userMsg,
                question: currentQ.question,
                options: currentQ.options || [],
                correctAnswer: known?.correctAnswer || '',
            }, {}, { redirectOnAuthRequired: false });
            const reply = response.data.reply || 'I could not generate a response. Please try again!';
            setChatMessages((prev) => [...prev, { role: 'ai', text: reply }]);
        } catch (err) {
            setChatMessages((prev) => [...prev, { role: 'ai', text: err.code === 'AUTH_REQUIRED' ? '🔒 Please log in to use the AI tutor.' : '⏳ AI tutor is busy right now. Try again in a moment!' }]);
        } finally {
            setChatLoading(false);
        }
    };

    const saveMistakeToBank = async (question, userAnswer, correctAnswer, explanation) => {
        try {
            const { auth, db, collection, addDoc, serverTimestamp } = await loadFirebaseDb();
            const currentUser = auth?.currentUser;
            if (!currentUser || !db) return false;
            const reviewDates = [
                new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
                new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
                new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
            ];
            await addDoc(collection(db, 'mistakeBank'), {
                userId: currentUser.uid,
                question: question.question,
                options: question.options,
                correctAnswer: correctAnswer || '',
                userAnswer,
                explanation: explanation || '',
                subject: normalizeSubject(question.subject || quizData?.subject),
                topic: question.topic || 'Unknown',
                addedAt: serverTimestamp(),
                nextReviewDate: reviewDates[0],
                reviewSchedule: reviewDates,
                reviewCount: 0,
                mastered: false,
            });
            return true;
        } catch (err) {
            console.error('Error saving to mistake bank:', err);
            return false;
        }
    };

    // Submit ke baad galat jawab mistake bank mein (sirf ek baar —
    // history retry par dobara chal kar duplicate nahi daalta, F2).
    const mistakesSavedRef = useRef(false);
    const saveMistakes = async (result) => {
        if (mistakesSavedRef.current) return;
        mistakesSavedRef.current = true;
        const jobs = [];
        quizData.questions.forEach((q) => {
            const key = getQuestionKey(q);
            const mine = userAnswers[key];
            const r = result.resultsById.get(String(q.id));
            if (mine && r && !r.isCorrect) {
                const correctAnswer = r.correctAnswer ||
                    (r.correctIndex !== null && q.options ? q.options[r.correctIndex] : '') ||
                    q.correctAnswer || '';
                jobs.push(saveMistakeToBank(q, mine.answer, correctAnswer, r.explanation || q.explanation || ''));
            }
        });
        const outcomes = await Promise.all(jobs);
        if (outcomes.some((ok) => !ok)) {
            setMistakeNote('Some wrong answers could not be saved to your Mistake Bank (you may be offline). Your quiz result above is unaffected.');
        }
    };

    // Offline/local attempt ki history: client quizResults likh hi
    // nahi sakta (rules deny), isliye bank ids + indexes server ko
    // jaate hain aur server re-score karke record likhta hai.
    // attemptId retry par wahi rehta hai (exactly-once). Asal
    // offline ho toh save fail hoga — result screen par imaandaar
    // note dikhta hai, jhootha "saved" nahi.
    const offlineAttemptIdRef = useRef(null);
    const [historyNote, setHistoryNote] = useState('');
    // '' | saving | saved | failed — failed par asal Retry button
    // dikhta hai (pehle note "submit again" kehta tha par button
    // tha hi nahi, panel F2).
    const [historySaveState, setHistorySaveState] = useState('');
    const saveOfflineResult = async () => {
        if (!offlineAttemptIdRef.current) {
            offlineAttemptIdRef.current = newAttemptId();
        }
        const payload = buildOfflineResultPayload({
            attemptId: offlineAttemptIdRef.current,
            questions: quizData.questions,
            answersByKey: userAnswers,
            keyOf: getQuestionKey,
            timeSpentSeconds: Math.max(0, quizDurationSeconds - timeLeft),
        });
        await apiPost(`${API_BASE_URL}/questions/offline-result`, payload);
    };

    const submitQuiz = useCallback(async () => {
        if (!quizData || submittedRef.current) return;
        submittedRef.current = true;
        setSubmitting(true);
        setSubmitError('');
        try {
            if (quizData.sessionId) {
                const payload = buildQuizSubmitPayload(
                    quizData.sessionId, quizData.questions, userAnswers, getQuestionKey
                );
                const res = await apiPost(`${API_BASE_URL}/questions/quiz-submit`, payload);
                const result = normalizeQuizSubmitResult(res.data, quizData.questions);
                setSubmitResult(result);
                // Har server mode (AI quick/topic/full, PYQ/coaching
                // style, bank, NCERT) ka quizResults record server
                // quiz-submit khud likh chuka hai — client dobara
                // nahi likhta (rules deny, duplicate/forge band).
                if (!result.alreadySubmitted) {
                    saveMistakes(result);
                }
            } else {
                // Offline local PYQ bank: koi server session nahi,
                // progress record NAHI hota (banner saaf kehta hai).
                const resultsById = new Map();
                let correct = 0;
                quizData.questions.forEach((q) => {
                    const key = getQuestionKey(q);
                    const mine = userAnswers[key];
                    const isCorrect = Boolean(mine && mine.answer === q.correctAnswer);
                    if (isCorrect) correct += 1;
                    resultsById.set(String(q.id), {
                        isCorrect,
                        correctIndex: q.options ? q.options.indexOf(q.correctAnswer) : null,
                        correctAnswer: q.correctAnswer || null,
                        explanation: q.explanation || null,
                        selectedIndex: mine ? mine.selectedIndex : null,
                    });
                });
                const total = quizData.questions.length;
                const result = {
                    correct,
                    total,
                    accuracy: safePercent(correct, total),
                    score: null,
                    maxScore: null,
                    alreadySubmitted: false,
                    resultsById,
                };
                setSubmitResult(result);
                saveMistakes(result);
                // History server se: offline-result bank ids ko
                // re-score karke quizResults likhta hai. userProgress
                // client se NAHI badhta, coin nahi milta. Asal
                // offline ho toh imaandaar note, result phir bhi
                // screen par rehta hai.
                try {
                    setHistorySaveState('saving');
                    await saveOfflineResult();
                    setHistorySaveState('saved');
                    setHistoryNote('Saved to your quiz history.');
                } catch (saveErr) {
                    console.error('Offline result save failed:', saveErr);
                    setHistorySaveState('failed');
                    setHistoryNote(
                        'Not saved to your history yet — you appear to be offline. Reconnect and tap "Retry saving to history" below.'
                    );
                }
            }
            sessionStorage.removeItem('currentQuiz');
        } catch (err) {
            // Jawab page par rehte hain; dobara submit ho sakta hai.
            submittedRef.current = false;
            setSubmitError(apiErrorMessage(err, 'Could not submit the quiz. Your answers are still here — please try again.'));
        } finally {
            setSubmitting(false);
        }
        // saveMistakes/userAnswers closure se aate hain; submitRef
        // har render par taaza submitQuiz rakhta hai.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [quizData, userAnswers, bookmarks, timeLeft, questionTimings]);

    useEffect(() => { submitRef.current = submitQuiz; }, [submitQuiz]);

    // Sirf history save dobara — poora quiz submit nahi, isliye
    // mistake bank mein duplicate nahi jaata. attemptId wahi
    // rehta hai (server exactly-once).
    const retryHistorySave = async () => {
        if (historySaveState === 'saving' || historySaveState === 'saved') return;
        setHistorySaveState('saving');
        try {
            await saveOfflineResult();
            setHistorySaveState('saved');
            setHistoryNote('Saved to your quiz history.');
        } catch (saveErr) {
            console.error('Offline result save retry failed:', saveErr);
            setHistorySaveState('failed');
            setHistoryNote('Still not saved to your history — check your connection and tap "Retry saving to history" again.');
        }
    };

    const handleAnswerSelect = (questionId, option, optionIndex) => {
        if (submitResult || submitting) return;
        // Confirm-submit stale na rahe: jawab badla toh dobara confirm.
        setConfirmingFinish(false);
        const currentQuestion = quizData.questions[currentQuestionIndex];
        if (!currentQuestion) return;
        const key = getQuestionKey(currentQuestion);
        const timeSpent = questionStartTimeRef.current
            ? Math.round((Date.now() - questionStartTimeRef.current) / 1000)
            : 0;
        setQuestionTimings((prev) => ({ ...prev, [key]: (prev[key] || 0) + timeSpent }));
        questionStartTimeRef.current = Date.now();
        // Submit se pehle jawab badla ja sakta hai; score server
        // submit par tay karta hai, yahan koi correct/incorrect nahi.
        setUserAnswers((prev) => ({
            ...prev,
            [key]: { selectedIndex: optionIndex, answer: option },
        }));
    };

    const saveBookmarkKeyToFirebase = async (key, value) => {
        try {
            const { auth, db, doc, setDoc } = await loadFirebaseDb();
            const currentUser = auth?.currentUser;
            if (!currentUser || !db) return false;
            // Sirf ek key merge karo: poora map rewrite karne se
            // dusre tab/device ke bookmarks ud sakte the.
            await setDoc(doc(db, 'userBookmarks', currentUser.uid), { [key]: value }, { merge: true });
            return true;
        } catch (err) {
            console.error('Error saving bookmark:', err);
            return false;
        }
    };

    const toggleBookmark = async (questionId) => {
        // Rapid taps par writes interleave na hon: ek toggle ek baar.
        if (bookmarkBusyRef.current) return;
        bookmarkBusyRef.current = true;
        setBookmarkBusy(true);
        try {
        const currentQuestion = quizData.questions.find((q) => getQuestionKey(q) === questionId)
            || quizData.questions[currentQuestionIndex];
        if (!currentQuestion) return;
        const key = getQuestionKey(currentQuestion);
        const newBookmarkState = !bookmarks[key];
        // Bookmark toggle progress NAHI bhejta (pehle teesri baar
        // count hota tha).
        setBookmarkNote('');
        if (!newBookmarkState) {
            const updated = { ...bookmarks, [key]: false };
            setBookmarks(updated);
            const ok = await saveBookmarkKeyToFirebase(key, updated[key]);
            if (!ok) {
                setBookmarks(bookmarks);
                setBookmarkNote('That bookmark could not be removed (you may be offline). It is still saved.');
            }
            return;
        }
        const known = submitResult?.resultsById.get(String(currentQuestion.id));
        const correctAnswer = known?.correctAnswer ||
            (known && known.correctIndex !== null && currentQuestion.options
                ? currentQuestion.options[known.correctIndex]
                : '') ||
            currentQuestion.correctAnswer || '';
        const details = {
            question: currentQuestion.question,
            options: currentQuestion.options,
            correctAnswer,
            hint: currentQuestion.hint || '',
            explanation: known?.explanation || currentQuestion.explanation || '',
            subject: normalizeSubject(currentQuestion.subject || quizData.subject),
            topic: currentQuestion.topic || 'Unknown',
            bookmarkedAt: new Date().toISOString(),
        };
        const updated = { ...bookmarks, [key]: details };
        setBookmarks(updated);
        const ok = await saveBookmarkKeyToFirebase(key, updated[key]);
        if (!ok) {
            setBookmarks(bookmarks);
            setBookmarkNote('That bookmark could not be saved (you may be offline). Tap the bookmark icon to try again.');
        }
        } finally {
            bookmarkBusyRef.current = false;
            setBookmarkBusy(false);
        }
    };

    const goToNextQuestion = async () => {
        if (currentQuestionIndex < quizData.questions.length - 1) {
            setConfirmingFinish(false);
            setShowHint(false);
            setCurrentQuestionIndex((prev) => prev + 1);
        } else if (!submitResult) {
            const unanswered = quizData.questions.length - Object.keys(userAnswers).length;
            if (unanswered > 0 && !confirmingFinish) {
                setConfirmingFinish(true);
                return;
            }
            setConfirmingFinish(false);
            await submitQuiz();
        }
    };

    const goToPreviousQuestion = () => {
        setConfirmingFinish(false);
        if (currentQuestionIndex > 0) {
            setShowHint(false);
            setCurrentQuestionIndex((prev) => prev - 1);
        }
    };

    const goToDashboard = () => router.push('/dashboard');
    const goToPractice = () => router.push('/practice');
    const goToRevision = () => router.push('/revision');

    const formatTime = (seconds) => {
        const minutes = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    };

    if (loading || !isAuthReady(authState)) {
        return (
            <div className="quiz-container">
                <Head>
                    <title>Loading Quiz | JEE Solver</title>
                </Head>
                <div className="loading-spinner">
                    <div className="spinner"></div>
                    <p>Loading quiz questions...</p>
                </div>
                <style jsx>{`
                    .quiz-container {
                        min-height: 100vh;
                        background-color: #0f172a;
                        color: #e2e8f0;
                        display: flex;
                        justify-content: center;
                        align-items: center;
                    }
                    
                    .loading-spinner {
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        gap: 1rem;
                    }
                    
                    .spinner {
                        width: 50px;
                        height: 50px;
                        border: 5px solid rgba(255, 255, 255, 0.1);
                        border-radius: 50%;
                        border-top-color: #3b82f6;
                        animation: spin 1s ease-in-out infinite;
                    }
                    
                    @keyframes spin {
                        to { transform: rotate(360deg); }
                    }
                `}</style>
            </div>
        );
    }

    if (error) {
        return (
            <div className="quiz-container">
                <Head>
                    <title>Error | JEE Solver</title>
                </Head>
                <div className="error-message">
                    <p>{error}</p>
                    <button type="button" onClick={() => window.location.reload()}>Try Again</button>
                </div>
                <style jsx>{`
                    .quiz-container {
                        min-height: 100vh;
                        background-color: #0f172a;
                        color: #e2e8f0;
                        display: flex;
                        justify-content: center;
                        align-items: center;
                    }
                    
                    .error-message {
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        gap: 1rem;
                    }
                    
                    .error-message button {
                        background: #3b82f6;
                        color: white;
                        border: none;
                        padding: 0.75rem 1.5rem;
                        border-radius: 8px;
                        cursor: pointer;
                    }
                `}</style>
            </div>
        );
    }

    if (!quizData) {
        return (
            <div className="quiz-container">
                <Head>
                    <title>Error | JEE Solver</title>
                </Head>
                <div className="error-message">
                    <p>No quiz data available.</p>
                </div>
                <style jsx>{`
                    .quiz-container {
                        min-height: 100vh;
                        background-color: #0f172a;
                        color: #e2e8f0;
                        display: flex;
                        justify-content: center;
                        align-items: center;
                    }
                `}</style>
            </div>
        );
    }

    const currentQuestion = quizData.questions[currentQuestionIndex];
    const currentQuestionKey = getQuestionKey(currentQuestion);
    const answered = userAnswers[currentQuestionKey];
    const isBookmarked = bookmarks[currentQuestionKey];
    const progress = ((currentQuestionIndex + 1) / quizData.questions.length) * 100;
    const isFirstQuestion = currentQuestionIndex === 0;
    const isLastQuestion = currentQuestionIndex === quizData.questions.length - 1;

    return (
        <div className="quiz-container">
            <Head>
                <title>{`${quizData.quizTitle || 'AI Quiz'} | JEE Solver`}</title>
            </Head>
            
            <div className="quiz-header">
                <div className="header-left">
                    <button type="button" className="back-button" onClick={goToPractice} title="Back to Practice" aria-label="Back to Practice">
                        <ArrowLeft size={20} />
                    </button>
                    <h1 className="quiz-title">{quizData.quizTitle}</h1>
                </div>
                <div className="header-right">
                    <button type="button" className="revision-button" onClick={() => setShowRoughPad(!showRoughPad)} title="Rough Pad" aria-label="Rough Pad">
                        <PenTool size={20} />
                    </button>
                    <div className="timer" role="timer" aria-label={`${formatTime(timeLeft)} remaining`}>
                        <Clock size={20} />
                        <span>{formatTime(timeLeft)}</span>
                    </div>
                    <button type="button" className="revision-button" onClick={goToRevision} title="View Bookmarks" aria-label="View Bookmarks">
                        <Bookmark size={20} />
                        <span className="bookmark-count">{countEnabledFlags(bookmarks)}</span>
                    </button>
                    <button type="button" className="dashboard-button" onClick={goToDashboard} title="Back to Dashboard" aria-label="Back to Dashboard">
                        <Home size={20} />
                    </button>
                </div>
            </div>

            {/* ✍️ Digital Rough Pad Modal */}
            {showRoughPad && (
                <div role="dialog" aria-modal="false" aria-label="Digital rough pad" style={{
                    position: 'fixed', top: '80px', right: '12px', width: 'min(400px, calc(100vw - 24px))', height: 'min(500px, calc(100vh - 96px))',
                    backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: '12px',
                    zIndex: 9999, display: 'flex', flexDirection: 'column', overflow: 'hidden',
                    boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)'
                }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 15px', borderBottom: '1px solid #334155', backgroundColor: '#0f172a' }}>
                        <h3 style={{ margin: 0, color: '#e2e8f0', fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '8px' }}><PenTool size={16}/> Digital Rough Pad</h3>
                        <div style={{ display: 'flex', gap: '10px' }}>
                            <button type="button" className="icon-tap-target" aria-label="Clear rough pad" onClick={() => roughPadRef.current?.clear()} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}><Trash2 size={18} /></button>
                            <button type="button" className="icon-tap-target" aria-label="Close rough pad" onClick={() => setShowRoughPad(false)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}><X size={18} /></button>
                        </div>
                    </div>
                    <div style={{ flex: 1, backgroundColor: '#000000', cursor: 'crosshair' }}>
                        <SignatureCanvas ref={roughPadRef} penColor="#38bdf8" canvasProps={{ width: 400, height: 450, className: 'sigCanvas', style: { width: '100%', height: '100%' } }} />
                    </div>
                </div>
            )}

            <div className="progress-container">
                <div className="progress-bar">
                    <div className="progress-fill" style={{width: `${progress}%`}}></div>
                </div>
                <span>Question {currentQuestionIndex + 1} of {quizData.questions.length} · {Object.keys(userAnswers).length} answered{submitting ? ' · Submitting…' : ''}</span>
            </div>

            {!quizData.sessionId && (
                <p role="note" style={{ color: '#fcd34d', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.35)', borderRadius: 12, padding: '12px 16px', marginBottom: '1.5rem' }}>
                    Offline practice: you can attempt and review this quiz, but your
                    dashboard progress (weakness &amp; revision) is only updated for
                    online, server-scored quizzes — this attempt will not be counted there.
                </p>
            )}

            <div className="question-card">
                <div className="question-header">
                    <div className="question-number">Question #{currentQuestionIndex + 1}</div>
                    <button type="button"
                        className={`bookmark-btn icon-tap-target ${isBookmarked ? 'active' : ''}`}
                        disabled={bookmarkBusy}
                        aria-busy={bookmarkBusy}
                        onClick={() => toggleBookmark(currentQuestionKey)}
                        title={isBookmarked ? "Remove Bookmark" : "Bookmark Question"}
                        aria-label={isBookmarked ? "Remove bookmark" : "Bookmark question"}
                        aria-pressed={Boolean(isBookmarked)}
                    >
                        <Bookmark size={24} fill={isBookmarked ? "currentColor" : "none"} />
                    </button>
                </div>

                {bookmarkNote && (
                    <p role="alert" style={{ color: '#fcd34d', fontSize: '0.9rem' }}>{bookmarkNote}</p>
                )}
                <div className="question-text" style={{ whiteSpace: 'pre-wrap' }}>{currentQuestion.question}</div>

                <div className="options-grid">
                    {currentQuestion.options.map((option, index) => {
                        const isSelected = answered?.selectedIndex === index;
                        const resultForQ = submitResult?.resultsById.get(String(currentQuestion.id));
                        const isCorrectOption = Boolean(submitResult) && (
                            resultForQ?.correctIndex !== null && resultForQ?.correctIndex !== undefined
                                ? index === resultForQ.correctIndex
                                : option === (resultForQ?.correctAnswer || currentQuestion.correctAnswer)
                        );
                        let buttonClass = 'option-btn';
                        if (submitResult) {
                            if (isCorrectOption) buttonClass += ' correct';
                            else if (isSelected) buttonClass += ' incorrect';
                            else buttonClass += ' disabled';
                        } else if (isSelected) {
                            buttonClass += ' selected';
                        }
                        return (
                            <button
                                type="button"
                                key={index}
                                className={buttonClass}
                                aria-pressed={isSelected}
                                onClick={() => handleAnswerSelect(currentQuestionKey, option, index)}
                                disabled={Boolean(submitResult) || submitting}
                            >
                                {option}
                                {submitResult && isCorrectOption && (
                                    <span className="correct-indicator"> ✓</span>
                                )}
                                {submitResult && isSelected && !isCorrectOption && (
                                    <span className="incorrect-indicator"> ✗</span>
                                )}
                            </button>
                        );
                    })}
                </div>

                {!currentQuestion.hint && quizData.sessionId && !submitResult && (
                    <p style={{ color: '#94a3b8', fontSize: '0.88rem', textAlign: 'center', margin: '1rem 0' }}>
                        Hints are not included in server-scored quizzes (the answer key stays on the server). Stuck? Use Ask AI below.
                    </p>
                )}
                {currentQuestion.hint && (
                <div className="hint-section">
                    <button type="button" className="hint-btn" onClick={() => setShowHint(!showHint)}>
                        <Lightbulb size={18} />
                        {showHint ? 'Hide Hint' : 'Show Hint'}
                    </button>
                    {showHint && (
                        <div className="hint-content">
                            <strong>Hint:</strong> {currentQuestion.hint}
                        </div>
                    )}
                </div>
                )}
                
                <div className="explanation-section">
                    {submitResult && (() => {
                        const r = submitResult.resultsById.get(String(currentQuestion.id));
                        const expl = r?.explanation || currentQuestion.explanation;
                        return (
                            <>
                                <div className="explanation-header">
                                    <Sparkles size={24} className="explanation-icon" />
                                    <h3>{answered ? (r?.isCorrect ? 'Correct!' : 'Not quite') : 'Not attempted'} — Explanation</h3>
                                </div>
                                <div
                                    className="explanation-content"
                                    dangerouslySetInnerHTML={{
                                        __html: sanitizeHtml(expl ? expl.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br />') : 'Explanation is not available for this question yet.')
                                    }}
                                />
                            </>
                        );
                    })()}
                    {mistakeNote && (
                        <p role="alert" style={{ color: '#fcd34d', fontSize: '0.9rem' }}>{mistakeNote}</p>
                    )}
                    {historyNote && (
                        <p role="status" style={{ color: '#94a3b8', fontSize: '0.9rem' }}>{historyNote}</p>
                    )}
                    {(historySaveState === 'failed' || historySaveState === 'saving') && (
                        <p>
                            <button type="button" onClick={retryHistorySave}
                                disabled={historySaveState === 'saving'}
                                aria-busy={historySaveState === 'saving'}
                                style={{ background: '#2563eb', color: '#fff', border: 'none', borderRadius: 10, padding: '10px 18px', fontWeight: 700, cursor: historySaveState === 'saving' ? 'wait' : 'pointer', opacity: historySaveState === 'saving' ? 0.6 : 1 }}>
                                {historySaveState === 'saving' ? 'Saving…' : 'Retry saving to history'}
                            </button>
                        </p>
                    )}
                    {submitError && (
                        <p role="alert" style={{ color: '#fca5a5', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: 12, padding: '12px 16px' }}>
                            {submitError}
                        </p>
                    )}
                    {submitResult && (
                        <div role="status" style={{ background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.3)', borderRadius: 12, padding: '14px 16px', marginBottom: 12 }}>
                            <strong>Quiz submitted:</strong> {submitResult.correct} of {submitResult.total} correct ({submitResult.accuracy}% accuracy)
                            {submitResult.score !== null && submitResult.maxScore !== null ? ` · Score ${submitResult.score}/${submitResult.maxScore}` : ''}
                            {submitResult.alreadySubmitted ? ' · This quiz was already submitted earlier; showing the stored result, progress was not counted twice.' : ''}
                            {!quizData.sessionId ? ' · Offline practice — saved to your quiz history only; dashboard progress was not updated.' : ''}
                            {' '}Use Previous/Next to review each explanation.
                            {(quizData.sessionId || historyNote === 'Saved to your quiz history.') && (
                                <> <button type="button" onClick={() => router.push('/results')} style={{ background: 'none', border: 'none', color: '#6ee7b7', fontWeight: 700, cursor: 'pointer', textDecoration: 'underline', padding: '0 4px' }}>View result in your history</button></>
                            )}
                        </div>
                    )}
                    <div className="navigation-buttons">
                        <button
                            type="button"
                            className="nav-btn prev-btn"
                            onClick={goToPreviousQuestion}
                            disabled={isFirstQuestion}
                        >
                            <ChevronLeft size={20} />
                            Previous
                        </button>
                        {isLastQuestion && submitResult ? (
                            <button
                                type="button"
                                className="nav-btn next-btn"
                                onClick={goToPractice}
                            >
                                Practice More
                                <ChevronRight size={20} />
                            </button>
                        ) : (
                            <button
                                type="button"
                                className="nav-btn next-btn"
                                onClick={goToNextQuestion}
                                disabled={submitting}
                            >
                                {isLastQuestion ? (submitting ? 'Submitting…' : submitError ? 'Retry Submit' : confirmingFinish ? `Submit with ${quizData.questions.length - Object.keys(userAnswers).length} unanswered? Tap again` : 'Finish Quiz') : 'Next Question'}
                                <ChevronRight size={20} />
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* 🤖 AI Doubt Solver - Floating Chat */}
            <button type="button"
                className="chat-fab"
                onClick={() => setChatOpen(o => !o)}
                title="Ask AI Tutor" aria-label="Ask AI Tutor"
            >
                {chatOpen ? <X size={22} /> : <MessageCircle size={22} />}
                {!chatOpen && <span className="chat-fab-label">Ask AI</span>}
            </button>

            {chatOpen && (
                <div className="chat-panel" role="dialog" aria-modal="false" aria-label="AI Doubt Solver">
                    <div className="chat-header">
                        <Sparkles size={16} />
                        <span>AI Doubt Solver</span>
                        <button type="button" aria-label="Close AI tutor" onClick={() => setChatOpen(false)} className="chat-close icon-tap-target"><X size={16} /></button>
                    </div>
                    <div className="chat-messages" aria-live="polite">
                        {chatMessages.length === 0 && (
                            <div className="chat-empty">
                                <p>Ask me anything about this question! 🧠</p>
                                <p style={{ fontSize: '0.75rem', marginTop: '0.4rem', opacity: 0.6 }}>e.g. &quot;Why is option B wrong?&quot; or &quot;Explain the concept used here&quot;</p>
                            </div>
                        )}
                        {chatMessages.map((msg, i) => (
                            <div key={i} className={`chat-msg ${msg.role}`}>
                                {msg.role === 'ai' && <span className="chat-avatar">🤖</span>}
                                <div className="chat-bubble">{msg.text}</div>
                                {msg.role === 'user' && <span className="chat-avatar">👤</span>}
                            </div>
                        ))}
                        {chatLoading && (
                            <div className="chat-msg ai">
                                <span className="chat-avatar">🤖</span>
                                <div className="chat-bubble chat-typing"><span></span><span></span><span></span></div>
                            </div>
                        )}
                        <div ref={chatEndRef} />
                    </div>
                    <div className="chat-input-row">
                        <label className="sr-only" htmlFor="quiz-chat-input">Ask the AI tutor</label>
                        <input
                            id="quiz-chat-input"
                            type="text"
                            value={chatInput}
                            onChange={e => setChatInput(e.target.value)}
                            onKeyDown={e => e.key === 'Enter' && sendChatMessage()}
                            placeholder="Type your doubt..."
                            className="chat-input"
                        />
                        <button type="button" aria-label="Send question to AI tutor" onClick={sendChatMessage} disabled={chatLoading} className="chat-send">
                            <Send size={16} />
                        </button>
                    </div>
                </div>
            )}

            <style jsx>{`
                :root {
                    --primary-bg: #0f172a;
                    --card-bg: rgba(255, 255, 255, 0.05);
                    --border-color: rgba(255, 255, 255, 0.1);
                    --primary-text: #e2e8f0;
                    --secondary-text: #94a3b8;
                    --accent-blue: #3b82f6;
                    --accent-green: #22c55e;
                    --accent-red: #ef4444;
                    --accent-yellow: #eab308;
                    --accent-purple: #a855f7;
                }

                .quiz-container {
                    min-height: 100vh;
                    background-color: var(--primary-bg);
                    color: var(--primary-text);
                    padding: 1rem;
                    background-image: 
                        radial-gradient(circle at 10% 20%, rgba(86, 58, 220, 0.05) 0%, transparent 20%),
                        radial-gradient(circle at 90% 80%, rgba(236, 72, 153, 0.05) 0%, transparent 20%);
                }

                .quiz-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    padding: 1.5rem;
                    background: rgba(30, 41, 59, 0.5);
                    border-radius: 16px;
                    margin-bottom: 2rem;
                    border: 1px solid var(--border-color);
                    backdrop-filter: blur(10px);
                }

                .header-left {
                    display: flex;
                    align-items: center;
                    gap: 1rem;
                }

                .header-right {
                    display: flex;
                    align-items: center;
                    gap: 1rem;
                }

                .back-button, .dashboard-button, .revision-button {
                    background: rgba(255, 255, 255, 0.1);
                    border: none;
                    border-radius: 8px;
                    color: var(--primary-text);
                    padding: 0.5rem;
                    cursor: pointer;
                    transition: all 0.3s ease;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    position: relative;
                }

                .revision-button {
                    background: rgba(234, 179, 8, 0.1);
                }

                .bookmark-count {
                    position: absolute;
                    top: -5px;
                    right: -5px;
                    background: var(--accent-yellow);
                    color: #000;
                    border-radius: 50%;
                    width: 18px;
                    height: 18px;
                    font-size: 0.7rem;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-weight: bold;
                }

                .back-button:hover, .dashboard-button:hover, .revision-button:hover {
                    background: rgba(255, 255, 255, 0.2);
                    transform: scale(1.05);
                }

                .quiz-title {
                    font-size: 1.5rem;
                    font-weight: 700;
                    background: linear-gradient(to right, #3b82f6, #8b5cf6);
                    -webkit-background-clip: text;
                    -webkit-text-fill-color: transparent;
                    margin: 0;
                }

                .timer {
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                    padding: 0.75rem 1.5rem;
                    background: rgba(59, 130, 246, 0.1);
                    border-radius: 12px;
                    font-size: 1.1rem;
                    font-weight: 600;
                    color: #93c5fd;
                }

                .progress-container {
                    display: flex;
                    align-items: center;
                    gap: 1rem;
                    margin-bottom: 1.5rem;
                }

                .progress-bar {
                    flex: 1;
                    height: 8px;
                    background: rgba(255, 255, 255, 0.1);
                    border-radius: 4px;
                    overflow: hidden;
                }

                .progress-fill {
                    height: 100%;
                    background: linear-gradient(to right, #3b82f6, #8b5cf6);
                    border-radius: 4px;
                    transition: width 0.5s ease;
                }

                .question-card {
                    background: var(--card-bg);
                    border-radius: 20px;
                    padding: 2rem;
                    margin-bottom: 2rem;
                    border: 1px solid var(--border-color);
                    backdrop-filter: blur(10px);
                    position: relative;
                    overflow: hidden;
                }

                .question-card::before {
                    content: '';
                    position: absolute;
                    top: 0;
                    left: 0;
                    width: 100%;
                    height: 4px;
                    background: linear-gradient(to right, #3b82f6, #8b5cf6);
                    opacity: 0.7;
                }

                .question-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                    margin-bottom: 1.5rem;
                }

                .question-number {
                    font-size: 1.1rem;
                    color: var(--secondary-text);
                }

                .bookmark-btn {
                    background: none;
                    border: none;
                    color: var(--secondary-text);
                    cursor: pointer;
                    transition: all 0.3s ease;
                }

                .bookmark-btn.active {
                    color: var(--accent-yellow);
                }

                .bookmark-btn:hover {
                    transform: scale(1.1);
                }

                .question-text {
                    font-size: 1.4rem;
                    line-height: 1.5;
                    margin-bottom: 2rem;
                    font-weight: 500;
                }

                .options-grid {
                    display: grid;
                    grid-template-columns: repeat(2, 1fr);
                    gap: 1rem;
                    margin-bottom: 1.5rem;
                }

                @media (max-width: 768px) {
                    .options-grid {
                        grid-template-columns: 1fr;
                    }
                    
                    .quiz-container {
                        padding: 0.5rem;
                    }
                    
                    .question-card {
                        padding: 1.5rem;
                    }
                    
                    .question-text {
                        font-size: 1.2rem;
                    }

                    .quiz-header {
                        flex-direction: column;
                        gap: 1rem;
                        padding: 1rem;
                    }

                    .header-left, .header-right {
                        width: 100%;
                        justify-content: space-between;
                    }

                    .quiz-title {
                        font-size: 1.3rem;
                    }
                }

                @media (max-width: 480px) {
                    .question-card {
                        padding: 1rem;
                    }

                    .question-text {
                        font-size: 1.1rem;
                    }

                    .options-grid {
                        gap: 0.5rem;
                    }

                    .quiz-header {
                        padding: 0.75rem;
                    }
                }

                .option-btn {
                    padding: 1.25rem;
                    border: 2px solid rgba(255, 255, 255, 0.1);
                    border-radius: 12px;
                    background: rgba(30, 41, 59, 0.5);
                    color: var(--primary-text);
                    text-align: left;
                    font-size: 1rem;
                    cursor: pointer;
                    transition: all 0.3s ease;
                }

                .option-btn:hover {
                    border-color: var(--accent-blue);
                    background: rgba(59, 130, 246, 0.1);
                    transform: translateY(-2px);
                }

                .option-btn.selected { background: rgba(59,130,246,0.18); border-color: #60a5fa; }
                .option-btn.correct {
                    border-color: var(--accent-green);
                    background: rgba(34, 197, 94, 0.1);
                }

                .option-btn.incorrect {
                    border-color: var(--accent-red);
                    background: rgba(239, 68, 68, 0.1);
                }

                .option-btn.disabled {
                    opacity: 0.7;
                    cursor: not-allowed;
                }

                .hint-section {
                    text-align: center;
                    margin: 1.5rem 0;
                }

                .hint-btn {
                    background: none;
                    border: none;
                    color: var(--accent-purple);
                    cursor: pointer;
                    font-size: 1rem;
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                    margin: 0 auto;
                    padding: 0.5rem 1rem;
                    border-radius: 8px;
                    transition: all 0.3s ease;
                }

                .hint-btn:hover {
                    background: rgba(168, 85, 247, 0.1);
                }

                .hint-content {
                    margin-top: 1rem;
                    padding: 1.25rem;
                    background: rgba(168, 85, 247, 0.1);
                    border-radius: 12px;
                    border-left: 4px solid var(--accent-purple);
                    font-size: 0.95rem;
                }

                .explanation-section {
                    margin-top: 2rem;
                    padding-top: 2rem;
                    border-top: 1px solid var(--border-color);
                }

                .explanation-header {
                    display: flex;
                    align-items: center;
                    gap: 0.75rem;
                    margin-bottom: 1.5rem;
                    font-size: 1.3rem;
                    color: var(--accent-yellow);
                }

                .explanation-icon {
                    color: var(--accent-yellow);
                }

                .explanation-content {
                    background: rgba(0, 0, 0, 0.2);
                    padding: 1.25rem;
                    border-radius: 12px;
                    line-height: 1.6;
                    font-size: 1rem;
                }

                .explanation-content p {
                    margin-bottom: 1rem;
                }

                .explanation-content strong {
                    color: var(--accent-yellow);
                }

                .navigation-buttons {
                    display: flex;
                    justify-content: space-between;
                    margin-top: 2rem;
                    gap: 1rem;
                }

                .nav-btn {
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                    padding: 0.75rem 1.5rem;
                    border-radius: 12px;
                    font-size: 1rem;
                    font-weight: 600;
                    cursor: pointer;
                    transition: all 0.3s ease;
                    border: none;
                }

                .prev-btn {
                    background: rgba(255, 255, 255, 0.1);
                    color: var(--primary-text);
                }

                .prev-btn:hover:not(:disabled) {
                    background: rgba(255, 255, 255, 0.2);
                }

                .prev-btn:disabled {
                    opacity: 0.5;
                    cursor: not-allowed;
                }

                .next-btn {
                    background: var(--accent-blue);
                    color: white;
                }

                .next-btn:hover {
                    background: #2563eb;
                    transform: translateX(4px);
                }


                .correct-indicator {
                    color: var(--accent-green);
                    font-weight: bold;
                    margin-left: 0.5rem;
                }

                .incorrect-indicator {
                    color: var(--accent-red);
                    font-weight: bold;
                    margin-left: 0.5rem;
                }

                @media (max-width: 480px) {
                    .navigation-buttons {
                        flex-direction: column;
                    }

                    .nav-btn {
                        justify-content: center;
                        width: 100%;
                        padding: 1rem;
                        font-size: 1rem;
                    }
                }

                /* 🤖 AI Doubt Solver Chat */
                .chat-fab {
                    position: fixed;
                    bottom: 2rem;
                    right: 2rem;
                    background: linear-gradient(135deg, #8b5cf6, #3b82f6);
                    border: none;
                    border-radius: 50px;
                    color: white;
                    padding: 0.85rem 1.25rem;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                    font-size: 0.9rem;
                    font-weight: 600;
                    box-shadow: 0 4px 20px rgba(139, 92, 246, 0.4);
                    z-index: 100;
                    transition: all 0.3s;
                }
                .chat-fab:hover { transform: translateY(-3px); box-shadow: 0 8px 25px rgba(139,92,246,0.5); }
                .chat-fab-label { font-size: 0.85rem; }

                .chat-panel {
                    position: fixed;
                    bottom: 5.5rem;
                    right: 2rem;
                    width: 340px;
                    max-height: 480px;
                    background: #1e293b;
                    border: 1px solid rgba(139,92,246,0.35);
                    border-radius: 18px;
                    display: flex;
                    flex-direction: column;
                    box-shadow: 0 20px 50px rgba(0,0,0,0.4);
                    z-index: 99;
                    overflow: hidden;
                }
                .chat-header {
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                    padding: 0.85rem 1rem;
                    background: linear-gradient(135deg, #8b5cf6, #3b82f6);
                    color: white;
                    font-weight: 700;
                    font-size: 0.95rem;
                }
                .chat-close {
                    margin-left: auto;
                    background: none;
                    border: none;
                    color: white;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    opacity: 0.8;
                }
                .chat-messages {
                    flex: 1;
                    overflow-y: auto;
                    padding: 1rem;
                    display: flex;
                    flex-direction: column;
                    gap: 0.75rem;
                }
                .chat-empty {
                    text-align: center;
                    color: #94a3b8;
                    padding: 1rem;
                    font-size: 0.9rem;
                }
                .chat-msg {
                    display: flex;
                    align-items: flex-start;
                    gap: 0.5rem;
                }
                .chat-msg.user { flex-direction: row-reverse; }
                .chat-avatar { font-size: 1.2rem; flex-shrink: 0; margin-top: 2px; }
                .chat-bubble {
                    background: rgba(255,255,255,0.08);
                    border-radius: 12px;
                    padding: 0.6rem 0.85rem;
                    font-size: 0.88rem;
                    line-height: 1.5;
                    max-width: 80%;
                    word-break: break-word;
                }
                .chat-msg.user .chat-bubble {
                    background: rgba(59,130,246,0.25);
                    border: 1px solid rgba(59,130,246,0.3);
                    color: #bfdbfe;
                }
                .chat-msg.ai .chat-bubble {
                    background: rgba(139,92,246,0.15);
                    border: 1px solid rgba(139,92,246,0.25);
                }
                .chat-typing { display: flex; gap: 4px; align-items: center; padding: 0.6rem 1rem; }
                .chat-typing span {
                    width: 7px; height: 7px;
                    background: #8b5cf6;
                    border-radius: 50%;
                    animation: chatBounce 1s infinite;
                }
                .chat-typing span:nth-child(2) { animation-delay: 0.15s; }
                .chat-typing span:nth-child(3) { animation-delay: 0.3s; }
                @keyframes chatBounce {
                    0%, 60%, 100% { transform: translateY(0); }
                    30% { transform: translateY(-6px); }
                }
                .chat-input-row {
                    display: flex;
                    gap: 0.5rem;
                    padding: 0.75rem;
                    border-top: 1px solid rgba(255,255,255,0.08);
                }
                .chat-input {
                    flex: 1;
                    background: rgba(255,255,255,0.07);
                    border: 1px solid rgba(255,255,255,0.12);
                    border-radius: 10px;
                    padding: 0.55rem 0.85rem;
                    color: #e2e8f0;
                    font-size: 0.88rem;
                    outline: none;
                }
                .chat-send {
                    background: linear-gradient(135deg, #8b5cf6, #3b82f6);
                    border: none;
                    border-radius: 10px;
                    color: white;
                    padding: 0.55rem 0.75rem;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                }
                .chat-send:disabled { opacity: 0.5; cursor: not-allowed; }

                @media (max-width: 480px) {
                    .chat-panel { width: calc(100vw - 2rem); right: 1rem; bottom: 5rem; }
                    .chat-fab { right: 1rem; bottom: 1rem; }
                }
            `}</style>
        </div>
    );
};

export default QuizPage;