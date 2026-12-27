import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { ChevronRight, ChevronLeft, Clock, Lightbulb, Sparkles, Bookmark, Home, ArrowLeft, MessageCircle, X, Send, PenTool, Trash2 } from 'lucide-react';
import dynamic from 'next/dynamic';
const SignatureCanvas = dynamic(() => import('react-signature-canvas'), { ssr: false, loading: () => <p role="status" style={{ color: 'var(--app-text)', padding: 16 }}>Loading rough pad…</p> });
import { apiPost } from '../lib/apiAuth';
import { toast } from '../lib/toast';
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
            updateDoc: fs.updateDoc,
            deleteField: fs.deleteField,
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
import {
    bookmarkKeyForQuestion,
    buildBookmarkValue,
    canonicalBookmarkDoc,
    hasLegacyBookmarkShape,
    isBookmarkedValue,
    legacyBookmarkDetails,
    loadBookmarkDetails,
    mergeBookmarkDetails,
    normalizeBookmarkFlags,
} from '../lib/bookmarks';
import { buildMistakePayload, mistakeDocId, mistakeReviewReset } from '../lib/mistakeBank';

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
    // Instant practice feedback: key -> {isCorrect, correctIndex,
    // correctAnswer, explanation, selectedIndex}. Jawab chunte hi
    // lock + green/red + solution turant (server quiz-check /
    // local bank). Timed mock/assessment is flow me nahi hain.
    const [checkedAnswers, setCheckedAnswers] = useState({});
    const [checkingKey, setCheckingKey] = useState('');
    const [checkError, setCheckError] = useState('');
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
    // Q5: rough pad ka typed-notes alternative (keyboard/SR ke liye).
    const [roughMode, setRoughMode] = useState('draw'); // draw | type
    const [roughNotes, setRoughNotes] = useState('');
    const [roughCleared, setRoughCleared] = useState(null); // undo ke liye dataURL/notes
    // Q2: beech quiz mein bahar jaane par confirm.
    const [leavingTo, setLeavingTo] = useState(null); // {label, go}
    const questionHeadingRef = useRef(null);
    const navFocusRef = useRef(false);
    const roughHeadingRef = useRef(null);
    const chatInputRef = useRef(null);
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
            if (bookmarksDoc.exists()) {
                const data = bookmarksDoc.data();
                // Dual-shape reader (DB-01): state hamesha {key: true}
                // flags (sirf UI state); object details snapshots
                // local cache mein bacha lo taaki legacy doc ki
                // migration write par `true` wale bookmarks cache
                // se bhar sakein. Server doc yahan rewrite NAHI
                // hota — migration pehli write par hoga.
                setBookmarks(normalizeBookmarkFlags(data));
                const legacy = legacyBookmarkDetails(data);
                if (Object.keys(legacy).length > 0) {
                    mergeBookmarkDetails(window.localStorage, currentUser.uid, legacy);
                }
            }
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
                    if (savedProgress.checked && typeof savedProgress.checked === 'object') {
                        setCheckedAnswers(savedProgress.checked);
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
            setError('This quiz could not be opened — its data looks incomplete. Start a fresh quiz from Practice, or go to your dashboard.');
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
                checked: checkedAnswers,
                currentIndex: currentQuestionIndex,
                deadlineMs: deadlineRef.current,
            }));
        } catch { /* quota: resume na mile, quiz chale */ }
    }, [quizData, userAnswers, checkedAnswers, currentQuestionIndex, submitResult]);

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
        // Next/Previous ke baad focus naye sawal par (pehli baar nahi).
        if (navFocusRef.current) {
            navFocusRef.current = false;
            questionHeadingRef.current?.focus();
        }
    }, [currentQuestionIndex, quizData]);

    // Q1: A-D / 1-4 keyboard shortcut (type karte waqt nahi).
    useEffect(() => {
        if (!quizData?.questions || submitResult || submitting) return undefined;
        const onKey = (e) => {
            const tag = e.target?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            const letters = ['a', 'b', 'c', 'd'];
            let idx = letters.indexOf(String(e.key).toLowerCase());
            if (idx === -1 && ['1', '2', '3', '4'].includes(e.key)) idx = Number(e.key) - 1;
            const q = quizData.questions[currentQuestionIndex];
            if (idx >= 0 && q?.options?.[idx] !== undefined) {
                handleAnswerSelect(getQuestionKey(q), q.options[idx], idx);
            }
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
        // handleAnswerSelect har render naya hai; deps asal gate hain.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [quizData, currentQuestionIndex, submitResult, submitting, userAnswers]);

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
            const { auth, db, collection, addDoc, doc, getDoc, setDoc, updateDoc, serverTimestamp } = await loadFirebaseDb();
            const currentUser = auth?.currentUser;
            if (!currentUser || !db) return false;
            const reviewDates = [
                new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
                new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
                new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
            ];
            // Bounded payload (DB-08): rules ke caps se mila hua,
            // lamba AI sawal truncate hoga, poora save deny nahi.
            const payload = buildMistakePayload({
                userId: currentUser.uid,
                // Rules allowlist mein aa gaya hai; lib sirf stable
                // non-temp id par field likhta hai (DB-04).
                questionId: question.id,
                question: question.question,
                options: question.options,
                correctAnswer: correctAnswer || '',
                userAnswer,
                explanation: explanation || '',
                subject: normalizeSubject(question.subject || quizData?.subject),
                topic: question.topic || 'Unknown',
                addedAt: serverTimestamp(),
                reviewDates,
            });
            // DB-04: stable id par deterministic doc — ek sawal ek
            // doc, dobara galat = duplicate nahi, review cycle
            // restart (sirf rules-allowed update fields se).
            const deterministicId = mistakeDocId(currentUser.uid, question.id);
            if (!deterministicId) {
                await addDoc(collection(db, 'mistakeBank'), payload);
                return true;
            }
            const mistakeRef = doc(db, 'mistakeBank', deterministicId);
            const existing = await getDoc(mistakeRef);
            if (existing.exists()) {
                await updateDoc(mistakeRef, mistakeReviewReset(reviewDates));
            } else {
                try {
                    await setDoc(mistakeRef, payload);
                } catch (createErr) {
                    // Race: doosre tab ne beech mein bana diya hoga —
                    // full-payload update rules deny karegi, isliye
                    // reset-update se ek baar aur koshish.
                    await updateDoc(mistakeRef, mistakeReviewReset(reviewDates)).catch(() => { throw createErr; });
                }
            }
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

    const handleAnswerSelect = async (questionId, option, optionIndex) => {
        if (submitResult || submitting) return;
        const currentQuestion = quizData.questions[currentQuestionIndex];
        if (!currentQuestion) return;
        const key = getQuestionKey(currentQuestion);
        // Ek baar check = lock. Reveal ke baad jawab nahi badlega.
        if (checkedAnswers[key] || checkingKey === key) return;
        setConfirmingFinish(false);
        setCheckError('');
        const timeSpent = questionStartTimeRef.current
            ? Math.round((Date.now() - questionStartTimeRef.current) / 1000)
            : 0;
        setQuestionTimings((prev) => ({ ...prev, [key]: (prev[key] || 0) + timeSpent }));
        questionStartTimeRef.current = Date.now();
        setUserAnswers((prev) => ({
            ...prev,
            [key]: { selectedIndex: optionIndex, answer: option },
        }));
        if (!quizData.sessionId) {
            // Local bank: key browser me hai, turant check.
            const correctIndex = currentQuestion.options
                ? currentQuestion.options.indexOf(currentQuestion.correctAnswer)
                : null;
            setCheckedAnswers((prev) => ({
                ...prev,
                [key]: {
                    isCorrect: option === currentQuestion.correctAnswer,
                    correctIndex,
                    correctAnswer: currentQuestion.correctAnswer || null,
                    explanation: currentQuestion.explanation || null,
                    selectedIndex: optionIndex,
                },
            }));
            return;
        }
        // Server quiz: key server par hai, quiz-check pehla jawab
        // lock karke turant sahi/galat + solution deta hai.
        setCheckingKey(key);
        try {
            const res = await apiPost(`${API_BASE_URL}/questions/quiz-check`, {
                sessionId: quizData.sessionId,
                questionId: currentQuestion.id,
                selectedIndex: optionIndex,
            });
            const row = res.data || {};
            const lockedIndex = typeof row.selectedIndex === 'number' ? row.selectedIndex : optionIndex;
            setUserAnswers((prev) => ({
                ...prev,
                [key]: {
                    selectedIndex: lockedIndex,
                    answer: currentQuestion.options?.[lockedIndex] ?? option,
                },
            }));
            setCheckedAnswers((prev) => ({
                ...prev,
                [key]: {
                    isCorrect: Boolean(row.isCorrect),
                    correctIndex: row.correctIndex ?? null,
                    correctAnswer: row.correctAnswer || null,
                    explanation: row.explanation || null,
                    selectedIndex: lockedIndex,
                },
            }));
        } catch (err) {
            // Check fail = lock nahi hua; jawab hata kar dobara try.
            setUserAnswers((prev) => {
                const next = { ...prev };
                delete next[key];
                return next;
            });
            setCheckError(apiErrorMessage(err, 'Answer could not be checked right now — tap your option again.'));
        } finally {
            setCheckingKey('');
        }
    };

    // Canonical bookmark write (DB-01 reconcile): server par
    // backend wala details object jaata hai {questionId,
    // question, options, correctAnswer, hint, explanation,
    // subject, topic, bookmarkedAtEpoch}, remove par field
    // delete — `true`/`false` kabhi nahi.
    // Legacy doc (true/false/legacy-object mix) mile toh poora
    // doc ek write mein canonical object shape mein badal do:
    // object details wahi se, `true` wale local cache se jahan
    // milein, warna minimal object. Canonical doc par single-key
    // merge hi rehta hai taaki dusre tab/device ke bookmarks na
    // udein aur offline queue bhi chale (transaction offline
    // nahi chalta).
    const saveBookmarkToFirebase = async (key, bookmarked, details) => {
        try {
            const { auth, db, doc, setDoc, getDoc, deleteField } = await loadFirebaseDb();
            const currentUser = auth?.currentUser;
            if (!currentUser || !db) return { ok: false };
            const bookmarksRef = doc(db, 'userBookmarks', currentUser.uid);
            let currentData = null;
            try {
                const snap = await getDoc(bookmarksRef);
                currentData = snap.exists() ? snap.data() : {};
            } catch {
                // Offline + cache nahi: canonical single-key write
                // queue kar do; rules legacy shapes transition
                // mein allow karti hain, isliye sync par deny
                // nahi hoga, aur agla online toggle baaki doc
                // migrate kar dega.
                currentData = null;
            }
            if (currentData && hasLegacyBookmarkShape(currentData)) {
                const detailsById = {
                    ...loadBookmarkDetails(window.localStorage, currentUser.uid),
                    ...legacyBookmarkDetails(currentData),
                    ...(bookmarked && details ? { [key]: details } : {}),
                };
                const { doc: canonical, overLimit } = canonicalBookmarkDoc(
                    currentData, key, bookmarked, detailsById
                );
                if (overLimit) return { ok: false, overLimit: true };
                mergeBookmarkDetails(
                    window.localStorage,
                    currentUser.uid,
                    { ...legacyBookmarkDetails(currentData), ...(bookmarked && details ? { [key]: details } : {}) },
                    bookmarked ? [] : [key]
                );
                await setDoc(bookmarksRef, canonical);
                return { ok: true };
            }
            if (currentData && bookmarked && !isBookmarkedValue(currentData[key])) {
                const { overLimit } = canonicalBookmarkDoc(
                    currentData, key, true, details ? { [key]: details } : {}
                );
                if (overLimit) return { ok: false, overLimit: true };
            }
            await setDoc(
                bookmarksRef,
                { [key]: bookmarked ? buildBookmarkValue(key, details) : deleteField() },
                { merge: true }
            );
            mergeBookmarkDetails(
                window.localStorage,
                currentUser.uid,
                bookmarked && details ? { [key]: details } : {},
                bookmarked ? [] : [key]
            );
            return { ok: true };
        } catch (err) {
            console.error('Error saving bookmark:', err);
            return { ok: false };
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
        const key = bookmarkKeyForQuestion(currentQuestion);
        const newBookmarkState = !isBookmarkedValue(bookmarks[key]);
        // Bookmark toggle progress NAHI bhejta (pehle teesri baar
        // count hota tha).
        setBookmarkNote('');
        if (!newBookmarkState) {
            const updated = { ...bookmarks };
            delete updated[key];
            setBookmarks(updated);
            const { ok } = await saveBookmarkToFirebase(key, false, null);
            if (!ok) {
                setBookmarks(bookmarks);
                setBookmarkNote('That bookmark could not be removed (you may be offline). It is still saved.');
                toast('Bookmark could not be removed. It is still saved.', 'error');
            } else {
                toast('Bookmark removed. Tap the bookmark icon again to save it back.', 'success');
            }
            return;
        }
        const known = submitResult?.resultsById.get(String(currentQuestion.id));
        const correctAnswer = known?.correctAnswer ||
            (known && known.correctIndex !== null && currentQuestion.options
                ? currentQuestion.options[known.correctIndex]
                : '') ||
            currentQuestion.correctAnswer || '';
        // Details server doc mein canonical object bankar jaate
        // hain (cross-device flashcards); local cache mein bhi
        // rehte hain legacy-migration bharne ke liye.
        const details = {
            question: currentQuestion.question,
            options: currentQuestion.options,
            correctAnswer,
            hint: currentQuestion.hint || '',
            explanation: known?.explanation || currentQuestion.explanation || '',
            subject: normalizeSubject(currentQuestion.subject || quizData.subject),
            topic: currentQuestion.topic || 'Unknown',
            bookmarkedAt: new Date().toISOString(),
            bookmarkedAtEpoch: Math.floor(Date.now() / 1000),
        };
        setBookmarks({ ...bookmarks, [key]: true });
        const { ok, overLimit } = await saveBookmarkToFirebase(key, true, details);
        if (!ok) {
            setBookmarks(bookmarks);
            if (overLimit) {
                setBookmarkNote('Bookmark limit reached (500). Remove some bookmarks in Revision first.');
                toast('Bookmark limit reached (500). Remove some bookmarks first.', 'error');
            } else {
                setBookmarkNote('That bookmark could not be saved (you may be offline). Tap the bookmark icon to try again.');
                toast('Bookmark could not be saved. Try again.', 'error');
            }
        } else {
            toast('Bookmarked. Find it later in Revision.', 'success');
        }
        } finally {
            bookmarkBusyRef.current = false;
            setBookmarkBusy(false);
        }
    };

    const goToNextQuestion = async () => {
        if (currentQuestionIndex < quizData.questions.length - 1) {
            navFocusRef.current = true;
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
            navFocusRef.current = true;
            setShowHint(false);
            setCurrentQuestionIndex((prev) => prev - 1);
        }
    };

    const goToDashboard = () => router.push('/dashboard');
    const goToPractice = () => router.push('/practice');
    const goToRevision = () => router.push('/revision');
    // Submit ke baad seedha jao; beech mein confirm (jawab save hain).
    const requestLeave = (label, go) => {
        if (submitResult) { go(); return; }
        setLeavingTo({ label, go });
    };

    const formatTime = (seconds) => {
        const minutes = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    };

    if (loading || !isAuthReady(authState)) {
        return (
            <main className="quiz-container" role="status" aria-label="Loading quiz">
                <Head>
                    <title>Loading quiz | JEE Solver</title>
                </Head>
                <div className="loading-spinner">
                    <p>Loading quiz questions…</p>
                    <div aria-hidden="true" style={{ display: 'grid', gap: 12, width: 'min(640px, 92vw)' }}>
                        <div className="skeleton" style={{ height: 90, borderRadius: 16, background: 'var(--app-card)' }} />
                        <div className="skeleton" style={{ height: 56, borderRadius: 12, background: 'var(--app-card)' }} />
                        <div className="skeleton" style={{ height: 56, borderRadius: 12, background: 'var(--app-card)' }} />
                    </div>
                </div>
                <style jsx>{`
                    .quiz-container {
                        min-height: 100vh;
                        background-color: var(--app-bg);
                        color: var(--app-ink);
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
                        border: 5px solid var(--app-border);
                        border-radius: 50%;
                        border-top-color: #2563EB;
                        animation: spin 1s ease-in-out infinite;
                    }
                    
                    @keyframes spin {
                        to { transform: rotate(360deg); }
                    }
                `}</style>
            </main>
        );
    }

    if (error) {
        return (
            <main className="quiz-container">
                <Head>
                    <title>Quiz could not load | JEE Solver</title>
                </Head>
                <div className="error-message" role="alert">
                    <h1 style={{ fontSize: '1.5rem', margin: 0 }}>This quiz could not load</h1>
                    <p>{error}</p>
                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
                        <button type="button" onClick={() => window.location.reload()}>Try again</button>
                        <button type="button" onClick={() => router.push('/practice')}>Go to practice</button>
                        <button type="button" onClick={() => router.push('/dashboard')}>Dashboard</button>
                    </div>
                </div>
                <style jsx>{`
                    .quiz-container {
                        min-height: 100vh;
                        background-color: var(--app-bg);
                        color: var(--app-ink);
                        display: flex;
                        justify-content: center;
                        align-items: center;
                    }
                    
                    .quiz-container { padding: 16px; box-sizing: border-box; }

                    .error-message {
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        gap: 1rem;
                        max-width: 480px;
                        padding: 24px 16px;
                        text-align: center;
                        overflow-wrap: anywhere;
                    }
                    
                    .error-message button {
                        min-height: 48px;
                        background: #2563eb;
                        color: white;
                        border: none;
                        padding: 0.75rem 1.5rem;
                        border-radius: 8px;
                        cursor: pointer;
                    }
                `}</style>
            </main>
        );
    }

    if (!quizData) {
        return (
            <main className="quiz-container">
                <Head>
                    <title>No quiz here | JEE Solver</title>
                </Head>
                <div className="error-message">
                    <h1 style={{ fontSize: '1.5rem' }}>No quiz is loaded</h1>
                    <p>There is no quiz to attempt on this page yet. Start one from Practice — it takes a few seconds to set up.</p>
                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
                        <button type="button" onClick={() => router.push('/practice')} style={{ minHeight: 48, padding: '12px 24px', borderRadius: 12, border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Go to practice</button>
                        <button type="button" onClick={() => router.push('/dashboard')} style={{ minHeight: 48, padding: '12px 24px', borderRadius: 12, border: '1px solid var(--app-border)', background: 'transparent', color: 'var(--app-ink)', fontWeight: 700, cursor: 'pointer' }}>Dashboard</button>
                    </div>
                </div>
                <style jsx>{`
                    .quiz-container {
                        min-height: 100vh;
                        background-color: var(--app-bg);
                        color: var(--app-ink);
                        display: flex;
                        justify-content: center;
                        align-items: center;
                        padding: 16px;
                        box-sizing: border-box;
                    }
                    .error-message {
                        max-width: 480px;
                        padding: 24px 16px;
                        text-align: center;
                        overflow-wrap: anywhere;
                    }
                `}</style>
            </main>
        );
    }

    const currentQuestion = quizData.questions[currentQuestionIndex];
    const currentQuestionKey = getQuestionKey(currentQuestion);
    const answered = userAnswers[currentQuestionKey];
    // Bookmark key answer key se alag ho sakti hai (temp_ id par
    // sawal ka text) — icon wahi key dekhe jo toggle likhta hai.
    const isBookmarked = isBookmarkedValue(bookmarks[bookmarkKeyForQuestion(currentQuestion)]);
    const progress = ((currentQuestionIndex + 1) / quizData.questions.length) * 100;
    const isFirstQuestion = currentQuestionIndex === 0;
    const isLastQuestion = currentQuestionIndex === quizData.questions.length - 1;

    return (
        <main className="quiz-container">
            <Head>
                <title>{`${quizData.quizTitle || 'AI quiz'} | JEE Solver`}</title>
            </Head>
            
            <div className="quiz-header">
                <div className="header-left">
                    <button type="button" className="back-button" onClick={() => requestLeave('Practice', goToPractice)} aria-label="Leave quiz and go back to practice" style={{ minWidth: 44, minHeight: 44 }}>
                        <ArrowLeft size={20} aria-hidden="true" />
                        <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>Practice</span>
                    </button>
                    <h1 className="quiz-title">{quizData.quizTitle}</h1>
                </div>
                <div className="header-right">
                    <button type="button" className="revision-button" aria-expanded={showRoughPad} onClick={() => { setShowRoughPad(!showRoughPad); if (!showRoughPad) setTimeout(() => roughHeadingRef.current?.focus(), 50); }} aria-label="Rough pad for working" style={{ minWidth: 44, minHeight: 44 }}>
                        <PenTool size={20} aria-hidden="true" />
                        <span className="header-label" style={{ fontSize: '0.85rem', fontWeight: 600 }}>Rough</span>
                    </button>
                    <div className="timer" role="timer" aria-label={`${formatTime(timeLeft)} remaining`} style={timeLeft <= 60 && !submitResult ? { color: 'var(--app-alert)', fontWeight: 800 } : timeLeft <= 300 && !submitResult ? { color: 'var(--app-amber-text)', fontWeight: 700 } : undefined}>
                        <Clock size={20} aria-hidden="true" />
                        <span>{formatTime(timeLeft)}</span>
                    </div>
                    <span role="status" className="sr-only">
                        {!submitResult && timeLeft <= 60 && timeLeft > 0 ? 'Less than 1 minute left. The quiz will submit automatically when time runs out.'
                            : !submitResult && timeLeft <= 300 && timeLeft > 240 ? 'About 5 minutes left.' : ''}
                    </span>
                    <button type="button" className="revision-button" onClick={() => requestLeave('Revision', goToRevision)} aria-label={`Leave quiz and view bookmarks, ${countEnabledFlags(bookmarks)} saved`} style={{ minWidth: 44, minHeight: 44 }}>
                        <Bookmark size={20} aria-hidden="true" />
                        <span className="bookmark-count" aria-hidden="true">{countEnabledFlags(bookmarks)}</span>
                    </button>
                    <button type="button" className="dashboard-button" onClick={() => requestLeave('Dashboard', goToDashboard)} aria-label="Leave quiz and go to dashboard" style={{ minWidth: 44, minHeight: 44 }}>
                        <Home size={20} aria-hidden="true" />
                        <span className="header-label" style={{ fontSize: '0.85rem', fontWeight: 600 }}>Home</span>
                    </button>
                </div>
            </div>

            {leavingTo && (
                <div role="alertdialog" aria-labelledby="quiz-leave-title" aria-describedby="quiz-leave-desc"
                    style={{ background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.45)', borderRadius: 12, padding: '14px 16px', marginBottom: '1rem' }}>
                    <p id="quiz-leave-title" style={{ margin: '0 0 6px', fontWeight: 800 }}>Leave this quiz?</p>
                    <p id="quiz-leave-desc" style={{ margin: '0 0 12px', color: 'var(--app-ink)' }}>
                        Your answers so far are saved on this device, so you can come back and resume.
                        The timer keeps running while you are away.
                    </p>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <button type="button" autoFocus onClick={() => setLeavingTo(null)}
                            style={{ minHeight: 48, padding: '12px 18px', borderRadius: 12, border: 'none', background: 'var(--app-blue)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                            Stay in quiz
                        </button>
                        <button type="button" onClick={() => { const go = leavingTo.go; setLeavingTo(null); go(); }}
                            style={{ minHeight: 48, padding: '12px 18px', borderRadius: 12, border: '1px solid var(--app-border)', background: 'transparent', color: 'var(--app-ink)', fontWeight: 700, cursor: 'pointer' }}>
                            Leave to {leavingTo.label}
                        </button>
                    </div>
                </div>
            )}

            {/* ✍️ Digital Rough Pad Modal */}
            {showRoughPad && (
                <div role="dialog" aria-modal="false" aria-label="Digital rough pad" style={{
                    position: 'fixed', top: '80px', right: '12px', width: 'min(400px, calc(100vw - 24px))', height: 'min(500px, calc(100vh - 96px))',
                    backgroundColor: 'var(--app-card)', border: '1px solid #334155', borderRadius: '12px',
                    zIndex: 9999, display: 'flex', flexDirection: 'column', overflow: 'hidden',
                    boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)'
                }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 15px', borderBottom: '1px solid #334155', backgroundColor: 'var(--app-bg)' }}>
                        <h3 ref={roughHeadingRef} tabIndex={-1} style={{ margin: 0, color: 'var(--app-ink)', fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '8px' }}><PenTool size={16} aria-hidden="true"/> Rough pad</h3>
                        <div style={{ display: 'flex', gap: '10px' }}>
                            <button type="button" className="icon-tap-target" aria-label="Clear rough pad" onClick={() => {
                                setRoughCleared({
                                    drawing: roughPadRef.current?.toDataURL ? roughPadRef.current.toDataURL() : null,
                                    notes: roughNotes,
                                });
                                roughPadRef.current?.clear();
                                setRoughNotes('');
                                toast('Rough pad cleared. Use Undo in the pad to bring it back.', 'success');
                            }} style={{ background: 'none', border: 'none', color: 'var(--app-alert)', cursor: 'pointer', minWidth: 44, minHeight: 44 }}><Trash2 size={18} aria-hidden="true" /></button>
                            <button type="button" className="icon-tap-target" aria-label="Close rough pad" onClick={() => setShowRoughPad(false)} style={{ background: 'none', border: 'none', color: 'var(--app-muted)', cursor: 'pointer', minWidth: 44, minHeight: 44 }}><X size={18} aria-hidden="true" /></button>
                        </div>
                    </div>
                    <div role="tablist" aria-label="Rough work mode" className="rough-tabs" style={{ display: 'flex', gap: 8, padding: '10px 15px 0' }}>
                        {[['draw', 'Draw'], ['type', 'Type notes']].map(([mode, label]) => (
                            <button key={mode} type="button" role="tab" aria-selected={roughMode === mode}
                                onClick={() => setRoughMode(mode)}
                                style={{ minHeight: 44, padding: '8px 16px', borderRadius: 999, border: '1px solid var(--app-border)', background: roughMode === mode ? 'var(--app-blue)' : 'transparent', color: roughMode === mode ? '#fff' : 'var(--app-ink)', fontWeight: 700, cursor: 'pointer' }}>
                                {label}
                            </button>
                        ))}
                        {roughCleared && (
                            <button type="button" onClick={() => {
                                if (roughCleared.drawing && roughPadRef.current?.fromDataURL) {
                                    roughPadRef.current.fromDataURL(roughCleared.drawing);
                                }
                                setRoughNotes(roughCleared.notes || '');
                                setRoughCleared(null);
                                toast('Rough work restored.', 'success');
                            }} style={{ minHeight: 44, padding: '8px 16px', borderRadius: 999, border: '1px solid var(--app-border)', background: 'transparent', color: 'var(--app-blue-text)', fontWeight: 700, cursor: 'pointer' }}>
                                Undo clear
                            </button>
                        )}
                    </div>
                    {roughMode === 'draw' ? (
                        <div style={{ flex: 1, backgroundColor: '#000000', cursor: 'crosshair' }}>
                            <SignatureCanvas ref={roughPadRef} penColor="#38bdf8" canvasProps={{ width: 400, height: 450, className: 'sigCanvas', style: { width: '100%', height: '100%' }, 'aria-label': 'Drawing area for rough work. Switch to Type notes if you use a keyboard.' }} />
                        </div>
                    ) : (
                        <div style={{ flex: 1, padding: 15, display: 'flex', flexDirection: 'column', gap: 8 }}>
                            <label htmlFor="quiz-rough-notes" style={{ color: 'var(--app-ink)', fontWeight: 600 }}>Typed rough notes</label>
                            <textarea
                                id="quiz-rough-notes" value={roughNotes}
                                onChange={(e) => setRoughNotes(e.target.value)}
                                rows={10} placeholder="Write your working here, step by step…"
                                aria-describedby="quiz-rough-notes-help"
                                style={{ flex: 1, borderRadius: 12, border: '1px solid var(--app-border)', background: 'var(--app-bg)', color: 'var(--app-ink)', padding: 12, fontSize: '1rem', lineHeight: 1.6 }}
                            />
                            <p id="quiz-rough-notes-help" style={{ margin: 0, color: 'var(--app-muted)', fontSize: '0.85rem' }}>
                                Notes stay while you move between questions in this quiz.
                            </p>
                        </div>
                    )}
                </div>
            )}

            <div className="progress-container">
                <div className="progress-bar" role="progressbar" aria-label="Quiz progress"
                    aria-valuemin={0} aria-valuemax={quizData.questions.length}
                    aria-valuenow={currentQuestionIndex + 1}
                    aria-valuetext={`Question ${currentQuestionIndex + 1} of ${quizData.questions.length}`}>
                    <div className="progress-fill" style={{width: `${progress}%`}}></div>
                </div>
                <span>Question {currentQuestionIndex + 1} of {quizData.questions.length} · {Object.keys(userAnswers).length} answered{submitting ? ' · Submitting…' : ''}</span>
            </div>

            {!quizData.sessionId && (
                <p role="note" style={{ color: 'var(--app-amber-text)', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.35)', borderRadius: 12, padding: '12px 16px', marginBottom: '1.5rem' }}>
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
                    <p role="alert" style={{ color: 'var(--app-amber-text)', fontSize: '0.9rem' }}>{bookmarkNote}</p>
                )}
                <h2 ref={questionHeadingRef} tabIndex={-1} className="question-text" style={{ whiteSpace: 'pre-wrap' }}>{currentQuestion.question}</h2>
                <p style={{ color: 'var(--app-muted)', fontSize: '0.85rem', margin: '0 0 10px' }}>
                    Choose one answer — it locks and the solution appears instantly. Keyboard: press A, B, C or D.
                </p>

                <div className="options-grid" role="radiogroup" aria-label="Answer options">
                    {currentQuestion.options.map((option, index) => {
                        const isSelected = answered?.selectedIndex === index;
                        const resultForQ = submitResult?.resultsById.get(String(currentQuestion.id))
                            || checkedAnswers[currentQuestionKey];
                        const revealed = Boolean(submitResult || checkedAnswers[currentQuestionKey]);
                        const isCorrectOption = revealed && (
                            resultForQ?.correctIndex !== null && resultForQ?.correctIndex !== undefined
                                ? index === resultForQ.correctIndex
                                : option === (resultForQ?.correctAnswer || currentQuestion.correctAnswer)
                        );
                        let buttonClass = 'option-btn';
                        if (revealed) {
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
                                role="radio"
                                aria-checked={isSelected}
                                aria-label={`Option ${'ABCD'[index] || index + 1}: ${option}${revealed && isCorrectOption ? ' (correct answer)' : ''}${revealed && isSelected && !isCorrectOption ? ' (your answer, incorrect)' : ''}`}
                                onClick={() => handleAnswerSelect(currentQuestionKey, option, index)}
                                disabled={revealed || submitting || checkingKey === currentQuestionKey}
                                style={{ minHeight: 52, textAlign: 'left' }}
                            >
                                <span aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 30, height: 30, borderRadius: '50%', border: '2px solid currentColor', fontWeight: 800, marginRight: 10, flexShrink: 0 }}>
                                    {'ABCD'[index] || index + 1}
                                </span>
                                {option}
                                {revealed && isCorrectOption && (
                                    <span className="correct-indicator"> ✓ Correct answer</span>
                                )}
                                {revealed && isSelected && !isCorrectOption && (
                                    <span className="incorrect-indicator"> ✗ Your answer</span>
                                )}
                            </button>
                        );
                    })}
                </div>

                {!currentQuestion.hint && quizData.sessionId && !submitResult && (
                    <p style={{ color: 'var(--app-muted)', fontSize: '0.88rem', textAlign: 'center', margin: '1rem 0' }}>
                        Hints are not included in server-scored quizzes (the answer key stays on the server). Stuck? Use Ask AI below.
                    </p>
                )}
                {currentQuestion.hint && (
                <div className="hint-section">
                    <button type="button" className="hint-btn" aria-expanded={showHint} aria-controls="quiz-hint" onClick={() => setShowHint(!showHint)} style={{ minHeight: 44 }}>
                        <Lightbulb size={18} aria-hidden="true" />
                        {showHint ? 'Hide hint' : 'Show hint'}
                    </button>
                    {showHint && (
                        <div className="hint-content" id="quiz-hint">
                            <strong>Hint:</strong> {currentQuestion.hint}
                        </div>
                    )}
                </div>
                )}
                
                <div className="explanation-section">
                    {checkingKey === currentQuestionKey && (
                        <p role="status" style={{ fontWeight: 700, color: 'var(--app-blue-text)' }}>Checking your answer…</p>
                    )}
                    {checkError && (
                        <p role="alert" style={{ color: 'var(--app-alert)', fontWeight: 600 }}>{checkError}</p>
                    )}
                    {!submitResult && checkedAnswers[currentQuestionKey] && (() => {
                        const r = checkedAnswers[currentQuestionKey];
                        const expl = r.explanation || currentQuestion.explanation;
                        return (
                            <div role="status" aria-live="polite" style={{ border: `2px solid ${r.isCorrect ? '#15803d' : '#dc2626'}`, background: r.isCorrect ? 'var(--app-teal-soft)' : 'var(--app-alert-soft)', borderRadius: 14, padding: '14px 16px', marginBottom: 12 }}>
                                <p style={{ margin: '0 0 6px', fontWeight: 800, fontSize: '1.05rem', color: 'var(--app-ink)' }}>
                                    {r.isCorrect ? '✓ Correct!' : `✗ Not quite — correct answer: ${r.correctAnswer || currentQuestion.options?.[r.correctIndex] || ''}`}
                                </p>
                                <p style={{ margin: 0, color: 'var(--app-ink)', lineHeight: 1.7 }}>
                                    <strong>Solution:</strong>{' '}
                                    {expl ? expl.replace(/\*\*/g, '') : 'Solution is not available for this question yet.'}
                                </p>
                            </div>
                        );
                    })()}
                    {submitResult && (() => {
                        const r = submitResult.resultsById.get(String(currentQuestion.id));
                        const expl = r?.explanation || currentQuestion.explanation;
                        return (
                            <>
                                <div className="explanation-header">
                                    <Sparkles size={24} className="explanation-icon" />
                                    <h3>{answered ? (r?.isCorrect ? 'Correct!' : 'Not quite') : 'Not attempted'} — Explanation</h3>
                                </div>
                                {answered && !r?.isCorrect && (
                                    <p role="status" style={{ fontWeight: 800, color: 'var(--app-ink)' }}>
                                        ✗ Correct answer: {r?.correctAnswer || currentQuestion.options?.[r?.correctIndex] || currentQuestion.correctAnswer || ''}
                                    </p>
                                )}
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
                        <p role="alert" style={{ color: 'var(--app-amber-text)', fontSize: '0.9rem' }}>{mistakeNote}</p>
                    )}
                    {historyNote && (
                        <p role="status" style={{ color: 'var(--app-muted)', fontSize: '0.9rem' }}>{historyNote}</p>
                    )}
                    {(historySaveState === 'failed' || historySaveState === 'saving') && (
                        <p>
                            <button type="button" onClick={retryHistorySave}
                                disabled={historySaveState === 'saving'}
                                aria-busy={historySaveState === 'saving'}
                                style={{ background: '#2563eb', color: '#fff', border: 'none', borderRadius: 10, padding: '10px 18px', fontWeight: 700, cursor: historySaveState === 'saving' ? 'wait' : 'pointer', opacity: 1 }}>
                                {historySaveState === 'saving' ? 'Saving…' : 'Retry saving to history'}
                            </button>
                        </p>
                    )}
                    {submitError && (
                        <p role="alert" style={{ color: 'var(--app-alert)', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: 12, padding: '12px 16px' }}>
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
                                <> <button type="button" onClick={() => router.push('/results')} style={{ background: 'none', border: 'none', color: 'var(--app-teal)', fontWeight: 700, cursor: 'pointer', textDecoration: 'underline', padding: '0 4px' }}>View result in your history</button></>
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
                                Practice more
                                <ChevronRight size={20} />
                            </button>
                        ) : (
                            <button
                                type="button"
                                className="nav-btn next-btn"
                                onClick={goToNextQuestion}
                                disabled={submitting}
                            >
                                {isLastQuestion ? (submitting ? 'Submitting…' : submitError ? 'Retry submit' : confirmingFinish ? `Submit now? ${quizData.questions.length - Object.keys(userAnswers).length} unanswered will score 0 — tap again to confirm` : 'Finish Quiz') : 'Next Question'}
                                <ChevronRight size={20} />
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* 🤖 AI Doubt Solver - Floating Chat */}
            <button type="button"
                className="chat-fab"
                aria-expanded={chatOpen}
                onClick={() => { setChatOpen(o => !o); if (!chatOpen) setTimeout(() => chatInputRef.current?.focus(), 60); }}
                aria-label="Ask AI tutor about this question"
                style={{ minWidth: 52, minHeight: 52, marginBottom: 72 }}
            >
                {chatOpen ? <X size={22} /> : <MessageCircle size={22} />}
                {!chatOpen && <span className="chat-fab-label">Ask AI</span>}
            </button>

            {chatOpen && (
                <div className="chat-panel" role="dialog" aria-modal="false" aria-label="AI doubt solver" style={{ marginBottom: 72 }}>
                    <div className="chat-header">
                        <Sparkles size={16} />
                        <span>AI doubt solver</span>
                        <button type="button" aria-label="Close AI tutor" onClick={() => setChatOpen(false)} className="chat-close icon-tap-target"><X size={16} /></button>
                    </div>
                    <div className="chat-messages" aria-live="polite">
                        {chatMessages.length === 0 && (
                            <div className="chat-empty">
                                <p>Ask me anything about this question.</p>
                                <p style={{ fontSize: '0.85rem', marginTop: '0.4rem', color: 'var(--app-muted)' }}>For example: &quot;Why is option B wrong?&quot; or &quot;Explain the concept used here&quot;</p>
                            </div>
                        )}
                        {chatMessages.map((msg, i) => (
                            <div key={i} className={`chat-msg ${msg.role}`}>
                                {msg.role === 'ai' && <span aria-hidden="true" className="chat-avatar">🤖</span>}
                                <div className="chat-bubble">{msg.text}</div>
                                {msg.role === 'user' && <span aria-hidden="true" className="chat-avatar">👤</span>}
                            </div>
                        ))}
                        {chatLoading && (
                            <div className="chat-msg ai">
                                <span aria-hidden="true" className="chat-avatar">🤖</span>
                                <div className="chat-bubble chat-typing" role="status" aria-label="AI tutor is thinking">
                                    <span className="sr-only">AI tutor is thinking…</span>
                                    <span aria-hidden="true"></span><span aria-hidden="true"></span><span aria-hidden="true"></span>
                                </div>
                            </div>
                        )}
                        <div ref={chatEndRef} />
                    </div>
                    <div className="chat-input-row">
                        <label className="sr-only" htmlFor="quiz-chat-input">Ask the AI tutor</label>
                        <input
                            id="quiz-chat-input"
                            ref={chatInputRef}
                            type="text"
                            value={chatInput}
                            maxLength={1000}
                            autoComplete="off"
                            onChange={e => setChatInput(e.target.value)}
                            onKeyDown={e => e.key === 'Enter' && sendChatMessage()}
                            placeholder="Type your doubt…"
                            aria-describedby="quiz-chat-help"
                            className="chat-input"
                            style={{ minHeight: 48 }}
                        />
                        <button type="button" aria-label="Send question to AI tutor" onClick={sendChatMessage} disabled={chatLoading || !chatInput.trim()} aria-busy={chatLoading} className="chat-send" style={{ minWidth: 48, minHeight: 48 }}>
                            <Send size={16} />
                        </button>
                    </div>
                    <p id="quiz-chat-help" style={{ margin: '6px 12px 10px', color: 'var(--app-muted)', fontSize: '0.8rem' }}>
                        Up to 1000 characters. The tutor explains — it does not submit your answer.
                    </p>
                </div>
            )}

            <style jsx>{`
                :root {
                    --primary-bg: var(--app-bg);
                    --card-bg: var(--app-card);
                    --border-color: var(--app-border);
                    --primary-text: var(--app-ink);
                    --secondary-text: var(--app-muted);
                    --accent-blue: #2563EB;
                    --accent-green: var(--app-teal);
                    --accent-red: var(--app-alert);
                    --accent-yellow: var(--app-amber-text);
                    --accent-purple: var(--app-blue-text);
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
                    background: var(--app-card);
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
                    background: var(--app-card-2);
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
                    background: var(--app-amber);
                    color: #000;
                    border-radius: 50%;
                    width: 18px;
                    height: 18px;
                    font-size: 0.75rem;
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
                    background: linear-gradient(to right, var(--app-blue-text), var(--app-teal));
                    -webkit-background-clip: text;
                    -webkit-text-fill-color: transparent;
                    margin: 0;
                }

                .timer {
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                    padding: 0.75rem 1.5rem;
                    background: rgba(37, 99, 235, 0.1);
                    border-radius: 12px;
                    font-size: 1.1rem;
                    font-weight: 600;
                    color: var(--app-blue-text);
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
                    background: var(--app-card-2);
                    border-radius: 4px;
                    overflow: hidden;
                }

                .progress-fill {
                    height: 100%;
                    background: linear-gradient(to right, var(--app-blue-text), var(--app-teal));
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
                    background: linear-gradient(to right, var(--app-blue-text), var(--app-teal));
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

                    .header-left {
                        flex-wrap: wrap;
                        gap: 0.5rem;
                        min-width: 0;
                    }

                    .header-right {
                        flex-wrap: wrap;
                        gap: 0.5rem;
                        justify-content: flex-start;
                    }

                    .header-label { display: none; }

                    .timer {
                        padding: 0.5rem 0.75rem;
                        font-size: 1rem;
                        gap: 0.35rem;
                    }

                    .quiz-title { overflow-wrap: anywhere; min-width: 0; }
                }

                .question-text, .option-btn, .explanation-content,
                .hint-content, .chat-bubble {
                    overflow-wrap: anywhere;
                }

                .rough-tabs { flex-wrap: wrap; }

                .option-btn {
                    padding: 1.25rem;
                    border: 2px solid var(--app-border);
                    border-radius: 12px;
                    background: var(--app-card);
                    color: var(--primary-text);
                    text-align: left;
                    font-size: 1rem;
                    cursor: pointer;
                    transition: all 0.3s ease;
                }

                .option-btn:hover {
                    border-color: var(--accent-blue);
                    background: rgba(37, 99, 235, 0.1);
                    transform: translateY(-2px);
                }

                .option-btn.selected { background: rgba(37, 99, 235,0.18); border-color: var(--app-blue-text); }
                .option-btn.correct { border: 3px solid #15803d; background: var(--app-teal-soft); color: var(--app-ink); font-weight: 700; }

                .option-btn.incorrect { border: 3px solid #dc2626; background: var(--app-alert-soft); color: var(--app-ink); font-weight: 700; }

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
                    background: rgba(37, 99, 235, 0.1);
                }

                .hint-content {
                    margin-top: 1rem;
                    padding: 1.25rem;
                    background: rgba(37, 99, 235, 0.1);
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
                    background: var(--app-card-2);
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
                    position: sticky;
                    bottom: calc(10px + env(safe-area-inset-bottom));
                    z-index: 60;
                    background: var(--app-card);
                    border: 1px solid var(--app-border);
                    border-radius: 16px;
                    padding: 10px;
                    box-shadow: 0 12px 32px rgba(15, 23, 42, 0.22);
                }

                .nav-btn {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    min-height: 52px;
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
                    background: var(--app-card-2);
                    color: var(--primary-text);
                }

                .prev-btn:hover:not(:disabled) {
                    background: rgba(255, 255, 255, 0.2);
                }

                .prev-btn:disabled {
                    color: var(--app-muted);
                    cursor: not-allowed;
                }

                .next-btn {
                    background: #1d4ed8;
                    color: #ffffff;
                    flex: 1;
                    font-weight: 800;
                    font-size: 1.05rem;
                    box-shadow: 0 6px 18px rgba(29, 78, 216, 0.35);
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
                        flex-direction: row;
                    }
                    .prev-btn { flex: 0 0 auto; }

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
                    background: linear-gradient(135deg, var(--app-blue), #2563EB);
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
                    box-shadow: 0 4px 20px rgba(37, 99, 235, 0.4);
                    z-index: 100;
                    transition: all 0.3s;
                }
                .chat-fab:hover { transform: translateY(-3px); box-shadow: 0 8px 25px rgba(37, 99, 235,0.5); }
                .chat-fab-label { font-size: 0.85rem; }

                .chat-panel {
                    position: fixed;
                    bottom: 5.5rem;
                    right: 2rem;
                    width: 340px;
                    max-height: 480px;
                    background: var(--app-card);
                    border: 1px solid rgba(37, 99, 235,0.35);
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
                    background: linear-gradient(135deg, var(--app-blue), #2563EB);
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
                    color: var(--app-muted);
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
                    background: var(--app-card);
                    border-radius: 12px;
                    padding: 0.6rem 0.85rem;
                    font-size: 0.88rem;
                    line-height: 1.5;
                    max-width: 80%;
                    word-break: break-word;
                }
                .chat-msg.user .chat-bubble {
                    background: rgba(37, 99, 235,0.25);
                    border: 1px solid rgba(37, 99, 235,0.3);
                    color: var(--app-blue-text);
                }
                .chat-msg.ai .chat-bubble {
                    background: rgba(37, 99, 235,0.15);
                    border: 1px solid rgba(37, 99, 235,0.25);
                }
                .chat-typing { display: flex; gap: 4px; align-items: center; padding: 0.6rem 1rem; }
                .chat-typing span {
                    width: 7px; height: 7px;
                    background: var(--app-blue);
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
                    background: var(--app-card);
                    border: 1px solid var(--app-border);
                    border-radius: 10px;
                    padding: 0.55rem 0.85rem;
                    color: var(--app-ink);
                    font-size: 0.88rem;
                    outline: none;
                }
                .chat-send {
                    background: linear-gradient(135deg, var(--app-blue), #2563EB);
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
                    .chat-input { font-size: 16px; min-width: 0; }
                }
            `}</style>
        </main>
    );
};

export default QuizPage;