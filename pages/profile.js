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
        if (dailyGoal === '' || dailyGoal < 1 || dailyGoal > 500) { setMessage('Daily goal must be between 1 and 500 questions.'); return; }
        if (!user || !db) { setMessage('Sign-in is unavailable, so changes cannot be saved.'); return; }
        setSaving(true);
        setMessage('');
        try {
            await setDoc(doc(db, 'users', user.uid), { dailyGoal }, { merge: true });
            setSavedDailyGoal(dailyGoal);
            setMessage('Daily goal saved. It is tracked on your dashboard from today\'s quiz results.');
            setIsEditing(false);
        } catch (err) {
            console.error('Profile save failed:', err);
            setMessage('Could not save. Please try again.');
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
        } catch (err) {
            setAvatarMessage(apiErrorMessage(err, 'Could not update avatar. Please try again.'));
        } finally {
            setAvatarBusy(false);
        }
    };

    const handleLogout = async () => {
        if (logoutBusy) return;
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
            router.push('/login');
        } catch (err) {
            console.error('Logout failed:', err);
            setMessage('Log out failed. Please check your connection and try again.');
            setLogoutBusy(false);
        }
    };

    const handleBackClick = () => router.push('/dashboard');

    if (!user) {
        return (
            <div className="min-h-screen bg-slate-900 text-gray-200 font-sans p-4 sm:p-8">
                <Head>
                    <title>My Profile | JEE Solver</title>
                </Head>
                <p role={message ? 'alert' : 'status'}>{message || 'Loading profile…'}</p>
            </div>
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
                <title>My Profile | JEE Solver</title>
            </Head>

            <div className="min-h-screen bg-slate-900 text-gray-200 font-sans p-4 sm:p-8">
                <div className="max-w-4xl mx-auto">
                    <header className="profile-header flex items-center justify-between mb-10">
                         <button type="button" onClick={handleBackClick} className="flex items-center gap-2 text-blue-400 hover:text-blue-300 transition-colors">
                            <ArrowLeft size={18} />
                            Back to Dashboard
                        </button>
                        <h1 className="text-3xl sm:text-4xl font-black text-white text-center">My Profile</h1>
                        <div className="hidden sm:block w-32" aria-hidden="true"></div>
                    </header>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                        <div className="profile-card md:col-span-1 bg-white/5 border border-white/10 rounded-2xl p-8 flex flex-col items-center justify-center text-center">
                            <div className="w-32 h-32 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center mb-4">
                                {selectedAvatarOption?.icon ? (
                                    <span style={{ fontSize: '4rem' }}>{selectedAvatarOption.icon}</span>
                                ) : (
                                    <User size={64} className="text-white" />
                                )}
                            </div>
                            <h2 className="text-2xl font-bold text-white">{displayName}</h2>
                            <p className="text-gray-400">{user.email}</p>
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
                                                className="w-full py-2 px-3 rounded-lg bg-white/5 border border-white/10 text-gray-500 font-semibold"
                                                title="Unlock in the store"
                                            >
                                                🔒 {option.icon} {option.name} — unlock in Store
                                            </button>
                                        ) : (
                                            <button
                                                key={option.name}
                                                type="button"
                                                disabled={avatarBusy}
                                                onClick={() => handleSelectAvatar(option.id)}
                                                className={`w-full py-2 px-3 rounded-lg font-semibold border ${selected ? 'bg-blue-600 text-white border-blue-600' : 'bg-white/5 text-gray-200 border-white/10'}`}
                                            >
                                                {option.icon ? `${option.icon} ` : ''}{option.name}{selected ? ' ✓' : ''}
                                            </button>
                                        );
                                    })}
                                </div>
                                {unlockError && <p role="alert" className="text-sm text-amber-300 mt-3">Your unlocks could not load, so an avatar may look locked even if you own it. Reload to try again.</p>}
                                {avatarMessage && <p role="status" className="text-sm text-gray-300 mt-3">{avatarMessage}</p>}
                            </div>
                        </div>

                        <div className="profile-card md:col-span-2 bg-white/5 border border-white/10 rounded-2xl p-8">
                            <h3 className="text-2xl font-bold text-white mb-6">Account Details</h3>
                            <div className="space-y-6">
                                <div className="flex items-center gap-4">
                                    <Calendar className="text-blue-400" size={24} />
                                    <div>
                                        <p className="text-sm text-gray-400">Member Since</p>
                                        <p className="text-lg font-semibold text-white">{memberSince}</p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-4">
                                    <Target className="text-green-400" size={24} />
                                    <div>
                                        <label htmlFor="daily-goal" className="text-sm text-gray-400">Daily Study Goal</label>
                                        {isEditing ? (
                                            <input
                                                id="daily-goal"
                                                type="number"
                                                min="1"
                                                max="500"
                                                value={dailyGoal}
                                                onChange={handleGoalChange}
                                                className="bg-black/20 border border-white/20 rounded-md p-1 w-24 text-lg font-semibold text-white"
                                            />
                                        ) : (
                                            <p className="text-lg font-semibold text-white">{dailyGoal} Questions / Day</p>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {message && <p role="status" className="text-sm text-gray-300 mt-4">{message}</p>}

                            <div className="mt-10 pt-6 border-t border-white/10 flex flex-col sm:flex-row gap-4">
                                {isEditing ? (
                                     <>
                                     <button type="button" onClick={handleUpdateProfile} disabled={saving} className="w-full sm:w-auto bg-green-600 hover:bg-green-500 text-white font-bold py-3 px-6 rounded-lg flex items-center justify-center gap-2 transition-all">
                                        {saving ? 'Saving…' : 'Save Changes'}
                                    </button>
                                     <button type="button" onClick={() => { setDailyGoal(savedDailyGoal); setIsEditing(false); setMessage(''); }} disabled={saving} className="w-full sm:w-auto bg-white/10 hover:bg-white/15 text-white font-bold py-3 px-6 rounded-lg flex items-center justify-center gap-2 transition-all">
                                        Cancel
                                    </button>
                                     </>
                                ) : (
                                    <button type="button" onClick={() => setIsEditing(true)} className="w-full sm:w-auto bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 px-6 rounded-lg flex items-center justify-center gap-2 transition-all">
                                        <Edit size={18} /> Edit Profile
                                    </button>
                                )}

                                <button type="button" onClick={handleLogout} disabled={logoutBusy} className="w-full sm:w-auto bg-red-600/80 disabled:opacity-60 hover:bg-red-500 text-white font-bold py-3 px-6 rounded-lg flex items-center justify-center gap-2 transition-all">
                                    <LogOut size={18} /> {logoutBusy ? 'Logging out…' : 'Logout'}
                                </button>
                            </div>
                        </div>

                        <div className="profile-card md:col-span-3 bg-white/5 border border-white/10 rounded-2xl p-8">
                            <NotificationPreferences />
                        </div>
                    </div>
                </div>
            </div>
        </>
    );
};

export default ProfilePage;
