import React, { useState, useEffect, useCallback } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { gsap } from 'gsap';
import { User, Calendar, Target, Edit, LogOut, Coins, Flame, BookOpenCheck, Crosshair, ShieldCheck, Settings2 } from 'lucide-react';
import { auth, db, isFirebaseInitialized } from '../lib/firebase';
import {
    signOut, updateProfile, sendEmailVerification,
    reauthenticateWithCredential, EmailAuthProvider, updatePassword,
} from 'firebase/auth';
import { doc, getDoc, setDoc, collection, query, where, getDocs, limit } from 'firebase/firestore';
import { apiPost } from '../lib/apiAuth';
import { API_BASE_URL } from '../lib/config';
import { useUnlocks } from '../lib/useUnlocks';
import NotificationPreferences from '../components/NotificationPreferences';
import { parseDailyGoal } from '../lib/uiLogic';
import { clearClientSessionData } from '../lib/sessionCleanup';
import { logoutWithBackend } from '../lib/logout';
import { apiErrorMessage } from '../lib/backendError';
import { toast } from '../lib/toast';
import PageHeader from '../components/PageHeader';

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
    const { selectedAvatar, isUnlocked, itemState, refresh: refreshUnlocks, error: unlockError } = useUnlocks({ enabled: Boolean(user) });
    const [avatarMessage, setAvatarMessage] = useState('');
    const [avatarBusy, setAvatarBusy] = useState(false);
    const [logoutBusy, setLogoutBusy] = useState(false);
    const [confirmingLogout, setConfirmingLogout] = useState(false);
    const [goalError, setGoalError] = useState('');
    const [messageIsError, setMessageIsError] = useState(false);
    // Load fail ho toh default goal ko asal saved goal mat dikhao:
    // goalLoaded false = number bharosa layak nahi, retry dikhao.
    const [goalLoaded, setGoalLoaded] = useState(false);
    const [profileLoadError, setProfileLoadError] = useState('');
    const [retryingProfile, setRetryingProfile] = useState(false);
    const [nameInput, setNameInput] = useState('');
    const [nameBusy, setNameBusy] = useState(false);
    const [nameMessage, setNameMessage] = useState('');
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [passwordBusy, setPasswordBusy] = useState(false);
    const [passwordMessage, setPasswordMessage] = useState('');
    const [verifyBusy, setVerifyBusy] = useState(false);
    const [verifyMessage, setVerifyMessage] = useState('');
    const [lockedAvatarMessage, setLockedAvatarMessage] = useState('');
    // Asal progress ek jagah: coins/streak user doc se (server ka
    // sach), solved/accuracy quizResults se — dashboard wala hisaab.
    // Na mile toh null = imaandaar '—', nakli 0 nahi.
    const [stats, setStats] = useState({ coins: null, streak: null, solved: null, accuracy: null });

    const loadProfile = useCallback(async (currentUser) => {
        setProfileLoadError('');
        try {
            const snap = await getDoc(doc(db, 'users', currentUser.uid));
            if (snap.exists() && typeof snap.data().dailyGoal === 'number') {
                setDailyGoal(snap.data().dailyGoal);
                setSavedDailyGoal(snap.data().dailyGoal);
            }
            const data = snap.exists() ? snap.data() : {};
            let solved = null;
            let accuracy = null;
            try {
                const resultsSnap = await getDocs(query(
                    collection(db, 'quizResults'),
                    where('userId', '==', currentUser.uid),
                    limit(200)
                ));
                let total = 0;
                let correct = 0;
                resultsSnap.forEach((resultDoc) => {
                    total += resultDoc.data().totalQuestions || 0;
                    correct += resultDoc.data().correctAnswers || 0;
                });
                solved = total;
                accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;
            } catch (statsErr) {
                console.error('Profile stats load failed:', statsErr);
            }
            setStats({
                coins: typeof data.jeeCoins === 'number' ? data.jeeCoins : null,
                streak: typeof data.streak === 'number' ? data.streak : null,
                solved,
                accuracy,
            });
            setGoalLoaded(true);
        } catch (err) {
            console.error('Profile load failed:', err);
            setGoalLoaded(false);
            setProfileLoadError('Your saved profile details could not load, so your daily goal is not shown as a saved value below. Check your connection and try again.');
        }
    }, []);

    useEffect(() => {
        if (!isFirebaseInitialized || !auth || !db) return undefined;
        const unsubscribe = auth.onAuthStateChanged((currentUser) => {
            if (!currentUser) {
                const next = encodeURIComponent(router.asPath || '/profile');
                router.replace(`/login?next=${next}`);
                return;
            }
            setUser(currentUser);
            setNameInput(currentUser.displayName || '');
            loadProfile(currentUser);
        });
        return () => unsubscribe();
    }, [router, loadProfile]);

    const retryProfileLoad = async () => {
        if (!user || retryingProfile) return;
        setRetryingProfile(true);
        try { await loadProfile(user); } finally { setRetryingProfile(false); }
    };

    useEffect(() => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
        if (!document.querySelector(".profile-card, .profile-header")) return undefined;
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


    const handleSaveName = async () => {
        const name = nameInput.trim();
        if (!name || name.length > 60) {
            setNameMessage('Enter a name between 1 and 60 characters.');
            document.getElementById('display-name')?.focus();
            return;
        }
        if (!user || nameBusy) return;
        setNameBusy(true);
        setNameMessage('');
        try {
            await updateProfile(user, { displayName: name });
            // Leaderboard naam users doc se padhta hai — wahan bhi wahi.
            try {
                await setDoc(doc(db, 'users', user.uid), { displayName: name }, { merge: true });
                setNameMessage('Name saved. It will show on your profile and the leaderboard.');
                toast('Name saved.', 'success');
            } catch (docErr) {
                console.error('Name doc save failed:', docErr);
                setNameMessage('Your account name was saved, but the leaderboard copy could not update yet. Save again in a moment to sync it.');
            }
            setUser({ ...user, displayName: name });
        } catch (err) {
            console.error('Name save failed:', err);
            setNameMessage('Your name could not save. Check your connection and try again — your old name is unchanged.');
        } finally {
            setNameBusy(false);
        }
    };

    const hasPasswordProvider = Boolean(user?.providerData?.some(
        (provider) => provider.providerId === 'password'
    ));

    const handleChangePassword = async () => {
        if (!user || passwordBusy) return;
        if (!currentPassword) {
            setPasswordMessage('Enter your current password first — changing it needs re-authentication.');
            document.getElementById('current-password')?.focus();
            return;
        }
        if (newPassword.length < 8) {
            setPasswordMessage('Use at least 8 characters for the new password.');
            document.getElementById('new-password')?.focus();
            return;
        }
        if (newPassword !== confirmPassword) {
            setPasswordMessage('The new passwords do not match. Type the same password in both boxes.');
            document.getElementById('confirm-password')?.focus();
            return;
        }
        setPasswordBusy(true);
        setPasswordMessage('');
        try {
            const credential = EmailAuthProvider.credential(user.email, currentPassword);
            await reauthenticateWithCredential(user, credential);
            await updatePassword(user, newPassword);
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
            setPasswordMessage('Password changed. Use the new password next time you sign in.');
            toast('Password changed.', 'success');
        } catch (err) {
            console.error('Password change failed:', err);
            const code = err?.code || '';
            setPasswordMessage(
                code === 'auth/wrong-password' || code === 'auth/invalid-credential'
                    ? 'Your current password did not match, so nothing was changed. Check it and try again.'
                    : code === 'auth/weak-password'
                        ? 'That new password is too weak. Use at least 8 characters.'
                        : code === 'auth/too-many-requests'
                            ? 'Too many attempts for now. Wait a few minutes, then try again — nothing was changed.'
                            : 'Your password could not change. Check your connection and try again — your old password still works.'
            );
        } finally {
            setPasswordBusy(false);
        }
    };

    const handleResendVerification = async () => {
        if (!user || verifyBusy || user.emailVerified) return;
        setVerifyBusy(true);
        setVerifyMessage('');
        try {
            await sendEmailVerification(user);
            setVerifyMessage(`Verification link sent to ${user.email}. Check your inbox and spam folder. Verification is optional right now — your account keeps working either way.`);
            toast('Verification link sent.', 'success');
        } catch (err) {
            console.error('Verification resend failed:', err);
            setVerifyMessage(err?.code === 'auth/too-many-requests'
                ? 'Too many verification emails for now. Wait a few minutes, then try again.'
                : 'The verification link could not send. Check your connection and try again.');
        } finally {
            setVerifyBusy(false);
        }
    };

    const handleLockedAvatar = (option) => {
        const item = itemState(option.id);
        const priceText = item && typeof item.price === 'number'
            ? `It costs ${item.price} JEE Coins in the rewards store.`
            : 'Its price is shown in the rewards store.';
        const msg = `${option.name} is locked. ${priceText} Earn coins from practice quizzes, mock tests and battles, then unlock it in the store — after that you can select it here.`;
        setLockedAvatarMessage(msg);
        toast(msg, 'error');
    };

    const handleBackClick = () => router.push('/dashboard');

    if (!user) {
        return (
            <main className="min-h-screen app-page-bg text-[var(--app-ink)] font-sans p-4 sm:p-8">
                <Head>
                    <title>My profile | JEE Solver</title>
                </Head>
                <p role={message ? 'alert' : 'status'}>{message || 'Loading your profile…'}</p>
                {!message && (
                    <div aria-hidden="true" style={{ display: 'grid', gap: 16, maxWidth: 720, marginTop: 20 }}>
                        <div className="skeleton" style={{ height: 180, borderRadius: 16, background: 'var(--app-card)' }} />
                        <div className="skeleton" style={{ height: 140, borderRadius: 16, background: 'var(--app-card)' }} />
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

            <main className="min-h-screen app-page-bg text-[var(--app-ink)] font-sans p-4 sm:p-8">
                <div className="max-w-5xl mx-auto">
                    <div className="profile-header">
                        <PageHeader
                            title="My profile"
                            subtitle="Your account, daily goal and sign-in settings."
                            onBack={handleBackClick}
                        />
                    </div>


                    <section aria-label="Your progress" className="profile-card app-card p-5 sm:p-6 mb-6">
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                            {[
                                { label: 'JEE Coins', value: stats.coins, icon: Coins, chip: 'bg-[var(--app-amber-soft)] text-[var(--app-amber-text)]' },
                                { label: 'Day streak', value: stats.streak, icon: Flame, chip: 'bg-[var(--app-amber-soft)] text-[var(--app-amber-text)]' },
                                { label: 'Questions solved', value: stats.solved, icon: BookOpenCheck, chip: 'bg-[var(--app-blue-soft)] text-[var(--app-blue-text)]' },
                                { label: 'Accuracy', value: stats.accuracy === null ? null : `${stats.accuracy}%`, icon: Crosshair, chip: 'bg-[var(--app-teal-soft)] text-[var(--app-teal)]' },
                            ].map(({ label, value, icon: Icon, chip }) => (
                                <div key={label} className="flex items-center gap-3 min-w-0">
                                    <span className={`inline-flex items-center justify-center w-11 h-11 rounded-2xl shrink-0 ${chip}`}>
                                        <Icon size={22} aria-hidden="true" />
                                    </span>
                                    <span className="min-w-0">
                                        <span className="block text-2xl font-extrabold leading-none text-[var(--app-ink)]">{value === null ? '—' : value}</span>
                                        <span className="block text-sm text-[var(--app-muted)] mt-1">{label}</span>
                                    </span>
                                </div>
                            ))}
                        </div>
                    </section>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <div className="profile-card app-card md:col-span-1 overflow-hidden flex flex-col items-center text-center">
                            <div aria-hidden="true" className="w-full h-20 shrink-0" style={{ background: 'linear-gradient(120deg, var(--app-navy), var(--app-blue))' }} />
                            <div className="px-5 sm:px-8 pb-6 flex flex-col items-center w-full">
                            <div className="w-28 h-28 rounded-full bg-[var(--app-blue-soft)] ring-4 ring-[var(--app-card)] flex items-center justify-center mb-4" style={{ marginTop: -56 }}>
                                {selectedAvatarOption?.icon ? (
                                    <span aria-hidden="true" style={{ fontSize: '4rem' }}>{selectedAvatarOption.icon}</span>
                                ) : (
                                    <User size={64} className="text-[var(--app-ink)]" />
                                )}
                            </div>
                            <h2 className="text-2xl font-bold text-[var(--app-ink)]" style={{ overflowWrap: 'anywhere' }}>{displayName}</h2>
                            <p className="text-[var(--app-text)]" style={{ overflowWrap: 'anywhere' }}>{user.email}</p>
                            <div className="flex flex-wrap justify-center gap-2 mt-3">
                                <span className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1 rounded-full bg-[var(--app-teal-soft)] text-[var(--app-teal)]">
                                    <ShieldCheck size={14} aria-hidden="true" /> {user.emailVerified ? 'Email verified' : 'Email not verified'}
                                </span>
                                <span className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1 rounded-full bg-[var(--app-blue-soft)] text-[var(--app-blue-text)]">
                                    <Calendar size={14} aria-hidden="true" /> Member since {memberSince}
                                </span>
                            </div>
                            <div className="mt-6 w-full">
                                <h3 className="text-sm font-bold text-[var(--app-text)] mb-3">Avatar</h3>
                                <div className="flex flex-col gap-2">
                                    {AVATAR_OPTIONS.map((option) => {
                                        const locked = option.id !== null && !isUnlocked(option.id);
                                        const selected = selectedAvatar === option.id;
                                        return locked ? (
                                            <button
                                                key={option.name}
                                                type="button"
                                                onClick={() => handleLockedAvatar(option)}
                                                className="w-full min-h-[48px] py-3 px-4 rounded-full bg-[var(--app-card)] border border-[var(--app-border)] text-[var(--app-text)] font-semibold"
                                                style={{ minHeight: 48 }}
                                                aria-label={`${option.name} is locked. See how many coins it needs and how to unlock it.`}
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
                                                className={`w-full py-3 px-3 rounded-full font-semibold border ${selected ? 'bg-blue-600 text-[#FFFFFF] border-blue-400' : 'bg-[var(--app-card)] text-[var(--app-ink)] border-[var(--app-border)]'}`}
                                            >
                                                {option.icon ? <span aria-hidden="true">{option.icon} </span> : ''}{option.name}{selected ? ' (selected)' : ''}
                                            </button>
                                        );
                                    })}
                                </div>
                                {lockedAvatarMessage && (
                                    <div role="status" className="text-sm text-[var(--app-amber-text)] mt-3" style={{ lineHeight: 1.6 }}>
                                        <p>{lockedAvatarMessage}</p>
                                        <button type="button" onClick={() => router.push('/store')} className="text-[var(--app-blue-text)] font-semibold" style={{ minHeight: 44 }}>
                                            Open rewards store →
                                        </button>
                                    </div>
                                )}
                                {unlockError && (
                                    <div role="alert" className="text-sm text-[var(--app-amber-text)] mt-3">
                                        <p>Your unlocks could not load, so an avatar may look locked even if you own it.</p>
                                        <button type="button" onClick={() => refreshUnlocks()} className="text-[var(--app-blue-text)] font-semibold" style={{ minHeight: 44 }}>
                                            Try loading unlocks again
                                        </button>
                                    </div>
                                )}
                                {avatarMessage && <p role="status" className="text-sm text-[var(--app-text)] mt-3">{avatarMessage}</p>}
                            </div>
                            </div>
                        </div>

                        <div className="profile-card app-card md:col-span-2 p-5 sm:p-8">
                            <h3 className="text-2xl font-bold text-[var(--app-ink)] mb-1 flex items-center gap-2"><Settings2 size={24} aria-hidden="true" className="text-[var(--app-blue-text)]" /> Study settings</h3>
                            <p className="text-sm text-[var(--app-muted)] mb-6">Your daily goal and account basics.</p>
                            <div className="space-y-6">
                                <div className="flex items-center gap-4">
                                    <Calendar className="text-[var(--app-blue-text)]" size={24} />
                                    <div>
                                        <p className="text-sm text-[var(--app-text)]">Member since</p>
                                        <p className="text-lg font-semibold text-[var(--app-ink)]">{memberSince}</p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-4">
                                    <Target className="text-[var(--app-teal)]" size={24} />
                                    <div>
                                        {isEditing ? (
                                            <>
                                                <label htmlFor="daily-goal" className="text-sm text-[var(--app-text)]">Daily study goal (questions a day)</label>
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
                                                    className="bg-[var(--app-card-2)] border border-[var(--app-border)] rounded-md px-3 py-2 w-28 text-lg font-semibold text-[var(--app-ink)] block mt-1"
                                                />
                                                <p id="daily-goal-help" className="text-sm text-[var(--app-text)] mt-1">
                                                    Between 1 and 500 questions a day. Pick a number you can hit on a school day.
                                                </p>
                                                {goalError && (
                                                    <p id="daily-goal-error" role="alert" className="text-sm text-[var(--app-alert)] mt-1">{goalError}</p>
                                                )}
                                            </>
                                        ) : (
                                            <>
                                                <p className="text-sm text-[var(--app-text)]">Daily study goal</p>
                                                <p className="text-lg font-semibold text-[var(--app-ink)]">{goalLoaded ? `${dailyGoal} questions a day` : 'Could not load — use Try again below'}</p>
                                            </>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {profileLoadError && (
                                <div role="alert" className="text-sm mt-4 text-[var(--app-alert)]">
                                    <p>{profileLoadError}</p>
                                    <button type="button" onClick={retryProfileLoad} disabled={retryingProfile} aria-busy={retryingProfile} className="text-[var(--app-blue-text)] font-semibold" style={{ minHeight: 44 }}>
                                        {retryingProfile ? 'Retrying…' : 'Try again'}
                                    </button>
                                </div>
                            )}
                            {message && (
                                <p role={messageIsError ? 'alert' : 'status'} className={`text-sm mt-4 ${messageIsError ? 'text-[var(--app-alert)]' : 'text-[var(--app-text)]'}`}>{message}</p>
                            )}
                            <div className="mt-6 text-sm text-[var(--app-text)]" style={{ lineHeight: 1.7 }}>
                                <p>
                                    Email verification: {user.emailVerified
                                        ? 'verified ✓'
                                        : 'not verified yet. Verification is optional right now — your account keeps working either way.'}
                                </p>
                                {!user.emailVerified && (
                                    <button type="button" onClick={handleResendVerification} disabled={verifyBusy} aria-busy={verifyBusy} className="text-[var(--app-blue-text)] font-semibold" style={{ minHeight: 44 }}>
                                        {verifyBusy ? 'Sending…' : 'Resend verification link'}
                                    </button>
                                )}
                                {verifyMessage && <p role="status">{verifyMessage}</p>}
                            </div>

                            <div className="mt-8 pt-6 border-t border-[var(--app-border)]">
                                <h3 className="text-lg font-bold text-[var(--app-ink)] mb-3 flex items-center gap-2"><ShieldCheck size={20} aria-hidden="true" className="text-[var(--app-teal)]" /> Account &amp; security</h3>
                                <h4 className="text-base font-bold text-[var(--app-ink)] mb-2">Display name</h4>
                                <label htmlFor="display-name" className="text-sm text-[var(--app-text)]">Name shown on your profile and the leaderboard</label>
                                <div className="flex flex-col sm:flex-row gap-3 mt-2">
                                    <input
                                        id="display-name"
                                        type="text"
                                        autoComplete="name"
                                        maxLength={60}
                                        value={nameInput}
                                        onChange={(e) => { setNameInput(e.target.value); setNameMessage(''); }}
                                        className="bg-[var(--app-card-2)] border border-[var(--app-border)] rounded-md px-3 py-2 text-[var(--app-ink)] flex-1"
                                        style={{ minHeight: 48 }}
                                    />
                                    <button type="button" onClick={handleSaveName} disabled={nameBusy} aria-busy={nameBusy} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-[#FFFFFF] font-bold py-3 px-6 rounded-full" style={{ minHeight: 48 }}>
                                        {nameBusy ? 'Saving…' : 'Save name'}
                                    </button>
                                </div>
                                {nameMessage && <p role="status" className="text-sm text-[var(--app-text)] mt-2">{nameMessage}</p>}
                            </div>

                            <div className="mt-8 pt-6 border-t border-[var(--app-border)]">
                                <h4 className="text-base font-bold text-[var(--app-ink)] mb-3">Change password</h4>
                                {hasPasswordProvider ? (
                                    <>
                                        <p className="text-sm text-[var(--app-text)] mb-3">For safety, enter your current password first, then the new one (at least 8 characters).</p>
                                        <div className="grid gap-3">
                                            <div>
                                                <label htmlFor="current-password" className="text-sm text-[var(--app-text)]">Current password</label>
                                                <input id="current-password" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => { setCurrentPassword(e.target.value); setPasswordMessage(''); }} className="bg-[var(--app-card-2)] border border-[var(--app-border)] rounded-md px-3 py-2 text-[var(--app-ink)] block w-full mt-1" style={{ minHeight: 48 }} />
                                            </div>
                                            <div>
                                                <label htmlFor="new-password" className="text-sm text-[var(--app-text)]">New password</label>
                                                <input id="new-password" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => { setNewPassword(e.target.value); setPasswordMessage(''); }} className="bg-[var(--app-card-2)] border border-[var(--app-border)] rounded-md px-3 py-2 text-[var(--app-ink)] block w-full mt-1" style={{ minHeight: 48 }} />
                                            </div>
                                            <div>
                                                <label htmlFor="confirm-password" className="text-sm text-[var(--app-text)]">Confirm new password</label>
                                                <input id="confirm-password" type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => { setConfirmPassword(e.target.value); setPasswordMessage(''); }} className="bg-[var(--app-card-2)] border border-[var(--app-border)] rounded-md px-3 py-2 text-[var(--app-ink)] block w-full mt-1" style={{ minHeight: 48 }} />
                                            </div>
                                            <button type="button" onClick={handleChangePassword} disabled={passwordBusy} aria-busy={passwordBusy} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-[#FFFFFF] font-bold py-3 px-6 rounded-full sm:w-auto" style={{ minHeight: 48 }}>
                                                {passwordBusy ? 'Changing…' : 'Change password'}
                                            </button>
                                        </div>
                                    </>
                                ) : (
                                    <p className="text-sm text-[var(--app-text)]">This account signs in without a password, so there is no password to change here.</p>
                                )}
                                {passwordMessage && <p role="status" className="text-sm text-[var(--app-text)] mt-2">{passwordMessage}</p>}
                                <p className="text-sm text-[var(--app-text)] mt-2">
                                    <button type="button" onClick={() => router.push('/login')} className="text-[var(--app-blue-text)] font-semibold" style={{ minHeight: 44 }}>
                                        Forgot your current password? Reset it from the login page
                                    </button>
                                </p>
                            </div>

                            <div className="mt-10 pt-6 border-t border-[var(--app-border)] flex flex-col sm:flex-row gap-4">
                                {isEditing ? (
                                     <>
                                     <button type="button" onClick={handleUpdateProfile} disabled={saving} className="w-full sm:w-auto bg-green-700 hover:bg-green-800 text-[#FFFFFF] font-bold py-3 px-6 rounded-full flex items-center justify-center gap-2 transition-all">
                                        {saving ? 'Saving…' : 'Save daily goal'}
                                    </button>
                                     <button type="button" onClick={() => { setDailyGoal(savedDailyGoal); setIsEditing(false); setMessage(''); }} disabled={saving} className="w-full sm:w-auto bg-[var(--app-card)] hover:bg-[var(--app-card)] text-[var(--app-ink)] font-bold py-3 px-6 rounded-full flex items-center justify-center gap-2 transition-all">
                                        Cancel
                                    </button>
                                     </>
                                ) : (
                                    <button type="button" disabled={!goalLoaded} onClick={() => setIsEditing(true)} className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-[#FFFFFF] font-bold py-3 px-6 rounded-full flex items-center justify-center gap-2 transition-all">
                                        <Edit size={18} aria-hidden="true" /> Edit daily goal
                                    </button>
                                )}

                                {confirmingLogout ? (
                                    <>
                                        <span role="status" className="text-sm text-[var(--app-ink)] self-center">
                                            Log out? Your progress stays saved.
                                        </span>
                                        <button type="button" onClick={handleLogout} disabled={logoutBusy} aria-busy={logoutBusy} className="w-full sm:w-auto bg-red-700 disabled:opacity-60 hover:bg-red-800 text-[#FFFFFF] font-bold py-3 px-6 rounded-full flex items-center justify-center gap-2" style={{ minHeight: 48 }}>
                                            <LogOut size={18} aria-hidden="true" /> {logoutBusy ? 'Logging out…' : 'Yes, log out'}
                                        </button>
                                        <button type="button" onClick={() => setConfirmingLogout(false)} disabled={logoutBusy} className="w-full sm:w-auto bg-[var(--app-card)] hover:bg-[var(--app-card)] text-[var(--app-ink)] font-bold py-3 px-6 rounded-full" style={{ minHeight: 48 }}>
                                            Stay signed in
                                        </button>
                                    </>
                                ) : (
                                    <button type="button" onClick={() => setConfirmingLogout(true)} disabled={logoutBusy} className="w-full sm:w-auto bg-[var(--app-card)] border border-red-400/50 disabled:opacity-60 hover:bg-[var(--app-card)] text-[var(--app-alert)] font-bold py-3 px-6 rounded-full flex items-center justify-center gap-2" style={{ minHeight: 48 }}>
                                        <LogOut size={18} aria-hidden="true" /> Log out
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="profile-card app-card md:col-span-3 p-5 sm:p-8">
                            <NotificationPreferences />
                        </div>
                    </div>
                </div>
            </main>
        </>
    );
};

export default ProfilePage;
