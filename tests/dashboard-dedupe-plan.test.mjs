// Dashboard dedupe + study plan round:
// ek feature ek entry, har metric ek jagah, roz ka plan asal data se.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (rel) => readFileSync(join(root, rel), 'utf8');
const layout = src('components/DashboardLayout.js');
const css = src('styles/Dashboard.module.css');
const page = src('pages/dashboard.js');

test('photo doubt: sirf Photo AI Hub card, /solve aur /examiner route zinda', () => {
  assert.ok(layout.includes("path: 'photo-ai'"));
  assert.ok(!layout.includes("path: 'solve'"), 'solve card gaya');
  assert.ok(!layout.includes("path: 'examiner'"), 'examiner card gaya');
  assert.ok(!layout.includes('Photo Doubt Solver'));
  assert.ok(!layout.includes('AI Examiner'));
  // Route files salamat — purane link/bookmark nahi toote.
  assert.ok(existsSync(join(root, 'pages/solve.js')));
  assert.ok(existsSync(join(root, 'pages/examiner.js')));
  assert.ok(existsSync(join(root, 'pages/photo-ai.js')));
});

test('sidebar proper: MENU + WORKSPACE asal routes, header button/promo gaya', () => {
  // User ne 2026-12-31 ko sidebar proper manga: WORKSPACE
  // section asal feature routes ke saath wapas aaya.
  assert.ok(layout.includes('WORKSPACE'));
  assert.ok(layout.includes('WORKSPACE_ITEMS'));
  for (const href of ['/photo-ai', '/mock-test', '/questions', '/battle', '/leaderboard', '/store', '/wellness']) {
    assert.ok(layout.includes(`href: '${href}'`), href);
  }
  assert.ok(!layout.includes('headerActions'));
  assert.ok(!layout.includes('sidePromo'));
  assert.ok(!layout.includes('Practice now\n'));
  // Feature card ab bhi hain — pahunch bani hai.
  for (const path of ['practice', 'progress', 'mock-test', 'store']) {
    assert.ok(layout.includes(`path: '${path}'`), path);
  }
});

test('har metric ek jagah: coins/streak/accuracy/daily goal', () => {
  // Coins sirf stat card — topbar pill gaya.
  assert.ok(!layout.includes('coinPill'));
  assert.ok(layout.includes("title: 'JEE Coins'"));
  // Streak sirf stat card.
  assert.equal(layout.split("title: 'Day streak'").length - 1, 1);
  // Accuracy sirf stat card — donut daily goal ka hai.
  assert.ok(layout.includes("title: 'Accuracy'"));
  assert.ok(layout.includes('function DailyGoalDonut'));
  assert.ok(!layout.includes('Your accuracy'));
  assert.ok(!layout.includes('overall accuracy'));
  // Daily goal ke number sirf donut mein: plan goal se aakaar
  // leta hai par done/remaining wahan nahi dikhata.
  const plan = layout.slice(layout.indexOf('function StudyPlan'), layout.indexOf('function DailyGoalDonut'));
  assert.ok(!plan.includes('dailyGoal.done'));
  assert.ok(!plan.includes('dailyGoal.remaining'));
  assert.ok(!layout.includes('Today’s tasks'));
});

test('activity: do chart ki jagah ek card, toggle ke saath', () => {
  assert.ok(layout.includes('function StudyActivity'));
  assert.ok(!layout.includes('function StudyOverview'));
  assert.ok(!layout.includes('function WeeklyActivity'));
  assert.ok(layout.includes('Last 7 days') && layout.includes('Last 4 weeks'));
  assert.ok(layout.includes('aria-pressed'));
});

test('study plan: weak pehle, bache chapter baad mein, imaandaar empty', () => {
  assert.ok(layout.includes('Today’s study plan'));
  assert.ok(layout.includes('function buildStudyPlan'));
  assert.ok(layout.includes("'Weak area'"));
  assert.ok(layout.includes("'New chapter'"));
  assert.ok(layout.includes('Not attempted yet'));
  // Data na ho toh nakli plan nahi — pehla kadam assessment.
  assert.ok(layout.includes('We do not have enough of your data yet'));
  assert.ok(layout.includes('Take the diagnostic assessment'));
  // Sab chapter attempt + koi weak nahi: imaandaar sandesh.
  assert.ok(layout.includes('You have attempted every chapter'));
  // Plan ke kadam asal practice par jaate hain (subject deep link).
  assert.ok(layout.includes('practice?subject='));
  // Page asal data deta hai: syllabus topics API + attempted aggregates.
  assert.ok(page.includes('/questions/topics?subject='));
  assert.ok(page.includes('remainingChapters'));
  assert.ok(page.includes('attemptedTopics'));
  // Ek subject fail ho toh list unknown (null), aadha hisaab nahi.
  assert.ok(page.includes('Promise.allSettled'));
});

test('premium saaf design: gradient/emoji sajawat nahi', () => {
  // Chart ki hairline gridline chhod kar koi gradient nahi.
  const gradients = css.match(/linear-gradient\([^)]*\)/g) || [];
  assert.ok(gradients.every((g) => g.includes('to top, transparent')), gradients.join(' | '));
  assert.ok(!css.includes('radial-gradient'));
  // Card/badge/title mein emoji nahi.
  assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(layout), 'layout mein emoji bacha');
  // Mare hue class CSS mein nahi bache.
  for (const dead of ['.sidePromo', '.coinPill', '.statNavy', '.headerActions', '.canvas']) {
    assert.ok(!css.includes(dead), dead);
  }
});
