// components/QuestionList.js — P2: questions page ka Browse tab pehle
// undefined <QuestionList /> render karke crash hota tha. Ab ye asal
// local question bank (data/*.json) dikhata hai — jitne sawal hain
// utne hi, ginati ke saath. Sahi jawab highlight nahi hota.
import { useMemo, useState } from 'react';
import physicsData from '../data/physicsQuestions.json';
import chemistryData from '../data/chemistryQuestions.json';
import mathsData from '../data/mathsQuestions.json';

const flatten = (data, subject) =>
  Object.entries(data).flatMap(([year, questions]) =>
    questions.map((q) => ({ ...q, subject: q.subject || subject, year }))
  );

const ALL_QUESTIONS = [
  ...flatten(physicsData, 'Physics'),
  ...flatten(chemistryData, 'Chemistry'),
  ...flatten(mathsData, 'Maths'),
];

const SUBJECTS = ['All', 'Physics', 'Chemistry', 'Maths'];

const QuestionList = () => {
  const [subject, setSubject] = useState('All');
  const [search, setSearch] = useState('');

  const visible = useMemo(
    () =>
      ALL_QUESTIONS.filter(
        (q) =>
          (subject === 'All' || q.subject === subject) &&
          (search.trim() === '' ||
            `${q.question} ${q.topic || ''}`.toLowerCase().includes(search.trim().toLowerCase()))
      ),
    [subject, search]
  );

  return (
    <div className="rounded-lg shadow-md p-6 max-w-4xl mx-auto" style={{ background: 'var(--app-card)', color: 'var(--app-ink)', border: '1px solid var(--app-border)' }}>
      <h2 className="text-2xl font-bold mb-2">Question Bank</h2>
      <p className="mb-2" style={{ color: 'var(--app-muted)' }} role="status">
        {ALL_QUESTIONS.length} questions in the local bank
        {subject !== 'All' || search.trim() ? ` · showing ${visible.length}` : ''}.
      </p>
      <p className="mb-6" style={{ color: 'var(--app-muted)' }}>For reading and revision only — options here are not marked, and the correct answer is not shown. Use Practice to attempt questions.</p>

      <div className="flex flex-wrap gap-2 mb-4">
        {SUBJECTS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSubject(s)}
            aria-pressed={subject === s}
            style={subject === s ? { background: 'var(--app-blue)', borderColor: 'var(--app-blue)' } : { background: 'var(--app-card)', color: 'var(--app-ink)', borderColor: 'var(--app-border)' }} className={`py-2 px-3 min-h-[44px] rounded-md font-medium border focus:outline-none focus:ring-2 focus:ring-blue-500 ${
              subject === s
                ? 'text-[#FFFFFF]'
                : ''
            }`}
          >
            {s}
          </button>
        ))}
        <label htmlFor="question-search" className="sr-only">Search questions</label>
        <input
          id="question-search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search question or topic…"
          aria-describedby="question-search-help"
          style={{ background: 'var(--app-card)', color: 'var(--app-ink)', borderColor: 'var(--app-border)' }} className="flex-1 px-3 py-2 min-h-[44px] border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        {search && (
          <button type="button" onClick={() => setSearch('')} style={{ background: 'var(--app-card)', color: 'var(--app-ink)', borderColor: 'var(--app-border)' }} className="py-2 px-3 min-h-[44px] rounded-md font-medium border">
            Clear search
          </button>
        )}
        <p id="question-search-help" className="sr-only">Search filters the list below as you type. The count above announces how many questions match.</p>
      </div>

      {visible.length === 0 ? (
        <div>
          <p style={{ color: 'var(--app-muted)' }}>No questions match this filter. Try a shorter search word, or clear the filters to see the whole bank.</p>
          <button type="button" onClick={() => { setSearch(''); setSubject('All'); }} style={{ background: 'var(--app-blue)' }} className="mt-3 py-2 px-4 min-h-[44px] rounded-md font-medium text-[#FFFFFF]">
            Clear filters
          </button>
        </div>
      ) : (
        <ol className="space-y-4">
          {visible.map((q, i) => (
            <li key={`${q.subject}-${q.year}-${q.id ?? i}`} style={{ borderColor: 'var(--app-border)' }} className="border rounded-lg p-4">
              <div className="text-sm mb-1" style={{ color: 'var(--app-muted)' }}>
                {q.subject}
                {q.topic ? ` · ${q.topic}` : ''}
                {q.year ? ` · ${String(q.year) === '2026' ? 'Original practice set' : `${q.year} set`}` : ''}
              </div>
              <p className="font-medium whitespace-pre-wrap">{q.question}</p>
              {Array.isArray(q.options) && (
                <ul className="mt-2 space-y-1" style={{ color: 'var(--app-text)' }}>
                  {q.options.map((opt, j) => (
                    <li key={j}>
                      {String.fromCharCode(65 + j)}. {opt}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
};

export default QuestionList;
