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

const AIQuestionGenerator = () => {
  const router = useRouter();
  const [topic, setTopic] = useState('');
  const [subject, setSubject] = useState('Physics');
  const [isGenerating, setIsGenerating] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!topic.trim()) {
      setError('Please enter a topic');
      return;
    }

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
      setError(
        err.code === 'AUTH_REQUIRED'
          ? err.message
          : err.response?.data?.detail || 'Could not generate questions. Please try again.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const questions = result?.questions || [];

  return (
    <div className="bg-white rounded-lg shadow-md p-6 max-w-2xl mx-auto">
      <h2 className="text-2xl font-bold mb-6 text-gray-800">Generate Questions with AI</h2>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="ai-topic" className="block text-sm font-medium text-gray-700 mb-1">Topic *</label>
          <input
            id="ai-topic"
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            required
            placeholder="e.g., Thermodynamics, Calculus, Organic Chemistry"
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label htmlFor="ai-subject" className="block text-sm font-medium text-gray-700 mb-1">Subject</label>
          <select
            id="ai-subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="Physics">Physics</option>
            <option value="Chemistry">Chemistry</option>
            <option value="Maths">Mathematics</option>
          </select>
        </div>

        <button
          type="submit"
          disabled={isGenerating}
          className="w-full py-2 px-4 bg-blue-600 text-white font-medium rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
        >
          {isGenerating ? 'Generating…' : 'Generate Questions'}
        </button>
      </form>

      {error && (
        <div role="alert" className="mt-6 bg-red-100 p-4 rounded-lg">
          <h3 className="text-red-800 font-bold">✗ Error</h3>
          <p className="text-red-700">{error}</p>
        </div>
      )}

      {result && !error && (
        <div className="mt-6">
          <div role="status" className="bg-green-100 p-4 rounded-lg mb-4">
            <h3 className="text-green-800 font-bold">✓ {questions.length} question(s) ready</h3>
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
            className="w-full py-2 px-4 mb-4 bg-green-600 text-white font-medium rounded-md hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500"
          >
            Start this quiz
          </button>
          <ol className="space-y-4">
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
        </div>
      )}
    </div>
  );
};

export default AIQuestionGenerator;
