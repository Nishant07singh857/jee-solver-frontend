// components/cosmicfocus.js — Wellness / Cosmic Focus.
//
// Premium redesign (dashboard jaisa: #F6F8FC bg, safed card,
// navy #0B2A5B, blue #2563EB, teal #0F766E progress). Theme
// main app wala hi follow hota hai — html[data-premium-theme]
// par dark; is screen ka apna theme toggle/key NAHI hai.
//
// Awaaz asal hai aur poori generated hai, koi bahari file nahi:
//  - Focus tone: Web Audio OscillatorNode (sine) chunni hui Hz par.
//  - Ambient: filtered noise (AudioBufferSourceNode + BiquadFilter).
//  - Voice: speechSynthesis guided breathing + session awaaz.
// Koi ilaaj wala daava nahi — ye sirf focus ke liye steady tone hai.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import {
  ArrowLeft, Brain, Clock, Play, Pause, RotateCcw, Wind, Square,
  Music, CloudRain, TreePine, Waves, Volume2, VolumeX, AudioLines,
} from 'lucide-react';
import styles from '../styles/Wellness.module.css';

// Chun sakte hain ye focus tones (Hz). Label imaandaar hai:
// sirf "focus tone", koi sehat/ilaaj ka daava nahi.
const FREQUENCIES = [174, 285, 396, 432, 528, 639];
const TIMER_PRESETS = [15, 25, 45, 60];
const TONE_LEVEL = 0.16; // sine tone master gain se pehle itna hi

const AMBIENT_SOUNDS = [
  { id: 'rain', icon: CloudRain, name: 'Rain', desc: 'Generated soft rain noise' },
  { id: 'waves', icon: Waves, name: 'Waves', desc: 'Generated slow ocean swell' },
  { id: 'forest', icon: TreePine, name: 'Forest wind', desc: 'Generated wind through trees' },
];

const audioSupported = () =>
  typeof window !== 'undefined'
  && Boolean(window.AudioContext || window.webkitAudioContext);
const voiceSupported = () =>
  typeof window !== 'undefined' && 'speechSynthesis' in window
  && typeof window.SpeechSynthesisUtterance === 'function';

// 2 second ka noise buffer (loop chalega, koi file nahi).
// Component ke bahar hai taaki render purity rule na toote —
// ye sirf button dabne par banta hai.
function makeNoiseBuffer(ctx, kind) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let brown = 0;
  for (let i = 0; i < data.length; i += 1) {
    const white = Math.random() * 2 - 1;
    if (kind === 'waves') {
      // Brown-ish noise: gehri, naram lehron jaisi awaaz.
      brown = (brown + 0.02 * white) / 1.02;
      data[i] = brown * 3.2;
    } else if (kind === 'forest') {
      brown = (brown + 0.05 * white) / 1.05;
      data[i] = (brown * 2 + white * 0.25) * 0.8;
    } else {
      data[i] = white * 0.7; // rain: safed noise, filter naram karega
    }
  }
  return buffer;
}

const CosmicFocus = () => {
  const router = useRouter();

  // --- support (ssr:false hai, isliye lazy init safe hai) ---
  const [hasAudio] = useState(audioSupported);
  const [hasVoice] = useState(voiceSupported);

  // --- timer ---
  const [totalSeconds, setTotalSeconds] = useState(25 * 60);
  const [remainingSeconds, setRemainingSeconds] = useState(25 * 60);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [sessionComplete, setSessionComplete] = useState(false);
  const timerEndRef = useRef(null);

  // --- breathing ---
  const [isBreathing, setIsBreathing] = useState(false);
  const [breathPhase, setBreathPhase] = useState('ready'); // ready | inhale | exhale
  const [breathCycles, setBreathCycles] = useState(0);
  const breathPhaseRef = useRef('ready');
  const breathText = breathPhase === 'inhale' ? 'Inhale' : breathPhase === 'exhale' ? 'Exhale' : 'Ready';

  // --- sound ---
  const [frequency, setFrequency] = useState(432);
  const [toneState, setToneState] = useState('stopped'); // stopped | playing | paused
  const [activeAmbient, setActiveAmbient] = useState(null);
  const [volume, setVolume] = useState(50);
  const [audioError, setAudioError] = useState('');

  // --- voice ---
  const [voiceOn, setVoiceOn] = useState(true);
  const voiceOnRef = useRef(true);
  const lastSpokenRef = useRef({ text: '', at: 0 });

  // --- Web Audio graph refs ---
  const audioCtxRef = useRef(null);
  const masterGainRef = useRef(null);
  const toneRef = useRef(null); // { osc, gain }
  const ambientRef = useRef(null); // { source, lfo, gain, nodes[] }
  const volumeRef = useRef(50);

  /* ---------------- voice ---------------- */
  const speak = useCallback((text) => {
    if (!voiceOnRef.current) return;
    if (!voiceSupported()) return;
    const now = Date.now();
    // Ek hi line 1.5s ke andar dobara nahi (double-effect guard).
    if (lastSpokenRef.current.text === text && now - lastSpokenRef.current.at < 1500) return;
    lastSpokenRef.current = { text, at: now };
    try {
      // Queue jama na ho: pehle wali line kaat kar nayi bolo.
      window.speechSynthesis.cancel();
      const utterance = new window.SpeechSynthesisUtterance(text);
      utterance.rate = 0.95;
      utterance.pitch = 1;
      utterance.lang = 'en-IN';
      window.speechSynthesis.speak(utterance);
    } catch { /* voice fail ho toh screen ka text phir bhi hai */ }
  }, []);

  const cancelVoice = useCallback(() => {
    try {
      if (voiceSupported()) window.speechSynthesis.cancel();
    } catch { /* ignore */ }
  }, []);

  const toggleVoice = () => {
    setVoiceOn((prev) => {
      const next = !prev;
      voiceOnRef.current = next;
      if (!next) cancelVoice(); // band karte hi awaaz rukti hai
      return next;
    });
  };

  /* ---------------- audio engine ---------------- */
  // AudioContext sirf user ke tap (gesture) par banta/resume hota hai.
  const ensureAudio = useCallback(() => {
    if (!audioSupported()) {
      setAudioError('This browser does not support Web Audio, so the tone and ambient sound cannot play. The timer and breathing will still work.');
      return null;
    }
    try {
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        const ctx = new Ctor();
        const master = ctx.createGain();
        master.gain.value = volumeRef.current / 100;
        master.connect(ctx.destination);
        audioCtxRef.current = ctx;
        masterGainRef.current = master;
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      setAudioError('');
      return audioCtxRef.current;
    } catch {
      setAudioError('Sound could not start. Check your browser sound permission and try again.');
      return null;
    }
  }, []);

  // Volume slider -> master gain (tone + ambient dono isi se).
  const changeVolume = (value) => {
    setVolume(value);
    volumeRef.current = value;
    const ctx = audioCtxRef.current;
    if (ctx && masterGainRef.current) {
      masterGainRef.current.gain.setTargetAtTime(value / 100, ctx.currentTime, 0.03);
    }
  };

  /* ---------------- focus tone (OscillatorNode) ---------------- */
  const stopTone = useCallback(() => {
    const tone = toneRef.current;
    toneRef.current = null;
    setToneState('stopped');
    if (!tone) return;
    const ctx = audioCtxRef.current;
    try {
      if (ctx && ctx.state !== 'closed') {
        const now = ctx.currentTime;
        tone.gain.gain.cancelScheduledValues(now);
        tone.gain.gain.setTargetAtTime(0, now, 0.03);
        tone.osc.stop(now + 0.15); // oscillator sach mein band
      } else {
        tone.osc.stop();
      }
    } catch { /* pehle se band hai */ }
    window.setTimeout(() => {
      try { tone.osc.disconnect(); tone.gain.disconnect(); } catch { /* ignore */ }
    }, 250);
  }, []);

  const playTone = () => {
    // Paused hai toh wahi oscillator wapas sunai dega (gain up).
    if (toneState === 'paused' && toneRef.current) {
      const ctx = ensureAudio();
      if (!ctx) return;
      toneRef.current.gain.gain.setTargetAtTime(TONE_LEVEL, ctx.currentTime, 0.08);
      setToneState('playing');
      return;
    }
    if (toneState === 'playing') return;
    const ctx = ensureAudio();
    if (!ctx || !masterGainRef.current) return;
    stopTone();
    const osc = new OscillatorNode(ctx, { type: 'sine', frequency });
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(TONE_LEVEL, ctx.currentTime, 0.12); // click-free fade-in
    osc.connect(gain);
    gain.connect(masterGainRef.current);
    osc.onended = () => {
      if (toneRef.current && toneRef.current.osc === osc) {
        toneRef.current = null;
        setToneState('stopped');
      }
    };
    osc.start();
    toneRef.current = { osc, gain };
    setToneState('playing');
  };

  const pauseTone = () => {
    const ctx = audioCtxRef.current;
    if (!ctx || !toneRef.current) return;
    // Pause = gain 0, oscillator chalta rehta hai taaki resume turant ho.
    toneRef.current.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    setToneState('paused');
  };

  const chooseFrequency = (hz) => {
    setFrequency(hz);
    const ctx = audioCtxRef.current;
    if (ctx && toneRef.current) {
      // Bajta/paused tone live nayi frequency par chala jaata hai.
      toneRef.current.osc.frequency.setTargetAtTime(hz, ctx.currentTime, 0.05);
    }
  };

  /* ---------------- ambient (filtered noise) ---------------- */
  const stopAmbient = useCallback(() => {
    const ambient = ambientRef.current;
    ambientRef.current = null;
    setActiveAmbient(null);
    if (!ambient) return;
    const ctx = audioCtxRef.current;
    try {
      if (ctx && ctx.state !== 'closed') {
        const now = ctx.currentTime;
        ambient.gain.gain.cancelScheduledValues(now);
        ambient.gain.gain.setTargetAtTime(0, now, 0.06);
        ambient.source.stop(now + 0.3);
        if (ambient.lfo) ambient.lfo.stop(now + 0.3);
      } else {
        ambient.source.stop();
        if (ambient.lfo) ambient.lfo.stop();
      }
    } catch { /* pehle se band hai */ }
    window.setTimeout(() => {
      ambient.nodes.forEach((node) => { try { node.disconnect(); } catch { /* ignore */ } });
    }, 450);
  }, []);

  const startAmbient = (kind) => {
    const ctx = ensureAudio();
    if (!ctx || !masterGainRef.current) return;
    stopAmbient();

    const buffer = makeNoiseBuffer(ctx, kind);
    const source = new AudioBufferSourceNode(ctx, { buffer, loop: true });
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const nodes = [source, gain];
    let lfo = null;

    if (kind === 'rain') {
      const highpass = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 250 });
      const lowpass = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1600 });
      source.connect(highpass); highpass.connect(lowpass); lowpass.connect(gain);
      nodes.push(highpass, lowpass);
      gain.gain.setTargetAtTime(0.32, ctx.currentTime, 0.25);
    } else if (kind === 'waves') {
      const lowpass = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 420 });
      source.connect(lowpass); lowpass.connect(gain);
      nodes.push(lowpass);
      // Dheere-dheere gain upar-neeche = lehar aana-jaana.
      gain.gain.setTargetAtTime(0.4, ctx.currentTime, 0.4);
      lfo = new OscillatorNode(ctx, { type: 'sine', frequency: 0.08 });
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.24;
      lfo.connect(lfoGain); lfoGain.connect(gain.gain);
      nodes.push(lfo, lfoGain);
    } else {
      // forest wind: bandpass filter hawa ki tarah ghoomta hai.
      const bandpass = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 650, Q: 0.6 });
      source.connect(bandpass); bandpass.connect(gain);
      nodes.push(bandpass);
      gain.gain.setTargetAtTime(0.55, ctx.currentTime, 0.3);
      lfo = new OscillatorNode(ctx, { type: 'sine', frequency: 0.07 });
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 260;
      lfo.connect(lfoGain); lfoGain.connect(bandpass.frequency);
      nodes.push(lfo, lfoGain);
    }

    gain.connect(masterGainRef.current);
    source.start();
    if (lfo) lfo.start();
    ambientRef.current = { source, lfo, gain, nodes };
    setActiveAmbient(kind);
  };

  const toggleAmbient = (kind) => {
    if (activeAmbient === kind) stopAmbient();
    else startAmbient(kind);
  };

  /* ---------------- completion chime (generated) ---------------- */
  const playCompletionChime = useCallback(() => {
    const ctx = audioCtxRef.current;
    if (!ctx || ctx.state === 'closed' || !masterGainRef.current) return;
    [660, 880].forEach((hz, i) => {
      const osc = new OscillatorNode(ctx, { type: 'sine', frequency: hz });
      const gain = ctx.createGain();
      const start = ctx.currentTime + i * 0.22;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.7);
      osc.connect(gain); gain.connect(masterGainRef.current);
      osc.start(start); osc.stop(start + 0.75);
      osc.onended = () => { try { osc.disconnect(); gain.disconnect(); } catch { /* ignore */ } };
    });
  }, []);

  /* ---------------- cleanup: page chhodne par sab band ---------------- */
  const teardownAudio = useCallback(() => {
    cancelVoice();
    const tone = toneRef.current;
    toneRef.current = null;
    if (tone) { try { tone.osc.stop(); } catch { /* ignore */ } }
    const ambient = ambientRef.current;
    ambientRef.current = null;
    if (ambient) {
      try { ambient.source.stop(); } catch { /* ignore */ }
      if (ambient.lfo) { try { ambient.lfo.stop(); } catch { /* ignore */ } }
    }
    const ctx = audioCtxRef.current;
    audioCtxRef.current = null;
    masterGainRef.current = null;
    if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
    setToneState('stopped');
    setActiveAmbient(null);
  }, [cancelVoice]);

  useEffect(() => {
    // Route badalna = unmount cleanup; tab/page band = pagehide.
    window.addEventListener('pagehide', teardownAudio);
    return () => {
      window.removeEventListener('pagehide', teardownAudio);
      teardownAudio();
    };
  }, [teardownAudio]);

  /* ---------------- timer ---------------- */
  useEffect(() => {
    if (!isTimerRunning) return undefined;
    if (!timerEndRef.current) timerEndRef.current = Date.now() + remainingSeconds * 1000;
    const tick = () => {
      const next = Math.max(0, Math.ceil((timerEndRef.current - Date.now()) / 1000));
      setRemainingSeconds(next);
      if (next <= 0) {
        timerEndRef.current = null;
        setIsTimerRunning(false);
        setSessionComplete(true);
        playCompletionChime();
        speak('Session complete. Take a short break, stretch, and look away from the screen.');
      }
    };
    const interval = setInterval(tick, 250);
    tick();
    return () => clearInterval(interval);
    // remainingSeconds sirf deadline seed karne ke liye padha jaata hai.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTimerRunning, playCompletionChime, speak]);

  const formatTime = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const startTimer = () => {
    ensureAudio(); // gesture par context unlock, taaki complete chime baje
    const fresh = remainingSeconds <= 0 || remainingSeconds === totalSeconds;
    const from = remainingSeconds <= 0 ? totalSeconds : remainingSeconds;
    if (remainingSeconds <= 0) setRemainingSeconds(totalSeconds);
    setSessionComplete(false);
    timerEndRef.current = Date.now() + from * 1000;
    setIsTimerRunning(true);
    speak(fresh
      ? `Focus session started. ${Math.round(totalSeconds / 60)} minutes. All the best.`
      : 'Session resumed.');
  };
  const pauseTimer = () => {
    if (timerEndRef.current) {
      setRemainingSeconds(Math.max(0, Math.ceil((timerEndRef.current - Date.now()) / 1000)));
      timerEndRef.current = null;
    }
    setIsTimerRunning(false);
  };
  const resetTimer = () => {
    if (isTimerRunning && !window.confirm('Reset the timer? The running session will stop.')) return;
    setSessionComplete(false);
    timerEndRef.current = null;
    setIsTimerRunning(false);
    setRemainingSeconds(totalSeconds);
  };
  const setPreset = (mins) => {
    const midSession = isTimerRunning || (remainingSeconds < totalSeconds && remainingSeconds > 0);
    if (midSession && mins * 60 !== totalSeconds
        && !window.confirm(`Switch to a ${mins} minute session? The current timer will restart.`)) return;
    setSessionComplete(false);
    timerEndRef.current = null;
    setIsTimerRunning(false);
    setTotalSeconds(mins * 60);
    setRemainingSeconds(mins * 60);
  };

  /* ---------------- breathing (4s inhale / 4s exhale) ---------------- */
  useEffect(() => {
    if (!isBreathing) return undefined;
    const interval = setInterval(() => {
      const next = breathPhaseRef.current === 'inhale' ? 'exhale' : 'inhale';
      if (breathPhaseRef.current === 'exhale' && next === 'inhale') {
        setBreathCycles((c) => c + 1); // ek poora saans khatm
      }
      breathPhaseRef.current = next;
      setBreathPhase(next);
    }, 4000);
    return () => clearInterval(interval);
  }, [isBreathing]);

  // Guided voice: har phase par inhale/exhale bolo.
  useEffect(() => {
    if (!isBreathing) return;
    if (breathPhase === 'inhale') speak('Breathe in');
    if (breathPhase === 'exhale') speak('Breathe out');
  }, [breathPhase, isBreathing, speak]);

  const startBreathing = () => {
    setBreathCycles(0);
    breathPhaseRef.current = 'inhale';
    setBreathPhase('inhale');
    setIsBreathing(true);
  };
  const stopBreathing = () => {
    setIsBreathing(false);
    breathPhaseRef.current = 'ready';
    setBreathPhase('ready');
    cancelVoice();
  };

  const progressPercent = totalSeconds > 0
    ? Math.min(100, Math.max(0, 100 - (remainingSeconds / totalSeconds) * 100))
    : 0;

  return (
    <div className={styles.page}>
      <div className={styles.wrap}>
        <header className={styles.topRow}>
          <button type="button" className={styles.backBtn} onClick={() => router.push('/dashboard')}>
            <ArrowLeft size={18} aria-hidden="true" /> Back to dashboard
          </button>
          <button
            type="button"
            className={`${styles.voiceToggle} ${voiceOn ? styles.voiceToggleOn : ''}`}
            onClick={toggleVoice}
            aria-pressed={voiceOn}
            disabled={!hasVoice}
            aria-label={voiceOn ? 'Turn voice guidance off' : 'Turn voice guidance on'}
          >
            {voiceOn ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
            Voice {voiceOn ? 'on' : 'off'}
          </button>
        </header>

        <section className={styles.hero}>
          <div className={styles.heroText}>
            <p className={styles.eyebrow}><Brain size={16} aria-hidden="true" /> Wellness · Cosmic focus</p>
            <h1 className={styles.heroTitle}>A calm mind between study sessions.</h1>
            <p className={styles.heroSub}>
              Focus timer, guided breathing and generated sound — everything is created on this page,
              with no external audio files to download.
            </p>
          </div>
          <div className={styles.heroChips} role="group" aria-label="Current sound status">
            <span className={styles.heroChip}>
              <AudioLines size={16} aria-hidden="true" />
              {frequency} Hz focus tone · {toneState}
            </span>
            <span className={styles.heroChip}>
              <Waves size={16} aria-hidden="true" />
              Ambient: {activeAmbient || 'off'}
            </span>
            <span className={styles.heroChip}>
              {voiceOn ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />}
              Voice guidance {hasVoice ? (voiceOn ? 'on' : 'off') : 'not supported'}
            </span>
          </div>
        </section>

        {!hasVoice && (
          <p className={styles.alert} role="alert">
            This browser does not support voice (speech), so guided audio will not play.
            The timer, breathing circle and sound will still work — Inhale/Exhale stays on screen.
          </p>
        )}
        {!hasAudio && (
          <p className={styles.alert} role="alert">
            This browser does not support Web Audio, so the focus tone and ambient sound cannot play.
            The timer and breathing will still work.
          </p>
        )}
        {audioError && hasAudio && <p className={styles.alert} role="alert">{audioError}</p>}

        {/* Ek hi main landmark page par hai (pages/wellness.js) — ye
            grid usi ke andar hai, doosra main nested nahi. */}
        <div className={styles.grid}>
          {/* Focus timer */}
          <section className={styles.card} aria-labelledby="wellness-timer-title">
            <div className={styles.cardHead}>
              <span className={`${styles.cardIcon} ${styles.iconBlue}`}><Clock size={20} aria-hidden="true" /></span>
              <div className={styles.cardHeadText}>
                <h2 id="wellness-timer-title" className={styles.cardTitle}>Deep focus timer</h2>
                <p className={styles.cardDesc}>Choose a session length, start the timer, and study without distraction. Pause or reset anytime.</p>
              </div>
            </div>

            <div className={`${styles.timerDisplay} ${sessionComplete ? styles.timerDone : ''}`} role="timer" aria-label={`${formatTime(remainingSeconds)} remaining`}>
              {formatTime(remainingSeconds)}
            </div>

            <div
              className={styles.progressTrack}
              role="progressbar"
              aria-label="Focus session progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progressPercent)}
            >
              <div className={styles.progressBar} style={{ width: `${progressPercent}%` }} />
            </div>
            <p className={styles.status} role="status">
              {sessionComplete
                ? 'Session complete. Take a short break, stretch, and look away from the screen.'
                : `${Math.round(totalSeconds / 60)} minute session · ${isTimerRunning ? 'Running' : remainingSeconds < totalSeconds && remainingSeconds > 0 ? 'Paused' : 'Ready when you are'}`}
            </p>

            <div className={styles.btnRow}>
              {!isTimerRunning ? (
                <button type="button" className={styles.primaryBtn} onClick={startTimer}>
                  <Play size={18} aria-hidden="true" />
                  {remainingSeconds <= 0 ? 'Start again' : remainingSeconds === totalSeconds ? 'Start focus' : 'Resume'}
                </button>
              ) : (
                <button type="button" className={styles.primaryBtn} onClick={pauseTimer}>
                  <Pause size={18} aria-hidden="true" /> Pause
                </button>
              )}
              <button type="button" className={styles.ghostBtn} onClick={resetTimer}>
                <RotateCcw size={18} aria-hidden="true" /> Reset
              </button>
            </div>

            <div className={styles.chipRow} role="group" aria-label="Session length">
              {TIMER_PRESETS.map((mins) => (
                <button
                  type="button"
                  key={mins}
                  className={`${styles.chip} ${totalSeconds === mins * 60 ? styles.chipActive : ''}`}
                  aria-pressed={totalSeconds === mins * 60}
                  onClick={() => setPreset(mins)}
                >
                  {mins} min
                </button>
              ))}
            </div>
          </section>

          {/* Breathing */}
          <section className={styles.card} aria-labelledby="wellness-breathing-title">
            <div className={styles.cardHead}>
              <span className={`${styles.cardIcon} ${styles.iconTeal}`}><Wind size={20} aria-hidden="true" /></span>
              <div className={styles.cardHeadText}>
                <h2 id="wellness-breathing-title" className={styles.cardTitle}>Guided breathing</h2>
                <p className={styles.cardDesc}>Breathe in for 4 seconds and out for 4 seconds with the circle. Turn voice on for spoken guidance.</p>
              </div>
            </div>

            <div className={styles.breathWrap}>
              <div
                className={`${styles.breathCircle} ${breathPhase === 'inhale' ? styles.breathIn : ''} ${breathPhase === 'exhale' ? styles.breathOut : ''}`}
                aria-hidden="true"
              >
                <span>{breathText}</span>
              </div>
            </div>
            <p className={styles.status} role="status" aria-live="polite">
              {isBreathing
                ? `${breathText} · ${breathCycles} full breath${breathCycles === 1 ? '' : 's'} so far`
                : 'Ready. Each phase lasts 4 seconds.'}
            </p>
            {breathCycles > 0 && (
              <p className={styles.cycleChip}>{breathCycles} breath cycle{breathCycles === 1 ? '' : 's'} complete</p>
            )}

            <div className={styles.btnRow}>
              {!isBreathing ? (
                <button type="button" className={styles.tealBtn} onClick={startBreathing}>
                  <Play size={18} aria-hidden="true" /> Start breathing
                </button>
              ) : (
                <button type="button" className={styles.ghostBtn} onClick={stopBreathing}>
                  <Square size={18} aria-hidden="true" /> Stop breathing
                </button>
              )}
            </div>
          </section>

          {/* Sound: focus tone + ambient + volume */}
          <section className={`${styles.card} ${styles.cardWide}`} aria-labelledby="wellness-sound-title">
            <div className={styles.cardHead}>
              <span className={`${styles.cardIcon} ${styles.iconBlue}`}><Music size={20} aria-hidden="true" /></span>
              <div className={styles.cardHeadText}>
                <h2 id="wellness-sound-title" className={styles.cardTitle}>Focus tone &amp; ambient sound</h2>
                <p className={styles.cardDesc}>
                  Both the tone and ambient sound are generated in your browser (Web Audio) — no MP3
                  streaming, so no connection is needed.
                </p>
              </div>
            </div>

            <h3 className={styles.subTitle}>Focus tone frequency</h3>
            <div className={styles.chipRow} role="group" aria-label="Focus tone frequency in hertz">
              {FREQUENCIES.map((hz) => (
                <button
                  type="button"
                  key={hz}
                  className={`${styles.freqChip} ${frequency === hz ? styles.chipActive : ''}`}
                  aria-pressed={frequency === hz}
                  onClick={() => chooseFrequency(hz)}
                  disabled={!hasAudio}
                >
                  <span className={styles.freqHz}>{hz} Hz</span>
                  <span className={styles.freqLabel}>focus tone</span>
                </button>
              ))}
            </div>
            <p className={styles.note}>
              This is just a steady focus tone — no medical claim.
              Choose the frequency that sounds best to you and keep the volume low.
              You can change the frequency while it plays.
            </p>
            <div className={styles.btnRow}>
              {toneState !== 'playing' ? (
                <button type="button" className={styles.primaryBtn} onClick={playTone} disabled={!hasAudio}>
                  <Play size={18} aria-hidden="true" /> {toneState === 'paused' ? 'Resume tone' : `Play ${frequency} Hz tone`}
                </button>
              ) : (
                <button type="button" className={styles.primaryBtn} onClick={pauseTone}>
                  <Pause size={18} aria-hidden="true" /> Pause tone
                </button>
              )}
              <button
                type="button"
                className={styles.ghostBtn}
                onClick={stopTone}
                disabled={toneState === 'stopped'}
              >
                <Square size={18} aria-hidden="true" /> Stop tone
              </button>
              <span className={styles.statusInline} role="status">
                Tone: {toneState === 'playing' ? `${frequency} Hz is playing` : toneState === 'paused' ? 'paused' : 'off'}
              </span>
            </div>

            <h3 className={styles.subTitle}>Ambient sound (generated)</h3>
            <div className={styles.soundGrid}>
              {AMBIENT_SOUNDS.map((s) => {
                const Icon = s.icon;
                const active = activeAmbient === s.id;
                return (
                  <button
                    type="button"
                    key={s.id}
                    className={`${styles.soundBtn} ${active ? styles.soundBtnActive : ''}`}
                    aria-pressed={active}
                    onClick={() => toggleAmbient(s.id)}
                    disabled={!hasAudio}
                  >
                    <Icon size={22} aria-hidden="true" />
                    <span className={styles.soundName}>{s.name}</span>
                    <span className={styles.soundDesc}>{active ? 'Playing — tap to stop' : s.desc}</span>
                  </button>
                );
              })}
            </div>

            <div className={styles.volumeRow}>
              <label className={styles.volumeLabel} htmlFor="wellness-volume">
                <Volume2 size={18} aria-hidden="true" /> Volume: {volume}%
              </label>
              <input
                id="wellness-volume"
                className={styles.volumeSlider}
                type="range"
                min="0"
                max="100"
                value={volume}
                onChange={(e) => changeVolume(Number(e.target.value))}
                aria-label="Tone and ambient volume"
              />
              <span className={styles.noteInline}>This slider controls both tone and ambient volume.</span>
            </div>
          </section>
        </div>

        <footer className={styles.footerNote}>
          Leaving this page stops the tone, ambient sound and voice automatically.
          The theme follows the whole app — switch dark/light on the dashboard and this page follows.
        </footer>
      </div>
    </div>
  );
};

export default CosmicFocus;
