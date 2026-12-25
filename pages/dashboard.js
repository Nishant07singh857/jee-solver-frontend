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
            const progressQuery = query(collection(db, 'userProgress'), where('userId', '==', currentUser.uid), limit(200));
            const progressSnap = await getDocs(progressQuery);
            const weakTopics = [];
            progressSnap.forEach(doc => {
                const data = doc.data();
                if (data.totalAttempts >= 2) {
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
    
    const handleLogout = async () => {
        if (logoutBusy) return;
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
            router.push('/login');
        } catch (error) {
            console.error('Logout Error:', error);
            setError('Log out failed. Please check your connection and try again.');
            setLogoutBusy(false);
        }
    };

    if (loading) {
        return (
            <div className={styles.loadingContainer}>
                <Head>
                    <title>Dashboard | JEE Solver</title>
                </Head>
                <div className={styles.loadingContent}>
                    <div className={styles.spinner}></div>
                    <p className={styles.loadingText}>Loading dashboard...</p>
                </div>
            </div>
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
            stats={{ ...stats, jeeCoins: serverCoins ?? userData?.jeeCoins ?? 0 }}
            quizDates={quizDates}
            dailyStreak={dailyStreak}
            weaknesses={weaknesses}
            dailyGoal={dailyGoalProgress(todayQuestions, userData?.dailyGoal)}
            handleCardClick={handleCardClick}
            handleLogout={handleLogout}
            logoutBusy={logoutBusy}
            isAdmin={isAdmin}
        />
        </>
    );
};

export default DashboardPage;