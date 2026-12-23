import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import { useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { ArrowLeft } from 'lucide-react';
import AIQuestionGenerator from '../components/AIQuestionGenerator';
import QuestionForm from '../components/QuestionForm';
import QuestionList from '../components/QuestionList';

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
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 flex-1 text-center sm:pr-24">Question Bank Management</h1>
          </div>
          
          {/* Tabs */}
          <div className="flex border-b border-gray-200 mb-6" role="tablist" aria-label="Question bank sections">
            <button
              type="button"
              className={`py-2 px-4 font-medium ${activeTab === 'generate' ? 'border-b-2 border-blue-500 text-blue-600' : 'text-gray-500'}`}
              role="tab" aria-selected={activeTab === 'generate'} onClick={() => setActiveTab('generate')}
            >
              AI Generate
            </button>
            <button
              type="button"
              className={`py-2 px-4 font-medium ${activeTab === 'add' ? 'border-b-2 border-blue-500 text-blue-600' : 'text-gray-500'}`}
              role="tab" aria-selected={activeTab === 'add'} onClick={() => setActiveTab('add')}
            >
              Add Manual
            </button>
            <button
              type="button"
              className={`py-2 px-4 font-medium ${activeTab === 'browse' ? 'border-b-2 border-blue-500 text-blue-600' : 'text-gray-500'}`}
              role="tab" aria-selected={activeTab === 'browse'} onClick={() => setActiveTab('browse')}
            >
              Browse Questions
            </button>
          </div>
          
          {/* Content */}
          {activeTab === 'generate' && <AIQuestionGenerator />}
          {activeTab === 'add' && <QuestionForm />}
          {activeTab === 'browse' && <QuestionList />}
        </div>
      </main>
    </>
  );
};

export default QuestionsPage;