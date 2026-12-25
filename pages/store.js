import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import { useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { apiPost } from '../lib/apiAuth';
import { API_BASE_URL } from '../lib/config';
import { useUnlocks } from '../lib/useUnlocks';
import { LoadingState, EmptyState } from '../components/PageStates';
import { apiErrorMessage } from '../lib/backendError';

// P2: catalog (price/status/unlocked/balance) poora server se aata
// hai — GET /users/store/catalog. Pehle prices/descriptions yahan
// hardcode the aur coming-soon items bhi bik rahe the jabki unki
// feature bani hi nahi thi. Ab jo item available nahi hai woh
// "Coming Soon" band dikhta hai aur kharida nahi ja sakta
// (server bhi 409 deta hai, paisa nahi katta).
const ITEM_VISUALS = {
  avatar_ninja: { icon: '🥷', color: '#a855f7' },
  avatar_einstein: { icon: '👨‍🔬', color: '#3b82f6' },
  premium_rag: { icon: '🔍', color: '#10b981' },
  hard_mock: { icon: '☠️', color: '#ef4444' },
};

const PageLayout = ({ children, coins }) => (
  <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #0f172a 100%)', fontFamily: "'Inter', sans-serif" }}>
    <nav style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 32px', borderBottom: '1px solid rgba(255,255,255,0.07)', backdropFilter: 'blur(12px)', position: 'sticky', top: 0, zIndex: 100, background: 'rgba(15,23,42,0.8)' }}>
      <Link href="/dashboard" style={{ display: 'flex', alignItems: 'center', gap: '10px', textDecoration: 'none' }}>
        <span style={{ fontSize: '1.5rem' }}>🧠</span>
        <span style={{ color: '#f1f5f9', fontWeight: 800, fontSize: '1.1rem' }}>JEE Solver AI</span>
      </Link>
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'linear-gradient(135deg, #f59e0b, #fbbf24)', padding: '6px 14px', borderRadius: '30px', boxShadow: '0 4px 15px rgba(245,158,11,0.3)', fontWeight: '900', color: '#78350f' }}>
          <span style={{ fontSize: '1.1rem' }}>🪙</span>
          <span>{coins} Coins</span>
        </div>
        <Link href="/dashboard" className="tap-target" style={{ color: '#94a3b8', textDecoration: 'none', fontSize: '0.9rem', fontWeight: 600, padding: '6px 14px', borderRadius: '20px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}>← Dashboard</Link>
      </div>
    </nav>
    <main>{children}</main>
  </div>
);

export default function Store() {
  const authState = useAuthGuard();
  const { loading, error, jeeCoins, items, refresh } = useUnlocks({
    enabled: isAuthReady(authState),
  });
  const [buyingId, setBuyingId] = useState(null);
  const [confirmingId, setConfirmingId] = useState(null);
  const [message, setMessage] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const handlePurchase = async (item) => {
    if (item.status !== 'available' || item.unlocked) return;
    if (jeeCoins < item.price) {
      setMessage('Not enough JEE Coins! Keep practicing to earn more.');
      return;
    }
    if (confirmingId !== item.item_id) { setConfirmingId(item.item_id); setMessage(`Tap confirm to purchase ${item.name} for ${item.price} coins.`); return; }
    setConfirmingId(null);
    // Server-side purchase: sirf item_id jaata hai, price kabhi nahi.
    setBuyingId(item.item_id);
    setMessage('');
    try {
      const res = await apiPost(`${API_BASE_URL}/users/store/purchase`, {
        item_id: item.item_id,
      });
      setMessage(res.data.alreadyUnlocked ? 'Already unlocked! ✅' : 'Purchase successful! 🎉');
      await refresh();
    } catch (err) {
      setMessage(apiErrorMessage(err, 'Purchase failed. Please try again.'));
    } finally {
      setBuyingId(null);
    }
  };

  if (!isAuthReady(authState) || loading) {
    return (
      <PageLayout coins={jeeCoins}>
        <Head>
          <title>Rewards Store | JEE Solver AI</title>
        </Head>
        <LoadingState label={!isAuthReady(authState) ? 'Checking your sign-in…' : 'Loading store…'} />
      </PageLayout>
    );
  }

  return (
    <PageLayout coins={jeeCoins}>
      <Head>
        <title>Rewards Store | JEE Solver AI</title>
      </Head>

      <div style={{ maxWidth: '900px', margin: '0 auto', padding: '40px 20px' }}>
        <div style={{ textAlign: 'center', marginBottom: '50px' }}>
          <div style={{ fontSize: '4rem', marginBottom: '10px' }}>🏪</div>
          <h1 style={{ fontSize: '3rem', fontWeight: 900, color: '#f1f5f9', margin: '0 0 10px' }}>JEE Rewards Store</h1>
          <p style={{ color: '#94a3b8', fontSize: '1.1rem' }}>Spend your hard-earned JEE Coins on profile avatars. Feature unlocks marked Coming Soon cannot be bought yet.</p>
        </div>

        {error && (
          <div role="alert" style={{ textAlign: 'center', color: '#f87171', marginBottom: '24px' }}>
            <p>{error}</p>
            <button type="button" disabled={refreshing} aria-busy={refreshing} onClick={async () => { if (refreshing) return; setRefreshing(true); try { await refresh(); } finally { setRefreshing(false); } }} style={{ padding: '10px 24px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '12px', color: '#cbd5e1', cursor: refreshing ? 'wait' : 'pointer', fontWeight: 600, opacity: refreshing ? 0.6 : 1 }}>
              {refreshing ? 'Retrying…' : 'Try Again'}
            </button>
          </div>
        )}
        {message && (
          <p role="status" style={{ textAlign: 'center', color: '#fbbf24', marginBottom: '24px' }}>{message}</p>
        )}

        {!error && items.length === 0 && (
          <EmptyState title="Nothing in the store yet" message="No rewards are available right now. Check back later." />
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))', gap: '24px' }}>
          {items.map((item) => {
            const visual = ITEM_VISUALS[item.item_id] || { icon: '🎁', color: '#94a3b8' };
            const comingSoon = item.status !== 'available';
            const canAfford = jeeCoins >= item.price;

            return (
              <div key={item.item_id} style={{ background: 'rgba(15,23,42,0.6)', border: `1px solid ${visual.color}40`, borderRadius: '24px', padding: '30px', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', backdropFilter: 'blur(12px)', opacity: comingSoon && !item.unlocked ? 0.75 : 1 }}>
                <div style={{ fontSize: '4rem', marginBottom: '16px', filter: item.unlocked ? 'none' : 'grayscale(0.5)' }}>{visual.icon}</div>
                <h3 style={{ color: '#f1f5f9', fontSize: '1.2rem', fontWeight: 800, margin: '0 0 8px' }}>{item.name}</h3>
                <p style={{ color: '#94a3b8', fontSize: '0.9rem', lineHeight: 1.5, marginBottom: '24px', flex: 1 }}>{item.description}</p>

                {item.unlocked ? (
                  <button type="button" disabled style={{ width: '100%', padding: '12px', background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: '12px', color: '#4ade80', fontWeight: 700 }}>
                    ✅ Unlocked
                  </button>
                ) : comingSoon ? (
                  <button type="button" disabled style={{ width: '100%', padding: '12px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', color: '#94a3b8', fontWeight: 700, cursor: 'not-allowed' }}>
                    🔒 Coming Soon — 🪙 {item.price}
                  </button>
                ) : (
                  <button type="button"
                    onClick={() => handlePurchase(item)}
                    disabled={!canAfford || buyingId === item.item_id}
                    style={{
                      width: '100%', padding: '12px',
                      background: canAfford ? `linear-gradient(135deg, ${visual.color}, ${visual.color}99)` : 'rgba(255,255,255,0.05)',
                      border: 'none', borderRadius: '12px',
                      color: canAfford ? '#fff' : '#94a3b8',
                      fontWeight: 800, cursor: canAfford ? 'pointer' : 'not-allowed',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px'
                    }}
                  >
                    <span>{buyingId === item.item_id ? 'Purchasing…' : confirmingId === item.item_id ? `Confirm purchase · 🪙 ${item.price}` : `🪙 ${item.price}`}</span>
                  </button>
                )}
                {confirmingId === item.item_id && (
                  <button type="button" onClick={() => { setConfirmingId(null); setMessage(''); }} style={{ width: '100%', padding: '10px', marginTop: '8px', background: 'transparent', border: '1px solid rgba(255,255,255,0.2)', borderRadius: '12px', color: '#cbd5e1', fontWeight: 700, cursor: 'pointer' }}>
                    Cancel
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </PageLayout>
  );
}
