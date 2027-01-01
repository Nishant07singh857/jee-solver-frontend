import React, { useState, useEffect, useRef } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { gsap } from 'gsap';
import { Mail, Lock, User, AlertTriangle, ChevronRight, Brain, CheckCircle2 } from 'lucide-react';
// Runtime fix H-2: login public page hai — Firebase/Firestore SDK
// first-load mein nahi aana chahiye. Config pure env se, SDK sirf
// submit/reset/already-logged-in check par lazy load hota hai.
import {
  isFirebaseConfigured,
  isDemoMode,
  firebaseConfigError,
} from '../lib/firebaseConfig';
import { safeInternalPath } from '../lib/navigation';

let firebasePromise = null;
function loadFirebase() {
  if (!firebasePromise) {
    firebasePromise = Promise.all([
      import('../lib/firebaseAuth'),
      import('firebase/auth'),
    ]).then(([fb, authMod]) => ({
      auth: fb.auth,
      isFirebaseInitialized: fb.isFirebaseInitialized,
      createUserWithEmailAndPassword: authMod.createUserWithEmailAndPassword,
      signInWithEmailAndPassword: authMod.signInWithEmailAndPassword,
      sendPasswordResetEmail: authMod.sendPasswordResetEmail,
      sendEmailVerification: authMod.sendEmailVerification,
      updateProfile: authMod.updateProfile,
    }));
  }
  return firebasePromise;
}

const LoginPage = () => {
  const [isLoginView, setIsLoginView] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  // L1/G3: error field se juda — inline message + aria-invalid +
  // aria-describedby, aur focus pehle galat field par.
  const [fieldErrors, setFieldErrors] = useState({});
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: ''
  });
  
  const formRef = useRef(null);
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const router = useRouter();

  // Login ke baad kahan jaana hai: guard ?next=<page> bhejta hai.
  // Sirf safe internal path honor hota hai (open-redirect band).
  const nextPath = safeInternalPath(
    Array.isArray(router.query.next) ? router.query.next[0] : router.query.next
  );
  // Static page par router.query pehle render mein khaali hota hai;
  // auth callback tak latest value ref se mile.
  const nextPathRef = useRef(nextPath);
  const redirectingRef = useRef(false);
  const normalizedEmail = () => formData.email.trim().toLowerCase();
  const shakeForm = () => {
    if (formRef.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      gsap.from(formRef.current, { x: -5, duration: 0.1, repeat: 5, yoyo: true, ease: 'power1.inOut' });
    }
  };
  useEffect(() => { nextPathRef.current = nextPath; }, [nextPath]);

  // Landing CTA /login?mode=signup seedha signup view kholta hai
  // (pehle naya user login form par girta tha aur toggle dabana padta tha).
  const modeParam = Array.isArray(router.query.mode) ? router.query.mode[0] : router.query.mode;
  // Static page par query pehle render mein khaali hoti hai, isliye
  // ?mode=signup par bhi pehle "Welcome back" flash hota tha. Query
  // ready hone tak neutral state dikhao — galat heading kabhi nahi.
  const viewReady = router.isReady;
  const [appliedModeParam, setAppliedModeParam] = useState(null);
  if (modeParam !== appliedModeParam) {
    // Render ke dauraan state adjust (React pattern): router query
    // ready hote hi sahi view, effect ke bina.
    setAppliedModeParam(modeParam);
    if (modeParam === 'signup') setIsLoginView(false);
    else if (modeParam === 'login') setIsLoginView(true);
  }

  // Check if user is already logged in
  useEffect(() => {
    if (!isFirebaseConfigured) return undefined;
    let cancelled = false;
    let unsubscribe = null;
    loadFirebase().then(({ auth, isFirebaseInitialized }) => {
      if (cancelled || !isFirebaseInitialized || !auth) return;
      unsubscribe = auth.onAuthStateChanged(user => {
        if (user) router.replace(nextPathRef.current);
      });
    }).catch(() => {});
    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
    // nextPath router.query se aata hai; ek baar lage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handle input changes
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
    // Sudhaarte hi us field ka error hatao.
    setFieldErrors(prev => (prev[name] ? { ...prev, [name]: '' } : prev));
  };

  const failField = (field, message) => {
    setFieldErrors({ [field]: message });
    setError('');
    document.getElementById(field)?.focus();
    return false;
  };

  // Switch between login and signup views
  const switchView = (view) => {
    setError('');
    setSuccess('');
    setFieldErrors({});
    if ((view === 'login' && !isLoginView) || (view === 'signup' && isLoginView)) {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !formRef.current) {
        setIsLoginView(view === 'login');
        return;
      }
      gsap.to(formRef.current, {
        opacity: 0,
        y: -20,
        duration: 0.3,
        ease: 'power2.in',
        onComplete: () => {
          setIsLoginView(view === 'login');
          if (!formRef.current) return;
          gsap.fromTo(
            formRef.current,
            { opacity: 0, y: 20 },
            { 
              opacity: 1, 
              y: 0, 
              duration: 0.5, 
              ease: 'back.out(1.7)',
              onComplete: () => {
                const firstInput = formRef.current?.querySelector('input');
                if (firstInput) firstInput.focus();
              }
            }
          );
        }
      });
    }
  };

  // Validate form — har galti apne field ke neeche, focus wahi.
  const validateForm = () => {
    if (!isLoginView && !formData.fullName.trim()) {
      return failField('fullName', 'Enter your full name so we know what to call you.');
    }
    if (!isLoginView && formData.fullName.trim().length > 100) {
      return failField('fullName', 'Use at most 100 characters for your name — please shorten it.');
    }
    if (!formData.email.trim()) {
      return failField('email', 'Enter your email address.');
    }
    if (!/\S+@\S+\.\S+/.test(normalizedEmail())) {
      return failField('email', 'That email does not look complete. Check it and try again, for example you@example.com.');
    }
    if (!formData.password) {
      return failField('password', 'Enter your password.');
    }
    if (!isLoginView && formData.password.length < 8) {
      return failField('password', 'Use at least 8 characters for your password.');
    }
    if (!isLoginView && formData.password !== formData.confirmPassword) {
      return failField('confirmPassword', 'These passwords do not match. Type the same password again.');
    }
    setFieldErrors({});
    return true;
  };

  // DIRECT Firebase authentication - no wrapper functions
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setFieldErrors({});
    if (!isFirebaseConfigured) {
      setError(isDemoMode
        ? 'Demo mode: there is no real account here, so sign-in is disabled in this local demo.'
        : (firebaseConfigError || 'Sign-in is unavailable on this deployment.'));
      return;
    }
    
    if (!validateForm()) {
      shakeForm();
      return;
    }
    
    setLoading(true);

    try {
      const {
        auth, isFirebaseInitialized,
        signInWithEmailAndPassword, createUserWithEmailAndPassword,
        sendEmailVerification, updateProfile,
      } = await loadFirebase();
      // Firestore sirf submit ke baad user-doc merge ke liye load
      // hota hai; login first-load mein nahi aata.
      const [{ db }, { doc, setDoc, serverTimestamp }] = await Promise.all([
        import('../lib/firebase'),
        import('firebase/firestore'),
      ]);
      if (!isFirebaseInitialized || !auth) {
        setError('Sign-in is unavailable on this deployment.');
        return;
      }
      if (isLoginView) {
        // Direct login call - no wrapper
        const loginCredential = await signInWithEmailAndPassword(auth, normalizedEmail(), formData.password);
        // Purane accounts (signup par doc nahi bana tha) ke liye displayName
        // Firestore doc mein merge karo taaki leaderboard "Anonymous" na dikhaye.
        // Coins/battleWins ko haath nahi lagta (merge sirf in fields ka hai).
        try {
          if (db) await setDoc(doc(db, 'users', loginCredential.user.uid), {
            displayName: loginCredential.user.displayName || normalizedEmail().split('@')[0],
            email: loginCredential.user.email,
          }, { merge: true });
        } catch (docErr) {
          console.error('User doc merge failed:', docErr);
        }
        setSuccess('Welcome back! Redirecting…');
        redirectingRef.current = true;
        router.replace(nextPath);
      } else {
        // Direct signup call - no wrapper
        const userCredential = await createUserWithEmailAndPassword(
          auth,
          normalizedEmail(),
          formData.password
        );
        
        // Update profile with full name. Fail ho toh bhi account ban
        // chuka hai — signup ko failed mat dikhao.
        if (formData.fullName.trim()) {
          try {
            await updateProfile(userCredential.user, {
              displayName: formData.fullName.trim().slice(0, 100)
            });
          } catch (profileErr) {
            console.error('Profile name update failed:', profileErr);
          }
        }
        // Email verification link bhejo (best-effort).
        let verificationSent = false;
        try {
          await sendEmailVerification(userCredential.user);
          verificationSent = true;
        } catch (verifyErr) {
          console.error('Verification email failed:', verifyErr);
        }

        // Firestore user doc banao — leaderboard displayName yahin se
        // padhta hai. jeeCoins/battleWins client nahi likhta:
        // firestore.rules economy fields server-only rakhte hain, aur
        // backend/leaderboard absent field ko 0 maanta hai.
        try {
          if (db) await setDoc(doc(db, 'users', userCredential.user.uid), {
            // Rules cap displayName at 100 chars; slice so a long
            // name cannot make the user-doc create fail silently.
            displayName: (formData.fullName.trim() || normalizedEmail().split('@')[0]).slice(0, 100),
            email: userCredential.user.email,
            createdAt: serverTimestamp(),
          }, { merge: true });
        } catch (docErr) {
          console.error('User doc creation failed:', docErr);
        }
        
        setSuccess(verificationSent
          ? 'Account created! A verification link was sent to your email. Redirecting…'
          : 'Account created successfully! Redirecting…');
        redirectingRef.current = true;
        router.replace(nextPath);
      }
    } catch (error) {
      console.error('Raw authentication error:', error);
      
      // Enhanced error handling
      switch (error.code) {
        case 'auth/invalid-email':
          failField('email', 'That email does not look complete. Check it and try again.');
          break;
        case 'auth/user-disabled':
          setError('This account has been disabled. Contact the owner if you think this is a mistake.');
          break;
        case 'auth/user-not-found':
        case 'auth/wrong-password':
        case 'auth/invalid-credential':
          failField('password', 'That email and password do not match an account. Check both, or use Forgot password below.');
          break;
        case 'auth/email-already-in-use':
          // Enumeration-safe: account hai ya nahi, seedha mat batao;
          // login/reset ka rasta do.
          failField('email', 'Could not create an account with that email. Try logging in, or use Forgot password if you already have an account.');
          break;
        case 'auth/weak-password':
          failField('password', 'Use at least 8 characters for your password.');
          break;
        case 'auth/network-request-failed':
          setError('You seem to be offline, so sign-in could not reach the server. Check your connection and try again.');
          break;
        case 'auth/too-many-requests':
          setError('Too many attempts for now. Wait a few minutes, then try again.');
          break;
        case 'auth/operation-not-allowed':
          setError('Email/password accounts are not enabled');
          break;
        default:
          setError('Sign-in did not go through. Check your details and try again in a moment.');
      }
      
      shakeForm();
    } finally {
      if (!redirectingRef.current) setLoading(false);
    }
  };

  // Handle password reset
  const handlePasswordReset = async () => {
    if (!isFirebaseConfigured) {
      setError(isDemoMode
        ? 'Demo mode: password reset is unavailable in this local demo.'
        : (firebaseConfigError || 'Sign-in is unavailable on this deployment.'));
      return;
    }
    if (!normalizedEmail()) {
      failField('email', 'Enter your email address first, then tap Forgot password and we will send a reset link there.');
      return;
    }

    if (!/\S+@\S+\.\S+/.test(normalizedEmail())) {
      failField('email', 'That email does not look complete. Check it, then tap Forgot password again.');
      return;
    }
    
    setLoading(true);
    setError('');
    
    try {
      const { auth, isFirebaseInitialized, sendPasswordResetEmail } = await loadFirebase();
      if (!isFirebaseInitialized || !auth) {
        setError('Sign-in is unavailable on this deployment.');
        return;
      }
      await sendPasswordResetEmail(auth, normalizedEmail());
      setSuccess('If an account exists for that email, a password reset link has been sent.');
    } catch (error) {
      console.error('Password reset error:', error);
      if (error.code === 'auth/user-not-found') {
        setSuccess('If an account exists for that email, a password reset link has been sent.');
      } else if (error.code === 'auth/invalid-email') {
        failField('email', 'That email does not look complete. Check it and try again.');
      } else {
        setError('The reset email could not be sent. Check your connection and try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Simple background animation
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let rafId = null;

    const ctx = canvas.getContext('2d');
    
    const resizeCanvas = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    const particles = [];
    const particleCount = 50;

    // Create particles
    for (let i = 0; i < particleCount; i++) {
      particles.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        size: Math.random() * 2 + 1,
        speedX: (Math.random() - 0.5) * 0.5,
        speedY: (Math.random() - 0.5) * 0.5,
        color: Math.random() > 0.5 ? 'rgba(79, 70, 229, 0.3)' : 'rgba(37, 99, 235, 0.3)'
      });
    }

    const animate = () => {
      ctx.fillStyle = 'rgba(2, 6, 23, 0.05)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      particles.forEach(particle => {
        particle.x += particle.speedX;
        particle.y += particle.speedY;

        // Bounce off edges
        if (particle.x <= 0 || particle.x >= canvas.width) particle.speedX *= -1;
        if (particle.y <= 0 || particle.y >= canvas.height) particle.speedY *= -1;

        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
        ctx.fillStyle = particle.color;
        ctx.fill();
      });

      rafId = requestAnimationFrame(animate);
    };

    animate();

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resizeCanvas);
    };
  }, []);

  // Initial animations
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    if (!containerRef.current) return undefined;
    const tween = gsap.from(containerRef.current, {
      opacity: 0,
      y: 20,
      duration: 0.8,
      ease: 'power3.out',
      delay: 0.2
    });
    return () => tween.kill();
  }, []);

  return (
    <>
      <Head>
        <title>{`${!viewReady ? 'Account' : isLoginView ? 'Login' : 'Sign Up'} | JEE Solver`}</title>
        <meta name="description" content="Access your JEE Solver account to get personalized problem solutions and learning resources." />
      </Head>

      <canvas
        aria-hidden="true"
        ref={canvasRef}
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          zIndex: 0,
          opacity: 0.5
        }}
      />
      
      <div style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        background: 'linear-gradient(135deg, var(--app-bg) 0%, var(--app-card) 100%)',
        zIndex: 1
      }} />
      
      <main
        className="container"
        ref={containerRef}
        style={{ position: 'relative', zIndex: 2 }}
      >
        <div className="header">
          <Link href="/" className="logo" aria-label="JEE Solver home" style={{ textDecoration: 'none', minHeight: 44 }}>
            <Brain aria-hidden="true" />
            <span>JEE Solver</span>
          </Link>
        </div>
        
        <div className="auth-container" ref={formRef}>
          {!viewReady ? (
            <div className="auth-header" role="status">
              <h1>Your JEE Solver account</h1>
              <p>Loading…</p>
              <div aria-hidden="true" className="skeleton" style={{ height: 180, borderRadius: 16, background: 'var(--app-card)', marginTop: 16 }} />
            </div>
          ) : (
          <>
          <div className="auth-header">
            <h1>{isLoginView ? 'Welcome back' : 'Create account'}</h1>
            <p>{isLoginView ? 'Sign in to continue your JEE preparation' : 'Sign up to start your JEE preparation'}</p>
            {nextPath && nextPath !== '/dashboard' && (
              <p role="status" style={{ color: 'var(--app-blue-text)', marginTop: 8 }}>
                Sign in to open that page — we will take you straight there after login.
              </p>
            )}
          </div>
          
          <div className="view-toggle" role="group" aria-label="Log in or sign up">
            <button type="button" aria-pressed={isLoginView} className={`toggle-btn ${isLoginView ? 'active' : ''}`} onClick={() => switchView('login')}>
              Login
            </button>
            <button type="button" aria-pressed={!isLoginView} className={`toggle-btn ${!isLoginView ? 'active' : ''}`} onClick={() => switchView('signup')}>
              Sign up
            </button>
          </div>
          
          <form onSubmit={handleSubmit} noValidate>
            {!isLoginView && (
              <div className="form-group">
                <label htmlFor="fullName">Full name</label>
                <div className="input-wrapper">
                  <User className="input-icon" size={20} />
                  <input 
                    type="text" 
                    id="fullName"
                    name="fullName"
                    autoComplete="name"
                    placeholder="Rohan Sharma"
                    maxLength={100}
                    value={formData.fullName}
                    onChange={handleInputChange}
                    aria-invalid={fieldErrors.fullName ? true : undefined}
                    aria-describedby={fieldErrors.fullName ? 'fullName-help fullName-error' : 'fullName-help'}
                    required
                  />
                </div>
                <p id="fullName-help" className="password-requirement">
                  {formData.fullName.length} / 100 characters maximum.
                </p>
                {fieldErrors.fullName && (
                  <p id="fullName-error" role="alert" className="field-error">{fieldErrors.fullName}</p>
                )}
              </div>
            )}

            <div className="form-group">
              <label htmlFor="email">Email</label>
              <div className="input-wrapper">
                <Mail className="input-icon" size={20} />
                <input 
                  type="email" 
                  id="email"
                  name="email"
                  autoComplete="email"
                  placeholder="you@example.com" 
                  value={formData.email}
                  onChange={handleInputChange}
                  aria-invalid={fieldErrors.email ? true : undefined}
                  aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                  required
                />
              </div>
              {fieldErrors.email && (
                <p id="email-error" role="alert" className="field-error">{fieldErrors.email}</p>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="password">Password</label>
              <div className="input-wrapper">
                <Lock className="input-icon" size={20} />
                <input 
                  type={showPassword ? 'text' : 'password'} 
                  id="password"
                  name="password"
                  autoComplete={isLoginView ? 'current-password' : 'new-password'}
                  placeholder={isLoginView ? "••••••••" : "Create a strong password"} 
                  value={formData.password}
                  onChange={handleInputChange}
                  onKeyUp={(e) => setCapsLockOn(Boolean(e.getModifierState && e.getModifierState('CapsLock')))}
                  onKeyDown={(e) => setCapsLockOn(Boolean(e.getModifierState && e.getModifierState('CapsLock')))}
                  aria-invalid={fieldErrors.password ? true : undefined}
                  aria-describedby={[
                    !isLoginView ? 'password-help' : null,
                    fieldErrors.password ? 'password-error' : null,
                    capsLockOn ? 'password-caps' : null,
                  ].filter(Boolean).join(' ') || undefined}
                  required
                />
              </div>
              <button type="button" aria-pressed={showPassword} aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((v) => !v)} style={{ background: 'none', border: 'none', color: 'var(--app-blue-text)', cursor: 'pointer', fontSize: '0.85rem', padding: '6px 0', minHeight: 44 }}>
                {showPassword ? 'Hide password' : 'Show password'}
              </button>
              {!isLoginView && (
                <p id="password-help" className="password-requirement">
                  At least 8 characters. Longer is stronger.
                </p>
              )}
              {capsLockOn && (
                <p id="password-caps" role="status" className="password-requirement" style={{ color: 'var(--app-amber-text)' }}>
                  Caps Lock is on — passwords are case-sensitive.
                </p>
              )}
              {fieldErrors.password && (
                <p id="password-error" role="alert" className="field-error">{fieldErrors.password}</p>
              )}
            </div>
            
            {!isLoginView && (
              <div className="form-group">
                <label htmlFor="confirmPassword">Confirm password</label>
                <div className="input-wrapper">
                  <Lock className="input-icon" size={20} />
                  <input 
                    type={showConfirmPassword ? 'text' : 'password'}
                    id="confirmPassword"
                    name="confirmPassword"
                    autoComplete="new-password"
                    placeholder="Confirm your password" 
                    value={formData.confirmPassword}
                    onChange={handleInputChange}
                    aria-invalid={fieldErrors.confirmPassword ? true : undefined}
                    aria-describedby={fieldErrors.confirmPassword ? 'confirmPassword-error' : undefined}
                    required
                  />
                </div>
                <button type="button" aria-pressed={showConfirmPassword} aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'} onClick={() => setShowConfirmPassword((v) => !v)} style={{ background: 'none', border: 'none', color: 'var(--app-blue-text)', cursor: 'pointer', fontSize: '0.85rem', padding: '6px 0', minHeight: 44 }}>
                  {showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                </button>
                {fieldErrors.confirmPassword && (
                  <p id="confirmPassword-error" role="alert" className="field-error">{fieldErrors.confirmPassword}</p>
                )}
              </div>
            )}

            {!isLoginView && (
              <p style={{ color: 'var(--app-muted)', fontSize: '0.85rem', lineHeight: 1.6, marginBottom: 16 }}>
                By creating an account you agree to use JEE Solver for your own
                study. After sign-up we email you a verification link — check
                your inbox (and spam folder) to confirm your email.
              </p>
            )}

            {isLoginView && (
              <div className="forgot-password">
                <button type="button" onClick={handlePasswordReset} disabled={loading}>
                  Forgot password?
                </button>
              </div>
            )}
            
            <button 
              type="submit" 
              className={`submit-btn ${loading ? 'loading' : ''}`}
              disabled={loading}
              aria-busy={loading}
            >
              {loading ? (
                <>
                  <div className="spinner"></div>
                  <span>{isLoginView ? 'Logging in...' : 'Creating account...'}</span>
                </>
              ) : (
                <>
                  <span>{isLoginView ? 'Log in' : 'Create account'}</span>
                  <ChevronRight size={18} />
                </>
              )}
            </button>
          </form>
          
          {error && (
            <div className="error-message" role="alert">
              <AlertTriangle size={18} />
              <span>{error}</span>
            </div>
          )}
          
          {success && (
            <div className="success-message" role="status">
              <CheckCircle2 aria-hidden="true" />
              <span>{success}</span>
            </div>
          )}
          </>
          )}
        </div>
        
        <footer>
          <p>© {new Date().getFullYear()} NISHANT SINGH RAGHUVANSHI</p>
        </footer>
      </main>

      <style jsx global>{`
        * {
          margin: 0;
          padding: 0;
          box-sizing: border-box;
        }

        body {
          background: var(--app-bg-image), var(--app-bg);
          color: var(--app-ink);
          min-height: 100vh;
          font-family: 'Inter', 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
        }
        
        .container {
          max-width: 1400px;
          margin: 0 auto;
          padding: 20px;
          position: relative;
          z-index: 1;
          min-height: 100vh;
          display: flex;
          flex-direction: column;
          justify-content: center;
          align-items: center;
        }
        
        .header {
          display: flex;
          justify-content: center;
          align-items: center;
          padding: 20px 0;
          margin-bottom: 10px;
          width: 100%;
        }
        
        .logo {
          display: flex;
          align-items: center;
          gap: 12px;
          font-size: 28px;
          font-weight: 700;
          background: linear-gradient(to right, var(--app-blue-text), var(--app-teal)); /* dark par AA */
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
        }
        
        .auth-container {
          width: 100%;
          max-width: 450px;
          background: var(--app-card);
          -webkit-backdrop-filter: blur(10px);
          backdrop-filter: blur(10px);
          border: 1px solid var(--app-border);
          border-radius: 16px;
          padding: 30px;
          box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
        }
        
        .auth-header {
          text-align: center;
          margin-bottom: 30px;
        }
        
        .auth-header h1 {
          font-size: 2.2rem;
          font-weight: 800;
          margin-bottom: 10px;
          background: linear-gradient(to right, var(--app-blue-text), var(--app-teal)); /* dark par AA */
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
        }
        
        .auth-header p {
          color: var(--app-muted);
          font-size: 1rem;
        }
        
        .view-toggle {
          display: flex;
          background: var(--app-card-2);
          border-radius: 12px;
          padding: 4px;
          margin-bottom: 25px;
        }
        
        .toggle-btn {
          flex: 1;
          padding: 12px;
          text-align: center;
          border-radius: 8px;
          cursor: pointer;
          transition: all 0.3s ease;
          font-weight: 600;
        }
        
        .toggle-btn.active {
          background: linear-gradient(to right, var(--app-blue), var(--app-blue));
          color: white;
        }
        
        .toggle-btn:not(.active) {
          color: var(--app-muted);
        }
        
        .toggle-btn:not(.active):hover {
          color: var(--app-ink);
          background: var(--app-blue-soft);
        }
        
        .form-group {
          margin-bottom: 20px;
        }
        
        .form-group label {
          display: block;
          font-size: 0.9rem;
          font-weight: 500;
          color: var(--app-muted);
          margin-bottom: 8px;
        }
        
        .input-wrapper {
          position: relative;
        }
        
        .input-icon {
          position: absolute;
          left: 15px;
          top: 50%;
          transform: translateY(-50%);
          color: var(--app-muted);
        }
        
        .input-wrapper input {
          width: 100%;
          padding: 15px 15px 15px 45px;
          background: var(--app-card);
          border: 1px solid var(--app-border);
          border-radius: 12px;
          color: var(--app-ink);
          font-size: 1rem;
          transition: all 0.3s ease;
        }
        
        .input-wrapper input {
          min-height: 48px;
        }
        .input-wrapper input:focus {
          border-color: var(--app-blue-text);
          box-shadow: 0 0 0 3px rgba(129, 140, 248, 0.45);
        }
        .input-wrapper input[aria-invalid="true"] {
          border-color: var(--app-alert);
        }
        .field-error {
          color: var(--app-alert);
          font-size: 0.875rem;
          line-height: 1.5;
          margin-top: 6px;
        }
        .toggle-btn { min-height: 44px; }
        .submit-btn { min-height: 48px; }
        
        .password-requirement {
          font-size: 0.85rem;
          color: var(--app-muted);
          margin-top: 5px;
        }
        
        .forgot-password {
          text-align: right;
          margin-bottom: 20px;
        }
        
        .forgot-password button {
          background: none;
          border: none;
          min-height: 44px;
          color: var(--app-blue-text); /* var(--app-blue) dark par 2.84:1 fail tha */
          cursor: pointer;
          font-size: 0.9rem;
        }
        
        .forgot-password button:hover:not(:disabled) {
          color: var(--app-blue-text);
          text-decoration: underline;
        }
        
        .submit-btn {
          width: 100%;
          padding: 15px;
          background: linear-gradient(to right, var(--app-blue), var(--app-blue));
          color: white;
          border: none;
          border-radius: 12px;
          font-size: 1rem;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.3s ease;
          display: flex;
          justify-content: center;
          align-items: center;
          gap: 8px;
        }
        
        .submit-btn:hover:not(:disabled) {
          background: linear-gradient(to right, #1D4ED8, var(--app-blue)); /* hover gehra: white AA */
          transform: translateY(-2px);
        }
        
        .submit-btn:disabled {
          opacity: 0.7;
          cursor: not-allowed;
        }
        
        .spinner {
          width: 18px;
          height: 18px;
          border: 2px solid transparent;
          border-top: 2px solid white;
          border-radius: 50%;
          animation: spin 1s linear infinite;
        }
        
        .error-message {
          margin-top: 20px;
          padding: 12px;
          background: rgba(239, 68, 68, 0.2);
          border: 1px solid rgba(239, 68, 68, 0.3);
          border-radius: 8px;
          color: var(--app-alert);
          font-size: 0.9rem;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        
        .success-message {
          margin-top: 20px;
          padding: 12px;
          background: var(--app-teal-soft);
          border: 1px solid rgba(16, 185, 129, 0.3);
          border-radius: 8px;
          color: var(--app-teal);
          font-size: 0.9rem;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        
        .switch-view {
          text-align: center;
          margin-top: 25px;
          color: var(--app-muted);
          font-size: 0.9rem;
        }
        
        .switch-view button {
          background: none;
          border: none;
          color: var(--app-blue-text);
          cursor: pointer;
          font-weight: 600;
          margin-left: 5px;
        }
        
        .switch-view button:hover:not(:disabled) {
          color: var(--app-blue-text);
          text-decoration: underline;
        }
        
        footer {
          text-align: center;
          padding: 30px 0;
          margin-top: 50px;
          color: var(--app-muted);
          font-size: 0.9rem;
          width: 100%;
        }
        
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        
        @media (max-width: 768px) {
          .container {
            padding: 15px;
          }
          
          .auth-container {
            padding: 20px;
          }
          
          .auth-header h1 {
            font-size: 1.8rem;
          }
        }
      `}</style>
    </>
  );
};

export default LoginPage;