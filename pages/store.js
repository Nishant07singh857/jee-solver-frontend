import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import { useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { apiPost } from '../lib/apiAuth';
import { API_BASE_URL } from '../lib/config';
import { useUnlocks } from '../lib/useUnlocks';
import { useCoins } from '../lib/useCoins';
import { coinBalanceLabel } from '../lib/coins';
import { LoadingState, EmptyState } from '../components/PageStates';
import { apiErrorMessage } from '../lib/backendError';
import { toast } from '../lib/toast';

// P2: catalog (price/status/unlocked/balance) poora server se aata
// hai — GET /users/store/catalog. Pehle prices/descriptions yahan
// hardcode the aur coming-soon items bhi bik rahe the jabki unki
// feature bani hi nahi thi. Ab jo item available nahi hai woh
// "Coming Soon" band dikhta hai aur kharida nahi ja sakta
// (server bhi 409 deta hai, paisa nahi katta).
const ITEM_VISUALS = {
  avatar_ninja: { icon: '🥷', color: 'var(--app-blue)' },
  avatar_einstein: { icon: '👨‍🔬', color: '#2563EB' },
  premium_rag: { icon: '🔍', color: '#10b981' },
  hard_mock: { icon: '☠️', color: '#ef4444' },
};

const PageLayout = ({ children, coins, coinsStatus }) => (
  <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg, var(--app-bg) 0%, var(--app-bg) 50%, var(--app-bg) 100%)', fontFamily: "'Inter', sans-serif" }}>
    <nav style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px', flexWrap: 'wrap', gap: 12, borderBottom: '1px solid rgba(255,255,255,0.07)', backdropFilter: 'blur(12px)', position: 'sticky', top: 0, zIndex: 100, background: 'rgba(15,23,42,0.8)' }}>
      <Link href="/dashboard" style={{ display: 'flex', alignItems: 'center', gap: '10px', textDecoration: 'none', minHeight: 44, padding: '4px 2px' }}>
        <span aria-hidden="true" style={{ fontSize: '1.5rem' }}>🧠</span>
        <span style={{ color: 'var(--app-ink)', fontWeight: 800, fontSize: '1.1rem' }}>JEE Solver</span>
      </Link>
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'linear-gradient(135deg, #f59e0b, #fbbf24)', padding: '6px 14px', borderRadius: '30px', boxShadow: '0 4px 15px rgba(245,158,11,0.3)', fontWeight: '900', color: '#78350f' }}>
          <span aria-hidden="true" style={{ fontSize: '1.1rem' }}>🪙</span>
          <span>{coinBalanceLabel(coins, coinsStatus)}</span>
        </div>
        <Link href="/dashboard" className="tap-target" style={{ color: 'var(--app-muted)', textDecoration: 'none', fontSize: '0.9rem', fontWeight: 600, padding: '6px 14px', borderRadius: '20px', background: 'var(--app-card)', border: '1px solid var(--app-border)' }}>← Dashboard</Link>
      </div>
    </nav>
    <main>{children}</main>
  </div>
);

export default function Store() {
  const authState = useAuthGuard();
  const { loading, error, items, refresh } = useUnlocks({
    enabled: isAuthReady(authState),
  });
  // Balance ka ek hi sach dashboard wala hai (update-streak
  // newBalance, warna users/{uid}.jeeCoins) — catalog API ka
  // jeeCoins nahi. Catalog fail (purana backend 404) par bhi asal
  // balance dikhta hai, nakli 0 nahi.
  const {
    coins: jeeCoins, status: coinsStatus,
    refresh: refreshCoins, reload: reloadCoins,
  } = useCoins({ enabled: isAuthReady(authState) });
  const [buyingId, setBuyingId] = useState(null);
  const [confirmingId, setConfirmingId] = useState(null);
  const [message, setMessage] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const handlePurchase = async (item) => {
    if (item.unlocked) {
      const msg = `${item.name} is already unlocked — open your profile to use it.`;
      setMessage(msg);
      toast(msg, 'success');
      return;
    }
    if (item.status !== 'available') {
      const msg = `${item.name} is coming soon and cannot be bought yet. No coins will be spent.`;
      setMessage(msg);
      toast(msg, 'error');
      return;
    }
    if (jeeCoins === null) {
      const msg = 'Your coin balance could not load, so buying is paused. Retry loading your balance first — no coins were spent.';
      setMessage(msg);
      toast(msg, 'error');
      return;
    }
    if (jeeCoins < item.price) {
      const msg = `You need ${item.price - jeeCoins} more coins for ${item.name}. Earn coins from practice quizzes, mock tests and battles.`;
      setMessage(msg);
      toast(msg, 'error');
      return;
    }
    if (confirmingId !== item.item_id) { setConfirmingId(item.item_id); setMessage(`Buy ${item.name} for ${item.price} coins? Tap “Confirm purchase” to spend them. Coins are not refunded after a purchase.`); return; }
    setConfirmingId(null);
    // Server-side purchase: sirf item_id jaata hai, price kabhi nahi.
    setBuyingId(item.item_id);
    setMessage('');
    try {
      const res = await apiPost(`${API_BASE_URL}/users/store/purchase`, {
        item_id: item.item_id,
      });
      const msg = res.data.alreadyUnlocked
        ? `${item.name} was already unlocked — no coins were spent.`
        : `${item.name} is yours! Open your profile to use it.`;
      setMessage(msg);
      toast(msg, 'success');
      await Promise.all([refresh(), refreshCoins()]);
    } catch (err) {
      const msg = apiErrorMessage(err, 'That purchase did not go through and no coins were spent. Check your connection and try again.');
      setMessage(msg);
      toast(msg, 'error');
    } finally {
      setBuyingId(null);
    }
  };

  if (!isAuthReady(authState) || loading) {
    return (
      <PageLayout coins={jeeCoins} coinsStatus={coinsStatus}>
        <Head>
          <title>Rewards store | JEE Solver</title>
        </Head>
        <LoadingState label={!isAuthReady(authState) ? 'Checking your sign-in…' : 'Loading store…'} />
        <div aria-hidden="true" style={{ maxWidth: 900, margin: '0 auto', padding: '0 20px 40px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(280px,100%),1fr))', gap: 24 }}>
          <div className="skeleton" style={{ height: 240, borderRadius: 24, background: 'var(--app-card)' }} />
          <div className="skeleton" style={{ height: 240, borderRadius: 24, background: 'var(--app-card)' }} />
          <div className="skeleton" style={{ height: 240, borderRadius: 24, background: 'var(--app-card)' }} />
        </div>
      </PageLayout>
    );
  }

  return (
    <PageLayout coins={jeeCoins} coinsStatus={coinsStatus}>
      <Head>
        <title>Rewards store | JEE Solver</title>
      </Head>

      <div style={{ maxWidth: '900px', margin: '0 auto', padding: '40px 20px' }}>
        <div style={{ textAlign: 'center', marginBottom: '50px' }}>
          <div aria-hidden="true" style={{ fontSize: '4rem', marginBottom: '10px' }}>🏪</div>
          <h1 style={{ fontSize: '3rem', fontWeight: 900, color: 'var(--app-ink)', margin: '0 0 10px' }}>Rewards store</h1>
          <p style={{ color: 'var(--app-muted)', fontSize: '1.1rem' }}>Spend JEE Coins you earn from studying on profile avatars. Items marked “coming soon” cannot be bought yet, and coins are not refunded after a purchase — confirm carefully.</p>
        </div>

        {error && (
          <div role="alert" style={{ textAlign: 'center', color: 'var(--app-alert)', marginBottom: '24px' }}>
            <p>{error}</p>
            <button type="button" disabled={refreshing} aria-busy={refreshing} onClick={async () => { if (refreshing) return; setRefreshing(true); try { await Promise.all([refresh(), reloadCoins()]); } finally { setRefreshing(false); } }} style={{ padding: '10px 24px', background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '12px', color: 'var(--app-text)', cursor: refreshing ? 'wait' : 'pointer', fontWeight: 600, opacity: refreshing ? 0.6 : 1 }}>
              {refreshing ? 'Retrying…' : 'Try again'}
            </button>
          </div>
        )}
        {coinsStatus === 'error' && (
          <div role="alert" style={{ textAlign: 'center', color: 'var(--app-amber-text)', marginBottom: '24px' }}>
            <p>Your coin balance could not load, so it is not shown as 0 and buying is paused until it loads.</p>
            <button type="button" onClick={() => reloadCoins()} style={{ padding: '10px 24px', minHeight: 44, background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '12px', color: 'var(--app-text)', cursor: 'pointer', fontWeight: 600 }}>
              Retry loading balance
            </button>
          </div>
        )}
        {message && (
          <div role="status" style={{ textAlign: 'center', marginBottom: '24px' }}>
            <p style={{ color: 'var(--app-amber-text)' }}>{message}</p>
            {message.includes('is yours') && (
              <Link href="/profile" style={{ color: 'var(--app-blue-text)', fontWeight: 700, minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>
                Use it in your profile →
              </Link>
            )}
          </div>
        )}

        {!error && items.length === 0 && (
          <EmptyState title="Nothing in the store yet" message="No rewards are available right now. Earn coins from practice meanwhile and check back later." />
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))', gap: '24px' }}>
          {items.map((item) => {
            const visual = ITEM_VISUALS[item.item_id] || { icon: '🎁', color: 'var(--app-muted)' };
            const comingSoon = item.status !== 'available';
            const canAfford = jeeCoins !== null && jeeCoins >= item.price;

            return (
              <div key={item.item_id} style={{ background: 'rgba(15,23,42,0.6)', border: `1px solid ${visual.color}40`, borderRadius: '24px', padding: '30px', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', backdropFilter: 'blur(12px)', opacity: comingSoon && !item.unlocked ? 0.75 : 1 }}>
                <div aria-hidden="true" style={{ fontSize: '4rem', marginBottom: '16px', filter: item.unlocked ? 'none' : 'grayscale(0.5)' }}>{visual.icon}</div>
                <h2 style={{ color: 'var(--app-ink)', fontSize: '1.2rem', fontWeight: 800, margin: '0 0 8px' }}>{item.name}</h2>
                <p style={{ color: 'var(--app-muted)', fontSize: '0.9rem', lineHeight: 1.5, marginBottom: '24px', flex: 1 }}>{item.description}</p>

                {item.unlocked ? (
                  <button type="button" onClick={() => handlePurchase(item)} style={{ width: '100%', padding: '12px', minHeight: 48, background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: '12px', color: 'var(--app-teal)', fontWeight: 700, cursor: 'pointer' }}>
                    <span aria-hidden="true">✅</span> Unlocked
                  </button>
                ) : comingSoon ? (
                  <button type="button" onClick={() => handlePurchase(item)} aria-label={`${item.name} is coming soon and cannot be bought yet`} style={{ width: '100%', padding: '12px', minHeight: 48, background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '12px', color: 'var(--app-muted)', fontWeight: 700, cursor: 'pointer' }}>
                    Coming soon — not for sale yet
                  </button>
                ) : (
                  <button type="button"
                    onClick={() => handlePurchase(item)}
                    disabled={buyingId === item.item_id}
                    style={{
                      width: '100%', padding: '12px',
                      background: canAfford ? 'linear-gradient(135deg, var(--app-blue), var(--app-blue))' : 'rgba(255,255,255,0.05)', /* white AA */
                      border: 'none', borderRadius: '12px',
                      color: canAfford ? '#fff' : 'var(--app-muted)',
                      fontWeight: 800, cursor: 'pointer',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px'
                    }}
                  >
                    <span>{buyingId === item.item_id ? 'Buying…' : confirmingId === item.item_id ? `Confirm purchase · ${item.price} coins` : `Buy · ${item.price} coins`}</span>
                  </button>
                )}
                {!item.unlocked && !comingSoon && jeeCoins !== null && !canAfford && (
                  <p style={{ color: 'var(--app-amber-text)', fontSize: '0.9rem', marginTop: 10 }}>
                    Locked for now: {item.price} coins needed, you have {jeeCoins} — {item.price - jeeCoins} more to unlock.{' '}
                    <Link href="/practice" className="tap-target" style={{ color: 'var(--app-blue-text)', fontWeight: 700 }}>Earn coins in practice →</Link>
                  </p>
                )}
                {confirmingId === item.item_id && (
                  <button type="button" onClick={() => { setConfirmingId(null); setMessage(''); }} style={{ width: '100%', padding: '10px', marginTop: '8px', background: 'transparent', border: '1px solid var(--app-border)', borderRadius: '12px', color: 'var(--app-text)', fontWeight: 700, cursor: 'pointer' }}>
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
