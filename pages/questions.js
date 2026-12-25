import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import { useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { ArrowLeft } from 'lucide-react';
import dynamic from 'next/dynamic';
// Tabs lazy hain: browse ka bank JSON generate tab par nahi utarta.
// Load hote waqt blank panel nahi — skeleton + status (QQ5/G5).
const TabLoading = () => (
  <div role="status" aria-label="Loading this section">
    <p style={{ color: '#94a3b8' }}>Loading…</p>
    <div aria-hidden="true" style={{ display: 'grid', gap: 12 }}>
      <div className="skeleton" style={{ height: 48, borderRadius: 12, background: 'rgba(255,255,255,0.08)' }} />
      <div className="skeleton" style={{ height: 160, borderRadius: 12, background: 'rgba(255,255,255,0.08)' }} />
    </div>
  </div>
);
const AIQuestionGenerator = dynamic(() => import('../components/AIQuestionGenerator'), { loading: TabLoading });
const QuestionForm = dynamic(() => import('../components/QuestionForm'), { loading: TabLoading });
const QuestionList = dynamic(() => import('../components/QuestionList'), { loading: TabLoading });

const TABS = ['generate', 'add', 'browse'];

const QuestionsPage = () => {
    const authState = useAuthGuard();
  const [activeTab, setActiveTabState] = useState('generate');
  const router = useRouter();

  // ?tab= deep-link: URL se shuru, click par URL sync (QQ5).
  // Render ke dauraan state adjust (login modeParam jaisa pattern).
  const tabParam = Array.isArray(router.query.tab) ? router.query.tab[0] : router.query.tab;
  const [appliedTabParam, setAppliedTabParam] = useState(null);
  if (router.isReady && tabParam !== appliedTabParam) {
    setAppliedTabParam(tabParam);
    if (TABS.includes(tabParam)) setActiveTabState(tabParam);
  }
  const setActiveTab = (tab) => {
    setActiveTabState(tab);
    router.replace(
      { pathname: router.pathname, query: { ...router.query, tab } },
      undefined,
      { shallow: true }
    );
  };

  if (!isAuthReady(authState)) {
    return (
      <main role="status" className="min-h-screen py-8 text-center" style={{ background: 'linear-gradient(135deg,#0f172a 0%,#1e1b4b 100%)', color: '#e2e8f0' }}>
        <Head>
          <title>Questions | JEE Solver</title>
        </Head>
        <p>Checking your sign-in…</p>
        <div aria-hidden="true" className="skeleton" style={{ height: 160, maxWidth: 720, margin: '24px auto', borderRadius: 16, background: 'rgba(255,255,255,0.08)' }} />
      </main>
    );
  }

  return (
    <>
      <Head>
        <title>Questions | JEE Solver</title>
      </Head>
      
      {/* QQ1: baaki app jaisa dark system — light gray page nahi. */}
      <main className="questions-dark min-h-screen py-8" style={{ background: 'linear-gradient(135deg,#0f172a 0%,#1e1b4b 100%)', color: '#e2e8f0' }}>
        <div className="max-w-6xl mx-auto px-4">
          <div className="flex flex-wrap items-center gap-3 mb-8">
            <button
              type="button"
              onClick={() => router.push('/dashboard')}
              className="flex items-center gap-2 transition-colors px-4 py-2 rounded-lg"
              style={{ color: '#a5b4fc', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.16)', minHeight: 44 }}
            >
              <ArrowLeft size={18} /> Back to Dashboard
            </button>
            <h1 className="text-2xl sm:text-3xl font-bold flex-1 text-center sm:pr-24" style={{ color: '#f8fafc' }}>Questions</h1>
          </div>
          
          {/* Tabs */}
          <div className="flex flex-wrap border-b mb-6" style={{ borderColor: 'rgba(255,255,255,0.16)' }} role="tablist" aria-label="Question bank sections">
            <button
              type="button"
              className={`py-3 px-4 font-medium ${activeTab === 'generate' ? 'border-b-2 border-indigo-400 text-indigo-300' : 'text-slate-400'}`}
              id="questions-tab-generate" role="tab" aria-selected={activeTab === 'generate'} aria-controls="questions-panel-generate" tabIndex={activeTab === 'generate' ? 0 : -1} onClick={() => setActiveTab('generate')} onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const tabs = ['generate', 'add', 'browse']; const next = tabs[(tabs.indexOf('generate') + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; setActiveTab(next); document.getElementById(`questions-tab-${next}`)?.focus(); } } }
            >
              AI Generate
            </button>
            <button
              type="button"
              className={`py-3 px-4 font-medium ${activeTab === 'add' ? 'border-b-2 border-indigo-400 text-indigo-300' : 'text-slate-400'}`}
              id="questions-tab-add" role="tab" aria-selected={activeTab === 'add'} aria-controls="questions-panel-add" tabIndex={activeTab === 'add' ? 0 : -1} onClick={() => setActiveTab('add')} onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const tabs = ['generate', 'add', 'browse']; const next = tabs[(tabs.indexOf('add') + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; setActiveTab(next); document.getElementById(`questions-tab-${next}`)?.focus(); } } }
            >
              Add manual <span className="badge" style={{ fontSize: '0.75rem', color: '#fbbf24' }}>(coming soon)</span>
            </button>
            <button
              type="button"
              className={`py-3 px-4 font-medium ${activeTab === 'browse' ? 'border-b-2 border-indigo-400 text-indigo-300' : 'text-slate-400'}`}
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
        <style jsx global>{`
          /* Child components (AIQuestionGenerator/QuestionList/
             QuestionForm) light utilities laate hain; page shell
             dark hai toh unhe yahin dark surface par map karo
             taaki poori screen ek theme lage (QQ1). */
          .questions-dark .bg-white { background-color: rgba(30,41,59,0.85) !important; color: #e2e8f0; }
          .questions-dark .bg-gray-100, .questions-dark .bg-gray-50 { background-color: rgba(15,23,42,0.7) !important; }
          .questions-dark .text-gray-800, .questions-dark .text-gray-700 { color: #f1f5f9 !important; }
          .questions-dark .text-gray-600, .questions-dark .text-gray-500 { color: #94a3b8 !important; }
          .questions-dark .border-gray-300, .questions-dark .border-gray-200 { border-color: rgba(255,255,255,0.22) !important; }
          .questions-dark input, .questions-dark select, .questions-dark textarea {
            background-color: rgba(15,23,42,0.85); color: #f8fafc; min-height: 44px;
          }
          .questions-dark .bg-red-100 { background-color: rgba(239,68,68,0.16) !important; }
          .questions-dark .text-red-800, .questions-dark .text-red-700 { color: #fca5a5 !important; }
          .questions-dark .bg-green-100 { background-color: rgba(34,197,94,0.16) !important; }
          .questions-dark .text-green-800, .questions-dark .text-green-700 { color: #86efac !important; }
          .questions-dark .bg-green-600 { background-color: #15803d !important; }
        `}</style>
      </main>
    </>
  );
};

export default QuestionsPage;