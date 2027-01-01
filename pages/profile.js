import React, { useState, useEffect, useCallback } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { gsap } from 'gsap';
import { User, Calendar, Target, Edit, LogOut, Coins, Flame, BookOpenCheck, Crosshair, ShieldCheck, Settings2, Lock, Check, MailCheck, MailWarning } from 'lucide-react';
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
import { parseDailyGoal, dailyGoalRangeError } from '../lib/uiLogic';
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
    // Load chalte waqt 'Could not load' / dash nahi dikhna chahiye —
    // woh sirf asal fail par. Tab tak saaf loading state.
    const [profileLoading, setProfileLoading] = useState(true);
    const [profileLoadError, setProfileLoadError] = useState('');
    const [retryingProfile, setRetryingProfile] = useState(false);
    const [nameInput, setNameInput] = useState('');
    const [nameBusy, setNameBusy] = useState(false);
    const [nameMessage, setNameMessage] = useState('');
    const [nameError, setNameError] = useState(false);
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [passwordBusy, setPasswordBusy] = useState(false);
    const [passwordMessage, setPasswordMessage] = useState('');
    // Kaunsi field galat hai — aria-invalid/describedby usi par.
    const [passwordErrorField, setPasswordErrorField] = useState('');
    const [verifyBusy, setVerifyBusy] = useState(false);
    const [verifyMessage, setVerifyMessage] = useState('');
    const [lockedAvatarMessage, setLockedAvatarMessage] = useState('');
    // Asal progress ek jagah: coins/streak user doc se (server ka
    // sach), solved/accuracy quizResults se — dashboard wala hisaab.
    // Na mile toh null = imaandaar '—', nakli 0 nahi.
    const [stats, setStats] = useState({ coins: null, streak: null, solved: null, accuracy: null });

    const loadProfile = useCallback(async (currentUser) => {
        setProfileLoading(true);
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
        } finally {
            setProfileLoading(false);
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
        // Empty while editing is allowed; asal value dikhta hai
        // (clamp nahi), save par 1..500 ka inline error aata hai.
        setDailyGoal(parseDailyGoal(e.target.value));
    };

    const handleUpdateProfile = async () => {
        const rangeError = dailyGoalRangeError(dailyGoal, { min: 1, max: 500 });
        if (rangeError) {
            setGoalError(rangeError);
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
            setNameError(true);
            setNameMessage('Enter a name between 1 and 60 characters.');
            document.getElementById('display-name')?.focus();
            return;
        }
        if (!user || nameBusy) return;
        setNameBusy(true);
        setNameError(false);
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
                setNameError(true);
                setNameMessage('Your account name was saved, but the leaderboard copy could not update yet. Save again in a moment to sync it.');
            }
            setUser({ ...user, displayName: name });
        } catch (err) {
            console.error('Name save failed:', err);
            setNameError(true);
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
            setPasswordErrorField('current-password');
            setPasswordMessage('Enter your current password first — changing it needs re-authentication.');
            document.getElementById('current-password')?.focus();
            return;
        }
        if (newPassword.length < 8) {
            setPasswordErrorField('new-password');
            setPasswordMessage('Use at least 8 characters for the new password.');
            document.getElementById('new-password')?.focus();
            return;
        }
        if (newPassword !== confirmPassword) {
            setPasswordErrorField('confirm-password');
            setPasswordMessage('The new passwords do not match. Type the same password in both boxes.');
            document.getElementById('confirm-password')?.focus();
            return;
        }
        setPasswordBusy(true);
        setPasswordErrorField('');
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
            setPasswordErrorField(
                code === 'auth/wrong-password' || code === 'auth/invalid-credential'
                    ? 'current-password'
                    : code === 'auth/weak-password' ? 'new-password' : 'form'
            );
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

            <main className="min-h-screen app-page-bg text-[var(--app-ink)] font-sans p-4 sm:p-6 lg:p-8">
                <div className="mx-auto w-full" style={{ maxWidth: 'var(--app-container, 1120px)' }}>
                    <div className="profile-header">
                        <PageHeader
                            title="My profile"
                            subtitle="Your account, daily goal and sign-in settings."
                            onBack={handleBackClick}
                        />
                    </div>

                    {/* Progress strip: chaar ek-jaise stat card, asal data.
                        Mobile 2x2, badi screen par 4 ek kataar mein. */}
                    <section aria-label="Your progress" className="profile-card app-card pf-stats-card">
                        <div className="pf-stats-grid">
                            {[
                                { label: 'JEE Coins', value: stats.coins, icon: Coins, chip: 'pf-chip-amber' },
                                { label: 'Day streak', value: stats.streak, icon: Flame, chip: 'pf-chip-amber' },
                                { label: 'Questions solved', value: stats.solved, icon: BookOpenCheck, chip: 'pf-chip-blue' },
                                { label: 'Accuracy', value: stats.accuracy === null ? null : `${stats.accuracy}%`, icon: Crosshair, chip: 'pf-chip-teal' },
                            ].map(({ label, value, icon: Icon, chip }) => (
                                <div key={label} className="pf-stat">
                                    <span className={`pf-stat-icon ${chip}`}>
                                        <Icon size={21} aria-hidden="true" />
                                    </span>
                                    <span className="pf-stat-body">
                                        <span className="pf-stat-value">{profileLoading ? '…' : value === null ? '—' : value}</span>
                                        <span className="pf-stat-label">{label}</span>
                                    </span>
                                </div>
                            ))}
                        </div>
                    </section>

                    {/* Santulan layout: baayein identity + notifications,
                        daayein settings — lambi khaali column nahi.
                        Mobile par kram: identity, settings, notifications. */}
                    <div className="pf-layout">
                        <div className="profile-card app-card pf-identity">
                            <div aria-hidden="true" className="pf-banner" />
                            <div className="pf-identity-body">
                                <div className="pf-avatar">
                                    {selectedAvatarOption?.icon ? (
                                        <span aria-hidden="true" className="pf-avatar-emoji">{selectedAvatarOption.icon}</span>
                                    ) : (
                                        <User size={56} className="text-[var(--app-blue-text)]" aria-hidden="true" />
                                    )}
                                </div>
                                <h2 className="pf-name" title={displayName}>{displayName}</h2>
                                <p className="pf-email" title={user.email || undefined}>{user.email}</p>
                                <div className="pf-chips">
                                    <span className={`pf-chip ${user.emailVerified ? 'pf-chip-teal' : 'pf-chip-amber'}`}>
                                        <ShieldCheck size={14} aria-hidden="true" /> {user.emailVerified ? 'Email verified' : 'Email not verified'}
                                    </span>
                                    <span className="pf-chip pf-chip-blue">
                                        <Calendar size={14} aria-hidden="true" /> Member since {memberSince}
                                    </span>
                                </div>
                                <div className="pf-avatar-block">
                                    <h3 className="pf-subhead">Avatar</h3>
                                    <div className="pf-avatar-list">
                                        {AVATAR_OPTIONS.map((option) => {
                                            const locked = option.id !== null && !isUnlocked(option.id);
                                            const selected = selectedAvatar === option.id;
                                            return locked ? (
                                                <button
                                                    key={option.name}
                                                    type="button"
                                                    onClick={() => handleLockedAvatar(option)}
                                                    className="pf-avatar-option pf-avatar-locked"
                                                    style={{ minHeight: 48 }}
                                                    aria-label={`${option.name} is locked. See how many coins it needs and how to unlock it.`}
                                                >
                                                    <span className="pf-avatar-option-label">
                                                        {option.icon ? <span aria-hidden="true">{option.icon}</span> : null}
                                                        <span className="pf-ellipsis">{option.name}</span>
                                                    </span>
                                                    <span className="pf-locked-tag"><Lock size={13} aria-hidden="true" /> Locked</span>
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
                                                    className={`pf-avatar-option${selected ? ' pf-avatar-selected' : ''}`}
                                                >
                                                    <span className="pf-avatar-option-label">
                                                        {option.icon ? <span aria-hidden="true">{option.icon}</span> : null}
                                                        <span className="pf-ellipsis">{option.name}{selected ? ' (selected)' : ''}</span>
                                                    </span>
                                                    {selected && <Check size={17} aria-hidden="true" className="shrink-0" />}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {lockedAvatarMessage && (
                                        <div role="status" className="pf-note pf-note-amber">
                                            <p>{lockedAvatarMessage}</p>
                                            <button type="button" onClick={() => router.push('/store')} className="pf-text-btn" style={{ minHeight: 44 }}>
                                                Open rewards store →
                                            </button>
                                        </div>
                                    )}
                                    {unlockError && (
                                        <div role="alert" className="pf-note pf-note-amber">
                                            <p>Your unlocks could not load, so an avatar may look locked even if you own it.</p>
                                            <button type="button" onClick={() => refreshUnlocks()} className="pf-text-btn" style={{ minHeight: 44 }}>
                                                Try loading unlocks again
                                            </button>
                                        </div>
                                    )}
                                    {avatarMessage && <p role="status" className="pf-note">{avatarMessage}</p>}
                                </div>
                            </div>
                        </div>

                        <div className="profile-card app-card pf-settings">
                            <div className="pf-section-head">
                                <span className="pf-section-icon pf-chip-blue"><Settings2 size={20} aria-hidden="true" /></span>
                                <span>
                                    <h3 className="pf-section-title">Study settings</h3>
                                    <p className="pf-section-sub">Your daily goal and account basics.</p>
                                </span>
                            </div>

                            <div className="pf-row">
                                <span className="pf-row-icon pf-chip-blue"><Calendar size={20} aria-hidden="true" /></span>
                                <div className="pf-row-body">
                                    <p className="pf-row-label">Member since</p>
                                    <p className="pf-row-value">{memberSince}</p>
                                </div>
                            </div>

                            <div className="pf-row pf-row-top">
                                <span className="pf-row-icon pf-chip-teal"><Target size={20} aria-hidden="true" /></span>
                                <div className="pf-row-body">
                                    {isEditing ? (
                                        <>
                                            <label htmlFor="daily-goal" className="pf-row-label">Daily study goal (questions a day)</label>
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
                                                className="pf-input pf-input-goal"
                                            />
                                            <p id="daily-goal-help" className="pf-help">
                                                Between 1 and 500 questions a day. Pick a number you can hit on a school day.
                                            </p>
                                            {goalError && (
                                                <p id="daily-goal-error" role="alert" className="pf-help pf-help-alert">{goalError}</p>
                                            )}
                                        </>
                                    ) : (
                                        <>
                                            <p className="pf-row-label">Daily study goal</p>
                                            <p className="pf-row-value">{profileLoading ? 'Loading…' : goalLoaded ? `${dailyGoal} questions a day` : 'Could not load — use Try again below'}</p>
                                        </>
                                    )}
                                </div>
                            </div>

                            {!profileLoading && profileLoadError && (
                                <div role="alert" className="pf-note pf-note-alert">
                                    <p>{profileLoadError}</p>
                                    <button type="button" onClick={retryProfileLoad} disabled={retryingProfile} aria-busy={retryingProfile} className="pf-text-btn" style={{ minHeight: 44 }}>
                                        {retryingProfile ? 'Retrying…' : 'Try again'}
                                    </button>
                                </div>
                            )}
                            {message && (
                                <p role={messageIsError ? 'alert' : 'status'} className={`pf-note${messageIsError ? ' pf-note-alert' : ''}`}>{message}</p>
                            )}

                            <div className="pf-verify">
                                <span className={`pf-row-icon ${user.emailVerified ? 'pf-chip-teal' : 'pf-chip-amber'}`}>
                                    {user.emailVerified
                                        ? <MailCheck size={20} aria-hidden="true" />
                                        : <MailWarning size={20} aria-hidden="true" />}
                                </span>
                                <div className="pf-row-body">
                                    <p className="pf-row-label">Email verification</p>
                                    <p className="pf-verify-text">
                                        {user.emailVerified
                                            ? 'verified ✓'
                                            : 'not verified yet. Verification is optional right now — your account keeps working either way.'}
                                    </p>
                                    {!user.emailVerified && (
                                        <button type="button" onClick={handleResendVerification} disabled={verifyBusy} aria-busy={verifyBusy} className="pf-text-btn" style={{ minHeight: 44 }}>
                                            {verifyBusy ? 'Sending…' : 'Resend verification link'}
                                        </button>
                                    )}
                                    {verifyMessage && <p role="status" className="pf-verify-text">{verifyMessage}</p>}
                                </div>
                            </div>

                            <div className="pf-divider" />

                            <div className="pf-section-head">
                                <span className="pf-section-icon pf-chip-teal"><ShieldCheck size={20} aria-hidden="true" /></span>
                                <span>
                                    <h3 className="pf-section-title">Account &amp; security</h3>
                                    <p className="pf-section-sub">Your name and sign-in password.</p>
                                </span>
                            </div>

                            <h4 className="pf-subhead">Display name</h4>
                            <label htmlFor="display-name" className="pf-field-label">Name shown on your profile and the leaderboard</label>
                            <div className="pf-inline-form">
                                <input
                                    id="display-name"
                                    type="text"
                                    autoComplete="name"
                                    maxLength={60}
                                    value={nameInput}
                                    onChange={(e) => { setNameInput(e.target.value); setNameMessage(''); setNameError(false); }}
                                    aria-invalid={nameError ? true : undefined}
                                    aria-describedby={nameError ? 'display-name-help display-name-message' : 'display-name-help'}
                                    className="pf-input pf-input-grow"
                                    style={{ minHeight: 48 }}
                                />
                                <button type="button" onClick={handleSaveName} disabled={nameBusy} aria-busy={nameBusy} className="pf-btn pf-btn-primary" style={{ minHeight: 48 }}>
                                    {nameBusy ? 'Saving…' : 'Save name'}
                                </button>
                            </div>
                            <p id="display-name-help" className="pf-help">
                                {nameInput.length} / 60 characters maximum — longer names cannot be typed here.
                            </p>
                            {nameMessage && (
                                <p id="display-name-message" role={nameError ? 'alert' : 'status'} className="pf-note">{nameMessage}</p>
                            )}

                            <h4 className="pf-subhead pf-subhead-spaced">Change password</h4>
                            {hasPasswordProvider ? (
                                <>
                                    <p className="pf-help pf-help-block">For safety, enter your current password first, then the new one (at least 8 characters).</p>
                                    <div className="pf-password-grid">
                                        <div className="pf-field pf-field-wide">
                                            <label htmlFor="current-password" className="pf-field-label">Current password</label>
                                            <input id="current-password" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => { setCurrentPassword(e.target.value); setPasswordMessage(''); setPasswordErrorField(''); }} aria-invalid={passwordErrorField === 'current-password' ? true : undefined} aria-describedby={passwordErrorField === 'current-password' ? 'password-message' : undefined} className="pf-input" style={{ minHeight: 48 }} />
                                        </div>
                                        <div className="pf-field">
                                            <label htmlFor="new-password" className="pf-field-label">New password</label>
                                            <input id="new-password" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => { setNewPassword(e.target.value); setPasswordMessage(''); setPasswordErrorField(''); }} aria-invalid={passwordErrorField === 'new-password' ? true : undefined} aria-describedby={passwordErrorField === 'new-password' ? 'password-message' : undefined} className="pf-input" style={{ minHeight: 48 }} />
                                        </div>
                                        <div className="pf-field">
                                            <label htmlFor="confirm-password" className="pf-field-label">Confirm new password</label>
                                            <input id="confirm-password" type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => { setConfirmPassword(e.target.value); setPasswordMessage(''); setPasswordErrorField(''); }} aria-invalid={passwordErrorField === 'confirm-password' ? true : undefined} aria-describedby={passwordErrorField === 'confirm-password' ? 'password-message' : undefined} className="pf-input" style={{ minHeight: 48 }} />
                                        </div>
                                    </div>
                                    {passwordMessage && (
                                        <p id="password-message" role={passwordErrorField ? 'alert' : 'status'} className="pf-note">{passwordMessage}</p>
                                    )}
                                    <button type="button" onClick={handleChangePassword} disabled={passwordBusy} aria-busy={passwordBusy} className="pf-btn pf-btn-primary pf-btn-spaced" style={{ minHeight: 48 }}>
                                        {passwordBusy ? 'Changing…' : 'Change password'}
                                    </button>
                                </>
                            ) : (
                                <p className="pf-help pf-help-block">This account signs in without a password, so there is no password to change here.</p>
                            )}
                            {!hasPasswordProvider && passwordMessage && (
                                <p id="password-message" role={passwordErrorField ? 'alert' : 'status'} className="pf-note">{passwordMessage}</p>
                            )}
                            <p className="pf-forgot">
                                <button type="button" onClick={() => router.push('/login')} className="pf-text-btn pf-text-btn-left" style={{ minHeight: 44 }}>
                                    Forgot your current password? Reset it from the login page
                                </button>
                            </p>

                            <div className="pf-actions">
                                {isEditing ? (
                                    <>
                                        <button type="button" onClick={handleUpdateProfile} disabled={saving} aria-busy={saving} className="pf-btn pf-btn-primary" style={{ minHeight: 48 }}>
                                            {saving ? 'Saving…' : 'Save daily goal'}
                                        </button>
                                        <button type="button" onClick={() => { setDailyGoal(savedDailyGoal); setIsEditing(false); setMessage(''); }} disabled={saving} className="pf-btn pf-btn-secondary" style={{ minHeight: 48 }}>
                                            Cancel
                                        </button>
                                    </>
                                ) : (
                                    <button type="button" disabled={!goalLoaded} onClick={() => setIsEditing(true)} className="pf-btn pf-btn-primary" style={{ minHeight: 48 }}>
                                        <Edit size={17} aria-hidden="true" /> Edit daily goal
                                    </button>
                                )}

                                <span className="pf-actions-spacer" />

                                {confirmingLogout ? (
                                    <>
                                        <span role="status" className="pf-logout-ask">
                                            Log out? Your progress stays saved.
                                        </span>
                                        <button type="button" onClick={handleLogout} disabled={logoutBusy} aria-busy={logoutBusy} className="pf-btn pf-btn-danger" style={{ minHeight: 48 }}>
                                            <LogOut size={17} aria-hidden="true" /> {logoutBusy ? 'Logging out…' : 'Yes, log out'}
                                        </button>
                                        <button type="button" onClick={() => setConfirmingLogout(false)} disabled={logoutBusy} className="pf-btn pf-btn-secondary" style={{ minHeight: 48 }}>
                                            Stay signed in
                                        </button>
                                    </>
                                ) : (
                                    <button type="button" onClick={() => setConfirmingLogout(true)} disabled={logoutBusy} className="pf-btn pf-btn-danger-outline" style={{ minHeight: 48 }}>
                                        <LogOut size={17} aria-hidden="true" /> Log out
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="profile-card app-card pf-notifications">
                            <NotificationPreferences />
                        </div>
                    </div>
                </div>
            </main>

            <style jsx>{`
                .pf-stats-card { padding: 16px; margin-bottom: 20px; }
                .pf-stats-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
                .pf-stat {
                    display: flex; align-items: center; gap: 12px; min-width: 0;
                    padding: 14px; border: 1px solid var(--app-border);
                    border-radius: 16px; background: var(--app-card-2);
                }
                .pf-stat-icon {
                    display: inline-flex; align-items: center; justify-content: center;
                    width: 42px; height: 42px; border-radius: 13px; flex-shrink: 0;
                }
                .pf-stat-body { min-width: 0; }
                .pf-stat-value {
                    display: block; font-size: 26px; line-height: 1.05; font-weight: 800;
                    letter-spacing: -0.02em; color: var(--app-ink);
                    font-variant-numeric: tabular-nums;
                    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
                }
                .pf-stat-label {
                    display: block; margin-top: 3px; font-size: 13px; line-height: 1.3;
                    font-weight: 600; color: var(--app-muted);
                }
                .pf-chip-blue { background: var(--app-blue-soft); color: var(--app-blue-text); }
                .pf-chip-teal { background: var(--app-teal-soft); color: var(--app-teal); }
                .pf-chip-amber { background: var(--app-amber-soft); color: var(--app-amber-text); }

                .pf-layout { display: flex; flex-direction: column; gap: 20px; }
                .pf-identity { order: 1; overflow: hidden; }
                .pf-settings { order: 2; padding: 22px 20px; }
                .pf-notifications { order: 3; padding: 22px 20px; }

                .pf-banner {
                    height: 88px; flex-shrink: 0;
                    background:
                        repeating-linear-gradient(to right, rgba(255, 255, 255, 0.07) 0 1px, transparent 1px 44px),
                        linear-gradient(120deg, var(--app-navy), var(--app-blue));
                }
                .pf-identity-body {
                    display: flex; flex-direction: column; align-items: center;
                    text-align: center; padding: 0 22px 24px; min-width: 0;
                }
                .pf-avatar {
                    width: 112px; height: 112px; margin-top: -56px; border-radius: 999px;
                    background: var(--app-blue-soft);
                    display: flex; align-items: center; justify-content: center;
                    box-shadow: 0 0 0 5px var(--app-card), 0 0 0 7px var(--app-blue-soft);
                }
                .pf-avatar-emoji { font-size: 3.6rem; line-height: 1; }
                .pf-name {
                    margin-top: 18px; max-width: 100%;
                    font-size: clamp(25px, 6vw, 30px); line-height: 1.15; font-weight: 800;
                    letter-spacing: -0.02em; color: var(--app-ink);
                    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
                }
                .pf-email {
                    margin-top: 5px; max-width: 100%; font-size: 14.5px; line-height: 1.45;
                    font-weight: 500; color: var(--app-muted);
                    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
                }
                .pf-chips {
                    display: flex; flex-wrap: wrap; justify-content: center;
                    gap: 8px; margin-top: 14px; max-width: 100%;
                }
                .pf-chip {
                    display: inline-flex; align-items: center; gap: 5px;
                    min-height: 28px; padding: 4px 11px; border-radius: 999px;
                    font-size: 12.5px; font-weight: 700; line-height: 1.3;
                }
                .pf-avatar-block { width: 100%; margin-top: 26px; text-align: left; }
                .pf-avatar-list { display: flex; flex-direction: column; gap: 9px; margin-top: 11px; }
                .pf-avatar-option {
                    display: flex; align-items: center; justify-content: space-between; gap: 10px;
                    width: 100%; padding: 10px 16px; border-radius: 999px;
                    border: 1px solid var(--app-border); background: var(--app-card);
                    color: var(--app-ink); font-size: 14.5px; font-weight: 600;
                    cursor: pointer; transition: background-color 0.15s ease, border-color 0.15s ease;
                }
                .pf-avatar-option:hover:not(:disabled) { border-color: var(--app-border-strong); background: var(--app-card-2); }
                .pf-avatar-option:disabled { opacity: 0.6; cursor: default; }
                .pf-avatar-selected {
                    background: var(--app-blue); border-color: var(--app-blue); color: #FFFFFF;
                }
                .pf-avatar-selected:hover:not(:disabled) { background: var(--app-blue-hover); border-color: var(--app-blue-hover); }
                .pf-avatar-locked { color: var(--app-muted); }
                .pf-avatar-option-label {
                    display: inline-flex; align-items: center; gap: 8px; min-width: 0;
                }
                .pf-ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .pf-locked-tag {
                    display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0;
                    font-size: 12px; font-weight: 700; color: var(--app-amber-text);
                }

                .pf-section-head { display: flex; align-items: center; gap: 13px; margin-bottom: 8px; min-width: 0; }
                .pf-section-icon {
                    display: inline-flex; align-items: center; justify-content: center;
                    width: 42px; height: 42px; border-radius: 13px; flex-shrink: 0;
                }
                .pf-section-title {
                    font-size: 20px; line-height: 1.2; font-weight: 800;
                    letter-spacing: -0.01em; color: var(--app-ink);
                }
                .pf-section-sub { margin-top: 2px; font-size: 13.5px; line-height: 1.45; color: var(--app-muted); }
                .pf-subhead {
                    font-size: 15.5px; line-height: 1.3; font-weight: 700; color: var(--app-ink);
                }
                .pf-subhead-spaced { margin-top: 28px; }
                .pf-divider { height: 1px; background: var(--app-border); margin: 26px 0 22px; }

                .pf-row {
                    display: flex; align-items: center; gap: 14px;
                    min-height: 64px; padding: 10px 0;
                    border-bottom: 1px solid var(--app-border);
                }
                .pf-row-top { align-items: flex-start; }
                .pf-row-top .pf-row-icon { margin-top: 2px; }
                .pf-row-icon {
                    display: inline-flex; align-items: center; justify-content: center;
                    width: 42px; height: 42px; border-radius: 13px; flex-shrink: 0;
                }
                .pf-row-body { min-width: 0; flex: 1; }
                .pf-row-label {
                    display: block; font-size: 13px; line-height: 1.4;
                    font-weight: 600; color: var(--app-muted);
                }
                .pf-row-value {
                    margin-top: 2px; font-size: 17px; line-height: 1.35;
                    font-weight: 700; color: var(--app-ink);
                    overflow-wrap: anywhere;
                }

                .pf-verify {
                    display: flex; align-items: flex-start; gap: 14px;
                    margin-top: 18px; padding: 16px;
                    border: 1px solid var(--app-border); border-radius: 16px;
                    background: var(--app-card-2);
                }
                .pf-verify-text {
                    margin-top: 2px; font-size: 14px; line-height: 1.55; color: var(--app-text);
                    overflow-wrap: anywhere;
                }

                .pf-field-label {
                    display: block; margin-top: 8px; font-size: 13.5px; line-height: 1.45;
                    font-weight: 600; color: var(--app-text);
                }
                .pf-input {
                    display: block; width: 100%; margin-top: 7px;
                    padding: 10px 14px; border-radius: 12px;
                    border: 1px solid var(--app-border); background: var(--app-card-2);
                    color: var(--app-ink); font-size: 16px; font-weight: 600;
                }
                .pf-input:focus { border-color: var(--app-blue); outline: 2px solid var(--app-blue-soft); outline-offset: 0; }
                .pf-input-goal { width: 132px; font-size: 18px; font-variant-numeric: tabular-nums; }
                .pf-input-grow { flex: 1; min-width: 0; margin-top: 0; }
                .pf-inline-form { display: flex; flex-direction: column; gap: 11px; margin-top: 9px; }
                .pf-password-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
                .pf-field { min-width: 0; }
                .pf-field .pf-field-label { margin-top: 0; }
                .pf-help { margin-top: 8px; font-size: 13.5px; line-height: 1.55; color: var(--app-muted); }
                .pf-help-block { margin-top: 6px; margin-bottom: 14px; }
                .pf-help-alert { color: var(--app-alert); font-weight: 600; }
                .pf-forgot { margin-top: 6px; }

                .pf-btn {
                    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
                    padding: 11px 24px; border-radius: 999px; border: 1px solid transparent;
                    font-size: 15px; font-weight: 700; line-height: 1.25; cursor: pointer;
                    transition: background-color 0.15s ease, border-color 0.15s ease;
                    white-space: nowrap;
                }
                .pf-btn:disabled { opacity: 0.55; cursor: default; }
                .pf-btn-primary { background: var(--app-blue); color: #FFFFFF; }
                .pf-btn-primary:hover:not(:disabled) { background: var(--app-blue-hover); }
                .pf-btn-secondary {
                    background: var(--app-card); border-color: var(--app-border); color: var(--app-ink);
                }
                .pf-btn-secondary:hover:not(:disabled) { background: var(--app-card-2); border-color: var(--app-border-strong); }
                .pf-btn-danger { background: #B91C1C; color: #FFFFFF; }
                .pf-btn-danger:hover:not(:disabled) { background: #991B1B; }
                .pf-btn-danger-outline {
                    background: var(--app-card); border-color: var(--app-alert); color: var(--app-alert);
                }
                .pf-btn-danger-outline:hover:not(:disabled) { background: var(--app-alert-soft); }
                .pf-btn-spaced { margin-top: 16px; }
                .pf-text-btn {
                    display: inline-flex; align-items: center; padding: 6px 2px;
                    background: none; border: none; cursor: pointer;
                    font-size: 14px; font-weight: 700; color: var(--app-blue-text);
                    text-align: left;
                }
                .pf-text-btn:disabled { opacity: 0.55; cursor: default; }
                .pf-text-btn:hover:not(:disabled) { text-decoration: underline; }
                .pf-avatar-option:focus-visible, .pf-btn:focus-visible, .pf-text-btn:focus-visible {
                    outline: 2px solid var(--app-blue); outline-offset: 2px;
                }

                .pf-note {
                    margin-top: 14px; font-size: 14px; line-height: 1.6; color: var(--app-text);
                    overflow-wrap: anywhere;
                }
                .pf-note-amber { color: var(--app-amber-text); }
                .pf-note-alert { color: var(--app-alert); }

                .pf-actions {
                    display: flex; flex-direction: column; gap: 11px;
                    margin-top: 30px; padding-top: 22px;
                    border-top: 1px solid var(--app-border);
                }
                .pf-actions .pf-btn { width: 100%; }
                .pf-actions-spacer { display: none; }
                .pf-logout-ask {
                    font-size: 14px; font-weight: 600; color: var(--app-ink);
                    align-self: center; text-align: center;
                }

                @media (min-width: 640px) {
                    .pf-stats-card { padding: 20px; }
                    .pf-settings, .pf-notifications { padding: 28px; }
                    .pf-inline-form { flex-direction: row; align-items: stretch; }
                    .pf-password-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
                    .pf-field-wide { grid-column: span 2; }
                    .pf-actions { flex-direction: row; flex-wrap: wrap; align-items: center; }
                    .pf-actions .pf-btn { width: auto; }
                    .pf-actions-spacer { display: block; flex: 1; }
                    .pf-logout-ask { text-align: left; }
                }
                @media (min-width: 1024px) {
                    .pf-stats-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
                    .pf-layout {
                        display: grid; gap: 24px; align-items: start;
                        grid-template-columns: 348px minmax(0, 1fr);
                    }
                    .pf-identity { grid-column: 1; grid-row: 1; }
                    .pf-notifications { grid-column: 1; grid-row: 2; }
                    .pf-settings { grid-column: 2; grid-row: 1 / span 2; }
                }
                @media (prefers-reduced-motion: reduce) {
                    .pf-avatar-option, .pf-btn { transition: none; }
                }
            `}</style>
        </>
    );
};

export default ProfilePage;
