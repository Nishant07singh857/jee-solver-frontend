import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import { validatePhotoFile, validatePhotoDimensions, PHOTO_ACCEPT } from '../lib/photoValidation';
import { useState, useRef } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { apiPost } from '../lib/apiAuth';
import { API_BASE_URL } from '../lib/config';
import { apiErrorMessage } from '../lib/backendError';
import { toast } from '../lib/toast';


// ── Shared Upload Component ─────────────────────────────────────────────────
const UploadZone = ({ preview, onFile, onReset, dragOver, setDragOver, onInvalid }) => {
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const acceptFile = async (f) => {
    const check = validatePhotoFile(f);
    if (!check.ok) { if (onInvalid) onInvalid(check.error); return; }
    const dimCheck = await validatePhotoDimensions(f);
    if (!dimCheck.ok) { if (onInvalid) onInvalid(dimCheck.error); return; }
    onFile(f);
  };
  const handleDrop = (e) => {
    e.preventDefault(); setDragOver(false);
    acceptFile(e.dataTransfer.files[0]);
  };
  return (
    <div>
      <div
        role={preview ? undefined : 'button'}
        tabIndex={preview ? undefined : 0}
        aria-label={preview ? undefined : 'Upload a question photo. Press Enter to choose a PNG, JPG or WebP file.'}
        onKeyDown={(e) => { if (!preview && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); fileInputRef.current?.click(); } }}
        onPaste={(e) => { const f = e.clipboardData?.files?.[0]; if (f) { e.preventDefault(); acceptFile(f); } }}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={() => !preview && fileInputRef.current?.click()}
        style={{
          border: `2px dashed ${dragOver ? '#a78bfa' : preview ? 'rgba(167,139,250,0.4)' : 'rgba(255,255,255,0.12)'}`,
          borderRadius: '20px', padding: preview ? '20px' : '48px 20px',
          textAlign: 'center', cursor: preview ? 'default' : 'pointer',
          background: dragOver ? 'rgba(167,139,250,0.05)' : 'rgba(255,255,255,0.02)',
          transition: 'all 0.3s', marginBottom: '16px'
        }}
      >
        {preview ? (
          <div>
            {/* User-uploaded blob/data preview: dimensions unknown, next/image optimize nahi kar sakta. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Your uploaded problem" style={{ maxWidth: '100%', maxHeight: '320px', borderRadius: '14px', objectFit: 'contain', boxShadow: '0 8px 32px rgba(0,0,0,0.4)' }} />
            <div style={{ marginTop: '14px', display: 'flex', justifyContent: 'center', gap: '10px' }}>
              <button type="button" onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }} style={{ minHeight: 44, padding: '10px 18px', background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '10px', color: 'var(--app-text)', cursor: 'pointer', fontSize: '0.9rem' }}>Change photo</button>
              <button type="button" onClick={(e) => { e.stopPropagation(); onReset(); toast('Photo removed. Upload another whenever you are ready.', 'success'); }} style={{ minHeight: 44, padding: '10px 18px', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '10px', color: 'var(--app-alert)', cursor: 'pointer', fontSize: '0.9rem' }}>Remove photo</button>
            </div>
          </div>
        ) : (
          <div>
            <div aria-hidden="true" style={{ fontSize: '3.5rem', marginBottom: '12px' }}>📷</div>
            <div style={{ color: 'var(--app-ink)', fontSize: '1.1rem', fontWeight: 600, marginBottom: '6px' }}>Drop your question image here</div>
            <div style={{ color: 'var(--app-muted)', fontSize: '0.9rem', marginBottom: '16px' }}>or paste it (Ctrl+V), or choose below · PNG, JPG or WebP, max 10MB</div>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
              <button type="button" onClick={(e) => { e.stopPropagation(); cameraInputRef.current?.click(); }}
                style={{ minHeight: 48, padding: '12px 20px', borderRadius: '12px', border: 'none', background: 'var(--app-blue)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                Take a photo
              </button>
              <button type="button" onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
                style={{ minHeight: 48, padding: '12px 20px', borderRadius: '12px', border: '1px solid var(--app-border)', background: 'transparent', color: 'var(--app-ink)', fontWeight: 700, cursor: 'pointer' }}>
                Choose from gallery
              </button>
            </div>
          </div>
        )}
      </div>
      <input ref={fileInputRef} type="file" aria-label="Upload a photo of your problem" accept={PHOTO_ACCEPT} onChange={(e) => {
        acceptFile(e.target.files[0]);
        e.target.value = '';
      }} style={{ display: 'none' }} />
      <input ref={cameraInputRef} type="file" aria-label="Take a photo of your problem" accept={PHOTO_ACCEPT} capture="environment" onChange={(e) => {
        acceptFile(e.target.files[0]);
        e.target.value = '';
      }} style={{ display: 'none' }} />
    </div>
  );
};

// ── Spinner ─────────────────────────────────────────────────────────────────
const Spinner = () => (
  <span style={{ width: '18px', height: '18px', border: '3px solid var(--app-border)', borderTopColor: '#fff', borderRadius: '50%', display: 'inline-block', animation: 'spin 0.8s linear infinite', marginRight: '10px' }} />
);

// ── Format Solution Text ─────────────────────────────────────────────────────
const FormatText = ({ text }) => {
  if (!text) return null;
  return (
    <div>
      {text.split('\n').map((line, i) => {
        if (!line.trim()) return <div key={i} style={{ height: '8px' }} />;
        if (line.startsWith('**') && line.endsWith('**'))
          return <h3 key={i} style={{ color: 'var(--app-blue-text)', fontWeight: 700, marginTop: '14px', marginBottom: '4px', fontSize: '1rem', overflowWrap: 'anywhere' }}>{line.replace(/\*\*/g, '')}</h3>;
        if (line.includes('**')) {
          const parts = line.split('**');
          return <div key={i} style={{ color: 'var(--app-text)', lineHeight: 1.8, overflowWrap: 'anywhere' }}>{parts.map((p, j) => j % 2 === 1 ? <strong key={j} style={{ color: 'var(--app-ink)' }}>{p}</strong> : p)}</div>;
        }
        return <div key={i} style={{ color: 'var(--app-text)', lineHeight: 1.8, overflowWrap: 'anywhere' }}>{line}</div>;
      })}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// TAB 1: Instant Doubt Solver (calls solutions/solve-image)
// ═══════════════════════════════════════════════════════════════════════════════
const DoubtSolverTab = ({ file, setFile, preview, setPreview }) => {
  const [result, setResult] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const generationRef = useRef(0);

  const handleFile = (f) => { setFile(f); setResult(''); setError(''); const r = new FileReader(); r.onload = e => setPreview(e.target.result); r.readAsDataURL(f); };
  const reset = () => { setFile(null); setPreview(null); setResult(''); setError(''); };

  const solve = async () => {
    if (!file) return;
    const generation = ++generationRef.current;
    setLoading(true); setError(''); setResult('');
    try {
      const fd = new FormData(); fd.append('file', file);
      const res = await apiPost(`${API_BASE_URL}/solutions/solve-image`, fd, { timeout: 60000 });
      if (generation !== generationRef.current) return;
      const answer = res.data.solution || res.data.feedback || '';
      if (!String(answer).trim()) throw new Error('The AI returned an empty response. Please try again with a clearer photo.');
      setResult(answer);
    } catch (e) { const msg = apiErrorMessage(e, 'That photo could not be solved. Check your connection, or try a clearer, well-lit photo.'); setError(msg); toast(msg, 'error'); }
    finally { if (generation === generationRef.current) setLoading(false); }
  };

  return (
    <div>
      <UploadZone preview={preview} onFile={handleFile} onReset={reset} dragOver={dragOver} setDragOver={setDragOver} onInvalid={setError} />
      {error && <div role="alert" style={{ color: 'var(--app-alert)', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '12px', padding: '12px 16px', marginBottom: '14px', fontSize: '0.9rem' }}>{error}</div>}
      {!preview && (
        <p role="status" style={{ color: 'var(--app-muted)', fontSize: '0.9rem', textAlign: 'center' }}>
          Add a photo first — the solve button appears here.
        </p>
      )}
      {preview && !result && (
        <button type="button" onClick={solve} disabled={loading} style={{ width: '100%', padding: '16px', background: loading ? 'rgba(37, 99, 235,0.3)' : 'linear-gradient(135deg, var(--app-blue), var(--app-blue))', border: 'none', borderRadius: '14px', color: '#fff', fontSize: '1rem', fontWeight: 700, cursor: loading ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {loading && <Spinner />}{loading ? 'AI is reading your image — usually under a minute…' : 'Solve my doubt'}
        </button>
      )}
      {loading && (
        <button type="button" onClick={() => { generationRef.current += 1; setLoading(false); toast('Cancelled. Your photo is still here — solve whenever you are ready.', 'success'); }}
          style={{ width: '100%', minHeight: 48, marginTop: '10px', padding: '12px', background: 'transparent', border: '1px solid var(--app-border)', borderRadius: '14px', color: 'var(--app-ink)', fontWeight: 700, cursor: 'pointer' }}>
          Cancel
        </button>
      )}
      {result && (
        <div role="status" aria-live="polite" style={{ background: 'var(--app-card)', border: '1px solid rgba(37, 99, 235,0.25)', borderRadius: '18px', padding: 'clamp(16px, 4.5vw, 24px)', overflowWrap: 'anywhere', marginTop: '16px' }}>
          <h2 style={{ color: 'var(--app-blue-text)', fontWeight: 700, margin: '0 0 16px', fontSize: '1.05rem' }}>Solution</h2>
          <FormatText text={result} />
          <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(result); toast('Copied. Paste it into your notes.', 'success'); } catch { toast('Copy did not work in this browser. Select the text manually.', 'error'); } }} style={{ marginTop: '20px', marginRight: '10px', minHeight: 48, padding: '12px 24px', background: 'var(--app-blue)', border: 'none', borderRadius: '12px', color: '#fff', cursor: 'pointer', fontSize: '0.95rem', fontWeight: 700 }}>Copy solution</button>
          <button type="button" onClick={reset} style={{ marginTop: '20px', minHeight: 48, padding: '12px 24px', background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '12px', color: 'var(--app-ink)', cursor: 'pointer', fontSize: '0.95rem', fontWeight: 600 }}>Try another photo</button>
        </div>
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// TAB 2: NCERT-style AI solution (grounded only when backend says so)
// ═══════════════════════════════════════════════════════════════════════════════
const NCERTSolverTab = ({ file, setFile, preview, setPreview }) => {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const generationRef = useRef(0);

  const handleFile = (f) => { setFile(f); setResult(null); setError(''); const r = new FileReader(); r.onload = e => setPreview(e.target.result); r.readAsDataURL(f); };
  const reset = () => { setFile(null); setPreview(null); setResult(null); setError(''); };

  const solve = async () => {
    if (!file) return;
    const generation = ++generationRef.current;
    setLoading(true); setError(''); setResult(null);
    try {
      const fd = new FormData(); fd.append('file', file);
      const res = await apiPost(`${API_BASE_URL}/rag/photo-solve`, fd, { timeout: 60000 });
      if (generation !== generationRef.current) return;
      if (!res.data?.solution || !String(res.data.solution).trim()) throw new Error('The AI returned an empty response. Please try again with a clearer photo.');
      setResult(res.data);
    } catch (e) { const msg = apiErrorMessage(e, 'That photo could not be solved. Check your connection, or try a clearer, well-lit photo.'); setError(msg); toast(msg, 'error'); }
    finally { if (generation === generationRef.current) setLoading(false); }
  };

  return (
    <div>
      <UploadZone preview={preview} onFile={handleFile} onReset={reset} dragOver={dragOver} setDragOver={setDragOver} onInvalid={setError} />
      {error && <div role="alert" style={{ color: 'var(--app-alert)', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '12px', padding: '12px 16px', marginBottom: '14px', fontSize: '0.9rem' }}>{error}</div>}
      {!preview && (
        <p role="status" style={{ color: 'var(--app-muted)', fontSize: '0.9rem', textAlign: 'center' }}>
          Add a photo first — the solve button appears here.
        </p>
      )}
      {preview && !result && (
        <button type="button" onClick={solve} disabled={loading} style={{ width: '100%', padding: '16px', background: loading ? 'rgba(245,158,11,0.2)' : 'linear-gradient(135deg, #b45309, #92400e)' /* white AA */, border: 'none', borderRadius: '14px', color: '#fff', fontSize: '1rem', fontWeight: 700, cursor: loading ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {loading && <Spinner />}{loading ? 'AI is solving your question — usually under a minute…' : 'Find NCERT-style solution'}
        </button>
      )}
      {loading && (
        <button type="button" onClick={() => { generationRef.current += 1; setLoading(false); toast('Cancelled. Your photo is still here — solve whenever you are ready.', 'success'); }}
          style={{ width: '100%', minHeight: 48, marginTop: '10px', padding: '12px', background: 'transparent', border: '1px solid var(--app-border)', borderRadius: '14px', color: 'var(--app-ink)', fontWeight: 700, cursor: 'pointer' }}>
          Cancel
        </button>
      )}
      {result && (
        <div>
          <div style={{ display: 'flex', gap: '10px', marginBottom: '14px', flexWrap: 'wrap' }}>
            <span style={{ background: result.ncert_grounded ? 'rgba(16,185,129,0.15)' : 'rgba(245,158,11,0.15)', border: `1px solid ${result.ncert_grounded ? '#10b981' : '#f59e0b'}`, borderRadius: '20px', padding: '4px 14px', color: result.ncert_grounded ? 'var(--app-teal)' : 'var(--app-amber-text)', fontSize: '0.8rem', fontWeight: 700 }}>
              {result.message}
            </span>
          </div>
          <div style={{ background: 'rgba(37, 99, 235,0.08)', border: '1px solid rgba(37, 99, 235,0.2)', borderRadius: '14px', padding: '16px', marginBottom: '14px' }}>
            <h3 style={{ color: 'var(--app-blue-text)', fontSize: '0.9rem', fontWeight: 700, margin: '0 0 6px' }}>Question detected</h3>
            <div style={{ color: 'var(--app-ink)', fontSize: '0.95rem', lineHeight: 1.7, overflowWrap: 'anywhere', minWidth: 0 }}>{result.extracted_question}</div>
          </div>
          <div role="status" aria-live="polite" style={{ background: 'var(--app-card)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: '18px', padding: 'clamp(16px, 4.5vw, 24px)', overflowWrap: 'anywhere' }}>
            <h2 style={{ color: 'var(--app-amber-text)', fontWeight: 700, margin: '0 0 16px', fontSize: '1.05rem' }}>{result.ncert_grounded ? 'NCERT-grounded solution' : 'AI solution (not textbook-verified)'}</h2>
            <FormatText text={result.solution} />
            <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(result.solution); toast('Copied. Paste it into your notes.', 'success'); } catch { toast('Copy did not work in this browser. Select the text manually.', 'error'); } }} style={{ marginTop: '20px', marginRight: '10px', minHeight: 48, padding: '12px 24px', background: 'var(--app-blue)', border: 'none', borderRadius: '12px', color: '#fff', cursor: 'pointer', fontSize: '0.95rem', fontWeight: 700 }}>Copy solution</button>
          </div>
          <button type="button" onClick={reset} style={{ marginTop: '16px', minHeight: 48, padding: '12px 24px', background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '12px', color: 'var(--app-ink)', cursor: 'pointer', fontSize: '0.95rem', fontWeight: 600 }}>Try another photo</button>
        </div>
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// TAB 3: Mistake Finder (AI finds exact wrong step)
// ═══════════════════════════════════════════════════════════════════════════════
const MistakeFinderTab = ({ file, setFile, preview, setPreview }) => {
  const [result, setResult] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const generationRef = useRef(0);

  const handleFile = (f) => { setFile(f); setResult(''); setError(''); const r = new FileReader(); r.onload = e => setPreview(e.target.result); r.readAsDataURL(f); };
  const reset = () => { setFile(null); setPreview(null); setResult(''); setError(''); };

  const findMistake = async () => {
    if (!file) return;
    const generation = ++generationRef.current;
    setLoading(true); setError(''); setResult('');
    try {
      const fd = new FormData(); fd.append('file', file);
      // Uses examiner endpoint with strict mistake-finding mode
      const res = await apiPost(`${API_BASE_URL}/examiner/check-attempt`, fd, { timeout: 60000 });
      if (generation !== generationRef.current) return;
      if (!res.data.feedback || !String(res.data.feedback).trim()) throw new Error('The AI returned an empty response. Please try again with a clearer photo.');
      setResult(res.data.feedback);
    } catch (e) { const msg = apiErrorMessage(e, 'That photo could not be solved. Check your connection, or try a clearer, well-lit photo.'); setError(msg); toast(msg, 'error'); }
    finally { if (generation === generationRef.current) setLoading(false); }
  };

  return (
    <div>
      <div style={{ background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '14px', padding: '12px 18px', marginBottom: '20px' }}>
        <p style={{ color: 'var(--app-alert)', margin: 0, fontSize: '0.9rem' }}><strong>How to use:</strong> Upload a photo of your <strong>handwritten solution attempt</strong>. AI will point to the step where the mistake starts.</p>
      </div>
      <UploadZone preview={preview} onFile={handleFile} onReset={reset} dragOver={dragOver} setDragOver={setDragOver} onInvalid={setError} />
      {error && <div role="alert" style={{ color: 'var(--app-alert)', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '12px', padding: '12px 16px', marginBottom: '14px', fontSize: '0.9rem' }}>{error}</div>}
      {!preview && (
        <p role="status" style={{ color: 'var(--app-muted)', fontSize: '0.9rem', textAlign: 'center' }}>
          Add a photo first — the solve button appears here.
        </p>
      )}
      {preview && !result && (
        <button type="button" onClick={findMistake} disabled={loading} style={{ width: '100%', padding: '16px', background: loading ? 'rgba(239,68,68,0.2)' : 'linear-gradient(135deg, #b91c1c, #991b1b)' /* white AA */, border: 'none', borderRadius: '14px', color: '#fff', fontSize: '1rem', fontWeight: 700, cursor: loading ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {loading && <Spinner />}{loading ? 'AI is checking your work — usually under a minute…' : 'Find my mistake'}
        </button>
      )}
      {loading && (
        <button type="button" onClick={() => { generationRef.current += 1; setLoading(false); toast('Cancelled. Your photo is still here — solve whenever you are ready.', 'success'); }}
          style={{ width: '100%', minHeight: 48, marginTop: '10px', padding: '12px', background: 'transparent', border: '1px solid var(--app-border)', borderRadius: '14px', color: 'var(--app-ink)', fontWeight: 700, cursor: 'pointer' }}>
          Cancel
        </button>
      )}
      {result && (
        <div role="status" aria-live="polite" style={{ background: 'var(--app-card)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: '18px', padding: 'clamp(16px, 4.5vw, 24px)', overflowWrap: 'anywhere', marginTop: '16px' }}>
          <h2 style={{ color: 'var(--app-alert)', fontWeight: 700, margin: '0 0 16px', fontSize: '1.05rem' }}>Mistake analysis</h2>
          <FormatText text={result} />
          <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(result); toast('Copied. Paste it into your notes.', 'success'); } catch { toast('Copy did not work in this browser. Select the text manually.', 'error'); } }} style={{ marginTop: '20px', marginRight: '10px', minHeight: 48, padding: '12px 24px', background: 'var(--app-blue)', border: 'none', borderRadius: '12px', color: '#fff', cursor: 'pointer', fontSize: '0.95rem', fontWeight: 700 }}>Copy solution</button>
          <button type="button" onClick={reset} style={{ marginTop: '20px', minHeight: 48, padding: '12px 24px', background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '12px', color: 'var(--app-ink)', cursor: 'pointer', fontSize: '0.95rem', fontWeight: 600 }}>Try another photo</button>
        </div>
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN PAGE - All-in-One Photo AI Hub
// ═══════════════════════════════════════════════════════════════════════════════
const TABS = [
  { id: 'doubt',   icon: '🎯', label: 'Photo solver',    sub: 'Get step-by-step AI solution',  color: 'var(--app-blue)' },
  { id: 'ncert',   icon: '📚', label: 'NCERT solution',    sub: 'NCERT-style AI answer; grounding shown after solving', color: 'var(--app-amber-text)' },
  { id: 'mistake', icon: '🔬', label: 'Mistake finder',    sub: 'Find exact error in your attempt', color: '#ef4444' },
];

export default function PhotoAIHub() {
  const authState = useAuthGuard();
  // P2: ?tab=ncert|doubt|mistake se seedha woh tab khulta hai —
  // purana /photo-solver page yahin redirect hota hai (uski ekmatra
  // feature, NCERT photo solve, is hub ka 'ncert' tab hai).
  const router = useRouter();
  const queryTab = TABS.some((t) => t.id === router.query.tab) ? router.query.tab : 'doubt';
  const [tabOverride, setTabOverride] = useState(null);
  const activeTab = tabOverride ?? queryTab;
  const setActiveTab = (tab) => {
    setTabOverride(tab);
    // PA2: tab URL mein bhi — deep-link/back sahi kaam kare.
    router.replace(
      { pathname: router.pathname, query: { ...router.query, tab } },
      undefined,
      { shallow: true }
    );
  };
  // PA4: ek photo teeno tabs mein share — dobara upload nahi.
  const [sharedFile, setSharedFile] = useState(null);
  const [sharedPreview, setSharedPreview] = useState(null);
  const sharedPhoto = {
    file: sharedFile, setFile: setSharedFile,
    preview: sharedPreview, setPreview: setSharedPreview,
  };

  if (!isAuthReady(authState)) {
    return (
      <main role="status" style={{ minHeight: '100vh', background: 'var(--app-bg)', color: 'var(--app-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Inter', sans-serif", padding: 24, textAlign: 'center' }}>
        <Head>
          <title>Photo AI hub | JEE Solver</title>
        </Head>
        <p>Checking your sign-in…</p>
      </main>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg, var(--app-bg) 0%, var(--app-bg) 60%, var(--app-bg) 100%)', fontFamily: "'Inter', sans-serif" }}>
      <Head>
        <title>Photo AI hub | JEE Solver</title>
        <meta name="description" content="All-in-one photo upload AI: solve doubts, find mistakes, get NCERT-style AI solutions" />
      </Head>

      {/* Nav */}
      <nav style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px', flexWrap: 'wrap', gap: '10px', borderBottom: '1px solid rgba(255,255,255,0.07)', backdropFilter: 'blur(12px)', position: 'sticky', top: 0, zIndex: 100, background: 'var(--app-card)' }}>
        <Link href="/dashboard" style={{ display: 'flex', alignItems: 'center', gap: '10px', textDecoration: 'none', minHeight: 44, padding: '4px 2px' }}>
          <span aria-hidden="true" style={{ fontSize: '1.5rem' }}>🧠</span>
          <span style={{ color: 'var(--app-ink)', fontWeight: 800, fontSize: '1.1rem' }}>JEE Solver</span>
        </Link>
        <div style={{ display: 'flex', gap: '10px' }}>
          <Link href="/ncert-mock" className="tap-target" style={{ color: 'var(--app-blue-text)', textDecoration: 'none', fontSize: '0.85rem', fontWeight: 600, padding: '6px 14px', borderRadius: '20px', background: 'rgba(37, 99, 235,0.12)', border: '1px solid rgba(37, 99, 235,0.25)' }}>Mock test</Link>
          <Link href="/dashboard" className="tap-target" style={{ color: 'var(--app-muted)', textDecoration: 'none', fontSize: '0.85rem', fontWeight: 600, padding: '6px 14px', borderRadius: '20px', background: 'var(--app-card)', border: '1px solid var(--app-border)' }}>← Dashboard</Link>
        </div>
      </nav>

      <main style={{ maxWidth: '780px', margin: '0 auto', padding: '40px 20px' }}>
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '40px' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', background: 'rgba(167,139,250,0.12)', border: '1px solid rgba(167,139,250,0.35)', borderRadius: '50px', padding: '8px 22px', marginBottom: '20px' }}>
            <span aria-hidden="true" style={{ fontSize: '18px' }}>📸</span>
            <span style={{ color: 'var(--app-blue-text)', fontSize: '13px', fontWeight: 700, letterSpacing: '0.12em' }}>Photo AI hub</span>
          </div>
          <h1 style={{ fontSize: 'clamp(2rem, 5vw, 3.2rem)', fontWeight: 900, background: 'linear-gradient(135deg, var(--app-navy) 30%, var(--app-blue-text))', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', margin: '0 0 12px' }}>
            All-in-one photo solver
          </h1>
          <p style={{ color: 'var(--app-muted)', fontSize: '1.05rem', maxWidth: '520px', margin: '0 auto' }}>
            Upload a Physics, Chemistry or Maths question photo (PNG, JPG or WebP) and choose what you want — AI answer, NCERT-style solution, or mistake analysis.
          </p>
        </div>

        {/* Tabs */}
        <div className="photo-ai-mode-grid" role="tablist" aria-label="Photo AI modes">
          {TABS.map(tab => (
            <button type="button" key={tab.id} role="tab" id={`photo-ai-tab-${tab.id}`} aria-selected={activeTab === tab.id} aria-controls={`photo-ai-panel-${tab.id}`} tabIndex={activeTab === tab.id ? 0 : -1} onClick={() => setActiveTab(tab.id)} onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') { e.preventDefault(); const idx = TABS.findIndex((t) => t.id === tab.id); const nextIdx = e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : (idx + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length; const next = TABS[nextIdx].id; setActiveTab(next); document.getElementById(`photo-ai-tab-${next}`)?.focus(); } }} style={{
              padding: '16px 6px', borderRadius: '16px', minWidth: 0, border: `1.5px solid ${activeTab === tab.id ? tab.color : 'var(--app-border)'}`,
              background: activeTab === tab.id ? `${tab.color}18` : 'rgba(255,255,255,0.03)',
              cursor: 'pointer', textAlign: 'center', transition: 'all 0.25s',
              boxShadow: activeTab === tab.id ? `0 0 20px ${tab.color}30` : 'none',
            }}>
              <div aria-hidden="true" style={{ fontSize: '1.8rem', marginBottom: '6px' }}>{tab.icon}</div>
              <div style={{ color: activeTab === tab.id ? 'var(--app-ink)' : 'var(--app-muted)', fontWeight: 700, fontSize: '0.9rem', marginBottom: '4px' }}>{tab.label}</div>
              <div style={{ color: 'var(--app-muted)', fontSize: '0.8rem', lineHeight: 1.4 }}>{tab.sub}</div>
            </button>
          ))}
        </div>

        {/* Active Tab Panel */}
        <div style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '22px', padding: 'clamp(16px, 5vw, 28px)', backdropFilter: 'blur(16px)' }}>
          {/* Tab Label */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '24px', paddingBottom: '20px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
            <span aria-hidden="true" style={{ fontSize: '1.5rem' }}>{TABS.find(t => t.id === activeTab)?.icon}</span>
            <div>
              <h2 style={{ color: 'var(--app-ink)', fontWeight: 700, fontSize: '1.1rem', margin: 0 }}>{TABS.find(t => t.id === activeTab)?.label}</h2>
              <div style={{ color: 'var(--app-muted)', fontSize: '0.82rem' }}>{TABS.find(t => t.id === activeTab)?.sub}</div>
            </div>
          </div>

          <div role="tabpanel" id="photo-ai-panel-doubt" aria-labelledby="photo-ai-tab-doubt" hidden={activeTab !== 'doubt'}><DoubtSolverTab {...sharedPhoto} /></div>
          <div role="tabpanel" id="photo-ai-panel-ncert" aria-labelledby="photo-ai-tab-ncert" hidden={activeTab !== 'ncert'}><NCERTSolverTab {...sharedPhoto} /></div>
          <div role="tabpanel" id="photo-ai-panel-mistake" aria-labelledby="photo-ai-tab-mistake" hidden={activeTab !== 'mistake'}><MistakeFinderTab {...sharedPhoto} /></div>
        </div>

        {/* Bottom Tip */}
        <div style={{ textAlign: 'center', marginTop: '24px', color: 'var(--app-muted)', fontSize: '0.9rem' }}>
          Tip: your photo stays when you switch tabs, so you can solve it, check the NCERT-style answer, and find mistakes without uploading again.
        </div>
      </main>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        /* M-6: 360px par 3-column mode grid tang tha; chhoti screen
           par ek column, beech mein 3. Inline style par media query
           lag hi nahi sakti thi, isliye class. */
        .photo-ai-mode-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 10px;
          margin-bottom: 32px;
        }
        @media (max-width: 560px) {
          .photo-ai-mode-grid { grid-template-columns: minmax(0, 1fr); }
        }
      `}</style>
    </div>
  );
}
