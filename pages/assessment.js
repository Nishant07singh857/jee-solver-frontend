import React, { useCallback, useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { apiGet, apiPost } from '../lib/apiAuth';
import { API_BASE_URL } from '../lib/config';
import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import {
  saveAttempt, loadAttempt, clearAttempt, ASSESSMENT_ATTEMPT_KEY,
} from '../lib/attemptStorage';
import { getCurrentUid } from '../lib/sessionCleanup';
import { apiErrorMessage } from '../lib/backendError';
import { toast } from '../lib/toast';
import PageHeader from '../components/PageHeader';
import StepwiseExplanation from '../components/StepwiseExplanation';

// P3: assessment asal hai, bank ke balanced sample par server-scored.
// Contract (backend assessment.py se field-by-field milaya gaya,
// P3 final integration):
//   POST /users/assessment/start {}
//     -> { success, diagnostic, coinsAwarded:0, attemptId, resumed,
//          total, maxScore, marksCorrect, marksIncorrect,
//          durationSeconds, startedAtEpoch, expiresAtEpoch,
//          subjects:[{subject,total}],
//          questions:[{id,subject,topic,question,options}] }  // key NAHI
//        Unexpired in-progress attempt resume hota hai (resumed:true).
//   POST /users/assessment/submit { attemptId, answers:[{questionId, selectedIndex|null}] }
//     -> { success, diagnostic, coinsAwarded:0, attemptId,
//          alreadySubmitted, total, correct, incorrect, unattempted,
//          score, maxScore, accuracy,
//          subjectBreakdown:[{subject,total,correct,incorrect,
//            unattempted,score,maxScore,accuracy}],
//          weakTopics:[{subject,topic,incorrect,unattempted}],
//          results:[{questionId,subject,topic,selectedIndex,
//            correctIndex,correctAnswer,isCorrect,hint,explanation}],
//          submittedAtEpoch }
//        correctIndex start wale (shuffled) options[] ka index hai;
//        correctAnswer wahi option ka text hai — dono ek hi jawab.
//        Repeat submit stored result deta hai (alreadySubmitted:true);
//        expire (duration + 15 min grace) par 410.
//   GET /users/assessment/history
//     -> { success, lastAssessment: summary|null,
//          assessmentHistory:[summary] }  // newest first, max 20
//        summary = { attemptId, submittedAtEpoch, total, correct,
//          incorrect, unattempted, score, maxScore, accuracy,
//          subjectBreakdown }
// Coins nahi milte. Ye 30-sawal diagnostic hai — JEE rank/percentile
// ka koi dawa nahi (cohort data hai hi nahi).
const shell = { minHeight: '100vh', background: 'var(--app-bg-image), var(--app-bg)', fontFamily: "'Inter', sans-serif", color: 'var(--app-ink)', padding: '24px 16px 64px' };
const card = { background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: 20, boxShadow: 'var(--app-shadow)', padding: '28px 24px' };
const primaryBtn = { padding: '12px 28px', minHeight: 48, borderRadius: 999, border: 'none', background: 'var(--app-blue)', color: '#fff', fontWeight: 700, fontSize: '1rem', cursor: 'pointer' };
const ghostBtn = { padding: '12px 22px', minHeight: 48, borderRadius: 999, background: 'var(--app-card)', border: '1px solid var(--app-border)', color: 'var(--app-ink)', fontWeight: 600, cursor: 'pointer' };

function breakdownRows(result) {
  const raw = result.subjectBreakdown || result.subject_breakdown || result.subjects || null;
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((r) => ({ subject: r.subject || r.name, ...r }));
  return Object.entries(raw).map(([subject, r]) => ({ subject, ...(r || {}) }));
}

export default function AssessmentPage() {
  const authState = useAuthGuard();
  const [phase, setPhase] = useState('intro'); // intro|loading|test|submitting|result
  const [error, setError] = useState('');
  const [attemptId, setAttemptId] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [meta, setMeta] = useState(null); // start response ke baaki fields
  const [history, setHistory] = useState(null);
  const [historyError, setHistoryError] = useState('');
  const [historyLoading, setHistoryLoading] = useState(true);
  const historySeqRef = useRef(0);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [restoredCount, setRestoredCount] = useState(0);

  // Pichhle attempts (history) intro par dikhao; fail ho toh
  // imaandaar note (panel F8) — assessment shuru karna is par
  // nirbhar nahi hai.
  const loadHistory = useCallback(async () => {
    const seq = ++historySeqRef.current;
    setHistoryLoading(true);
    try {
      const res = await apiGet(
        `${API_BASE_URL}/users/assessment/history`, {},
        { redirectOnAuthRequired: false }
      );
      if (seq !== historySeqRef.current) return;
      setHistory(res.data);
      setHistoryError('');
    } catch {
      if (seq !== historySeqRef.current) return;
      setHistory(null);
      setHistoryError('Your previous assessment history could not load. You can still start a new assessment.');
    } finally {
      if (seq === historySeqRef.current) setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthReady(authState)) return undefined;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial server fetch
    loadHistory();
    return () => { historySeqRef.current += 1; };
  }, [authState, loadHistory]);

  // Jawab localStorage mein bachte hain taaki resume par restore
  // hon (pehle resume mein mehnat jaati thi). Server attempt aur
  // expiry authoritative rehte hain.
  useEffect(() => {
    if (phase !== 'test' || !attemptId || questions.length === 0) return;
    saveAttempt(window.localStorage, ASSESSMENT_ATTEMPT_KEY, {
      attemptId,
      questions,
      answers,
      expiresAtMs: meta?.expiresAtEpoch ? meta.expiresAtEpoch * 1000 : null,
    }, getCurrentUid());
  }, [phase, attemptId, questions, answers, meta]);

  const [confirmingSubmit, setConfirmingSubmit] = useState(false);

  // Test ke beech tab band/refresh par chetaavni.
  useEffect(() => {
    if (phase !== 'test') return undefined;
    const onBeforeUnload = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [phase]);

  // Expiry countdown (server expiresAtEpoch authoritative hai).
  useEffect(() => {
    if (phase !== 'test' && phase !== 'submitting') return undefined;
    const t = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, [phase]);

  const start = async () => {
    setPhase('loading'); setError(''); setConfirmingSubmit(false);
    try {
      const res = await apiPost(`${API_BASE_URL}/users/assessment/start`, {});
      const qs = res.data.questions || [];
      if (!qs.length) throw new Error('No assessment questions are available right now.');
      setAttemptId(res.data.attemptId);
      setQuestions(qs);
      // Wahi attempt resume ho raha hai toh saved jawab restore
      // karo; naya attempt hai toh purani copy phenk do.
      const saved = loadAttempt(window.localStorage, ASSESSMENT_ATTEMPT_KEY, Date.now(), getCurrentUid());
      if (saved && saved.attemptId === res.data.attemptId && saved.answers) {
        // Sirf unhi sawalon ke jawab jo is attempt mein hain.
        const restored = {};
        qs.forEach((q, i) => {
          const savedIdx = (saved.questions || []).findIndex((sq) => sq.id === q.id);
          const val = savedIdx >= 0 ? saved.answers[savedIdx] : saved.answers[i];
          if (typeof val === 'number') restored[i] = val;
        });
        setAnswers(restored);
        setRestoredCount(Object.keys(restored).length);
      } else {
        if (saved) clearAttempt(window.localStorage, ASSESSMENT_ATTEMPT_KEY);
        setAnswers({});
        setRestoredCount(0);
      }
      setMeta({
        resumed: Boolean(res.data.resumed),
        total: res.data.total,
        maxScore: res.data.maxScore,
        marksCorrect: res.data.marksCorrect,
        marksIncorrect: res.data.marksIncorrect,
        durationSeconds: res.data.durationSeconds,
        expiresAtEpoch: res.data.expiresAtEpoch,
        subjects: res.data.subjects || [],
      });
      setNowSec(Math.floor(Date.now() / 1000));
      setPhase('test');
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not start the assessment. Please try again.'));
      setPhase('intro');
    }
  };

  const submit = async () => {
    setPhase('submitting'); setError('');
    try {
      const res = await apiPost(`${API_BASE_URL}/users/assessment/submit`, {
        attemptId,
        answers: questions.map((q, i) => ({ questionId: q.id, selectedIndex: answers[i] !== undefined ? answers[i] : null })),
      });
      clearAttempt(window.localStorage, ASSESSMENT_ATTEMPT_KEY);
      setResult(res.data);
      setPhase('result');
      toast('Assessment submitted. Here is your subject-wise breakdown.', 'success');
    } catch (err) {
      if (err.response?.status === 410) {
        // Attempt expire ho gaya: wahi attempt dobara submit karne se
        // kabhi nahi chalega, isliye intro par wapas bhej kar naya
        // attempt shuru karne ko kaho (start naya attempt banayega).
        clearAttempt(window.localStorage, ASSESSMENT_ATTEMPT_KEY);
        setAttemptId(null);
        setQuestions([]);
        setAnswers({});
        setMeta(null);
        setError('This assessment attempt has expired, so it can no longer be submitted. Start a new attempt when you are ready.');
        setPhase('intro');
        return;
      }
      // Jawab page par rehte hain — network fail par mehnat nahi jaati.
      setError(apiErrorMessage(err, 'Could not submit. Your answers are still here — please try again.'));
      setPhase('test');
    }
  };

  const answered = Object.keys(answers).length;
  const rows = result ? breakdownRows(result) : [];
  const review = result?.results || [];

  if (!isAuthReady(authState)) {
    return (
      <main style={shell}>
        <Head><title>Diagnostic assessment | JEE Solver</title></Head>
        <div style={{ ...card, maxWidth: 760, margin: '0 auto' }} role="status">
          <p style={{ color: 'var(--app-text)', margin: 0 }}>Checking your sign-in…</p>
          <div aria-hidden="true" className="skeleton" style={{ height: 140, borderRadius: 16, background: 'var(--app-card)', marginTop: 16 }} />
        </div>
      </main>
    );
  }

  return (
    <main style={shell}>
      <Head>
        <title>Diagnostic assessment | JEE Solver</title>
        <style>{`
          @media (max-width: 640px) {
            /* 7 column mobile par nahi samaate: Total aur Unattempted
               chhupao (kul ginati upar summary mein hai hi). */
            .assessment-table th:nth-child(2), .assessment-table td:nth-child(2),
            .assessment-table th:nth-child(5), .assessment-table td:nth-child(5) { display: none; }
            .assessment-table th, .assessment-table td { padding: 8px 6px !important; font-size: 0.9rem; }
            .assessment-card { padding: 20px 16px !important; }
          }
        `}</style>
      </Head>
      <div style={{ maxWidth: 760, margin: '0 auto' }}>
        <PageHeader
          title="Diagnostic assessment"
          subtitle="A short, server-scored check of where you stand subject-wise today."
        />
      <div style={card} className="assessment-card">

        {phase === 'intro' || phase === 'loading' ? (
          <>
            <p style={{ color: 'var(--app-text)', lineHeight: 1.7 }}>
              A short diagnostic from our current question bank (30 questions —
              10 each from Physics, Chemistry and Maths), scored on the server. It shows where you
              stand subject-wise today — it is <strong>not</strong> a full JEE paper and
              it does not predict a rank or percentile. No coins are awarded.
            </p>
            <p style={{ color: 'var(--app-text)', lineHeight: 1.7 }}>
              <strong>Time:</strong> about 30–45 minutes for most students. Once you start,
              there is a submission window (shown as a countdown during the test) — answers
              are saved on this device if you need to come back within that window.
              You can leave questions blank; marking is shown before you submit.
            </p>
            {error && <p role="alert" style={{ color: 'var(--app-alert)', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: 12, padding: '12px 16px' }}>{error}</p>}
            {historyLoading && !history && !historyError && (
              <p role="status" style={{ color: 'var(--app-text)', fontSize: '0.92rem' }}>
                Loading your previous assessment history…
              </p>
            )}
            {historyError && (
              <div role="alert" style={{ color: 'var(--app-text)', fontSize: '0.92rem', margin: '12px 0' }}>
                <p style={{ margin: '0 0 10px' }}>Note: {historyError}</p>
                <button type="button" onClick={loadHistory} disabled={historyLoading} aria-busy={historyLoading} style={{ ...ghostBtn, padding: '10px 20px' }}>
                  {historyLoading ? 'Retrying…' : 'Retry loading history'}
                </button>
              </div>
            )}
            {history?.lastAssessment && (
              <div style={{ marginTop: 16, color: 'var(--app-text)', lineHeight: 1.7 }}>
                <p style={{ margin: '0 0 6px' }}>
                  Last attempt: <strong>{history.lastAssessment.score} / {history.lastAssessment.maxScore}</strong>
                  {' '}({history.lastAssessment.correct} correct, {history.lastAssessment.incorrect} incorrect, {history.lastAssessment.unattempted} unattempted
                  {history.lastAssessment.accuracy !== null && history.lastAssessment.accuracy !== undefined ? `, ${history.lastAssessment.accuracy}% accuracy` : ''})
                  {history.lastAssessment.submittedAtEpoch ? ` on ${new Date(history.lastAssessment.submittedAtEpoch * 1000).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}.
                </p>
                {Array.isArray(history.assessmentHistory) && history.assessmentHistory.length > 1 && (
                  <p style={{ margin: 0, color: 'var(--app-muted)', fontSize: '0.9rem' }}>
                    Previous scores: {history.assessmentHistory.slice(1, 6).map((h) => `${h.score}/${h.maxScore}`).join(' · ')}
                  </p>
                )}
              </div>
            )}
            <button type="button" onClick={start} disabled={phase === 'loading'} style={{ ...primaryBtn, marginTop: 16, cursor: phase === 'loading' ? 'wait' : 'pointer' }}>
              {phase === 'loading' ? 'Starting…' : 'Start assessment'}
            </button>
          </>
        ) : phase === 'test' || phase === 'submitting' ? (
          <>
            <div style={{ position: 'sticky', top: 12, zIndex: 50, background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: 20, boxShadow: 'var(--app-shadow)', padding: '12px 16px', marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <span style={{ color: 'var(--app-ink)', fontWeight: 700 }}>
                  Answered {answered} of {questions.length}
                  {answered < questions.length ? ` · ${questions.length - answered} left` : ' · all answered'}
                </span>
                <button type="button" onClick={() => {
                  if (answered < questions.length && !confirmingSubmit) { setConfirmingSubmit(true); return; }
                  submit();
                }} disabled={phase === 'submitting'} aria-busy={phase === 'submitting'}
                  style={{ ...primaryBtn, padding: '10px 20px', cursor: phase === 'submitting' ? 'wait' : 'pointer' }}>
                  {phase === 'submitting' ? 'Submitting…' : confirmingSubmit ? `Confirm — ${questions.length - answered} blank` : 'Submit assessment'}
                </button>
              </div>
              <div role="progressbar" aria-label="Answered progress" aria-valuemin={0} aria-valuemax={questions.length} aria-valuenow={answered}
                style={{ height: 8, borderRadius: 999, background: 'var(--app-card-2)', overflow: 'hidden', marginTop: 10 }}>
                <div style={{ height: '100%', width: `${questions.length ? answered / questions.length * 100 : 0}%`, background: 'var(--app-teal)' }} />
              </div>
              <p style={{ color: 'var(--app-muted)', fontSize: '0.9rem', margin: '8px 0 0' }}>
                You can leave questions blank. Answers save on this device as you go.
              </p>
            </div>
            {meta && (
              <p style={{ color: 'var(--app-muted)', fontSize: '0.92rem', lineHeight: 1.6 }}>
                {meta.resumed ? (restoredCount > 0 ? `Resumed your in-progress attempt — ${restoredCount} saved answer(s) restored. ` : 'Resumed your in-progress attempt. ') : ''}
                {meta.subjects.length > 0 ? `${meta.subjects.map((s) => `${s.subject} ${s.total}`).join(' · ')}. ` : ''}
                {meta.marksCorrect !== undefined ? `Marking: +${meta.marksCorrect} correct, ${meta.marksIncorrect} incorrect, 0 unattempted (max ${meta.maxScore}). ` : ''}
                {meta.expiresAtEpoch ? (meta.expiresAtEpoch - nowSec > 0
                  ? `Time left to submit: ${Math.floor((meta.expiresAtEpoch - nowSec) / 60)}m ${String((meta.expiresAtEpoch - nowSec) % 60).padStart(2, '0')}s.`
                  : 'The submission window has closed — submitting now will ask you to start a new attempt.') : ''}
              </p>
            )}
            {error && <p role="alert" style={{ color: 'var(--app-alert)', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: 12, padding: '12px 16px' }}>{error}</p>}
            <ol style={{ paddingLeft: 20, display: 'grid', gap: 24 }}>
              {questions.map((q, i) => (
                <li key={q.id} style={{ scrollMarginTop: 176 }}>
                  <fieldset style={{ border: '1px solid var(--app-border)', borderRadius: 14, padding: '16px 18px', margin: 0 }}>
                    <legend style={{ padding: '0 8px', color: 'var(--app-ink)', fontWeight: 600, lineHeight: 1.6 }}>
                      <span style={{ color: 'var(--app-blue-text)', fontWeight: 700, fontSize: '0.85rem', display: 'block' }}>
                        Question {i + 1} of {questions.length} · {q.subject}{q.topic ? ` · ${q.topic}` : ''}
                      </span>
                      {q.question}
                    </legend>
                    <div style={{ display: 'grid', gap: 10 }}>
                      {(q.options || []).map((opt, oi) => (
                        <label key={oi} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', minHeight: 44, padding: '10px 12px', borderRadius: 10, border: `1px solid ${answers[i] === oi ? '#818cf8' : 'var(--app-border)'}`, background: answers[i] === oi ? 'rgba(37, 99, 235,0.15)' : 'transparent', cursor: 'pointer' }}>
                          <input type="radio" name={`q-${q.id}`} checked={answers[i] === oi} onChange={() => { setConfirmingSubmit(false); setAnswers((a) => ({ ...a, [i]: oi })); }} style={{ marginTop: 2, width: 22, height: 22, flexShrink: 0 }} />
                          <span>{String.fromCharCode(65 + oi)}. {opt}</span>
                        </label>
                      ))}
                    </div>
                    {answers[i] !== undefined && (
                      <button type="button" onClick={() => { setConfirmingSubmit(false); setAnswers((a) => { const n = { ...a }; delete n[i]; return n; }); }} style={{ ...ghostBtn, marginTop: 10 }}>Clear answer</button>
                    )}
                  </fieldset>
                </li>
              ))}
            </ol>
            <button type="button" onClick={() => {
              if (answered < questions.length && !confirmingSubmit) { setConfirmingSubmit(true); return; }
              submit();
            }} disabled={phase === 'submitting'} style={{ ...primaryBtn, marginTop: 24, cursor: phase === 'submitting' ? 'wait' : 'pointer' }}>
              {phase === 'submitting' ? 'Submitting…' : confirmingSubmit
                ? `Confirm — ${questions.length - answered} blank`
                : `Submit (${answered}/${questions.length} answered)`}
            </button>
          </>
        ) : result ? (
          <>
            <div role="status" style={{ textAlign: 'center', padding: '12px 0 20px' }}>
              <p style={{ fontSize: '2.4rem', fontWeight: 800, margin: 0 }}>{result.score} / {result.maxScore}</p>
              <p style={{ color: 'var(--app-text)' }}>
                {result.correct} correct · {result.incorrect} incorrect · {result.unattempted} unattempted of {result.total}
              </p>
              {result.accuracy !== null && result.accuracy !== undefined && <p style={{ color: 'var(--app-text)' }}>Accuracy: {result.accuracy}%</p>}
              <p style={{ color: 'var(--app-muted)', fontSize: '0.9rem' }}>Diagnostic only — this score does not predict a JEE rank or percentile. No coins are awarded for the assessment.</p>
              {result.alreadySubmitted && <p style={{ color: 'var(--app-amber-text)', fontSize: '0.9rem' }}>This attempt was already submitted earlier — showing the stored result. It was not recorded twice.</p>}
              {result.weakTopics && result.weakTopics.length > 0 && (
                <p style={{ color: 'var(--app-amber-text)' }}>Focus next on: {result.weakTopics.map((w) => `${w.subject} · ${w.topic}`).join(', ')}</p>
              )}
            </div>
            {rows.length > 0 && (
              <div style={{ overflowX: 'auto' }}>
                <table className="assessment-table" style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 24 }}>
                  <caption style={{ textAlign: 'left', fontWeight: 700, paddingBottom: 8 }}>Subject-wise breakdown</caption>
                  <thead><tr>{['Subject', 'Total', 'Correct', 'Incorrect', 'Unattempted', 'Score', 'Accuracy'].map((h) => <th key={h} scope="col" style={{ textAlign: 'left', padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.2)', color: 'var(--app-blue-text)' }}>{h}</th>)}</tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.subject}>
                        <th scope="row" style={{ textAlign: 'left', padding: '8px 10px' }}>{r.subject}</th>
                        <td style={{ padding: '8px 10px' }}>{r.total ?? '—'}</td>
                        <td style={{ padding: '8px 10px' }}>{r.correct ?? '—'}</td>
                        <td style={{ padding: '8px 10px' }}>{r.incorrect ?? '—'}</td>
                        <td style={{ padding: '8px 10px' }}>{r.unattempted ?? '—'}</td>
                        <td style={{ padding: '8px 10px' }}>{r.score !== undefined ? `${r.score}${r.maxScore !== undefined ? ` / ${r.maxScore}` : ''}` : '—'}</td>
                        <td style={{ padding: '8px 10px' }}>{r.accuracy !== null && r.accuracy !== undefined ? `${r.accuracy}%` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {review.length > 0 && (
              <>
                <h2 style={{ fontSize: '1.25rem' }}>Review</h2>
                <ol style={{ paddingLeft: 20, display: 'grid', gap: 16 }}>
                  {review.map((r, i) => {
                    const q = questions.find((x) => x.id === r.questionId) || questions[i] || {};
                    const opts = q.options || [];
                    const fmt = (idx) => (idx === null || idx === undefined ? 'Not attempted' : `${String.fromCharCode(65 + idx)}${opts[idx] ? `. ${opts[idx]}` : ''}`);
                    return (
                      <li key={r.questionId || i} style={{ border: '1px solid var(--app-border)', borderRadius: 14, padding: '14px 16px' }}>
                        <p style={{ margin: '0 0 8px', color: 'var(--app-blue-text)', fontWeight: 700, fontSize: '0.85rem' }}>{r.subject || q.subject}{r.topic || q.topic ? ` · ${r.topic || q.topic}` : ''} — {r.selectedIndex === null || r.selectedIndex === undefined ? 'Not attempted' : r.isCorrect ? '✓ Correct' : '✗ Incorrect'}</p>
                        {q.question && <p style={{ margin: '0 0 8px', lineHeight: 1.6 }}>{q.question}</p>}
                        <p style={{ margin: '0 0 4px', color: 'var(--app-text)' }}>Your answer: {fmt(r.selectedIndex)}</p>
                        <p style={{ margin: '0 0 4px', color: 'var(--app-teal)' }}>Correct answer: {r.correctIndex !== undefined && r.correctIndex !== null ? fmt(r.correctIndex) : r.correctAnswer}</p>
                        {r.hint && <p style={{ margin: '0 0 4px', color: 'var(--app-muted)', lineHeight: 1.6 }}>Hint: {r.hint}</p>}
                        {r.explanation && (
                          <div style={{ marginTop: 8 }}>
                            <p style={{ margin: '0 0 8px', fontWeight: 700, color: 'var(--app-ink)' }}>Solution:</p>
                            <StepwiseExplanation text={r.explanation} correctAnswer={r.correctAnswer || opts[r.correctIndex]} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 24, alignItems: 'center' }}>
              {result.weakTopics && result.weakTopics.length > 0 ? (
                <Link href={`/practice?subject=${encodeURIComponent(result.weakTopics[0].subject)}`}
                  style={{ ...primaryBtn, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
                  Practise {result.weakTopics[0].subject} — your weakest area
                </Link>
              ) : (
                <Link href="/practice" style={{ ...primaryBtn, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
                  Keep practising
                </Link>
              )}
              <Link href="/revision?tab=mistakes" style={{ ...ghostBtn, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>Revise mistakes</Link>
              <Link href="/progress" style={{ ...ghostBtn, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>View progress</Link>
              <button type="button" onClick={() => { setResult(null); setPhase('intro'); }} style={{ ...ghostBtn, background: 'transparent', border: 'none', color: 'var(--app-blue-text)' }}>Take assessment again</button>
            </div>
          </>
        ) : null}
      </div>
      </div>
    </main>
  );
}
