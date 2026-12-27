import React, { useState, useEffect, useCallback } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { auth, isFirebaseInitialized } from '../lib/firebaseAuth';
import { ArrowLeft, Trophy, Medal, Flame, Crown } from 'lucide-react';
import { apiGet } from '../lib/apiAuth';
import { cachedFetch } from '../lib/clientCache';
import { API_BASE_URL } from '../lib/config';
import { gsap } from 'gsap';
import { getCurrentUid } from '../lib/sessionCleanup';
import { isCurrentPlayer, leaderboardStanding } from '../lib/uiLogic';


const LeaderboardPage = () => {
    const router = useRouter();
    const [leaderboard, setLeaderboard] = useState([]);
    const [loading, setLoading] = useState(() => Boolean(isFirebaseInitialized && auth));
    const [updatedAt, setUpdatedAt] = useState(null);
    const [currentUid, setCurrentUid] = useState(null);
    const [loadError, setLoadError] = useState(() => (!isFirebaseInitialized || !auth)
        ? 'Sign-in is unavailable on this deployment (Firebase is not configured), so the leaderboard cannot load.'
        : '');

    const fetchLeaderboard = useCallback(async (force = false) => {
        setLoading(true); setLoadError('');
        try {
            // Flows audit: 30s server cache + 60s client cache se
            // coins ~1 minute purane dikhte the. Client TTL ab 15s
            // hai aur tab focus/wapas aane par force refresh hota
            // hai; server cache backend ka hissa hai.
            // Cache key mein UID: data mein isCurrentUser hai, account
            // switch par purana "You" nahi dikhna chahiye (F5).
            const data = await cachedFetch(`leaderboard:25:${getCurrentUid() || 'anon'}`, 15000, async () => {
                const res = await apiGet(`${API_BASE_URL}/users/leaderboard?limit=25`);
                return res.data;
            }, { force });
            setLeaderboard(Array.isArray(data?.leaderboard) ? data.leaderboard : []);
            setUpdatedAt(new Date());
        } catch (err) {
            console.error("Leaderboard fetch error:", err);
            setLoadError('The leaderboard could not load. Check your connection, then try again.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!isFirebaseInitialized || !auth) return undefined;
        const unsub = auth.onAuthStateChanged((u) => {
            if (u) { setCurrentUid(u.uid); fetchLeaderboard(); }
            else {
                const next = encodeURIComponent(router.asPath || '/leaderboard');
                router.replace(`/login?next=${next}`);
            }
        });
        const onVisible = () => {
            if (document.visibilityState === 'visible') fetchLeaderboard(true);
        };
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('focus', onVisible);
        return () => {
            unsub();
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('focus', onVisible);
        };
    }, [fetchLeaderboard, router]);

    useEffect(() => {
        if (!loading && leaderboard.length > 0 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            gsap.fromTo(".lb-row", { opacity: 0, x: -30 }, { opacity: 1, x: 0, stagger: 0.05, duration: 0.4, ease: "power2.out" });
        }
    }, [loading, leaderboard]);

    const getRankIcon = (rank) => (
        <span>
            <span className="sr-only">Rank {rank}</span>
            <span aria-hidden="true" style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                {rank === 1 ? <Crown size={24} color="#fbbf24" />
                    : rank === 2 ? <Medal size={24} color="#c0c0c0" />
                    : rank === 3 ? <Medal size={24} color="#cd7f32" /> : null}
                <span style={{ color: 'var(--app-muted)', fontWeight: 700, fontSize: '1rem' }}>#{rank}</span>
            </span>
        </span>
    );

    return (
        <>
            <Head>
                <title>Leaderboard | JEE Solver</title>
                <style>{`
                    body { margin: 0; background: var(--app-bg); color: var(--app-ink); font-family: 'Inter', sans-serif; }
                    .lb-container { max-width: 800px; margin: 0 auto; padding: 30px 20px; }
                    .lb-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 40px; }
                    .btn-back { background: none; border: none; color: var(--app-text); cursor: pointer; display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 1rem; min-height: 44px; padding: 8px; }
                    .btn-back:hover { color: var(--app-blue-text); }
                    .lb-title { text-align: center; }
                    .lb-title h1 { font-size: 2.5rem; font-weight: 900; margin: 0; background: linear-gradient(to right, var(--app-amber-text), var(--app-amber-text)); -webkit-background-clip: text; color: transparent; }
                    .lb-title p { color: var(--app-muted); margin-top: 5px; }
                    .lb-table { width: 100%; border-collapse: separate; border-spacing: 0 8px; }
                    .lb-row { background: var(--app-card); border-radius: 12px; }
                    .lb-row td { padding: 16px 20px; }
                    .lb-row td:first-child { border-radius: 12px 0 0 12px; width: 60px; text-align: center; }
                    .lb-row td:last-child { border-radius: 0 12px 12px 0; text-align: right; }
                    .lb-row.me { background: var(--app-blue-soft); border: 1px solid rgba(37, 99, 235,0.4); }
                    .lb-row:hover { background: var(--app-card); }
                    .player-info { display: flex; align-items: center; gap: 12px; }
                    .player-avatar { width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 900; font-size: 1.1rem; }
                    .coins-badge { display: inline-flex; align-items: center; gap: 6px; background: linear-gradient(135deg, #f59e0b, #fbbf24); padding: 6px 14px; border-radius: 20px; color: #451A03; font-weight: 900; font-size: 0.95rem; }
                    .streak-badge { display: inline-flex; align-items: center; gap: 4px; color: var(--app-amber-text); font-weight: 700; font-size: 0.9rem; margin-left: 10px; }
                    .loading-box { text-align: center; padding: 80px 20px; color: var(--app-muted); font-size: 1.2rem; }
                    .streak-under { display: none; }
                    @media (max-width: 560px) {
                        .lb-container { padding: 20px 12px; }
                        /* Pehle .lb-header > div:last-child tha jo kabhi match
                           hi nahi hota tha (aakhri child Refresh button hai).
                           Ab title poori chaudi line mein upar, buttons neeche. */
                        .lb-header { flex-wrap: wrap; gap: 8px; margin-bottom: 24px; }
                        .lb-title { order: -1; flex: 1 1 100%; min-width: 0; }
                        .lb-title h1 { font-size: 1.6rem; }
                        .lb-row td { padding: 12px 6px; }
                        .lb-row td:first-child { width: 44px; }
                        .player-info { gap: 8px; }
                        .player-avatar { flex-shrink: 0; }
                        .player-info > div:last-child { min-width: 0; overflow-wrap: anywhere; }
                        /* Streak column mobile par naam ke neeche — warna
                           coins column screen se bahar scroll mein chala
                           jaata tha. */
                        .lb-table th:nth-child(3), .lb-table td:nth-child(3) { display: none; }
                        .streak-under { display: inline-flex; margin-left: 0; margin-top: 2px; }
                        .coins-badge { white-space: nowrap; padding: 6px 10px; font-size: 0.85rem; }
                    }
                `}</style>
            </Head>

            <main className="lb-container">
                <div className="lb-header">
                    <button type="button" className="btn-back" onClick={() => router.push('/dashboard')}>
                        <ArrowLeft size={20} /> Dashboard
                    </button>
                    <div className="lb-title">
                        <h1><Trophy size={30} style={{ verticalAlign: 'middle', marginRight: '10px' }} />Leaderboard</h1>
                        <p>Students ranked by JEE Coins. Coins reward practice — your accuracy and weak topics on the progress page matter more.</p>
                        {updatedAt && <p role="status" style={{ fontSize: '0.85rem' }}>Updated {updatedAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</p>}
                    </div>
                    <button type="button" className="btn-back" onClick={() => fetchLeaderboard(true)} disabled={loading}>
                        {loading ? 'Refreshing…' : 'Refresh'}
                    </button>
                </div>

                {loading ? (
                    <div className="loading-box" role="status">
                        <p>Loading leaderboard…</p>
                        <div aria-hidden="true" style={{ display: 'grid', gap: 8, maxWidth: 640, margin: '20px auto' }}>
                            {[0, 1, 2, 3, 4].map((i) => (
                                <div key={i} className="skeleton" style={{ height: 64, borderRadius: 12, background: 'var(--app-card)' }} />
                            ))}
                        </div>
                    </div>
                ) : loadError ? (
                    <div className="loading-box" role="alert">
                        <p>{loadError}</p>
                        <button type="button" onClick={() => fetchLeaderboard(true)} disabled={loading} aria-busy={loading} style={{ padding: '12px 24px', minHeight: 44, borderRadius: 12, border: '1px solid var(--app-border)', background: 'var(--app-card)', color: 'var(--app-ink)', fontWeight: 700, cursor: 'pointer' }}>Try again</button>
                    </div>
                ) : leaderboard.length === 0 ? (
                    <div className="loading-box">
                        <p>No players yet. Complete a practice quiz and you could be the first name here.</p>
                        <button type="button" onClick={() => router.push('/practice')} style={{ padding: '12px 24px', minHeight: 48, borderRadius: 12, border: 'none', background: 'var(--app-blue)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                            Start practice
                        </button>
                    </div>
                ) : (
                    <div style={{ overflowX: 'auto' }}><table className="lb-table"><caption className="sr-only">Leaderboard ranked by JEE Coins</caption>
                        <thead>
                            <tr>
                                <th scope="col" className="sr-only">Rank</th>
                                <th scope="col" className="sr-only">Student</th>
                                <th scope="col" className="sr-only">Streak</th>
                                <th scope="col" className="sr-only">Coins</th>
                            </tr>
                        </thead>
                        <tbody>
                            {leaderboard.map((player) => (
                                <tr key={player.rank} className={`lb-row ${isCurrentPlayer(player, currentUid) ? 'me' : ''}`}>
                                    <td>{getRankIcon(player.rank)}</td>
                                    <td>
                                        <div className="player-info">
                                            <div className="player-avatar" style={{ background: 'var(--app-blue-soft)', color: 'var(--app-blue-text)' }}>
                                                {String(player.name || '?').trim().charAt(0).toUpperCase() || '?'}
                                            </div>
                                            <div>
                                                <div style={{ fontWeight: 700 }}>
                                                    {player.name || 'Student'} {isCurrentPlayer(player, currentUid) && <span style={{ color: 'var(--app-blue-text)', fontSize: '0.8rem' }}>(You)</span>}
                                                </div>
                                                <div style={{ fontSize: '0.8rem', color: 'var(--app-muted)' }}>
                                                    {player.battleWins || 0} wins
                                                </div>
                                                {player.streak > 0 && (
                                                    <span className="streak-badge streak-under">
                                                        <Flame size={16} aria-hidden="true" /> {player.streak} day{player.streak === 1 ? '' : 's'} streak
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </td>
                                    <td>
                                        {player.streak > 0 && (
                                            <span className="streak-badge">
                                                <Flame size={16} aria-hidden="true" /> {player.streak} day{player.streak === 1 ? '' : 's'} streak
                                            </span>
                                        )}
                                    </td>
                                    <td>
                                        <span className="coins-badge">
                                            <span aria-hidden="true">🪙</span> {player.coins} coins
                                        </span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table></div>
                )}
                {!loading && !loadError && leaderboard.length > 0 && (() => {
                    const standing = leaderboardStanding(leaderboard, currentUid, 25);
                    return (
                    <p role="status" style={{ textAlign: 'center', color: 'var(--app-text)', marginTop: 24 }}>
                        {standing.inList
                            ? `You are #${standing.rank} on this leaderboard. Your own progress matters more than coins — `
                            : `${standing.message} Your own progress matters more than coins — `}
                        <button type="button" className="btn-back" style={{ display: 'inline-flex', minHeight: 44, color: 'var(--app-blue-text)' }} onClick={() => router.push('/progress')}>
                            see your progress
                        </button>
                    </p>
                    );
                })()}
            </main>
        </>
    );
};

export default LeaderboardPage;
