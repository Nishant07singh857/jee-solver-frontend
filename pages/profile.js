import React, { useState, useEffect } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { gsap } from 'gsap';
import { User, Calendar, Target, Edit, LogOut, ArrowLeft } from 'lucide-react';
import { auth, db, isFirebaseInitialized } from '../lib/firebase';
import { signOut } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { apiPost } from '../lib/apiAuth';
import { API_BASE_URL } from '../lib/config';
import { useUnlocks } from '../lib/useUnlocks';
import NotificationPreferences from '../components/NotificationPreferences';
import { parseDailyGoal } from '../lib/uiLogic';
import { clearClientSessionData } from '../lib/sessionCleanup';
import { logoutWithBackend } from '../lib/logout';
import { apiErrorMessage } from '../lib/backendError';
import { toast } from '../lib/toast';

// P1: pehle ye page har user ko ek hi hardcoded nakli profile
// dikhata tha aur save/logout/back sirf alert() the.
// Ab asal auth user ka naam/email/member-since dikhta hai, daily goal
// users/{uid}.dailyGoal mein save hota hai, aur logout/back asal hain.
const DEFAULT_DAILY_GOAL = 25;

// P2: store avatars — jo unlock nahi hai woh band (locked) dikhta
// hai; select karna server enforce karta hai
// (POST /users/profile/avatar, bina unlock 403).
const AVATAR_OPTIONS = [
    { id: null, name: 'Default', icon: null },
    { id: 'avatar_ninja', name: 'Ninja Avatar', icon: '🥷' },
    { id: 'avatar_einstein', name: 'Einstein Avatar', icon: '👨‍🔬' },
];

const ProfilePage = () => {
    const router = useRouter();
    const [user, setUser] = useState(null);
    const [dailyGoal, setDailyGoal] = useState(DEFAULT_DAILY_GOAL);
    const [savedDailyGoal, setSavedDailyGoal] = useState(DEFAULT_DAILY_GOAL);
    const [isEditing, setIsEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState(() => (!isFirebaseInitialized || !auth || !db)
        ? 'Sign-in is unavailable on this deployment (Firebase is not configured), so your profile cannot load.'
        : '');
    const { selectedAvatar, isUnlocked, refresh: refreshUnlocks, error: unlockError } = useUnlocks({ enabled: Boolean(user) });
    const [avatarMessage, setAvatarMessage] = useState('');
    const [avatarBusy, setAvatarBusy] = useState(false);
    const [logoutBusy, setLogoutBusy] = useState(false);
    const [confirmingLogout, setConfirmingLogout] = useState(false);
    const [goalError, setGoalError] = useState('');
    const [messageIsError, setMessageIsError] = useState(false);

    useEffect(() => {
        if (!isFirebaseInitialized || !auth || !db) return undefined;
        const unsubscribe = auth.onAuthStateChanged(async (currentUser) => {
            if (!currentUser) {
                const next = encodeURIComponent(router.asPath || '/profile');
                router.replace(`/login?next=${next}`);
                return;
            }
            setUser(currentUser);
            try {
                const snap = await getDoc(doc(db, 'users', currentUser.uid));
                if (snap.exists() && typeof snap.data().dailyGoal === 'number') {
                    setDailyGoal(snap.data().dailyGoal);
                    setSavedDailyGoal(snap.data().dailyGoal);
                }
            } catch (err) {
                console.error('Profile load failed:', err);
                setMessage('Your saved daily goal could not load, so the default is shown below. Check your connection and reload before editing.');
            }
        });
        return () => unsubscribe();
    }, [router]);

    useEffect(() => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
        const tween = gsap.fromTo(".profile-card, .profile-header",
            { opacity: 0, y: 50 },
            { opacity: 1, y: 0, duration: 0.8, stagger: 0.15, ease: 'power3.out', delay: 0.3 }
        );
        return () => tween.kill();
    }, []);

    const handleGoalChange = (e) => {
        // Empty while editing is allowed; save validates 1..500.
        setDailyGoal(parseDailyGoal(e.target.value, { min: 1, max: 500 }));
    };

    const handleUpdateProfile = async () => {
        if (dailyGoal === '' || dailyGoal < 1 || dailyGoal > 500) {
            setGoalError('Choose a goal between 1 and 500 questions a day.');
            document.getElementById('daily-goal')?.focus();
            return;
        }
        setGoalError('');
        if (!user || !db) { setMessage('Sign-in is unavailable, so changes cannot be saved.'); return; }
        setSaving(true);
        setMessage('');
        try {
            await setDoc(doc(db, 'users', user.uid), { dailyGoal }, { merge: true });
            setSavedDailyGoal(dailyGoal);
            setMessage('Daily goal saved. It is tracked on your dashboard from today\'s quiz results.');
            setMessageIsError(false);
            toast('Daily goal saved.', 'success');
            setIsEditing(false);
        } catch (err) {
            console.error('Profile save failed:', err);
            setMessage('Your daily goal could not save. Check your connection and try again — your old goal is unchanged.');
            setMessageIsError(true);
            toast('Daily goal could not save. Try again.', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleSelectAvatar = async (avatarId) => {
        if (avatarBusy) return; // double-submit guard
        setAvatarBusy(true);
        setAvatarMessage('');
        try {
            await apiPost(`${API_BASE_URL}/users/profile/avatar`, { avatar_id: avatarId });
            await refreshUnlocks();
            setAvatarMessage('Avatar updated.');
            toast('Avatar updated.', 'success');
        } catch (err) {
            const msg = apiErrorMessage(err, 'That avatar could not be set. Check your connection and try again.');
            setAvatarMessage(msg);
            toast(msg, 'error');
        } finally {
            setAvatarBusy(false);
        }
    };

    const handleLogout = async () => {
        if (logoutBusy) return;
        setConfirmingLogout(false);
        if (!auth || !isFirebaseInitialized) { router.push('/login'); return; }
        setLogoutBusy(true);
        try {
            // Backend token revoke pehle (POST /auth/logout),
            // fail ho toh bhi client signOut hota hai.
            await logoutWithBackend({
                apiPost,
                apiBaseUrl: API_BASE_URL,
                signOut: () => signOut(auth),
                clearClientSessionData,
            });
            toast('You have been logged out. See you soon!', 'success');
            router.push('/login');
        } catch (err) {
            console.error('Logout failed:', err);
            setMessage('Log out did not go through. Check your connection and try again — you are still signed in.');
            setMessageIsError(true);
            toast('Log out did not go through. You are still signed in.', 'error');
            setLogoutBusy(false);
        }
    };

    const handleBackClick = () => router.push('/dashboard');

    if (!user) {
        return (
            <main className="min-h-screen bg-slate-900 text-gray-200 font-sans p-4 sm:p-8">
                <Head>
                    <title>My profile | JEE Solver</title>
                </Head>
                <p role={message ? 'alert' : 'status'}>{message || 'Loading your profile…'}</p>
                {!message && (
                    <div aria-hidden="true" style={{ display: 'grid', gap: 16, maxWidth: 720, marginTop: 20 }}>
                        <div className="skeleton" style={{ height: 180, borderRadius: 16, background: 'rgba(255,255,255,0.08)' }} />
                        <div className="skeleton" style={{ height: 140, borderRadius: 16, background: 'rgba(255,255,255,0.08)' }} />
                    </div>
                )}
            </main>
        );
    }

    const selectedAvatarOption = AVATAR_OPTIONS.find((a) => a.id === selectedAvatar);
    const displayName = user.displayName || (user.email ? user.email.split('@')[0] : 'Student');
    const memberSince = user.metadata?.creationTime
        ? new Date(user.metadata.creationTime).toLocaleDateString('en-IN', {
            day: 'numeric', month: 'long', year: 'numeric',
          })
        : '—';

    return (
        <>
            <Head>
                <title>My profile | JEE Solver</title>
            </Head>

            <main className="min-h-screen bg-slate-900 text-gray-200 font-sans p-4 sm:p-8">
                <div className="max-w-4xl mx-auto">
                    <header className="profile-header flex items-center justify-between mb-10">
                         <button type="button" onClick={handleBackClick} className="flex items-center gap-2 text-blue-300 hover:text-blue-200 transition-colors" style={{ minHeight: 44 }}>
                            <ArrowLeft size={18} />
                            Back to dashboard
                        </button>
                        <h1 className="text-3xl sm:text-4xl font-black text-white text-center">My profile</h1>
                        <div className="hidden sm:block w-32" aria-hidden="true"></div>
                    </header>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                        <div className="profile-card md:col-span-1 bg-white/5 border border-white/10 rounded-2xl p-8 flex flex-col items-center justify-center text-center">
                            <div className="w-32 h-32 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center mb-4">
                                {selectedAvatarOption?.icon ? (
                                    <span aria-hidden="true" style={{ fontSize: '4rem' }}>{selectedAvatarOption.icon}</span>
                                ) : (
                                    <User size={64} className="text-white" />
                                )}
                            </div>
                            <h2 className="text-2xl font-bold text-white" style={{ overflowWrap: 'anywhere' }}>{displayName}</h2>
                            <p className="text-gray-300" style={{ overflowWrap: 'anywhere' }}>{user.email}</p>
                            <div className="mt-6 w-full">
                                <h3 className="text-sm font-bold text-gray-300 mb-3">Avatar</h3>
                                <div className="flex flex-col gap-2">
                                    {AVATAR_OPTIONS.map((option) => {
                                        const locked = option.id !== null && !isUnlocked(option.id);
                                        const selected = selectedAvatar === option.id;
                                        return locked ? (
                                            <button
                                                key={option.name}
                                                type="button"
                                                onClick={() => router.push('/store')}
                                                className="w-full py-3 px-3 rounded-lg bg-white/5 border border-white/10 text-gray-300 font-semibold"
                                                style={{ minHeight: 48 }}
                                                aria-label={`${option.name} is locked. Open the rewards store to unlock it with coins.`}
                                            >
                                                <span aria-hidden="true">🔒 {option.icon}</span> {option.name} — locked, unlock in store
                                            </button>
                                        ) : (
                                            <button
                                                key={option.name}
                                                type="button"
                                                disabled={avatarBusy}
                                                aria-pressed={selected}
                                                aria-busy={avatarBusy}
                                                onClick={() => handleSelectAvatar(option.id)}
                                                style={{ minHeight: 48 }}
                                                className={`w-full py-3 px-3 rounded-lg font-semibold border ${selected ? 'bg-blue-600 text-white border-blue-400' : 'bg-white/5 text-gray-200 border-white/10'}`}
                                            >
                                                {option.icon ? <span aria-hidden="true">{option.icon} </span> : ''}{option.name}{selected ? ' (selected)' : ''}
                                            </button>
                                        );
                                    })}
                                </div>
                                {unlockError && <p role="alert" className="text-sm text-amber-300 mt-3">Your unlocks could not load, so an avatar may look locked even if you own it. Reload to try again.</p>}
                                {avatarMessage && <p role="status" className="text-sm text-gray-300 mt-3">{avatarMessage}</p>}
                            </div>
                        </div>

                        <div className="profile-card md:col-span-2 bg-white/5 border border-white/10 rounded-2xl p-8">
                            <h3 className="text-2xl font-bold text-white mb-6">Account details</h3>
                            <div className="space-y-6">
                                <div className="flex items-center gap-4">
                                    <Calendar className="text-blue-400" size={24} />
                                    <div>
                                        <p className="text-sm text-gray-300">Member since</p>
                                        <p className="text-lg font-semibold text-white">{memberSince}</p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-4">
                                    <Target className="text-green-400" size={24} />
                                    <div>
                                        {isEditing ? (
                                            <>
                                                <label htmlFor="daily-goal" className="text-sm text-gray-300">Daily study goal (questions a day)</label>
                                                <input
                                                    id="daily-goal"
                                                    type="number"
                                                    inputMode="numeric"
                                                    min="1"
                                                    max="500"
                                                    value={dailyGoal}
                                                    onChange={(e) => { handleGoalChange(e); setGoalError(''); }}
                                                    aria-invalid={goalError ? true : undefined}
                                                    aria-describedby={goalError ? 'daily-goal-help daily-goal-error' : 'daily-goal-help'}
                                                    style={{ minHeight: 48 }}
                                                    className="bg-black/20 border border-white/30 rounded-md px-3 py-2 w-28 text-lg font-semibold text-white block mt-1"
                                                />
                                                <p id="daily-goal-help" className="text-sm text-gray-300 mt-1">
                                                    Between 1 and 500 questions a day. Pick a number you can hit on a school day.
                                                </p>
                                                {goalError && (
                                                    <p id="daily-goal-error" role="alert" className="text-sm text-red-300 mt-1">{goalError}</p>
                                                )}
                                            </>
                                        ) : (
                                            <>
                                                <p className="text-sm text-gray-300">Daily study goal</p>
                                                <p className="text-lg font-semibold text-white">{dailyGoal} questions a day</p>
                                            </>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {message && (
                                <p role={messageIsError ? 'alert' : 'status'} className={`text-sm mt-4 ${messageIsError ? 'text-red-300' : 'text-gray-300'}`}>{message}</p>
                            )}
                            <div className="mt-6 text-sm text-gray-300" style={{ lineHeight: 1.7 }}>
                                <p>
                                    Email verification: {user.emailVerified ? 'verified ✓' : 'not verified yet — check your inbox for the verification link from sign-up.'}
                                </p>
                                <p>
                                    Your name and email come from your sign-in account and cannot be changed here.{' '}
                                    <button type="button" onClick={() => router.push('/login')} className="text-blue-300 font-semibold" style={{ minHeight: 44 }}>
                                        Forgot your password? Reset it from the login page
                                    </button>
                                </p>
                            </div>

                            <div className="mt-10 pt-6 border-t border-white/10 flex flex-col sm:flex-row gap-4">
                                {isEditing ? (
                                     <>
                                     <button type="button" onClick={handleUpdateProfile} disabled={saving} className="w-full sm:w-auto bg-green-700 hover:bg-green-800 text-white font-bold py-3 px-6 rounded-lg flex items-center justify-center gap-2 transition-all">
                                        {saving ? 'Saving…' : 'Save daily goal'}
                                    </button>
                                     <button type="button" onClick={() => { setDailyGoal(savedDailyGoal); setIsEditing(false); setMessage(''); }} disabled={saving} className="w-full sm:w-auto bg-white/10 hover:bg-white/15 text-white font-bold py-3 px-6 rounded-lg flex items-center justify-center gap-2 transition-all">
                                        Cancel
                                    </button>
                                     </>
                                ) : (
                                    <button type="button" onClick={() => setIsEditing(true)} className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-6 rounded-lg flex items-center justify-center gap-2 transition-all">
                                        <Edit size={18} aria-hidden="true" /> Edit daily goal
                                    </button>
                                )}

                                {confirmingLogout ? (
                                    <>
                                        <span role="status" className="text-sm text-gray-200 self-center">
                                            Log out? Your progress stays saved.
                                        </span>
                                        <button type="button" onClick={handleLogout} disabled={logoutBusy} aria-busy={logoutBusy} className="w-full sm:w-auto bg-red-700 disabled:opacity-60 hover:bg-red-800 text-white font-bold py-3 px-6 rounded-lg flex items-center justify-center gap-2" style={{ minHeight: 48 }}>
                                            <LogOut size={18} aria-hidden="true" /> {logoutBusy ? 'Logging out…' : 'Yes, log out'}
                                        </button>
                                        <button type="button" onClick={() => setConfirmingLogout(false)} disabled={logoutBusy} className="w-full sm:w-auto bg-white/10 hover:bg-white/15 text-white font-bold py-3 px-6 rounded-lg" style={{ minHeight: 48 }}>
                                            Stay signed in
                                        </button>
                                    </>
                                ) : (
                                    <button type="button" onClick={() => setConfirmingLogout(true)} disabled={logoutBusy} className="w-full sm:w-auto bg-white/5 border border-red-400/50 disabled:opacity-60 hover:bg-white/10 text-red-300 font-bold py-3 px-6 rounded-lg flex items-center justify-center gap-2" style={{ minHeight: 48 }}>
                                        <LogOut size={18} aria-hidden="true" /> Log out
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="profile-card md:col-span-3 bg-white/5 border border-white/10 rounded-2xl p-8">
                            <NotificationPreferences />
                        </div>
                    </div>
                </div>
            </main>
        </>
    );
};

export default ProfilePage;
