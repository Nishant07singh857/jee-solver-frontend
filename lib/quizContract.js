// lib/quizContract.js — naye server-scored quiz contract ke pure
// helpers (runtime fix: quiz double-count + explanation prefetch).
//
// Naya contract (backend specialist ke saath tay):
//   POST /questions/generate-quiz
//     -> { sessionId, questions: [{id, question, options, subject, topic}] }
//        Answer/explanation browser mein NAHI aata.
//   POST /questions/quiz-submit { sessionId, answers: [{questionId, selectedIndex}] }
//     -> score + per-question explanation + progress, ek hi baar,
//        server par. Client per-answer record-progress nahi bhejta
//        aur userProgress khud nahi badhaata (double-count band).
//
// Submit response ke exact field naam backend ke saath final hone
// par bhi page na toote, isliye normalize dono aam shapes padhta hai
// (assessment/mock wale naam pehle: correct/total/results[]…).
//
// Built-in PYQ bank (practice 'json' mode, QA flag 2026-12-23):
//   POST /questions/bank-quiz {subject, year}
//     -> generate-quiz wala hi shape, mode 'json', sessionId ke saath;
//        sawal server bank se aate hain, answer key browser mein nahi.
//   Online ho toh yahi rasta (quiz-submit se server-scored progress);
//   offline/server na mile toh local JSON se client-scored practice,
//   lekin woh imaandaari se offlinePractice mark hota hai — uska
//   progress dashboard/revision (userProgress) mein NAHI judta aur
//   UI ye saaf kehta hai, jhootha dawa nahi.

export function buildQuizSubmitPayload(sessionId, questions, answersByKey, keyOf) {
  return {
    sessionId,
    answers: (questions || []).map((q) => {
      const key = keyOf ? keyOf(q) : q.id;
      const selected = answersByKey ? answersByKey[key] : undefined;
      const selectedIndex =
        selected && typeof selected.selectedIndex === 'number'
          ? selected.selectedIndex
          : typeof selected === 'number'
            ? selected
            : null;
      return { questionId: q.id, selectedIndex };
    }),
  };
}

function num(...values) {
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return null;
}

// Server result ko ek shape mein lao:
// { correct, total, accuracy, score, maxScore, alreadySubmitted,
//   resultsById: Map<questionId, {isCorrect, correctIndex,
//   correctAnswer, explanation, selectedIndex}> }
export function normalizeQuizSubmitResult(data, questions) {
  const d = data && typeof data === 'object' ? data : {};
  const rawResults = Array.isArray(d.results)
    ? d.results
    : Array.isArray(d.answers)
      ? d.answers
      : Array.isArray(d.review)
        ? d.review
        : [];
  const resultsById = new Map();
  rawResults.forEach((r, i) => {
    if (!r || typeof r !== 'object') return;
    const qid = r.questionId ?? r.id ?? (questions && questions[i] ? questions[i].id : null);
    if (qid === null || qid === undefined) return;
    resultsById.set(String(qid), {
      isCorrect: Boolean(r.isCorrect ?? r.correct ?? r.is_correct),
      correctIndex: num(r.correctIndex, r.correct_index),
      correctAnswer:
        typeof r.correctAnswer === 'string'
          ? r.correctAnswer
          : typeof r.correct_answer === 'string'
            ? r.correct_answer
            : null,
      explanation:
        typeof r.explanation === 'string' && r.explanation.trim()
          ? r.explanation
          : null,
      selectedIndex: num(r.selectedIndex, r.selected_index),
      hint: typeof r.hint === 'string' && r.hint.trim() ? r.hint : null,
    });
  });

  const total =
    num(d.total, d.totalQuestions, d.total_questions) ??
    (questions ? questions.length : rawResults.length);
  let correct = num(d.correct, d.correctAnswers, d.correctCount, d.correct_count);
  if (correct === null && resultsById.size > 0) {
    correct = [...resultsById.values()].filter((r) => r.isCorrect).length;
  }
  if (correct === null) correct = 0;
  const accuracy =
    num(d.accuracy) ?? (total > 0 ? Math.round((correct / total) * 100) : 0);

  return {
    correct,
    total,
    accuracy,
    score: num(d.score),
    maxScore: num(d.maxScore, d.max_score),
    alreadySubmitted: Boolean(d.alreadySubmitted ?? d.already_submitted),
    resultsById,
  };
}

// Bank quiz kahan se shuru ho: online = server session (progress
// server-scored), offline = local JSON practice (progress record
// nahi hota). Faisla ek jagah, test se pin.
export function bankQuizStartPlan(online) {
  return online ? 'server' : 'local';
}

// bank-quiz ka request body: sirf subject+year. Sawal/answer client
// kabhi nahi bhejta — scoring server ke bank se hoti hai.
export function buildBankQuizRequest(subject, year) {
  return { subject, year: Number(year) };
}

// Offline/server-unreachable fallback ka quizData. sessionId jaan-
// boojh kar NAHI hai (quiz.js isse client-scored samajhta hai) aur
// offlinePractice/progressRecorded flags UI ko sach bolne dete hain.
export function buildLocalBankQuizData({ subject, year, questions }) {
  return {
    subject,
    mode: 'json',
    topic: `${year} set (built-in bank)`,
    offlinePractice: true,
    progressRecorded: false,
    questions: (questions || []).map((q) => ({
      ...q,
      subject: q.subject || subject,
      hint: q.hint || 'Review the related concept carefully.',
      explanation: q.explanation || null,
    })),
    quizTitle: `${subject} — ${year} set (Built-in Bank)`,
  };
}

// Progress subject mapping: 'General' ko Chemistry mein ginna jhooth
// tha (flows audit #9). General alag bucket hai; anjaan subject bhi
// General mein jaata hai, kisi asal subject mein nahi.
export function normalizeSubject(raw) {
  const s = String(raw || '').trim();
  if (s === 'Physics' || s === 'Chemistry' || s === 'Maths') return s;
  if (s === 'Mathematics' || s === 'Math') return 'Maths';
  return 'General';
}

// Practice PYQ-style / coaching-style modes (feature sweep TOOTA):
// backend GenerateRequest.mode sirf quick|topic|full leta hai, isliye
// UI ke 'pyq'/'coaching' mode seedha bhejne par har request 422 hoti
// thi. Ab dono topic mode par map hote hain aur style topic text mein
// jaata hai — AI-generated style practice, asal paper ka dawa nahi.
export function buildGenerateQuizRequest({ subject, mode, topic }) {
  if (mode === 'pyq') {
    const year = String(topic || '').replace(/^pyq_/, '');
    return {
      subject,
      mode: 'topic',
      topic: `JEE previous year style questions ${year}`.trim(),
      quizTitle: `${subject} - PYQ-Style Practice ${year}`.trim(),
      uiMode: 'pyq',
    };
  }
  if (mode === 'coaching') {
    const institute = String(topic || '').replace(/^coaching_/, '');
    return {
      subject,
      mode: 'topic',
      topic: `${institute} style coaching test paper questions`.trim(),
      quizTitle: `${subject} - Coaching-Style Practice`,
      uiMode: 'coaching',
    };
  }
  return { subject, mode, topic, uiMode: mode };
}
