// Wellness premium redesign + asal awaaz pins.
// Tone/ambient generated (Web Audio), voice speechSynthesis,
// koi bahari MP3/freesound nahi, koi ilaaj wala daava nahi,
// theme main app wala (apna toggle/key nahi).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (rel) => readFileSync(join(root, rel), 'utf8');

const comp = () => src('components/cosmicfocus.js');
const css = () => src('styles/Wellness.module.css');

test('wellness: premium design + main theme follow, apna toggle nahi', () => {
  const c = comp();
  const s = css();
  for (const frag of [
    'var(--app-bg, #F6F8FC)',
    'var(--app-card, #FFFFFF)',
    '#0B2A5B',
    '#2563EB',
    '#0F766E',
    "html[data-premium-theme='dark']",
    '#0A1220',
    '#111C30',
    '#EAF0FA',
  ]) {
    assert.ok(s.includes(frag), frag);
  }
  assert.ok(c.includes("from '../styles/Wellness.module.css'"));
  // Apna alag theme toggle/key bilkul nahi.
  assert.ok(!c.includes('cosmic-focus-theme'));
  assert.ok(!c.includes('localStorage'));
  assert.ok(!/toggleTheme|isDarkMode/.test(c));
  // Mobile: 44px button + chhoti padding wala breakpoint.
  assert.match(s, /min-height: 44px/);
  assert.match(s, /@media \(max-width: 640px\)/);
  assert.match(s, /flex-wrap: wrap/);
  assert.match(s, /prefers-reduced-motion/);
});

test('wellness: frequency tone asal OscillatorNode se bajta hai', () => {
  const c = comp();
  for (const frag of [
    'AudioContext',
    'webkitAudioContext',
    'new OscillatorNode(ctx',
    "type: 'sine'",
    'createGain',
    'osc.start()',
    'osc.stop(',
    'setTargetAtTime',
  ]) {
    assert.ok(c.includes(frag), frag);
  }
  // Frequency list poori.
  assert.ok(c.includes('[174, 285, 396, 432, 528, 639]'));
  for (const hz of [174, 285, 396, 432, 528, 639]) {
    assert.ok(c.includes(String(hz)), `${hz} Hz`);
  }
  // Play/pause/stop teeno hain.
  for (const frag of ['playTone', 'pauseTone', 'stopTone', 'Resume tone', 'Pause tone', 'Stop tone']) {
    assert.ok(c.includes(frag), frag);
  }
  // Imaandaar label, ilaaj wala daava nahi.
  assert.ok(c.includes('focus tone'));
  assert.ok(!/heal|cure|detox|dna repair|chakra/i.test(c));
});

test('wellness: koi bahari MP3 / freesound URL nahi', () => {
  const c = comp();
  const page = src('pages/wellness.js');
  for (const bad of ['freesound', '.mp3', 'SOUND_URLS', 'new Audio(']) {
    assert.ok(!c.includes(bad), bad);
    assert.ok(!page.includes(bad), bad);
  }
  assert.ok(!/https?:\/\//.test(c), 'component mein bahari URL nahi');
});

test('wellness: ambient generated filtered noise hai', () => {
  const c = comp();
  for (const frag of [
    'createBuffer',
    'new AudioBufferSourceNode(ctx',
    'new BiquadFilterNode(ctx',
    "'rain'",
    "'waves'",
    "'forest'",
    'source.stop(',
    'toggleAmbient',
  ]) {
    assert.ok(c.includes(frag), frag);
  }
  // Volume slider master gain se juda hai (tone + ambient dono).
  assert.ok(c.includes('masterGainRef'));
  assert.ok(c.includes('wellness-volume'));
  assert.ok(c.includes('changeVolume'));
});

test('wellness: voice speechSynthesis se, band par cancel', () => {
  const c = comp();
  for (const frag of [
    'speechSynthesis',
    'SpeechSynthesisUtterance',
    'speechSynthesis.cancel()',
    'speechSynthesis.speak(',
    'Breathe in',
    'Breathe out',
    'Focus session started',
    'Session complete',
    'toggleVoice',
    'aria-pressed={voiceOn}',
  ]) {
    assert.ok(c.includes(frag), frag);
  }
  // Support na ho toh imaandaar message.
  assert.ok(c.includes('voice (speech) support nahi hai'));
});

test('wellness: timer presets + breathing 4-4 cycle count', () => {
  const c = comp();
  assert.ok(c.includes('[15, 25, 45, 60]'));
  for (const frag of ['startTimer', 'pauseTimer', 'resetTimer', 'breathCycles', '4000']) {
    assert.ok(c.includes(frag), frag);
  }
});

test('wellness: page chhodne par cleanup (osc band, ctx close, voice cancel)', () => {
  const c = comp();
  for (const frag of [
    'teardownAudio',
    "addEventListener('pagehide'",
    'ctx.close()',
    'cancelVoice',
    'export default CosmicFocus',
  ]) {
    assert.ok(c.includes(frag), frag);
  }
  // Unmount cleanup return hai.
  assert.match(c, /return \(\) => \{\s*window\.removeEventListener\('pagehide'/);
});
