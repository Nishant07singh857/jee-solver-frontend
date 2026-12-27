import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import {
  buildQuizSubmitPayload, normalizeQuizSubmitResult,
} from '../lib/quizContract';
import { useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { apiPost } from '../lib/apiAuth';
import { API_BASE_URL } from '../lib/config';
import { apiErrorMessage } from '../lib/backendError';
import { toast } from '../lib/toast';

const PageLayout = ({ children }) => (
  <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg, var(--app-bg) 0%, var(--app-bg) 50%, var(--app-bg) 100%)', fontFamily: "'Inter', sans-serif" }}>
    <nav className="ncert-nav" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px', flexWrap: 'wrap', gap: '10px', borderBottom: '1px solid rgba(255,255,255,0.07)', backdropFilter: 'blur(12px)', position: 'sticky', top: 0, zIndex: 100, background: 'var(--app-card)' }}>
      <Link href="/dashboard" className="ncert-logo" aria-label="JEE Solver dashboard" style={{ display: 'flex', alignItems: 'center', gap: '10px', textDecoration: 'none', minWidth: 44, minHeight: 44 }}>
        <span aria-hidden="true" style={{ fontSize: '1.5rem' }}>🧠</span>
        <span className="ncert-logo-text" style={{ color: 'var(--app-ink)', fontWeight: 800, fontSize: '1.1rem' }}>JEE Solver</span>
      </Link>
      <div className="ncert-nav-links" style={{ display: 'flex', gap: '12px' }}>
        <Link href="/photo-ai?tab=ncert" className="tap-target" style={{ color: 'var(--app-amber-text)', textDecoration: 'none', fontSize: '0.9rem', fontWeight: 600, padding: '6px 14px', borderRadius: '20px', background: 'rgba(245,158,11,0.15)', border: '1px solid rgba(245,158,11,0.3)' }}>Photo solver</Link>
        <Link href="/dashboard" className="tap-target" style={{ color: 'var(--app-muted)', textDecoration: 'none', fontSize: '0.9rem', fontWeight: 600, padding: '6px 14px', borderRadius: '20px', background: 'var(--app-card)', border: '1px solid var(--app-border)' }}>← Dashboard</Link>
      </div>
    </nav>
    <main>{children}</main>
    <style jsx global>{`
      .ncert-card p, .ncert-card button, .ncert-card span {
        overflow-wrap: anywhere;
      }
      @media (max-width: 640px) {
        .ncert-nav {
          flex-wrap: nowrap !important;
          padding: 10px 12px !important;
          gap: 8px !important;
        }
        .ncert-logo { min-width: 44px; min-height: 44px; justify-content: center; flex-shrink: 0; }
        .ncert-logo-text { display: none; }
        .ncert-nav-links { gap: 8px !important; flex-shrink: 0; }
        .ncert-nav-links a { padding: 6px 10px !important; white-space: nowrap; }
        .ncert-wrap { padding: 20px 14px !important; }
        .ncert-card { padding: 18px 16px !important; }
        .ncert-progress { top: 73px !important; }
      }
    `}</style>
  </div>
);


const SUBJECTS = {
  Physics: ['Kinematics', 'Laws of Motion', 'Rotational Motion', 'Thermodynamics', 'Electrostatics', 'Magnetism', 'Optics', 'Waves', 'Gravitation', 'Fluid Mechanics'],
  Chemistry: ['Atomic Structure', 'Chemical Bonding', 'Equilibrium', 'Redox Reactions', 'Organic Chemistry Basics', 'Hydrocarbons', 'Coordination Compounds', 'Electrochemistry', 'Thermodynamics', 'p-Block Elements'],
  Maths: ['Complex Numbers', 'Matrices & Determinants', 'Calculus', 'Probability', '3D Geometry', 'Vectors', 'Integration', 'Differential Equations', 'Permutations & Combinations', 'Trigonometry'],
};

export default function NCERTMockTest() {
  const authState = useAuthGuard();
  const [subject, setSubject] = useState('Physics');
  const [chapter, setChapter] = useState('Thermodynamics');
  const [numQ, setNumQ] = useState(5);
  const [loading, setLoading] = useState(false);
  const [quiz, setQuiz] = useState(null);
  const [answers, setAnswers] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState(null);
  const [error, setError] = useState('');
  const [confirmingSubmit, setConfirmingSubmit] = useState(false);
  const startedAtRef = useRef(null);
  const generationRef = useRef(0);
  const [shownHints, setShownHints] = useState({});
  const [checked, setChecked] = useState({});
  const [checkingIdx, setCheckingIdx] = useState(-1);

  const generateTest = async () => {
    const generation = ++generationRef.current;
    setLoading(true);
    setQuiz(null);
    setAnswers({});
    setChecked({});
    setSubmitted(false);
    setSubmitResult(null);
    setError('');
    try {
      const res = await apiPost(`${API_BASE_URL}/rag/generate-mock-test`, {
        subject,
        chapter,
        num_questions: numQ,
      });
      if (!Array.isArray(res.data?.questions) || res.data.questions.length === 0) {
        throw new Error('No questions were generated. Please try another chapter.');
      }
      if (generation !== generationRef.current) return;
      startedAtRef.current = new Date();
      toast('Your NCERT practice test is ready.', 'success');
      setConfirmingSubmit(false);
      setQuiz({ ...res.data, questions: res.data.questions.map((q) => ({ ...q, options: Array.isArray(q.options) ? q.options : [] })) });
    } catch (e) {
      const msg = apiErrorMessage(e, 'That test could not be generated. Check your connection, or try fewer questions or another chapter.'); setError(msg); toast(msg, 'error');
    } finally {
      if (generation === generationRef.current) setLoading(false);
    }
  };

  const handleSelect = async (qIdx, optIdx) => {
    if (submitted || checked[qIdx] || checkingIdx === qIdx) return;
    setConfirmingSubmit(false);
    setAnswers((prev) => ({ ...prev, [qIdx]: optIdx }));
    const q = quiz?.questions[qIdx];
    if (!q || !quiz.sessionId) return;
    setCheckingIdx(qIdx);
    setError('');
    try {
      const res = await apiPost(`${API_BASE_URL}/questions/quiz-check`, {
        sessionId: quiz.sessionId,
        questionId: q.id,
        selectedIndex: optIdx,
      });
      const row = res.data || {};
      const locked = typeof row.selectedIndex === 'number' ? row.selectedIndex : optIdx;
      setAnswers((prev) => ({ ...prev, [qIdx]: locked }));
      setChecked((prev) => ({
        ...prev,
        [qIdx]: {
          isCorrect: Boolean(row.isCorrect),
          correctIndex: row.correctIndex ?? null,
          correctAnswer: row.correctAnswer || null,
          explanation: row.explanation || null,
          selectedIndex: locked,
        },
      }));
    } catch (e) {
      setAnswers((prev) => { const next = { ...prev }; delete next[qIdx]; return next; });
      setError(apiErrorMessage(e, 'Answer could not be checked right now — tap your option again.'));
    } finally {
      setCheckingIdx(-1);
    }
  };

  const goNextQuestion = () => {
    if (!quiz) return;
    const next = quiz.questions.findIndex((_, i) => answers[i] === undefined);
    const target = next === -1 ? quiz.questions.length - 1 : next;
    document.getElementById(`ncert-q-${target}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Backend flag: rag/generate-mock-test ab session pattern par hai
  // — sessionId + key-free sawal aate hain, scoring quiz-submit se
  // hoti hai. Client-side answer_index check band.
  const submitTest = async () => {
    if (!quiz || submitting) return;
    if (!quiz.sessionId) {
      setError('This test session is missing. Please generate a new test.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const answersByKey = {};
      quiz.questions.forEach((q, i) => {
        if (answers[i] !== undefined) {
          answersByKey[q.id] = { selectedIndex: answers[i] };
        }
      });
      const payload = buildQuizSubmitPayload(
        quiz.sessionId, quiz.questions, answersByKey, (q) => q.id
      );
      const res = await apiPost(`${API_BASE_URL}/questions/quiz-submit`, payload);
      const result = normalizeQuizSubmitResult(res.data, quiz.questions);
      setSubmitResult(result);
      setSubmitted(true);
      toast('Test submitted. Here is how you did.', 'success');
      // History server quiz-submit khud likh chuka hai
      // (quizResults server-written, client create deny) —
      // dashboard/progress/results mein NCERT mock dikhega.
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      // Jawab page par rehte hain, dobara submit ho sakta hai.
      const msg = apiErrorMessage(e, 'Your test could not be submitted. Your answers are still here — check your connection and submit again.'); setError(msg); toast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const getOptionStyle = (qIdx, optIdx) => {
    const q = quiz.questions[qIdx];
    const selected = answers[qIdx] === optIdx;
    const r = submitResult?.resultsById.get(String(q.id)) || checked[qIdx];
    const correct = r ? r.correctIndex === optIdx : false;

    if (!submitted && !checked[qIdx]) {
      return selected
        ? { background: 'linear-gradient(135deg, var(--app-blue), var(--app-blue))', color: '#fff', border: '2px solid #818cf8' }
        : { background: 'var(--app-card)', color: 'var(--app-text)', border: '1px solid var(--app-border)' };
    }
    if (correct) return { background: 'var(--app-teal-soft)', color: 'var(--app-ink)', border: '3px solid #15803d', fontWeight: 700 };
    if (selected && !correct) return { background: 'var(--app-alert-soft)', color: 'var(--app-ink)', border: '3px solid #dc2626', fontWeight: 700 };
    return { background: 'var(--app-card)', color: 'var(--app-muted)', border: '1px solid var(--app-border)' };
  };

  const score = submitResult ? submitResult.correct : 0;
  const percent = submitResult ? submitResult.accuracy : 0;
  const summary = percent >= 75
    ? 'Strong work on this chapter. Try a harder set or a new chapter next.'
    : percent >= 40
      ? 'Good start. Read the explanations below, then retry this chapter — that is where the marks come from.'
      : 'This chapter needs another pass, and that is normal. Read each explanation, revise the formulas, then try a shorter set.';

  if (!isAuthReady(authState)) {
    return (
      <PageLayout>
        <Head>
          <title>NCERT chapter practice | JEE Solver</title>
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
        <title>NCERT chapter practice | JEE Solver</title>
        <meta name="description" content="Generate NCERT chapter-wise JEE practice tests using AI" />
      </Head>

      <div className="ncert-wrap" style={{ minHeight: '100vh', padding: '30px 20px', maxWidth: '900px', margin: '0 auto' }}>
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '40px' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '12px', background: 'rgba(37, 99, 235,0.15)', border: '1px solid rgba(37, 99, 235,0.4)', borderRadius: '50px', padding: '8px 20px', marginBottom: '20px' }}>
            <span aria-hidden="true" style={{ fontSize: '20px' }}>📚</span>
            <span style={{ color: 'var(--app-blue-text)', fontSize: '14px', fontWeight: 600, letterSpacing: '0.1em' }}>NCERT chapter practice</span>
          </div>
          <h1 style={{ fontSize: 'clamp(2rem, 4vw, 3rem)', fontWeight: 800, background: 'linear-gradient(135deg, var(--app-ink), var(--app-blue-text))', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', margin: '0 0 10px' }}>
            Custom chapter practice test
          </h1>
          <p style={{ color: 'var(--app-muted)', fontSize: '1.1rem' }}>Generate exam-pattern AI practice questions for NCERT chapters. If textbook grounding is active, the generated test says so; otherwise it is labelled AI Generated.</p>
        </div>

        {/* Score Card */}
        {submitted && (
          <div style={{ background: 'linear-gradient(135deg, var(--app-card), var(--app-card-2))', border: '1px solid rgba(37, 99, 235,0.4)', borderRadius: '20px', padding: '30px', marginBottom: '30px', textAlign: 'center', backdropFilter: 'blur(12px)' }} className="ncert-card">
            <div role="status" aria-live="polite">
              <div style={{ fontSize: '2.4rem', fontWeight: 900, color: 'var(--app-ink)', marginBottom: '10px' }}>{score} of {quiz.questions.length} correct</div>
              <div style={{ fontSize: '1.1rem', color: 'var(--app-text)', marginTop: '8px' }}>{percent}% on {quiz.subject} · {quiz.chapter}</div>
              <p style={{ color: 'var(--app-text)', lineHeight: 1.7, maxWidth: 560, margin: '12px auto 0' }}>{summary}</p>
            </div>
            <div role="progressbar" aria-label="Score" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
              style={{ height: '8px', background: 'var(--app-card-2)', borderRadius: '10px', marginTop: '20px', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${percent}%`, background: 'linear-gradient(90deg, var(--app-blue-text), var(--app-blue))', borderRadius: '10px' }} />
            </div>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: '20px' }}>
              <Link href="/revision?tab=mistakes" style={{ minHeight: 52, padding: '14px 26px', background: 'linear-gradient(135deg, var(--app-blue), var(--app-blue))', borderRadius: '12px', color: '#fff', fontWeight: 800, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
                Revise my mistakes
              </Link>
              <button type="button" onClick={() => { setQuiz(null); setSubmitted(false); setSubmitResult(null); setAnswers({}); }} style={{ minHeight: 52, padding: '14px 26px', background: 'transparent', border: '1px solid var(--app-border)', borderRadius: '12px', color: 'var(--app-ink)', fontWeight: 700, cursor: 'pointer', fontSize: '1rem' }}>
                Generate a new test
              </button>
            </div>
          </div>
        )}

        {/* Config Panel */}
        {!quiz && (
          <div style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '20px', padding: '30px', marginBottom: '30px', backdropFilter: 'blur(12px)' }} className="ncert-card">
            <h2 style={{ color: 'var(--app-ink)', fontWeight: 700, marginBottom: '24px', fontSize: '1.3rem' }}>Configure your test</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '20px' }}>
              <div>
                <label htmlFor="ncert-subject" style={{ color: 'var(--app-muted)', fontSize: '0.85rem', fontWeight: 600, display: 'block', marginBottom: '8px' }}>Subject</label>
                <select id="ncert-subject" value={subject} onChange={e => { setSubject(e.target.value); setChapter(SUBJECTS[e.target.value][0]); }} style={{ width: '100%', minHeight: 52, padding: '12px 16px', background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '12px', color: 'var(--app-ink)', fontSize: '1rem', cursor: 'pointer' }}>
                  {Object.keys(SUBJECTS).map(s => <option key={s} value={s} style={{ background: 'var(--app-card)' }}>{s}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="ncert-chapter" style={{ color: 'var(--app-muted)', fontSize: '0.85rem', fontWeight: 600, display: 'block', marginBottom: '8px' }}>Chapter / topic</label>
                <select id="ncert-chapter" value={chapter} onChange={e => setChapter(e.target.value)} style={{ width: '100%', minHeight: 52, padding: '12px 16px', background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '12px', color: 'var(--app-ink)', fontSize: '1rem', cursor: 'pointer' }}>
                  {SUBJECTS[subject].map(c => <option key={c} value={c} style={{ background: 'var(--app-card)' }}>{c}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="ncert-count" style={{ color: 'var(--app-muted)', fontSize: '0.85rem', fontWeight: 600, display: 'block', marginBottom: '8px' }}>Number of questions</label>
                <select id="ncert-count" aria-describedby="ncert-count-help" value={numQ} onChange={e => setNumQ(parseInt(e.target.value))} style={{ width: '100%', minHeight: 52, padding: '12px 16px', background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '12px', color: 'var(--app-ink)', fontSize: '1rem', cursor: 'pointer' }}>
                  {[3, 5, 8, 10].map(n => <option key={n} value={n} style={{ background: 'var(--app-card)' }}>{n} Questions</option>)}
                </select>
                <p id="ncert-count-help" style={{ color: 'var(--app-muted)', fontSize: '0.9rem', marginTop: 8 }}>
                  5 questions is a good quick check (about 10 minutes). 10 questions takes longer to generate and attempt.
                </p>
              </div>
            </div>
            {error && <div role="alert" style={{ marginTop: '16px', color: 'var(--app-alert)', fontSize: '0.9rem', background: 'rgba(239,68,68,0.1)', padding: '10px 16px', borderRadius: '10px', border: '1px solid rgba(239,68,68,0.3)' }}>{error}</div>}
            <button type="button" onClick={generateTest} disabled={loading} style={{ marginTop: '24px', width: '100%', padding: '16px', background: loading ? 'var(--app-blue-hover)' : 'linear-gradient(135deg, var(--app-blue), var(--app-blue))', border: 'none', borderRadius: '14px', color: '#fff', fontSize: '1.1rem', fontWeight: 700, cursor: loading ? 'wait' : 'pointer', transition: 'all 0.3s', letterSpacing: '0.02em' }}>
              {loading ? 'Generating your test — usually under a minute…' : `Generate ${numQ} chapter questions`}
            </button>
            {loading && (
              <button type="button" onClick={() => { generationRef.current += 1; setLoading(false); toast('Generation cancelled. Change the settings or try again.', 'success'); }}
                style={{ marginTop: '12px', width: '100%', minHeight: 52, padding: '14px', background: 'transparent', border: '1px solid var(--app-border)', borderRadius: '14px', color: 'var(--app-ink)', fontWeight: 700, cursor: 'pointer' }}>
                Cancel generation
              </button>
            )}
          </div>
        )}

        {/* Quiz Questions */}
        {quiz && !submitted && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px', flexWrap: 'wrap' }}>
              <span style={{ background: quiz.ncert_grounded ? 'rgba(16,185,129,0.15)' : 'rgba(245,158,11,0.15)', border: `1px solid ${quiz.ncert_grounded ? '#10b981' : '#f59e0b'}`, borderRadius: '50px', padding: '4px 14px', color: quiz.ncert_grounded ? 'var(--app-teal)' : 'var(--app-amber-text)', fontSize: '0.8rem', fontWeight: 700 }}>
                {quiz.ncert_grounded ? 'NCERT grounded' : 'AI generated'}
              </span>
              <span style={{ color: 'var(--app-muted)', fontSize: '0.9rem' }}>{quiz.subject} › {quiz.chapter} · {quiz.questions.length} questions</span>
            </div>

            <div role="status" className="ncert-progress" style={{ position: 'sticky', top: 76, zIndex: 50, background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '14px', padding: '12px 16px', marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--app-ink)', fontWeight: 700 }}>
                {Object.keys(answers).length} of {quiz.questions.length} answered
                {Object.keys(answers).length < quiz.questions.length ? ` · ${quiz.questions.length - Object.keys(answers).length} left` : ' · ready to submit'}
              </span>
              <div role="progressbar" aria-label="Answered progress" aria-valuemin={0} aria-valuemax={quiz.questions.length} aria-valuenow={Object.keys(answers).length}
                style={{ flex: '1 1 160px', height: 8, borderRadius: 999, background: 'var(--app-card-2)', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${quiz.questions.length ? Object.keys(answers).length / quiz.questions.length * 100 : 0}%`, background: 'var(--app-teal)' }} />
              </div>
            </div>

            {quiz.questions.map((q, qIdx) => (
              <div key={qIdx} id={`ncert-q-${qIdx}`} className="ncert-card" style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '16px', padding: '24px', marginBottom: '20px', backdropFilter: 'blur(12px)', scrollMarginTop: 150 }}>
                <div style={{ display: 'flex', gap: '14px', marginBottom: '20px' }}>
                  <span style={{ background: 'linear-gradient(135deg, var(--app-blue), var(--app-blue))', color: '#fff', width: '36px', height: '36px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '0.9rem', flexShrink: 0 }}>Q{qIdx + 1}</span>
                  <p style={{ color: 'var(--app-ink)', fontSize: '1rem', lineHeight: 1.7, margin: 0 }}>{q.question}</p>
                </div>
                <div role="radiogroup" aria-label={`Options for question ${qIdx + 1}`} style={{ display: 'grid', gap: '10px' }}>
                  {q.options.map((opt, optIdx) => (
                    <button type="button" key={optIdx} role="radio" aria-checked={answers[qIdx] === optIdx}
                      aria-label={`Option ${String.fromCharCode(65 + optIdx)}: ${opt}`}
                      disabled={Boolean(checked[qIdx]) || checkingIdx === qIdx}
                      onClick={() => handleSelect(qIdx, optIdx)}
                      style={{ textAlign: 'left', minHeight: 52, padding: '14px 18px', borderRadius: '12px', cursor: 'pointer', fontSize: '0.95rem', lineHeight: 1.5, transition: 'all 0.2s', ...getOptionStyle(qIdx, optIdx) }}>
                      <strong>{String.fromCharCode(65 + optIdx)}.</strong> {opt}
                      {checked[qIdx] && checked[qIdx].correctIndex === optIdx && <strong> ✓ Correct answer</strong>}
                      {checked[qIdx] && answers[qIdx] === optIdx && checked[qIdx].correctIndex !== optIdx && <strong> ✗ Your answer</strong>}
                      {!checked[qIdx] && answers[qIdx] === optIdx && <span> (selected)</span>}
                    </button>
                  ))}
                </div>
                {checkingIdx === qIdx && <p role="status" style={{ fontWeight: 700, color: 'var(--app-blue-text)' }}>Checking your answer…</p>}
                {checked[qIdx] && (
                  <div role="status" aria-live="polite" style={{ marginTop: 14, border: `2px solid ${checked[qIdx].isCorrect ? '#15803d' : '#dc2626'}`, background: checked[qIdx].isCorrect ? 'var(--app-teal-soft)' : 'var(--app-alert-soft)', borderRadius: 14, padding: '14px 16px' }}>
                    <p style={{ margin: '0 0 6px', fontWeight: 800, color: 'var(--app-ink)' }}>
                      {checked[qIdx].isCorrect ? '✓ Correct!' : `✗ Not quite — correct answer: ${checked[qIdx].correctAnswer || q.options[checked[qIdx].correctIndex] || ''}`}
                    </p>
                    <p style={{ margin: 0, color: 'var(--app-ink)', lineHeight: 1.7 }}>
                      <strong>Solution:</strong> {checked[qIdx].explanation || 'Solution is not available for this question yet.'}
                    </p>
                  </div>
                )}
                {q.hint && !checked[qIdx] && (
                  <div style={{ marginTop: '12px' }}>
                    <button type="button" aria-expanded={Boolean(shownHints[qIdx])}
                      onClick={() => setShownHints((prev) => ({ ...prev, [qIdx]: !prev[qIdx] }))}
                      style={{ minHeight: 44, padding: '8px 16px', borderRadius: 999, border: '1px solid var(--app-border)', background: 'transparent', color: 'var(--app-blue-text)', fontWeight: 700, cursor: 'pointer' }}>
                      {shownHints[qIdx] ? 'Hide hint' : 'Show hint'}
                    </button>
                    {shownHints[qIdx] && (
                      <p style={{ color: 'var(--app-text)', fontSize: '0.9rem', marginTop: 8 }}>Hint: {q.hint}</p>
                    )}
                  </div>
                )}
              </div>
            ))}

            {error && <div role="alert" style={{ marginBottom: '16px', color: 'var(--app-alert)', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '12px', padding: '12px 16px' }}>{error}</div>}
            <div style={{ position: 'sticky', bottom: 'calc(10px + env(safe-area-inset-bottom))', zIndex: 60, background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: 16, padding: 10, boxShadow: '0 12px 32px rgba(15,23,42,0.22)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" onClick={goNextQuestion} style={{ flex: '1 1 180px', minHeight: 56, padding: '14px 18px', background: '#1d4ed8', border: 'none', borderRadius: '14px', color: '#fff', fontSize: '1.05rem', fontWeight: 800, cursor: 'pointer' }}>
              Next question →
            </button>
            <button type="button" onClick={() => {
              const unanswered = quiz.questions.length - Object.keys(answers).length;
              if (unanswered > 0 && !confirmingSubmit) { setConfirmingSubmit(true); return; }
              setConfirmingSubmit(false);
              submitTest();
            }} disabled={submitting} style={{ flex: '1 1 220px', minHeight: 56, padding: '16px', background: 'linear-gradient(135deg, #15803d, #166534)', border: 'none', borderRadius: '14px', color: '#fff', fontSize: '1.1rem', fontWeight: 700, cursor: 'pointer', transition: 'all 0.3s' }}>
              {submitting ? 'Submitting…' : confirmingSubmit ? `Submit now? ${quiz.questions.length - Object.keys(answers).length} unanswered will score 0 — tap again to confirm` : `Submit and see results (${Object.keys(answers).length}/${quiz.questions.length} answered)`}
            </button>
            </div>
          </div>
        )}

        {/* Show Explanations after submit */}
        {submitted && quiz && (
          <div>
            <h2 style={{ color: 'var(--app-ink)', fontWeight: 700, fontSize: '1.5rem', marginBottom: '20px' }}>Explanations</h2>
            {quiz.questions.map((q, qIdx) => {
              const r = submitResult?.resultsById.get(String(q.id));
              const correctText = r?.correctAnswer ||
                (r && r.correctIndex !== null && q.options[r.correctIndex]
                  ? `${String.fromCharCode(65 + r.correctIndex)}. ${q.options[r.correctIndex]}`
                  : 'Not available');
              return (
              <div key={q.id || qIdx} className="ncert-card" style={{ background: 'var(--app-card)', border: `1px solid ${r?.isCorrect ? 'rgba(16,185,129,0.3)' : 'rgba(239,68,68,0.3)'}`, borderRadius: '16px', padding: '24px', marginBottom: '16px', backdropFilter: 'blur(12px)' }}>
                <p style={{ color: 'var(--app-ink)', fontWeight: 600, marginBottom: '12px' }}>Q{qIdx + 1}. {q.question}</p>
                <p style={{ color: r?.isCorrect ? 'var(--app-teal)' : 'var(--app-alert)', fontWeight: 700, marginBottom: '12px' }}>
                  {r?.isCorrect ? '✓ You got this right.'
                    : answers[qIdx] === undefined ? 'Not attempted — the correct answer is below.'
                    : `✗ Not quite. You chose ${String.fromCharCode(65 + answers[qIdx])}. ${q.options[answers[qIdx]] || ''}`}
                </p>
                <div style={{ background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)', borderRadius: '10px', padding: '12px 16px', marginBottom: '10px' }}>
                  <span style={{ color: 'var(--app-teal)', fontWeight: 700 }}>Correct answer: </span>
                  <span style={{ color: 'var(--app-ink)' }}>{correctText}</span>
                </div>
                <p style={{ color: 'var(--app-muted)', fontSize: '0.9rem', lineHeight: 1.7, margin: 0 }}><strong style={{ color: 'var(--app-blue-text)' }}>Solution:</strong> {r?.explanation || 'Explanation is not available for this question yet.'}</p>
              </div>
              );
            })}
          </div>
        )}
      </div>
    </PageLayout>
  );
}
