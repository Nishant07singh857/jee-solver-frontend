import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import { useState, useEffect, useCallback, useRef } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { apiPost } from '../lib/apiAuth';
import { API_BASE_URL } from '../lib/config';
import { normalizeFlashcards } from '../lib/uiLogic';
import { apiErrorMessage } from '../lib/backendError';


const SUBJECTS = {
  Physics: ['Kinematics', 'Laws of Motion', 'Thermodynamics', 'Electrostatics', 'Optics', 'Modern Physics'],
  Chemistry: ['Atomic Structure', 'Equilibrium', 'Organic Chemistry Basics', 'Electrochemistry', 'Coordination Compounds'],
  Maths: ['Calculus', 'Algebra', 'Coordinate Geometry', 'Trigonometry', 'Vectors & 3D'],
};

const PageLayout = ({ children }) => (
  <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg, var(--app-bg) 0%, var(--app-bg) 50%, var(--app-bg) 100%)', fontFamily: "'Inter', sans-serif" }}>
    <nav style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 32px', borderBottom: '1px solid rgba(255,255,255,0.07)', backdropFilter: 'blur(12px)', position: 'sticky', top: 0, zIndex: 100, background: 'var(--app-card)' }}>
      <Link href="/dashboard" style={{ display: 'flex', alignItems: 'center', gap: '10px', textDecoration: 'none', minHeight: 44, padding: '4px 2px' }}>
        <span aria-hidden="true" style={{ fontSize: '1.5rem' }}>🧠</span>
        <span style={{ color: 'var(--app-ink)', fontWeight: 800, fontSize: '1.1rem' }}>JEE Solver</span>
      </Link>
      <div style={{ display: 'flex', gap: '12px' }}>
        <Link href="/dashboard" className="tap-target" style={{ color: 'var(--app-muted)', textDecoration: 'none', fontSize: '0.9rem', fontWeight: 600, padding: '6px 14px', borderRadius: '20px', background: 'var(--app-card)', border: '1px solid var(--app-border)' }}>← Dashboard</Link>
      </div>
    </nav>
    <main>{children}</main>
  </div>
);

export default function RevisionShorts() {
  const authState = useAuthGuard();
  const [subject, setSubject] = useState('Physics');
  const [topic, setTopic] = useState('Thermodynamics');
  const [loading, setLoading] = useState(false);
  const [flashcards, setFlashcards] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [swipeDir, setSwipeDir] = useState(null); // 'left' or 'right'
  const [error, setError] = useState('');
  const [outcomes, setOutcomes] = useState([]);
  const [touchStartX, setTouchStartX] = useState(null);

  const generateCards = async () => {
    if (loading) return; // double-submit guard
    setLoading(true); setError(''); setFlashcards([]); setCurrentIndex(0); setIsFlipped(false); setOutcomes([]);
    try {
      const res = await apiPost(`${API_BASE_URL}/rag/generate-flashcards`, { subject, topic, count: 5 });
      const cards = normalizeFlashcards(res.data);
      if (cards.length === 0) setError('No flashcards were generated for that topic. Try another topic.');
      setFlashcards(cards);
    } catch (e) {
      // Baaki pages jaisa inline error, browser alert nahi.
      setError(apiErrorMessage(e, 'Could not generate flashcards. Please check your connection and try again.'));
    } finally {
      setLoading(false);
    }
  };

  const swipeTimeoutRef = useRef(null);
  useEffect(() => () => { if (swipeTimeoutRef.current) clearTimeout(swipeTimeoutRef.current); }, []);
  const handleSwipe = useCallback((direction) => {
    if (swipeDir || currentIndex >= flashcards.length) return;
    setOutcomes((prev) => [...prev, direction === 'right' ? 'remembered' : 'forgot']);
    setSwipeDir(direction);
    swipeTimeoutRef.current = setTimeout(() => {
      setIsFlipped(false);
      setSwipeDir(null);
      setCurrentIndex(prev => prev + 1);
    }, 400);
  }, [swipeDir, currentIndex, flashcards.length]);

  const undoLast = () => {
    if (swipeDir || currentIndex === 0) return;
    setOutcomes((prev) => prev.slice(0, -1));
    setCurrentIndex((prev) => Math.max(0, prev - 1));
    setIsFlipped(false);
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON' || e.target?.isContentEditable) return;
      if (flashcards.length === 0 || currentIndex >= flashcards.length) return;
      if (e.key === 'ArrowLeft') handleSwipe('left');
      if (e.key === 'ArrowRight') handleSwipe('right');
      if (e.key === ' ' || e.key === 'ArrowUp') {
        e.preventDefault();
        setIsFlipped(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [flashcards, currentIndex, swipeDir, handleSwipe]);

  if (!isAuthReady(authState)) {
    return (
      <PageLayout>
        <Head>
          <title>Revision Shorts | JEE Solver</title>
        </Head>
        <div role="status" style={{ color: 'var(--app-text)', textAlign: 'center', padding: 48 }}>
          <p>Checking your sign-in…</p>
        </div>
      </PageLayout>
    );
  }

  return (
    <PageLayout>
      <Head>
        <title>Revision Shorts | JEE Solver</title>
        <meta name="description" content="AI flashcards for rapid JEE revision" />
      </Head>

      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '40px 20px 64px 20px', minHeight: 'calc(100vh - 70px)' }}>
        <div style={{ textAlign: 'center', marginBottom: '30px' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: 'rgba(236,72,153,0.15)', border: '1px solid rgba(236,72,153,0.4)', borderRadius: '50px', padding: '6px 18px', marginBottom: '16px' }}>
            <span aria-hidden="true" style={{ fontSize: '18px' }}>🃏</span>
            <span style={{ color: 'var(--app-alert)', fontSize: '12px', fontWeight: 700, letterSpacing: '0.1em' }}>RAPID REVISION</span>
          </div>
          <h1 style={{ fontSize: '2.5rem', fontWeight: 900, background: 'linear-gradient(135deg, var(--app-navy), var(--app-blue-text))', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', margin: '0 0 10px' }}>Revision shorts</h1>
          <p style={{ color: 'var(--app-text)', fontSize: '1rem', maxWidth: '440px' }}>
            Flip each card, then mark <strong>Remembered</strong> or <strong>Forgot</strong>.
            Forgot cards can be retried at the end. These marks stay in this session only —
            they are not saved to your progress.
          </p>
          <div className="keyboard-hints" style={{ marginTop: '12px', display: 'flex', justifyContent: 'center', gap: '15px', color: 'var(--app-text)', fontSize: '0.85rem' }}>
            <span style={{ background: 'var(--app-card)', padding: '4px 10px', borderRadius: '8px' }}><strong>Space</strong> flip</span>
            <span style={{ background: 'var(--app-card)', padding: '4px 10px', borderRadius: '8px' }}><strong>←</strong> forgot · <strong>→</strong> remembered</span>
          </div>
        </div>

        {flashcards.length === 0 && !loading && (
          <div style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '24px', padding: '30px', width: '100%', maxWidth: '400px', backdropFilter: 'blur(12px)' }}>
            <div style={{ marginBottom: '20px' }}>
              <label htmlFor="revision-subject" style={{ color: 'var(--app-text)', fontSize: '0.9rem', fontWeight: 600, display: 'block', marginBottom: '8px' }}>Subject</label>
              <select id="revision-subject" value={subject} onChange={e => { setSubject(e.target.value); setTopic(SUBJECTS[e.target.value][0]); }} style={{ width: '100%', padding: '14px', minHeight: 52, background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '14px', color: 'var(--app-ink)', fontSize: '1rem' }}>
                {Object.keys(SUBJECTS).map(s => <option key={s} value={s} style={{ background: 'var(--app-card)' }}>{s}</option>)}
              </select>
            </div>
            <div style={{ marginBottom: '30px' }}>
              <label htmlFor="revision-topic" style={{ color: 'var(--app-text)', fontSize: '0.9rem', fontWeight: 600, display: 'block', marginBottom: '8px' }}>Topic</label>
              <select id="revision-topic" value={topic} onChange={e => setTopic(e.target.value)} style={{ width: '100%', padding: '14px', minHeight: 52, background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '14px', color: 'var(--app-ink)', fontSize: '1rem' }}>
                {SUBJECTS[subject].map(t => <option key={t} value={t} style={{ background: 'var(--app-card)' }}>{t}</option>)}
              </select>
            </div>
            {error && <p role="alert" style={{ color: 'var(--app-alert)', margin: '0 0 16px', lineHeight: 1.6 }}>{error}</p>}
            <button type="button" onClick={generateCards} disabled={loading} aria-busy={loading} style={{ width: '100%', minHeight: 52, padding: '16px', background: 'linear-gradient(135deg, var(--app-blue), #be123c)', border: 'none', borderRadius: '16px', color: '#fff', fontSize: '1.1rem', fontWeight: 800, cursor: loading ? 'wait' : 'pointer', opacity: loading ? 0.7 : 1 }}>
              {loading ? 'Creating flashcards…' : 'Create 5 flashcards'}
            </button>
            <p style={{ color: 'var(--app-muted)', fontSize: '0.9rem', textAlign: 'center', margin: '12px 0 0' }}>Usually takes a few seconds.</p>
          </div>
        )}

        {loading && (
          <div role="status" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '300px', width: '100%', maxWidth: 420 }}>
            <div aria-hidden="true" className="skeleton" style={{ width: '100%', height: 220, borderRadius: 24, background: 'var(--app-card)' }} />
            <p style={{ color: 'var(--app-alert)', marginTop: '20px', fontWeight: 600 }}>Creating flashcards for {subject} · {topic}… usually a few seconds.</p>
          </div>
        )}

        {flashcards.length > 0 && currentIndex < flashcards.length && (
          <>
          <p role="status" style={{ color: 'var(--app-text)', fontWeight: 700, margin: '10px 0 0' }}>
            Card {currentIndex + 1} of {flashcards.length} · Remembered {outcomes.filter((o) => o === 'remembered').length} · Forgot {outcomes.filter((o) => o === 'forgot').length}
          </p>
          <div role="progressbar" aria-label="Flashcard progress" aria-valuemin={0} aria-valuemax={flashcards.length} aria-valuenow={currentIndex}
            style={{ width: '90%', maxWidth: 520, height: 8, borderRadius: 999, background: 'rgba(255,255,255,0.12)', overflow: 'hidden', marginTop: 10 }}>
            <div style={{ height: '100%', width: `${flashcards.length ? currentIndex / flashcards.length * 100 : 0}%`, background: '#f472b6' }} />
          </div>
          <div style={{ position: 'relative', width: '90%', maxWidth: '520px', height: '60vh', minHeight: '420px', maxHeight: '620px', perspective: '1200px', marginTop: '20px' }}>
              <div
                key={currentIndex}
                style={{
                  width: '100%', height: '100%', position: 'absolute',
                  transform: swipeDir === 'left' ? 'translateX(-300px) rotate(-20deg)' : swipeDir === 'right' ? 'translateX(300px) rotate(20deg)' : 'translateX(0) rotate(0deg)',
                  opacity: swipeDir ? 0 : 1,
                  transition: 'transform 0.4s ease, opacity 0.4s ease',
                }}
              >
                <div
                  role="button"
                  tabIndex={0}
                  aria-label={isFlipped ? 'Flashcard answer. Press Enter to flip back.' : 'Flashcard question. Press Enter to reveal the answer.'}
                  aria-pressed={isFlipped}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setIsFlipped(!isFlipped); } }}
                  onTouchStart={(e) => setTouchStartX(e.touches[0].clientX)}
                  onTouchEnd={(e) => {
                    if (touchStartX === null) return;
                    const delta = e.changedTouches[0].clientX - touchStartX;
                    setTouchStartX(null);
                    if (Math.abs(delta) > 60) handleSwipe(delta > 0 ? 'right' : 'left');
                  }}
                  onClick={() => setIsFlipped(!isFlipped)}
                  style={{ 
                    width: '100%', height: '100%', borderRadius: '30px', cursor: 'pointer',
                    transformStyle: 'preserve-3d', transition: 'transform 0.6s cubic-bezier(0.4, 0.2, 0.2, 1)',
                    transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
                    boxShadow: '0 20px 50px rgba(0,0,0,0.5)',
                    position: 'relative'
                  }}
                >
                  {/* FRONT */}
                  <div aria-hidden={isFlipped} inert={isFlipped ? true : undefined} style={{ position: 'absolute', width: '100%', height: '100%', overflowY: 'auto', backfaceVisibility: 'hidden', background: 'linear-gradient(145deg, var(--app-card), var(--app-bg))', border: '2px solid var(--app-border)', borderRadius: '30px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start', padding: '56px 28px', textAlign: 'center' }}>
                    <div style={{ position: 'absolute', top: '24px', background: 'rgba(244,114,182,0.15)', color: 'var(--app-alert)', padding: '6px 16px', borderRadius: '20px', fontSize: '0.85rem', fontWeight: 700 }}>{flashcards[currentIndex].category}</div>
                    <h2 style={{ color: 'var(--app-ink)', fontSize: 'clamp(1.4rem, 4vw, 2rem)', fontWeight: 700, lineHeight: 1.5, margin: 'auto 0', overflowWrap: 'anywhere', maxWidth: '100%' }}>{flashcards[currentIndex].front}</h2>
                    <div style={{ position: 'absolute', bottom: '24px', color: 'var(--app-muted)', fontSize: '0.9rem' }}>Tap the card to flip it</div>
                  </div>

                  {/* BACK */}
                  <div aria-hidden={!isFlipped} inert={!isFlipped ? true : undefined} style={{ position: 'absolute', width: '100%', height: '100%', overflowY: 'auto', backfaceVisibility: 'hidden', background: 'linear-gradient(145deg, var(--app-blue), #9d174d)', border: '2px solid rgba(244,114,182,0.4)', borderRadius: '30px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start', padding: '40px 28px', textAlign: 'center', transform: 'rotateY(180deg)' }}>
                    <h2 style={{ color: '#fff', fontSize: 'clamp(1.4rem, 4vw, 2.2rem)', fontWeight: 800, lineHeight: 1.5, margin: 'auto 0', overflowWrap: 'anywhere', maxWidth: '100%' }}>{flashcards[currentIndex].back}</h2>
                  </div>
                </div>
              </div>

          </div>

          {/* Action Buttons: pehle absolute bottom:-104px the, mobile par
              wrap hote hi card/neeche ka content dhak lete the. Ab static
              flow mein card ke neeche hain. */}
          <div style={{ width: '90%', maxWidth: '520px', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '16px', padding: '0 12px', flexWrap: 'wrap', marginTop: '20px' }}>
              <button type="button" onClick={() => handleSwipe('left')} disabled={!!swipeDir}
                style={{ minHeight: 56, padding: '12px 26px', borderRadius: 999, background: 'rgba(239,68,68,0.15)', border: '2px solid #f87171', color: 'var(--app-alert)', fontSize: '1rem', fontWeight: 800, cursor: 'pointer' }}>
                ✗ Forgot
              </button>
              {currentIndex > 0 && (
                <button type="button" onClick={undoLast} disabled={!!swipeDir}
                  style={{ minHeight: 48, padding: '10px 18px', borderRadius: 999, background: 'var(--app-card)', border: '1px solid var(--app-border)', color: 'var(--app-ink)', fontWeight: 700, cursor: 'pointer' }}>
                  Undo
                </button>
              )}
              <button type="button" onClick={() => handleSwipe('right')} disabled={!!swipeDir}
                style={{ minHeight: 56, padding: '12px 26px', borderRadius: 999, background: 'rgba(34,197,94,0.15)', border: '2px solid #4ade80', color: 'var(--app-teal)', fontSize: '1rem', fontWeight: 800, cursor: 'pointer' }}>
                ✓ Remembered
              </button>
          </div>
          </>
        )}

        {flashcards.length > 0 && currentIndex >= flashcards.length && (
          <div style={{ textAlign: 'center', marginTop: '60px' }}>
            <div aria-hidden="true" style={{ fontSize: '4rem', marginBottom: '20px' }}>🎉</div>
            <h2 style={{ color: 'var(--app-ink)', marginBottom: '10px' }}>Deck finished</h2>
            <p style={{ color: 'var(--app-text)', lineHeight: 1.7 }}>
              Remembered {outcomes.filter((item) => item === 'remembered').length} · Forgot {outcomes.filter((item) => item === 'forgot').length} of {flashcards.length}.
              <br />These marks were for this session only and were not saved to your progress.
            </p>
            {error && <p role="alert" style={{ color: 'var(--app-alert)', marginTop: '20px', lineHeight: 1.6 }}>{error}</p>}
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 20 }}>
              {outcomes.some((o) => o === 'forgot') && (
                <button type="button" onClick={() => {
                  const forgotCards = flashcards.filter((_, i) => outcomes[i] === 'forgot');
                  setFlashcards(forgotCards);
                  setOutcomes([]);
                  setCurrentIndex(0);
                  setIsFlipped(false);
                }} style={{ minHeight: 52, padding: '14px 30px', background: 'linear-gradient(135deg, var(--app-blue), #be123c)', border: 'none', borderRadius: '16px', color: '#fff', fontWeight: 800, cursor: 'pointer' }}>
                  Retry {outcomes.filter((o) => o === 'forgot').length} forgot card{outcomes.filter((o) => o === 'forgot').length === 1 ? '' : 's'}
                </button>
              )}
              <button type="button" onClick={generateCards} disabled={loading} aria-busy={loading} style={{ minHeight: 52, padding: '14px 30px', background: 'var(--app-card)', border: '1px solid var(--app-border-strong)', borderRadius: '16px', color: 'var(--app-ink)', fontWeight: 700, cursor: loading ? 'wait' : 'pointer', opacity: loading ? 0.7 : 1 }}>{loading ? 'Creating…' : 'New deck, same topic'}</button>
              <button type="button" onClick={() => { setFlashcards([]); setOutcomes([]); setCurrentIndex(0); }} style={{ minHeight: 52, padding: '14px 30px', background: 'transparent', border: 'none', color: 'var(--app-blue-text)', fontWeight: 700, cursor: 'pointer' }}>Choose another topic</button>
            </div>
          </div>
        )}

      </div>
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @media (hover: none) { .keyboard-hints { display: none !important; } }
      `}</style>
    </PageLayout>
  );
}
