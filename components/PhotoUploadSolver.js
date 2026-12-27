import React, { useState, useRef, useEffect } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { 
  Camera, Upload, Loader, AlertTriangle, Sparkles, ArrowLeft, 
  CheckCircle, Zap, ChevronRight,
  Cpu, Brain, Lightbulb, FileImage, Trash2, RefreshCw, Copy, X 
} from 'lucide-react';
import { gsap } from 'gsap';
import { authFetch } from '../lib/apiAuth';
import { API_BASE_URL } from '../lib/config';
import { useAuthGuard, isAuthReady } from '../lib/useAuthGuard';
import {
    validatePhotoFile, validatePhotoDimensions, PHOTO_ACCEPT, responseErrorMessage,
} from '../lib/photoValidation';

// P2: solve.js aur examiner.js 1,076-1,076 lines ke near-identical
// duplicate the (diff sirf ~14 jagah: endpoint, response field aur
// copy). Ab dono pages isi shared component ko props dete hain;
// dono routes aur dono features waise ke waise hain.

const PhotoUploadSolver = ({
    endpointPath,
    responseField,
    pageTitle,
    metaDescription,
    headingLead,
    headingAccent,
    subheading,
    analyzingText,
    submitLabel,
    tip1,
    tip2,
    resultTitle,
    resultSub,
}) => {
    const authState = useAuthGuard(); // solve+examiner dono guard se
    const router = useRouter();
    const [selectedFile, setSelectedFile] = useState(null);
    const [preview, setPreview] = useState(null);
    const [solution, setSolution] = useState(null);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');
    const [errorTitle, setErrorTitle] = useState('Something went wrong');
    const [notice, setNotice] = useState('');
    const [copied, setCopied] = useState(false);
    const [dragActive, setDragActive] = useState(false);
    const abortRef = useRef(null);
    // S3/E1: galti ka sahi naam — photo reject hua ya server/AI fail.
    const fail = (title, message) => { setErrorTitle(title); setError(message); };
    
    const previewUrlRef = useRef(null);
    const setPreviewUrl = (url) => {
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = url;
        setPreview(url);
    };
    useEffect(() => () => {
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    }, []);

    const fileInputRef = useRef(null);
    const solutionRef = useRef(null);
    const errorRef = useRef(null);
    const previewRef = useRef(null);
    const uploadAreaRef = useRef(null);
    const headerRef = useRef(null);
    const tipsRef = useRef(null);

    // Animation on mount (guard ready hone ke baad hi)
    useEffect(() => {
        if (!isAuthReady(authState)) return undefined;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
        const tl = gsap.timeline();
        tl.fromTo(headerRef.current, 
            { opacity: 0, y: -30 }, 
            { opacity: 1, y: 0, duration: 0.8, ease: "power3.out" }
        );
        tl.fromTo(".upload-card", 
            { opacity: 0, x: -50 }, 
            { opacity: 1, x: 0, duration: 0.6, ease: "power3.out" }, 
            "-=0.4"
        );
        tl.fromTo(".tips-card", 
            { opacity: 0, x: 50 }, 
            { opacity: 1, x: 0, duration: 0.6, ease: "power3.out" }, 
            "-=0.4"
        );
        tl.fromTo(".solution-placeholder", 
            { opacity: 0, y: 30 }, 
            { opacity: 1, y: 0, duration: 0.6, ease: "power3.out" }, 
            "-=0.2"
        );
        return () => tl.kill();
    }, [authState]);

    const handleDrag = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.type === "dragenter" || e.type === "dragover") {
            setDragActive(true);
            gsap.to(uploadAreaRef.current, {
                scale: 1.02,
                duration: 0.2,
                ease: "power2.out"
            });
        } else if (e.type === "dragleave") {
            setDragActive(false);
            gsap.to(uploadAreaRef.current, {
                scale: 1,
                duration: 0.2,
                ease: "power2.out"
            });
        }
    };

    const handleDrop = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragActive(false);
        gsap.to(uploadAreaRef.current, {
            scale: 1,
            duration: 0.2
        });
        
        const file = e.dataTransfer.files[0];
        const check = validatePhotoFile(file);
        if (check.ok) {
            handleFile(file);
        } else {
            fail('Photo not accepted', check.error);
        }
    };

    const handleFileChange = (event) => {
        const file = event.target.files[0];
        const check = validatePhotoFile(file);
        if (check.ok) {
            handleFile(file);
        } else {
            fail('Photo not accepted', check.error);
            event.target.value = '';
        }
    };

    const handleFile = async (file) => {
        const dimCheck = await validatePhotoDimensions(file);
        if (!dimCheck.ok) { fail('Photo not accepted', dimCheck.error); return; }
        setSelectedFile(file);
        setPreviewUrl(URL.createObjectURL(file));
        setSolution(null);
        setError('');
        setNotice('');
        
    };

    const handleFileRef = useRef(handleFile);
    useEffect(() => { handleFileRef.current = handleFile; });

    // S2: screenshot paste (Ctrl+V) bhi chalega — wahi validation.
    useEffect(() => {
        const onPaste = (e) => {
            const item = Array.from(e.clipboardData?.items || [])
                .find((i) => i.type.startsWith('image/'));
            const file = item?.getAsFile();
            if (!file) return;
            const check = validatePhotoFile(file);
            if (check.ok) handleFileRef.current(file);
            else fail('Photo not accepted', check.error);
        };
        window.addEventListener('paste', onPaste);
        return () => window.removeEventListener('paste', onPaste);
    }, []);


    const handleSubmit = async () => {
        if (isLoading) return;
        if (!selectedFile) {
            fail('Photo not accepted', 'Choose a photo first, then tap the button again.');
            return;
        }

        // Dobara validate karo (file kisi aur rasta se aaya ho toh bhi).
        const check = validatePhotoFile(selectedFile);
        if (!check.ok) {
            fail('Photo not accepted', check.error);
            return;
        }
        setIsLoading(true);
        setError('');
        setNotice('');
        setCopied(false);
        setSolution(null);
        const controller = new AbortController();
        abortRef.current = controller;
        // Nakli progress bar hata diya: asal upload/AI time ka
        // percentage humein pata nahi, spinner + imaandaar text hi
        // sahi hai.

        const formData = new FormData();
        formData.append("file", selectedFile);

        try {
            const response = await authFetch(`${API_BASE_URL}${endpointPath}`, {
                method: 'POST',
                body: formData,
                signal: controller.signal,
            });
            
            if (!response.ok) {
                // Backend ka asal detail student ko dikhao.
                throw new Error(await responseErrorMessage(
                    response,
                    'Could not get a solution right now. Please try again.'
                ));
            }
            
            const data = await response.json();
            const answer = typeof data[responseField] === 'string' ? data[responseField].trim() : '';
            if (!answer) throw new Error('The AI returned an empty response. Please try again with a clearer photo.');
            setSolution(answer);
            

        } catch (err) {
            if (err.name === 'AbortError' && controller.signal.aborted) {
                // User ne khud cancel kiya — ye galti nahi hai.
                setNotice('Cancelled. Your photo is still here — tap again whenever you are ready.');
            } else {
                const errorMessage = err.code === 'AUTH_REQUIRED'
                    ? err.message
                    : err.message || 'An unexpected error occurred. Please try again.';
                fail('Could not finish that', errorMessage);
                console.error('API Error:', err);
            }
        } finally {
            abortRef.current = null;
            setIsLoading(false);
        }
    };

    const handleBackClick = () => router.push('/dashboard');

    const cancelSubmit = () => { abortRef.current?.abort(); };

    const copySolution = async () => {
        try {
            await navigator.clipboard.writeText(solution || '');
            setCopied(true);
            setNotice('Copied. Paste it into your notes or revision list.');
        } catch {
            setNotice('Copy did not work in this browser. Long-press or select the text to copy it manually.');
        }
    };

    const clearAll = () => {
        // S4: solution maujood ho toh galti se kho na jaaye.
        if (solution && !window.confirm('Start a new question? The current solution will be cleared. Copy it first if you want to keep it.')) return;
        gsap.to(previewRef.current, {
            opacity: 0,
            scale: 0.8,
            duration: 0.3,
            onComplete: () => {
                setSelectedFile(null);
                setPreviewUrl(null);
                setSolution(null);
                setError('');
                setNotice('');
                setCopied(false);
                if (fileInputRef.current) fileInputRef.current.value = '';
                gsap.set(previewRef.current, { opacity: 1, scale: 1 });
            }
        });
    };

    if (!isAuthReady(authState)) {
        return (
            <main role="status" style={{ minHeight: '100vh', background: 'var(--app-bg)', color: 'var(--app-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Inter', sans-serif", padding: 24, textAlign: 'center' }}>
                <Head>
                    <title>{pageTitle}</title>
                </Head>
                <p>Checking your sign-in…</p>
            </main>
        );
    }

    return (
        <>
            <Head>
                <title>{pageTitle}</title>
                <meta name="description" content={metaDescription} />
            </Head>

            <div className="photo-solver">
                {/* Animated Background */}
                <div className="bg-gradient" aria-hidden="true">
                    <div className="gradient-orb orb-1"></div>
                    <div className="gradient-orb orb-2"></div>
                    <div className="gradient-orb orb-3"></div>
                    <div className="noise"></div>
                    <div className="grid-pattern"></div>
                </div>

                <main className="content-wrapper">
                    {/* Header */}
                    <div ref={headerRef} className="header-section">
                        <button type="button" onClick={handleBackClick} className="back-button">
                            <ArrowLeft size={18} />
                            <span>Back to dashboard</span>
                        </button>
                        
                        <div className="hero-badge">
                            <Brain size={16} />
                            <span>AI-powered solver</span>
                        </div>
                        
                        <h1 className="hero-title">
                            {headingLead}{' '}
                            <span className="gradient-text">{headingAccent}</span>
                        </h1>
                        
                        <p className="hero-description">
                            {subheading}
                        </p>
                    </div>

                    <div className="main-grid">
                        {/* Left Column - Upload Section */}
                        <div className="upload-section">
                            <div className="upload-card">
                                <div className="card-header">
                                    <div className="card-icon">
                                        <Camera size={20} />
                                    </div>
                                    <h2>Upload your question</h2>
                                    <p>Supported formats: PNG, JPG, WebP (Max 10MB). HEIC: convert to JPG first.</p>
                                </div>
                                
                                <div
                                    ref={uploadAreaRef}
                                    className={`upload-area ${dragActive ? 'drag-active' : ''}`}
                                    onDragEnter={handleDrag}
                                    onDragLeave={handleDrag}
                                    onDragOver={handleDrag}
                                    onDrop={handleDrop}
                                >
                                    <div className="upload-content">
                                        <div className="upload-icon-wrapper" aria-hidden="true">
                                            <Upload size={48} aria-hidden="true" />
                                        </div>
                                        <h3>{dragActive ? 'Drop your image here' : 'Add a photo of your question'}</h3>
                                        <p>Drag and drop, paste a screenshot (Ctrl+V), or use a button below. PNG, JPG or WebP up to 10MB.</p>
                                        <div className="upload-actions">
                                            <input
                                                id="photo-question-camera"
                                                type="file"
                                                onChange={handleFileChange}
                                                accept={PHOTO_ACCEPT}
                                                capture="environment"
                                                className="hidden-input"
                                                aria-describedby="photo-upload-help"
                                            />
                                            <label className="upload-button" htmlFor="photo-question-camera">
                                                <Camera size={16} aria-hidden="true" />
                                                Take a photo
                                            </label>
                                            <input
                                                id="photo-question-file"
                                                type="file"
                                                ref={fileInputRef}
                                                onChange={handleFileChange}
                                                accept={PHOTO_ACCEPT}
                                                className="hidden-input"
                                                aria-describedby="photo-upload-help"
                                            />
                                            <label className="upload-button secondary" htmlFor="photo-question-file">
                                                <FileImage size={16} aria-hidden="true" />
                                                Choose from gallery
                                            </label>
                                        </div>
                                        <p id="photo-upload-help" className="upload-help">
                                            Keep the whole question in frame, straight and well lit. There is no crop tool yet, so retake the photo if part of the question is cut off.
                                        </p>
                                    </div>
                                </div>

                                {/* Preview Section */}
                                {preview && (
                                    <div ref={previewRef} className="preview-section">
                                        <div className="preview-header">
                                            <h3>Preview</h3>
                                            <button type="button" onClick={clearAll} className="clear-button">
                                                <Trash2 size={16} />
                                                Clear
                                            </button>
                                        </div>
                                        <div className="preview-image">
                                            {/* User-uploaded blob/data preview: dimensions unknown, next/image optimize nahi kar sakta. */}
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={preview} alt={selectedFile ? `Preview of your uploaded question photo (${selectedFile.name})` : 'Preview of your uploaded question photo'} />
                                        </div>
                                        <div className="file-info">
                                            <span className="file-name" title={selectedFile?.name}>{selectedFile?.name}</span>
                                            <span className="file-size">{(selectedFile?.size / 1024).toFixed(1)} KB</span>
                                        </div>
                                    </div>
                                )}

                                {/* Submit Button */}
                                <div className="submit-section">
                                    <button type="button"
                                        onClick={handleSubmit}
                                        disabled={isLoading || !selectedFile}
                                        aria-describedby={!selectedFile ? 'photo-submit-help' : undefined}
                                        aria-busy={isLoading}
                                        className="solve-button"
                                    >
                                        {isLoading ? (
                                            <>
                                                <Loader className="spin" size={20} aria-hidden="true" />
                                                <span>{analyzingText}…</span>
                                            </>
                                        ) : (
                                            <>
                                                <Zap size={20} aria-hidden="true" />
                                                <span>{submitLabel}</span>
                                                <ChevronRight size={18} aria-hidden="true" />
                                            </>
                                        )}
                                    </button>
                                    {!selectedFile && !isLoading && (
                                        <p id="photo-submit-help" className="submit-help">Choose a photo first — then this button turns on.</p>
                                    )}
                                    {isLoading && (
                                        <div className="loading-row">
                                            <p role="status">Reading your photo. This usually takes a few seconds, sometimes up to a minute.</p>
                                            <button type="button" onClick={cancelSubmit} className="cancel-button">
                                                <X size={16} aria-hidden="true" /> Cancel
                                            </button>
                                        </div>
                                    )}
                                    {notice && <p role="status" className="submit-help">{notice}</p>}
                                </div>
                            </div>

                            {/* Tips Card */}
                            <div ref={tipsRef} className="tips-card">
                                <div className="card-header">
                                    <div className="card-icon purple">
                                        <Lightbulb size={20} />
                                    </div>
                                    <h2>Tips for best results</h2>
                                </div>
                                <ul className="tips-list">
                                    <li>
                                        <CheckCircle size={16} />
                                        <span>{tip1}</span>
                                    </li>
                                    <li>
                                        <CheckCircle size={16} />
                                        <span>{tip2}</span>
                                    </li>
                                    <li>
                                        <CheckCircle size={16} />
                                        <span>Use high contrast (dark ink on white paper)</span>
                                    </li>
                                    <li>
                                        <CheckCircle size={16} />
                                        <span>Make sure all text is clearly visible</span>
                                    </li>
                                </ul>
                            </div>
                        </div>

                        {/* Right Column - Solution Section */}
                        <div className="solution-section">
                            {error && (
                                <div ref={errorRef} className="error-card" role="alert">
                                    <AlertTriangle size={20} aria-hidden="true" />
                                    <div>
                                        <h3>{errorTitle}</h3>
                                        <p>{error}</p>
                                        <div className="error-actions">
                                            {selectedFile && !isLoading && (
                                                <button type="button" onClick={handleSubmit} className="error-retry">
                                                    <RefreshCw size={14} aria-hidden="true" /> Try again
                                                </button>
                                            )}
                                            <button type="button" onClick={() => setError('')} className="error-dismiss">Dismiss</button>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {solution ? (
                                <div ref={solutionRef} className="solution-card" role="region" aria-live="polite" aria-label={resultTitle}>
                                    <div className="solution-header">
                                        <div className="solution-icon">
                                            <Sparkles size={24} />
                                        </div>
                                        <div>
                                            <h2>{resultTitle}</h2>
                                            <p>{resultSub}</p>
                                        </div>
                                    </div>
                                    <div className="solution-content">
                                        <div className="solution-text">
                                            {solution}
                                        </div>
                                    </div>
                                    <div className="solution-footer">
                                        <button type="button" onClick={copySolution} className="feedback-button new">
                                            <Copy size={14} aria-hidden="true" />
                                            {copied ? 'Copied' : 'Copy solution'}
                                        </button>
                                        <button type="button" onClick={clearAll} className="feedback-button new">
                                            <RefreshCw size={14} aria-hidden="true" />
                                            New question
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="solution-placeholder">
                                    <div className="placeholder-icon">
                                        <Cpu size={48} />
                                    </div>
                                    <h3>Ready for your question</h3>
                                    <p>Add a photo of your doubt and tap &quot;{submitLabel}&quot;. The explanation will appear here — it usually takes a few seconds.</p>
                                    <div className="placeholder-features">
                                        <span>Step-by-step explanation</span>
                                        <span>JEE focused</span>
                                        <span>Copy and keep it</span>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </main>
            </div>

            <style jsx>{`
                .photo-solver {
                    min-height: 100vh;
                    background: var(--app-bg);
                    position: relative;
                    overflow-x: hidden;
                    font-family: 'Inter', sans-serif;
                }

                /* Background Effects */
                .bg-gradient {
                    position: fixed;
                    inset: 0;
                    z-index: 0;
                    overflow: hidden;
                }

                .gradient-orb {
                    position: absolute;
                    border-radius: 50%;
                    filter: blur(80px);
                    opacity: 0.3;
                    animation: float 15s ease-in-out infinite;
                }

                .orb-1 {
                    width: 500px;
                    height: 500px;
                    background: #2563EB;
                    top: -200px;
                    right: -200px;
                    animation-delay: 0s;
                }

                .orb-2 {
                    width: 400px;
                    height: 400px;
                    background: var(--app-blue);
                    bottom: -150px;
                    left: -150px;
                    animation-delay: -5s;
                }

                .orb-3 {
                    width: 300px;
                    height: 300px;
                    background: #06b6d4;
                    top: 50%;
                    left: 50%;
                    transform: translate(-50%, -50%);
                    animation-delay: -10s;
                }

                .noise {
                    position: absolute;
                    inset: 0;
                    background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E");
                    background-size: 256px;
                    opacity: 0.02;
                    pointer-events: none;
                }

                .grid-pattern {
                    position: absolute;
                    inset: 0;
                    background-image: 
                        linear-gradient(rgba(37, 99, 235, 0.03) 1px, transparent 1px),
                        linear-gradient(90deg, rgba(37, 99, 235, 0.03) 1px, transparent 1px);
                    background-size: 60px 60px;
                }

                @keyframes float {
                    0%, 100% { transform: translate(0, 0) scale(1); }
                    33% { transform: translate(30px, -30px) scale(1.1); }
                    66% { transform: translate(-20px, 20px) scale(0.9); }
                }

                .content-wrapper {
                    position: relative;
                    z-index: 2;
                    max-width: 1400px;
                    margin: 0 auto;
                    padding: 2rem;
                }

                /* Header Section */
                .header-section {
                    text-align: center;
                    margin-bottom: 4rem;
                }

                .back-button {
                    min-height: 44px;
                    position: absolute;
                    left: 2rem;
                    top: 2rem;
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                    background: var(--app-card);
                    border: 1px solid var(--app-border);
                    padding: 0.6rem 1.2rem;
                    border-radius: 50px;
                    color: var(--app-muted);
                    cursor: pointer;
                    transition: all 0.3s ease;
                    font-size: 0.9rem;
                }

                .back-button:hover {
                    background: rgba(37, 99, 235, 0.2);
                    border-color: rgba(37, 99, 235, 0.3);
                    color: var(--app-blue-text);
                    transform: translateX(-4px);
                }

                .hero-badge {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.5rem;
                    background: linear-gradient(135deg, rgba(37, 99, 235, 0.2), rgba(37, 99, 235, 0.2));
                    border: 1px solid rgba(37, 99, 235, 0.3);
                    padding: 0.5rem 1rem;
                    border-radius: 50px;
                    margin-bottom: 1.5rem;
                    font-size: 0.85rem;
                    color: var(--app-blue-text);
                }

                .hero-title {
                    font-size: 3.5rem;
                    font-weight: 800;
                    margin-bottom: 1rem;
                    color: var(--app-ink);
                }

                .gradient-text {
                    background: linear-gradient(135deg, #60a5fa, var(--app-blue), #ec489a);
                    -webkit-background-clip: text;
                    background-clip: text;
                    color: transparent;
                }

                .hero-description {
                    font-size: 1.1rem;
                    color: var(--app-muted);
                    max-width: 600px;
                    margin: 0 auto;
                }

                /* Main Grid */
                .main-grid {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 2rem;
                }

                @media (max-width: 968px) {
                    .main-grid {
                        grid-template-columns: 1fr;
                    }
                    
                    .hero-title {
                        font-size: 2.5rem;
                    }
                    
                    .content-wrapper {
                        padding: 1rem;
                    }
                    
                    .back-button {
                        position: static;
                        margin-bottom: 1rem;
                        display: inline-flex;
                    }
                }

                /* Upload Section */
                .upload-section {
                    display: flex;
                    flex-direction: column;
                    gap: 1.5rem;
                }

                .upload-card {
                    background: var(--app-card);
                    backdrop-filter: blur(20px);
                    border: 1px solid var(--app-border);
                    border-radius: 24px;
                    padding: 1.5rem;
                    transition: all 0.3s ease;
                }

                .card-header {
                    margin-bottom: 1.5rem;
                }

                .card-icon {
                    width: 40px;
                    height: 40px;
                    background: linear-gradient(135deg, #2563EB, #2563eb);
                    border-radius: 12px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    margin-bottom: 1rem;
                    color: var(--app-ink);
                }

                .card-icon.purple {
                    background: linear-gradient(135deg, var(--app-blue), var(--app-blue));
                }

                .card-header h2 {
                    font-size: 1.3rem;
                    font-weight: 700;
                    color: var(--app-ink);
                    margin-bottom: 0.25rem;
                }

                .card-header p {
                    font-size: 0.85rem;
                    color: var(--app-muted);
                }

                .upload-area {
                    border: 2px dashed var(--app-border);
                    border-radius: 16px;
                    padding: 2rem;
                    text-align: center;
                    transition: all 0.3s ease;
                    background: rgba(0, 0, 0, 0.2);
                }

                .upload-area:hover {
                    border-color: #2563EB;
                    background: rgba(37, 99, 235, 0.05);
                }

                .upload-area.drag-active {
                    border-color: #2563EB;
                    background: rgba(37, 99, 235, 0.1);
                    transform: scale(1.02);
                }

                /* S1: display:none nahi — keyboard/screen-reader ke
                   liye input zinda rahe, label dikhne wala button hai. */
                .hidden-input {
                    position: absolute;
                    width: 1px;
                    height: 1px;
                    opacity: 0;
                    overflow: hidden;
                }
                .hidden-input:focus-visible + .upload-button {
                    outline: 3px solid #93c5fd;
                    outline-offset: 2px;
                }
                .upload-actions {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 0.75rem;
                    justify-content: center;
                }
                .upload-help, .submit-help {
                    font-size: 0.85rem;
                    color: var(--app-muted);
                    margin-top: 0.75rem;
                    line-height: 1.5;
                }
                .loading-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 1rem;
                    margin-top: 0.75rem;
                    color: var(--app-muted);
                    font-size: 0.9rem;
                    text-align: left;
                }
                .cancel-button, .error-retry, .error-dismiss {
                    min-height: 44px;
                    padding: 0.5rem 1rem;
                    border-radius: 10px;
                    cursor: pointer;
                    font-weight: 600;
                    display: inline-flex;
                    align-items: center;
                    gap: 0.4rem;
                    flex-shrink: 0;
                }
                .cancel-button {
                    background: var(--app-card);
                    border: 1px solid var(--app-border);
                    color: var(--app-ink);
                }
                .error-actions { display: flex; gap: 0.5rem; margin-top: 0.75rem; flex-wrap: wrap; }
                .error-retry { background: #b91c1c; border: none; color: #fff; }
                .error-dismiss { background: transparent; border: 1px solid rgba(254,202,202,0.6); color: var(--app-alert); }
                @media (prefers-reduced-motion: reduce) {
                    .gradient-orb, .preview-section, .solution-card { animation: none; }
                    .upload-area, .back-button, .upload-button, .solve-button, .feedback-button { transition: none; }
                    .upload-button:hover, .solve-button:hover:not(:disabled), .feedback-button:hover { transform: none; }
                }

                .upload-content {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 1rem;
                }

                .upload-icon-wrapper {
                    width: 80px;
                    height: 80px;
                    background: rgba(37, 99, 235, 0.1);
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    color: #2563EB;
                }

                .upload-content h3 {
                    color: var(--app-ink);
                    font-size: 1.1rem;
                    font-weight: 600;
                }

                .upload-content p {
                    color: var(--app-muted);
                    font-size: 0.85rem;
                }

                .upload-button {
                    background: linear-gradient(135deg, #2563eb, #1d4ed8);
                    color: var(--app-ink);
                    border: none;
                    min-height: 44px;
                    padding: 0.6rem 1.5rem;
                    border-radius: 50px;
                    font-size: 0.85rem;
                    font-weight: 600;
                    cursor: pointer;
                    transition: all 0.3s ease;
                    display: inline-flex;
                    align-items: center;
                    gap: 0.5rem;
                }

                .upload-button.secondary {
                    background: var(--app-card);
                    border: 1px solid var(--app-border);
                }
                .upload-button:hover {
                    transform: translateY(-2px);
                    box-shadow: 0 4px 20px rgba(37, 99, 235, 0.3);
                }

                /* Preview Section */
                .preview-section {
                    margin-top: 1.5rem;
                    animation: slideUp 0.5s ease;
                }

                @keyframes slideUp {
                    from {
                        opacity: 0;
                        transform: translateY(20px);
                    }
                    to {
                        opacity: 1;
                        transform: translateY(0);
                    }
                }

                .preview-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    margin-bottom: 1rem;
                }

                .preview-header h3 {
                    color: var(--app-ink);
                    font-size: 0.9rem;
                    font-weight: 600;
                }

                .clear-button {
                    background: rgba(239, 68, 68, 0.2);
                    border: 1px solid rgba(239, 68, 68, 0.3);
                    color: var(--app-alert);
                    min-height: 44px;
                    padding: 0.4rem 0.8rem;
                    border-radius: 8px;
                    font-size: 0.75rem;
                    cursor: pointer;
                    transition: all 0.3s ease;
                    display: flex;
                    align-items: center;
                    gap: 0.4rem;
                }

                .clear-button:hover {
                    background: rgba(239, 68, 68, 0.3);
                    border-color: rgba(239, 68, 68, 0.5);
                }

                .preview-image {
                    background: rgba(0, 0, 0, 0.3);
                    border-radius: 12px;
                    padding: 1rem;
                    margin-bottom: 0.75rem;
                }

                .preview-image img {
                    max-width: 100%;
                    max-height: 250px;
                    object-fit: contain;
                    border-radius: 8px;
                }

                .file-info {
                    display: flex;
                    justify-content: space-between;
                    gap: 0.75rem;
                    font-size: 0.85rem;
                    color: var(--app-muted);
                }

                .file-name {
                    flex: 1;
                    min-width: 0;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }

                .file-size {
                    flex-shrink: 0;
                }

                /* Submit Button */
                .submit-section {
                    margin-top: 1.5rem;
                }

                .solve-button {
                    width: 100%;
                    background: linear-gradient(135deg, #047857, #065f46);
                    border: none;
                    padding: 1rem;
                    border-radius: 12px;
                    color: var(--app-ink);
                    font-size: 1rem;
                    font-weight: 600;
                    cursor: pointer;
                    transition: all 0.3s ease;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 0.5rem;
                    position: relative;
                    overflow: hidden;
                }

                .solve-button:hover:not(:disabled) {
                    transform: translateY(-2px);
                    box-shadow: 0 8px 30px rgba(16, 185, 129, 0.3);
                }

                .solve-button:disabled {
                    opacity: 0.6;
                    cursor: not-allowed;
                }

                .spin {
                    animation: spin 1s linear infinite;
                }

                @keyframes spin {
                    from { transform: rotate(0deg); }
                    to { transform: rotate(360deg); }
                }



                /* Tips Card */
                .tips-card {
                    background: var(--app-card);
                    backdrop-filter: blur(20px);
                    border: 1px solid var(--app-border);
                    border-radius: 24px;
                    padding: 1.5rem;
                }

                .tips-list {
                    list-style: none;
                    margin-top: 1rem;
                }

                .tips-list li {
                    display: flex;
                    align-items: center;
                    gap: 0.75rem;
                    padding: 0.75rem 0;
                    color: var(--app-muted);
                    font-size: 0.9rem;
                    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
                }

                .tips-list li:last-child {
                    border-bottom: none;
                }

                .tips-list li svg {
                    color: #10b981;
                    flex-shrink: 0;
                }

                /* Solution Section */
                .solution-section {
                    min-height: 500px;
                }

                .error-card {
                    background: rgba(239, 68, 68, 0.2);
                    border: 1px solid rgba(239, 68, 68, 0.3);
                    border-radius: 16px;
                    padding: 1rem;
                    display: flex;
                    gap: 1rem;
                    margin-bottom: 1rem;
                }

                .error-card svg {
                    color: var(--app-alert);
                    flex-shrink: 0;
                }

                .error-card h3 {
                    color: var(--app-alert);
                    font-size: 0.9rem;
                    font-weight: 600;
                    margin-bottom: 0.25rem;
                }

                .error-card p {
                    color: var(--app-alert);
                    font-size: 0.85rem;
                }

                .solution-card {
                    background: var(--app-card);
                    backdrop-filter: blur(20px);
                    border: 1px solid var(--app-border);
                    border-radius: 24px;
                    overflow: hidden;
                    animation: slideUp 0.5s ease;
                }

                .solution-header {
                    background: linear-gradient(135deg, rgba(245, 158, 11, 0.2), rgba(37, 99, 235, 0.2));
                    padding: 1.5rem;
                    display: flex;
                    gap: 1rem;
                    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
                }

                .solution-icon {
                    width: 48px;
                    height: 48px;
                    background: linear-gradient(135deg, #f59e0b, var(--app-blue));
                    border-radius: 12px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    color: var(--app-ink);
                }

                .solution-header h2 {
                    font-size: 1.3rem;
                    font-weight: 700;
                    color: var(--app-ink);
                    margin-bottom: 0.25rem;
                }

                .solution-header p {
                    font-size: 0.85rem;
                    color: var(--app-muted);
                }

                .solution-content {
                    padding: 1.5rem;
                }

                .solution-text {
                    color: var(--app-ink);
                    line-height: 1.8;
                    font-size: 0.95rem;
                    white-space: pre-wrap;
                    overflow-wrap: anywhere;
                    min-width: 0;
                }

                .solution-footer {
                    padding: 1.5rem;
                    border-top: 1px solid rgba(255, 255, 255, 0.1);
                    display: flex;
                    gap: 1rem;
                    justify-content: center;
                }

                .feedback-button {
                    min-height: 44px;
                    padding: 0.5rem 1rem;
                    border-radius: 8px;
                    font-size: 0.85rem;
                    font-weight: 500;
                    cursor: pointer;
                    transition: all 0.3s ease;
                    border: none;
                }



                .feedback-button.new {
                    background: rgba(37, 99, 235, 0.2);
                    color: var(--app-blue-text);
                    border: 1px solid rgba(147, 197, 253, 0.45);
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                }

                .feedback-button:hover {
                    transform: translateY(-2px);
                }

                /* Solution Placeholder */
                .solution-placeholder {
                    background: var(--app-card);
                    backdrop-filter: blur(20px);
                    border: 1px solid var(--app-border);
                    border-radius: 24px;
                    padding: 3rem;
                    text-align: center;
                }

                .placeholder-icon {
                    width: 80px;
                    height: 80px;
                    background: rgba(37, 99, 235, 0.1);
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    margin: 0 auto 1.5rem;
                    color: #2563EB;
                }

                .solution-placeholder h3 {
                    font-size: 1.3rem;
                    font-weight: 700;
                    color: var(--app-ink);
                    margin-bottom: 0.5rem;
                }

                .solution-placeholder p {
                    color: var(--app-muted);
                    margin-bottom: 1.5rem;
                }

                .placeholder-features {
                    display: flex;
                    justify-content: center;
                    gap: 1rem;
                    flex-wrap: wrap;
                }

                .placeholder-features span {
                    padding: 0.4rem 1rem;
                    background: var(--app-card);
                    border-radius: 50px;
                    font-size: 0.85rem;
                    color: var(--app-text);
                }

                @media (max-width: 640px) {
                    .upload-card, .tips-card { padding: 1.25rem; }
                    .upload-area { padding: 1.25rem; }
                    .solution-placeholder { padding: 1.5rem 1.25rem; }
                    .solution-header, .solution-content, .solution-footer { padding: 1.25rem; }
                    .solution-footer { flex-wrap: wrap; }
                    .solution-section { min-height: 0; }
                    .error-card { overflow-wrap: anywhere; }
                }
            `}</style>
        </>
    );
};

export default PhotoUploadSolver;