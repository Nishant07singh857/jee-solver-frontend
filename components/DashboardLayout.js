import React, { useEffect, useState } from 'react';
import styles from '../styles/Dashboard.module.css';
import dynamic from 'next/dynamic';
import {
  Brain, User, LogOut, ChartLine, CheckCircle2, Clock, Target,
  Camera, BookOpen, ChartColumn, GraduationCap, Layers, Sparkles,
  Swords, Wind, SquareRadical, Store, Trophy,
} from 'lucide-react';
// P3: VoiceMentor (mic/speech) bhaari hai aur har dashboard load par
// zaroori nahi — lazy chunk mein gaya.
const VoiceMentor = dynamic(() => import('./VoiceMentor'), { ssr: false });
const NotificationBell = dynamic(() => import('./NotificationBell'), { ssr: false });

// Generate last 91 days (13 weeks) of dates
const getLast91Days = () => {
  const days = [];
  const today = new Date();
  today.setHours(0,0,0,0);
  for (let i = 90; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    days.push(d.toISOString().split('T')[0]);
  }
  return days;
};

const HeatmapWidget = ({ quizDates }) => {
  const days = getLast91Days();
  const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // Count quizzes per day
  const counts = {};
  (quizDates || []).forEach(d => {
    const key = d.split('T')[0];
    counts[key] = (counts[key] || 0) + 1;
  });

  const getColor = (count) => {
    if (!count) return 'rgba(255,255,255,0.05)';
    if (count >= 5) return '#22c55e';
    if (count >= 3) return '#4ade80';
    if (count >= 2) return '#86efac';
    return '#bbf7d0';
  };

  // Pad start of grid to correct weekday
  const firstDay = new Date(days[0]).getDay();
  const paddedDays = [...Array(firstDay).fill(null), ...days];

  return (
    <div style={{ marginTop: '1rem' }}>
      <div style={{ display: 'flex', gap: '2px', marginBottom: '4px' }}>
        {['Mon', 'Wed', 'Fri'].map(d => (
          <div key={d} style={{ width: '11px', fontSize: '8px', color: '#94a3b8', marginRight: '10px' }}>{d}</div>
        ))}
      </div>
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(13, 1fr)',
        gap: '3px'
      }}>
        {Array.from({ length: 13 }).map((_, week) => (
          <div key={week} style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
            {Array.from({ length: 7 }).map((_, dow) => {
              const idx = week * 7 + dow;
              const date = paddedDays[idx];
              const count = date ? (counts[date] || 0) : 0;
              return (
                <div
                  key={dow}
                  title={date ? `${date}: ${count} quiz${count !== 1 ? 'zes' : ''}` : ''}
                  style={{
                    width: '11px',
                    height: '11px',
                    borderRadius: '2px',
                    background: date ? getColor(count) : 'transparent',
                    transition: 'transform 0.1s',
                    cursor: date ? 'pointer' : 'default',
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '8px', fontSize: '11px', color: '#94a3b8' }}>
        <span>Less</span>
        {['rgba(255,255,255,0.05)', '#bbf7d0', '#86efac', '#4ade80', '#22c55e'].map(c => (
          <div key={c} style={{ width: '11px', height: '11px', borderRadius: '2px', background: c }} />
        ))}
        <span>More</span>
      </div>
    </div>
  );
};

const DashboardLayout = ({ 
    canvasRef, 
    error, 
    setError, 
    stats, 
    handleCardClick, 
    handleLogout,
    quizDates
}) => {
    const safeStyles = styles || {};

    return (
        <>
            <canvas aria-hidden="true"
                id="animation-canvas" 
                ref={canvasRef} 
                className={safeStyles.canvas || ''}
            ></canvas>
            
            <div className={safeStyles.container || ''}>
                {error && (
                    <div className={safeStyles.errorBanner || ''}>
                        <p>Error: {error}</p>
                        <button onClick={() => setError(null)} className={safeStyles.dismissButton || ''}>
                            Dismiss
                        </button>
                    </div>
                )}
                
                <nav className={safeStyles.nav || ''}>
                    <div className={safeStyles.logo || ''}>
                        <Brain className={safeStyles.logoIcon || ''} aria-hidden="true" />
                        <span>AI Analytics</span>
                    </div>
                    <div className={safeStyles.navButtons || ''}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'linear-gradient(135deg, #f59e0b, #fbbf24)', padding: '8px 16px', borderRadius: '30px', boxShadow: '0 4px 15px rgba(245,158,11,0.3)', fontWeight: '900', color: '#78350f', marginRight: '10px' }}>
                            <span style={{ fontSize: '1.2rem' }}>🪙</span>
                            <span>{stats?.jeeCoins || 0} Coins</span>
                        </div>
                        <NotificationBell />
                        <div className={safeStyles.navBtn || ''} aria-hidden="true">
                            <User aria-hidden="true" />
                        </div>
                        <button type="button" aria-label="Log out" className={`${safeStyles.navBtn || ''} ${safeStyles.navBtnLogout || ''}`} onClick={handleLogout} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}>
                            <LogOut aria-hidden="true" />
                        </button>
                    </div>
                </nav>
                
                <header className={safeStyles.header || ''}>
                    <h1 className={safeStyles.headerTitle || ''}>Your Dashboard</h1>
                    <p className={safeStyles.subtitle || ''}>Welcome back. Let&apos;s conquer your goals for today.</p>
                </header>
                
                <section className={safeStyles.statsSection || ''}>
                    <h2 className={safeStyles.statsTitle || ''}>
                        <ChartLine aria-hidden="true" />
                        Today&apos;s Stats
                    </h2>
                    <div className={safeStyles.statsGrid || ''}>
                        <div className={safeStyles.statCard || ''}>
                            <div className={safeStyles.statIconGreen || ''}>
                                <CheckCircle2 aria-hidden="true" />
                            </div>
                            <div>
                                <h3 className={safeStyles.statCardTitle || ''}>Problems Solved</h3>
                                <p className={safeStyles.statCardValue || ''}>{stats.problemsSolved}</p>
                            </div>
                        </div>
                        
                        <div className={safeStyles.statCard || ''}>
                            <div className={safeStyles.statIconYellow || ''}>
                                <Clock aria-hidden="true" />
                            </div>
                            <div>
                                <h3 className={safeStyles.statCardTitle || ''}>Time Focused</h3>
                                <p className={safeStyles.statCardValue || ''}>{stats.timeFocused}</p>
                            </div>
                        </div>
                        
                        <div className={safeStyles.statCard || ''}>
                            <div className={safeStyles.statIconCyan || ''}>
                                <Target aria-hidden="true" />
                            </div>
                            <div>
                                <h3 className={safeStyles.statCardTitle || ''}>Accuracy</h3>
                                <p className={safeStyles.statCardValue || ''}>{stats.accuracy}</p>
                            </div>
                        </div>
                    </div>
                </section>


                <div className={safeStyles.dashboardGrid || ''}>
                    <div className={`${safeStyles.dashboardCard || ''} ${safeStyles.cardBlue || ''}`} onClick={() => handleCardClick('photo-ai')} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCardClick('photo-ai'); } }}>
                        <div className={safeStyles.cardIcon || ''}>
                            <Camera aria-hidden="true" />
                        </div>
                        <h2 className={safeStyles.cardTitle || ''}>Photo AI Hub
                            <span style={{ background: '#6366f1', color: 'white', padding: '2px 6px', borderRadius: '12px', fontSize: '0.65rem', fontWeight: 'bold', marginLeft: '8px', verticalAlign: 'middle', textTransform: 'none' }}>3-in-1 ✨</span>
                        </h2>
                        <p className={safeStyles.cardDescription || ''}>Solve doubts, find mistakes in your attempt & get NCERT-grounded solutions — all in one place.</p>
                        <div className={safeStyles.cardCta || ''}>Open Hub →</div>
                    </div>


                    <div className={`${safeStyles.dashboardCard || ''} ${safeStyles.cardGreen || ''}`} onClick={() => handleCardClick('practice')} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCardClick('practice'); } }}>
                        <div className={safeStyles.cardIcon || ''}>
                            <BookOpen aria-hidden="true" />
                        </div>
                        <h2 className={safeStyles.cardTitle || ''}>Start Practice</h2>
                        <p className={safeStyles.cardDescription || ''}>Practice Physics, Chemistry & Maths with AI-generated questions.</p>
                        <div className={safeStyles.cardCta || ''}>Practice now →</div>
                    </div>
                    
                    {/* NTA MOCK TEST CARD */}
                    <div className={`${safeStyles.dashboardCard || ''} ${safeStyles.cardRed || ''}`} onClick={() => handleCardClick('mock-test')} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCardClick('mock-test'); } }}>
                        <div className={safeStyles.cardIcon || ''}>
                            <Target aria-hidden="true" />
                        </div>
                        <h2 className={safeStyles.cardTitle || ''}>
                            NTA Mock Test
                            <span style={{ background: '#ef4444', color: 'white', padding: '2px 6px', borderRadius: '12px', fontSize: '0.65rem', fontWeight: 'bold', marginLeft: '8px', verticalAlign: 'middle', textTransform: 'none' }}>Server-scored</span>
                        </h2>
                        <p className={safeStyles.cardDescription || ''}>NTA-style mock test with server-side scoring. The question bank is still growing — not a full 75-question paper yet.</p>
                        <div className={safeStyles.cardCta || ''}>Start Mock Test →</div>
                    </div>
                    
                    <div className={`${safeStyles.dashboardCard || ''} ${safeStyles.cardYellow || ''}`} onClick={() => handleCardClick('progress')} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCardClick('progress'); } }}>
                        <div className={safeStyles.cardIcon || ''}>
                            <ChartColumn aria-hidden="true" />
                        </div>
                        <h2 className={safeStyles.cardTitle || ''}>View Progress</h2>
                        <p className={safeStyles.cardDescription || ''}>Track your real quiz performance with heatmaps and analytics.</p>
                        <div className={safeStyles.cardCta || ''}>View stats →</div>
                    </div>
                    
                    {/* Diagnostic assessment: server-scored, no coins (P3) */}
                    <div className={`${safeStyles.dashboardCard || ''} ${safeStyles.cardPurple || ''}`} onClick={() => handleCardClick('assessment')} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCardClick('assessment'); } }}>
                        <div className={safeStyles.cardIcon || ''}>
                            <Brain aria-hidden="true" />
                        </div>
                        <h2 className={safeStyles.cardTitle || ''}>
                            Diagnostic Assessment
                            <span style={{ background: '#7c3aed', color: 'white', padding: '2px 6px', borderRadius: '12px', fontSize: '0.65rem', fontWeight: 'bold', marginLeft: '8px', verticalAlign: 'middle', textTransform: 'none' }}>Server-scored</span>
                        </h2>
                        <p className={safeStyles.cardDescription || ''}>29-question diagnostic across Physics, Chemistry and Maths with a subject-wise breakdown. No coins, no rank prediction.</p>
                        <div className={safeStyles.cardCta || ''}>Start assessment →</div>
                    </div>

                    {/* NCERT Mock Test Generator Card */}
                    <div className={`${safeStyles.dashboardCard || ''} ${safeStyles.cardGreen || ''}`} onClick={() => handleCardClick('ncert-mock')} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCardClick('ncert-mock'); } }}>
                        <div className={safeStyles.cardIcon || ''}>
                            <GraduationCap aria-hidden="true" />
                        </div>
                        <h2 className={safeStyles.cardTitle || ''}>
                            NCERT Mock Test
                            <span style={{ background: '#10b981', color: 'white', padding: '2px 6px', borderRadius: '12px', fontSize: '0.65rem', fontWeight: 'bold', marginLeft: '8px', verticalAlign: 'middle', textTransform: 'none' }}>AI ✨</span>
                        </h2>
                        <p className={safeStyles.cardDescription || ''}>Generate chapter-wise MCQs for NCERT topics with AI.</p>
                        <div className={safeStyles.cardCta || ''}>Generate Test →</div>
                    </div>

                    {/* AI Flashcards (Revision Shorts) */}
                    <div className={`${safeStyles.dashboardCard || ''} ${safeStyles.cardPink || ''}`} onClick={() => handleCardClick('revision-shorts')} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCardClick('revision-shorts'); } }} style={{ background: 'linear-gradient(135deg, rgba(219,39,119,0.1), rgba(157,23,77,0.2))', border: '1px solid rgba(244,114,182,0.3)' }}>
                        <div className={safeStyles.cardIcon || ''} style={{ background: 'rgba(244,114,182,0.2)', color: '#f472b6' }}>
                            <Layers aria-hidden="true" />
                        </div>
                        <h2 className={safeStyles.cardTitle || ''}>
                            Revision Shorts
                            <span style={{ background: '#db2777', color: 'white', padding: '2px 6px', borderRadius: '12px', fontSize: '0.65rem', fontWeight: 'bold', marginLeft: '8px', verticalAlign: 'middle', textTransform: 'none' }}>NEW 🔥</span>
                        </h2>
                        <p className={safeStyles.cardDescription || ''}>Swipe through AI flashcards for quick revision.</p>
                        <div className={safeStyles.cardCta || ''} style={{ color: '#f472b6' }}>Start Swiping →</div>
                    </div>

                    <div className={`${safeStyles.dashboardCard || ''} ${safeStyles.cardRed || ''}`} onClick={() => handleCardClick('revision?tab=mistakes')} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCardClick('revision?tab=mistakes'); } }}>
                        <div className={safeStyles.cardIcon || ''}>
                            <Sparkles aria-hidden="true" />
                        </div>
                        <h2 className={safeStyles.cardTitle || ''}>Mistake Bank 🧠</h2>
                        <p className={safeStyles.cardDescription || ''}>Revise your wrong answers using spaced repetition. Auto-scheduled 3, 7 & 14 days later.</p>
                        <div className={safeStyles.cardCta || ''}>Revise now →</div>
                    </div>

                    <div className={`${safeStyles.dashboardCard || ''} ${safeStyles.cardPurple || ''}`} onClick={() => handleCardClick('battle')} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCardClick('battle'); } }}>
                        <div className={safeStyles.cardIcon || ''}>
                            <Swords aria-hidden="true" />
                        </div>
                        <h2 className={safeStyles.cardTitle || ''}>1v1 Battle</h2>
                        <p className={safeStyles.cardDescription || ''}>Quiz battles against other students. Questions come from our built-in bank.</p>
                        <div className={safeStyles.cardCta || ''}>Find Match →</div>
                    </div>
                    
                    <div className={`${safeStyles.dashboardCard || ''} ${safeStyles.cardCyan || ''}`} onClick={() => handleCardClick('wellness')} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCardClick('wellness'); } }}>
                        <div className={safeStyles.cardIcon || ''}>
                            <Wind aria-hidden="true" />
                        </div>
                        <h2 className={safeStyles.cardTitle || ''}>Wellness Mode</h2>
                        <p className={safeStyles.cardDescription || ''}>Use focus timers and breathing guides to manage stress and study effectively.</p>
                        <div className={safeStyles.cardCta || ''}>Relax now →</div>
                    </div>

                    {/* Formula Library card */}
                    <div className={`${safeStyles.dashboardCard || ''} ${safeStyles.cardYellow || ''}`} onClick={() => handleCardClick('formulas')} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCardClick('formulas'); } }}>
                        <div className={safeStyles.cardIcon || ''}>
                            <SquareRadical aria-hidden="true" />
                        </div>
                        <h2 className={safeStyles.cardTitle || ''}>Formula Library</h2>
                        <p className={safeStyles.cardDescription || ''}>Quick-reference cheat sheets for all Physics, Chemistry & Maths formulas. Search instantly.</p>
                        <div className={safeStyles.cardCta || ''}>View formulas →</div>
                    </div>

                    {/* JEE Coins Store Card */}
                    <div className={`${safeStyles.dashboardCard || ''}`} onClick={() => handleCardClick('store')} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCardClick('store'); } }} style={{ background: 'linear-gradient(135deg, rgba(245,158,11,0.1), rgba(180,83,9,0.2))', border: '1px solid rgba(251,191,36,0.4)' }}>
                        <div className={safeStyles.cardIcon || ''} style={{ background: 'rgba(251,191,36,0.2)', color: '#fbbf24' }}>
                            <Store aria-hidden="true" />
                        </div>
                        <h2 className={safeStyles.cardTitle || ''}>
                            Rewards Store
                            <span style={{ background: '#f59e0b', color: 'white', padding: '2px 6px', borderRadius: '12px', fontSize: '0.65rem', fontWeight: 'bold', marginLeft: '8px', verticalAlign: 'middle', textTransform: 'none' }}>COINS 🪙</span>
                        </h2>
                        <p className={safeStyles.cardDescription || ''}>Spend your hard-earned JEE Coins on avatars and unlockable features.</p>
                        <div className={safeStyles.cardCta || ''} style={{ color: '#fbbf24' }}>Visit Store →</div>
                    </div>

                    <div className={`${safeStyles.dashboardCard || ''} ${safeStyles.cardYellow || ''}`} onClick={() => handleCardClick('leaderboard')} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCardClick('leaderboard'); } }}>
                        <div className={safeStyles.cardIcon || ''}>
                            <Trophy aria-hidden="true" />
                        </div>
                        <h2 className={safeStyles.cardTitle || ''}>🏆 Leaderboard</h2>
                        <p className={safeStyles.cardDescription || ''}>See top JEE warriors ranked by JEE Coins. Win battles and climb to the top!</p>
                        <div className={safeStyles.cardCta || ''}>View rankings →</div>
                    </div>
                </div>
                
                <footer className={safeStyles.footer || ''}>
                    <p>© {new Date().getFullYear()} NISHANT SINGH RAGHUVANSHI</p>
                </footer>
            </div>
            <VoiceMentor />
        </>
    );
};

export default DashboardLayout;