// DB-01 reconcile: userBookmarks canonical shape backend wala
// details object {questionId, question, options, correctAnswer,
// hint, explanation, subject, topic, bookmarkedAtEpoch} hai
// (minimal {questionId, bookmarkedAtEpoch} jab details na hon),
// remove = key delete. Reader dual-shape hai (canonical object /
// legacy object / true / false) aur legacy doc ek write mein
// canonical banta hai. Pure lib tests, koi network/Firebase
// nahi; source pins writer ka shape pakadte hain taaki
// {key: true}/false dobara server doc mein na jaayein.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  BOOKMARK_DOC_BUDGET_BYTES,
  BOOKMARK_LIMIT,
  bookmarkKeyForQuestion,
  bookmarksToArray,
  buildBookmarkValue,
  canonicalBookmarkDoc,
  hasLegacyBookmarkShape,
  isBookmarkedValue,
  isCanonicalBookmarkValue,
  legacyBookmarkDetails,
  loadBookmarkDetails,
  mergeBookmarkDetails,
  normalizeBookmarkFlags,
} from '../lib/bookmarks.js';
import {
  buildMistakePayload,
  dedupeMistakes,
  mistakeDocId,
  mistakeReviewReset,
} from '../lib/mistakeBank.js';
import {
  isRevisionProgressDoc,
  isTopicAggregateDoc,
  REVISION_PROGRESS_KIND,
} from '../lib/userProgress.js';

const NOW_EPOCH = 1766668800; // 2025-12-25T08:00:00Z

const legacyDoc = {
  q1: {
    question: 'Legacy sawal?',
    options: ['a', 'b', 'c', 'd'],
    correctAnswer: 'a',
    hint: 'h',
    explanation: 'e',
    subject: 'Physics',
    topic: 'Optics',
    bookmarkedAt: '2026-12-01T00:00:00.000Z',
  },
  q2: true,
  q3: false,
};

const canonicalValue = {
  questionId: 'q1',
  question: 'Canonical sawal?',
  options: ['a', 'b'],
  correctAnswer: 'a',
  hint: 'h',
  explanation: 'e',
  subject: 'Physics',
  topic: 'Optics',
  bookmarkedAtEpoch: NOW_EPOCH,
};

test('bookmarks: teeno shape ki pehchan (object/true = hai, false = nahi)', () => {
  assert.equal(isBookmarkedValue(true), true);
  assert.equal(isBookmarkedValue({ question: 'x' }), true);
  assert.equal(isBookmarkedValue(canonicalValue), true);
  assert.equal(isBookmarkedValue(false), false);
  assert.equal(isBookmarkedValue(null), false);
  assert.equal(isBookmarkedValue('yes'), false);
  assert.deepEqual(normalizeBookmarkFlags(legacyDoc), { q1: true, q2: true });
  assert.deepEqual(normalizeBookmarkFlags(null), {});
});

test('bookmarks: canonical pehchan — object shape hi canonical, true/false/legacy nahi', () => {
  assert.equal(isCanonicalBookmarkValue(canonicalValue, 'q1'), true);
  // Minimal object (details unknown) bhi canonical hai.
  assert.equal(
    isCanonicalBookmarkValue({ questionId: 'q9', bookmarkedAtEpoch: NOW_EPOCH }, 'q9'),
    true
  );
  // Backend null detail fields likh sakta hai.
  assert.equal(
    isCanonicalBookmarkValue(
      { questionId: 'q9', question: 'S?', hint: null, bookmarkedAtEpoch: NOW_EPOCH },
      'q9'
    ),
    true
  );
  assert.equal(isCanonicalBookmarkValue(true, 'q1'), false);
  assert.equal(isCanonicalBookmarkValue(false, 'q1'), false);
  assert.equal(isCanonicalBookmarkValue(legacyDoc.q1, 'q1'), false);
  // questionId key se na mile / ajnabi field / epoch galat = legacy.
  assert.equal(isCanonicalBookmarkValue(canonicalValue, 'q2'), false);
  assert.equal(
    isCanonicalBookmarkValue({ ...canonicalValue, bookmarkedAt: '2026-12-01' }, 'q1'),
    false
  );
  assert.equal(
    isCanonicalBookmarkValue({ ...canonicalValue, bookmarkedAtEpoch: 'kal' }, 'q1'),
    false
  );

  assert.equal(hasLegacyBookmarkShape({ q1: canonicalValue }), false);
  assert.equal(hasLegacyBookmarkShape({ q1: true }), true);
  assert.equal(hasLegacyBookmarkShape(legacyDoc), true);
  assert.equal(hasLegacyBookmarkShape({}), false);
  assert.equal(hasLegacyBookmarkShape(null), false);
});

test('bookmarks: buildBookmarkValue — details object, minimal, text-key, caps', () => {
  const full = buildBookmarkValue('q1', {
    question: 'Sawal?',
    options: ['a', 'b'],
    correctAnswer: 'a',
    hint: 'h'.repeat(900),
    explanation: 'e'.repeat(5000),
    subject: 'Maths',
    topic: 'Algebra',
    bookmarkedAt: '2026-12-01T00:00:00.000Z',
  }, NOW_EPOCH);
  assert.deepEqual(Object.keys(full).sort(), [
    'bookmarkedAtEpoch', 'correctAnswer', 'explanation', 'hint',
    'options', 'question', 'questionId', 'subject', 'topic',
  ].sort());
  assert.equal(full.questionId, 'q1');
  assert.equal(full.question, 'Sawal?');
  // Backend caps: hint 500, explanation 2000.
  assert.equal(full.hint.length, 500);
  assert.equal(full.explanation.length, 2000);
  // Legacy bookmarkedAt se epoch bacha.
  assert.equal(full.bookmarkedAtEpoch, Date.parse('2026-12-01T00:00:00.000Z') / 1000);

  // Details nahi: minimal object, ab ka epoch.
  assert.deepEqual(buildBookmarkValue('q9', null, NOW_EPOCH), {
    questionId: 'q9',
    bookmarkedAtEpoch: NOW_EPOCH,
  });
  // Minimal canonical object ka purana epoch bacha rehta hai.
  assert.deepEqual(
    buildBookmarkValue('q9', { bookmarkedAtEpoch: NOW_EPOCH - 100 }, NOW_EPOCH),
    { questionId: 'q9', bookmarkedAtEpoch: NOW_EPOCH - 100 }
  );
  // Text-key: key hi question ban jaata hai.
  const textKey = buildBookmarkValue('What is 2 + 2?', null, NOW_EPOCH);
  assert.equal(textKey.question, 'What is 2 + 2?');
  assert.equal(textKey.questionId, 'What is 2 + 2?');
});

test('bookmarks: dual-shape reader — object details, true placeholder/cache, false absent', () => {
  const list = bookmarksToArray(legacyDoc, {
    q2: { question: 'Cached sawal?', correctAnswer: 'b', subject: 'Maths', topic: 'Algebra' },
  });
  assert.equal(list.length, 2);
  const [first, second] = list;
  assert.equal(first.id, 'q1');
  assert.equal(first.question, 'Legacy sawal?');
  assert.equal(first.hasDetails, true);
  assert.equal(
    first.bookmarkedAtEpoch,
    Date.parse('2026-12-01T00:00:00.000Z') / 1000
  );
  assert.equal(second.id, 'q2');
  assert.equal(second.question, 'Cached sawal?');
  assert.equal(second.hasDetails, true);

  // Canonical object apne details khud deta hai, cache ki zaroorat nahi.
  const canonical = bookmarksToArray({ q1: canonicalValue });
  assert.equal(canonical[0].question, 'Canonical sawal?');
  assert.equal(canonical[0].hasDetails, true);
  assert.equal(canonical[0].bookmarkedAtEpoch, NOW_EPOCH);
  assert.equal(
    canonical[0].bookmarkedAt,
    new Date(NOW_EPOCH * 1000).toISOString()
  );

  // Minimal object bina cache: imaandaar placeholder.
  const minimal = bookmarksToArray({
    q9: { questionId: 'q9', bookmarkedAtEpoch: NOW_EPOCH },
  });
  assert.equal(minimal[0].hasDetails, false);
  assert.equal(minimal[0].bookmarkedAtEpoch, NOW_EPOCH);

  const noCache = bookmarksToArray({ q2: true, q3: false });
  assert.equal(noCache.length, 1);
  assert.equal(noCache[0].hasDetails, false);
  assert.equal(noCache[0].question, '');

  // Purana text-key bookmark: key hi sawal hai.
  const textKey = bookmarksToArray({ 'What is 2 + 2?': true });
  assert.equal(textKey[0].question, 'What is 2 + 2?');
  assert.equal(textKey[0].hasDetails, true);
  assert.deepEqual(bookmarksToArray(null), []);
});

test('bookmarks: legacy doc ek write mein canonical object shape (cache se bhar kar)', () => {
  const cache = {
    q2: {
      question: 'Cached sawal?',
      options: ['x', 'y'],
      correctAnswer: 'x',
      subject: 'Maths',
      topic: 'Algebra',
      bookmarkedAt: '2026-12-02T00:00:00.000Z',
    },
    q9: { question: 'Naya sawal?', correctAnswer: 'n', subject: 'Physics', topic: 'Heat' },
  };
  const added = canonicalBookmarkDoc(legacyDoc, 'q9', true, cache, NOW_EPOCH);
  assert.equal(added.overLimit, false);
  assert.deepEqual(Object.keys(added.doc).sort(), ['q1', 'q2', 'q9']);
  // Har value canonical object hai — true/false kahin nahi.
  for (const [key, value] of Object.entries(added.doc)) {
    assert.equal(isCanonicalBookmarkValue(value, key), true, key);
  }
  assert.equal(hasLegacyBookmarkShape(added.doc), false);
  // Legacy object ke details + asal epoch bache.
  assert.equal(added.doc.q1.question, 'Legacy sawal?');
  assert.equal(
    added.doc.q1.bookmarkedAtEpoch,
    Date.parse('2026-12-01T00:00:00.000Z') / 1000
  );
  // `true` wala cache se bhara.
  assert.equal(added.doc.q2.question, 'Cached sawal?');
  assert.equal(added.doc.q2.correctAnswer, 'x');
  // Naya bookmark details ke saath.
  assert.equal(added.doc.q9.question, 'Naya sawal?');
  assert.equal(added.doc.q9.bookmarkedAtEpoch, NOW_EPOCH);

  // Cache na mile toh `true` minimal object banta hai, gayab nahi.
  const noCache = canonicalBookmarkDoc(legacyDoc, 'q1', false, {}, NOW_EPOCH);
  assert.deepEqual(Object.keys(noCache.doc), ['q2']);
  assert.deepEqual(noCache.doc.q2, {
    questionId: 'q2',
    bookmarkedAtEpoch: NOW_EPOCH,
  });

  // Remove par key gayab, baaki canonical.
  const removed = canonicalBookmarkDoc(
    { q1: canonicalValue, q2: true }, 'q1', false, cache, NOW_EPOCH
  );
  assert.deepEqual(Object.keys(removed.doc), ['q2']);
  assert.equal(removed.doc.q2.question, 'Cached sawal?');

  // Existing bookmark dobara add, naye details nahi: downgrade nahi.
  const readded = canonicalBookmarkDoc(
    { q1: canonicalValue }, 'q1', true, {}, NOW_EPOCH + 999
  );
  assert.equal(readded.doc.q1.question, 'Canonical sawal?');
  assert.equal(readded.doc.q1.bookmarkedAtEpoch, NOW_EPOCH);

  // Minimal object cache se bharta hai, asal epoch bacha kar
  // (migration kisi aur key ke toggle par trigger hua hai).
  const filled = canonicalBookmarkDoc(
    {
      q2: { questionId: 'q2', bookmarkedAtEpoch: NOW_EPOCH - 500 },
      q3: false,
    },
    'q3', false, cache, NOW_EPOCH
  );
  assert.equal(filled.doc.q2.question, 'Cached sawal?');
  assert.equal(filled.doc.q2.bookmarkedAtEpoch, NOW_EPOCH - 500);
});

test('bookmarks: limit 500 keys pakki, legacy false limit nahi khaata', () => {
  const full = {};
  for (let i = 0; i < BOOKMARK_LIMIT; i += 1) {
    full[`q${i}`] = { questionId: `q${i}`, bookmarkedAtEpoch: NOW_EPOCH };
  }
  assert.equal(canonicalBookmarkDoc(full, 'naya', true, {}, NOW_EPOCH).overLimit, true);
  assert.equal(canonicalBookmarkDoc(full, 'naya', true, {}, NOW_EPOCH).doc, null);
  // Limit par bhi existing bookmark dobara add / remove chale.
  assert.equal(canonicalBookmarkDoc(full, 'q0', true, {}, NOW_EPOCH).overLimit, false);
  assert.equal(canonicalBookmarkDoc(full, 'q0', false, {}, NOW_EPOCH).overLimit, false);
  // Legacy false keys limit nahi khaate.
  const withFalse = { ...full, purana: false };
  delete withFalse.q0;
  assert.equal(
    canonicalBookmarkDoc(withFalse, 'naya', true, {}, NOW_EPOCH).overLimit,
    false
  );
});

test('bookmarks: bada doc budget mein fit — explanation/hint kat-te hain, sawal nahi', () => {
  const big = {};
  for (let i = 0; i < 300; i += 1) {
    big[`q${i}`] = {
      questionId: `q${i}`,
      question: 's'.repeat(500),
      options: ['a', 'b', 'c', 'd'],
      correctAnswer: 'a',
      hint: 'h'.repeat(500),
      explanation: 'e'.repeat(2000),
      subject: 'Physics',
      topic: 'Optics',
      bookmarkedAtEpoch: NOW_EPOCH,
    };
  }
  const { doc } = canonicalBookmarkDoc(big, 'q0', false, {}, NOW_EPOCH);
  assert.equal(Object.keys(doc).length, 299);
  const bytes = new TextEncoder().encode(JSON.stringify(doc)).length;
  assert.ok(bytes <= BOOKMARK_DOC_BUDGET_BYTES, `${bytes} <= ${BOOKMARK_DOC_BUDGET_BYTES}`);
  assert.equal(doc.q1.question.length, 500);
  assert.equal(doc.q1.correctAnswer, 'a');
});

test('bookmarks: object details migration se pehle nikal aate hain, bounded', () => {
  const details = legacyBookmarkDetails(legacyDoc);
  assert.deepEqual(Object.keys(details), ['q1']);
  assert.equal(details.q1.correctAnswer, 'a');
  const canonical = legacyBookmarkDetails({ q1: canonicalValue, q2: true });
  assert.deepEqual(Object.keys(canonical), ['q1']);
  assert.equal(canonical.q1.bookmarkedAtEpoch, NOW_EPOCH);
  const long = legacyBookmarkDetails({
    q1: { question: 'x'.repeat(9000), explanation: 'y'.repeat(20000), options: Array(20).fill('z'.repeat(2000)) },
  });
  assert.equal(long.q1.question.length, 5000);
  assert.equal(long.q1.explanation.length, 10000);
  assert.equal(long.q1.options.length, 10);
  assert.equal(long.q1.options[0].length, 1000);
});

test('bookmarks: key — asal id wahi, temp_ id par sawal text', () => {
  assert.equal(bookmarkKeyForQuestion({ id: 'q_abc-1', question: 'S?' }), 'q_abc-1');
  assert.equal(bookmarkKeyForQuestion({ id: 42, question: 'S?' }), '42');
  assert.equal(bookmarkKeyForQuestion({ id: 'temp_123_0', question: 'Sawal text?' }), 'Sawal text?');
  assert.equal(bookmarkKeyForQuestion({ question: 'Sirf text?' }), 'Sirf text?');
  const longText = 'x'.repeat(2000);
  assert.equal(bookmarkKeyForQuestion({ id: 'temp_1', question: longText }), 'temp_1');
});

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    map,
  };
}

test('bookmarks: details cache UID-bound hai, shared device par leak nahi', () => {
  const storage = fakeStorage();
  mergeBookmarkDetails(storage, 'uid-a', { q1: { question: 'A ka sawal?', correctAnswer: 'a' } });
  assert.equal(loadBookmarkDetails(storage, 'uid-a').q1.question, 'A ka sawal?');
  // Doosra user: copy dikhe bhi nahi, saaf bhi ho jaaye.
  assert.deepEqual(loadBookmarkDetails(storage, 'uid-b'), {});
  assert.deepEqual(loadBookmarkDetails(storage, 'uid-a'), {});

  mergeBookmarkDetails(storage, 'uid-a', { q1: { question: 'S?' }, q2: { question: 'T?' } });
  const afterRemove = mergeBookmarkDetails(storage, 'uid-a', {}, ['q1']);
  assert.deepEqual(Object.keys(afterRemove), ['q2']);
  assert.deepEqual(loadBookmarkDetails(null, 'uid-a'), {});
});

test('bookmarks: writer source pin — quiz/revision object shape hi likhte hain', () => {
  const quiz = readFileSync(new URL('../pages/quiz.js', import.meta.url), 'utf8');
  assert.ok(quiz.includes('canonicalBookmarkDoc'), 'quiz canonical doc banata hai');
  assert.ok(quiz.includes('deleteField()'), 'remove par field delete');
  assert.ok(!quiz.includes('[key]: false'), 'false marker dobara nahi');
  // Server write details object / deleteField hai; {key: true}
  // wala purana frontend shape kahin nahi bacha.
  assert.ok(
    quiz.includes('[key]: bookmarked ? buildBookmarkValue(key, details) : deleteField()'),
    'canonical object server write'
  );
  assert.ok(!quiz.includes('bookmarked ? true : deleteField()'), 'true shape gaya');
  assert.ok(quiz.includes('loadBookmarkDetails'), 'migration cache se bharta hai');
  const revision = readFileSync(new URL('../pages/revision.js', import.meta.url), 'utf8');
  assert.ok(revision.includes('readBookmarks'), 'revision dual-shape reader use karta hai');
  assert.ok(revision.includes('hasLegacyBookmarkShape'), 'revision remove legacy-safe hai');
  assert.ok(
    revision.includes('canonicalBookmarkDoc(currentData, questionId, false, detailsById)'),
    'revision remove migration cache ke saath'
  );
});

test('mistakeBank: deterministic id sirf stable question id par (DB-04)', () => {
  assert.equal(mistakeDocId('uid1', 'q_abc'), 'uid1_q_abc');
  assert.equal(mistakeDocId('uid1', 'temp_123_0'), null);
  assert.equal(mistakeDocId('uid1', 'Sawal text?'), null);
  assert.equal(mistakeDocId('', 'q_abc'), null);
});

test('mistakeBank: payload mein questionId field, rules caps ke andar (DB-04/DB-08)', () => {
  const payload = buildMistakePayload({
    userId: 'uid1',
    questionId: 'q_abc-1',
    question: 'x'.repeat(9000),
    options: Array(20).fill('y'.repeat(2000)),
    correctAnswer: 'a'.repeat(3000),
    userAnswer: 'b'.repeat(3000),
    explanation: 'e'.repeat(20000),
    subject: 'Physics',
    topic: 't'.repeat(300),
    addedAt: 'ts',
    reviewDates: ['2026-12-28', '2027-01-01', '2027-01-08'],
  });
  assert.equal(payload.questionId, 'q_abc-1');
  assert.equal(payload.question.length, 5000);
  assert.equal(payload.options.length, 10);
  assert.equal(payload.options[0].length, 1000);
  assert.equal(payload.correctAnswer.length, 2000);
  assert.equal(payload.explanation.length, 10000);
  assert.equal(payload.topic.length, 100);
  assert.equal(payload.reviewCount, 0);
  assert.equal(payload.mastered, false);
  assert.deepEqual(
    Object.keys(payload).sort(),
    ['addedAt', 'correctAnswer', 'explanation', 'mastered', 'nextReviewDate',
      'options', 'question', 'questionId', 'reviewCount', 'reviewSchedule',
      'subject', 'topic', 'userAnswer', 'userId'].sort()
  );

  // temp_/text/gayab id par field nahi jaata (rules pattern se
  // deny hota, aur temp id jhootha dedupe key hai).
  for (const badId of ['temp_123_0', 'Sawal text?', '', undefined, 42]) {
    const p = buildMistakePayload({
      userId: 'uid1', questionId: badId, question: 'S?', addedAt: 'ts',
      reviewDates: ['2026-12-28'],
    });
    assert.ok(!('questionId' in p), String(badId));
  }
});

test('mistakeBank: quiz questionId bhejta hai, revision orderBy nextReviewDate', () => {
  const quiz = readFileSync(new URL('../pages/quiz.js', import.meta.url), 'utf8');
  assert.ok(quiz.includes('questionId: question.id'), 'quiz payload mein questionId');
  const revision = readFileSync(new URL('../pages/revision.js', import.meta.url), 'utf8');
  assert.ok(
    revision.includes("orderBy('nextReviewDate', 'asc')"),
    'revision query server-side due order (index declared hai)'
  );
});

test('mistakeBank: reset sirf rules-allowed update fields, dedupe sabse due wala (DB-04)', () => {
  assert.deepEqual(mistakeReviewReset(['2026-12-28']), {
    reviewCount: 0,
    mastered: false,
    nextReviewDate: '2026-12-28',
  });
  const deduped = dedupeMistakes([
    { id: 'a', question: 'S?', correctAnswer: 'x', nextReviewDate: '2027-01-08' },
    { id: 'b', question: 'S?', correctAnswer: 'x', nextReviewDate: '2026-12-28' },
    { id: 'c', question: 'T?', correctAnswer: 'y', nextReviewDate: '2026-12-28' },
  ]);
  assert.deepEqual(deduped.map((m) => m.id).sort(), ['b', 'c']);
  assert.deepEqual(dedupeMistakes(null), []);
});

test('userProgress: kind discriminator pehle, legacy id-pattern fallback (DB-05)', () => {
  assert.equal(REVISION_PROGRESS_KIND, 'revision');
  assert.equal(isRevisionProgressDoc('uid1_revision_q1', 'uid1'), true);
  assert.equal(isRevisionProgressDoc('uid1_Physics_Optics', 'uid1'), false);
  // kind stamp id pattern par jeetta hai, dono disha mein.
  assert.equal(
    isRevisionProgressDoc('uid1_Physics_Optics', 'uid1', { kind: 'revision' }),
    true
  );
  assert.equal(
    isRevisionProgressDoc('uid1_revision_q1', 'uid1', { kind: 'topic_aggregate' }),
    false
  );

  const revisionDoc = { subject: 'Physics', topic: 'Optics', totalAttempts: 0, correctAttempts: 0 };
  assert.equal(isTopicAggregateDoc('uid1_revision_q1', revisionDoc, 'uid1'), false);
  assert.equal(isTopicAggregateDoc('uid1_Physics_Optics', revisionDoc, 'uid1'), false);
  assert.equal(
    isTopicAggregateDoc('uid1_Physics_Optics', { totalAttempts: 5, correctAttempts: 2 }, 'uid1'),
    true
  );
  // kind='revision' wala doc attempts ke saath bhi aggregate nahi.
  assert.equal(
    isTopicAggregateDoc(
      'uid1_Physics_Optics',
      { kind: 'revision', totalAttempts: 5, correctAttempts: 2 },
      'uid1'
    ),
    false
  );
  assert.equal(
    isTopicAggregateDoc(
      'uid1_Physics_Optics',
      { kind: 'topic_aggregate', totalAttempts: 5, correctAttempts: 2 },
      'uid1'
    ),
    true
  );
  assert.equal(isTopicAggregateDoc('uid1_Physics_Optics', null, 'uid1'), false);
});

test('userProgress: revision ke teeno writes kind stamp karte hain', () => {
  const revision = readFileSync(new URL('../pages/revision.js', import.meta.url), 'utf8');
  const stamps = revision.match(/kind: REVISION_PROGRESS_KIND/g) || [];
  // trackRevisionAttempt update + create, removeBookmark,
  // markAsMastered = 4 stamp sites.
  assert.equal(stamps.length, 4);
});

test('revision live bug: mistakeBank index na ho toh fallback query', () => {
  const revision = readFileSync(new URL('../pages/revision.js', import.meta.url), 'utf8');
  assert.ok(revision.includes("indexError?.code !== 'failed-precondition'"), 'sirf index-missing par fallback');
  assert.ok((revision.match(/collection\(db, 'mistakeBank'\)/g) || []).length >= 2, 'ordered + unordered dono query');
});
