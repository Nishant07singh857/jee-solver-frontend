import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { auth, db, isFirebaseInitialized } from '../lib/firebase';
import { signOut } from 'firebase/auth';
import { collection, query, where, getDocs, doc, getDoc, onSnapshot, orderBy, limit } from 'firebase/firestore';
import DashboardLayout from '../components/DashboardLayout';
import { authFetch, apiGet, apiPost } from '../lib/apiAuth';
import { logoutWithBackend } from '../lib/logout';
import { API_BASE_URL } from '../lib/config';
import styles from '../styles/Dashboard.module.css';
import { clearClientSessionData } from '../lib/sessionCleanup';
import { dailyGoalProgress, localDateKey } from '../lib/uiLogic';
import { toast } from '../lib/toast';
import { isTopicAggregateDoc } from '../lib/userProgress';
import { resolveCoinBalance } from '../lib/coins';
import { cachedFetch } from '../lib/clientCache';

// Admin probe cache (module-level + sessionStorage, per-uid):
// pehle har dashboard mount par /admin/overview call hota tha aur
// normal student ko console mein baar-baar 403 dikhta tha. Ab ek
// uid ke liye session mein ek hi probe hota hai — result (admin
// hai ya 403 = nahi hai) sessionStorage mein yaad rehta hai, isliye
// remount/reload par dobara call nahi jaati. Account switch par
// naya uid cache mein nahi hota, uska apna ek probe chalta hai.
// Sirf pakka jawab (200/403) session mein save hota hai; network/
// server ki asthaayi gadbad module cache mein is page-load tak
// rehti hai taaki focus/remount par spam na ho, lekin reload par
// ek baar phir koshish ho sakti hai.
const ADMIN_PROBE_SESSION_KEY = 'jeeSolverAdminProbeByUid';
// uid -> boolean (pakka/astayi jawab) | Promise<boolean> (chal raha probe)
const adminProbeCache = new Map();

function readAdminProbeSession() {
    try {
        const raw = window.sessionStorage.getItem(ADMIN_PROBE_SESSION_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
}

// Cache mein jawab hai toh boolean, nahi toh undefined.
function peekAdminProbe(uid) {
    const cached = adminProbeCache.get(uid);
    if (typeof cached === 'boolean') return cached;
    if (cached) return undefined; // probe chal raha hai
    const stored = readAdminProbeSession()[uid];
    if (typeof stored === 'boolean') {
        adminProbeCache.set(uid, stored);
        return stored;
    }
    return undefined;
}

function probeAdminOnce(uid) {
    const cached = adminProbeCache.get(uid);
    if (cached !== undefined) return Promise.resolve(cached);
    const stored = peekAdminProbe(uid);
    if (stored !== undefined) return Promise.resolve(stored);
    const probe = apiGet(`${API_BASE_URL}/admin/overview`, {}, { redirectOnAuthRequired: false })
        .then(() => ({ isAdmin: true, definitive: true }))
        .catch((err) => ({
            isAdmin: false,
            // 403 = pakka jawab hai ki ye user admin nahi hai.
            definitive: Boolean(err && err.response && err.response.status === 403),
        }))
        .then(({ isAdmin, definitive }) => {
            adminProbeCache.set(uid, isAdmin);
            if (definitive) {
                try {
                    const byUid = readAdminProbeSession();
                    byUid[uid] = isAdmin;
                    window.sessionStorage.setItem(ADMIN_PROBE_SESSION_KEY, JSON.stringify(byUid));
                } catch {
                    // sessionStorage band ho toh module cache hi kaafi hai
                }
            }
            return isAdmin;
        });
    adminProbeCache.set(uid, probe);
    return probe;
}

const DashboardPage = () => {
    const router = useRouter();
    const [userData, setUserData] = useState(null);
    const [stats, setStats] = useState({
        problemsSolved: 0,
        timeFocused: '0 Mins',
        accuracy: '0%'
    });
    const [quizDates, setQuizDates] = useState([]);
    const [dailyStreak, setDailyStreak] = useState(0);
    // Server ke coins (update-streak/session) user doc se jeette
    // hain — pehle +10/mock/battle coins reload tak purane dikhte the.
    const [serverCoins, setServerCoins] = useState(null);
    const userRef = useRef(null);
    const [weaknesses, setWeaknesses] = useState([]);
    // Study plan ke liye: attempt hue topic (userProgress
    // aggregates) aur syllabus ke chapter (topics API).
    // Dono na milein toh remainingChapters null rehta hai —
    // plan imaandaar empty state dikhata hai, nakli chapter nahi.
    const [attemptedTopics, setAttemptedTopics] = useState(null);
    const [syllabusChapters, setSyllabusChapters] = useState(null);
    const [todayQuestions, setTodayQuestions] = useState(0);
    const [isAdmin, setIsAdmin] = useState(false);
    const [logoutBusy, setLogoutBusy] = useState(false);
    const [confirmingLogout, setConfirmingLogout] = useState(false);
    const [loading, setLoading] = useState(() => Boolean(isFirebaseInitialized && auth && db));
    const [error, setError] = useState(() => (!isFirebaseInitialized || !auth || !db)
        ? 'Sign-in is unavailable on this deployment (Firebase is not configured), so your dashboard data cannot load.'
        : null);
    // Streak/coins refresh fail ka chhota note — load error se alag
    // state, taaki ek ke success se dusra chup-chaap na ude.
    const [streakNote, setStreakNote] = useState(null);
    // Pehla load ho chuka hai ya nahi: refresh par skeleton nahi
    // aayega, aur data aaye bina error state nakli zero nahi
    // dikhayegi.
    const [hasLoadedData, setHasLoadedData] = useState(false);
    const hasLoadedRef = useRef(false);
    const logoutModalRef = useRef(null);
    const logoutReturnFocusRef = useRef(null);

    // Server streak + coins hi sach hain; newBalance bhi lo
    // (pehle ignore hota tha, coins stale rehte the). Fail par
    // chhota note error state mein — purana number chup-chaap
    // taaza nahi banta.
    const updateStreak = useCallback(async (currentUser) => {
        try {
            const response = await authFetch(
                `${API_BASE_URL}/users/update-streak?uid=${currentUser.uid}`,
                { method: 'POST' }
            );
            if (!response.ok) throw new Error('update-streak failed');
            const d = await response.json();
            if (typeof d.streak === 'number') setDailyStreak(d.streak);
            if (typeof d.newBalance === 'number') setServerCoins(d.newBalance);
            setStreakNote(null);
        } catch {
            setStreakNote('Your streak and coins could not refresh just now, so they may be out of date. Tap Retry to try again.');
        }
    }, []);

    const fetchUserData = useCallback(async (currentUser) => {
        if (!db) { setLoading(false); return; }
        try {
            // Refresh (focus/wapas aana) par skeleton nahi: pehla
            // load ho chuka ho toh purana data dikhta rahe.
            if (!hasLoadedRef.current) setLoading(true);
            const userDoc = await getDoc(doc(db, 'users', currentUser.uid));
            if (userDoc.exists()) {
                setUserData(userDoc.data());
            }

            // 🧠 Fetch AI Weaknesses from userProgress
            // DB-05: collection mein revision docs bhi hain jo cap
            // ki window khaate hain; revision page jitna cap rakho
            // aur hisaab sirf topic aggregates par chalao.
            const progressQuery = query(collection(db, 'userProgress'), where('userId', '==', currentUser.uid), limit(500));
            const progressSnap = await getDocs(progressQuery);
            const weakTopics = [];
            const attempted = [];
            progressSnap.forEach(doc => {
                const data = doc.data();
                if (isTopicAggregateDoc(doc.id, data, currentUser.uid) && data.topic) {
                    attempted.push(`${data.subject || ''}|${data.topic}`);
                }
                if (isTopicAggregateDoc(doc.id, data, currentUser.uid) && data.totalAttempts >= 2) {
                    const accuracy = data.correctAttempts / data.totalAttempts;
                    if (accuracy <= 0.5) { // If accuracy is 50% or below, flag as weakness
                        weakTopics.push({
                            topic: data.topic,
                            subject: data.subject,
                            accuracy: Math.round(accuracy * 100),
                            attempts: data.totalAttempts
                        });
                    }
                }
            });
            // Sort by most attempts with lowest accuracy
            weakTopics.sort((a, b) => a.accuracy - b.accuracy || b.attempts - a.attempts);
            setWeaknesses(weakTopics.slice(0, 3)); // Top 3 critical weaknesses
            setAttemptedTopics(attempted);
            hasLoadedRef.current = true;
            setHasLoadedData(true);
            setError(null);

        } catch (error) {
            console.error('Error fetching user data:', error);
            setError('Your dashboard data could not load right now. Please check your connection and try again.');
        } finally {
            setLoading(false);
        }
    }, []);

    // 🔥 Helper Function: Stats calculate karne ke liye
    const calculateStats = useCallback((snapshot) => {
        let totalQuestions = 0;
        let totalCorrect = 0;
        let totalTimeSeconds = 0;
        const dates = [];

        let todayCount = 0;
        const todayKey = localDateKey(new Date());
        snapshot.docs.forEach(doc => {
            const data = doc.data();
            totalQuestions += data.totalQuestions || 0;
            totalCorrect += data.correctAnswers || 0;
            totalTimeSeconds += data.timeSpent || 0;
            if (data.completedAt) {
                const d = data.completedAt.toDate ? data.completedAt.toDate() : new Date(data.completedAt);
                dates.push(d.toISOString());
                if (localDateKey(d) === todayKey) todayCount += data.totalQuestions || 0;
            }
        });
        setTodayQuestions(todayCount);

        const accuracy = totalQuestions > 0 
            ? Math.round((totalCorrect / totalQuestions) * 100) 
            : 0;

        let timeDisplay = '0 Mins';
        if (totalTimeSeconds > 3600) {
            timeDisplay = `${(totalTimeSeconds / 3600).toFixed(1)} Hrs`;
        } else {
            timeDisplay = `${Math.floor(totalTimeSeconds / 60)} Mins`;
        }

        setStats({
            problemsSolved: totalQuestions,
            timeFocused: timeDisplay,
            accuracy: `${accuracy}%`
        });
        setQuizDates(dates);

        // Streak yahan NAHI banta: server ka update-streak hi sach
        // hai. Pehle quiz-dates se bana streak server streak se race
        // karke use overwrite kar deta tha (login-only user ko 7 ke
        // badle 0 dikh sakta tha).
    }, []);

    // 🔥 Real-time Updates Setup
    const setupRealtimeUpdates = useCallback((currentUser) => {
        if (!db) return () => {};
        // Bounded read (F12): recent 200 results stats/heatmap/daily
        // goal ke liye kaafi hain; poori history browser mein nahi aati.
        const q = query(
            collection(db, 'quizResults'),
            where('userId', '==', currentUser.uid),
            orderBy('completedAt', 'desc'),
            limit(200)
        );

        const unsubscribe = onSnapshot(q, 
            (snapshot) => {
                calculateStats(snapshot);
            },
            (error) => {
                console.error('Real-time update error:', error);
                // Student ko developer bhasha/console link kabhi nahi.
                setError('Your dashboard stats could not load right now. Please try again in a few minutes.');
            }
        );

        return unsubscribe;
    }, [calculateStats]);

    useEffect(() => {
        // 12s mein data na aaye toh imaandaar error state + retry.
        // Pehle 3s par loading zabardasti band ho jaati thi aur
        // nakli zero wala dashboard asal jaisa dikhta tha.
        const loadingTimer = setTimeout(() => {
            if (!hasLoadedRef.current) {
                setLoading(false);
                setError('Your dashboard data is taking too long to load. Please check your connection and try again.');
            }
        }, 12000);

        if (!isFirebaseInitialized || !auth || !db) {
            return () => clearTimeout(loadingTimer);
        }
        let lastRefreshAt = 0;
        // Admin link sirf confirm hone par: overview call success
        // ho tabhi card dikhta hai; 403 (normal user) par chup —
        // koi link nahi, koi error nahi. Jawab per-uid cache
        // (module + sessionStorage) mein rehta hai, isliye ye
        // function kitni bhi baar chale, network probe ek uid ke
        // liye session mein ek hi baar jaata hai.
        const probeAdmin = (currentUser) => {
            const uid = currentUser.uid;
            const known = peekAdminProbe(uid);
            if (known !== undefined) {
                setIsAdmin(known);
                return;
            }
            // Naya uid / jawab pending: pichle account ka admin
            // card naye account ko na dikhe, isliye pehle band karo.
            setIsAdmin(false);
            probeAdminOnce(uid).then((result) => {
                // Probe ke dauraan account badal gaya ho toh purana
                // jawab naye account par mat lagao.
                if (userRef.current && userRef.current.uid === uid) {
                    setIsAdmin(result);
                }
            });
        };
        const refreshServerState = (currentUser) => {
            probeAdmin(currentUser);
            // focus + visibilitychange ek saath fire hote hain;
            // 5s ke andar duplicate refresh/update-streak roko.
            const now = Date.now();
            if (now - lastRefreshAt < 5000) return;
            lastRefreshAt = now;
            fetchUserData(currentUser);
            updateStreak(currentUser);
        };
        let realtimeUnsub = null;
        let realtimeUid = null;
        const unsubscribe = auth.onAuthStateChanged((currentUser) => {
            if (currentUser) {
                userRef.current = currentUser;
                refreshServerState(currentUser);
                // Account switch par purana listener band, naya uid wala.
                if (realtimeUid !== currentUser.uid) {
                    if (realtimeUnsub) realtimeUnsub();
                    realtimeUid = currentUser.uid;
                    realtimeUnsub = setupRealtimeUpdates(currentUser);
                }
            } else {
                setLoading(false);
                const next = encodeURIComponent(router.asPath || '/dashboard');
                router.replace(`/login?next=${next}`);
            }
        });
        // Dusre page se wapas aane / tab focus par taaza coins+streak.
        const onVisible = () => {
            if (document.visibilityState === 'visible' && userRef.current) {
                refreshServerState(userRef.current);
            }
        };
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('focus', onVisible);

        return () => {
            clearTimeout(loadingTimer);
            unsubscribe();
            if (realtimeUnsub) realtimeUnsub();
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('focus', onVisible);
        };
    }, [router, fetchUserData, setupRealtimeUpdates, updateStreak]);

    // Premium light shell: staggered fade+rise CSS se DashboardLayout
    // mein hai (prefers-reduced-motion wahan respect hota hai).

    const handleCardClick = (path) => {
        router.push(`/${path}`);
    };
    
    // Retry streak + fetch dono chalata hai — streak note ka
    // Retry sirf fetch chalaye toh note kabhi saaf nahi hota tha.
    const handleRetryDashboard = useCallback(async () => {
        setError(null);
        setStreakNote(null);
        const currentUser = auth?.currentUser;
        if (currentUser) {
            await Promise.allSettled([
                fetchUserData(currentUser),
                updateStreak(currentUser),
            ]);
        } else {
            window.location.reload();
        }
    }, [fetchUserData, updateStreak]);

    // Logout galat tap se na ho (D5/G8): pehle confirm, phir action.
    const requestLogout = () => {
        if (logoutBusy) return;
        // Band hone par focus yahin wapas aayega.
        logoutReturnFocusRef.current = document.activeElement;
        setConfirmingLogout(true);
    };

    // Modal keyboard vyavhaar: Escape band kare, Tab andar hi
    // ghume (focus trap), band hone par focus trigger par wapas.
    useEffect(() => {
        if (!confirmingLogout) return undefined;
        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                setConfirmingLogout(false);
                return;
            }
            if (event.key !== 'Tab' || !logoutModalRef.current) return;
            const focusable = logoutModalRef.current.querySelectorAll(
                'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            );
            if (focusable.length === 0) {
                event.preventDefault();
                return;
            }
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey && (document.activeElement === first
                || !logoutModalRef.current.contains(document.activeElement))) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && (document.activeElement === last
                || !logoutModalRef.current.contains(document.activeElement))) {
                event.preventDefault();
                first.focus();
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('keydown', onKeyDown);
            const target = logoutReturnFocusRef.current;
            if (target && typeof target.focus === 'function'
                && document.contains(target)) {
                target.focus();
            }
        };
    }, [confirmingLogout]);

    const handleLogout = async () => {
        if (logoutBusy) return;
        setConfirmingLogout(false);
        if (!auth || !isFirebaseInitialized) { router.push('/login'); return; }
        setLogoutBusy(true);
        try {
            // Backend token revoke pehle (POST /auth/logout),
            // fail ho toh bhi client signOut hota hai.
            await logoutWithBackend({
                apiPost,
                apiBaseUrl: API_BASE_URL,
                signOut: () => signOut(auth),
                clearClientSessionData,
            });
            toast('You have been logged out. See you soon!', 'success');
            router.push('/login');
        } catch (error) {
            console.error('Logout Error:', error);
            setError('Log out did not go through. Check your connection and try again — you are still signed in.');
            toast('Log out did not go through. You are still signed in — try again.', 'error');
            setLogoutBusy(false);
        }
    };

    // Syllabus chapter ek baar: wahi topics API + cache jo
    // practice page use karta hai. Koi subject fail ho toh
    // poori list unknown (null) — aadhi list se "bache chapter"
    // ka jhootha hisaab nahi banta.
    useEffect(() => {
        let cancelled = false;
        const subjects = ['Physics', 'Chemistry', 'Maths'];
        Promise.allSettled(subjects.map((subject) => cachedFetch(
            `topics:${subject}`,
            300000,
            async () => {
                const response = await apiGet(`${API_BASE_URL}/questions/topics?subject=${subject}`);
                return response.data;
            },
        ))).then((results) => {
            if (cancelled) return;
            if (results.some((result) => result.status !== 'fulfilled'
                || !Array.isArray(result.value?.topics))) return;
            setSyllabusChapters(results.flatMap((result, index) => result.value.topics
                .filter((topic) => typeof topic === 'string' && topic.trim())
                .map((topic) => ({ subject: subjects[index], topic }))));
        }).catch(() => { /* plan bina chapter ke chalega */ });
        return () => { cancelled = true; };
    }, []);

    const remainingChapters = useMemo(() => {
        if (!syllabusChapters || !attemptedTopics) return null;
        const normalize = (subject, topic) => {
            const name = String(subject || '').trim().toLowerCase();
            const canonical = name === 'mathematics' ? 'maths' : name;
            return `${canonical}|${String(topic || '').trim().toLowerCase()}`;
        };
        const attempted = new Set(attemptedTopics.map((entry) => {
            const [subject, ...rest] = entry.split('|');
            return normalize(subject, rest.join('|'));
        }));
        return syllabusChapters.filter(
            (chapter) => !attempted.has(normalize(chapter.subject, chapter.topic)),
        );
    }, [syllabusChapters, attemptedTopics]);

    if (loading) {
        return (
            <main className={styles.loadingContainer} role="status" aria-label="Loading your dashboard">
                <Head>
                    <title>Dashboard | JEE Solver</title>
                </Head>
                <div style={{ width: 'min(720px, 92vw)' }}>
                    <p className={styles.loadingText} style={{ textAlign: 'center' }}>Loading your dashboard…</p>
                    <div aria-hidden="true" style={{ display: 'grid', gap: 16, marginTop: 20 }}>
                        <div className="skeleton" style={{ height: 44, borderRadius: 12, background: 'var(--skeleton, #E4EBF6)' }} />
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(200px,100%),1fr))', gap: 16 }}>
                            <div className="skeleton" style={{ height: 110, borderRadius: 16, background: 'var(--skeleton, #E4EBF6)' }} />
                            <div className="skeleton" style={{ height: 110, borderRadius: 16, background: 'var(--skeleton, #E4EBF6)' }} />
                            <div className="skeleton" style={{ height: 110, borderRadius: 16, background: 'var(--skeleton, #E4EBF6)' }} />
                        </div>
                        <div className="skeleton" style={{ height: 180, borderRadius: 16, background: 'var(--skeleton, #E4EBF6)' }} />
                    </div>
                </div>
            </main>
        );
    }

    // Data aaya hi nahi aur error hai: sirf error state + retry.
    // Nakli zero wala poora dashboard asal jaisa nahi dikhega.
    if (!hasLoadedData && error) {
        return (
            <main className={styles.loadingContainer}>
                <Head>
                    <title>Dashboard | JEE Solver</title>
                </Head>
                <div role="alert" style={{ width: 'min(560px, 92vw)', textAlign: 'center' }}>
                    <h1 style={{ fontSize: '1.4rem' }}>Dashboard could not load</h1>
                    <p className={styles.loadingText}>{error}</p>
                    <button
                        type="button"
                        onClick={handleRetryDashboard}
                        style={{ minHeight: 48, padding: '12px 28px', borderRadius: 999, border: 'none', background: 'var(--app-blue, #2563eb)', color: '#fff', fontWeight: 700, cursor: 'pointer', marginTop: 16 }}
                    >
                        Try again
                    </button>
                </div>
            </main>
        );
    }

    return (
        <>
        <Head>
            <title>Dashboard | JEE Solver</title>
        </Head>
        <DashboardLayout
            error={error || streakNote}
            setError={(value) => {
                setError(value);
                if (!value) setStreakNote(null);
            }}
            stats={{ ...stats, jeeCoins: resolveCoinBalance(serverCoins, userData) }}
            quizDates={quizDates}
            dailyStreak={dailyStreak}
            weaknesses={weaknesses}
            remainingChapters={remainingChapters}
            studentName={userData?.displayName || null}
            dailyGoal={dailyGoalProgress(todayQuestions, userData?.dailyGoal)}
            handleCardClick={handleCardClick}
            onRetry={handleRetryDashboard}
            handleLogout={requestLogout}
            logoutBusy={logoutBusy}
            isAdmin={isAdmin}
        />

        {confirmingLogout && (
            <div
                className={styles.modalOverlay}
                onClick={(e) => { if (e.target === e.currentTarget) setConfirmingLogout(false); }}
            >
                <div
                    ref={logoutModalRef}
                    role="dialog" aria-modal="true"
                    aria-labelledby="logout-confirm-title"
                    aria-describedby="logout-confirm-desc"
                    className={styles.modalCard}
                >
                    <h2 id="logout-confirm-title" style={{ marginTop: 0 }}>Log out?</h2>
                    <p id="logout-confirm-desc" className={styles.modalText}>
                        Your progress, coins and streak stay saved on your account.
                        You will need to sign in again to continue.
                    </p>
                    <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        <button
                            type="button" autoFocus
                            onClick={() => setConfirmingLogout(false)}
                            className={styles.modalGhost}
                        >
                            Stay signed in
                        </button>
                        <button
                            type="button" onClick={handleLogout} disabled={logoutBusy} aria-busy={logoutBusy}
                            className={styles.modalDanger}
                        >
                            {logoutBusy ? 'Logging out…' : 'Yes, log out'}
                        </button>
                    </div>
                </div>
            </div>
        )}
        </>
    );
};

export default DashboardPage;