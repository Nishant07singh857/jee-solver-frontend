// components/AIQuestionGenerator.js — P2: pehle ye mock
// googleApiService bulata tha jo nakli sawal banata tha aur phir
// undefined storeGeneratedQuestion par crash hota tha. Ab ye asal
// backend endpoint POST /questions/generate-quiz bulata hai
// (wahi jo quiz page use karta hai) aur mile sawal dikhata hai.
// Backend difficulty nahi leta, isliye woh nakli select hata diya.
import { useState } from 'react';
import { useRouter } from 'next/router';
import { apiPost } from '../lib/apiAuth';
import { getCurrentUid } from '../lib/sessionCleanup';
import { API_BASE_URL } from '../lib/config';
import { apiErrorMessage } from '../lib/backendError';

const AIQuestionGenerator = () => {
  const router = useRouter();
  const [topic, setTopic] = useState('');
  const [subject, setSubject] = useState('Physics');
  const [isGenerating, setIsGenerating] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [topicError, setTopicError] = useState('');

  const TOPIC_EXAMPLES = {
    Physics: 'e.g. Thermodynamics, Rotational mechanics',
    Chemistry: 'e.g. Organic chemistry, Chemical bonding',
    Maths: 'e.g. Calculus, Probability',
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!topic.trim()) {
      setTopicError('Enter a topic first, for example Thermodynamics.');
      return;
    }
    setTopicError('');

    setIsGenerating(true);
    setResult(null);
    setError('');

    try {
      const res = await apiPost(`${API_BASE_URL}/questions/generate-quiz`, {
        subject,
        mode: 'topic',
        topic: topic.trim(),
      });
      setResult(res.data);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not generate questions. Please try again.'));
    } finally {
      setIsGenerating(false);
    }
  };

  const questions = result?.questions || [];

  return (
    <div className="bg-white rounded-lg shadow-md p-6 max-w-2xl mx-auto">
      <h2 className="text-2xl font-bold mb-2 text-gray-800">Generate questions with AI</h2>
      <p className="text-gray-600 mb-6">Pick a subject and topic. The AI builds a practice set you can start right away — it usually takes a few seconds.</p>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="ai-topic" className="block text-sm font-medium text-gray-700 mb-1">Topic *</label>
          <input
            id="ai-topic"
            type="text"
            value={topic}
            onChange={(e) => { setTopic(e.target.value); if (topicError) setTopicError(''); }}
            required
            maxLength={200}
            aria-invalid={Boolean(topicError)}
            aria-describedby={topicError ? 'ai-topic-error ai-topic-help' : 'ai-topic-help'}
            placeholder={TOPIC_EXAMPLES[subject]}
            className="w-full px-3 py-2 min-h-[44px] border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <p id="ai-topic-help" className="text-sm text-gray-600 mt-1">One topic at a time works best. Questions stay hidden until you start, unless you open the preview.</p>
          {topicError && <p id="ai-topic-error" role="alert" className="text-sm text-red-700 mt-1">{topicError}</p>}
        </div>

        <div>
          <label htmlFor="ai-subject" className="block text-sm font-medium text-gray-700 mb-1">Subject</label>
          <select
            id="ai-subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full px-3 py-2 min-h-[44px] border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="Physics">Physics</option>
            <option value="Chemistry">Chemistry</option>
            <option value="Maths">Mathematics</option>
          </select>
        </div>

        <button
          type="submit"
          disabled={isGenerating}
          aria-busy={isGenerating}
          className="w-full py-2 px-4 min-h-[44px] bg-blue-700 text-[#FFFFFF] font-medium rounded-md hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
        >
          {isGenerating ? 'Generating questions…' : 'Generate questions'}
        </button>
      </form>

      {error && (
        <div role="alert" className="mt-6 bg-red-100 p-4 rounded-lg">
          <h3 className="text-red-800 font-bold">Could not generate questions</h3>
          <p className="text-red-700">{error}</p>
          <p className="text-red-700">Your topic is still filled in — tap Generate questions to try again.</p>
        </div>
      )}

      {result && !error && (
        <div className="mt-6">
          <div role="status" className="bg-green-100 p-4 rounded-lg mb-4">
            <h3 className="text-green-800 font-bold">{questions.length} question{questions.length === 1 ? '' : 's'} ready</h3>
            <p className="text-green-700">{result.quizTitle || result.message || ''}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              // Generated session ko asal quiz flow mein le jao:
              // attempt + server scoring + result history sab wahi.
              sessionStorage.setItem('currentQuiz', JSON.stringify({ ...result, ownerUid: getCurrentUid() }));
              router.push('/quiz');
            }}
            className="w-full py-2 px-4 mb-4 min-h-[44px] bg-green-700 text-[#FFFFFF] font-medium rounded-md hover:bg-green-800 focus:outline-none focus:ring-2 focus:ring-green-500"
          >
            Start this quiz
          </button>
          <details>
            <summary className="cursor-pointer font-medium text-gray-700 min-h-[44px] flex items-center">
              Preview questions and options (spoiler — try the quiz first)
            </summary>
          <ol className="space-y-4 mt-4">
            {questions.map((q, i) => (
              <li key={q.id ?? i} className="border border-gray-200 rounded-lg p-4">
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
          </details>
        </div>
      )}
    </div>
  );
};

export default AIQuestionGenerator;
