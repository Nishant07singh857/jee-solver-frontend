// components/StepwiseExplanation.js — har jagah ka shared
// step-wise explanation display: practice/quiz, offline, results
// review, assessment, revision mistake bank, photo solver aur
// JARVIS jawab. Structure lib/explanationSteps se aata hai;
// content waisa ka waisa, sirf sajawat badli hai.
//
// - Given / Concept-Formula: alag labelled block
// - Steps: ordered list, har step par number badge
// - Final answer: teal highlighted block
// - Common mistake: amber warning block
// Rang sirf --app-* tokens se (light+dark dono). Rendering hamesha
// React text hai (koi dangerouslySetInnerHTML nahi), isliye
// stored/AI text se XSS nahi ho sakta. "**bold**" surakshit
// <strong> banta hai, baaki markdown jaisa hai waisa dikhta hai.
import React from 'react';
import { parseExplanation } from '../lib/explanationSteps';

function renderInline(text) {
  const parts = String(text).split('**');
  if (parts.length === 1) return text;
  return parts.map((part, i) => (
    i % 2 === 1 && part
      ? <strong key={i} style={{ color: 'var(--app-ink)' }}>{part}</strong>
      : <React.Fragment key={i}>{part}</React.Fragment>
  ));
}

const blockStyle = {
  borderRadius: 12,
  padding: '10px 14px',
  lineHeight: 1.7,
  overflowWrap: 'anywhere',
  minWidth: 0,
  whiteSpace: 'pre-wrap',
};

const labelStyle = {
  display: 'block',
  fontWeight: 800,
  fontSize: '0.8rem',
  letterSpacing: '0.04em',
  textTransform: 'uppercase',
  marginBottom: 2,
};

function LabelledBlock({ label, text, background, border, labelColor, strong }) {
  return (
    <div style={{ ...blockStyle, background, border: `1px solid ${border}` }}>
      <span style={{ ...labelStyle, color: labelColor }}>{label}</span>
      <span style={strong ? { fontWeight: 700, color: 'var(--app-ink)' } : undefined}>
        {renderInline(text)}
      </span>
    </div>
  );
}

// correctAnswer diya gaya ho (sawal wali jagah: practice, quiz,
// mock review, assessment, revision, offline) toh Final Answer
// aur Common mistake block pakke dikhte hain — explanation mein
// woh hisse na hon toh final block asal sahi jawab se banta hai
// aur common-mistake block mein aam jaanch ki chetaavni aati hai,
// taaki koi sawal bina in dono block ke na dikhe. Admin review
// aur JARVIS/photo par ye prop nahi jaata, wahan asal text hi
// dikhta hai.
const GENERIC_COMMON_MISTAKE =
  'Do not rush to an option — recheck the concept, sign, units '
  + 'and conditions used in the steps above, then match the '
  + 'final answer before choosing.';

export default function StepwiseExplanation({
  text, fallback = null, style, correctAnswer = null,
}) {
  const parsed = parseExplanation(text);
  const answerText = correctAnswer === null || correctAnswer === undefined
    ? '' : String(correctAnswer).trim();
  if (answerText) {
    if (!parsed.finalAnswer) parsed.finalAnswer = answerText;
    if (!parsed.commonMistake) parsed.commonMistake = GENERIC_COMMON_MISTAKE;
    parsed.isEmpty = false;
  }

  if (parsed.isEmpty) {
    if (!fallback) return null;
    return (
      <p style={{ margin: 0, color: 'var(--app-muted)', lineHeight: 1.7, ...style }}>
        {fallback}
      </p>
    );
  }

  return (
    <div
      style={{
        display: 'grid',
        gap: 10,
        color: 'var(--app-text)',
        lineHeight: 1.7,
        minWidth: 0,
        overflowWrap: 'anywhere',
        ...style,
      }}
    >
      {parsed.intro.map((line, i) => (
        <p key={`intro-${i}`} style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
          {renderInline(line)}
        </p>
      ))}

      {parsed.given && (
        <LabelledBlock
          label="Given"
          text={parsed.given}
          background="var(--app-blue-soft)"
          border="var(--app-border)"
          labelColor="var(--app-blue-text)"
        />
      )}

      {parsed.concept && (
        <LabelledBlock
          label="Concept / Formula"
          text={parsed.concept}
          background="var(--app-card-2)"
          border="var(--app-border)"
          labelColor="var(--app-blue-text)"
        />
      )}

      {parsed.steps.length > 0 && (
        <ol
          role="list"
          aria-label="Solution steps"
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            display: 'grid',
            gap: 10,
          }}
        >
          {parsed.steps.map((step, i) => (
            <li
              key={i}
              role="listitem"
              style={{ display: 'flex', gap: 10, alignItems: 'flex-start', minWidth: 0 }}
            >
              <span
                aria-hidden="true"
                style={{
                  flexShrink: 0,
                  width: 26,
                  height: 26,
                  marginTop: 2,
                  borderRadius: '50%',
                  background: 'var(--app-blue-soft)',
                  color: 'var(--app-blue-text)',
                  fontWeight: 800,
                  fontSize: '0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {i + 1}
              </span>
              <span style={{ flex: 1, minWidth: 0, whiteSpace: 'pre-wrap' }}>
                {renderInline(step)}
              </span>
            </li>
          ))}
        </ol>
      )}

      {parsed.finalAnswer && (
        <LabelledBlock
          label="Final answer"
          text={parsed.finalAnswer}
          background="var(--app-teal-soft)"
          border="var(--app-teal)"
          labelColor="var(--app-teal)"
          strong
        />
      )}

      {parsed.commonMistake && (
        <LabelledBlock
          label="Common mistake"
          text={parsed.commonMistake}
          background="var(--app-amber-soft)"
          border="var(--app-amber)"
          labelColor="var(--app-amber-text)"
        />
      )}
    </div>
  );
}
