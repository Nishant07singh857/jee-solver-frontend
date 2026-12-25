import React, { useState, useEffect, useRef } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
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
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      gsap.from(formRef.current, { x: -5, duration: 0.1, repeat: 5, yoyo: true, ease: 'power1.inOut' });
    }
  };
  useEffect(() => { nextPathRef.current = nextPath; }, [nextPath]);

  // Landing CTA /login?mode=signup seedha signup view kholta hai
  // (pehle naya user login form par girta tha aur toggle dabana padta tha).
  const modeParam = Array.isArray(router.query.mode) ? router.query.mode[0] : router.query.mode;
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
  };

  // Switch between login and signup views
  const switchView = (view) => {
    setError('');
    setSuccess('');
    if ((view === 'login' && !isLoginView) || (view === 'signup' && isLoginView)) {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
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
          gsap.fromTo(
            formRef.current,
            { opacity: 0, y: 20 },
            { 
              opacity: 1, 
              y: 0, 
              duration: 0.5, 
              ease: 'back.out(1.7)',
              onComplete: () => {
                const firstInput = formRef.current.querySelector('input');
                if (firstInput) firstInput.focus();
              }
            }
          );
        }
      });
    }
  };

  // Validate form
  const validateForm = () => {
    if (!isLoginView) {
      if (!formData.fullName.trim()) {
        setError('Full name is required');
        return false;
      }
      if (formData.password.length < 8) {
        setError('Password must be at least 8 characters long');
        return false;
      }
      if (formData.password !== formData.confirmPassword) {
        setError('Passwords do not match');
        return false;
      }
    }
    
    if (!formData.email || !formData.password) {
      setError('Please fill in all fields');
      return false;
    }
    
    if (!/\S+@\S+\.\S+/.test(normalizedEmail())) {
      setError('Please enter a valid email address');
      return false;
    }
    
    return true;
  };

  // DIRECT Firebase authentication - no wrapper functions
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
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
              displayName: formData.fullName.trim()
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
            displayName: formData.fullName.trim() || normalizedEmail().split('@')[0],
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
          setError('Invalid email address format');
          break;
        case 'auth/user-disabled':
          setError('This account has been disabled');
          break;
        case 'auth/user-not-found':
        case 'auth/wrong-password':
        case 'auth/invalid-credential':
          setError('Email or password is incorrect');
          break;
        case 'auth/email-already-in-use':
          // Enumeration-safe: account hai ya nahi, seedha mat batao;
          // login/reset ka rasta do.
          setError('Could not create an account with that email. Try logging in, or use Forgot password if you already have an account.');
          break;
        case 'auth/weak-password':
          setError('Password should be at least 8 characters');
          break;
        case 'auth/network-request-failed':
          setError('Network error. Please check your connection');
          break;
        case 'auth/too-many-requests':
          setError('Too many attempts. Please try again later');
          break;
        case 'auth/operation-not-allowed':
          setError('Email/password accounts are not enabled');
          break;
        default:
          setError('Authentication failed. Please try again.');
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
      setError('Please enter your email address first');
      return;
    }
    
    if (!/\S+@\S+\.\S+/.test(normalizedEmail())) {
      setError('Please enter a valid email address');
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
        setError('Invalid email address format');
      } else {
        setError('Failed to send password reset email. Please try again.');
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
        color: Math.random() > 0.5 ? 'rgba(79, 70, 229, 0.3)' : 'rgba(139, 92, 246, 0.3)'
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
        <title>{`${isLoginView ? 'Login' : 'Sign Up'} | JEE Solver`}</title>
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
        background: 'linear-gradient(135deg, rgba(2, 6, 23, 0.9) 0%, rgba(15, 23, 42, 0.95) 100%)',
        zIndex: 1
      }} />
      
      <div 
        className="container"
        ref={containerRef}
        style={{ position: 'relative', zIndex: 2 }}
      >
        <div className="header">
          <div className="logo">
            <Brain aria-hidden="true" />
            <span>JEE Solver</span>
          </div>
        </div>
        
        <div className="auth-container" ref={formRef}>
          <div className="auth-header">
            <h1>{isLoginView ? 'Welcome Back' : 'Create Account'}</h1>
            <p>{isLoginView ? 'Sign in to continue your JEE preparation' : 'Sign up to start your JEE preparation'}</p>
          </div>
          
          <div className="view-toggle">
            <button type="button" aria-pressed={isLoginView} className={`toggle-btn ${isLoginView ? 'active' : ''}`} onClick={() => switchView('login')}>
              Login
            </button>
            <button type="button" aria-pressed={!isLoginView} className={`toggle-btn ${!isLoginView ? 'active' : ''}`} onClick={() => switchView('signup')}>
              Sign Up
            </button>
          </div>
          
          <form onSubmit={handleSubmit}>
            {!isLoginView && (
              <div className="form-group">
                <label htmlFor="fullName">Full Name</label>
                <div className="input-wrapper">
                  <User className="input-icon" size={20} />
                  <input 
                    type="text" 
                    id="fullName"
                    name="fullName"
                    autoComplete="name"
                    placeholder="Rohan Sharma" 
                    value={formData.fullName}
                    onChange={handleInputChange}
                    required 
                  />
                </div>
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
                  required 
                />
              </div>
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
                  required 
                />
              </div>
              <button type="button" aria-pressed={showPassword} onClick={() => setShowPassword((v) => !v)} style={{ background: 'none', border: 'none', color: '#a5b4fc', cursor: 'pointer', fontSize: '0.85rem', padding: '6px 0' }}>
                {showPassword ? 'Hide password' : 'Show password'}
              </button>
              {!isLoginView && (
                <p className="password-requirement">
                  Minimum 8 characters
                </p>
              )}
            </div>
            
            {!isLoginView && (
              <div className="form-group">
                <label htmlFor="confirmPassword">Confirm Password</label>
                <div className="input-wrapper">
                  <Lock className="input-icon" size={20} />
                  <input 
                    type="password" 
                    id="confirmPassword"
                    name="confirmPassword"
                    autoComplete="new-password"
                    placeholder="Confirm your password" 
                    value={formData.confirmPassword}
                    onChange={handleInputChange}
                    required 
                  />
                </div>
              </div>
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
            >
              {loading ? (
                <>
                  <div className="spinner"></div>
                  <span>{isLoginView ? 'Logging in...' : 'Creating account...'}</span>
                </>
              ) : (
                <>
                  <span>{isLoginView ? 'Login to Dashboard' : 'Create Account'}</span>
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
          
          <div className="switch-view">
            <p>
              {isLoginView ? "Don't have an account?" : "Already have an account?"}
              <button 
                type="button"
                onClick={() => switchView(isLoginView ? 'signup' : 'login')}
                disabled={loading}
              >
                {isLoginView ? 'Sign up now' : 'Login now'}
              </button>
            </p>
          </div>
        </div>
        
        <footer>
          <p>© {new Date().getFullYear()} NISHANT SINGH RAGHUVANSHI</p>
        </footer>
      </div>

      <style jsx global>{`
        * {
          margin: 0;
          padding: 0;
          box-sizing: border-box;
        }

        body {
          background: #020617;
          color: #f8fafc;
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
          background: linear-gradient(to right, #4f46e5, #0891b2);
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
        }
        
        .auth-container {
          width: 100%;
          max-width: 450px;
          background: rgba(15, 23, 42, 0.8);
          backdrop-filter: blur(10px);
          border: 1px solid rgba(255, 255, 255, 0.1);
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
          background: linear-gradient(to right, #4f46e5, #0891b2);
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
        }
        
        .auth-header p {
          color: #94a3b8;
          font-size: 1rem;
        }
        
        .view-toggle {
          display: flex;
          background: rgba(255, 255, 255, 0.1);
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
          background: linear-gradient(to right, #4f46e5, #7c3aed);
          color: white;
        }
        
        .toggle-btn:not(.active) {
          color: #94a3b8;
        }
        
        .toggle-btn:not(.active):hover {
          color: white;
          background: rgba(255, 255, 255, 0.05);
        }
        
        .form-group {
          margin-bottom: 20px;
        }
        
        .form-group label {
          display: block;
          font-size: 0.9rem;
          font-weight: 500;
          color: #94a3b8;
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
          color: #94a3b8;
        }
        
        .input-wrapper input {
          width: 100%;
          padding: 15px 15px 15px 45px;
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 12px;
          color: white;
          font-size: 1rem;
          transition: all 0.3s ease;
        }
        
        .input-wrapper input:focus {
          outline: none;
          border-color: #4f46e5;
          box-shadow: 0 0 0 2px rgba(79, 70, 229, 0.2);
        }
        
        .password-requirement {
          font-size: 0.75rem;
          color: #94a3b8;
          margin-top: 5px;
        }
        
        .forgot-password {
          text-align: right;
          margin-bottom: 20px;
        }
        
        .forgot-password button {
          background: none;
          border: none;
          color: #4f46e5;
          cursor: pointer;
          font-size: 0.9rem;
        }
        
        .forgot-password button:hover:not(:disabled) {
          color: #6366f1;
          text-decoration: underline;
        }
        
        .submit-btn {
          width: 100%;
          padding: 15px;
          background: linear-gradient(to right, #4f46e5, #7c3aed);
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
          background: linear-gradient(to right, #6366f1, #8b5cf6);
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
          color: #fecaca;
          font-size: 0.9rem;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        
        .success-message {
          margin-top: 20px;
          padding: 12px;
          background: rgba(16, 185, 129, 0.2);
          border: 1px solid rgba(16, 185, 129, 0.3);
          border-radius: 8px;
          color: #a7f3d0;
          font-size: 0.9rem;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        
        .switch-view {
          text-align: center;
          margin-top: 25px;
          color: #94a3b8;
          font-size: 0.9rem;
        }
        
        .switch-view button {
          background: none;
          border: none;
          color: #4f46e5;
          cursor: pointer;
          font-weight: 600;
          margin-left: 5px;
        }
        
        .switch-view button:hover:not(:disabled) {
          color: #6366f1;
          text-decoration: underline;
        }
        
        footer {
          text-align: center;
          padding: 30px 0;
          margin-top: 50px;
          color: #94a3b8;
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