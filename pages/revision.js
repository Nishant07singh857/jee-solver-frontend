import React, { useState, useRef, useEffect } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { gsap } from 'gsap';
import { 
  ArrowLeft, BrainCircuit, Lightbulb, RefreshCw, Bookmark, X, Filter, 
  Target, TrendingUp, AlertCircle, BarChart3, BookOpen, ChevronDown, 
  ChevronUp, Sparkles, Zap, Layers, GraduationCap,
  Trophy, Flame, Eye, ChevronRight
} from 'lucide-react';
import { auth, db, isFirebaseInitialized } from '../lib/firebase';
import { sanitizeHtml } from '../lib/sanitize';
import { clampIndex, validTab } from '../lib/uiLogic';
import { ErrorState } from '../components/PageStates';
import { toast } from '../lib/toast';
import {
  bookmarksToArray,
  canonicalBookmarkDoc,
  hasLegacyBookmarkShape,
  legacyBookmarkDetails,
  loadBookmarkDetails,
  mergeBookmarkDetails,
} from '../lib/bookmarks';
import { dedupeMistakes } from '../lib/mistakeBank';
import { isTopicAggregateDoc, REVISION_PROGRESS_KIND } from '../lib/userProgress';
import Link from 'next/link';
import {
  doc, getDoc, setDoc, collection, query, where, getDocs,
  updateDoc, deleteField, onSnapshot, limit, orderBy
} from 'firebase/firestore';

const REVISION_TABS = ['mistakes', 'bookmarks', 'weakAreas'];
const RECOMMENDED_RESOURCES = {
    Physics: ['HC Verma', 'DC Pandey', 'Physics Galaxy'],
    Chemistry: ['NCERT', 'OP Tandon', 'MS Chouhan'],
    Maths: ['RD Sharma', 'Cengage', 'Arihant'],
    General: ['Previous Year Papers', 'Mock Tests', 'Video Lectures'],
};
// Dual-shape reader lib/bookmarks mein hai (DB-01): canonical
// details object (aur legacy object) details khud deta hai,
// legacy `true`/minimal object local details cache se bharta
// hai, legacy `false` absent hai. Object details dikhte hi
// cache mein bacha lo taaki legacy doc ki migration write par
// `true` wale bookmarks cache se bhar sakein.
function readBookmarks(bookmarksData, uid) {
    const legacy = legacyBookmarkDetails(bookmarksData);
    const cached = Object.keys(legacy).length > 0
        ? mergeBookmarkDetails(window.localStorage, uid, legacy)
        : loadBookmarkDetails(window.localStorage, uid);
    return bookmarksToArray(bookmarksData, cached);
}
function subjectsFromBookmarks(bookmarksArray) {
    return ['All', ...new Set(bookmarksArray.map((bookmark) => bookmark.subject).filter(Boolean))];
}

const RevisionPage = () => {
    const [bookmarkedQuestions, setBookmarkedQuestions] = useState([]);
    const [mistakes, setMistakes] = useState([]);
    const [weakSubjects, setWeakSubjects] = useState([]);
    const [currentCardIndex, setCurrentCardIndex] = useState(0);
    const [isFlipped, setIsFlipped] = useState(false);
    const [loadError, setLoadError] = useState('');
    const [retryingLoad, setRetryingLoad] = useState(false);
    const loadRef = useRef(null);
    const currentUserRef = useRef(null);
    const [loading, setLoading] = useState(() => Boolean(isFirebaseInitialized && auth && db));
    const [selectedSubject, setSelectedSubject] = useState('All');
    const [subjects, setSubjects] = useState(['All']);
    const [tabOverride, setTabOverride] = useState(null);
    const [expandedSubjects, setExpandedSubjects] = useState({});
    const [streak, setStreak] = useState(0);
    const [revisionProgress, setRevisionProgress] = useState(0);
    const [confirmRemoveId, setConfirmRemoveId] = useState(null);
    const [revealedAnswers, setRevealedAnswers] = useState(() => new Set());

    const cardRef = useRef(null);
    // Async actions (review/mastered/remove) ka double-tap guard:
    // ref turant rokta hai, state button ko disabled dikhata hai.
    const busyKeysRef = useRef(new Set());
    const [busyKeys, setBusyKeys] = useState(() => new Set());
    const withBusy = async (key, fn) => {
        if (!key || busyKeysRef.current.has(key)) return;
        busyKeysRef.current.add(key);
        setBusyKeys(new Set(busyKeysRef.current));
        try {
            await fn();
        } finally {
            busyKeysRef.current.delete(key);
            setBusyKeys(new Set(busyKeysRef.current));
        }
    };
    const router = useRouter();

    // Tab URL se aata hai (?tab=mistakes), click par override hota hai.
    const activeTab = validTab(tabOverride ?? router.query.tab, REVISION_TABS, 'bookmarks');
    const setActiveTab = (tab) => {
        setTabOverride(tab);
        router.replace({ pathname: router.pathname, query: { ...router.query, tab } }, undefined, { shallow: true });
    };
    const onTabKeyDown = (e) => {
        if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        const idx = REVISION_TABS.indexOf(activeTab);
        const next = e.key === 'Home' ? REVISION_TABS[0]
            : e.key === 'End' ? REVISION_TABS[REVISION_TABS.length - 1]
            : REVISION_TABS[(idx + (e.key === 'ArrowRight' ? 1 : -1) + REVISION_TABS.length) % REVISION_TABS.length];
        setActiveTab(next);
        requestAnimationFrame(() => document.getElementById(`revision-tab-${next}`)?.focus());
    };

    // Fetch real data from Firebase.
    // H-1: current user ko mount par seedha padhna race tha —
    // restore hone tak null rehta hai aur logged-in user bhi
    // /login bhej diya jaata tha. Ab onAuthStateChanged ka pehla
    // event hi faisla karta hai, aur realtime listener bhi wahin
    // se lagta hai.
    useEffect(() => {
        if (!isFirebaseInitialized || !auth || !db) return undefined;
        let cancelled = false;
        let unsubscribeBookmarks = null;
        const loadRealData = async (currentUser) => {
            try {

                setLoading(true);
                setLoadError('');

                // 1. Fetch user bookmarks
                let loadedBookmarks = [];
                const bookmarksRef = doc(db, 'userBookmarks', currentUser.uid);
                const bookmarksDoc = await getDoc(bookmarksRef);
                
                if (bookmarksDoc.exists()) {
                    const bookmarksData = bookmarksDoc.data();
                    const bookmarksArray = readBookmarks(bookmarksData, currentUser.uid);
                    
                    loadedBookmarks = bookmarksArray;
                    setBookmarkedQuestions(bookmarksArray);
                    
                    setSubjects(subjectsFromBookmarks(bookmarksArray));
                }

                // 1b. Fetch Mistake Bank. orderBy nextReviewDate:
                // backend firestore.indexes.json mein composite
                // index (userId, mastered, nextReviewDate) declared
                // hai, isliye due-first order server se hi aata hai
                // aur limit(200) window sabse due wale rakhti hai.
                // Live bug fix: composite index (userId, mastered,
                // nextReviewDate) code mein declared hai lekin live
                // Firebase par bana nahi tha, isliye ordered query
                // FAILED_PRECONDITION dekar poora page error mein
                // daal deti thi. Pehle ordered try karo; index na
                // ho toh bina orderBy wali query (sirf equality,
                // composite index nahi chahiye) aur sort client par
                // — neeche sort pehle se hai.
                let mistakesSnapshot;
                try {
                    mistakesSnapshot = await getDocs(query(
                        collection(db, 'mistakeBank'),
                        where('userId', '==', currentUser.uid),
                        where('mastered', '==', false),
                        orderBy('nextReviewDate', 'asc'),
                        limit(200)
                    ));
                } catch (indexError) {
                    if (indexError?.code !== 'failed-precondition') throw indexError;
                    mistakesSnapshot = await getDocs(query(
                        collection(db, 'mistakeBank'),
                        where('userId', '==', currentUser.uid),
                        where('mastered', '==', false),
                        limit(200)
                    ));
                }
                const mistakesArray = [];
                mistakesSnapshot.forEach(doc => {
                    mistakesArray.push({ id: doc.id, ...doc.data() });
                });
                // Purane auto-id duplicates ek hi sawal ko kai baar
                // dikhate the (DB-04) — display mein ek, sabse pehle
                // due wala. Server orderBy ke baad bhi sort rakha
                // hai: dedupe ke baad order pakka rahe.
                const uniqueMistakes = dedupeMistakes(mistakesArray);
                uniqueMistakes.sort((a, b) => new Date(a.nextReviewDate) - new Date(b.nextReviewDate));
                setMistakes(uniqueMistakes);

                // 2. Fetch user progress and calculate weak subjects
                const progressQuery = query(
                    collection(db, 'userProgress'),
                    where('userId', '==', currentUser.uid),
                    limit(500)
                );
                const progressSnapshot = await getDocs(progressQuery);
                
                const progressData = {};
                const subjectPerformance = {};
                
                progressSnapshot.forEach(doc => {
                    const data = doc.data();
                    progressData[doc.id] = data;
                    // DB-05: revision docs ({uid}_revision_*) mein bhi
                    // subject/topic/totalAttempts=0 hota hai — woh
                    // 0% wale nakli weak topic ghusa dete the. Sirf
                    // asal topic aggregates gino.
                    if (!isTopicAggregateDoc(doc.id, data, currentUser.uid)) return;
                    if (!data.subject) return;
                    
                    const subject = data.subject;
                    const accuracy = data.totalAttempts > 0 
                        ? (data.correctAttempts / data.totalAttempts) * 100 
                        : 0;
                    
                    if (!subjectPerformance[subject]) {
                        subjectPerformance[subject] = {
                            totalAttempts: 0,
                            correctAttempts: 0,
                            topics: []
                        };
                    }
                    
                    subjectPerformance[subject].totalAttempts += data.totalAttempts;
                    subjectPerformance[subject].correctAttempts += data.correctAttempts;
                    subjectPerformance[subject].topics.push({
                        name: data.topic,
                        accuracy: accuracy,
                        attempts: data.totalAttempts
                    });
                });
                
                // Calculate weak subjects based on performance data
                const weakSubjectsList = Object.entries(subjectPerformance).map(([name, data]) => {
                    const accuracy = data.totalAttempts > 0 
                        ? (data.correctAttempts / data.totalAttempts) * 100 
                        : 0;
                    
                    return {
                        name: name,
                        strength: Math.round(accuracy),
                        questions: data.totalAttempts,
                        correct: data.correctAttempts,
                        topics: data.topics,
                        color: accuracy < 40 ? 'var(--app-alert)' : accuracy < 60 ? 'var(--app-amber-text)' : 'var(--app-teal)',
                        accuracyLabel: `${Math.round(accuracy)}% accuracy`
                    };
                }).filter(s => s.questions > 0);
                
                setWeakSubjects(weakSubjectsList);

                // 3. Streak ek hi hisab: server ka users/{uid}.streak
                // (dashboard/progress bhi wahi; pehle revision quiz
                // dates se teesra alag number banata tha).
                try {
                    const userSnap = await getDoc(doc(db, 'users', currentUser.uid));
                    if (userSnap.exists() && typeof userSnap.data().streak === 'number') {
                        setStreak(userSnap.data().streak);
                    }
                } catch { /* streak na mile toh 0 */ }

                // Calculate revision progress — abhi load hue local data
                // se (state yahan stale hota tha, progress hamesha 0 tha).
                const totalQuestions = loadedBookmarks.length;
                const revisedQuestions = loadedBookmarks.filter(q =>
                    progressData[`${currentUser.uid}_revision_${q.id}`]?.revisedCount > 0
                ).length;
                const progress = totalQuestions > 0 ? (revisedQuestions / totalQuestions) * 100 : 0;
                setRevisionProgress(Math.round(progress));
                
                setLoading(false);
                
            } catch (error) {
                console.error('Error loading real data:', error);
                setLoadError('Your revision data could not load. Please check your connection and try again.');
                setLoading(false);
            }
        };

        loadRef.current = loadRealData;
        const unsubscribeAuth = auth.onAuthStateChanged((currentUser) => {
            currentUserRef.current = currentUser;
            if (cancelled) return;
            if (!currentUser) {
                const next = encodeURIComponent(router.asPath || '/revision');
                router.replace(`/login?next=${next}`);
                return;
            }
            loadRealData(currentUser);

            // Real-time listener; account switch par purana band.
            if (unsubscribeBookmarks) unsubscribeBookmarks();
            const bookmarksRef = doc(db, 'userBookmarks', currentUser.uid);
            const unsubscribe = onSnapshot(bookmarksRef, (doc) => {
                if (doc.exists()) {
                    const bookmarksData = doc.data();
                    const bookmarksArray = readBookmarks(bookmarksData, currentUser.uid);
                    
                    setBookmarkedQuestions(bookmarksArray);
                    
                    setSubjects(subjectsFromBookmarks(bookmarksArray));
                }
            }, (error) => {
                console.error('Bookmarks listener failed:', error);
                setLoadError('Your bookmarks could not load. Please check your connection and try again.');
            });
            unsubscribeBookmarks = unsubscribe;
        });
        return () => {
            cancelled = true;
            unsubscribeAuth();
            if (unsubscribeBookmarks) unsubscribeBookmarks();
        };
    }, [router]);

    // Filter bookmarks by subject
    const filteredBookmarks = selectedSubject === 'All' 
        ? bookmarkedQuestions 
        : bookmarkedQuestions.filter(item => item.subject === selectedSubject);

    const safeCardIndex = clampIndex(currentCardIndex, filteredBookmarks.length);

    // Group bookmarks by subject
    const bookmarksBySubject = bookmarkedQuestions.reduce((groups, item) => {
        const subject = item.subject;
        if (!groups[subject]) groups[subject] = [];
        groups[subject].push(item);
        return groups;
    }, {});

    const toggleSubject = (subject) => {
        setExpandedSubjects(prev => ({ ...prev, [subject]: !prev[subject] }));
    };

    const flipCard = () => {
        if (filteredBookmarks.length === 0) return;
        
        gsap.to(cardRef.current, {
            rotationY: '+=180',
            duration: 0.6,
            ease: 'power2.inOut',
            onComplete: () => setIsFlipped(!isFlipped)
        });
        
        // Track revision attempt in Firebase
        const currentQuestion = filteredBookmarks[safeCardIndex];
        if (currentQuestion && !isFlipped) {
            trackRevisionAttempt(currentQuestion);
        }
    };

    const trackRevisionAttempt = async (question) => {
        try {
            const currentUser = auth?.currentUser;
            if (!currentUser || !db || !question) return;
            const questionId = typeof question === 'string' ? question : question.id;
            const progressRef = doc(db, 'userProgress', `${currentUser.uid}_revision_${questionId}`);
            const progressDoc = await getDoc(progressRef);
            const now = new Date();
            if (progressDoc.exists()) {
                const existing = Array.isArray(progressDoc.data().revisedAt)
                    ? progressDoc.data().revisedAt
                    : [];
                await updateDoc(progressRef, {
                    // DB-05: kind discriminator rules allowlist
                    // mein hai; legacy doc par bhi stamp kar do.
                    kind: REVISION_PROGRESS_KIND,
                    revisedCount: (progressDoc.data().revisedCount || 0) + 1,
                    lastRevised: now,
                    // Bounded history: sirf aakhri 20 revision dates.
                    revisedAt: [...existing.slice(-19), now],
                });
            } else {
                await setDoc(progressRef, {
                    userId: currentUser.uid,
                    kind: REVISION_PROGRESS_KIND,
                    questionId,
                    subject: question.subject || 'General',
                    topic: question.topic || 'Unknown',
                    totalAttempts: 0,
                    correctAttempts: 0,
                    revisedCount: 1,
                    firstRevised: now,
                    lastRevised: now,
                    revisedAt: [now],
                });
            }
        } catch (error) {
            console.error("Error tracking revision:", error);
            setLoadError('That revision could not be recorded (you may be offline). The card itself is unaffected.');
        }
    };

    const handleNextCard = () => {
        if (filteredBookmarks.length === 0) return;
        
        setIsFlipped(false);
        gsap.to(cardRef.current, {
            opacity: 0,
            y: -50,
            duration: 0.3,
            ease: 'power2.in',
            onComplete: () => {
                setCurrentCardIndex((prevIndex) => (prevIndex + 1) % filteredBookmarks.length);
                gsap.fromTo(cardRef.current, 
                    { opacity: 0, y: 50, rotationY: isFlipped ? 180 : 0 },
                    { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out' }
                );
            }
        });
    };

    const handlePrevCard = () => {
        if (filteredBookmarks.length === 0) return;
        setIsFlipped(false);
        setCurrentCardIndex((prevIndex) => (prevIndex - 1 + filteredBookmarks.length) % filteredBookmarks.length);
    };

    const removeBookmark = (questionId) => withBusy(`remove:${questionId}`, async () => {
        try {
            const currentUser = auth?.currentUser;
            if (!currentUser || !db) return;
            const bookmarksRef = doc(db, 'userBookmarks', currentUser.uid);
            // Canonical doc par atomic single-key delete (dusre tab
            // ke bookmarks na udein). Legacy doc (true/false/
            // legacy-object mix) par poora doc ek write mein
            // canonical object shape mein badal kar key hatao —
            // `true` wale details local cache se bhar kar (DB-01).
            const snap = await getDoc(bookmarksRef);
            const currentData = snap.exists() ? snap.data() : {};
            if (hasLegacyBookmarkShape(currentData)) {
                mergeBookmarkDetails(
                    window.localStorage,
                    currentUser.uid,
                    legacyBookmarkDetails(currentData),
                    [questionId]
                );
                const detailsById = {
                    ...loadBookmarkDetails(window.localStorage, currentUser.uid),
                    ...legacyBookmarkDetails(currentData),
                };
                await setDoc(
                    bookmarksRef,
                    canonicalBookmarkDoc(currentData, questionId, false, detailsById).doc
                );
            } else {
                await updateDoc(bookmarksRef, { [questionId]: deleteField() });
                mergeBookmarkDetails(window.localStorage, currentUser.uid, {}, [questionId]);
            }
            const progressRef = doc(db, 'userProgress', `${currentUser.uid}_revision_${questionId}`);
            await setDoc(
                progressRef,
                { kind: REVISION_PROGRESS_KIND, isBookmarked: false },
                { merge: true }
            );
            setBookmarkedQuestions(prev => prev.filter(q => q.id !== questionId));
            setConfirmRemoveId(null);
            toast('Bookmark removed.', 'success');
        } catch (error) {
            console.error("Error removing bookmark:", error);
            setLoadError('That bookmark could not be removed. Please try again.');
        }
    });

    const markAsMastered = (questionId) => withBusy(`mastered:${questionId}`, async () => {
        try {
            const currentUser = auth?.currentUser;
            if (!currentUser || !db) return;
            
            const progressRef = doc(db, 'userProgress', `${currentUser.uid}_revision_${questionId}`);
            await setDoc(progressRef, {
                kind: REVISION_PROGRESS_KIND,
                isMastered: true,
                masteredAt: new Date()
            }, { merge: true });
            
            // Remove from bookmarks if mastered
            await removeBookmark(questionId);
            toast('Marked as mastered — nice work. It has left your bookmark list.', 'success');
            
        } catch (error) {
            console.error("Error marking as mastered:", error);
            setLoadError('That could not be marked as mastered. Please try again.');
        }
    });

    const getSubjectPerformance = (subject) => {
        const subjectData = weakSubjects.find(s => s.name === subject);
        return subjectData ? subjectData.strength : 0;
    };


    const masteredText = (count) => (count >= 3 ? ' — mastered' : count === 2 ? ' — one more review masters it' : '');
    const handleBackClick = () => router.push('/dashboard');
    const retryLoad = async () => {
        if (retryingLoad || !currentUserRef.current || !loadRef.current) {
            window.location.reload();
            return;
        }
        setRetryingLoad(true);
        try { await loadRef.current(currentUserRef.current); }
        finally { setRetryingLoad(false); }
    };

    const goToQuiz = () => {
        router.push('/practice');
    };

    if (loading) {
        return (
            <main className="loading-screen">
                <Head>
                    <title>Revision | JEE Solver</title>
                </Head>
                <div className="loading-content" role="status">
                    <p style={{ color: 'var(--app-text)' }}>Loading your revision…</p>
                    <div aria-hidden="true" className="skeleton" style={{ width: 320, maxWidth: '90vw', height: 180, borderRadius: 20, background: 'var(--app-card)', marginTop: 16 }} />
                </div>
                <style jsx>{`
                    .loading-screen {
                        min-height: 100vh;
                        background: linear-gradient(135deg, var(--app-bg) 0%, var(--app-bg) 100%);
                        display: flex;
                        justify-content: center;
                        align-items: center;
                    }
                    .loading-content {
                        text-align: center;
                    }
                    .loading-spinner {
                        width: 60px;
                        height: 60px;
                        border: 3px solid rgba(37, 99, 235, 0.2);
                        border-top-color: #2563EB;
                        border-radius: 50%;
                        animation: spin 1s ease-in-out infinite;
                        margin-bottom: 1rem;
                    }
                    @keyframes spin {
                        to { transform: rotate(360deg); }
                    }
                `}</style>
            </main>
        );
    }

    return (
        <>
            <Head>
                <title>Revision | JEE Solver</title>
                <meta name="description" content="Revise your bookmarked questions, mistakes and weak areas" />
            </Head>

            <div className="revision-page">
                {/* Animated Background */}
                <div className="bg-effects" aria-hidden="true">
                    <div className="orb blue"></div>
                    <div className="orb purple"></div>
                    <div className="orb cyan"></div>
                    <div className="noise"></div>
                    <div className="grid-pattern"></div>
                </div>

                <main className="content-container">
                    {loadError && <ErrorState message={retryingLoad ? 'Retrying…' : loadError} onRetry={retryLoad} />}
                    {/* Header */}
                    <div className="header-section">
                        <button type="button" onClick={handleBackClick} className="back-button">
                            <ArrowLeft size={18} />
                            <span>Dashboard</span>
                        </button>
                        
                        <div className="hero-badge">
                            <BrainCircuit size={16} />
                            <span>Your bookmarks and mistakes</span>
                        </div>
                        
                        <h1 className="hero-title">
                            Revision
                        </h1>
                        
                        <p className="hero-description">
                            Work through due mistakes first, then flip your bookmarked questions as flashcards.
                        </p>
                    </div>

                    {/* Stats Cards - Real Data */}
                    {!(loadError && bookmarkedQuestions.length === 0 && mistakes.length === 0) && (
                    <div className="stats-grid">
                        <div className="stat-card">
                            <div className="stat-icon bookmarks">
                                <Bookmark size={24} />
                            </div>
                            <div className="stat-info">
                                <p className="stat-value">{bookmarkedQuestions.length}</p>
                                <p className="stat-label">Bookmarked questions</p>
                            </div>
                        </div>
                        
                        <div className="stat-card">
                            <div className="stat-icon streak">
                                <Flame size={24} />
                            </div>
                            <div className="stat-info">
                                <p className="stat-value">{streak} days</p>
                                <p className="stat-label">Revision streak</p>
                            </div>
                        </div>
                        
                        <div className="stat-card">
                            <div className="stat-icon progress">
                                <TrendingUp size={24} />
                            </div>
                            <div className="stat-info">
                                <p className="stat-value">{revisionProgress}%</p>
                                <p className="stat-label">Revision progress</p>
                            </div>
                        </div>
                        
                        <div className="stat-card">
                            <div className="stat-icon mastered">
                                <Trophy size={24} />
                            </div>
                            <div className="stat-info">
                                <p className="stat-value">{weakSubjects.filter(s => s.strength >= 70).length}</p>
                                <p className="stat-label">Strong subjects</p>
                            </div>
                        </div>
                    </div>
                    )}

                    <div className="tab-navigation" role="tablist" aria-label="Revision sections" onKeyDown={onTabKeyDown}>
                        <button type="button" role="tab" id="revision-tab-mistakes"
                            aria-selected={activeTab === 'mistakes'} aria-controls="revision-panel-mistakes"
                            tabIndex={activeTab === 'mistakes' ? 0 : -1}
                            onClick={() => setActiveTab('mistakes')}
                            className={`tab-btn ${activeTab === 'mistakes' ? 'active' : ''}`}
                        >
                            <BrainCircuit size={18} />
                            <span>Mistake bank</span>
                            {mistakes.filter(m => new Date(m.nextReviewDate) <= new Date()).length > 0 && 
                                <span className="badge warning">
                                    {mistakes.filter(m => new Date(m.nextReviewDate) <= new Date()).length} due
                                </span>
                            }
                        </button>
                        <button type="button" role="tab" id="revision-tab-bookmarks"
                            aria-selected={activeTab === 'bookmarks'} aria-controls="revision-panel-bookmarks"
                            tabIndex={activeTab === 'bookmarks' ? 0 : -1}
                            onClick={() => setActiveTab('bookmarks')}
                            className={`tab-btn ${activeTab === 'bookmarks' ? 'active' : ''}`}
                        >
                            <Bookmark size={18} />
                            <span>Bookmarked questions</span>
                            {bookmarkedQuestions.length > 0 && <span className="badge">{bookmarkedQuestions.length}</span>}
                        </button>
                        <button type="button" role="tab" id="revision-tab-weakAreas"
                            aria-selected={activeTab === 'weakAreas'} aria-controls="revision-panel-weakAreas"
                            tabIndex={activeTab === 'weakAreas' ? 0 : -1}
                            onClick={() => setActiveTab('weakAreas')}
                            className={`tab-btn ${activeTab === 'weakAreas' ? 'active' : ''}`}
                        >
                            <AlertCircle size={18} />
                            <span>Weak areas</span>
                            {weakSubjects.filter(s => s.strength < 50).length > 0 && 
                                <span className="badge warning">{weakSubjects.filter(s => s.strength < 50).length}</span>
                            }
                        </button>
                    </div>

                    {activeTab === 'mistakes' ? (
                      <div role="tabpanel" id="revision-panel-mistakes" aria-labelledby="revision-tab-mistakes">
                        {loadError && mistakes.length === 0 ? (
                            <ErrorState
                                message="Your mistake bank could not load, so this list may be incomplete — it does not mean you have no mistakes waiting. Check your connection and try again."
                                onRetry={retryLoad}
                            />
                        ) : mistakes.length === 0 ? (
                            <div className="empty-state">
                                <div className="empty-icon">
                                    <Trophy size={64} style={{ color: 'var(--app-teal)' }} />
                                </div>
                                <h2>No mistakes waiting</h2>
                                <p>You have no pending wrong answers to review. New mistakes from quizzes will appear here with a review schedule.</p>
                                <button type="button" onClick={goToQuiz} className="primary-btn">
                                    <Zap size={18} />
                                    Start practising
                                </button>
                            </div>
                        ) : (
                            <div className="mistakes-layout">
                                <div className="section-header">
                                    <div className="header-left">
                                        <Flame size={20} className="icon" style={{ color: 'var(--app-alert)' }} />
                                        <h2>Spaced repetition review</h2>
                                    </div>
                                    <p style={{ color: 'var(--app-muted)', fontSize: '0.9rem', marginLeft: '2rem' }}>
                                        Reviewing mistakes at intervals (3, 7, 14 days) pushes them into your long-term memory.
                                    </p>
                                </div>
                                
                                <div className="mistakes-grid">
                                    {mistakes.map(mistake => {
                                        const isDue = new Date(mistake.nextReviewDate) <= new Date();
                                        const reviewDates = mistake.reviewSchedule || [];
                                        const reviewCount = mistake.reviewCount || 0;
                                        
                                        return (
                                            <div key={mistake.id} className={`mistake-card ${isDue ? 'due' : 'upcoming'}`}>
                                                <div className="mistake-header">
                                                    <span className={`status-badge ${isDue ? 'due-badge' : 'upcoming-badge'}`}>
                                                        {isDue ? 'Due for review' : `Next review: ${new Date(mistake.nextReviewDate).toLocaleDateString()}`}
                                                    </span>
                                                    <span className="topic-badge">{mistake.topic}</span>
                                                </div>
                                                <p className="mistake-question">{mistake.question}</p>
                                                
                                                <div className="mistake-answers">
                                                    <div className="wrong-answer">
                                                        <span className="label">You answered:</span>
                                                        <span className="text">{mistake.userAnswer}</span>
                                                    </div>
                                                    <div className="correct-answer">
                                                        <span className="label">Correct answer:</span>
                                                        <span className="text">{mistake.correctAnswer}</span>
                                                    </div>
                                                </div>
                                                
                                                {mistake.explanation && (
                                                    <div className="mistake-explanation">
                                                        <Lightbulb size={14} style={{ color: 'var(--app-amber-text)', flexShrink: 0 }} />
                                                        <p dangerouslySetInnerHTML={{ __html: sanitizeHtml(mistake.explanation) }}></p>
                                                    </div>
                                                )}

                                                <div className="mistake-actions">
                                                    <div className="spaced-rep-progress">
                                                        <span>{reviewCount} of 3 reviews done{masteredText(reviewCount)}</span>
                                                        <div className="dots" aria-hidden="true">
                                                            <div className={`dot ${reviewCount >= 1 ? 'done' : ''}`}></div>
                                                            <div className={`dot ${reviewCount >= 2 ? 'done' : ''}`}></div>
                                                            <div className={`dot ${reviewCount >= 3 ? 'done' : ''}`}></div>
                                                        </div>
                                                    </div>
                                                    {isDue && (
                                                        <button type="button"
                                                            className="mark-reviewed-btn"
                                                            disabled={busyKeys.has(`review:${mistake.id}`)}
                                                            aria-busy={busyKeys.has(`review:${mistake.id}`)}
                                                            onClick={() => withBusy(`review:${mistake.id}`, async () => {
                                                                const newCount = reviewCount + 1;
                                                                const mastered = newCount >= 3;
                                                                const updateData = { 
                                                                    reviewCount: newCount, 
                                                                    mastered,
                                                                    lastReviewed: new Date()
                                                                };
                                                                if (!mastered && reviewDates[newCount]) {
                                                                    updateData.nextReviewDate = reviewDates[newCount];
                                                                }
                                                                if (!db) return;
                                                                try {
                                                                    await updateDoc(doc(db, 'mistakeBank', mistake.id), updateData);
                                                                    setMistakes(prev => mastered
                                                                        ? prev.filter(m => m.id !== mistake.id)
                                                                        : prev.map(m => m.id === mistake.id ? { ...m, ...updateData, nextReviewDate: updateData.nextReviewDate || m.nextReviewDate } : m));
                                                                    toast(mastered ? 'Mastered — this mistake has left your review list.' : 'Review saved. It will come back on its next scheduled date.', 'success');
                                                                } catch (error) {
                                                                    console.error('Error marking mistake reviewed:', error);
                                                                    setLoadError('That review could not be saved. Please try again.');
                                                                }
                                                            })}
                                                        >
                                                            {busyKeys.has(`review:${mistake.id}`) ? 'Saving…' : <>Mark as reviewed <ChevronRight size={16} /></>}
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                      </div>
                    ) : activeTab === 'bookmarks' ? (
                      <div role="tabpanel" id="revision-panel-bookmarks" aria-labelledby="revision-tab-bookmarks">
                        {bookmarkedQuestions.length === 0 ? (
                            <div className="empty-state">
                                <div className="empty-icon">
                                    <Bookmark size={64} />
                                </div>
                                <h2>No bookmarks yet</h2>
                                <p>Bookmark questions during quizzes and they will appear here as flashcards.</p>
                                <button type="button" onClick={goToQuiz} className="primary-btn">
                                    <Zap size={18} />
                                    Start practising
                                </button>
                            </div>
                        ) : (
                            <div className="flashcards-layout">
                                {/* Flashcard Section */}
                                <div className="flashcard-section">
                                    <div className="section-header">
                                        <div className="header-left">
                                            <Sparkles size={20} className="icon" />
                                            <h2>Bookmarked flashcards</h2>
                                        </div>
                                        <div className="subject-filter">
                                            <label htmlFor="revision-subject-filter" style={{ color: 'var(--app-text)', fontWeight: 600 }}>Subject</label>
                                            <Filter size={14} aria-hidden="true" />
                                            <select
                                                id="revision-subject-filter"
                                                style={{ minHeight: 44 }}
                                                value={selectedSubject}
                                                onChange={(e) => { setSelectedSubject(e.target.value); setCurrentCardIndex(0); setIsFlipped(false); }}
                                            >
                                                {subjects.map(subject => (
                                                    <option key={subject} value={subject}>{subject}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                    
                                    <div className="card-counter">
                                        <span className="count">{filteredBookmarks.length}</span>
                                        <span>questions in {selectedSubject}</span>
                                        <span className="progress-badge">{safeCardIndex + 1} / {filteredBookmarks.length}</span>
                                    </div>
                                    
                                    {filteredBookmarks.length > 0 ? (
                                        <>
                                            <div className="flashcard-wrapper">
                                                <div ref={cardRef} onClick={flipCard} className="flashcard">
                                                    <div className="flashcard-front" aria-hidden={isFlipped} inert={isFlipped ? true : undefined}>
                                                        <div className="card-badge question-badge">
                                                            <Eye size={12} />
                                                            Question
                                                        </div>
                                                        <p className="question-text">
                                                            {filteredBookmarks[safeCardIndex]?.hasDetails
                                                                ? filteredBookmarks[safeCardIndex]?.question
                                                                : 'Saved question — its text is not available on this device. The bookmark itself is safe; open it from the device where you saved it, or remove it below.'}
                                                        </p>
                                                        <div className="topic-tag">
                                                            <Layers size={12} />
                                                            {filteredBookmarks[safeCardIndex]?.topic}
                                                        </div>
                                                        <div className="flip-hint">
                                                            <Lightbulb size={12} />
                                                            Use “Flip card” below to reveal the answer
                                                        </div>
                                                    </div>
                                                    <div className="flashcard-back" aria-hidden={!isFlipped} inert={!isFlipped ? true : undefined}>
                                                        <div className="card-badge answer-badge">
                                                            <Sparkles size={12} />
                                                            Answer
                                                        </div>
                                                        <p className="answer-text">
                                                            {filteredBookmarks[safeCardIndex]?.correctAnswer
                                                                || 'Answer not available on this device.'}
                                                        </p>
                                                        <div className="action-buttons-flashcard">
                                                            <button type="button"
                                                                disabled={busyKeys.has(`mastered:${filteredBookmarks[safeCardIndex]?.id}`) || busyKeys.has(`remove:${filteredBookmarks[safeCardIndex]?.id}`)}
                                                                aria-busy={busyKeys.has(`mastered:${filteredBookmarks[safeCardIndex]?.id}`)}
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    markAsMastered(filteredBookmarks[safeCardIndex]?.id);
                                                                }}
                                                                className="mastered-btn"
                                                            >
                                                                <Trophy size={14} />
                                                                {busyKeys.has(`mastered:${filteredBookmarks[safeCardIndex]?.id}`) ? 'Saving…' : 'I have mastered this'}
                                                            </button>
                                                            <button type="button"
                                                                disabled={busyKeys.has(`mastered:${filteredBookmarks[safeCardIndex]?.id}`) || busyKeys.has(`remove:${filteredBookmarks[safeCardIndex]?.id}`)}
                                                                aria-busy={busyKeys.has(`remove:${filteredBookmarks[safeCardIndex]?.id}`)}
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    const id = filteredBookmarks[safeCardIndex]?.id;
                                                                    if (confirmRemoveId !== id) { setConfirmRemoveId(id); return; }
                                                                    removeBookmark(id);
                                                                }}
                                                                className="remove-btn"
                                                            >
                                                                <X size={14} />
                                                                {busyKeys.has(`remove:${filteredBookmarks[safeCardIndex]?.id}`) ? 'Removing…' : confirmRemoveId === filteredBookmarks[safeCardIndex]?.id ? 'Tap again to remove' : 'Remove bookmark'}
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="flashcard-controls" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
                                                <button type="button" onClick={handlePrevCard} className="next-btn" style={{ minHeight: 48 }}>
                                                    Previous card
                                                </button>
                                                <button type="button" onClick={flipCard} className="next-btn" aria-pressed={isFlipped} style={{ minHeight: 48 }}>
                                                    {isFlipped ? 'Flip back to question' : 'Flip card to see answer'}
                                                </button>
                                                <button type="button" onClick={handleNextCard} className="next-btn" style={{ minHeight: 48 }}>
                                                    <RefreshCw size={18} />
                                                    Next card
                                                </button>
                                            </div>
                                        </>
                                    ) : (
                                        <div className="no-questions">
                                            <BookOpen size={48} />
                                            <p>No bookmarks in this subject yet. Choose “All” above or bookmark questions during a quiz.</p>
                                        </div>
                                    )}
                                </div>

                                {/* Bookmark Catalog */}
                                <div className="catalog-section">
                                    <div className="section-header">
                                        <div className="header-left">
                                            <Layers size={20} className="icon" />
                                            <h2>Bookmarks by subject</h2>
                                        </div>
                                    </div>
                                    <div className="catalog-list">
                                        {Object.entries(bookmarksBySubject).map(([subject, items]) => (
                                            <div key={subject} className="catalog-item">
                                                <button type="button"
                                                    className="catalog-header"
                                                    aria-expanded={Boolean(expandedSubjects[subject])}
                                                    onClick={() => toggleSubject(subject)}
                                                >
                                                    <div className="subject-info">
                                                        <div className="subject-dot"></div>
                                                        <h3>{subject}</h3>
                                                        <span className="question-count">{items.length} questions</span>
                                                        {getSubjectPerformance(subject) > 0 && (
                                                            <span className={`performance-badge ${getSubjectPerformance(subject) >= 70 ? 'good' : getSubjectPerformance(subject) >= 40 ? 'average' : 'poor'}`}>
                                                                {getSubjectPerformance(subject)}% mastery
                                                            </span>
                                                        )}
                                                    </div>
                                                    {expandedSubjects[subject] ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                                                </button>
                                                {expandedSubjects[subject] && (
                                                    <div className="catalog-content">
                                                        {items.map((bookmark) => (
                                                            <div key={bookmark.id} id={`bookmark-${bookmark.id}`} className="question-item">
                                                                <p className="question-preview">{bookmark.hasDetails ? bookmark.question : 'Saved question (text not available on this device)'}</p>
                                                                <div className="question-meta">
                                                                    <span className="topic">{bookmark.topic}</span>
                                                                    {revealedAnswers.has(bookmark.id) ? (
                                                                        <span className="answer">Answer: {bookmark.correctAnswer || 'not available on this device'}</span>
                                                                    ) : (
                                                                        <button type="button" style={{ minHeight: 44, padding: '8px 14px', borderRadius: 10, background: 'var(--app-card)', border: '1px solid var(--app-border)', color: 'var(--app-ink)', fontWeight: 600, cursor: 'pointer' }}
                                                                            aria-expanded={false}
                                                                            onClick={() => setRevealedAnswers((prev) => new Set(prev).add(bookmark.id))}>
                                                                            Show answer
                                                                        </button>
                                                                    )}
                                                                    <button type="button"
                                                                        onClick={() => {
                                                                            if (confirmRemoveId !== bookmark.id) { setConfirmRemoveId(bookmark.id); return; }
                                                                            removeBookmark(bookmark.id);
                                                                        }}
                                                                        disabled={busyKeys.has(`remove:${bookmark.id}`) || busyKeys.has(`mastered:${bookmark.id}`)}
                                                                        aria-busy={busyKeys.has(`remove:${bookmark.id}`)}
                                                                        className="remove-icon icon-tap-target"
                                                                        aria-label={confirmRemoveId === bookmark.id ? `Tap again to remove bookmark: ${bookmark.question}` : `Remove bookmark: ${bookmark.question}`}
                                                                        style={confirmRemoveId === bookmark.id ? { minHeight: 44, padding: '8px 12px', color: 'var(--app-alert)', fontWeight: 700 } : undefined}
                                                                    >
                                                                        {confirmRemoveId === bookmark.id ? 'Tap again to remove' : <X size={14} />}
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        )}
                      </div>
                    ) : (
                      <div role="tabpanel" id="revision-panel-weakAreas" aria-labelledby="revision-tab-weakAreas">
                        <div className="weak-areas-layout">
                            {/* Subject Performance - Real Data */}
                            <div className="performance-card">
                                <div className="card-header">
                                    <BarChart3 size={20} />
                                    <h2>Subject performance</h2>
                                </div>
                                <div className="subjects-list">
                                    {weakSubjects.length > 0 ? (
                                        weakSubjects.map((subject, idx) => {
                                            const strength = subject.strength;
                                            let statusClass = 'critical';
                                            if (strength >= 60) statusClass = 'good';
                                            else if (strength >= 40) statusClass = 'average';
                                            
                                            return (
                                                <div key={idx} className="subject-item">
                                                    <div className="subject-header">
                                                        <span className="subject-name">{subject.name}</span>
                                                        <div className="subject-stats">
                                                            <span className={`status ${statusClass}`}>{strength}%</span>
                                                            <span className="improvement">
                                                                {subject.accuracyLabel}
                                                            </span>
                                                        </div>
                                                    </div>
                                                    <div className="progress-bar-container">
                                                        <div 
                                                            className={`progress-fill ${statusClass}`}
                                                            style={{ width: `${strength}%` }}
                                                        ></div>
                                                    </div>
                                                    <div className="subject-details">
                                                        <span>Questions attempted: {subject.questions}</span>
                                                        <span>Correct: {subject.correct}</span>
                                                    </div>
                                                    <button type="button" 
                                                        onClick={() => router.push(`/practice?subject=${subject.name}`)} 
                                                        className="practice-btn"
                                                    >
                                                        <Target size={14} />
                                                        Practise {subject.name}
                                                    </button>
                                                </div>
                                            );
                                        })
                                    ) : (
                                        <div className="no-data">
                                            <p>Complete a few quizzes and your subject performance will appear here.</p>
                                            <button type="button" onClick={goToQuiz} className="primary-btn small">
                                                Start practising
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Improvement Areas - Real Data */}
                            <div className="improvement-card">
                                <div className="card-header">
                                    <TrendingUp size={20} />
                                    <h2>Areas to improve</h2>
                                </div>
                                
                                <div className="priority-areas">
                                    <h3>Priority subjects (below 50% mastery)</h3>
                                    <div className="priority-list">
                                        {weakSubjects.filter(s => s.strength < 50).map(subject => (
                                            <div key={subject.name} className="priority-item">
                                                <div className="priority-dot critical"></div>
                                                <span>{subject.name}</span>
                                                <span className="priority-score">{subject.strength}% mastery</span>
                                                <span className="questions-count">{subject.questions} questions</span>
                                            </div>
                                        ))}
                                        {weakSubjects.filter(s => s.strength < 50).length === 0 && (
                                            <p className="no-priority">No priority subjects right now — every subject is at 50% or above.</p>
                                        )}
                                    </div>
                                </div>
                                
                                <div className="improving-areas">
                                    <h3>Building strength (50–70% mastery)</h3>
                                    <div className="improving-list">
                                        {weakSubjects.filter(s => s.strength >= 50 && s.strength < 70).map(subject => (
                                            <div key={subject.name} className="improving-item">
                                                <div className="priority-dot average"></div>
                                                <span>{subject.name}</span>
                                                <span className="improvement-score">{subject.accuracyLabel}</span>
                                                <span className="mastery-score">{subject.strength}%</span>
                                            </div>
                                        ))}
                                        {weakSubjects.filter(s => s.strength >= 50 && s.strength < 70).length === 0 && (
                                            <p className="no-priority">Nothing in this range yet — keep practising.</p>
                                        )}
                                    </div>
                                </div>

                                <div className="revision-tip">
                                    <Lightbulb size={16} />
                                    <p>A short daily session on your priority subjects beats one long weekly session.</p>
                                </div>
                            </div>

                            {/* Recommended Resources - Based on Weak Areas */}
                            <div className="resources-card">
                                <div className="card-header">
                                    <GraduationCap size={20} />
                                    <h2>Suggested resources</h2>
                                </div>
                                <div className="resources-list">
                                    {weakSubjects.filter(s => s.strength < 60).slice(0, 3).map(subject => (
                                        <div key={subject.name} className="resource-item">
                                            <div className="resource-icon" aria-hidden="true">📚</div>
                                            <div>
                                                <h3>{subject.name}</h3>
                                                <p>{(RECOMMENDED_RESOURCES[subject.name] || RECOMMENDED_RESOURCES.General).join(' · ')}</p>
                                                <Link href={`/practice?subject=${encodeURIComponent(subject.name)}`} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, color: 'var(--app-blue-text)', fontWeight: 700 }}>
                                                    Practise {subject.name} now
                                                </Link>
                                            </div>
                                        </div>
                                    ))}
                                    {weakSubjects.filter(s => s.strength < 60).length === 0 && (
                                        <div className="resource-item">
                                            <div className="resource-icon" aria-hidden="true">🎯</div>
                                            <div>
                                                <h3>Advanced practice</h3>
                                                <p>No subject is below 60% — try a mock test for exam conditions.</p>
                                                <Link href="/mock-test" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, color: 'var(--app-blue-text)', fontWeight: 700 }}>
                                                    Start a mock test
                                                </Link>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                      </div>
                    )}
                </main>
            </div>

            <style jsx>{`
                .revision-page {
                    min-height: 100vh;
                    background: var(--app-bg);
                    position: relative;
                    overflow-x: hidden;
                    font-family: 'Inter', sans-serif;
                }

                /* Background Effects */
                .bg-effects {
                    position: fixed;
                    inset: 0;
                    z-index: 0;
                    overflow: hidden;
                }

                .orb {
                    position: absolute;
                    border-radius: 50%;
                    filter: blur(80px);
                    opacity: 0.3;
                    animation: float 15s ease-in-out infinite;
                }

                .orb.blue {
                    width: 500px;
                    height: 500px;
                    background: #2563EB;
                    top: -200px;
                    right: -200px;
                }

                .orb.purple {
                    width: 400px;
                    height: 400px;
                    background: var(--app-blue);
                    bottom: -150px;
                    left: -150px;
                    animation-delay: -5s;
                }

                .orb.cyan {
                    width: 300px;
                    height: 300px;
                    background: #06b6d4;
                    top: 50%;
                    left: 50%;
                    transform: translate(-50%, -50%);
                    animation-delay: -10s;
                }

                .noise {
                    position: absolute;
                    inset: 0;
                    background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E");
                    background-size: 256px;
                    opacity: 0.02;
                    pointer-events: none;
                }

                .grid-pattern {
                    position: absolute;
                    inset: 0;
                    background-image: linear-gradient(rgba(37, 99, 235, 0.03) 1px, transparent 1px),
                                      linear-gradient(90deg, rgba(37, 99, 235, 0.03) 1px, transparent 1px);
                    background-size: 60px 60px;
                }

                @keyframes float {
                    0%, 100% { transform: translate(0, 0) scale(1); }
                    33% { transform: translate(30px, -30px) scale(1.1); }
                    66% { transform: translate(-20px, 20px) scale(0.9); }
                }

                .content-container {
                    position: relative;
                    z-index: 2;
                    max-width: 1400px;
                    margin: 0 auto;
                    padding: 2rem;
                }

                /* Header */
                .header-section {
                    text-align: center;
                    margin-bottom: 2rem;
                }

                .back-button {
                    position: absolute;
                    left: 2rem;
                    top: 2rem;
                    display: inline-flex;
                    align-items: center;
                    gap: 0.5rem;
                    background: var(--app-card);
                    border: 1px solid var(--app-border);
                    padding: 0.6rem 1.2rem;
                    border-radius: 50px;
                    color: var(--app-muted);
                    cursor: pointer;
                    transition: all 0.3s ease;
                }

                .back-button:hover {
                    background: rgba(37, 99, 235, 0.2);
                    border-color: rgba(37, 99, 235, 0.3);
                    color: var(--app-blue-text);
                    transform: translateX(-4px);
                }

                .hero-badge {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.5rem;
                    background: linear-gradient(135deg, rgba(37, 99, 235, 0.2), rgba(37, 99, 235, 0.2));
                    border: 1px solid rgba(37, 99, 235, 0.3);
                    padding: 0.5rem 1rem;
                    border-radius: 50px;
                    margin-bottom: 1.5rem;
                    font-size: 0.85rem;
                    color: var(--app-blue-text);
                }

                .hero-title {
                    font-size: 3rem;
                    font-weight: 800;
                    margin-bottom: 1rem;
                    color: var(--app-ink);
                }

                .gradient-text {
                    background: linear-gradient(135deg, var(--app-blue-text), var(--app-teal));
                    -webkit-background-clip: text;
                    background-clip: text;
                    color: transparent;
                }

                .hero-description {
                    font-size: 1.1rem;
                    color: var(--app-muted);
                    max-width: 600px;
                    margin: 0 auto;
                }

                /* Stats Grid */
                .stats-grid {
                    display: grid;
                    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
                    gap: 1rem;
                    margin-bottom: 2rem;
                }

                .stat-card {
                    background: var(--app-card);
                    backdrop-filter: blur(20px);
                    border: 1px solid var(--app-border);
                    border-radius: 20px;
                    padding: 1rem 1.5rem;
                    display: flex;
                    align-items: center;
                    gap: 1rem;
                    transition: transform 0.3s ease;
                }

                .stat-card:hover {
                    transform: translateY(-4px);
                }

                .stat-icon {
                    width: 48px;
                    height: 48px;
                    border-radius: 14px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }

                .stat-icon.bookmarks { background: linear-gradient(135deg, #2563EB, #2563eb); }
                .stat-icon.streak { background: linear-gradient(135deg, #f59e0b, #d97706); }
                .stat-icon.progress { background: linear-gradient(135deg, #10b981, #059669); }
                .stat-icon.mastered { background: linear-gradient(135deg, var(--app-blue), var(--app-blue)); }

                .stat-info .stat-value {
                    font-size: 1.8rem;
                    font-weight: 800;
                    color: var(--app-ink);
                    line-height: 1;
                }

                .stat-info .stat-label {
                    font-size: 0.8rem;
                    color: var(--app-muted);
                    margin-top: 0.25rem;
                }

                /* Tab Navigation */
                .tab-navigation {
                    display: flex;
                    justify-content: center;
                    gap: 1rem;
                    margin-bottom: 2rem;
                }

                .tab-btn {
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                    padding: 0.75rem 1.5rem;
                    background: var(--app-card);
                    border: 1px solid var(--app-border);
                    border-radius: 50px;
                    color: var(--app-muted);
                    cursor: pointer;
                    transition: all 0.3s ease;
                    font-weight: 500;
                    position: relative;
                }

                .tab-btn.active {
                    background: linear-gradient(135deg, #2563EB, var(--app-blue));
                    border-color: transparent;
                    color: #FFFFFF;
                }

                .badge {
                    position: absolute;
                    top: -8px;
                    right: -8px;
                    background: #DC2626;
                    color: #FFFFFF;
                    font-size: 0.75rem;
                    padding: 0.15rem 0.4rem;
                    border-radius: 50px;
                }

                .badge.warning {
                    background: var(--app-amber-soft);
                    color: var(--app-amber-text);
                }

                /* Flashcards Layout */
                .flashcards-layout {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 2rem;
                }

                .flashcard-section, .catalog-section {
                    background: var(--app-card);
                    backdrop-filter: blur(20px);
                    border: 1px solid var(--app-border);
                    border-radius: 24px;
                    padding: 1.5rem;
                }

                .section-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    flex-wrap: wrap;
                    gap: 0.75rem;
                    margin-bottom: 1.5rem;
                }

                .header-left {
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                }

                .header-left .icon {
                    color: var(--app-blue);
                }

                .section-header h2 {
                    font-size: 1.2rem;
                    font-weight: 700;
                    color: var(--app-ink);
                }

                .subject-filter {
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                    background: var(--app-card-2);
                    padding: 0.4rem 0.8rem;
                    border-radius: 8px;
                }

                .subject-filter select {
                    background: transparent;
                    border: none;
                    color: var(--app-ink);
                    font-size: 0.85rem;
                    cursor: pointer;
                }

                .card-counter {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    margin-bottom: 1.5rem;
                    padding: 0.75rem 1rem;
                    background: var(--app-card-2);
                    border-radius: 12px;
                }

                .card-counter .count {
                    font-size: 1.5rem;
                    font-weight: 800;
                    color: var(--app-blue-text);
                }

                .progress-badge {
                    background: rgba(37, 99, 235, 0.2);
                    padding: 0.25rem 0.75rem;
                    border-radius: 50px;
                    font-size: 0.8rem;
                }

                /* Flashcard */
                .flashcard-wrapper {
                    perspective: 1000px;
                    margin-bottom: 1.5rem;
                }

                .flashcard {
                    position: relative;
                    width: 100%;
                    height: 380px;
                    cursor: pointer;
                    transform-style: preserve-3d;
                    transition: transform 0.6s;
                }

                .flashcard-front, .flashcard-back {
                    position: absolute;
                    width: 100%;
                    height: 100%;
                    backface-visibility: hidden;
                    border-radius: 20px;
                    padding: 2rem;
                    display: flex;
                    flex-direction: column;
                    /* Lamba text center mein upar se kat-ta tha aur scroll
                       nahi hota tha: safe center + overflow-y auto. */
                    justify-content: flex-start;
                    justify-content: safe center;
                    overflow-y: auto;
                    overflow-wrap: anywhere;
                    align-items: center;
                    text-align: center;
                }

                .flashcard-front {
                    background: linear-gradient(135deg, var(--app-card), var(--app-bg));
                    border: 1px solid rgba(37, 99, 235, 0.3);
                }

                .flashcard-back {
                    background: linear-gradient(135deg, var(--app-bg), var(--app-card));
                    border: 1px solid rgba(16, 185, 129, 0.3);
                    transform: rotateY(180deg);
                }

                .card-badge {
                    position: absolute;
                    top: 1rem;
                    left: 1rem;
                    padding: 0.25rem 0.75rem;
                    border-radius: 50px;
                    font-size: 0.75rem;
                    display: flex;
                    align-items: center;
                    gap: 0.25rem;
                }

                .question-badge {
                    background: rgba(37, 99, 235, 0.2);
                    color: var(--app-blue-text);
                }

                .answer-badge {
                    background: rgba(16, 185, 129, 0.2);
                    color: var(--app-teal);
                }

                .question-text, .answer-text {
                    font-size: 1.1rem;
                    line-height: 1.6;
                    color: var(--app-ink);
                    margin: 1rem 0;
                }

                .topic-tag {
                    position: absolute;
                    bottom: 1rem;
                    left: 1rem;
                    display: flex;
                    align-items: center;
                    gap: 0.25rem;
                    font-size: 0.75rem;
                    color: var(--app-muted);
                }

                .flip-hint {
                    position: absolute;
                    bottom: 1rem;
                    right: 1rem;
                    display: flex;
                    align-items: center;
                    gap: 0.25rem;
                    font-size: 0.75rem;
                    color: var(--app-muted);
                }

                .action-buttons-flashcard {
                    position: absolute;
                    bottom: 1rem;
                    right: 1rem;
                    display: flex;
                    gap: 0.5rem;
                }

                .mastered-btn, .remove-btn {
                    padding: 0.4rem 0.8rem;
                    border-radius: 8px;
                    font-size: 0.75rem;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    gap: 0.25rem;
                    transition: all 0.3s ease;
                }

                .mastered-btn {
                    background: rgba(16, 185, 129, 0.2);
                    border: 1px solid rgba(16, 185, 129, 0.3);
                    color: var(--app-teal);
                }

                .mastered-btn:hover {
                    background: var(--app-teal-soft);
                }

                .remove-btn {
                    background: rgba(239, 68, 68, 0.2);
                    border: 1px solid rgba(239, 68, 68, 0.3);
                    color: var(--app-alert);
                }

                .remove-btn:hover {
                    background: var(--app-alert-soft);
                }

                .flashcard-controls {
                    display: flex;
                    justify-content: center;
                }

                .next-btn {
                    background: linear-gradient(135deg, #2563EB, #2563eb);
                    border: none;
                    padding: 0.75rem 2rem;
                    border-radius: 12px;
                    color: #FFFFFF;
                    font-weight: 600;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                    transition: all 0.3s ease;
                }

                .next-btn:hover {
                    transform: translateY(-2px);
                    box-shadow: 0 4px 20px rgba(37, 99, 235, 0.3);
                }

                /* Catalog Section */
                .catalog-list {
                    max-height: 500px;
                    overflow-y: auto;
                }

                .catalog-item {
                    margin-bottom: 0.75rem;
                    border: 1px solid var(--app-border);
                    border-radius: 12px;
                    overflow: hidden;
                }

                .catalog-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    padding: 1rem;
                    background: var(--app-card);
                    cursor: pointer;
                    transition: all 0.3s ease;
                }

                .catalog-header:hover {
                    background: var(--app-card);
                }

                .subject-info {
                    display: flex;
                    align-items: center;
                    gap: 0.75rem;
                    flex-wrap: wrap;
                }

                .subject-dot {
                    width: 8px;
                    height: 8px;
                    background: #2563EB;
                    border-radius: 50%;
                }

                .subject-info h3 {
                    font-size: 0.95rem;
                    font-weight: 600;
                    color: var(--app-ink);
                }

                .question-count {
                    font-size: 0.75rem;
                    color: var(--app-muted);
                }

                .performance-badge {
                    font-size: 0.75rem;
                    padding: 0.2rem 0.5rem;
                    border-radius: 4px;
                }

                .performance-badge.good {
                    background: rgba(16, 185, 129, 0.2);
                    color: var(--app-teal);
                }

                .performance-badge.average {
                    background: rgba(245, 158, 11, 0.2);
                    color: var(--app-amber-text);
                }

                .performance-badge.poor {
                    background: rgba(239, 68, 68, 0.2);
                    color: var(--app-alert);
                }

                .catalog-content {
                    padding: 1rem;
                    background: var(--app-card-2);
                }

                .question-item {
                    padding: 0.75rem;
                    margin-bottom: 0.5rem;
                    background: var(--app-card);
                    border-radius: 8px;
                    transition: all 0.3s ease;
                }

                .question-item:hover {
                    background: var(--app-card);
                }

                .question-preview {
                    font-size: 0.85rem;
                    color: var(--app-ink);
                    margin-bottom: 0.5rem;
                    line-height: 1.4;
                }

                .question-meta {
                    display: flex;
                    gap: 0.75rem;
                    align-items: center;
                    flex-wrap: wrap;
                }

                .question-meta .topic {
                    font-size: 0.75rem;
                    color: var(--app-muted);
                    background: var(--app-card);
                    padding: 0.2rem 0.5rem;
                    border-radius: 4px;
                }

                .question-meta .answer {
                    font-size: 0.75rem;
                    color: var(--app-teal);
                }

                .remove-icon {
                    background: none;
                    border: none;
                    color: var(--app-alert);
                    cursor: pointer;
                    opacity: 0.75;
                    transition: opacity 0.3s ease;
                }

                .question-item:hover .remove-icon, .question-item:focus-within .remove-icon {
                    opacity: 1;
                }

                /* Empty State */
                .empty-state {
                    text-align: center;
                    padding: 4rem;
                    background: var(--app-card);
                    backdrop-filter: blur(20px);
                    border: 1px solid var(--app-border);
                    border-radius: 24px;
                }

                .empty-icon {
                    width: 80px;
                    height: 80px;
                    background: rgba(37, 99, 235, 0.1);
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    margin: 0 auto 1.5rem;
                    color: #2563EB;
                }

                .empty-state h3 {
                    font-size: 1.3rem;
                    color: var(--app-ink);
                    margin-bottom: 0.5rem;
                }

                .empty-state p {
                    color: var(--app-muted);
                    margin-bottom: 1.5rem;
                }

                .primary-btn {
                    background: linear-gradient(135deg, #2563EB, #2563eb);
                    border: none;
                    padding: 0.75rem 1.5rem;
                    border-radius: 12px;
                    color: #FFFFFF;
                    font-weight: 600;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    gap: 0.5rem;
                    transition: all 0.3s ease;
                }

                .primary-btn:hover {
                    transform: translateY(-2px);
                    box-shadow: 0 4px 20px rgba(37, 99, 235, 0.3);
                }

                .primary-btn.small {
                    padding: 0.5rem 1rem;
                    font-size: 0.85rem;
                }

                /* Weak Areas Layout */
                .weak-areas-layout {
                    display: grid;
                    grid-template-columns: repeat(auto-fit, minmax(min(350px, 100%), 1fr));
                    gap: 1.5rem;
                }

                .performance-card, .improvement-card, .resources-card {
                    background: var(--app-card);
                    backdrop-filter: blur(20px);
                    border: 1px solid var(--app-border);
                    border-radius: 24px;
                    padding: 1.5rem;
                }

                .card-header {
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                    margin-bottom: 1.5rem;
                }

                .card-header svg {
                    color: #2563EB;
                }

                .card-header h3 {
                    font-size: 1.1rem;
                    font-weight: 700;
                    color: var(--app-ink);
                }

                .subjects-list {
                    display: flex;
                    flex-direction: column;
                    gap: 1rem;
                }

                .subject-item {
                    padding: 1rem;
                    background: var(--app-card-2);
                    border-radius: 12px;
                }

                .subject-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    margin-bottom: 0.5rem;
                    flex-wrap: wrap;
                    gap: 0.5rem;
                }

                .subject-name {
                    font-weight: 600;
                    color: var(--app-ink);
                }

                .subject-stats {
                    display: flex;
                    gap: 0.5rem;
                    align-items: center;
                }

                .improvement {
                    font-size: 0.75rem;
                }

                .progress-bar-container {
                    height: 4px;
                    background: var(--app-card-2);
                    border-radius: 2px;
                    overflow: hidden;
                    margin: 0.5rem 0;
                }

                .progress-fill {
                    height: 100%;
                    border-radius: 2px;
                    transition: width 0.5s ease;
                }

                .progress-fill.critical { background: #ef4444; }
                .progress-fill.average { background: #f59e0b; }
                .progress-fill.good { background: #10b981; }

                .subject-details {
                    display: flex;
                    justify-content: space-between;
                    font-size: 0.75rem;
                    color: var(--app-muted);
                    margin: 0.5rem 0;
                }

                .practice-btn {
                    width: 100%;
                    margin-top: 0.75rem;
                    background: rgba(37, 99, 235, 0.2);
                    border: 1px solid rgba(37, 99, 235, 0.3);
                    padding: 0.5rem;
                    border-radius: 8px;
                    color: var(--app-blue-text);
                    font-size: 0.8rem;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 0.25rem;
                    transition: all 0.3s ease;
                }

                .practice-btn:hover {
                    background: rgba(37, 99, 235, 0.3);
                }

                .priority-areas, .improving-areas {
                    margin-bottom: 1.5rem;
                }

                .priority-areas h4, .improving-areas h4 {
                    font-size: 0.85rem;
                    color: var(--app-muted);
                    margin-bottom: 0.75rem;
                }

                .priority-item, .improving-item {
                    display: flex;
                    align-items: center;
                    gap: 0.75rem;
                    padding: 0.5rem;
                    background: var(--app-card);
                    border-radius: 8px;
                    margin-bottom: 0.5rem;
                    flex-wrap: wrap;
                }

                .priority-dot {
                    width: 6px;
                    height: 6px;
                    border-radius: 50%;
                }

                .priority-dot.critical { background: #ef4444; }
                .priority-dot.average { background: #f59e0b; }

                .priority-score {
                    margin-left: auto;
                    font-size: 0.75rem;
                    color: var(--app-alert);
                }

                .questions-count {
                    font-size: 0.75rem;
                    color: var(--app-muted);
                }

                .improvement-score {
                    margin-left: auto;
                    font-size: 0.75rem;
                    color: var(--app-teal);
                }

                .mastery-score {
                    font-size: 0.75rem;
                    color: var(--app-muted);
                }

                .no-priority {
                    color: var(--app-muted);
                    font-size: 0.85rem;
                    text-align: center;
                    padding: 1rem;
                }

                .no-data {
                    text-align: center;
                    padding: 2rem;
                    color: var(--app-muted);
                }

                .revision-tip {
                    display: flex;
                    align-items: flex-start;
                    gap: 0.5rem;
                    padding: 1rem;
                    background: linear-gradient(135deg, rgba(245, 158, 11, 0.1), rgba(37, 99, 235, 0.1));
                    border-radius: 12px;
                    margin-top: 1rem;
                }

                .revision-tip svg {
                    color: var(--app-amber-text);
                    flex-shrink: 0;
                }

                .revision-tip p {
                    font-size: 0.85rem;
                    color: var(--app-muted);
                    line-height: 1.4;
                }

                .resources-list {
                    display: flex;
                    flex-direction: column;
                    gap: 0.75rem;
                }

                .resource-item {
                    display: flex;
                    align-items: center;
                    gap: 1rem;
                    padding: 0.75rem;
                    background: var(--app-card);
                    border-radius: 12px;
                    transition: all 0.3s ease;
                }

                .resource-item:hover {
                    background: var(--app-card);
                    transform: translateX(4px);
                }

                .resource-icon {
                    width: 40px;
                    height: 40px;
                    background: rgba(37, 99, 235, 0.1);
                    border-radius: 10px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 1.2rem;
                }

                .resource-item h4 {
                    font-size: 0.9rem;
                    font-weight: 600;
                    color: var(--app-ink);
                    margin-bottom: 0.2rem;
                }

                .resource-item p {
                    font-size: 0.75rem;
                    color: var(--app-muted);
                }

                .resource-item svg:last-child {
                    margin-left: auto;
                    color: var(--app-muted);
                }

                .no-questions {
                    text-align: center;
                    padding: 2rem;
                    color: var(--app-muted);
                }

                /* Responsive */
                @media (max-width: 968px) {
                    .content-container {
                        padding: 1rem;
                    }
                    
                    .hero-title {
                        font-size: 2rem;
                    }
                    
                    .back-button {
                        position: static;
                        margin-bottom: 1rem;
                        display: inline-flex;
                    }
                    
                    .flashcards-layout {
                        grid-template-columns: 1fr;
                    }
                    
                    .stats-grid {
                        grid-template-columns: repeat(2, 1fr);
                    }
                    
                    .tab-navigation {
                        flex-direction: column;
                    }
                    
                    .weak-areas-layout {
                        grid-template-columns: 1fr;
                    }
                }

                @media (max-width: 640px) {
                    .stats-grid {
                        grid-template-columns: 1fr;
                    }

                    .flashcard {
                        height: 450px;
                    }

                    .flashcard-front, .flashcard-back {
                        padding: 2.75rem 1.25rem 3.5rem;
                    }

                    .action-buttons-flashcard {
                        left: 1rem;
                        right: 1rem;
                        flex-wrap: wrap;
                        justify-content: flex-end;
                    }

                    /* iOS focus par zoom na kare isliye 16px. */
                    .subject-filter select {
                        font-size: 16px;
                        min-height: 44px;
                    }

                    .flashcard-section, .catalog-section {
                        padding: 1rem;
                    }
                    
                    .question-text, .answer-text {
                        font-size: 0.9rem;
                    }
                    
                    .subject-header {
                        flex-direction: column;
                        align-items: flex-start;
                    }
                }

                .mistakes-layout {
                    background: var(--app-card);
                    border: 1px solid var(--app-border);
                    border-radius: 20px;
                    padding: 2rem;
                    backdrop-filter: blur(10px);
                }

                .mistakes-grid {
                    display: grid;
                    grid-template-columns: repeat(auto-fill, minmax(min(400px, 100%), 1fr));
                    gap: 1.5rem;
                }

                .mistake-card {
                    background: var(--app-card);
                    border: 1px solid var(--app-border);
                    border-radius: 16px;
                    padding: 1.5rem;
                    display: flex;
                    flex-direction: column;
                    transition: all 0.3s ease;
                }

                .mistake-card.due {
                    border-left: 4px solid var(--accent-red, #ef4444);
                    background: linear-gradient(to right, rgba(239, 68, 68, 0.05), rgba(255, 255, 255, 0.02));
                }

                .mistake-card.upcoming {
                    border-left: 4px solid var(--accent-blue, #2563EB);
                }

                .mistake-header {
                    display: flex;
                    justify-content: space-between;
                    margin-bottom: 1rem;
                }

                .status-badge {
                    font-size: 0.75rem;
                    font-weight: 700;
                    padding: 0.3rem 0.6rem;
                    border-radius: 20px;
                }

                .due-badge { background: rgba(239, 68, 68, 0.2); color: var(--app-alert); }
                .upcoming-badge { background: rgba(37, 99, 235, 0.2); color: var(--app-blue-text); }
                .topic-badge { background: var(--app-card-2); font-size: 0.75rem; padding: 0.3rem 0.6rem; border-radius: 6px; }

                .mistake-question { font-size: 1.1rem; margin-bottom: 1.5rem; font-weight: 500; }
                
                .mistake-answers {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 1rem;
                    margin-bottom: 1.5rem;
                }

                .wrong-answer, .correct-answer {
                    padding: 1rem;
                    border-radius: 10px;
                    display: flex;
                    flex-direction: column;
                    gap: 0.5rem;
                }

                .wrong-answer { background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.2); }
                .wrong-answer .label { color: var(--app-alert); font-size: 0.8rem; text-transform: uppercase; }
                
                .correct-answer { background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.2); }
                .correct-answer .label { color: var(--app-teal); font-size: 0.8rem; text-transform: uppercase; }

                .mistake-explanation {
                    display: flex;
                    gap: 0.75rem;
                    background: rgba(0,0,0,0.3);
                    padding: 1rem;
                    border-radius: 10px;
                    font-size: 0.9rem;
                    color: var(--app-muted);
                    margin-bottom: 1.5rem;
                    flex: 1;
                }

                .mistake-actions {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    border-top: 1px solid var(--border-color, rgba(255,255,255,0.1));
                    padding-top: 1rem;
                    margin-top: auto;
                }

                .spaced-rep-progress {
                    display: flex;
                    align-items: center;
                    gap: 1rem;
                    font-size: 0.85rem;
                    color: var(--app-muted);
                }

                .spaced-rep-progress .dots { display: flex; gap: 0.5rem; }
                .spaced-rep-progress .dot { width: 12px; height: 12px; border-radius: 50%; background: var(--app-card-2); }
                .spaced-rep-progress .dot.done { background: var(--accent-green, #22c55e); box-shadow: 0 0 10px rgba(34, 197, 94, 0.4); }

                .mark-reviewed-btn {
                    background: var(--accent-blue, #2563EB);
                    color: #FFFFFF;
                    border: none;
                    padding: 0.6rem 1.2rem;
                    border-radius: 8px;
                    font-weight: 600;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                    transition: all 0.2s;
                }

                .mark-reviewed-btn:hover { background: #2563eb; transform: translateY(-2px); }

                @media (max-width: 768px) {
                    .mistakes-grid { grid-template-columns: 1fr; }
                    .mistake-answers { grid-template-columns: 1fr; }
                    .mistakes-layout { padding: 1rem; }
                    .mistake-card { padding: 1rem; }
                    .mistake-header { flex-wrap: wrap; gap: 0.5rem; }
                    .mistake-actions { flex-wrap: wrap; gap: 0.75rem; }
                    .mistake-question, .wrong-answer, .correct-answer,
                    .mistake-explanation { overflow-wrap: anywhere; min-width: 0; }
                }
            `}</style>
        </>
    );
};

export default RevisionPage;