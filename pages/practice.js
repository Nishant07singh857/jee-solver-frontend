import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import React, { useState, useEffect, useRef, useSyncExternalStore, useCallback } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { gsap } from 'gsap';
import { Atom, FlaskConical, Sigma, PlayCircle, FileText, Target, Loader, BookOpen, Award, Calendar, Database, WifiOff } from 'lucide-react';
import { apiGet, apiPost } from '../lib/apiAuth';
import { API_BASE_URL } from '../lib/config';
import { cachedFetch } from '../lib/clientCache';
import { isOnline } from '../lib/onlineStatus';
import { subjectFromQuery } from '../lib/uiLogic';
import {
    bankQuizStartPlan,
    buildBankQuizRequest,
    buildGenerateQuizRequest,
    buildLocalBankQuizData,
} from '../lib/quizContract';
import { getCurrentUid } from '../lib/sessionCleanup';
import { apiErrorMessage } from '../lib/backendError';
import { toast } from '../lib/toast';
import PageHeader from '../components/PageHeader';

// Import your JSON question data
import physicsQuestions from '../data/physicsQuestions.json';
import chemistryQuestions from '../data/chemistryQuestions.json';
import mathsQuestions from '../data/mathsQuestions.json';

const SUBJECT_QUESTION_BANKS = {
    Physics: physicsQuestions,
    Chemistry: chemistryQuestions,
    Maths: mathsQuestions,
};

const SUBJECTS = [
    { name: 'Physics', icon: <Atom size={48} />, color: 'text-[var(--app-blue-text)]' },
    { name: 'Chemistry', icon: <FlaskConical size={48} />, color: 'text-[var(--app-teal)]' },
    { name: 'Maths', icon: <Sigma size={48} />, color: 'text-[var(--app-amber-text)]' },
];

const PRACTICE_MODES = [
    { name: 'Quick Quiz', mode: 'quick', description: 'A short, 5-question quiz on random topics.', icon: <PlayCircle size={24} /> },
    { name: 'Topic-wise Practice', mode: 'topic', description: 'A 10-question quiz on your chosen topic.', icon: <Target size={24} /> },
    { name: 'Full Mock Test', mode: 'full', description: 'A 30-question test simulating a full exam section.', icon: <FileText size={24} /> },
    { name: 'PYQ-Style Practice', mode: 'pyq', description: 'AI-generated questions in the style of past JEE papers, by year. These are not the actual exam papers.', icon: <BookOpen size={24} /> },
    { name: 'Coaching-Style Papers', mode: 'coaching', description: 'AI-generated practice in the style of coaching test papers. Not actual papers from any institute.', icon: <Award size={24} /> },
    { name: 'Built-in Question Bank', mode: 'json', description: 'Our built-in bank: 162 questions (60 Physics, 60 Chemistry, 42 Maths — 3 for every JEE Main syllabus chapter) with explanations — instant load, no AI. Online, your progress is recorded; offline practice is not.', icon: <Database size={24} /> },
    { name: 'Offline Questions', mode: 'offline', description: 'Bundled questions with full explanations — works offline once the app has loaded. No AI.', icon: <WifiOff size={24} /> },
];

const PYQ_YEARS = [2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017];
const COACHING_INSTITUTES = ['FIITJEE', 'Allen', 'Resonance', 'Vibrant Academy', 'Motion', 'Aakash'];
// JSON_YEARS is now computed dynamically inside the component based on selected subject

// Use environment variable for backend URL with fallback


const PracticePage = () => {
    const authState = useAuthGuard();
    const [step, setStep] = useState(1);
    const [selectedSubject, setSelectedSubject] = useState(null);
    const [selectedMode, setSelectedMode] = useState(null);
    // Ek hi load wala niyam (user report 2026-12-27): `loading`
    // SIRF asal quiz-start (AI generate / bank session) par true
    // hota hai. Subject choose karna sirf static topics list hai —
    // woh background me aati hai, poori screen par "Generating AI
    // questions" overlay kabhi nahi dikhata.
    const [topicsState, setTopicsState] = useState({ status: 'idle', subject: null, topics: [] });
    const [loading, setLoading] = useState(false);
    const [loadingKind, setLoadingKind] = useState(null); // 'ai' | 'bank'
    // Synchronous lock: setState async hai, tez double-tap par dono
    // click `loading === false` dekh kar do AI call bhej sakte the.
    const startLockRef = useRef(false);
    const [error, setError] = useState('');
    // P2: generation cancel + elapsed; P3: error par asal Retry.
    const generationRef = useRef(0);
    const [lastAttempt, setLastAttempt] = useState(null);
    const [elapsed, setElapsed] = useState(0);
    useEffect(() => {
        if (!loading) return undefined;
        const started = Date.now();
        const t = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
        return () => clearInterval(t);
    }, [loading]);
    const cancelLoading = () => {
        generationRef.current += 1;
        startLockRef.current = false;
        setLoading(false);
        setLoadingKind(null);
        toast('Quiz generation cancelled. Pick a mode whenever you are ready.', 'success');
    };
    // SSR par false, hydration ke baad true — setState-in-effect ke bina.
    const isClient = useSyncExternalStore(() => () => {}, () => true, () => false);
    const [navigationStack, setNavigationStack] = useState([]);
    const router = useRouter();

    useEffect(() => {
        if (!isClient || !isAuthReady(authState)) return undefined;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
        const tween = gsap.fromTo('.step-container',
            { opacity: 0, y: 20 },
            { opacity: 1, y: 0, duration: 0.7, ease: 'power3.out', clearProps: 'opacity,transform' });
        return () => tween.kill();
    }, [step, isClient, authState]);

    const querySubjectHandledRef = useRef(false);
    const topicsRequestRef = useRef(0);
    // Topics static syllabus hai: 5-minute cache + in-flight dedupe
    // (clientCache). Background fetch — screen kabhi block nahi hoti.
    const fetchTopics = useCallback(async (subjectName) => {
        const requestId = ++topicsRequestRef.current;
        setTopicsState((prev) => (prev.subject === subjectName && prev.status === 'ready'
            ? prev
            : { status: 'loading', subject: subjectName, topics: [] }));
        try {
            const data = await cachedFetch(`topics:${subjectName}`, 300000, async () => {
                const response = await apiGet(`${API_BASE_URL}/questions/topics?subject=${subjectName}`);
                return response.data;
            });
            if (topicsRequestRef.current !== requestId) return;
            setTopicsState({ status: 'ready', subject: subjectName, topics: Array.isArray(data?.topics) ? data.topics : [] });
        } catch (err) {
            if (topicsRequestRef.current !== requestId) return;
            console.error(err);
            setTopicsState({ status: 'error', subject: subjectName, topics: [] });
        }
    }, []);

    // Page khulte hi teeno subject ke topics + quiz page prefetch:
    // choose karte waqt kuch load hi na karna pade.
    useEffect(() => {
        if (!isClient || !isAuthReady(authState)) return undefined;
        router.prefetch('/quiz').catch(() => {});
        const prefetch = () => {
            SUBJECTS.forEach((subject) => {
                cachedFetch(`topics:${subject.name}`, 300000, async () => {
                    const response = await apiGet(`${API_BASE_URL}/questions/topics?subject=${subject.name}`);
                    return response.data;
                }).catch(() => { /* asal select par dobara try hoga */ });
            });
        };
        const idle = window.requestIdleCallback
            ? window.requestIdleCallback(prefetch, { timeout: 2000 })
            : window.setTimeout(prefetch, 300);
        return () => {
            if (window.cancelIdleCallback && window.requestIdleCallback) window.cancelIdleCallback(idle);
            else window.clearTimeout(idle);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isClient, authState]);

    const handleSubjectSelect = useCallback((subject) => {
        if (startLockRef.current) return;
        setLastAttempt({ kind: 'subject', subject });
        setSelectedSubject(subject);
        setError('');
        // Turant agla step — koi loading overlay nahi. Topics
        // background me; Topic-wise mode chuna toh tab tak ready.
        setNavigationStack((prev) => (step === 1 ? [...prev, step] : prev));
        setStep(2);
        fetchTopics(subject.name);
    }, [fetchTopics, step]);

    useEffect(() => {
        if (!router.isReady || !isAuthReady(authState) || querySubjectHandledRef.current) return;
        const name = subjectFromQuery(router.query.subject, SUBJECTS.map((subject) => subject.name));
        if (!name) return;
        querySubjectHandledRef.current = true;
        const subject = SUBJECTS.find((item) => item.name === name);
        // Deep link is external input; run the selection once.
        if (subject) handleSubjectSelect(subject);
    }, [router.isReady, router.query.subject, authState, handleSubjectSelect]);

    const handleModeSelect = (mode) => {
        setSelectedMode(mode);
        setNavigationStack((prev) => [...prev, step]);
        
        if (mode.mode === 'offline') {
            router.push('/offline-quiz');
        } else if (mode.mode === 'topic') {
            setStep(3);
        } else if (mode.mode === 'pyq') {
            setStep(4);
        } else if (mode.mode === 'coaching') {
            setStep(5);
        } else if (mode.mode === 'json') {
            setStep(6);
        } else {
            startQuiz(mode, "random");
        }
    };

    const handleTopicSelect = (topic) => {
        setNavigationStack((prev) => [...prev, step]);
        startQuiz(selectedMode, topic);
    };

    const handleYearSelect = (year) => {
        setNavigationStack((prev) => [...prev, step]);
        startQuiz(selectedMode, `pyq_${year}`);
    };

    const handleInstituteSelect = (institute) => {
        setNavigationStack((prev) => [...prev, step]);
        startQuiz(selectedMode, `coaching_${institute}`);
    };

    const handleJsonYearSelect = async (year) => {
        if (startLockRef.current) return; // double-tap par do session nahi
        startLockRef.current = true;
        setLastAttempt({ kind: 'bank', year });
        setNavigationStack((prev) => [...prev, step]);
        setLoadingKind('bank');
        setElapsed(0);
        setLoading(true);
        setError('');

        const subject = selectedSubject.name;
        // Local bank sirf offline fallback ke liye hai (aur year
        // list yahin se banti hai). Online asal rasta server
        // session hai: bank-quiz -> quiz-submit, progress
        // server-scored (QA flag 2026-12-23).
        const bank = SUBJECT_QUESTION_BANKS[subject] || {};
        const localQuestions = bank[String(year)] || [];
        if (localQuestions.length === 0) {
            setError(`No built-in questions for ${subject} ${year} yet. Pick another year, or use Quick Quiz instead.`);
            startLockRef.current = false;
            setLoading(false);
            setLoadingKind(null);
            return;
        }

        const startLocal = async () => {
            // Ek sitting = zyada se zyada 25 sawal (server bank-quiz
            // jaisa hi cap); bade set se random sample.
            const sitting = localQuestions.length > 25
                ? [...localQuestions].sort(() => Math.random() - 0.5).slice(0, 25)
                : localQuestions;
            const quizData = buildLocalBankQuizData({
                subject, year, questions: sitting,
            });
            sessionStorage.setItem('currentQuiz', JSON.stringify({ ...quizData, ownerUid: getCurrentUid() }));
            // Navigation pura hone tak overlay rakho: pehle overlay
            // hat-ta, practice page flash hota, phir quiz page apna
            // "Loading quiz…" dikhata — wahi doosra load lagta tha.
            await router.push('/quiz');
        };

        let navigated = false;
        try {
            if (bankQuizStartPlan(isOnline()) === 'local') {
                // Offline: imaandaar client-scored practice; quiz
                // page saaf kehta hai progress record nahi hoga.
                await startLocal();
                navigated = true;
                return;
            }
            const response = await apiPost(
                `${API_BASE_URL}/questions/bank-quiz`,
                buildBankQuizRequest(subject, year)
            );
            sessionStorage.setItem('currentQuiz', JSON.stringify({ ...response.data, ownerUid: getCurrentUid() }));
            await router.push('/quiz');
            navigated = true;
        } catch (err) {
            if (err.code === 'AUTH_REQUIRED') {
                setError(err.message);
                console.error(err);
                return;
            }
            // Server na mile toh practice ruke nahi, lekin chup-chaap
            // downgrade bhi nahi: local mode offlinePractice mark
            // hota hai aur quiz page progress-na-record hone ki baat
            // pehle hi dikha deta hai.
            console.error('Bank quiz server start failed, local fallback:', err);
            try {
                await startLocal();
                navigated = true;
            } catch (navErr) {
                console.error(navErr);
                setError('The quiz could not open. Tap Try again.');
            }
        } finally {
            if (!navigated) {
                startLockRef.current = false;
                setLoading(false);
                setLoadingKind(null);
            }
        }
    };
    
    const startQuiz = async (mode, topic) => {
        if (startLockRef.current) return; // double-submit: ek hi generate-quiz call
        startLockRef.current = true;
        setLastAttempt({ kind: 'quiz', mode, topic });
        const generation = ++generationRef.current;
        setLoadingKind('ai');
        setElapsed(0);
        setLoading(true);
        setError('');
        let navigated = false;
        try {
            // PYQ/coaching UI modes backend enum mein nahi hain;
            // buildGenerateQuizRequest unhe topic mode par map karta
            // hai (pehle har PYQ/coaching request 422 hoti thi).
            const request = buildGenerateQuizRequest({
                subject: selectedSubject.name,
                mode: mode.mode,
                topic,
            });
            const response = await apiPost(`${API_BASE_URL}/questions/generate-quiz`, {
                subject: request.subject,
                mode: request.mode,
                topic: request.topic,
            });
            if (generation !== generationRef.current) return; // cancel ho gaya tha
            sessionStorage.setItem('currentQuiz', JSON.stringify({
                ...response.data,
                quizTitle: request.quizTitle || response.data.quizTitle,
                uiMode: request.uiMode,
                ownerUid: getCurrentUid(),
            }));
            toast('Your quiz is ready. Good luck!', 'success');
            // Overlay navigation pura hone tak: beech me practice
            // page flash + quiz page ka doosra loading nahi.
            await router.push('/quiz');
            navigated = true;
        } catch (err) {
            if (generation === generationRef.current) {
                setError(apiErrorMessage(err, 'That quiz could not be generated. Check your connection and tap Try again, or choose the built-in question bank, which loads instantly.'));
            }
            console.error(err);
        } finally {
            if (!navigated && generation === generationRef.current) {
                startLockRef.current = false;
                setLoading(false);
                setLoadingKind(null);
            }
        }
    };

    const goBack = () => {
        if (navigationStack.length > 0) {
            const previousStep = navigationStack[navigationStack.length - 1];
            setNavigationStack((prev) => prev.slice(0, -1));
            setStep(previousStep);
            setError('');
        } else {
            router.push('/dashboard');
        }
    };

    if (!isAuthReady(authState)) {
        return (
            <main role="status" style={{ minHeight: '100vh', background: 'var(--app-bg)', color: 'var(--app-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Inter', sans-serif", padding: 24, textAlign: 'center' }}>
                <Head>
                    <title>Start practice | JEE Solver</title>
                </Head>
                <p>Checking your sign-in…</p>
            </main>
        );
    }

    return (
        <>
            <Head>
                <title>Start practice | JEE Solver</title>
                <style>{`
                    * {
                        margin: 0;
                        padding: 0;
                        box-sizing: border-box;
                    }
                    
                    body {
                        font-family: 'Inter', sans-serif;
                        background-color: var(--app-bg);
                        color: var(--app-ink);
                        overflow-x: hidden;
                    }
                    
                    .app-container {
                        min-height: 100vh;
                        padding: 1rem;
                        position: relative;
                        overflow: hidden;
                    }
                    
                    @media (min-width: 640px) {
                        .app-container {
                            padding: 2rem;
                        }
                    }
                    
                    .max-width-container {
                        max-width: 72rem;
                        margin-left: auto;
                        margin-right: auto;
                        position: relative;
                        z-index: 10;
                    }
                    
                    @media (min-width: 640px) {
                    }
                    
                    .step-description {
                        color: var(--app-ink);
                        margin-bottom: 0.5rem;
                        font-size: 1.25rem;
                        font-weight: 700;
                        letter-spacing: -0.01em;
                    }
                    
                    .sub-step-description {
                        color: var(--app-muted);
                        margin-bottom: 1.5rem;
                        line-height: 1.6;
                    }
                    
                    .subjects-grid {
                        display: grid;
                        grid-template-columns: 1fr;
                        gap: 1.5rem;
                    }
                    
                    @media (min-width: 768px) {
                        .subjects-grid {
                            grid-template-columns: repeat(3, 1fr);
                        }
                    }
                    
                    .subject-card {
                        background: var(--app-card);
                        border: 1px solid var(--app-border);
                        border-radius: 20px;
                        padding: 2rem;
                        text-align: center;
                        cursor: pointer;
                        transition: all 0.5s ease;
                        
                    }
                    
                    .subject-card:hover {
                        transform: scale(1.02);
                        box-shadow: var(--app-shadow);
                    }
                    
                    .subject-icon {
                        display: inline-block;
                        padding: 1rem;
                        border-radius: 20px;
                        background-color: var(--app-card);
                        margin-bottom: 1rem;
                    }
                    
                    .subject-name {
                        font-size: 1.5rem;
                        font-weight: 700;
                        margin-bottom: 0.5rem;
                    }
                    
                    .divider {
                        height: 0.25rem;
                        width: 3rem;
                        border-radius: 0.125rem;
                        opacity: 0.5;
                        margin: 1rem auto 0;
                    }
                    
                    .modes-container {
                        display: flex;
                        flex-direction: column;
                        gap: 1rem;
                    }
                    
                    .mode-card {
                        width: 100%;
                        background: var(--app-card);
                        border: 1px solid var(--app-border);
                        border-radius: 20px;
                        padding: 1.5rem;
                        display: flex;
                        align-items: center;
                        gap: 1.5rem;
                        cursor: pointer;
                        transition: all 0.5s ease;
                        
                    }
                    
                    .mode-card:hover {
                        transform: scale(1.01);
                        border-color: rgba(96, 165, 250, 0.3);
                        box-shadow: var(--app-shadow);
                    }
                    
                    .mode-icon {
                        color: var(--app-blue-text);
                        background-color: rgba(96, 165, 250, 0.1);
                        padding: 1rem;
                        border-radius: 0.75rem;
                        border: 1px solid rgba(96, 165, 250, 0.2);
                    }
                    
                    .mode-content {
                        text-align: left;
                    }
                    
                    .mode-title {
                        font-size: 1.25rem;
                        font-weight: 700;
                        color: var(--app-ink);
                        margin-bottom: 0.25rem;
                    }
                    
                    .mode-description {
                        color: var(--app-muted);
                        font-size: 0.875rem;
                    }
                    
                    .topics-grid, .years-grid, .institutes-grid, .json-years-grid {
                        display: grid;
                        grid-template-columns: repeat(2, 1fr);
                        gap: 0.75rem;
                    }
                    
                    @media (min-width: 768px) {
                        .topics-grid, .years-grid, .institutes-grid, .json-years-grid {
                            grid-template-columns: repeat(3, 1fr);
                        }
                    }
                    
                    .topic-button, .year-button, .institute-button, .json-year-button {
                        background: var(--app-card-2);
                        border: 1px solid var(--app-border);
                        border-radius: 0.5rem;
                        padding: 1.25rem;
                        text-align: center;
                        cursor: pointer;
                        transition: all 0.3s ease;
                        
                    }
                    
                    .topic-button:hover, .year-button:hover, .institute-button:hover, .json-year-button:hover {
                        background-color: var(--app-card-2);
                        border-color: rgba(96, 165, 250, 0.3);
                        transform: scale(1.02);
                    }
                    
                    .topic-name, .year-name, .institute-name, .json-year-name {
                        font-size: 1rem;
                        font-weight: 600;
                        color: var(--app-ink);
                    }
                    
                    .loading-overlay {
                        position: fixed;
                        top: 0;
                        left: 0;
                        right: 0;
                        bottom: 0;
                        background-color: rgba(0, 0, 0, 0.7);
                        
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        z-index: 50;
                    }
                    
                    .loading-content {
                        text-align: center;
                        padding: 2rem;
                        background-color: var(--app-card);
                        border: 1px solid var(--app-border);
                        border-radius: 20px;
                        box-shadow: var(--app-shadow);
                    }
                    
                    .spinner {
                        animation: spin 1s linear infinite;
                        margin: 0 auto 1rem;
                        color: var(--app-blue-text);
                    }
                    
                    .loading-title {
                        font-size: 1.25rem;
                        font-weight: 600;
                        color: var(--app-ink);
                        margin-bottom: 0.5rem;
                    }
                    
                    .loading-text {
                        color: var(--app-muted);
                    }
                    
                    .error-message {
                        position: fixed;
                        bottom: 1.5rem;
                        left: 50%;
                        transform: translateX(-50%);
                        background-color: var(--app-alert-soft);
                        border: 1px solid rgba(248, 113, 113, 0.3);
                        color: var(--app-alert);
                        padding: 0.75rem 1.5rem;
                        border-radius: 0.75rem;
                        
                        animation: fadeIn 0.5s ease-out forwards;
                        z-index: 100;
                    }
                    
                    .year-icon, .institute-icon, .json-year-icon {
                        margin-bottom: 0.5rem;
                        color: var(--app-blue-text);
                    }
                    
                    @keyframes spin {
                        from { transform: rotate(0deg); }
                        to { transform: rotate(360deg); }
                    }
                    
                    @keyframes fadeIn {
                        from { opacity: 0; transform: translate(-50%, 10px); }
                        to { opacity: 1; transform: translate(-50%, 0); }
                    }
                    
                    .step-container { opacity: 1; }
                    .badge {
                        display: block;
                        white-space: normal;
                        overflow-wrap: anywhere;
                        line-height: 1.35;
                        margin-top: 0.35rem;
                    }
                    .institute-button { min-width: 0; }
                    .error-message {
                        width: min(480px, calc(100vw - 32px));
                        box-sizing: border-box;
                        overflow-wrap: anywhere;
                    }
                    @media (max-width: 640px) {
                        .back-label {
                            font-size: 0.85rem;
                            text-align: left;
                            overflow-wrap: anywhere;
                        }
                        .topics-grid, .years-grid, .institutes-grid, .json-years-grid {
                            grid-template-columns: repeat(2, minmax(0, 1fr));
                        }
                        .topic-button, .year-button, .institute-button, .json-year-button {
                            padding: 1rem 0.75rem;
                            min-width: 0;
                        }
                        .badge { font-size: 0.72rem !important; }
                        .mode-card { padding: 1.25rem 1rem; gap: 1rem; }
                        .mode-content { min-width: 0; overflow-wrap: anywhere; }
                    }
                    button.subject-card { width: 100%; color: inherit; font: inherit; }
                    .empty-topics { text-align: center; color: var(--app-muted); padding: 2rem; }
                `}</style>
            </Head>
            
            <div className="app-container">
                <main className="max-width-container">
                    <PageHeader
                        title="Start practice"
                        subtitle="Choose a subject, then how you want to practise."
                        onBack={goBack}
                        backLabel={navigationStack.length > 0 ? '← Back to previous step' : '← Dashboard'}
                    />

                    <nav aria-label="Practice setup progress" style={{ marginBottom: 24 }}>
                        <p role="status" style={{ color: 'var(--app-text)', fontWeight: 600, margin: '0 0 8px' }}>
                            Step {step === 1 ? '1 of 3: choose a subject' : step === 2 ? '2 of 3: choose how to practise' : '3 of 3: pick the details, then your quiz starts'}
                        </p>
                        <div role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={3}
                            aria-valuenow={step === 1 ? 1 : step === 2 ? 2 : 3}
                            style={{ height: 8, maxWidth: 420, borderRadius: 999, background: 'var(--app-card-2)', overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${(step === 1 ? 1 : step === 2 ? 2 : 3) / 3 * 100}%`, background: 'var(--app-blue)' }} />
                        </div>
                    </nav>

                    {error && (
                        <div className="error-message" role="alert" style={{ marginBottom: 20 }}>
                            <p style={{ margin: '0 0 12px' }}>{error}</p>
                            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                                {lastAttempt && (
                                    <button type="button" onClick={() => {
                                        setError('');
                                        if (lastAttempt.kind === 'subject') handleSubjectSelect(lastAttempt.subject);
                                        else if (lastAttempt.kind === 'bank') handleJsonYearSelect(lastAttempt.year);
                                        else startQuiz(lastAttempt.mode, lastAttempt.topic);
                                    }}
                                        style={{ minHeight: 48, padding: '12px 20px', borderRadius: 12, border: 'none', background: 'var(--app-blue)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                                        Try again
                                    </button>
                                )}
                                <button type="button" onClick={() => setError('')}
                                    style={{ minHeight: 48, padding: '12px 20px', borderRadius: 12, border: '1px solid var(--app-border)', background: 'transparent', color: 'var(--app-ink)', fontWeight: 700, cursor: 'pointer' }}>
                                    Dismiss
                                </button>
                            </div>
                        </div>
                    )}

                    {step === 1 && (
                        <div className="step-container">
                            <h2 className="step-description">Choose your subject to begin</h2>
                            <div className="subjects-grid">
                                {SUBJECTS.map(subject => (
                                    <button type="button"
                                        key={subject.name}
                                        onClick={() => handleSubjectSelect(subject)}
                                        disabled={loading}
                                        className="subject-card"
                                        style={{
                                            backgroundColor: subject.name === 'Physics' ? 'rgba(37, 99, 235, 0.08)' : 
                                                              subject.name === 'Chemistry' ? 'rgba(34, 197, 94, 0.08)' : 
                                                              'rgba(249, 115, 22, 0.08)',
                                        }}
                                    >
                                        <div className={`subject-icon ${subject.color}`}>
                                            {subject.icon}
                                        </div>
                                        <span className={`subject-name ${subject.color}`} style={{ display: 'block' }}>{subject.name}</span>
                                        <div className={`divider ${subject.color.replace('text', 'bg')}`}></div>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {step === 2 && (
                         <div className="step-container">
                            <h2 className="step-description">Practising {selectedSubject.name}</h2>
                            <p className="sub-step-description">Select your preferred practice mode</p>
                            <div className="modes-container">
                                {PRACTICE_MODES.map(mode => (
                                    <button type="button" 
                                        key={mode.name} 
                                        onClick={() => handleModeSelect(mode)}
                                        disabled={loading}
                                        aria-busy={loading}
                                        className="mode-card"
                                        style={mode.mode === 'offline' ? {
                                            borderColor: 'rgba(34, 197, 94, 0.35)',
                                            background: 'var(--app-teal-soft)',
                                        } : {}}
                                    >
                                        <div className="mode-icon" style={mode.mode === 'offline' ? { color: 'var(--app-teal)', backgroundColor: 'rgba(34,197,94,0.1)', borderColor: 'rgba(34,197,94,0.25)' } : {}}>
                                            {mode.icon}
                                        </div>
                                        <div className="mode-content">
                                            <span className="mode-title" style={{ display: 'block', ...(mode.mode === 'offline' ? { color: 'var(--app-teal)' } : {}) }}>
                                                {mode.name}
                                                {mode.mode === 'offline' && (
                                                    <span style={{ marginLeft: '8px', fontSize: '0.75rem', background: 'rgba(34,197,94,0.15)', color: 'var(--app-teal)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: '12px', padding: '2px 8px', fontWeight: 700, verticalAlign: 'middle' }}>⚡ No AI</span>
                                                )}
                                            </span>
                                            <p className="mode-description">{mode.description}</p>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {step === 3 && (
                        <div className="step-container">
                            <h2 className="step-description">{selectedSubject.name} practice</h2>
                            <p className="sub-step-description">Select a topic to focus on</p>
                            {topicsState.subject !== selectedSubject.name || topicsState.status === 'loading' || topicsState.status === 'idle' ? (
                                <div className="empty-topics" role="status" aria-live="polite">
                                    <p>Loading topics…</p>
                                    <div aria-hidden="true" className="skeleton" style={{ height: 12, borderRadius: 999, background: 'var(--app-card-2)', margin: '16px auto', maxWidth: 320 }} />
                                </div>
                            ) : topicsState.status === 'error' ? (
                                <div className="empty-topics" role="alert">
                                    <p>Topics could not load. Check your connection, then try again — or start Quick Quiz, which does not need the topic list.</p>
                                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 12 }}>
                                        <button type="button" onClick={() => fetchTopics(selectedSubject.name)}
                                            style={{ minHeight: 48, padding: '12px 22px', borderRadius: 12, border: 'none', background: 'var(--app-blue)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                                            Try again
                                        </button>
                                        <button type="button" disabled={loading} aria-busy={loading}
                                            onClick={() => startQuiz(PRACTICE_MODES[0], 'random')}
                                            style={{ minHeight: 48, padding: '12px 22px', borderRadius: 12, border: '1px solid var(--app-border)', background: 'transparent', color: 'var(--app-ink)', fontWeight: 700, cursor: 'pointer' }}>
                                            Start Quick Quiz
                                        </button>
                                    </div>
                                </div>
                            ) : topicsState.topics.length === 0 ? (
                                <div className="empty-topics" role="status">
                                    <p>No topics are available for {selectedSubject.name} yet.</p>
                                    <p>Quick Quiz works without a topic list — start there instead.</p>
                                    <button type="button" disabled={loading} aria-busy={loading}
                                        onClick={() => startQuiz(PRACTICE_MODES[0], 'random')}
                                        style={{ minHeight: 48, padding: '12px 22px', borderRadius: 12, border: 'none', background: 'var(--app-blue)', color: '#fff', fontWeight: 700, cursor: 'pointer', marginTop: 12 }}>
                                        Start Quick Quiz
                                    </button>
                                </div>
                            ) : (
                            <div className="topics-grid">
                                {topicsState.topics.map(topic => (
                                    <button type="button"
                                        key={topic}
                                        onClick={() => handleTopicSelect(topic)}
                                        disabled={loading}
                                        aria-busy={loading}
                                        className="topic-button"
                                    >
                                        <span className="topic-name" style={{ display: 'block' }}>{topic}</span>
                                    </button>
                                ))}
                            </div>
                            )}
                        </div>
                    )}

                    {step === 4 && (
                        <div className="step-container">
                            <h2 className="step-description">{selectedSubject.name} PYQ-style practice (AI-generated, not actual papers)</h2>
                            <p className="sub-step-description">Select a year to practice</p>
                            <div className="years-grid">
                                {PYQ_YEARS.map(year => (
                                    <button type="button" 
                                        key={year} 
                                        onClick={() => handleYearSelect(year)}
                                        disabled={loading}
                                        aria-busy={loading}
                                        className="year-button"
                                    >
                                        <Calendar size={24} className="year-icon" aria-hidden="true" />
                                        <span className="year-name" style={{ display: 'block' }}>JEE {year}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {step === 5 && (
                        <div className="step-container">
                            <h2 className="step-description">{selectedSubject.name} coaching-style papers (AI-generated)</h2>
                            <p className="sub-step-description">Pick a style to imitate — questions are AI-generated, not from that institute</p>
                            <div className="institutes-grid">
                                {COACHING_INSTITUTES.map(institute => (
                                    <button type="button" 
                                        key={institute} 
                                        onClick={() => handleInstituteSelect(institute)}
                                        disabled={loading}
                                        aria-busy={loading}
                                        className="institute-button"
                                    >
                                        <Award size={24} className="institute-icon" aria-hidden="true" />
                                        <span className="institute-name" style={{ display: 'block' }}>{institute} style</span>
                                        <span className="badge" style={{ fontSize: '0.8rem', color: 'var(--app-amber-text)' }}>AI-generated style, not an actual paper</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {step === 6 && (() => {
                        const bank = SUBJECT_QUESTION_BANKS[selectedSubject?.name] || {};
                        const availableYears = Object.keys(bank).map(y => parseInt(y)).sort((a,b) => b - a);
                        return (
                            <div className="step-container">
                                <h2 className="step-description">{selectedSubject.name} — built-in question bank</h2>
                                <p className="sub-step-description">JEE Main syllabus questions with complete step-by-step solutions. Each sitting serves up to 25 questions. No AI wait time!</p>
                                {availableYears.length === 0 ? (
                                    <div role="status" style={{ textAlign: 'center', color: 'var(--app-muted)', padding: '2rem' }}>
                                        <p>No built-in questions for {selectedSubject.name} yet.</p>
                                        <p style={{ fontSize: '0.9rem', marginTop: '0.5rem' }}>Quick Quiz does not need the bank.</p>
                                        <button type="button" disabled={loading} aria-busy={loading}
                                            onClick={() => startQuiz(PRACTICE_MODES[0], 'random')}
                                            style={{ minHeight: 48, padding: '12px 22px', borderRadius: 12, border: 'none', background: 'var(--app-blue)', color: '#fff', fontWeight: 700, cursor: 'pointer', marginTop: 12 }}>
                                            Start Quick Quiz
                                        </button>
                                    </div>
                                ) : (
                                    <div className="json-years-grid">
                                        {availableYears.map(year => (
                                            <button type="button" 
                                                key={year} 
                                                onClick={() => handleJsonYearSelect(year)}
                                                disabled={loading}
                                        aria-busy={loading}
                                        className="json-year-button"
                                            >
                                                <Database size={24} className="json-year-icon" aria-hidden="true" />
                                                <span className="json-year-name" style={{ display: 'block' }}>{year} set</span>
                                                <p style={{ fontSize: '0.75rem', color: 'var(--app-muted)', margin: 0 }}>
                                                    {bank[String(year)]?.length || 0} questions
                                                </p>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        );
                    })()}
                    
                    {loading && (
                        <div className="loading-overlay">
                            <div className="loading-content" role="status" aria-live="polite">
                                <Loader size={48} className="spinner" aria-hidden="true" />
                                <h2 className="loading-title">
                                    {loadingKind === 'bank' ? 'Loading built-in questions' : 'Generating your AI questions'}
                                </h2>
                                <p className="loading-text">
                                    {loadingKind === 'bank'
                                        ? 'Fetching questions from the built-in bank…'
                                        : `AI is crafting your quiz. This usually takes 20–40 seconds. Waiting ${elapsed} second${elapsed === 1 ? '' : 's'} so far.`}
                                </p>
                                <div aria-hidden="true" className="skeleton" style={{ height: 12, borderRadius: 999, background: 'rgba(255,255,255,0.15)', margin: '16px auto', maxWidth: 320 }} />
                                <button type="button" onClick={cancelLoading}
                                    style={{ minHeight: 48, padding: '12px 22px', borderRadius: 12, border: '1px solid var(--app-border)', background: 'transparent', color: 'var(--app-ink)', fontWeight: 700, cursor: 'pointer' }}>
                                    Cancel and go back
                                </button>
                            </div>
                        </div>
                    )}
                    
                </main>

            </div>
        </>
    );
};

export default PracticePage;