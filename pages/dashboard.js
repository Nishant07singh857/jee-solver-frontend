import React, { useCallback, useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { gsap } from 'gsap';
import { auth, db, isFirebaseInitialized } from '../lib/firebase';
import { signOut } from 'firebase/auth';
import { collection, query, where, getDocs, doc, getDoc, onSnapshot, orderBy, limit } from 'firebase/firestore';
import DashboardLayout from '../components/DashboardLayout';
import { authFetch, apiGet, apiPost } from '../lib/apiAuth';
import { logoutWithBackend } from '../lib/logout';
import { API_BASE_URL } from '../lib/config';
import styles from '../styles/Dashboard.module.css';
import { startParticleBackground } from '../lib/particleBackground';
import { clearClientSessionData } from '../lib/sessionCleanup';
import { dailyGoalProgress, localDateKey } from '../lib/uiLogic';
import { toast } from '../lib/toast';
import { isTopicAggregateDoc } from '../lib/userProgress';
import { resolveCoinBalance } from '../lib/coins';

const DashboardPage = () => {
    const canvasRef = useRef(null);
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
    const [todayQuestions, setTodayQuestions] = useState(0);
    const [isAdmin, setIsAdmin] = useState(false);
    const [logoutBusy, setLogoutBusy] = useState(false);
    const [confirmingLogout, setConfirmingLogout] = useState(false);
    const [loading, setLoading] = useState(() => Boolean(isFirebaseInitialized && auth && db));
    const [error, setError] = useState(() => (!isFirebaseInitialized || !auth || !db)
        ? 'Sign-in is unavailable on this deployment (Firebase is not configured), so your dashboard data cannot load.'
        : null);

    const fetchUserData = useCallback(async (currentUser) => {
        if (!db) { setLoading(false); return; }
        try {
            setLoading(true);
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
            progressSnap.forEach(doc => {
                const data = doc.data();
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
        // Force loading to false after 3 seconds in case Firebase hangs
        const loadingTimer = setTimeout(() => {
            setLoading(false);
        }, 3000);

        if (!isFirebaseInitialized || !auth || !db) {
            return () => clearTimeout(loadingTimer);
        }
        let lastRefreshAt = 0;
        let adminProbeUid = null;
        // Admin link sirf confirm hone par: overview call success
        // ho tabhi card dikhta hai; 403 (normal user) par chup —
        // koi link nahi, koi error nahi. Per-uid ek hi probe.
        const probeAdmin = (currentUser) => {
            if (adminProbeUid === currentUser.uid) return;
            adminProbeUid = currentUser.uid;
            apiGet(`${API_BASE_URL}/admin/overview`, {}, { redirectOnAuthRequired: false })
                .then(() => setIsAdmin(true))
                .catch(() => setIsAdmin(false));
        };
        const refreshServerState = (currentUser) => {
            probeAdmin(currentUser);
            // focus + visibilitychange ek saath fire hote hain;
            // 5s ke andar duplicate refresh/update-streak roko.
            const now = Date.now();
            if (now - lastRefreshAt < 5000) return;
            lastRefreshAt = now;
            fetchUserData(currentUser);
            // Server streak + coins hi sach hain; newBalance bhi lo
            // (pehle ignore hota tha, coins stale rehte the).
            authFetch(`${API_BASE_URL}/users/update-streak?uid=${currentUser.uid}`, { method: 'POST' })
                .then(r => (r.ok ? r.json() : null))
                .then(d => {
                    if (!d) return;
                    if (typeof d.streak === 'number') setDailyStreak(d.streak);
                    if (typeof d.newBalance === 'number') setServerCoins(d.newBalance);
                })
                .catch(() => {});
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
    }, [router, fetchUserData, setupRealtimeUpdates]);

    // Three.js background: shared helper, sahi cleanup +
    // reduced-motion/data-saver skip (M-5). Canvas layout mein hai;
    // loading khatm hone par mount hota hai.
    useEffect(() => {
        if (loading || !canvasRef.current) return undefined;
        return startParticleBackground(canvasRef.current);
    }, [loading]);

    // GSAP intro animations (three.js se alag; pehle usi ke andar
    // the, isliye reduced-motion par bhi band nahi hote the).
    useEffect(() => {
        if (loading) return undefined;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
        const t = setTimeout(() => {
            if (document.querySelector(`.${styles.logo}`)) {
                const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
                tl.fromTo(`.${styles.logo}`, { opacity: 0, y: -30 }, { opacity: 1, y: 0, duration: 0.8 })
                  .fromTo(`.${styles.navBtn}`, { opacity: 0, y: -30 }, { opacity: 1, y: 0, duration: 0.8, stagger: 0.2 }, "-=0.6")
                  .fromTo(`.${styles.headerTitle}`, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 1 }, "-=0.4")
                  .fromTo(`.${styles.subtitle}`, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 1 }, "-=0.8")
                  .fromTo(`.${styles.statCard}`, { opacity: 0, y: 40, scale: 0.98 }, { opacity: 1, y: 0, scale: 1, duration: 0.6, stagger: 0.1 }, "-=0.6")
                  .fromTo(`.${styles.dashboardCard}`, { opacity: 0, y: 50, scale: 0.98 }, { opacity: 1, y: 0, scale: 1, duration: 0.7, stagger: 0.1 }, "-=0.4");
            }
        }, 500);
        return () => clearTimeout(t);
    }, [loading]);

    const handleCardClick = (path) => {
        router.push(`/${path}`);
    };
    
    // Logout galat tap se na ho (D5/G8): pehle confirm, phir action.
    const requestLogout = () => {
        if (!logoutBusy) setConfirmingLogout(true);
    };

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

    if (loading) {
        return (
            <main className={styles.loadingContainer} role="status" aria-label="Loading your dashboard">
                <Head>
                    <title>Dashboard | JEE Solver</title>
                </Head>
                <div style={{ width: 'min(720px, 92vw)' }}>
                    <p className={styles.loadingText} style={{ textAlign: 'center' }}>Loading your dashboard…</p>
                    <div aria-hidden="true" style={{ display: 'grid', gap: 16, marginTop: 20 }}>
                        <div className="skeleton" style={{ height: 44, borderRadius: 12, background: 'rgba(255,255,255,0.08)' }} />
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(200px,100%),1fr))', gap: 16 }}>
                            <div className="skeleton" style={{ height: 110, borderRadius: 16, background: 'rgba(255,255,255,0.08)' }} />
                            <div className="skeleton" style={{ height: 110, borderRadius: 16, background: 'rgba(255,255,255,0.08)' }} />
                            <div className="skeleton" style={{ height: 110, borderRadius: 16, background: 'rgba(255,255,255,0.08)' }} />
                        </div>
                        <div className="skeleton" style={{ height: 180, borderRadius: 16, background: 'rgba(255,255,255,0.08)' }} />
                    </div>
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
            canvasRef={canvasRef}
            error={error}
            setError={setError}
            stats={{ ...stats, jeeCoins: resolveCoinBalance(serverCoins, userData) ?? 0 }}
            quizDates={quizDates}
            dailyStreak={dailyStreak}
            weaknesses={weaknesses}
            dailyGoal={dailyGoalProgress(todayQuestions, userData?.dailyGoal)}
            handleCardClick={handleCardClick}
            onRetry={async () => {
                setError(null);
                const currentUser = auth?.currentUser;
                if (currentUser) await fetchUserData(currentUser);
                else window.location.reload();
            }}
            handleLogout={requestLogout}
            logoutBusy={logoutBusy}
            isAdmin={isAdmin}
        />

        {/* D1: ek saaf primary action — aaj ka kaam. Baaki 17 cards
            DashboardLayout mein hain; ye bar roz ke sabse zaroori
            kaam ko sabse aage rakhta hai. */}
        <div
            role="region" aria-label="Today's main action"
            style={{
                position: 'fixed', left: 16, bottom: 16, zIndex: 90,
                display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center',
                background: 'rgba(15,23,42,0.92)', backdropFilter: 'blur(10px)',
                border: '1px solid rgba(255,255,255,0.16)', borderRadius: 16,
                padding: 12, maxWidth: 'calc(100vw - 110px)',
                boxShadow: '0 18px 40px rgba(0,0,0,0.45)',
            }}
        >
            <span style={{ color: '#f1f5f9', fontWeight: 700 }}>
                {stats.problemsSolved > 0 ? "Aaj ka kaam" : 'Shuruaat yahan se'}
            </span>
            <button
                type="button" className="btn-primary"
                onClick={() => handleCardClick('practice')}
                style={{
                    minHeight: 48, padding: '12px 20px', borderRadius: 12,
                    border: 'none', background: '#4f46e5', color: '#fff',
                    fontWeight: 800, cursor: 'pointer',
                }}
            >
                {stats.problemsSolved > 0 ? 'Start today’s practice' : 'Start your first quiz'}
            </button>
            <button
                type="button" className="btn-secondary"
                onClick={() => handleCardClick('revision?tab=mistakes')}
                style={{
                    minHeight: 48, padding: '12px 16px', borderRadius: 12,
                    border: '1px solid rgba(255,255,255,0.3)',
                    background: 'transparent', color: '#e2e8f0',
                    fontWeight: 700, cursor: 'pointer',
                }}
            >
                Revise mistakes
            </button>
        </div>

        {confirmingLogout && (
            <div
                style={{
                    position: 'fixed', inset: 0, zIndex: 300,
                    background: 'rgba(2,6,23,0.72)', display: 'flex',
                    alignItems: 'center', justifyContent: 'center', padding: 16,
                }}
                onClick={(e) => { if (e.target === e.currentTarget) setConfirmingLogout(false); }}
            >
                <div
                    role="dialog" aria-modal="true"
                    aria-labelledby="logout-confirm-title"
                    aria-describedby="logout-confirm-desc"
                    style={{
                        background: '#1e293b', color: '#f1f5f9', borderRadius: 16,
                        padding: 24, maxWidth: 420, width: '100%',
                        border: '1px solid rgba(255,255,255,0.14)',
                    }}
                >
                    <h2 id="logout-confirm-title" style={{ marginTop: 0 }}>Log out?</h2>
                    <p id="logout-confirm-desc" style={{ color: '#cbd5e1', lineHeight: 1.6 }}>
                        Your progress, coins and streak stay saved on your account.
                        You will need to sign in again to continue.
                    </p>
                    <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        <button
                            type="button" autoFocus
                            onClick={() => setConfirmingLogout(false)}
                            style={{ minHeight: 48, padding: '12px 18px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.3)', background: 'transparent', color: '#e2e8f0', fontWeight: 700, cursor: 'pointer' }}
                        >
                            Stay signed in
                        </button>
                        <button
                            type="button" onClick={handleLogout} disabled={logoutBusy} aria-busy={logoutBusy}
                            style={{ minHeight: 48, padding: '12px 18px', borderRadius: 12, border: 'none', background: '#b91c1c', color: '#fff', fontWeight: 800, cursor: 'pointer' }}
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