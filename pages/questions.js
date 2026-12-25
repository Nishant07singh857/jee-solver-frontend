import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import { useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { ArrowLeft } from 'lucide-react';
import dynamic from 'next/dynamic';
// Tabs lazy hain: browse ka bank JSON generate tab par nahi utarta.
const AIQuestionGenerator = dynamic(() => import('../components/AIQuestionGenerator'));
const QuestionForm = dynamic(() => import('../components/QuestionForm'));
const QuestionList = dynamic(() => import('../components/QuestionList'));

const QuestionsPage = () => {
    const authState = useAuthGuard();
  const [activeTab, setActiveTab] = useState('generate');
  const router = useRouter();

  if (!isAuthReady(authState)) {
    return (
      <main role="status" className="min-h-screen bg-gray-100 py-8 text-center">
        <Head>
          <title>Questions | JEE Solver</title>
        </Head>
        <p>Checking your sign-in…</p>
      </main>
    );
  }

  return (
    <>
      <Head>
        <title>Questions | JEE Solver</title>
      </Head>
      
      <main className="min-h-screen bg-gray-100 py-8">
        <div className="max-w-6xl mx-auto px-4">
          <div className="flex flex-wrap items-center gap-3 mb-8">
            <button
              type="button"
              onClick={() => router.push('/dashboard')}
              className="flex items-center gap-2 text-blue-600 hover:text-blue-800 transition-colors bg-white px-4 py-2 rounded-lg shadow-sm"
            >
              <ArrowLeft size={18} /> Back to Dashboard
            </button>
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 flex-1 text-center sm:pr-24">Questions</h1>
          </div>
          
          {/* Tabs */}
          <div className="flex border-b border-gray-200 mb-6" role="tablist" aria-label="Question bank sections">
            <button
              type="button"
              className={`py-2 px-4 font-medium ${activeTab === 'generate' ? 'border-b-2 border-blue-500 text-blue-600' : 'text-gray-500'}`}
              id="questions-tab-generate" role="tab" aria-selected={activeTab === 'generate'} aria-controls="questions-panel-generate" tabIndex={activeTab === 'generate' ? 0 : -1} onClick={() => setActiveTab('generate')} onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const tabs = ['generate', 'add', 'browse']; const next = tabs[(tabs.indexOf('generate') + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; setActiveTab(next); document.getElementById(`questions-tab-${next}`)?.focus(); } } }
            >
              AI Generate
            </button>
            <button
              type="button"
              className={`py-2 px-4 font-medium ${activeTab === 'add' ? 'border-b-2 border-blue-500 text-blue-600' : 'text-gray-500'}`}
              id="questions-tab-add" role="tab" aria-selected={activeTab === 'add'} aria-controls="questions-panel-add" tabIndex={activeTab === 'add' ? 0 : -1} onClick={() => setActiveTab('add')} onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const tabs = ['generate', 'add', 'browse']; const next = tabs[(tabs.indexOf('add') + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; setActiveTab(next); document.getElementById(`questions-tab-${next}`)?.focus(); } } }
            >
              Add Manual (Coming Soon)
            </button>
            <button
              type="button"
              className={`py-2 px-4 font-medium ${activeTab === 'browse' ? 'border-b-2 border-blue-500 text-blue-600' : 'text-gray-500'}`}
              id="questions-tab-browse" role="tab" aria-selected={activeTab === 'browse'} aria-controls="questions-panel-browse" tabIndex={activeTab === 'browse' ? 0 : -1} onClick={() => setActiveTab('browse')} onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const tabs = ['generate', 'add', 'browse']; const next = tabs[(tabs.indexOf('browse') + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; setActiveTab(next); document.getElementById(`questions-tab-${next}`)?.focus(); } } }
            >
              Browse Questions
            </button>
          </div>
          
          {/* Content */}
          {activeTab === 'generate' && <div role="tabpanel" id="questions-panel-generate" aria-labelledby="questions-tab-generate"><AIQuestionGenerator /></div>}
          {activeTab === 'add' && <div role="tabpanel" id="questions-panel-add" aria-labelledby="questions-tab-add"><QuestionForm /></div>}
          {activeTab === 'browse' && <div role="tabpanel" id="questions-panel-browse" aria-labelledby="questions-tab-browse"><QuestionList /></div>}
        </div>
      </main>
    </>
  );
};

export default QuestionsPage;