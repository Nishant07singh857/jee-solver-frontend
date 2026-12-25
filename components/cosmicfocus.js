// components/CosmicFocus.js
import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import {
  ArrowLeft, Brain, Sun, Moon, Clock, Play, Pause, RotateCcw,
  Wind, Square, Music, CloudRain, TreePine, Waves, Flame, Star,
} from 'lucide-react';

const SOUND_URLS = {
  rain: 'https://cdn.freesound.org/previews/174/174366_3226920-lq.mp3',
  forest: 'https://cdn.freesound.org/previews/567/567083_12185244-lq.mp3',
  waves: 'https://cdn.freesound.org/previews/400/400632_5121236-lq.mp3',
  fire: 'https://cdn.freesound.org/previews/339/339304_5121236-lq.mp3',
  space: 'https://cdn.freesound.org/previews/608/608930_10928926-lq.mp3',
  completion: 'https://cdn.freesound.org/previews/320/320655_5260872-lq.mp3'
};

const CosmicFocus = () => {
  const router = useRouter();
  const canvasRef = useRef(null);
  const audioRef = useRef(null);
  const completionAudioRef = useRef(null);
  
  const [isDarkMode, setIsDarkMode] = useState(true);
  
  // Timer State
  const [totalSeconds, setTotalSeconds] = useState(25 * 60);
  const [remainingSeconds, setRemainingSeconds] = useState(25 * 60);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [timerPulse, setTimerPulse] = useState(false);
  const [sessionComplete, setSessionComplete] = useState(false);
  const [loadingSound, setLoadingSound] = useState(null);
  const [breathCycles, setBreathCycles] = useState(0);
  
  // Breathing State
  const [isBreathing, setIsBreathing] = useState(false);
  const [breathPhase, setBreathPhase] = useState('ready'); // ready | inhale | exhale
  const breathText = breathPhase === 'inhale' ? 'Inhale' : breathPhase === 'exhale' ? 'Exhale' : 'Ready';
  const breathScale = breathPhase === 'inhale' ? 1.5 : 1;
  const breathColor = breathPhase === 'exhale'
    ? (isDarkMode ? 'var(--secondary)' : 'var(--primary)')
    : (isDarkMode ? 'var(--primary)' : 'var(--secondary)');
  
  // Sound State
  const [activeSound, setActiveSound] = useState(null);
  const [volume, setVolume] = useState(50);
  const [audioError, setAudioError] = useState('');
  const timerEndRef = useRef(null);
  const pulseTimeoutRef = useRef(null);

  // W4: theme choice yaad rahe (sirf is screen ki hai, ye
  // baat button ke paas likhi bhi hai).
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('cosmic-focus-theme');
      // SSR par localStorage nahi hai; mount ke baad hi padh
      // sakte hain, isliye ek baar ka setState yahan sahi hai.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved === 'light') setIsDarkMode(false);
      if (saved === 'dark') setIsDarkMode(true);
    } catch { /* private mode — default dark hi rahega */ }
  }, []);
  const toggleTheme = () => {
    setIsDarkMode((prev) => {
      try { window.localStorage.setItem('cosmic-focus-theme', prev ? 'light' : 'dark'); } catch { /* ignore */ }
      return !prev;
    });
  };

  // Audio Initialization
  useEffect(() => {
    audioRef.current = new Audio();
    audioRef.current.loop = true;
    
    completionAudioRef.current = new Audio(SOUND_URLS.completion);
    
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
        audioRef.current = null;
      }
      if (completionAudioRef.current) {
        completionAudioRef.current.pause();
        completionAudioRef.current.removeAttribute('src');
        completionAudioRef.current = null;
      }
      if (pulseTimeoutRef.current) clearTimeout(pulseTimeoutRef.current);
    };
  }, []);

  // Update volume
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume / 100;
    }
  }, [volume]);

  const toggleSound = (soundKey) => {
    if (activeSound === soundKey) {
      audioRef.current.pause();
      setActiveSound(null);
    } else {
      audioRef.current.src = SOUND_URLS[soundKey];
      audioRef.current.volume = volume / 100;
      setAudioError('');
      setLoadingSound(soundKey);
      audioRef.current.play()
        .then(() => { setActiveSound(soundKey); setLoadingSound(null); })
        .catch((e) => {
          console.error('Audio playback failed', e);
          setActiveSound(null);
          setLoadingSound(null);
          setAudioError('That ambient sound could not play. Check your connection and try again.');
        });
    }
  };

  // Deadline-based timer: interval jitter does not accumulate drift.
  useEffect(() => {
    if (!isTimerRunning) return undefined;
    if (!timerEndRef.current) timerEndRef.current = Date.now() + remainingSeconds * 1000;
    const tick = () => {
      const next = Math.max(0, Math.ceil((timerEndRef.current - Date.now()) / 1000));
      setRemainingSeconds(next);
      if (next <= 0) {
        timerEndRef.current = null;
        setIsTimerRunning(false);
        setTimerPulse(true);
        setSessionComplete(true);
        if (completionAudioRef.current) {
          completionAudioRef.current.volume = 0.7;
          completionAudioRef.current.play().catch((e) => {
            console.error('Completion audio failed', e);
            setAudioError('Focus session complete. The completion sound could not play.');
          });
        }
        pulseTimeoutRef.current = setTimeout(() => setTimerPulse(false), 3000);
      }
    };
    const interval = setInterval(tick, 250);
    tick();
    return () => clearInterval(interval);
    // remainingSeconds is read only to seed the deadline on start/resume.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTimerRunning]);

  const formatTime = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const startTimer = () => {
    setSessionComplete(false);
    if (remainingSeconds <= 0) setRemainingSeconds(totalSeconds);
    timerEndRef.current = Date.now() + (remainingSeconds <= 0 ? totalSeconds : remainingSeconds) * 1000;
    setIsTimerRunning(true);
  };
  const pauseTimer = () => {
    if (timerEndRef.current) {
      setRemainingSeconds(Math.max(0, Math.ceil((timerEndRef.current - Date.now()) / 1000)));
      timerEndRef.current = null;
    }
    setIsTimerRunning(false);
  };
  const resetTimer = () => {
    // W3: chalta session galti se reset na ho.
    if (isTimerRunning && !window.confirm('Reset the timer? The running session will stop.')) return;
    setSessionComplete(false);
    timerEndRef.current = null;
    setIsTimerRunning(false);
    setRemainingSeconds(totalSeconds);
  };
  const setPreset = (mins) => {
    // W3: chalte/beech session mein preset badalna restart hai —
    // chup-chaap nahi, pehle poochho.
    const midSession = isTimerRunning || (remainingSeconds < totalSeconds && remainingSeconds > 0);
    if (midSession && mins * 60 !== totalSeconds
        && !window.confirm(`Switch to a ${mins} minute session? The current timer will restart.`)) return;
    setSessionComplete(false);
    timerEndRef.current = null;
    setIsTimerRunning(false);
    setTotalSeconds(mins * 60);
    setRemainingSeconds(mins * 60);
  };

  // Breathing Logic — phase interval se toggle hota hai, text/scale/
  // color phase se derive hote hain (effect mein setState nahi).
  useEffect(() => {
    if (!isBreathing) return undefined;
    const interval = setInterval(() => {
      setBreathPhase(prev => {
        if (prev === 'exhale') setBreathCycles(c => c + 1);
        return prev === 'inhale' ? 'exhale' : 'inhale';
      });
    }, 4000);
    return () => clearInterval(interval);
  }, [isBreathing]);

  const startBreathing = () => {
    setBreathCycles(0);
    setBreathPhase('inhale');
    setIsBreathing(true);
  };
  const stopBreathing = () => {
    setIsBreathing(false);
    setBreathPhase('ready');
  };

  // 3D Canvas Background
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    // Reduced-motion / data-saver par particle animation band.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    if (navigator.connection && navigator.connection.saveData) return undefined;
    const ctx = canvas.getContext('2d');
    
    let animationFrameId;
    
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', resize);
    resize();
    
    const particles = Array.from({ length: 150 }).map(() => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      radius: Math.random() * 2 + 1,
      speed: Math.random() * 2 + 0.5,
      opacity: Math.random() * 0.5 + 0.2,
      angle: Math.random() * 360,
      distance: Math.random() * 5 + 1
    }));
    
    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      
      const bgGrad = ctx.createRadialGradient(
        canvas.width/2, canvas.height/2, 0,
        canvas.width/2, canvas.height/2, canvas.width * 0.8
      );
      if (isDarkMode) {
        bgGrad.addColorStop(0, 'rgba(15, 15, 35, 0.8)');
        bgGrad.addColorStop(1, 'rgba(10, 10, 30, 0.8)');
      } else {
        bgGrad.addColorStop(0, 'rgba(200, 220, 255, 0.8)');
        bgGrad.addColorStop(1, 'rgba(160, 180, 220, 0.8)');
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      
      particles.forEach(p => {
        p.angle += 0.002 * p.speed;
        const x = p.x + Math.cos(p.angle) * p.distance;
        const y = p.y + Math.sin(p.angle) * p.distance;
        
        ctx.beginPath();
        ctx.arc(x, y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = isDarkMode ? `rgba(180, 180, 255, ${p.opacity})` : `rgba(80, 100, 200, ${p.opacity})`;
        ctx.fill();
      });
      
      animationFrameId = requestAnimationFrame(render);
    };
    render();
    
    return () => {
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(animationFrameId);
    };
  }, [isDarkMode]);

  const progressPercent = 100 - (remainingSeconds / totalSeconds * 100);

  return (
    <div className={`cosmic-container ${isDarkMode ? 'dark-mode' : 'light-mode'}`}>
      <canvas ref={canvasRef} className="cosmic-canvas" aria-hidden="true" />

      <div className="container">
        <header>
          <div className="header-left">
            <button type="button" className="back-btn" onClick={() => router.push('/dashboard')}>
              <ArrowLeft size={18} aria-hidden="true" /> Back to dashboard
            </button>
            <h1 className="logo">
              <Brain aria-hidden="true" />
              <span>Cosmic focus</span>
            </h1>
          </div>
          <button type="button" className="theme-switcher" onClick={toggleTheme} aria-pressed={!isDarkMode} aria-label={isDarkMode ? 'Switch this screen to light mode' : 'Switch this screen to dark mode'}>
            {isDarkMode ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
            {isDarkMode ? 'Light mode' : 'Dark mode'}
          </button>
        </header>

        <main className="dashboard">
          {/* Focus Timer */}
          <div className="card focus-card">
            <div className="card-header">
              <Clock aria-hidden="true" />
              <h2>Deep focus timer</h2>
            </div>
            <p>Pick a session length, start the timer, and study without distractions. You can pause or reset any time.</p>
            
            <div className={`timer-display ${timerPulse ? 'celebrate' : ''}`} role="timer" aria-label={`${formatTime(remainingSeconds)} remaining`}>
              {formatTime(remainingSeconds)}
            </div>
            
            <div className="focus-progress" role="progressbar" aria-label="Focus session progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progressPercent)}>
              <div className="focus-progress-bar" style={{ width: `${progressPercent}%` }}></div>
            </div>
            <p className="session-status" role="status">
              {sessionComplete
                ? 'Session complete. Take a short break, stretch, and look away from the screen.'
                : `${Math.round(totalSeconds / 60)} minute session · ${isTimerRunning ? 'Running' : remainingSeconds < totalSeconds && remainingSeconds > 0 ? 'Paused' : 'Ready when you are'}`}
            </p>
            
            <div className="timer-controls">
              {!isTimerRunning ? (
                <button type="button" className="btn btn-primary" onClick={startTimer}>
                  <Play size={18} aria-hidden="true" /> {remainingSeconds <= 0 ? 'Start again' : remainingSeconds === totalSeconds ? 'Start focus' : 'Resume'}
                </button>
              ) : (
                <button type="button" className="btn btn-secondary" onClick={pauseTimer}>
                  <Pause size={18} aria-hidden="true" /> Pause
                </button>
              )}
              <button type="button" className="btn btn-danger" onClick={resetTimer}>
                <RotateCcw size={18} aria-hidden="true" /> Reset
              </button>
            </div>
            
            <div className="presets">
              {[25, 45, 60, 90].map(mins => (
                <button type="button" key={mins} className={`preset-btn ${totalSeconds === mins * 60 ? 'active' : ''}`} aria-pressed={totalSeconds === mins * 60} onClick={() => setPreset(mins)}>{mins} min</button>
              ))}
            </div>
          </div>

          {/* Breathing */}
          <div className="card breathing-card">
            <div className="card-header">
              <Wind aria-hidden="true" />
              <h2>Cosmic breathing</h2>
            </div>
            <p>Follow the circle: breathe in for 4 seconds, then out for 4 seconds. Stop whenever you like — there is no fixed session length.</p>
            
            <div className="breathing-circle-wrapper">
              <div 
                className="breathing-circle" 
                style={{ transform: `scale(${breathScale})`, backgroundColor: breathColor }}
              >
                <span>{breathText}</span>
              </div>
            </div>
            <p className="session-status" role="status" aria-live="polite">
              {isBreathing ? `${breathText} · ${breathCycles} full breath${breathCycles === 1 ? '' : 's'} so far` : 'Ready. Each phase lasts 4 seconds.'}
            </p>
            
            <div className="breathing-controls">
              {!isBreathing ? (
                <button type="button" className="btn btn-success" onClick={startBreathing}>
                  <Play size={18} aria-hidden="true" /> Start breathing
                </button>
              ) : (
                <button type="button" className="btn btn-danger" onClick={stopBreathing}>
                  <Square size={18} aria-hidden="true" /> Stop
                </button>
              )}
            </div>
          </div>

          {/* Sounds */}
          <div className="card sounds-card">
            <div className="card-header">
              <Music aria-hidden="true" />
              <h2>Ambient soundscape</h2>
            </div>
            <p>Optional background sound while you study. Tap a sound to play it, tap again to stop. Sounds stream online, so they need a connection.</p>
            
            <div className="sounds-grid">
              {[
                { id: 'rain', icon: CloudRain, name: 'Cosmic rain', desc: 'Soft rainfall' },
                { id: 'forest', icon: TreePine, name: 'Nebula forest', desc: 'Woodland sounds' },
                { id: 'waves', icon: Waves, name: 'Stellar waves', desc: 'Ocean waves' },
                { id: 'fire', icon: Flame, name: 'Solar flare', desc: 'Crackling fire' },
                { id: 'space', icon: Star, name: 'Deep space', desc: 'Quiet ambience' }
              ].map(s => (
                <button type="button"
                  key={s.id}
                  className={`sound-btn ${activeSound === s.id ? 'active' : ''}`}
                  aria-pressed={activeSound === s.id}
                  aria-busy={loadingSound === s.id}
                  onClick={() => toggleSound(s.id)}
                >
                  {React.createElement(s.icon, { size: 22, 'aria-hidden': true })}
                  <span className="sound-name">{s.name}</span>
                  <span className="sound-desc">{loadingSound === s.id ? 'Loading…' : activeSound === s.id ? 'Playing — tap to stop' : s.desc}</span>
                </button>
              ))}
            </div>
            
            {audioError && <p role="alert" style={{ color: '#fca5a5' }}>{audioError}</p>}
            <div className="volume-control">
              <label htmlFor="cosmic-volume">Volume: <span>{volume}%</span></label>
              <input
                id="cosmic-volume" 
                type="range" min="0" max="100" value={volume} 
                onChange={(e) => setVolume(Number(e.target.value))} 
                className="volume-slider" 
              />
            </div>
          </div>
        </main>
      </div>

      <style jsx>{`
        :root {
          --primary: #8a2be2;
          --primary-glow: #9370db;
          --secondary: #00bcd4;
          --accent: #ff4081;
          --card-bg: rgba(20, 20, 40, 0.6);
          --card-border: rgba(138, 43, 226, 0.4);
          --starlight: #f8fafc;
        }

        .light-mode {
          --primary: #6a4ca3;
          --primary-glow: #9370db;
          --secondary: #0097a7;
          --accent: #ff5252;
          --card-bg: rgba(255, 255, 255, 0.8);
          --card-border: rgba(106, 76, 163, 0.4);
          --starlight: #1a1a2e;
        }

        .cosmic-container {
          color: var(--starlight);
          min-height: 100vh;
          font-family: 'Inter', sans-serif;
          position: relative;
          z-index: 1;
        }

        .cosmic-canvas {
          position: fixed;
          top: 0; left: 0; width: 100%; height: 100%;
          z-index: -1;
        }

        .container {
          max-width: 1400px;
          margin: 0 auto;
          padding: 2rem;
        }

        header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 3rem;
          padding-bottom: 1.5rem;
          border-bottom: 1px solid var(--card-border);
        }

        .header-left {
          display: flex;
          align-items: center;
          gap: 1.5rem;
        }

        .back-btn {
          background: rgba(255, 255, 255, 0.1);
          border: 1px solid var(--card-border);
          color: var(--starlight);
          padding: 0.5rem 1rem;
          border-radius: 8px;
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 0.5rem;
          backdrop-filter: blur(10px);
          transition: all 0.3s ease;
        }

        .back-btn:hover {
          background: rgba(138, 43, 226, 0.2);
          transform: translateY(-2px);
        }

        .logo {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          font-size: 1.75rem;
          font-weight: 800;
          background: linear-gradient(135deg, var(--primary), var(--secondary), var(--accent));
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }

        .theme-switcher {
          background: rgba(255, 255, 255, 0.1);
          border: 1px solid var(--card-border);
          color: var(--starlight);
          padding: 0.75rem 1.25rem;
          border-radius: 50px;
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 0.5rem;
          backdrop-filter: blur(10px);
        }

        .dashboard {
          display: grid;
          /* M-6: 360px par 380px column kat jaata tha; column kabhi
             container se bada nahi hoga. */
          grid-template-columns: repeat(auto-fit, minmax(min(380px, 100%), 1fr));
          gap: 2.5rem;
        }

        .card {
          background: var(--card-bg);
          backdrop-filter: blur(12px);
          border-radius: 20px;
          padding: 2rem;
          border: 1px solid var(--card-border);
          box-shadow: 0 10px 40px rgba(0, 0, 0, 0.25);
          transition: transform 0.3s ease;
        }
        
        .card:hover {
          transform: translateY(-5px);
        }

        .card-header {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          font-size: 1.35rem;
          font-weight: 700;
          margin-bottom: 1rem;
        }
        
        .focus-card .card-header { color: #c4b5fd; }
        .breathing-card .card-header { color: #67e8f9; }
        .sounds-card .card-header { color: #fda4af; }
        .light-mode .focus-card .card-header { color: #6d28d9; }
        .light-mode .breathing-card .card-header { color: #0e7490; }
        .light-mode .sounds-card .card-header { color: #be185d; }
        .session-status { text-align: center; font-size: 0.95rem; line-height: 1.5; margin: 0 0 1.25rem; }
        .preset-btn.active { background: rgba(138, 43, 226, 0.35); border-color: #c4b5fd; font-weight: 700; }
        .light-mode .preset-btn.active { background: rgba(109, 40, 217, 0.18); border-color: #6d28d9; }
        .back-btn, .theme-switcher, .preset-btn, .btn { min-height: 44px; }
        .volume-slider { min-height: 44px; }
        @media (prefers-reduced-motion: reduce) {
          .timer-display.celebrate { animation: none; }
          .card:hover { transform: none; }
          .card, .back-btn, .btn, .sound-btn { transition: none; }
          .breathing-circle { transition: none; transform: none !important; }
          .focus-progress-bar { transition: none; }
        }


        .timer-display {
          font-size: 4rem;
          font-weight: 800;
          text-align: center;
          margin: 2rem 0;
          font-variant-numeric: tabular-nums;
          background: linear-gradient(135deg, var(--primary), var(--secondary), var(--accent));
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }
        
        .timer-display.celebrate {
          animation: pulse 1s infinite;
        }

        @keyframes pulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.1); }
        }

        .focus-progress {
          height: 8px;
          background: rgba(255, 255, 255, 0.1);
          border-radius: 4px;
          margin-bottom: 1rem;
          overflow: hidden;
        }

        .focus-progress-bar {
          height: 100%;
          background: linear-gradient(90deg, var(--primary), var(--secondary));
          transition: width 1s linear;
        }

        .timer-controls, .breathing-controls {
          display: flex;
          justify-content: center;
          gap: 1rem;
          margin-bottom: 1.5rem;
        }

        .btn {
          padding: 0.75rem 1.5rem;
          border: none;
          border-radius: 12px;
          font-weight: 600;
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 0.5rem;
          transition: all 0.2s;
          color: white;
        }

        .btn-primary { background: linear-gradient(135deg, #8a2be2, #4b0082); }
        .btn-secondary { background: rgba(255, 255, 255, 0.1); color: var(--starlight); border: 1px solid var(--card-border); }
        .btn-danger { background: rgba(255, 64, 129, 0.2); color: #fda4af; }
        .light-mode .btn-danger { color: #be123c; }
        .btn-success { background: linear-gradient(135deg, #0e7490, #0f766e); }

        .presets {
          display: flex;
          gap: 0.5rem;
          justify-content: center;
        }

        .preset-btn {
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.1);
          color: var(--starlight);
          padding: 0.5rem 1rem;
          border-radius: 8px;
          cursor: pointer;
          transition: background 0.2s;
        }
        
        .preset-btn:hover { background: rgba(255, 255, 255, 0.15); }

        .breathing-circle-wrapper {
          height: 200px;
          display: flex;
          align-items: center;
          justify-content: center;
          margin: 2rem 0;
        }

        .breathing-circle {
          width: 120px;
          height: 120px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          color: white;
          font-weight: 700;
          font-size: 1.2rem;
          transition: transform 4s ease-in-out, background-color 4s ease-in-out;
          box-shadow: 0 0 30px rgba(0, 188, 212, 0.3);
        }

        .sounds-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 1rem;
          margin-bottom: 2rem;
        }

        .sound-btn {
          color: inherit;
          font: inherit;
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.1);
          padding: 1rem;
          border-radius: 12px;
          cursor: pointer;
          text-align: center;
          transition: all 0.3s;
        }

        .sound-btn.active {
          background: rgba(255, 64, 129, 0.15);
          border-color: var(--accent);
          box-shadow: 0 0 15px rgba(255, 64, 129, 0.3);
        }


        .sound-name {
          display: block;
          font-weight: 600;
          margin-bottom: 0.25rem;
        }

        .sound-desc {
          font-size: 0.85rem;
          opacity: 0.85;
        }

        .volume-control {
          background: rgba(255, 255, 255, 0.05);
          padding: 1rem;
          border-radius: 12px;
        }

        .volume-slider {
          width: 100%;
          margin-top: 0.5rem;
        }
      `}</style>
    </div>
  );
};

export default CosmicFocus;