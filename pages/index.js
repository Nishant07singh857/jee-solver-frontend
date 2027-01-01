// pages/index.js
import React, { useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import Image from 'next/image';
import { parseAnimatedStat } from '../lib/uiLogic';
// Landing CSS sirf is page ka CSS module hai (H-2): pehle _app se
// har page par jaata tha.
import styles from '../styles/landing.module.css';

export default function Home() {
    const cursorRef = useRef(null);
    const cursorFollowerRef = useRef(null);
    const navbarRef = useRef(null);
    const hamburgerRef = useRef(null);
    const mobileNavRef = useRef(null);
    // M-16: logged-in user ko Dashboard CTA. Halka check: Firebase
    // SDK static import nahi hota (landing first-load bundle waisa
    // hi), sirf mount ke baad dynamic import se auth state padha
    // jaata hai. Check fail/na ho toh guest CTA hi rehta hai.
    const [isLoggedIn, setIsLoggedIn] = useState(false);
    useEffect(() => {
        let cancelled = false;
        let unsubscribe = null;
        import('../lib/firebaseAuth')
            .then(({ auth, isFirebaseInitialized }) => {
                if (cancelled || !isFirebaseInitialized || !auth) return;
                unsubscribe = auth.onAuthStateChanged((user) => {
                    if (!cancelled) setIsLoggedIn(Boolean(user));
                });
            })
            .catch(() => {});
        return () => {
            cancelled = true;
            if (unsubscribe) unsubscribe();
        };
    }, []);

    // Custom cursor effect
    useEffect(() => {
        if (typeof window === 'undefined') return;

        const cursor = cursorRef.current;
        const cursorFollower = cursorFollowerRef.current;
        
        // Reduced-motion par custom cursor animation band.
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
        if (cursor && cursorFollower) {
            let rafId = null;
            let mouseX = 0, mouseY = 0;
            let followerX = 0, followerY = 0;

            const onMouseMove = (e) => {
                mouseX = e.clientX;
                mouseY = e.clientY;
                cursor.style.left = mouseX + 'px';
                cursor.style.top = mouseY + 'px';
            };

            const animateCursor = () => {
                followerX += (mouseX - followerX) * 0.12;
                followerY += (mouseY - followerY) * 0.12;
                cursorFollower.style.left = followerX + 'px';
                cursorFollower.style.top = followerY + 'px';
                rafId = requestAnimationFrame(animateCursor);
            };

            document.addEventListener('mousemove', onMouseMove);
            animateCursor();

            const hoverTargets = document.querySelectorAll(`a, button, .${styles['feature-card']}`);
            const addHoverClass = () => {
                cursor.classList.add(styles['cursor--hover']);
                cursorFollower.classList.add(styles['cursor--hover']);
            };
            const removeHoverClass = () => {
                cursor.classList.remove(styles['cursor--hover']);
                cursorFollower.classList.remove(styles['cursor--hover']);
            };

            hoverTargets.forEach(el => {
                el.addEventListener('mouseenter', addHoverClass);
                el.addEventListener('mouseleave', removeHoverClass);
            });

            return () => {
                if (rafId !== null) cancelAnimationFrame(rafId);
                document.removeEventListener('mousemove', onMouseMove);
                hoverTargets.forEach(el => {
                    el.removeEventListener('mouseenter', addHoverClass);
                    el.removeEventListener('mouseleave', removeHoverClass);
                });
            };
        }
    }, []);

    // Navbar scroll effect
    useEffect(() => {
        const navbar = navbarRef.current;
        const handleScroll = () => {
            if (window.scrollY > 20) {
                navbar.classList.add(styles.scrolled);
            } else {
                navbar.classList.remove(styles.scrolled);
            }
        };
        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    // Mobile menu toggle
    useEffect(() => {
        const hamburger = hamburgerRef.current;
        const mobileNav = mobileNavRef.current;

        if (hamburger && mobileNav) {
            const toggleMenu = () => {
                mobileNav.classList.toggle(styles.open);
                hamburger.setAttribute('aria-expanded', mobileNav.classList.contains(styles.open) ? 'true' : 'false');
                const spans = hamburger.querySelectorAll('span');
                if (mobileNav.classList.contains(styles.open)) {
                    spans[0].style.transform = 'translateY(7px) rotate(45deg)';
                    spans[1].style.opacity = '0';
                    spans[2].style.transform = 'translateY(-7px) rotate(-45deg)';
                } else {
                    spans[0].style.transform = '';
                    spans[1].style.opacity = '';
                    spans[2].style.transform = '';
                }
            };

            hamburger.addEventListener('click', toggleMenu);

            const mobileLinks = document.querySelectorAll(`.${styles['mobile-nav-link']}`);
            const closeMenu = () => {
                mobileNav.classList.remove(styles.open);
                hamburger.setAttribute('aria-expanded', 'false');
                const spans = hamburger.querySelectorAll('span');
                spans[0].style.transform = '';
                spans[1].style.opacity = '';
                spans[2].style.transform = '';
            };
            const onEscape = (e) => {
                if (e.key === 'Escape' && mobileNav.classList.contains(styles.open)) {
                    closeMenu();
                    hamburger.focus();
                }
            };

            mobileLinks.forEach(link => link.addEventListener('click', closeMenu));
            document.addEventListener('keydown', onEscape);

            return () => {
                hamburger.removeEventListener('click', toggleMenu);
                mobileLinks.forEach(link => link.removeEventListener('click', closeMenu));
                document.removeEventListener('keydown', onEscape);
            };
        }
    }, []);

    // Scroll animations
    useEffect(() => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            document.querySelectorAll('[data-animate]').forEach(el => el.classList.add('animated'));
            return undefined;
        }
        const animatedElements = document.querySelectorAll('[data-animate]');
        const observerOptions = { root: null, rootMargin: '0px 0px -60px 0px', threshold: 0.1 };
        
        const animationObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const el = entry.target;
                    const delay = parseInt(el.getAttribute('data-delay') || '0');
                    setTimeout(() => el.classList.add('animated'), delay);
                    animationObserver.unobserve(el);
                }
            });
        }, observerOptions);

        animatedElements.forEach(el => animationObserver.observe(el));

        const heroElements = document.querySelectorAll(`.${styles.hero} [data-animate]`);
        heroElements.forEach(el => {
            const delay = parseInt(el.getAttribute('data-delay') || '0');
            setTimeout(() => el.classList.add('animated'), delay + 200);
        });

        return () => animationObserver.disconnect();
    }, []);

    // Smooth scroll for anchor links
    useEffect(() => {
        const handleAnchorClick = (e) => {
            const href = e.currentTarget.getAttribute('href');
            if (href === '#' || !href.startsWith('#')) return;
            
            const target = document.querySelector(href);
            if (target) {
                e.preventDefault();
                const navHeight = navbarRef.current ? navbarRef.current.offsetHeight : 72;
                const targetPosition = target.getBoundingClientRect().top + window.scrollY - navHeight - 20;
                window.scrollTo({ top: targetPosition, behavior: 'smooth' });
            }
        };

        const anchorLinks = document.querySelectorAll('a[href^="#"]');
        anchorLinks.forEach(link => link.addEventListener('click', handleAnchorClick));

        return () => {
            anchorLinks.forEach(link => link.removeEventListener('click', handleAnchorClick));
        };
    }, []);

    // Animated stat counter
    useEffect(() => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
        const statNums = document.querySelectorAll(`.${styles['stat-num']}`);

        const animateCounter = (el, target, suffix, duration = 1500) => {
            const start = performance.now();
            const isFloat = target % 1 !== 0;
            const update = (now) => {
                const elapsed = now - start;
                const progress = Math.min(elapsed / duration, 1);
                const eased = 1 - Math.pow(1 - progress, 3);
                const current = target * eased;
                el.textContent = (isFloat ? current.toFixed(1) : Math.floor(current)) + suffix;
                if (progress < 1) requestAnimationFrame(update);
            };
            requestAnimationFrame(update);
        };

        const statsObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    statNums.forEach(el => {
                        const parsed = parseAnimatedStat(el.textContent);
                        if (parsed) animateCounter(el, parsed.value, parsed.suffix);
                    });
                    statsObserver.disconnect();
                }
            });
        }, { threshold: 0.5 });

        const statsSection = document.querySelector(`.${styles['hero-stats']}`);
        if (statsSection) statsObserver.observe(statsSection);

        return () => statsObserver.disconnect();
    }, []);

    // Chart bar animation
    useEffect(() => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
        const chartBars = document.querySelectorAll(`.${styles['chart-bar']}`);
        const chartObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    chartBars.forEach((bar, i) => {
                        const targetHeight = bar.style.height;
                        bar.style.height = '0%';
                        setTimeout(() => {
                            bar.style.transition = 'height 0.8s cubic-bezier(0.25, 0.46, 0.45, 0.94)';
                            bar.style.height = targetHeight;
                        }, i * 100 + 200);
                    });
                    chartObserver.disconnect();
                }
            });
        }, { threshold: 0.5 });

        const miniChart = document.querySelector(`.${styles['mini-chart']}`);
        if (miniChart) chartObserver.observe(miniChart);

        return () => chartObserver.disconnect();
    }, []);

    // Parallax effect
    useEffect(() => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
        let ticking = false;
        const handleParallaxScroll = () => {
            if (!ticking) {
                requestAnimationFrame(() => {
                    const scrollY = window.scrollY;
                    const orb1 = document.querySelector(`.${styles['orb-1']}`);
                    const orb2 = document.querySelector(`.${styles['orb-2']}`);
                    if (orb1) orb1.style.transform = `translateY(${scrollY * 0.15}px)`;
                    if (orb2) orb2.style.transform = `translateY(${-scrollY * 0.1}px)`;
                    ticking = false;
                });
                ticking = true;
            }
        };

        window.addEventListener('scroll', handleParallaxScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleParallaxScroll);
    }, []);

    // Feature card tilt effect
    useEffect(() => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
        const featureCards = document.querySelectorAll(`.${styles['feature-card']}`);
        const cleanups = [];
        featureCards.forEach(card => {
            const handleMouseMove = (e) => {
                const rect = card.getBoundingClientRect();
                const x = e.clientX - rect.left;
                const y = e.clientY - rect.top;
                const centerX = rect.width / 2;
                const centerY = rect.height / 2;
                const rotateX = ((y - centerY) / centerY) * -4;
                const rotateY = ((x - centerX) / centerX) * 4;
                card.style.transform = `translateY(-4px) perspective(600px) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;
            };
            const handleMouseLeave = () => { card.style.transform = ''; };
            card.addEventListener('mousemove', handleMouseMove);
            card.addEventListener('mouseleave', handleMouseLeave);
            cleanups.push(() => {
                card.removeEventListener('mousemove', handleMouseMove);
                card.removeEventListener('mouseleave', handleMouseLeave);
                card.style.transform = '';
            });
        });
        return () => cleanups.forEach((cleanup) => cleanup());
    }, []);

    return (
        <>
            <Head>
                <title>JEE Solver | Your AI-Powered Study Partner</title>
                <meta
                    name="description"
                    content="JEE Solver — practise Physics, Chemistry and Maths for JEE Mains with 1384 checked questions, server-scored mock tests, photo doubt solving, a voice mentor and honest progress tracking."
                />
                <script
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{
                        __html: JSON.stringify({
                            '@context': 'https://schema.org',
                            '@graph': [
                                {
                                    '@type': 'WebSite',
                                    name: 'JEE Solver',
                                    url: `${(process.env.NEXT_PUBLIC_SITE_URL || 'https://jee-solver-frontend.vercel.app').replace(/\/$/, '')}/`,
                                    description: 'JEE Mains practice for Physics, Chemistry and Maths with 1384 checked questions, server-scored mocks and photo doubt solving.',
                                    inLanguage: 'en',
                                },
                                {
                                    '@type': 'SoftwareApplication',
                                    name: 'JEE Solver',
                                    applicationCategory: 'EducationalApplication',
                                    operatingSystem: 'Web',
                                    url: `${(process.env.NEXT_PUBLIC_SITE_URL || 'https://jee-solver-frontend.vercel.app').replace(/\/$/, '')}/`,
                                    description: 'Practise JEE Mains Physics, Chemistry and Maths with 1384 checked questions, server-scored mock tests, photo doubt solving and progress tracking.',
                                    offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
                                },
                            ],
                        }),
                    }}
                />
            </Head>

            <div>
                {/* Cursor */}
                <div aria-hidden="true" className={`${styles.cursor}`} id="cursor" ref={cursorRef}></div>
                <div aria-hidden="true" className={`${styles['cursor-follower']}`} id="cursorFollower" ref={cursorFollowerRef}></div>

                {/* Noise Overlay */}
                <div aria-hidden="true" className={`${styles['noise-overlay']}`}></div>

                {/* Animated BG Grid */}
                <div aria-hidden="true" className={`${styles['bg-grid']}`}></div>

                {/* ===== NAVBAR ===== */}
                <header className={`${styles.navbar}`} id="navbar" ref={navbarRef}>
                    <div className={`${styles['nav-container']}`}>
                        <Link href="/" className={`${styles['nav-logo']}`} aria-label="JEE Solver home">
                            <div className={`${styles['logo-icon']}`}>
                                <svg aria-hidden="true" focusable="false" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
                                    <circle cx="14" cy="14" r="3" fill="currentColor"/>
                                    <ellipse cx="14" cy="14" rx="12" ry="5" stroke="currentColor" strokeWidth="1.5" fill="none"/>
                                    <ellipse cx="14" cy="14" rx="12" ry="5" stroke="currentColor" strokeWidth="1.5" fill="none" transform="rotate(60 14 14)"/>
                                    <ellipse cx="14" cy="14" rx="12" ry="5" stroke="currentColor" strokeWidth="1.5" fill="none" transform="rotate(120 14 14)"/>
                                </svg>
                            </div>
                            <span className={`${styles['logo-text']}`}>JEE Solver</span>
                        </Link>

                        <nav className={`${styles['nav-links']}`} aria-label="Main">
                            <a href="#features" className={`${styles['nav-link']}`}>Features</a>
                            {isLoggedIn
                                ? <Link href="/dashboard" className={`${styles['nav-link']}`}>Dashboard</Link>
                                : <Link href="/login" className={`${styles['nav-link']}`}>Login</Link>}
                        </nav>

                        <div className={`${styles['nav-actions']}`}>
                            <Link href={isLoggedIn ? '/dashboard' : '/login?mode=signup'} className={`${styles['btn-signup']}`}>
                                <span>{isLoggedIn ? 'Go to dashboard' : 'Get started'}</span>
                                <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" fill="none"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                            </Link>
                        </div>

                        <button type="button" className={`${styles.hamburger}`} id="hamburger" ref={hamburgerRef} aria-label="Toggle navigation menu" aria-expanded="false" aria-controls="mobileNav">
                            <span></span><span></span><span></span>
                        </button>
                    </div>

                    <div className={`${styles['mobile-nav']}`} id="mobileNav" ref={mobileNavRef}>
                        <a href="#features" className={`${styles['mobile-nav-link']}`}>Features</a>
                        {isLoggedIn ? (
                            <Link href="/dashboard" className={`${styles['mobile-nav-link']} ${styles['mobile-cta']}`}>Go to dashboard →</Link>
                        ) : (
                            <>
                                <Link href="/login" className={`${styles['mobile-nav-link']}`}>Login</Link>
                                <Link href="/login?mode=signup" className={`${styles['mobile-nav-link']} ${styles['mobile-cta']}`}>Get started →</Link>
                            </>
                        )}
                    </div>
                </header>

                <main>
                {/* ===== HERO SECTION ===== */}
                <section className={`${styles.hero}`}>
                    <div aria-hidden="true" className={`${styles.orb} ${styles['orb-1']}`}></div>
                    <div aria-hidden="true" className={`${styles.orb} ${styles['orb-2']}`}></div>
                    <div aria-hidden="true" className={`${styles.orb} ${styles['orb-3']}`}></div>

                    <div className={`${styles['hero-container']}`}>
                        <div className={`${styles['hero-left']}`}>
                            <div className={`${styles['hero-badge']}`} data-animate="fade-up" data-delay="0">
                                <span aria-hidden="true" className={`${styles['badge-dot']}`}></span>
                                <span>AI-Powered JEE Prep</span>
                            </div>

                            <h1 className={`${styles['hero-title']}`} data-animate="fade-up" data-delay="100">
                                Conquer JEE <br />
                                <span className={`${styles['title-accent']}`}>with Intelligence</span>
                            </h1>

                            <p className={`${styles['hero-desc']}`} data-animate="fade-up" data-delay="200">
                                From photo doubt solving to progress tracking based on your own attempts — practice Physics, Chemistry and Maths with your AI study partner.
                            </p>

                            <div className={`${styles['hero-cta-group']}`} data-animate="fade-up" data-delay="300">
                                <Link href={isLoggedIn ? '/dashboard' : '/login?mode=signup'} className={`${styles['btn-primary']}`}>
                                    <span>{isLoggedIn ? 'Continue on your dashboard' : 'Start learning free'}</span>
                                    <div className={`${styles['btn-glow']}`}></div>
                                </Link>
                                <a href="#features" className={`${styles['btn-ghost']}`}>
                                    <span>See how it works</span>
                                    <span aria-hidden="true">↓</span>
                                </a>
                                {!isLoggedIn && (
                                    <Link href="/login" className={`${styles['btn-ghost']}`}>
                                        <span>Already have an account? Log in</span>
                                    </Link>
                                )}
                            </div>

                            <div className={`${styles['hero-stats']}`} data-animate="fade-up" data-delay="400">
                                <div className={`${styles.stat}`}>
                                    <span className={`${styles['stat-num']}`}>1384</span>
                                    <span className={`${styles['stat-label']}`}>Practice questions</span>
                                </div>
                                <div className={`${styles['stat-divider']}`}></div>
                                <div className={`${styles.stat}`}>
                                    <span className={`${styles['stat-num']}`}>PCM</span>
                                    <span className={`${styles['stat-label']}`}>Physics · Chemistry · Maths</span>
                                </div>
                                <div className={`${styles['stat-divider']}`}></div>
                                <div className={`${styles.stat}`}>
                                    <span className={`${styles['stat-num']}`}>AI</span>
                                    <span className={`${styles['stat-label']}`}>Photo doubt solving</span>
                                </div>
                                <div className={`${styles['stat-divider']}`}></div>
                                <div className={`${styles.stat}`}>
                                    <span className={`${styles['stat-num']}`}>1v1</span>
                                    <span className={`${styles['stat-label']}`}>Quiz battles</span>
                                </div>
                            </div>
                        </div>

                        <div className={`${styles['hero-right']}`} data-animate="fade-left" data-delay="200">
                            <div className={`${styles['hero-visual-wrap']}`}>
                                <div className={`${styles['visual-bg-ring']} ${styles['ring-1']}`}></div>
                                <div className={`${styles['visual-bg-ring']} ${styles['ring-2']}`}></div>
                                <div className={`${styles['visual-bg-ring']} ${styles['ring-3']}`}></div>

                                <div className={`${styles['float-card']} ${styles['card-top-left']}`}>
                                    <div aria-hidden="true" className={`${styles['fcard-icon']} ${styles.blue}`}>📷</div>
                                    <div>
                                        <div className={`${styles['fcard-title']}`}>Photo Solver</div>
                                        <div className={`${styles['fcard-sub']}`}>Upload a doubt, get steps</div>
                                    </div>
                                </div>

                                <div className={`${styles['float-card']} ${styles['card-bottom-right']}`}>
                                    <div aria-hidden="true" className={`${styles['fcard-icon']} ${styles.green}`}>📈</div>
                                    <div>
                                        <div className={`${styles['fcard-title']}`}>Progress Tracking</div>
                                        <div className={`${styles['fcard-sub']}`}>See your weak topics</div>
                                    </div>
                                </div>

                                <div className={`${styles['hero-img-container']}`}>
                                    <Image src="/hero-illustration.jpeg" alt="Illustration of a student studying for JEE" width={1024} height={1024} sizes="(max-width: 768px) 100vw, 50vw" priority className={`${styles['hero-img']}`} onError={(e) => {
                                        e.target.style.display = 'none';
                                        const fallback = document.getElementById('heroFallback');
                                        if (fallback) fallback.style.display = 'flex';
                                    }} />
                                    <div className={`${styles['hero-fallback']}`} id="heroFallback" style={{display: 'none'}}>
                                        <div aria-hidden="true" className={`${styles['fallback-icon']}`}>🎓</div>
                                        <div className={`${styles['fallback-text']}`}>Your Study<br />Partner</div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div aria-hidden="true" className={`${styles['scroll-hint']}`}>
                        <div className={`${styles['scroll-line']}`}></div>
                        <span>Scroll</span>
                    </div>
                </section>

                {/* ===== MARQUEE STRIP ===== */}
                <div className={`${styles['marquee-wrap']}`}>
                    <p className="sr-only">Subjects and tools: Physics, Chemistry, Mathematics, photo solver, mock tests, AI mentor, analytics and mistake bank.</p>
                    <div aria-hidden="true" className={`${styles['marquee-track']}`}>
                        <span>Physics</span><span className={`${styles.dot}`}>·</span>
                        <span>Chemistry</span><span className={`${styles.dot}`}>·</span>
                        <span>Mathematics</span><span className={`${styles.dot}`}>·</span>
                        <span>Photo Solver</span><span className={`${styles.dot}`}>·</span>
                        <span>Mock Tests</span><span className={`${styles.dot}`}>·</span>
                        <span>AI Mentor</span><span className={`${styles.dot}`}>·</span>
                        <span>Analytics</span><span className={`${styles.dot}`}>·</span>
                        <span>Mistake Bank</span><span className={`${styles.dot}`}>·</span>
                        <span>Physics</span><span className={`${styles.dot}`}>·</span>
                        <span>Chemistry</span><span className={`${styles.dot}`}>·</span>
                        <span>Mathematics</span><span className={`${styles.dot}`}>·</span>
                        <span>Photo Solver</span><span className={`${styles.dot}`}>·</span>
                        <span>Mock Tests</span><span className={`${styles.dot}`}>·</span>
                        <span>AI Mentor</span><span className={`${styles.dot}`}>·</span>
                        <span>Analytics</span><span className={`${styles.dot}`}>·</span>
                        <span>Mistake Bank</span><span className={`${styles.dot}`}>·</span>
                    </div>
                </div>

                {/* ===== FEATURES SECTION ===== */}
                <section id="features" className={`${styles['features-section']}`}>
                    <div className={`${styles['section-container']}`}>
                        <div className={`${styles['section-header']}`}>
                            <span className={`${styles['section-tag']}`} data-animate="fade-up">Core features</span>
                            <h2 className={`${styles['section-title']}`} data-animate="fade-up" data-delay="100">Everything you need,<br /><em>all in one place</em></h2>
                            <p className={`${styles['section-desc']}`} data-animate="fade-up" data-delay="200">Three powerful tools designed specifically to maximize your JEE performance and confidence.</p>
                        </div>

                        <div className={`${styles['features-grid']}`}>
                            {/* Feature 1 */}
                            <Link href={isLoggedIn ? '/photo-ai' : '/login?next=%2Fphoto-ai'} className={`${styles['feature-card']}`} data-animate="fade-up" data-delay="0" aria-label={isLoggedIn ? 'Photo doubt solver' : 'Photo doubt solver — sign in to open'} style={{ textDecoration: 'none', display: 'block' }}>
                                <div className={`${styles['fcard-top']}`}>
                                    <div className={`${styles['feature-icon-wrap']} ${styles.blue}`}>
                                        <svg aria-hidden="true" focusable="false" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
                                            <rect x="4" y="7" width="24" height="18" rx="3" stroke="currentColor" strokeWidth="1.8"/>
                                            <circle cx="16" cy="16" r="5" stroke="currentColor" strokeWidth="1.8"/>
                                            <circle cx="16" cy="16" r="2" fill="currentColor"/>
                                            <path d="M11 7V5M21 7V5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
                                        </svg>
                                    </div>
                                    <div className={`${styles['feature-tag']} ${styles.blue}`}>Photo AI</div>
                                </div>
                                <h3 className={`${styles['feature-title']}`}>Photo doubt solver</h3>
                                <p className={`${styles['feature-desc']}`}>Snap a question — from textbooks or handwritten notes — and receive step-by-step solutions with concept explanations.</p>
                                <div className={`${styles['feature-footer']}`}>
                                    <span>Physics · Chemistry · Maths</span>
                                    <div aria-hidden="true" className={`${styles['feature-arrow']}`}>→</div>
                                </div>
                            </Link>

                            {/* Feature 2 */}
                            <Link href={isLoggedIn ? '/progress' : '/login?next=%2Fprogress'} className={`${styles['feature-card']} ${styles['feature-card--featured']}`} data-animate="fade-up" data-delay="150" aria-label={isLoggedIn ? 'Performance analytics' : 'Performance analytics — sign in to open'} style={{ textDecoration: 'none', display: 'block' }}>
                                <div className={`${styles['feature-featured-bg']}`}></div>
                                <div className={`${styles['fcard-top']}`}>
                                    <div className={`${styles['feature-icon-wrap']} ${styles.orange}`}>
                                        <svg aria-hidden="true" focusable="false" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
                                            <path d="M4 24l7-8 5 5 5-9 7 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                                            <circle cx="28" cy="7" r="3" fill="currentColor" opacity="0.4"/>
                                            <path d="M4 8h4M4 14h4M4 20h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.4"/>
                                        </svg>
                                    </div>
                                    <div className={`${styles['feature-tag']} ${styles.orange}`}>AI-Driven</div>
                                </div>
                                <h3 className={`${styles['feature-title']}`}>Performance analytics</h3>
                                <p className={`${styles['feature-desc']}`}>See chapter-wise accuracy and weak topics calculated from your own quiz attempts, so you know what to revise next.</p>
                                <div className={`${styles['mini-chart']}`}>
                                    <div className={`${styles['chart-bar']}`} style={{height: '40%'}} data-subject="P"></div>
                                    <div className={`${styles['chart-bar']}`} style={{height: '65%'}} data-subject="C"></div>
                                    <div className={`${styles['chart-bar']}`} style={{height: '80%'}} data-subject="M"></div>
                                    <div className={`${styles['chart-bar']} ${styles['chart-bar--active']}`} style={{height: '90%'}} data-subject="O"></div>
                                </div>
                                <div className={`${styles['feature-footer']}`}>
                                    <span>Based on your attempts</span>
                                    <div aria-hidden="true" className={`${styles['feature-arrow']}`}>→</div>
                                </div>
                            </Link>

                            {/* Feature 3 */}
                            <Link href={isLoggedIn ? '/revision?tab=mistakes' : '/login?next=%2Frevision%3Ftab%3Dmistakes'} className={`${styles['feature-card']}`} data-animate="fade-up" data-delay="300" aria-label={isLoggedIn ? 'Mistake bank and revision' : 'Mistake bank and revision — sign in to open'} style={{ textDecoration: 'none', display: 'block' }}>
                                <div className={`${styles['fcard-top']}`}>
                                    <div className={`${styles['feature-icon-wrap']} ${styles.purple}`}>
                                        <svg aria-hidden="true" focusable="false" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
                                            <rect x="4" y="4" width="10" height="10" rx="2" stroke="currentColor" strokeWidth="1.8"/>
                                            <rect x="18" y="4" width="10" height="10" rx="2" stroke="currentColor" strokeWidth="1.8"/>
                                            <rect x="4" y="18" width="10" height="10" rx="2" stroke="currentColor" strokeWidth="1.8"/>
                                            <path d="M18 23h10M23 18v10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
                                        </svg>
                                    </div>
                                    <div className={`${styles['feature-tag']} ${styles.purple}`}>Revision</div>
                                </div>
                                <h3 className={`${styles['feature-title']}`}>Mistake bank &amp; revision</h3>
                                <p className={`${styles['feature-desc']}`}>Wrong answers from your quizzes are saved automatically and scheduled for revision, so the same mistake does not repeat in the exam.</p>
                                <div className={`${styles['feature-footer']}`}>
                                    <span>3 · 7 · 14 day reviews</span>
                                    <div aria-hidden="true" className={`${styles['feature-arrow']}`}>→</div>
                                </div>
                            </Link>
                        </div>
                    </div>
                </section>

                {/* ===== HOW IT WORKS ===== */}
                <section className={`${styles['how-section']}`}>
                    <div className={`${styles['section-container']}`}>
                        <div className={`${styles['section-header']}`}>
                            <span className={`${styles['section-tag']}`} data-animate="fade-up">Simple process</span>
                            <h2 className={`${styles['section-title']}`} data-animate="fade-up" data-delay="100">Start in <em>3 steps</em></h2>
                        </div>

                        <div className={`${styles['steps-wrap']}`}>
                            <div className={`${styles['step-connector']}`}></div>
                            <div className={`${styles['steps-row']}`}>
                                <div className={`${styles.step}`} data-animate="fade-up" data-delay="0">
                                    <div className={`${styles['step-num']}`}>01</div>
                                    <div className={`${styles['step-body']}`}>
                                        <h3>Create your account</h3>
                                        <p>Create your account with your name and email.</p>
                                    </div>
                                </div>
                                <div className={`${styles.step}`} data-animate="fade-up" data-delay="150">
                                    <div className={`${styles['step-num']}`}>02</div>
                                    <div className={`${styles['step-body']}`}>
                                        <h3>Pick a feature</h3>
                                        <p>Start with practice quizzes, photo doubt solving, or a mock test.</p>
                                    </div>
                                </div>
                                <div className={`${styles.step}`} data-animate="fade-up" data-delay="300">
                                    <div className={`${styles['step-num']}`}>03</div>
                                    <div className={`${styles['step-body']}`}>
                                        <h3>Study smarter</h3>
                                        <p>Solve doubts, revise your mistakes, and track your progress.</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* ===== CTA SECTION ===== */}
                <section className={`${styles['cta-section']}`}>
                    <div className={`${styles['cta-orb']} ${styles['cta-orb-1']}`}></div>
                    <div className={`${styles['cta-orb']} ${styles['cta-orb-2']}`}></div>
                    <div className={`${styles['section-container']}`}>
                        <div className={`${styles['cta-box']}`} data-animate="fade-up">
                            <span className={`${styles['section-tag']}`}>Ready to begin?</span>
                            <h2 className={`${styles['cta-title']}`}>Your IIT dream starts<br /><em>right here.</em></h2>
                            <p className={`${styles['cta-desc']}`}>Start practising with photo doubt solving, quizzes, mock tests, and revision tools built for JEE.</p>
                            <div className={`${styles['cta-buttons']}`}>
                                <Link href={isLoggedIn ? '/dashboard' : '/login?mode=signup'} className={`${styles['btn-primary']} ${styles['btn-large']}`}>
                                    <span>{isLoggedIn ? 'Go to dashboard' : 'Create account'}</span>
                                    <div className={`${styles['btn-glow']}`}></div>
                                </Link>
                                {!isLoggedIn && <Link href="/login" className={`${styles['btn-text-link']}`}>Already have an account? Log in →</Link>}
                            </div>
                        </div>
                    </div>
                </section>

                </main>
                {/* ===== FOOTER ===== */}
                <footer className={`${styles.footer}`}>
                    <div className={`${styles['footer-container']}`}>
                        <div className={`${styles['footer-top']}`}>
                            <div>
                                <div className={`${styles['nav-logo']}`} style={{marginBottom: '1rem'}}>
                                    <div className={`${styles['logo-icon']}`}>
                                        <svg aria-hidden="true" focusable="false" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
                                            <circle cx="14" cy="14" r="3" fill="currentColor"/>
                                            <ellipse cx="14" cy="14" rx="12" ry="5" stroke="currentColor" strokeWidth="1.5" fill="none"/>
                                            <ellipse cx="14" cy="14" rx="12" ry="5" stroke="currentColor" strokeWidth="1.5" fill="none" transform="rotate(60 14 14)"/>
                                            <ellipse cx="14" cy="14" rx="12" ry="5" stroke="currentColor" strokeWidth="1.5" fill="none" transform="rotate(120 14 14)"/>
                                        </svg>
                                    </div>
                                    <span className={`${styles['logo-text']}`}>JEE Solver</span>
                                </div>
                                <p className={`${styles['footer-tagline']}`}>AI-powered preparation for India&apos;s most competitive engineering entrance exam.</p>
                            </div>
                            <div className={`${styles['footer-links-group']}`}>
                                <div className={`${styles['footer-col']}`}>
                                    <h3>Product</h3>
                                    <a href="#features">Features</a>
                                    <Link href="/mock-test">Mock tests (sign-in needed)</Link>
                                    <Link href="/progress">Progress (sign-in needed)</Link>
                                    <Link href="/formulas">Formulas</Link>
                                </div>
                                <div className={`${styles['footer-col']}`}>
                                    <h3>Account</h3>
                                    {isLoggedIn ? (
                                        <Link href="/dashboard">Dashboard</Link>
                                    ) : (
                                        <>
                                            <Link href="/login">Login</Link>
                                            <Link href="/login?mode=signup">Sign up</Link>
                                            <Link href="/dashboard">Dashboard (sign-in needed)</Link>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>
                        <div className={`${styles['footer-bottom']}`}>
                            <span>© {new Date().getFullYear()} NISHANT SINGH RAGHUVANSHI.</span>
                            <span>Made with <span aria-hidden="true">❤️</span> for IIT aspirants</span>
                        </div>
                    </div>
                </footer>
            </div>
        </>
    );
}