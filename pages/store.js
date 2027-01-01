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
import PageHeader from '../components/PageHeader';

// P2: catalog (price/status/unlocked/balance) poora server se aata
// hai — GET /users/store/catalog. Pehle prices/descriptions yahan
// hardcode the aur coming-soon items bhi bik rahe the jabki unki
// feature bani hi nahi thi. Ab jo item available nahi hai woh
// "Coming Soon" band dikhta hai aur kharida nahi ja sakta
// (server bhi 409 deta hai, paisa nahi katta).
const ITEM_VISUALS = {
  avatar_ninja: { icon: '🥷', color: 'var(--app-blue)' },
  avatar_einstein: { icon: '👨‍🔬', color: '#2563EB' },
  premium_rag: { icon: '🔍', color: 'var(--app-teal)' },
  hard_mock: { icon: '☠️', color: '#ef4444' },
};

const PageLayout = ({ children }) => (
  <div style={{ minHeight: '100vh', background: 'var(--app-bg-image), var(--app-bg)', fontFamily: "'Inter', sans-serif" }}>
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
      // Timeout par pakka nahi keh sakte ki coins kate ya nahi —
      // server par purchase ho bhi sakta hai. Uncertain bhasha:
      // refresh karke balance/unlock dekho, phir faisla karo.
      const msg = apiErrorMessage(err, 'We could not confirm that purchase — it may or may not have gone through, and coins may have been spent. Refresh this page to check your balance and unlocks before trying again.');
      setMessage(msg);
      toast(msg, 'error');
    } finally {
      setBuyingId(null);
    }
  };

  if (!isAuthReady(authState) || loading) {
    return (
      <PageLayout>
        <Head>
          <title>Rewards store | JEE Solver</title>
        </Head>
        <div style={{ maxWidth: 'var(--app-container)', margin: '0 auto', padding: '24px 20px 0' }}>
          <PageHeader title="Rewards store" />
        </div>
        <LoadingState label={!isAuthReady(authState) ? 'Checking your sign-in…' : 'Loading store…'} />
        <div aria-hidden="true" style={{ maxWidth: 'var(--app-container)', margin: '0 auto', padding: '0 20px 40px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(280px,100%),1fr))', gap: 24 }}>
          <div className="skeleton" style={{ height: 240, borderRadius: 20, background: 'var(--app-card)' }} />
          <div className="skeleton" style={{ height: 240, borderRadius: 20, background: 'var(--app-card)' }} />
          <div className="skeleton" style={{ height: 240, borderRadius: 20, background: 'var(--app-card)' }} />
        </div>
      </PageLayout>
    );
  }

  return (
    <PageLayout>
      <Head>
        <title>Rewards store | JEE Solver</title>
      </Head>

      <div style={{ maxWidth: 'var(--app-container)', margin: '0 auto', padding: '24px 20px 48px' }}>
        <PageHeader
          title="Rewards store"
          subtitle="Spend JEE Coins you earn from studying on profile avatars. Items marked “coming soon” cannot be bought yet, and coins are not refunded after a purchase — confirm carefully."
          actions={(
            <span style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '8px 16px', borderRadius: 999, background: 'var(--app-amber-soft)', color: 'var(--app-amber-text)', fontWeight: 800, fontSize: '0.95rem' }}>
              {coinBalanceLabel(jeeCoins, coinsStatus)}
            </span>
          )}
        />

        {error && (
          <div role="alert" style={{ textAlign: 'center', color: 'var(--app-alert)', marginBottom: '24px' }}>
            <p>{error}</p>
            <button type="button" disabled={refreshing} aria-busy={refreshing} onClick={async () => { if (refreshing) return; setRefreshing(true); try { await Promise.all([refresh(), reloadCoins()]); } finally { setRefreshing(false); } }} style={{ padding: '10px 24px', background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '999px', color: 'var(--app-text)', cursor: refreshing ? 'wait' : 'pointer', fontWeight: 600, opacity: refreshing ? 0.6 : 1 }}>
              {refreshing ? 'Retrying…' : 'Try again'}
            </button>
          </div>
        )}
        {coinsStatus === 'error' && (
          <div role="alert" style={{ textAlign: 'center', color: 'var(--app-amber-text)', marginBottom: '24px' }}>
            <p>Your coin balance could not load, so it is not shown as 0 and buying is paused until it loads.</p>
            <button type="button" onClick={() => reloadCoins()} style={{ padding: '10px 24px', minHeight: 44, background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '999px', color: 'var(--app-text)', cursor: 'pointer', fontWeight: 600 }}>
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
          <EmptyState title="Nothing in the store yet" message="No rewards are available right now. Earn coins from practice meanwhile and check back later.">
            <Link href="/practice" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 48, marginTop: 16, padding: '12px 24px', borderRadius: 999, background: 'var(--app-blue)', color: '#fff', fontWeight: 700, textDecoration: 'none' }}>
              Go to practice
            </Link>
          </EmptyState>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))', gap: '24px' }}>
          {items.map((item) => {
            const visual = ITEM_VISUALS[item.item_id] || { icon: '🎁', color: 'var(--app-muted)' };
            const comingSoon = item.status !== 'available';
            const canAfford = jeeCoins !== null && jeeCoins >= item.price;

            return (
              <div key={item.item_id} style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '20px', boxShadow: 'var(--app-shadow)', padding: '28px', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', opacity: 1 }}>
                <div aria-hidden="true" style={{ width: 72, height: 72, borderRadius: '50%', background: 'var(--app-card-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '2rem', marginBottom: '16px', filter: item.unlocked ? 'none' : 'grayscale(0.5)' }}>{visual.icon}</div>
                <h2 style={{ color: 'var(--app-ink)', fontSize: '1.2rem', fontWeight: 800, margin: '0 0 8px' }}>{item.name}</h2>
                <p style={{ color: 'var(--app-muted)', fontSize: '0.9rem', lineHeight: 1.5, marginBottom: '24px', flex: 1 }}>{item.description}</p>

                {item.unlocked ? (
                  <button type="button" onClick={() => handlePurchase(item)} style={{ width: '100%', padding: '12px', minHeight: 48, background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: '999px', color: 'var(--app-teal)', fontWeight: 700, cursor: 'pointer' }}>
                    Unlocked
                  </button>
                ) : comingSoon ? (
                  <button type="button" onClick={() => handlePurchase(item)} aria-label={`${item.name} is coming soon and cannot be bought yet`} style={{ width: '100%', padding: '12px', minHeight: 48, background: 'var(--app-card)', border: '1px solid var(--app-border)', borderRadius: '999px', color: 'var(--app-muted)', fontWeight: 700, cursor: 'pointer' }}>
                    Coming soon — not for sale yet
                  </button>
                ) : (
                  <button type="button"
                    onClick={() => handlePurchase(item)}
                    disabled={buyingId === item.item_id}
                    style={{
                      width: '100%', padding: '12px',
                      background: canAfford ? 'var(--app-blue)' : 'var(--app-card-2)',
                      border: 'none', borderRadius: '999px',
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
                  <button type="button" onClick={() => { setConfirmingId(null); setMessage(''); }} style={{ width: '100%', padding: '10px', marginTop: '8px', background: 'transparent', border: '1px solid var(--app-border)', borderRadius: '999px', color: 'var(--app-text)', fontWeight: 700, cursor: 'pointer' }}>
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
