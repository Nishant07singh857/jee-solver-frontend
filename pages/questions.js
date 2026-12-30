// pages/questions.js — Question bank. AI question generation band
// hai: sawal reviewed bank (database) se aate hain. Student yahan
// bank browse karta hai; naya sawal admin review/approve ke baad
// hi bank mein aata hai (manual add student ke liye band hai).
import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import { useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import dynamic from 'next/dynamic';
import PageHeader from '../components/PageHeader';
// Tabs lazy hain: browse ka bank JSON doosre tab par nahi utarta.
const TabLoading = () => (
  <div role="status" aria-label="Loading this section">
    <p style={{ color: 'var(--app-muted)' }}>Loading…</p>
    <div aria-hidden="true" style={{ display: 'grid', gap: 12 }}>
      <div className="skeleton" style={{ height: 48, borderRadius: 12, background: 'var(--app-card)' }} />
      <div className="skeleton" style={{ height: 160, borderRadius: 12, background: 'var(--app-card)' }} />
    </div>
  </div>
);
const QuestionForm = dynamic(() => import('../components/QuestionForm'), { loading: TabLoading });
const QuestionList = dynamic(() => import('../components/QuestionList'), { loading: TabLoading });

const TABS = [
  { id: 'browse', label: 'Browse Questions' },
  { id: 'add', label: 'Add manual' },
];

const QuestionsPage = () => {
  const authState = useAuthGuard();
  const [activeTab, setActiveTabState] = useState('browse');
  const router = useRouter();

  // ?tab= deep-link: URL se shuru, click par URL sync.
  // Purana ?tab=generate ab browse par girta hai (AI band hai).
  const tabParam = Array.isArray(router.query.tab) ? router.query.tab[0] : router.query.tab;
  const [appliedTabParam, setAppliedTabParam] = useState(null);
  if (router.isReady && tabParam !== appliedTabParam) {
    setAppliedTabParam(tabParam);
    if (TABS.some((t) => t.id === tabParam)) setActiveTabState(tabParam);
  }
  const setActiveTab = (tab) => {
    setActiveTabState(tab);
    router.replace(
      { pathname: router.pathname, query: { ...router.query, tab } },
      undefined,
      { shallow: true }
    );
  };
  const onTabKeyDown = (e, current) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const idx = TABS.findIndex((t) => t.id === current);
    const next = TABS[(idx + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length].id;
    setActiveTab(next);
    document.getElementById(`questions-tab-${next}`)?.focus();
  };

  if (!isAuthReady(authState)) {
    return (
      <main role="status" className="min-h-screen py-8 text-center" style={{ background: 'var(--app-bg-image), var(--app-bg)', color: 'var(--app-ink)' }}>
        <Head>
          <title>Questions | JEE Solver</title>
        </Head>
        <p>Checking your sign-in…</p>
        <div aria-hidden="true" className="skeleton" style={{ height: 160, maxWidth: 720, margin: '24px auto', borderRadius: 16, background: 'var(--app-card)' }} />
      </main>
    );
  }

  return (
    <>
      <Head>
        <title>Questions | JEE Solver</title>
      </Head>
      <main className="min-h-screen py-8" style={{ background: 'var(--app-bg-image), var(--app-bg)', color: 'var(--app-ink)' }}>
        <div className="page-container">
          <PageHeader
            title="Questions"
            subtitle="Browse the reviewed question bank. Questions are loaded from the database — they are not AI-generated."
            onBack={() => router.push('/dashboard')}
          />
          <div className="flex flex-wrap border-b mb-6" style={{ borderColor: 'var(--app-border)' }} role="tablist" aria-label="Question bank sections">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`py-3 px-4 font-medium ${activeTab === tab.id ? 'border-b-2 border-[var(--app-blue)] text-[var(--app-blue-text)]' : 'text-[var(--app-muted)]'}`}
                id={`questions-tab-${tab.id}`}
                role="tab"
                aria-selected={activeTab === tab.id}
                aria-controls={`questions-panel-${tab.id}`}
                tabIndex={activeTab === tab.id ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => onTabKeyDown(e, tab.id)}
              >
                {tab.label}
                {tab.id === 'add' && (
                  <span className="badge" style={{ fontSize: '0.75rem', color: 'var(--app-amber-text)' }}> (coming soon)</span>
                )}
              </button>
            ))}
          </div>
          {activeTab === 'browse' && (
            <div role="tabpanel" id="questions-panel-browse" aria-labelledby="questions-tab-browse">
              <QuestionList />
            </div>
          )}
          {activeTab === 'add' && (
            <div role="tabpanel" id="questions-panel-add" aria-labelledby="questions-tab-add">
              <QuestionForm />
            </div>
          )}
        </div>
      </main>
    </>
  );
};

export default QuestionsPage;
