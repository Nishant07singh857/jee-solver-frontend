import React, { useEffect, useState, useRef, useCallback } from 'react';
import Head from 'next/head';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { 
  ArrowLeft, BarChart2, CheckCircle, Target, 
  Award, Calendar, Zap, Star, 
  Atom, FlaskConical, Sigma
} from 'lucide-react';
import dynamic from 'next/dynamic';
// Recharts lazy chunk mein hai (components/ProgressCharts.js) —
// initial bundle mein nahi, charts data ke baad hi chahiye.
const SubjectPerformanceChart = dynamic(
  () => import('../components/ProgressCharts').then((m) => m.SubjectPerformanceChart),
  { ssr: false, loading: () => <p role="status">Loading chart…</p> }
);
const WeeklyProgressChart = dynamic(
  () => import('../components/ProgressCharts').then((m) => m.WeeklyProgressChart),
  { ssr: false, loading: () => <p role="status">Loading chart…</p> }
);
import { auth, db, isFirebaseInitialized } from '../lib/firebase';
import { collection, query, where, getDocs, orderBy, limit, doc, getDoc } from 'firebase/firestore';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { normalizeSubject } from '../lib/quizContract';
import { localDateKey, safePercent } from '../lib/uiLogic';

// Register GSAP plugins
if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger);
}

// Predefined particle positions — render mein Math.random impure hai
// aur hydration mismatch bhi deta hai (practice.js wala hi pattern).
const PREDEFINED_PARTICLES = Array.from({ length: 40 }, (_, i) => ({
    top: `${(i * 23 + 11) % 100}%`,
    left: `${(i * 31 + 7) % 100}%`,
    opacity: (i % 10) * 0.03 + 0.1,
    width: `${(i % 8) + 4}px`,
    height: `${(i % 7) + 4}px`,
    background: `rgba(255, 255, 255, ${(i % 5) * 0.05 + 0.05})`,
    boxShadow: `0 0 ${(i % 10) + 5}px rgba(255, 255, 255, 0.5)`,
}));

const ProgressPage = () => {
    const [overallStats, setOverallStats] = useState({
        totalQuestions: 0,
        correctAnswers: 0,
        accuracy: 0,
        streak: 0,
        performanceLabel: "N/A"
    });
    const [subjectPerformance, setSubjectPerformance] = useState([
        { name: 'Physics', accuracy: 0, color: '#2563EB' },
        { name: 'Chemistry', accuracy: 0, color: '#22c55e' },
        { name: 'Maths', accuracy: 0, color: '#f97316' },
    ]);
    const [topicHeatmapData, setTopicHeatmapData] = useState({
        Physics: [],
        Chemistry: [],
        Maths: [],
    });
    const [weeklyProgress, setWeeklyProgress] = useState([]);
    const [loading, setLoading] = useState(() => Boolean(isFirebaseInitialized && auth && db));
    const [loadError, setLoadError] = useState(() => (!isFirebaseInitialized || !auth || !db)
        ? 'Sign-in is unavailable on this deployment (Firebase is not configured), so your progress cannot load.'
        : '');
    const router = useRouter();
    const particlesRef = useRef([]);
    const lightsRef = useRef([]);
    const lenisRef = useRef(null);

    useEffect(() => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
        let cancelled = false;
        let rafId = null;
        let lenis = null;
        (async () => {
            const Lenis = (await import('lenis')).default;
            if (cancelled) return;
            lenis = new Lenis({
                duration: 1.2,
                easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
                orientation: 'vertical',
                gestureOrientation: 'vertical',
                smoothWheel: true,
                wheelMultiplier: 1,
                touchMultiplier: 2,
            });
            lenisRef.current = lenis;
            const raf = (time) => {
                lenis.raf(time);
                rafId = requestAnimationFrame(raf);
            };
            rafId = requestAnimationFrame(raf);
        })().catch(() => { /* Native scrolling remains available. */ });
        return () => {
            cancelled = true;
            if (rafId !== null) cancelAnimationFrame(rafId);
            if (lenis) lenis.destroy();
            lenisRef.current = null;
        };
    }, []);

    // Helper function to calculate weekly progress
    const calculateWeeklyProgress = useCallback((results) => {
        const weeklyData = [];
        const today = new Date();
        
        for (let i = 6; i >= 0; i--) {
            const date = new Date();
            date.setDate(today.getDate() - i);
            const dateStr = localDateKey(date);
            
            const dayResults = results.filter(result => {
                if (!result.completedAt) return false;
                const resultDate = localDateKey(result.completedAt.toDate ?
                    result.completedAt.toDate() : result.completedAt);
                return resultDate === dateStr;
            });
            
            let dayQuestions = 0;
            let dayCorrect = 0;
            
            dayResults.forEach(result => {
                if (result.questions) {
                    dayQuestions += result.questions.length;
                    dayCorrect += result.correctAnswers || 0;
                }
            });
            
            const dayAccuracy = safePercent(dayCorrect, dayQuestions);
            
            weeklyData.push({
                day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getDay()],
                accuracy: dayAccuracy,
                questions: dayQuestions
            });
        }
        
        return weeklyData;
    }, []);

    // Accuracy label — cohort data hai hi nahi, isliye "Top X%"
    // jaisa nakli rank dawa nahi; sirf apni accuracy ka label hai.
    const calculatePerformanceLabel = useCallback((accuracy) => {
        if (accuracy >= 90) return "Excellent";
        if (accuracy >= 80) return "Very Good";
        if (accuracy >= 70) return "Good";
        if (accuracy >= 60) return "Fair";
        if (accuracy >= 50) return "Improving";
        if (accuracy > 0) return "Needs Improvement";
        return "Start Practicing";
    }, []);

    const fetchUserProgress = useCallback(async (userId) => {
        if (!db) { setLoading(false); return; }
        try {
            setLoading(true);
            
            // Fetch quiz results instead of quiz attempts
            // Bounded read (F12): recent 200 results.
            const resultsQuery = query(
                collection(db, 'quizResults'),
                where('userId', '==', userId),
                orderBy('completedAt', 'desc'),
                limit(200)
            );
            
            const resultsSnapshot = await getDocs(resultsQuery);
            
            if (resultsSnapshot.empty) {
                setWeeklyProgress(calculateWeeklyProgress([]));
                setLoading(false);
                return;
            }
            
            const results = resultsSnapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
            
            // Calculate overall stats
            let totalQuestions = 0;
            let correctAnswers = 0;
            const subjectStats = {
                Physics: { total: 0, correct: 0 },
                Chemistry: { total: 0, correct: 0 },
                Maths: { total: 0, correct: 0 },
                General: { total: 0, correct: 0 }
            };
            const topicStats = {
                Physics: {},
                Chemistry: {},
                Maths: {},
                General: {}
            };
            
            // Process each quiz result with better error handling
            results.forEach(result => {
                if (result.questions && Array.isArray(result.questions)) {
                    totalQuestions += result.questions.length;
                    correctAnswers += result.correctAnswers || 0;
                    
                    result.questions.forEach(question => {
                      // Flows audit #9: 'General' ko Chemistry mein
                      // ginna jhooth tha — subject accuracy galat
                      // hoti thi. General apna alag bucket hai;
                      // anjaan subject bhi wahin jaata hai.
                      const subject = normalizeSubject(question.subject || result.subject);
                      const topic = question.topic || 'General';
                      const isCorrect = question.isCorrect || false;
                        
                        // Update subject stats
                        if (subjectStats[subject]) {
                            subjectStats[subject].total++;
                            if (isCorrect) subjectStats[subject].correct++;
                        }
                        
                        // Update topic stats
                        if (topicStats[subject]) {
                            if (!topicStats[subject][topic]) {
                                topicStats[subject][topic] = { total: 0, correct: 0 };
                            }
                            topicStats[subject][topic].total++;
                            if (isCorrect) topicStats[subject][topic].correct++;
                        }
                    });
                }
            });
            
            // Calculate accuracy
            const accuracy = totalQuestions > 0 ? Math.round((correctAnswers / totalQuestions) * 100) : 0;
            
            // Calculate subject performance with fallbacks
            const subjectPerformanceData = [
                { 
                    name: 'Physics', 
                    accuracy: subjectStats.Physics.total > 0 ? 
                        Math.round((subjectStats.Physics.correct / subjectStats.Physics.total) * 100) : 0,
                    color: '#2563EB' 
                },
                { 
                    name: 'Chemistry', 
                    accuracy: subjectStats.Chemistry.total > 0 ? 
                        Math.round((subjectStats.Chemistry.correct / subjectStats.Chemistry.total) * 100) : 0,
                    color: '#22c55e' 
                },
                {
                    name: 'Maths',
                    accuracy: subjectStats.Maths.total > 0 ?
                        Math.round((subjectStats.Maths.correct / subjectStats.Maths.total) * 100) : 0,
                    color: '#f97316'
                },
                ...(subjectStats.General.total > 0 ? [{
                    name: 'General',
                    accuracy: Math.round((subjectStats.General.correct / subjectStats.General.total) * 100),
                    color: 'var(--app-muted)'
                }] : []),
            ];
            
            // Calculate topic performance for heatmap with better data
            const heatmapData = {
                Physics: [],
                Chemistry: [],
                Maths: [],
                General: []
            };
            
            Object.keys(topicStats).forEach(subject => {
                Object.keys(topicStats[subject]).forEach(topic => {
                    const stats = topicStats[subject][topic];
                    const topicAccuracy = stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0;
                    
                    // Only show topics with at least 2 attempts and filter out "Unknown"
                    if (stats.total >= 2 && topic !== 'Unknown' && topic !== 'General') {
                        heatmapData[subject].push({
                            topic: topic,
                            score: topicAccuracy,
                            attempts: stats.total,
                            correct: stats.correct
                        });
                    }
                });
                
                // Sort by score descending and limit to top 5
                heatmapData[subject].sort((a, b) => b.score - a.score);
                heatmapData[subject] = heatmapData[subject].slice(0, 5);
                
                // If no topics, add a placeholder
                if (heatmapData[subject].length === 0) {
                    heatmapData[subject].push({
                        topic: 'Practice more to see topics',
                        score: 0
                    });
                }
            });
            
            // Calculate weekly progress (last 7 days)
            const weeklyData = calculateWeeklyProgress(results);
            
            // Streak ek hi hisab: server ka users/{uid}.streak
            // (dashboard bhi wahi dikhata hai; pehle progress quiz
            // dates se alag number banata tha).
            let streak = 0;
            try {
                const userSnap = await getDoc(doc(db, 'users', userId));
                if (userSnap.exists() && typeof userSnap.data().streak === 'number') {
                    streak = userSnap.data().streak;
                }
            } catch { /* streak na mile toh 0, baaki stats chalein */ }
            
            // Set all state with calculated data
            setOverallStats({
                totalQuestions,
                correctAnswers,
                accuracy,
                streak,
                performanceLabel: calculatePerformanceLabel(accuracy)
            });
            
            setSubjectPerformance(subjectPerformanceData);
            setTopicHeatmapData(heatmapData);
            setWeeklyProgress(weeklyData);
            
        } catch (error) {
            console.error('Error fetching user progress:', error);
            // Index/query fail par chup-chaap zeros dikhana jhooth
            // tha (lagta tha data hai hi nahi). Imaandaar error do;
            // student ko console/index ki bhasha kabhi nahi.
            setLoadError('Your progress could not load right now. Please try again in a few minutes — your completed quizzes are safe.');
        } finally {
            setLoading(false);
        }
    }, [calculateWeeklyProgress, calculatePerformanceLabel]);

    useEffect(() => {
        if (!isFirebaseInitialized || !auth || !db) return undefined;
        const unsubscribe = auth.onAuthStateChanged(async (currentUser) => {
            if (currentUser) {
                await fetchUserProgress(currentUser.uid);
            } else {
                const next = encodeURIComponent(router.asPath || '/progress');
                router.replace(`/login?next=${next}`);
            }
        });

        return () => unsubscribe();
    }, [fetchUserProgress, router]);

    useEffect(() => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
        const initAnimations = () => {
            // Animate ambient lights
            lightsRef.current.forEach((light, index) => {
                if (light) {
                    gsap.to(light, {
                        x: Math.random() * 100 - 50,
                        y: Math.random() * 100 - 50,
                        duration: 20 + Math.random() * 10,
                        repeat: -1,
                        yoyo: true,
                        ease: "sine.inOut",
                        delay: index * 2
                    });
                }
            });

            // Animate particles with flowing motion
            particlesRef.current.forEach((particle, index) => {
                if (particle) {
                    const timeline = gsap.timeline({ repeat: -1 });
                    
                    timeline.to(particle, {
                        x: `+=${Math.random() * 100 - 50}`,
                        y: `+=${Math.random() * 60 - 30}`,
                        rotation: Math.random() * 20 - 10,
                        duration: 30 + Math.random() * 20,
                        ease: "sine.inOut",
                    }).to(particle, {
                        x: `+=${Math.random() * 80 - 40}`,
                        y: `+=${Math.random() * 40 - 20}`,
                        rotation: Math.random() * 15 - 7.5,
                        duration: 25 + Math.random() * 15,
                        ease: "sine.inOut",
                    });
                    
                    gsap.to(particle, {
                        opacity: Math.random() * 0.3 + 0.2,
                        duration: 5 + Math.random() * 10,
                        repeat: -1,
                        yoyo: true,
                        ease: "sine.inOut",
                        delay: index * 0.5
                    });
                }
            });

            // Scroll animations for sections
            gsap.utils.toArray('.progress-section').forEach((section, i) => {
                gsap.fromTo(section, 
                    { y: 50, opacity: 0 },
                    {
                        y: 0,
                        opacity: 1,
                        duration: 0.8,
                        scrollTrigger: {
                            trigger: section,
                            start: "top 85%",
                            end: "bottom 20%",
                            toggleActions: "play none none reverse"
                        },
                        delay: i * 0.1
                    }
                );
            });

            // Animate stat cards
            gsap.utils.toArray('.stat-card').forEach((card, i) => {
                gsap.fromTo(card, 
                    { y: 30, opacity: 0 },
                    {
                        y: 0,
                        opacity: 1,
                        duration: 0.7,
                        scrollTrigger: {
                            trigger: card,
                            start: "top 90%",
                            toggleActions: "play none none reverse"
                        },
                        delay: i * 0.1,
                        ease: "back.out(1.2)"
                    }
                );
            });
        };

        const timer = setTimeout(initAnimations, 100);
        const animatedEls = [...lightsRef.current, ...particlesRef.current];
        return () => {
            clearTimeout(timer);
            animatedEls.forEach((el) => {
                if (el) gsap.killTweensOf(el);
            });
            ScrollTrigger.getAll().forEach((trigger) => trigger.kill());
            gsap.killTweensOf('.progress-section, .stat-card');
        };
    }, [loading]);

    useEffect(() => {
        if (!loading && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            gsap.to(".progress-section", {
                opacity: 1,
                y: 0,
                duration: 0.8,
                stagger: 0.15,
                ease: 'power3.out',
                delay: 0.3
            });
            
            gsap.to(".stat-card", {
                opacity: 1,
                y: 0,
                duration: 0.6,
                stagger: 0.1,
                ease: 'back.out(1.7)',
                delay: 0.5
            });
        }
    }, [loading]);

    const handleBackClick = () => router.push("/dashboard");

    const getHeatmapColor = (score) => {
        if (score >= 90) return 'from-emerald-400 to-green-600';
        if (score >= 80) return 'from-green-400 to-emerald-500';
        if (score >= 70) return 'from-amber-400 to-yellow-500';
        if (score >= 60) return 'from-orange-400 to-amber-500';
        return 'from-rose-400 to-red-500';
    };

    if (loading) {
        return (
            <main className="min-h-screen bg-[var(--app-bg)] text-[var(--app-ink)] font-sans p-4 sm:p-8 flex items-center justify-center">
                <Head>
                    <title>Your progress | JEE Solver</title>
                </Head>
                <div className="text-center w-full max-w-md" role="status">
                    <p>Loading your progress…</p>
                    <div aria-hidden="true" className="skeleton mt-4" style={{ height: 200, borderRadius: 20, background: 'var(--app-card)' }} />
                </div>
            </main>
        );
    }

    if (loadError) {
        return (
            <main className="min-h-screen bg-[var(--app-bg)] text-[var(--app-ink)] font-sans p-4 sm:p-8 flex items-center justify-center">
                <Head>
                    <title>Your progress | JEE Solver</title>
                </Head>
                <div className="text-center" style={{ maxWidth: 520 }}>
                    <p role="alert" style={{ lineHeight: 1.7 }}>{loadError}</p>
                    <button type="button" onClick={() => window.location.reload()} style={{ marginTop: 16, padding: '12px 28px', minHeight: 44, borderRadius: 12, border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                        Try again
                    </button>
                </div>
            </main>
        );
    }

    return (
        <>
            <Head>
                <title>Your progress | JEE Solver</title>
                
                <style>{`
                    * { margin: 0; padding: 0; box-sizing: border-box; }
                    html.lenis { height: auto; }
                    .lenis.lenis-smooth { scroll-behavior: auto; }
                    .lenis.lenis-smooth [data-lenis-prevent] { overscroll-behavior: contain; }
                    .lenis.lenis-stopped { overflow: hidden; }
                    .lenis.lenis-smooth iframe { pointer-events: none; }
                    
                    body { 
                        font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif; 
                        background: linear-gradient(135deg, var(--app-bg) 0%, var(--app-card) 100%); 
                        color: var(--app-ink); 
                        overflow-x: hidden; 
                        min-height: 100vh;
                        -webkit-font-smoothing: antialiased;
                        -moz-osx-font-smoothing: grayscale;
                    }
                    
                    .app-container { 
                        min-height: 100vh; 
                        padding: 1rem; 
                        position: relative; 
                        overflow: hidden; 
                    }
                    
                    @media (min-width: 640px) { 
                        .app-container { 
                            padding: 1.5rem; 
                        } 
                    }
                    
                    @media (min-width: 1024px) { 
                        .app-container { 
                            padding: 2rem; 
                        } 
                    }
                    
                    .max-width-container { 
                        max-width: 90rem; 
                        margin-left: auto; 
                        margin-right: auto; 
                        position: relative; 
                        z-index: 10; 
                    }
                    
                    .header { 
                        display: flex; 
                        align-items: center; 
                        justify-content: space-between; 
                        margin-bottom: 2rem;
                        position: relative;
                    }
                    
                    @media (min-width: 768px) {
                        .header {
                            margin-bottom: 3rem;
                        }
                    }
                    
                    .mobile-menu-button {
                        display: block;
                        background: linear-gradient(135deg, rgba(96, 165, 250, 0.1) 0%, rgba(96, 165, 250, 0.05) 100%);
                        border: 1px solid rgba(96, 165, 250, 0.2);
                        border-radius: 0.75rem;
                        padding: 0.75rem;
                        color: var(--app-blue-text);
                        z-index: 50;
                    }
                    
                    @media (min-width: 768px) {
                        .mobile-menu-button {
                            display: none;
                        }
                    }
                    
                    .mobile-menu {
                        position: fixed;
                        top: 0;
                        left: 0;
                        right: 0;
                        bottom: 0;
                        background: var(--app-card);
                        backdrop-filter: blur(10px);
                        z-index: 40;
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        justify-content: center;
                        gap: 2rem;
                    }
                    
                    .mobile-menu.hidden {
                        display: none;
                    }
                    
                    .back-button { 
                        display: flex; 
                        align-items: center; 
                        gap: 0.5rem; 
                        color: var(--app-blue-text); 
                        background: linear-gradient(135deg, rgba(96, 165, 250, 0.1) 0%, rgba(96, 165, 250, 0.05) 100%); 
                        padding: 0.75rem 1.25rem; 
                        border-radius: 1rem; 
                        border: 1px solid rgba(96, 165, 250, 0.2); 
                        transition: all 0.3s ease; 
                                                backdrop-filter: blur(10px); 
                        font-weight: 500; 
                        font-size: 0.875rem;
                    }
                    
                    @media (min-width: 640px) {
                        .back-button {
                            font-size: 1rem;
                            padding: 0.75rem 1.5rem;
                        }
                    }
                    
                    .back-button:hover { 
                        color: var(--app-blue-text); 
                        border-color: rgba(96, 165, 250, 0.4); 
                        transform: translateX(-5px); 
                        box-shadow: 0 10px 25px -5px rgba(37, 99, 235, 0.3); 
                    }
                    
                    .title {
                        font-size: 1.375rem;
                        min-width: 0;
                        font-weight: 900; 
                        text-align: center; 
                        background: linear-gradient(135deg, #60a5fa 0%, #a78bfa 50%, #f472b6 100%); 
                        -webkit-background-clip: text; 
                        -webkit-text-fill-color: transparent; 
                        background-clip: text; 
                        padding: 0 1rem; 
                        line-height: 1.2;
                    }
                    
                    @media (min-width: 640px) { 
                        .title { 
                            font-size: 2.5rem; 
                        } 
                    }
                    
                    @media (min-width: 1024px) {
                        .title {
                            font-size: 3rem;
                        }
                    }
                    
                    .stats-grid { 
                        display: grid; 
                        grid-template-columns: 1fr; 
                        gap: 1.25rem; 
                        margin-bottom: 2.5rem; 
                    }
                    
                    @media (min-width: 640px) { 
                        .stats-grid { 
                            grid-template-columns: repeat(2, 1fr); 
                            gap: 1.5rem;
                        } 
                    }
                    
                    @media (min-width: 1024px) {
                        .stats-grid {
                            grid-template-columns: repeat(4, 1fr);
                        }
                    }
                    
                    .stat-card { 
                        background: linear-gradient(135deg, rgba(255, 255, 255, 0.07) 0%, rgba(255, 255, 255, 0.03) 100%); 
                        border: 1px solid var(--app-border); 
                        border-radius: 1.25rem; 
                        padding: 1.25rem; 
                        display: flex; 
                        flex-direction: column; 
                        gap: 1rem; 
                        transition: all 0.3s ease; 
                        backdrop-filter: blur(10px); 
                        opacity: 1; 
                        transform: translateY(20px); 
                        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2); 
                    }
                    
                    @media (min-width: 640px) {
                        .stat-card {
                            padding: 1.5rem;
                            border-radius: 1.5rem;
                        }
                    }
                    
                    .stat-card:hover { 
                        transform: translateY(-8px); 
                        box-shadow: 0 20px 40px rgba(0, 0, 0, 0.3); 
                        border-color: rgba(255, 255, 255, 0.15); 
                    }
                    
                    .stat-header { 
                        display: flex; 
                        align-items: center; 
                        justify-content: space-between; 
                    }
                    
                    .stat-icon { 
                        padding: 0.6rem; 
                        border-radius: 0.875rem; 
                        background: linear-gradient(135deg, rgba(0, 0, 0, 0.3) 0%, rgba(0, 0, 0, 0.1) 100%); 
                    }
                    
                    @media (min-width: 640px) {
                        .stat-icon {
                            padding: 0.75rem;
                            border-radius: 1rem;
                        }
                    }
                    
                    .stat-badge { 
                        padding: 0.25rem 0.6rem; 
                        border-radius: 1.5rem; 
                        font-size: 0.75rem; 
                        font-weight: 600; 
                        background: var(--app-card-2); 
                    }
                    
                    @media (min-width: 640px) {
                        .stat-badge {
                            padding: 0.25rem 0.75rem;
                            font-size: 0.75rem;
                        }
                    }
                    
                    .stat-content { 
                        flex: 1; 
                    }
                    
                    .stat-label { 
                        color: var(--app-muted); 
                        font-size: 0.8rem; 
                        margin-bottom: 0.5rem; 
                        font-weight: 500; 
                    }
                    
                    @media (min-width: 640px) {
                        .stat-label {
                            font-size: 0.875rem;
                        }
                    }
                    
                    .stat-value { 
                        font-size: 1.75rem; 
                        font-weight: 800; 
                        color: var(--app-ink); 
                        line-height: 1; 
                    }
                    
                    @media (min-width: 640px) {
                        .stat-value {
                            font-size: 2rem;
                        }
                    }
                    
                    .stat-subvalue { 
                        font-size: 0.8rem; 
                        color: var(--app-muted); 
                        margin-top: 0.25rem; 
                    }
                    
                    @media (min-width: 640px) {
                        .stat-subvalue {
                            font-size: 0.875rem;
                            margin-top: 0.5rem;
                            line-height: 1.4;
                            min-height: 2.5rem;
                            display: flex;
                            align-items: flex-end;
                            flex-wrap: wrap;
                            gap: 0.25rem;
                            justify-content: flex-start;
                        }
                    }
                    
                    .content-grid { 
                        display: grid; 
                        grid-template-columns: 1fr; 
                        gap: 1.5rem; 
                        margin-bottom: 2rem; 
                    }
                    
                    @media (min-width: 1024px) { 
                        .content-grid { 
                            grid-template-columns: 1fr 1fr; 
                            gap: 2rem;
                        } 
                    }
                    
                    .chart-container { 
                        background: linear-gradient(135deg, rgba(255, 255, 255, 0.07) 0%, rgba(255, 255, 255, 0.03) 100%); 
                        border: 1px solid var(--app-border); 
                        border-radius: 1.25rem; 
                        padding: 1.25rem; 
                        backdrop-filter: blur(10px); 
                        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2); 
                    }
                    
                    @media (min-width: 640px) {
                        .chart-container {
                            padding: 1.5rem;
                            border-radius: 1.5rem;
                        }
                    }
                    
                    .chart-title { 
                        font-size: 1.25rem; 
                        font-weight: 700; 
                        color: var(--app-ink); 
                        margin-bottom: 1.25rem; 
                        display: flex; 
                        align-items: center; 
                        gap: 0.6rem; 
                    }
                    
                    @media (min-width: 640px) {
                        .chart-title {
                            font-size: 1.5rem;
                            margin-bottom: 1.5rem;
                            gap: 0.75rem;
                        }
                    }
                    
                    .heatmap-container { 
                        background: linear-gradient(135deg, rgba(255, 255, 255, 0.07) 0%, rgba(255, 255, 255, 0.03) 100%); 
                        border: 1px solid var(--app-border); 
                        border-radius: 1.25rem; 
                        padding: 1.25rem; 
                        backdrop-filter: blur(10px); 
                        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2); 
                    }
                    
                    @media (min-width: 640px) {
                        .heatmap-container {
                            padding: 1.5rem;
                            border-radius: 1.5rem;
                        }
                    }
                    
                    .heatmap-title { 
                        font-size: 1.25rem; 
                        font-weight: 700; 
                        color: var(--app-ink); 
                        margin-bottom: 1.25rem; 
                        display: flex; 
                        align-items: center; 
                        gap: 0.6rem; 
                    }
                    
                    @media (min-width: 640px) {
                        .heatmap-title {
                            font-size: 1.5rem;
                            margin-bottom: 1.5rem;
                            gap: 0.75rem;
                        }
                    }
                    
                    .subject-section { 
                        margin-bottom: 1.5rem; 
                    }
                    
                    .subject-title { 
                        font-size: 1.1rem; 
                        font-weight: 600; 
                        color: var(--app-blue-text); 
                        margin-bottom: 1rem; 
                        display: flex; 
                        align-items: center; 
                        gap: 0.5rem; 
                    }
                    
                    @media (min-width: 640px) {
                        .subject-title {
                            font-size: 1.25rem;
                        margin-bottom: 1.25rem;
                        gap: 0.6rem;
                        flex-wrap: wrap;
                        row-gap: 0.5rem;
                        column-gap: 0.75rem;
                        justify-content: flex-start;
                        align-items: center;
                        line-height: 1.4;
                        min-height: auto;
                        height: auto;
                        padding: 0;
                        margin: 0 0 1rem 0;
                        display: flex;
                    }
                    }
                    
                    .topics-grid { 
                        display: grid; 
                        grid-template-columns: repeat(2, 1fr); 
                        gap: 0.6rem; 
                        margin-bottom: 1.25rem; 
                    }
                    
                    @media (min-width: 640px) { 
                        .topics-grid { 
                            grid-template-columns: repeat(3, 1fr); 
                            gap: 0.75rem;
                        } 
                    }
                    
                    @media (min-width: 1024px) { 
                        .topics-grid { 
                            grid-template-columns: repeat(5, 1fr); 
                            } 
                    }
                    
                    .topic-cell { 
                        padding: 0.875rem 0.4rem; 
                        border-radius: 0.875rem; 
                        text-align: center; 
                        color: var(--app-ink); 
                        font-weight: 600; 
                        transition: all 0.3s ease; 
                        background: linear-gradient(135deg, var(--tw-gradient-stops)); 
                        box-shadow: 0 4px 15px rgba(0, 0, 0, 0.2); 
                                                min-height: 80px;
                        display: flex;
                        flex-direction: column;
                        justify-content: center;
                        align-items: center;
                    }
                    
                    @media (min-width: 640px) {
                        .topic-cell {
                            padding: 1rem 0.5rem;
                            border-radius: 1rem;
                            min-height: 90px;
                        }
                    }
                    
                    .topic-cell:hover { 
                        transform: translateY(-5px) scale(1.05); 
                        box-shadow: 0 8px 25px rgba(0, 0, 0, 0.3); 
                    }
                    
                    .topic-name { 
                        font-size: 0.75rem; 
                        margin-bottom: 0.4rem; 
                        opacity: 0.9; 
                        line-height: 1.2;
                        overflow: hidden;
                        text-overflow: ellipsis;
                        display: -webkit-box;
                        -webkit-line-clamp: 2;
                        -webkit-box-orient: vertical;
                    }
                    
                    @media (min-width: 640px) {
                        .topic-name {
                            font-size: 0.75rem;
                            margin-bottom: 0.5rem;
                        }
                    }
                    
                    .topic-score { 
                        font-size: 1.1rem; 
                        font-weight: 700; 
                    }
                    
                    @media (min-width: 640px) {
                        .topic-score {
                            font-size: 1.25rem;
                            line-height: 1.2;
                            min-height: 1.5rem;
                            display: flex;
                            align-items: center;
                            justify-content: center;
                        }
                    }
                    
                    .progress-section { 
                        opacity: 1; 
                        transform: translateY(20px); 
                    }
                    
                    .ambient-light { 
                        position: absolute; 
                        border-radius: 50%; 
                        filter: blur(80px); 
                        opacity: 0.2; 
                        z-index: 0; 
                    }
                    
                    .particle { 
                        position: absolute; 
                        border-radius: 50%; 
                        z-index: 0; 
                    }
                    
                    .background-grid { 
                        position: fixed; 
                        top: 0; 
                        left: 0; 
                        right: 0; 
                        bottom: 0; 
                        z-index: 0; 
                        opacity: 0.03; 
                        background-image: linear-gradient(to right, rgba(128, 128, 128, 0.1) 1px, transparent 1px), linear-gradient(to bottom, rgba(128, 128, 128, 0.1) 1px, transparent 1px); 
                        background-size: 24px 24px; 
                    }
                    
                    /* Chart container (ProgressCharts ResponsiveContainer
                       height=300) ke barabar — pehle mobile par 250 tha,
                       chart 50px neeche wale card par overlap karta tha. */
                    .trend-chart {
                        height: 300px;
                        margin-top: 1rem;
                    }
                    
                    .custom-tooltip { 
                        background: var(--app-card); 
                        border: 1px solid var(--app-border); 
                        border-radius: 0.5rem; 
                        padding: 0.75rem; 
                        box-shadow: 0 10px 25px rgba(0, 0, 0, 0.2); 
                    }
                    
                    .tooltip-label { 
                        color: var(--app-muted); 
                        font-size: 0.875rem; 
                        margin-bottom: 0.25rem; 
                    }
                    
                    .tooltip-value { 
                        color: var(--app-ink); 
                        font-weight: 600; 
                    }
                    
                    .animate-spin { 
                        animation: spin 1s linear infinite; 
                    }
                    
                    @keyframes spin { 
                        from { transform: rotate(0deg); } 
                        to { transform: rotate(360deg); } 
                    }
                    
                    .no-data-message { 
                        text-align: center; 
                        color: var(--app-muted); 
                        font-style: italic; 
                        padding: 2rem; 
                        grid-column: 1 / -1; 
                    }
                    
                    /* Improved mobile responsiveness */
                    @media (max-width: 639px) {
                        .header-spacer {
                            display: none;
                        }

                        .header {
                            gap: 0.5rem;
                        }

                        .title {
                            padding: 0 0.25rem;
                        }

                        .stats-grid {
                            gap: 1rem;
                        }
                        
                        .stat-card {
                            padding: 1rem;
                            border-radius: 1rem;
                        }
                        
                        .stat-value {
                            font-size: 1.5rem;
                        }
                        
                        .content-grid {
                            gap: 1.25rem;
                        }
                        
                        .chart-container,
                        .heatmap-container {
                            padding: 1rem;
                            border-radius: 1rem;
                        }
                        
                        .chart-title,
                        .heatmap-title {
                            font-size: 1.1rem;
                            margin-bottom: 1rem;
                        }
                        
                        .topics-grid {
                            grid-template-columns: repeat(2, 1fr);
                            gap: 0.5rem;
                        }
                        
                        .topic-cell {
                            padding: 0.75rem 0.25rem;
                            border-radius: 0.75rem;
                            min-height: 70px;
                        }
                        
                        .topic-name {
                            font-size: 0.75rem;
                        margin-bottom: 0.25rem;
                        -webkit-line-clamp: 2;
                        line-clamp: 2;
                        display: -webkit-box;
                        -webkit-box-orient: vertical;
                        overflow: hidden;
                        max-height: 2.4em;
                        line-height: 1.2;
                        min-height: 2.4em;
                    }
                    
                        .topic-score {
                            font-size: 1rem;
                        }
                    }
                    
                    /* Tablet optimizations */
                    @media (min-width: 640px) and (max-width: 1023px) {
                        .stats-grid {
                            grid-template-columns: repeat(2, 1fr);
                        }
                        
                        .topics-grid {
                            grid-template-columns: repeat(3, 1fr);
                        }
                        
                        .topic-name {
                            -webkit-line-clamp: 2;
                            line-clamp: 2;
                            display: -webkit-box;
                            -webkit-box-orient: vertical;
                            overflow: hidden;
                            max-height: 2.4em;
                            line-height: 1.2;
                            min-height: 2.4em;
                        }
                    }
                `}</style>
            </Head>
            
            <div className="app-container">
                {/* Ambient Light Elements */}
                <div ref={el => lightsRef.current[0] = el} aria-hidden="true" className="ambient-light -top-20 -left-20 w-80 h-80 bg-blue-500"></div>
                <div ref={el => lightsRef.current[1] = el} aria-hidden="true" className="ambient-light -bottom-20 -right-20 w-80 h-80 bg-purple-500"></div>
                <div ref={el => lightsRef.current[2] = el} aria-hidden="true" className="ambient-light top-1/2 right-1/4 w-60 h-60 bg-cyan-500"></div>
                
                {/* Floating Particles */}
                {PREDEFINED_PARTICLES.map((particle, i) => (
                    <div
                        key={i}
                        ref={el => particlesRef.current[i] = el}
                        aria-hidden="true" className="particle"
                        style={particle}
                    ></div>
                ))}
                
                <main className="max-width-container">
                    {/* Header */}
                    <div className="header">
                        <button type="button" onClick={handleBackClick} className="back-button">
                            <ArrowLeft size={18} />
                            Dashboard
                        </button>

                        <h1 className="title">Your progress</h1>
                        <span aria-hidden="true" className="header-spacer" style={{ minWidth: 44 }} />
                    </div>
                    <p style={{ color: 'var(--app-text)', lineHeight: 1.7, margin: '0 0 24px' }}>
                        Based on your most recent 200 saved quizzes. The weekly chart covers the last 7 days.
                    </p>
                    
                    {/* Overall Stats Section */}
                    <div className="stats-grid">
                        <div className="stat-card">
                            <div className="stat-header">
                                <div className="stat-icon text-[var(--app-blue-text)]">
                                    <Target size={20} className="sm:w-6 sm:h-6" />
                                </div>
                                <div className="stat-badge">{overallStats.totalQuestions > 0 ? 'Last 200 quizzes' : 'No quizzes yet'}</div>
                            </div>
                            <div className="stat-content">
                                <p className="stat-label">Total questions</p>
                                <p className="stat-value">{overallStats.totalQuestions}</p>
                                <p className="stat-subvalue">{overallStats.totalQuestions > 0 ? 'Across your recent saved quizzes' : 'Start practising to see progress'}</p>
                            </div>
                        </div>
                        
                        <div className="stat-card">
                            <div className="stat-header">
                                <div className="stat-icon text-[var(--app-teal)]">
                                    <CheckCircle size={20} className="sm:w-6 sm:h-6" />
                                </div>
                                <div className="stat-badge">{overallStats.correctAnswers > 0 ? `${overallStats.accuracy}%` : '0%'}</div>
                            </div>
                            <div className="stat-content">
                                <p className="stat-label">Correct answers</p>
                                <p className="stat-value">{overallStats.correctAnswers}</p>
                                <p className="stat-subvalue">Accuracy: {overallStats.accuracy}%</p>
                            </div>
                        </div>
                        
                        <div className="stat-card">
                            <div className="stat-header">
                                <div className="stat-icon text-[var(--app-amber-text)]">
                                    <Award size={20} className="sm:w-6 sm:h-6" />
                                </div>
                                <div className="stat-badge">{overallStats.streak > 0 ? 'Active' : 'Not started'}</div>
                            </div>
                            <div className="stat-content">
                                <p className="stat-label">Daily streak</p>
                                <p className="stat-value">{overallStats.streak} days</p>
                                <p className="stat-subvalue">{overallStats.streak > 0 ? 'One quiz today keeps it going' : 'A quiz today starts your streak'}</p>
                            </div>
                        </div>
                        
                        <div className="stat-card">
                            <div className="stat-header">
                                <div className="stat-icon text-purple-400">
                                    <Star size={20} className="sm:w-6 sm:h-6" />
                                </div>
                                <div className="stat-badge">Accuracy based</div>
                            </div>
                            <div className="stat-content">
                                <p className="stat-label">Performance level</p>
                                <p className="stat-value">{overallStats.performanceLabel}</p>
                                <p className="stat-subvalue">Based only on your accuracy</p>
                            </div>
                        </div>
                    </div>

                    <div className="content-grid">
                        {/* Left Column: Subject Performance Chart */}
                        <section className="chart-container progress-section">
                            <h2 className="chart-title">
                                <BarChart2 className="text-[var(--app-amber-text)] w-5 h-5 sm:w-7 sm:h-7" />
                                Subject performance (recent quizzes)
                            </h2>
                            {subjectPerformance.some(subject => subject.accuracy > 0) ? (
                                <div className="trend-chart">
                                    <SubjectPerformanceChart data={subjectPerformance} />
                                </div>
                            ) : (
                                <div className="no-data-message">
                                    <p>No subject data yet.</p>
                                    <p className="text-sm mt-2">Complete a quiz and your Physics, Chemistry and Maths accuracy will appear here.</p>
                                    <Link href="/practice" className="btn-primary" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 48, marginTop: 16, padding: '12px 24px', borderRadius: 12, background: '#2563eb', color: '#fff', fontWeight: 700, textDecoration: 'none' }}>Start practice</Link>
                                </div>
                            )}
                        </section>

                        {/* Right Column: Weekly Progress */}
                        <section className="chart-container progress-section">
                            <h2 className="chart-title">
                                <Calendar className="text-cyan-400 w-5 h-5 sm:w-7 sm:h-7" />
                                Last 7 days
                            </h2>
                            {weeklyProgress.some(day => day.questions > 0) ? (
                                <div className="trend-chart">
                                    <WeeklyProgressChart data={weeklyProgress} />
                                </div>
                            ) : (
                                <div className="no-data-message">
                                    <p>No practice in the last 7 days.</p>
                                    <p className="text-sm mt-2">One short quiz today will start this chart.</p>
                                    <Link href="/practice" className="btn-primary" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 48, marginTop: 16, padding: '12px 24px', borderRadius: 12, background: '#2563eb', color: '#fff', fontWeight: 700, textDecoration: 'none' }}>Practise today</Link>
                                </div>
                            )}
                        </section>
                    </div>

                    {/* Topic Performance Heatmap */}
                    <section className="heatmap-container progress-section">
                        <h2 className="heatmap-title">
                            <Zap className="text-[var(--app-amber-text)] w-5 h-5 sm:w-7 sm:h-7" />
                            Topic performance
                        </h2>
                        {Object.values(topicHeatmapData).some(subject => 
                            subject.length > 0 && subject[0].topic !== 'Practice more to see topics'
                        ) ? (
                            <div className="space-y-6">
                                {Object.entries(topicHeatmapData).map(([subject, topics]) => (
                                    <div key={subject} className="subject-section">
                                        <h3 className="subject-title">
                                            {subject === 'Physics' && <Atom size={18} className="sm:w-5 sm:h-5" />}
                                            {subject === 'Chemistry' && <FlaskConical size={18} className="sm:w-5 sm:h-5" />}
                                            {subject === 'Maths' && <Sigma size={18} className="sm:w-5 sm:h-5" />}
                                            {subject}
                                        </h3>
                                        <div className="topics-grid">
                                            {topics.map((item, index) => (
                                                <div 
                                                    key={`${subject}-${index}`} 
                                                    className={`topic-cell bg-gradient-to-br ${getHeatmapColor(item.score)}`}
                                                >
                                                    <p className="topic-name">{item.topic}</p>
                                                    <p className="topic-score">{item.score}%</p>
                                                    <p style={{ fontSize: '0.85rem', fontWeight: 600, margin: '4px 0 0' }}>
                                                        {item.attempts ? `${item.correct}/${item.attempts} correct${item.attempts < 5 ? ' · few attempts, treat with care' : ''}` : ''}
                                                    </p>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="no-data-message">
                                <p>No topic data yet.</p>
                                <p className="text-sm mt-2">Answer at least 2 questions in a topic and it will appear here with its attempt count.</p>
                                <Link href="/practice" className="btn-primary" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 48, marginTop: 16, padding: '12px 24px', borderRadius: 12, background: '#2563eb', color: '#fff', fontWeight: 700, textDecoration: 'none' }}>Start topic practice</Link>
                            </div>
                        )}
                    </section>
                </main>

                {/* Animated background grid */}
                <div className="background-grid" aria-hidden="true"></div>
            </div>
        </>
    );
};

// Custom tooltip component

export default ProgressPage;