// Sab-sahi round ke tests: live login check mein toote hisse +
// kami list ke code-fixable frontend hisse. Pure helpers asal mein
// chalte hain; page wiring source-assert se band hai (maujooda
// pattern, koi network/Firebase nahi).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { leaderboardStanding, isCurrentPlayer } from '../lib/uiLogic.js';
import { apiErrorMessage, isGenericHttpDetail } from '../lib/backendError.js';
import { adminAccessErrorMessage } from '../lib/adminPanel.js';
import { resolveCoinBalance, coinBalanceLabel } from '../lib/coins.js';
import {
  mergeNotificationItems, validNextCursor, notificationsUrl,
} from '../lib/notificationPage.js';
import {
  resultHistoryRow, mergeHistoryRows, historyDateLabel,
} from '../lib/resultsHistory.js';
import {
  buildSitemapXml, buildRobotsTxt, requestOrigin,
  PUBLIC_ROUTES, PROTECTED_ROUTES,
} from '../lib/seoRoutes.js';

const src = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

// ── 1. Leaderboard rank #3 par galat footer ─────────────────────
test('leaderboard: purana backend (isCurrentUser nahi, sirf uid) rank #3 pehchanta hai', () => {
  const players = [
    { rank: 1, uid: 'a', name: 'A' },
    { rank: 2, uid: 'b', name: 'B' },
    { rank: 3, uid: 'me', name: 'Main' },
    { rank: 4, uid: 'd', name: 'D' },
    { rank: 5, uid: 'e', name: 'E' },
  ];
  const standing = leaderboardStanding(players, 'me', 25);
  assert.equal(standing.inList, true);
  assert.equal(standing.rank, 3);
  assert.equal(isCurrentPlayer(players[2], 'me'), true);
  assert.equal(isCurrentPlayer(players[0], 'me'), false);
});

test('leaderboard: naya backend isCurrentUser bhi chalta hai', () => {
  const standing = leaderboardStanding(
    [{ rank: 1, isCurrentUser: false }, { rank: 2, isCurrentUser: true }],
    null, 25
  );
  assert.deepEqual(standing, { inList: true, rank: 2, message: null });
});

test('leaderboard: list chhoti ho toh "top 5" jhooth nahi, bhari ho toh top N', () => {
  const five = [1, 2, 3, 4, 5].map((rank) => ({ rank, uid: `u${rank}` }));
  assert.equal(
    leaderboardStanding(five, 'me', 25).message,
    'You are not on the leaderboard yet.'
  );
  const full = Array.from({ length: 25 }, (_, i) => ({ rank: i + 1, uid: `u${i}` }));
  assert.equal(
    leaderboardStanding(full, 'me', 25).message,
    'You are not in the top 25 yet.'
  );
  assert.equal(leaderboardStanding([], 'me', 25).message, null);
});

// ── 2. Store coins ek hi source ────────────────────────────────
test('coins: dashboard wala kram — newBalance jeet-ta hai, warna user doc', () => {
  assert.equal(resolveCoinBalance(10, { jeeCoins: 4 }), 10);
  assert.equal(resolveCoinBalance(null, { jeeCoins: 10 }), 10);
  assert.equal(resolveCoinBalance(undefined, { jeeCoins: 0 }), 0);
});

test('coins: balance na mile toh null (nakli 0 nahi) aur label imaandaar', () => {
  assert.equal(resolveCoinBalance(null, null), null);
  assert.equal(resolveCoinBalance(null, {}), null);
  assert.equal(resolveCoinBalance('10', { jeeCoins: 'x' }), null);
  assert.equal(coinBalanceLabel(10, 'ready'), '10 Coins');
  assert.equal(coinBalanceLabel(null, 'loading'), 'Loading coins…');
  assert.equal(coinBalanceLabel(null, 'error'), 'Coins unavailable');
});

test('store: catalog jeeCoins balance nahi hai, useCoins dashboard source hai', () => {
  const store = src('pages/store.js');
  assert.ok(store.includes('useCoins'));
  assert.ok(!store.includes('jeeCoins, items'));
  const hook = src('lib/useCoins.js');
  assert.ok(hook.includes('update-streak'));
  assert.ok(hook.includes("doc(db, 'users', uid)"));
});

// ── 4. Locked avatar / dead button feedback ────────────────────
test('store: locked/coming-soon/unlocked button disabled dead nahi, click feedback hai', () => {
  const store = src('pages/store.js');
  assert.ok(!store.includes('disabled={!canAfford'));
  assert.ok(store.includes('more coins needed') || store.includes('more to unlock'));
  assert.ok(store.includes('coming soon and cannot be bought yet'));
  assert.ok(store.includes('already unlocked'));
});

test('profile: locked avatar click par price + unlock ka rasta dikhta hai', () => {
  const profile = src('pages/profile.js');
  assert.ok(profile.includes('handleLockedAvatar'));
  assert.ok(profile.includes('JEE Coins in the rewards store'));
  assert.ok(profile.includes('Open rewards store'));
});

// ── 3+5. Imaandaar error, generic "Not Found" kabhi nahi ───────
test('backendError: generic HTTP detail par fallback, asal detail dikhta hai', () => {
  assert.equal(isGenericHttpDetail('Not Found'), true);
  assert.equal(isGenericHttpDetail('Not enough coins'), false);
  assert.equal(
    apiErrorMessage(
      { response: { status: 404, data: { detail: 'Not Found' } } },
      'Catalog could not load. Try again.'
    ),
    'Catalog could not load. Try again.'
  );
  assert.equal(
    apiErrorMessage(
      { response: { status: 400, data: { detail: 'Not enough coins' } } },
      'fallback'
    ),
    'Not enough coins'
  );
});

test('admin: 404 par access-check fail sandesh, sirf "Not Found" nahi', () => {
  const msg = adminAccessErrorMessage(
    { response: { status: 404, data: { detail: 'Not Found' } } }
  );
  assert.ok(msg.includes('Admin access check fail'));
  assert.ok(msg.includes('dobara try karo'));
  assert.ok(!msg.endsWith('Not Found'));
  const withDetail = adminAccessErrorMessage(
    { response: { status: 500, data: { detail: 'database unavailable' } } }
  );
  assert.ok(withDetail.includes('database unavailable'));
  const admin = src('pages/admin.js');
  assert.ok(admin.includes('adminAccessErrorMessage(err)'));
  assert.ok(admin.includes('Admin access nahi hai')); // asal 403 waisa hi
});

test('revision: mistake bank load fail par nakli khaali state nahi, retry hai', () => {
  const revision = src('pages/revision.js');
  assert.ok(revision.includes('it does not mean you have no mistakes waiting'));
  assert.ok(revision.includes('retryLoad'));
});

test('profile: load fail par default goal asal nahi dikhta, retry hai', () => {
  const profile = src('pages/profile.js');
  assert.ok(profile.includes('goalLoaded'));
  assert.ok(profile.includes('Could not load — use Try again below'));
  assert.ok(profile.includes('retryProfileLoad'));
});

// ── M-12 results history ───────────────────────────────────────
test('results history row: asal fields, gayab field par andaza nahi', () => {
  const row = resultHistoryRow('q1', {
    quizTitle: 'Physics mock', correctAnswers: 7, totalQuestions: 10,
    completedAt: '2026-12-20T10:00:00Z',
  });
  assert.equal(row.percent, 70);
  assert.ok(historyDateLabel(row.completedAt).includes('2026'));
  const bare = resultHistoryRow('q2', {});
  assert.equal(bare.percent, null);
  assert.equal(bare.completedAt, null);
  assert.equal(resultHistoryRow(null, {}), null);
  const merged = mergeHistoryRows([row], [row, bare]);
  assert.deepEqual(merged.map((r) => r.id), ['q1', 'q2']);
});

test('results page: paginated history list + imaandaar error hai', () => {
  const results = src('pages/results.js');
  assert.ok(results.includes('Your past results'));
  assert.ok(results.includes('startAfter'));
  assert.ok(results.includes('Load older results'));
  assert.ok(results.includes('result history could not load'));
});

// ── M-13 notifications load-more + bell ────────────────────────
test('notifications: cursor URL + merge dedupe + galat cursor band', () => {
  assert.equal(
    notificationsUrl('https://api.example.com/api/v1', null),
    'https://api.example.com/api/v1/users/notifications?limit=20'
  );
  assert.equal(
    notificationsUrl('https://api.example.com/api/v1', 123),
    'https://api.example.com/api/v1/users/notifications?limit=20&cursor=123'
  );
  assert.equal(validNextCursor(null), null);
  assert.equal(validNextCursor('123'), null);
  assert.equal(validNextCursor(123), 123);
  const merged = mergeNotificationItems(
    [{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'c' }]
  );
  assert.deepEqual(merged.map((n) => n.id), ['a', 'b', 'c']);
});

test('notifications UI: load-more button + dashboard bell, nav patti hati hui', () => {
  assert.ok(src('components/NotificationBell.js').includes('Load older notifications'));
  assert.ok(src('lib/useNotifications.js').includes('loadMore'));
  // Bell dashboard top bar mein hai; upar wali Dashboard/Practice/
  // Progress patti user ke kehne par hata di gayi hai.
  assert.ok(src('components/DashboardLayout.js').includes('NotificationBell'));
  assert.ok(!src('pages/_app.js').includes('AppNav'));
});

// ── M-11/M-10 profile naam, password, verification ─────────────
test('profile: displayName edit + re-auth password + resend verification', () => {
  const profile = src('pages/profile.js');
  assert.ok(profile.includes('updateProfile(user, { displayName: name })'));
  assert.ok(profile.includes('reauthenticateWithCredential'));
  assert.ok(profile.includes('updatePassword(user, newPassword)'));
  assert.ok(profile.includes('sendEmailVerification(user)'));
  assert.ok(profile.includes('Resend verification link'));
  assert.ok(profile.includes('Verification is optional'));
});

// ── M-16 landing + signup flash ────────────────────────────────
test('landing: logged-in Dashboard CTA, SDK sirf dynamic import', () => {
  const landing = src('pages/index.js');
  assert.ok(landing.includes('Go to dashboard'));
  assert.ok(landing.includes("import('../lib/firebaseAuth')"));
  assert.ok(!landing.includes("from '../lib/firebase'"));
  assert.ok(!landing.includes("from '../lib/firebaseAuth'"));
});

test('login: query ready hone tak "Welcome back" flash nahi', () => {
  const login = src('pages/login.js');
  assert.ok(login.includes('router.isReady'));
  assert.ok(login.includes('Your JEE Solver account'));
});

// ── L-4 sitemap/robots ─────────────────────────────────────────
test('sitemap: sirf public routes, protected ek bhi nahi', () => {
  const xml = buildSitemapXml('https://example.com');
  for (const route of PUBLIC_ROUTES) {
    assert.ok(xml.includes(`https://example.com${route.path}`), route.path);
  }
  for (const route of PROTECTED_ROUTES) {
    assert.ok(!xml.includes(`example.com${route}<`), route);
  }
});

test('robots: protected disallow + sitemap line; origin host se, galat host band', () => {
  const robots = buildRobotsTxt('https://example.com');
  assert.ok(robots.includes('Disallow: /dashboard'));
  assert.ok(robots.includes('Disallow: /admin'));
  assert.ok(robots.includes('Sitemap: https://example.com/sitemap.xml'));
  assert.equal(
    requestOrigin({ host: 'example.com', 'x-forwarded-proto': 'https' }),
    'https://example.com'
  );
  assert.equal(requestOrigin({ host: 'evil.com/path' }), null);
  assert.equal(requestOrigin({}), null);
});
