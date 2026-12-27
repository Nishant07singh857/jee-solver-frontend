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
    <div className="bg-white rounded-lg shadow-md p-6 max-w-4xl mx-auto">
      <h2 className="text-2xl font-bold mb-2 text-gray-800">Question Bank</h2>
      <p className="text-gray-600 mb-2" role="status">
        {ALL_QUESTIONS.length} questions in the local bank
        {subject !== 'All' || search.trim() ? ` · showing ${visible.length}` : ''}.
      </p>
      <p className="text-gray-600 mb-6">For reading and revision only — options here are not marked, and the correct answer is not shown. Use Practice to attempt questions.</p>

      <div className="flex flex-wrap gap-2 mb-4">
        {SUBJECTS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSubject(s)}
            aria-pressed={subject === s}
            className={`py-2 px-3 min-h-[44px] rounded-md font-medium border focus:outline-none focus:ring-2 focus:ring-blue-500 ${
              subject === s
                ? 'bg-blue-600 text-[#FFFFFF] border-blue-600'
                : 'bg-white text-gray-700 border-gray-300'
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
          className="flex-1 px-3 py-2 min-h-[44px] border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        {search && (
          <button type="button" onClick={() => setSearch('')} className="py-2 px-3 min-h-[44px] rounded-md font-medium border bg-white text-gray-700 border-gray-300">
            Clear search
          </button>
        )}
        <p id="question-search-help" className="sr-only">Search filters the list below as you type. The count above announces how many questions match.</p>
      </div>

      {visible.length === 0 ? (
        <div>
          <p className="text-gray-600">No questions match this filter. Try a shorter search word, or clear the filters to see the whole bank.</p>
          <button type="button" onClick={() => { setSearch(''); setSubject('All'); }} className="mt-3 py-2 px-4 min-h-[44px] rounded-md font-medium bg-blue-700 text-[#FFFFFF] hover:bg-blue-800">
            Clear filters
          </button>
        </div>
      ) : (
        <ol className="space-y-4">
          {visible.map((q, i) => (
            <li key={`${q.subject}-${q.year}-${q.id ?? i}`} className="border border-gray-200 rounded-lg p-4">
              <div className="text-sm text-gray-600 mb-1">
                {q.subject}
                {q.topic ? ` · ${q.topic}` : ''}
                {q.year ? ` · ${q.year}` : ''}
              </div>
              <p className="text-gray-800 font-medium whitespace-pre-wrap">{q.question}</p>
              {Array.isArray(q.options) && (
                <ul className="mt-2 space-y-1 text-gray-700">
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
