import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('progress: subject data gate attempts par hai, 0% accuracy par bhi chart', () => {
  const progress = src('pages/progress.js');
  assert.ok(progress.includes('attempts: subjectStats.Physics.total'));
  assert.ok(progress.includes('subjectPerformance.some(subject => (subject.attempts || 0) > 0)'));
  assert.ok(!progress.includes('subjectPerformance.some(subject => subject.accuracy > 0)'));
});

test('revision weak areas: sirf 70% se neeche wale subject', () => {
  const revision = src('pages/revision.js');
  assert.ok(revision.includes('Weak subjects (below 70%)'));
  assert.ok(revision.includes('weakSubjects.filter(s => s.strength < 70).map'));
  assert.ok(revision.includes('No weak subjects right now'));
});

test('profile: load ke dauraan galti wala message nahi, loading dikhta hai', () => {
  const profile = src('pages/profile.js');
  assert.ok(profile.includes('const [profileLoading, setProfileLoading] = useState(true)'));
  assert.ok(profile.includes("profileLoading ? 'Loading…' : goalLoaded"));
  assert.ok(profile.includes('!profileLoading && profileLoadError'));
  assert.ok(profile.includes('setProfileLoading(false)'));
});
