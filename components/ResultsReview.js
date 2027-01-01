// components/ResultsReview.js — results.js aur mock-results.js ka
// shared iskelet: filter bar, question review card, galti-wajah
// picker aur analysis summary. Dono route zinda hain; farq sirf
// data source ka hai (quizResults Firestore vs mock submit server
// result), isliye card ek normalized entry leta hai:
// { index, subject, topic, status: 'correct'|'wrong'|'unattempted',
//   question, options, selectedIndex, correctIndex, userAnswer,
//   correctAnswer, explanation, timeSpentSeconds, suggestedReason,
//   mistakeReason }
// Rang sirf --app-* vars se (light/dark dono), tap target >=48px.
import React from 'react';
import Link from 'next/link';
import { CheckCircle, XCircle, Clock } from 'lucide-react';
import {
  MISTAKE_REASONS,
  reasonLabel,
  formatSeconds,
} from '../lib/mistakeReason';
import StepwiseExplanation from './StepwiseExplanation';

export function ReviewFilterBar({ filter, onChange, counts }) {
  const options = [
    ['all', `All (${counts.all})`],
    ['wrong', `Wrong (${counts.wrong})`],
    ['unattempted', `Unattempted (${counts.unattempted})`],
    ['correct', `Correct (${counts.correct})`],
  ];
  return (
    <div
      role="group"
      aria-label="Filter review questions"
      style={{
        display: 'flex', gap: 8, justifyContent: 'center',
        flexWrap: 'wrap', marginTop: 16,
      }}
    >
      {options.map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={filter === value}
          onClick={() => onChange(value)}
          style={{
            minHeight: 48, padding: '10px 18px', borderRadius: 999,
            border: '1px solid var(--app-border)',
            background: filter === value ? 'var(--app-blue)' : 'transparent',
            color: filter === value ? '#fff' : 'var(--app-ink)',
            fontWeight: 700, cursor: 'pointer',
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

// Galti ki wajah: student chunta hai; system ka andaza "Suggested"
// bol kar dikhta hai, ek tap mein wahi chun sakta hai. Dobara wahi
// chip dabane se wajah saaf ho jaati hai.
export function MistakeReasonPicker({
  entry, onChoose, busy, error,
}) {
  const chosen = entry.mistakeReason || null;
  const suggested = !chosen ? entry.suggestedReason : null;
  const timeLabel = formatSeconds(entry.timeSpentSeconds);
  return (
    <div
      style={{
        marginTop: 14, padding: 14, borderRadius: 12,
        background: 'var(--app-amber-soft)',
        border: '1px solid var(--app-border)',
      }}
    >
      <p style={{ margin: '0 0 4px', fontWeight: 800, color: 'var(--app-ink)' }}>
        Why did this go wrong?
        {timeLabel && (
          <span style={{ fontWeight: 600, color: 'var(--app-text)' }}>
            {' '}· You spent {timeLabel} on it
          </span>
        )}
      </p>
      <p style={{ margin: '0 0 10px', color: 'var(--app-text)', fontSize: '0.92rem', lineHeight: 1.6 }}>
        {chosen
          ? `Saved as “${reasonLabel(chosen)}” in your mistake bank. Tap it again to clear, or pick another.`
          : suggested
            ? `Suggested from your time and answer: ${reasonLabel(suggested)}. Confirm it or pick the real reason — it goes to your mistake bank so this does not repeat.`
            : 'Pick the reason — it is saved in your mistake bank with this question, so revision targets the real cause.'}
      </p>
      <div
        role="group"
        aria-label={`Mistake reason for question ${entry.index + 1}`}
        style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
      >
        {MISTAKE_REASONS.map((reason) => {
          const active = chosen === reason.id;
          const isSuggested = suggested === reason.id;
          return (
            <button
              key={reason.id}
              type="button"
              aria-pressed={active}
              aria-busy={busy || undefined}
              disabled={busy}
              title={reason.help}
              onClick={() => onChoose(active ? null : reason.id)}
              style={{
                minHeight: 48, padding: '10px 16px', borderRadius: 999,
                border: active
                  ? '2px solid var(--app-blue)'
                  : isSuggested
                    ? '2px dashed var(--app-amber-text)'
                    : '1px solid var(--app-border)',
                background: active ? 'var(--app-blue)' : 'var(--app-card)',
                color: active ? '#fff' : 'var(--app-ink)',
                fontWeight: 700, cursor: busy ? 'wait' : 'pointer',
                opacity: busy ? 0.7 : 1,
              }}
            >
              {reason.label}
              {isSuggested ? ' · suggested' : ''}
              {active ? ' ✓' : ''}
            </button>
          );
        })}
      </div>
      {error && (
        <p role="alert" style={{ margin: '10px 0 0', color: 'var(--app-alert)', fontWeight: 600 }}>
          {error}
        </p>
      )}
    </div>
  );
}

export function QuestionReviewCard({ entry, onChooseReason, reasonBusy, reasonError }) {
  const statusLabel =
    entry.status === 'correct'
      ? 'Correct'
      : entry.status === 'unattempted'
        ? 'Unattempted'
        : 'Incorrect';
  const statusColor =
    entry.status === 'correct'
      ? 'var(--app-teal)'
      : entry.status === 'unattempted'
        ? 'var(--app-text)'
        : 'var(--app-alert)';
  const hasOptions = Array.isArray(entry.options) && entry.options.length > 0;
  return (
    <article
      className="question-review-card"
      style={{
        textAlign: 'left', background: 'var(--app-card)',
        border: '1px solid var(--app-border)',
        borderLeft: `4px solid ${entry.status === 'correct' ? '#15803d' : '#dc2626'}`,
        borderRadius: 16, padding: 20, minWidth: 0,
        overflowWrap: 'anywhere',
      }}
    >
      <div style={{
        display: 'flex', flexWrap: 'wrap', gap: '6px 12px',
        alignItems: 'center', color: 'var(--app-muted)',
        fontSize: '0.85rem', marginBottom: 8,
      }}
      >
        <span>
          Q{entry.index + 1}
          {entry.subject ? ` · ${entry.subject}` : ''}
          {entry.topic ? ` · ${entry.topic}` : ''}
        </span>
        <span style={{ color: statusColor, fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {entry.status === 'correct'
            ? <CheckCircle size={16} aria-hidden="true" />
            : <XCircle size={16} aria-hidden="true" />}
          {statusLabel}
          {entry.marksLabel ? ` (${entry.marksLabel})` : ''}
        </span>
        {formatSeconds(entry.timeSpentSeconds) && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Clock size={14} aria-hidden="true" />
            {formatSeconds(entry.timeSpentSeconds)}
          </span>
        )}
      </div>
      {entry.question && (
        <p style={{ whiteSpace: 'pre-wrap', margin: '0 0 12px', color: 'var(--app-ink)', fontWeight: 600, lineHeight: 1.6 }}>
          {entry.question}
        </p>
      )}
      {hasOptions ? (
        <div style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
          {entry.options.map((opt, optIdx) => {
            const isCorrectOpt =
              entry.correctIndex !== null && entry.correctIndex !== undefined
                ? optIdx === entry.correctIndex
                : opt === entry.correctAnswer;
            const isYours =
              entry.selectedIndex !== null && entry.selectedIndex !== undefined
                ? optIdx === entry.selectedIndex
                : Boolean(entry.userAnswer) && opt === entry.userAnswer;
            return (
              <div
                key={optIdx}
                style={{
                  minHeight: 48, display: 'flex', alignItems: 'center',
                  gap: 8, padding: '10px 14px', borderRadius: 12,
                  border: isCorrectOpt
                    ? '3px solid #15803d'
                    : isYours
                      ? '3px solid #dc2626'
                      : '1px solid var(--app-border)',
                  background: isCorrectOpt
                    ? 'var(--app-teal-soft)'
                    : isYours
                      ? 'var(--app-alert-soft)'
                      : 'var(--app-card)',
                  color: 'var(--app-ink)',
                  fontWeight: isCorrectOpt || isYours ? 700 : 400,
                }}
              >
                <strong>{String.fromCharCode(65 + optIdx)}.</strong>
                <span style={{ flex: 1, minWidth: 0 }}>{opt}</span>
                {isCorrectOpt && <strong>✓ Correct answer</strong>}
                {isYours && !isCorrectOpt && <strong>✗ Your answer</strong>}
              </div>
            );
          })}
        </div>
      ) : (
        <>
          <p style={{ margin: '0 0 6px', color: 'var(--app-text)' }}>
            Your answer: <strong>{entry.userAnswer || 'Not attempted'}</strong>
          </p>
          {entry.status !== 'correct' && (
            <p style={{ margin: '0 0 6px', color: 'var(--app-teal)' }}>
              Correct answer: <strong>{entry.correctAnswer}</strong>
            </p>
          )}
        </>
      )}
      <div style={{ color: 'var(--app-ink)' }}>
        <p style={{ margin: '0 0 8px' }}><strong>Solution:</strong></p>
        <StepwiseExplanation
          text={entry.explanation}
          correctAnswer={entry.correctAnswer}
          fallback="Solution is not available for this question yet."
        />
      </div>
      {entry.status !== 'correct' && onChooseReason && (
        <MistakeReasonPicker
          entry={entry}
          onChoose={onChooseReason}
          busy={reasonBusy}
          error={reasonError}
        />
      )}
    </article>
  );
}

// Gehra analysis summary — sirf asal data: wajah ke counts (chuni
// hui alag, sujhav alag), sabse zyada miss topic, samay ka hisaab.
export function MistakeAnalysisSummary({ analysis, mistakesSaved }) {
  if (!analysis || analysis.total === 0) return null;
  if (analysis.misses === 0) {
    return (
      <section
        aria-labelledby="mistake-analysis-title"
        style={{
          marginTop: 32, textAlign: 'left', background: 'var(--app-card)',
          border: '1px solid var(--app-border)', borderRadius: 16, padding: 20,
        }}
      >
        <h2 id="mistake-analysis-title" style={{ margin: '0 0 8px', color: 'var(--app-ink)' }}>
          Mistake analysis
        </h2>
        <p style={{ margin: 0, color: 'var(--app-text)', lineHeight: 1.7 }}>
          No misses in this attempt — nothing went to your mistake bank.
          {analysis.avgSecondsCorrect !== null &&
            ` You averaged ${formatSeconds(analysis.avgSecondsCorrect)} per correct question.`}
        </p>
      </section>
    );
  }
  const topReason = MISTAKE_REASONS
    .map((r) => ({ ...r, count: analysis.byReason[r.id] }))
    .sort((a, b) => b.count - a.count)[0];
  return (
    <section
      aria-labelledby="mistake-analysis-title"
      style={{
        marginTop: 32, textAlign: 'left', background: 'var(--app-card)',
        border: '1px solid var(--app-border)', borderRadius: 16, padding: 20,
      }}
    >
      <h2 id="mistake-analysis-title" style={{ margin: '0 0 8px', color: 'var(--app-ink)' }}>
        Mistake analysis
      </h2>
      <p style={{ margin: '0 0 14px', color: 'var(--app-text)', lineHeight: 1.7 }}>
        {analysis.wrong} wrong and {analysis.unattempted} unattempted
        {' '}of {analysis.total} questions.
        {typeof mistakesSaved === 'number' &&
          ` All ${mistakesSaved} are in your mistake bank for spaced revision.`}
        {' '}Tagging the reason on each miss below tells revision what to fix.
        {analysis.untagged > 0
          ? ` ${analysis.untagged} still untagged.`
          : ' Every miss is tagged — well done.'}
      </p>
      <div style={{
        display: 'grid', gap: 10,
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))',
      }}
      >
        {MISTAKE_REASONS.map((reason) => (
          <div
            key={reason.id}
            style={{
              border: '1px solid var(--app-border)', borderRadius: 12,
              padding: 14, background: 'var(--app-bg)',
            }}
          >
            <p style={{ margin: 0, fontWeight: 800, color: 'var(--app-ink)' }}>
              {reason.label}
            </p>
            <p style={{ margin: '6px 0 0', fontSize: '1.6rem', fontWeight: 900, color: 'var(--app-blue-text)' }}>
              {analysis.byReason[reason.id]}
            </p>
            <p style={{ margin: '4px 0 0', color: 'var(--app-muted)', fontSize: '0.88rem', lineHeight: 1.5 }}>
              {analysis.bySuggested[reason.id] > 0
                ? `+${analysis.bySuggested[reason.id]} suggested, not confirmed`
                : reason.fix}
            </p>
          </div>
        ))}
      </div>
      <ul style={{ margin: '16px 0 0', paddingLeft: 20, color: 'var(--app-text)', lineHeight: 1.8 }}>
        {topReason.count > 0 && (
          <li>
            Biggest confirmed cause: <strong>{topReason.label}</strong>
            {' '}({topReason.count}). {topReason.fix}.
          </li>
        )}
        {analysis.topMissTopics.length > 0 && (
          <li>
            Most-missed topics:{' '}
            {analysis.topMissTopics
              .map((t) => `${t.topic} (${t.count})`)
              .join(' · ')}
            .
          </li>
        )}
        {analysis.avgSecondsWrong !== null && (
          <li>
            Average time on wrong answers:{' '}
            {formatSeconds(analysis.avgSecondsWrong)}
            {analysis.avgSecondsCorrect !== null &&
              `, on correct ones ${formatSeconds(analysis.avgSecondsCorrect)}`}
            {analysis.slowest &&
              `. Slowest question took ${formatSeconds(analysis.slowest.timeSpentSeconds)}`}
            .
          </li>
        )}
      </ul>
      <p style={{ margin: '14px 0 0' }}>
        <Link
          href="/revision?tab=mistakes"
          style={{
            color: 'var(--app-blue-text)', fontWeight: 800,
            minHeight: 48, display: 'inline-flex', alignItems: 'center',
          }}
        >
          Open mistake bank →
        </Link>
      </p>
    </section>
  );
}
