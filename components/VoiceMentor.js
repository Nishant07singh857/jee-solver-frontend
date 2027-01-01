import React, { useState, useEffect, useRef } from 'react';
import { Mic, MicOff, Loader, Sparkles, X } from 'lucide-react';
import { apiPost } from '../lib/apiAuth';
import { API_BASE_URL } from '../lib/config';
import { gsap } from 'gsap';
import { useUnlocks } from '../lib/useUnlocks';
import { apiErrorMessage } from '../lib/backendError';
import StepwiseExplanation from './StepwiseExplanation';


const VoiceMentor = () => {
    const [isOpen, setIsOpen] = useState(false);
    const [isListening, setIsListening] = useState(false);
    const [isSpeaking, setIsSpeaking] = useState(false);
    const [isProcessing, setIsProcessing] = useState(false);
    const [transcript, setTranscript] = useState('');
    // C3: bolne ka text alternative — type karke bhi poochh sakte
    // hain; voice transcript bhi yahin aata hai taaki bhejne se
    // pehle sudhara ja sake.
    const [typedQuestion, setTypedQuestion] = useState('');
    const [aiResponse, setAiResponse] = useState('');
    // P2: premium_rag unlock state server se — unlock na ho toh
    // feature band dikhta hai (asal context-size enforcement
    // mentor endpoint par server-side hai).
    const {
        itemState, isUnlocked,
        loading: unlockLoading, error: unlockError, refresh: refreshUnlocks,
    } = useUnlocks({ redirectOnAuthRequired: false });
    const premiumUnlocked = isUnlocked('premium_rag');
    const premiumAvailable = itemState('premium_rag')?.status === 'available';
    // "Coming soon" sirf server ke sach par (audit round 2).
    const premiumComingSoon = itemState('premium_rag')?.status === 'coming_soon';
    
    const recognitionRef = useRef(null);
    const synthRef = useRef(null);
    const orbRef = useRef(null);
    const containerRef = useRef(null);
    const finalTranscriptRef = useRef('');
    const fabRef = useRef(null);
    const headingRef = useRef(null);
    const textInputRef = useRef(null);

    useEffect(() => {
        // Initialize Speech Recognition
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (SpeechRecognition) {
            recognitionRef.current = new SpeechRecognition();
            recognitionRef.current.continuous = true; // Fix: Keep listening until user stops
            recognitionRef.current.interimResults = true;

            recognitionRef.current.onresult = (event) => {
                let interimTranscript = '';
                for (let i = event.resultIndex; i < event.results.length; ++i) {
                    const text = event.results[i][0].transcript;
                    if (event.results[i].isFinal) finalTranscriptRef.current += text;
                    else interimTranscript += text;
                }
                setTranscript(`${finalTranscriptRef.current}${interimTranscript}`.trim());
            };
            recognitionRef.current.onerror = (event) => {
                setIsListening(false);
                setAiResponse(event.error === 'not-allowed' || event.error === 'service-not-allowed'
                    ? 'Microphone permission was denied. Allow microphone access in your browser, or type your question below.'
                    : 'Voice recognition stopped. Try again, or type your question below.');
            };

            recognitionRef.current.onend = () => {
                // We handle stopping in toggleListening
                setIsListening(false);
            };
        }

        if ('speechSynthesis' in window) {
            synthRef.current = window.speechSynthesis;
        }
        const orbEl = orbRef.current;
        const containerEl = containerRef.current;
        return () => {
            if (recognitionRef.current) {
                recognitionRef.current.onresult = null;
                recognitionRef.current.onerror = null;
                recognitionRef.current.onend = null;
                try { recognitionRef.current.stop(); } catch { /* already stopped */ }
            }
            if (synthRef.current) synthRef.current.cancel();
            const gsapTargets = [orbEl, containerEl].filter(Boolean);
            if (gsapTargets.length > 0) gsap.killTweensOf(gsapTargets);
        };
    }, []);

    useEffect(() => {
        if (isListening || isSpeaking || isProcessing) {
            if (orbRef.current) gsap.to(orbRef.current, {
                scale: 1.1,
                boxShadow: isSpeaking ? '0 0 40px var(--app-blue), inset 0 0 20px #c084fc' : 
                          isListening ? '0 0 30px #2563EB, inset 0 0 15px #60a5fa' : 
                                        '0 0 20px #f59e0b, inset 0 0 10px #fbbf24',
                duration: 0.8,
                repeat: -1,
                yoyo: true,
                ease: "sine.inOut"
            });
        } else {
            if (orbRef.current) gsap.killTweensOf(orbRef.current);
            if (orbRef.current) gsap.to(orbRef.current, {
                scale: 1,
                boxShadow: '0 0 15px rgba(255,255,255,0.2), inset 0 0 5px rgba(255,255,255,0.1)',
                duration: 0.5
            });
        }
    }, [isListening, isSpeaking, isProcessing]);

    const toggleListening = () => {
        if (!recognitionRef.current) {
            // Inline message, browser alert nahi (baaki pages jaisa pattern).
            setAiResponse("Voice recognition is not available in this browser. Type your question below instead — that works everywhere.");
            return;
        }

        if (isListening) {
            recognitionRef.current.stop();
            setIsListening(false);
            // Transcript seedha bhejne ke bajaye editable box mein:
            // galat suna gaya shabd sudhar kar bhejo (C3).
            setTypedQuestion(transcript);
            setAiResponse(transcript
                ? 'Check your question below, edit it if needed, then tap Ask.'
                : 'I did not catch that. Type your question below, or tap the orb to try again.');
            setTimeout(() => textInputRef.current?.focus(), 50);
        } else {
            if (synthRef.current) synthRef.current.cancel();
            finalTranscriptRef.current = '';
            setTranscript('');
            setAiResponse('');
            setIsSpeaking(false);
            try {
                recognitionRef.current.start();
                setIsListening(true);
            } catch (e) {
                console.error(e);
                setAiResponse('Voice recognition could not start. Please try again.');
            }
        }
    };

    const processQuery = async (rawQuery) => {
        // Backend query limit 2000 chars hai; lambi transcript par
        // 422 ki jagah yahin cap karo (koi text input nahi hai).
        const query = String(rawQuery || '').trim().slice(0, 2000);
        if (!query) return;
        
        setIsProcessing(true);
        let mentorSucceeded = false;
        try {
            const response = await apiPost(`${API_BASE_URL}/mentor/ask`, { query });
            mentorSucceeded = typeof response.data.response === 'string'
                && Boolean(response.data.response.trim());
            const replyText = mentorSucceeded
                ? response.data.response
                : 'I could not generate a response. Please try again.';
            setAiResponse(replyText);
            
            // Speak
            if (synthRef.current) {
                const utterance = new SpeechSynthesisUtterance(replyText);
                
                const voices = synthRef.current.getVoices();
                // Prefer Indian voices for Hinglish
                const preferredVoice = voices.find(v => v.lang.includes('hi-IN') || v.lang.includes('en-IN') || v.name.includes('Google हिन्दी'));
                if (preferredVoice) utterance.voice = preferredVoice;
                
                utterance.rate = 1.0;
                utterance.pitch = 1.0;
                
                utterance.onstart = () => setIsSpeaking(true);
                utterance.onend = () => setIsSpeaking(false);
                utterance.onerror = () => setIsSpeaking(false);
                
                synthRef.current.speak(utterance);
            }
        } catch (error) {
            console.error("Mentor Error:", error);
            setAiResponse(apiErrorMessage(error, "Sorry, I'm having trouble connecting. Please try again."));
        } finally {
            setIsProcessing(false);
            // Save to AI Memory sirf asal success par (panel F6:
            // pehle finally mein tha, mentor fail ho tab bhi
            // memory mein topic jaata tha).
            if (mentorSucceeded && query.trim()) {
                apiPost(`${API_BASE_URL}/users/save-memory`, {
                    // Backend topic max 200 chars hai; poori lambi query
                    // bhejne par 422 se memory chup-chaap fail hoti thi.
                    topic: query.trim().slice(0, 200),
                    context: "Student asked the voice mentor about this topic"
                }, {}, { redirectOnAuthRequired: false }).catch(() => {}); // silent fail
            }
        }
    };

    // Panel band = mic band (F6: pehle sirf synth cancel hota
    // tha, recognition sunta rehta tha). Query process NAHI hoti.
    const stopListening = () => {
        if (recognitionRef.current) {
            try { recognitionRef.current.stop(); } catch { /* already stopped */ }
        }
        setIsListening(false);
    };

    const submitTypedQuestion = (e) => {
        e.preventDefault();
        const q = typedQuestion.trim();
        if (!q || isProcessing) return;
        setTranscript(q);
        processQuery(q);
    };

    const toggleMentor = () => {
        if (isOpen) {
            stopListening();
            if (synthRef.current) synthRef.current.cancel();
            setIsSpeaking(false);
            const closeMentor = () => {
                setIsOpen(false);
                // Band hone par focus wapas FAB par (G13).
                setTimeout(() => fabRef.current?.focus(), 30);
            };
            if (containerRef.current) {
                gsap.to(containerRef.current, { y: 20, opacity: 0, duration: 0.3, onComplete: closeMentor });
            } else {
                closeMentor();
            }
        } else {
            setIsOpen(true);
            setTimeout(() => {
                if (containerRef.current) gsap.fromTo(containerRef.current, { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, ease: "back.out(1.5)" });
                // Khulne par focus dialog ke andar (heading par).
                headingRef.current?.focus();
            }, 10);
        }
    };

    useEffect(() => {
        if (!isOpen) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') toggleMentor(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
        // toggleMentor har render naya banta hai; isOpen hi asal gate hai.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen]);

    return (
        <div style={{ position: 'fixed', bottom: '30px', right: '16px', zIndex: 1000, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '15px' }}>
            {isOpen && (
                <div ref={containerRef} role="dialog" aria-modal="false" aria-label="Voice mentor" style={{
                    background: 'var(--app-card)', 
                    backdropFilter: 'blur(12px)',
                    border: '1px solid var(--app-border)',
                    borderRadius: '20px',
                    padding: '20px',
                    width: 'min(320px, calc(100vw - 32px))',
                    boxShadow: '0 20px 40px rgba(0,0,0,0.4)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '15px'
                }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <Sparkles size={18} color="#c084fc" aria-hidden="true" />
                            <h3 ref={headingRef} tabIndex={-1} style={{ margin: 0, fontSize: '1.1rem', color: 'var(--app-ink)', fontWeight: 700 }}>Voice mentor</h3>
                        </div>
                        <button type="button" className="icon-tap-target" aria-label="Close voice mentor" onClick={toggleMentor} style={{ background: 'none', border: 'none', color: 'var(--app-muted)', cursor: 'pointer' }}>
                            <X size={20} />
                        </button>
                    </div>

                    <div style={{ fontSize: '0.8rem', color: premiumUnlocked ? 'var(--app-teal)' : 'var(--app-muted)' }}>
                        {unlockLoading ? (
                            <span role="status">Checking unlock state…</span>
                        ) : unlockError ? (
                            <span role="alert">
                                Your unlock state could not load, so we cannot tell whether Premium RAG is unlocked for you.{' '}
                                <button type="button" onClick={() => refreshUnlocks()}
                                    style={{ minHeight: 44, padding: '8px 14px', borderRadius: 999, border: '1px solid var(--app-border)', background: 'transparent', color: 'var(--app-blue-text)', fontWeight: 700, cursor: 'pointer' }}>
                                    Retry
                                </button>
                            </span>
                        ) : premiumUnlocked
                            ? 'Premium RAG unlocked — active only when the textbook index is deployed'
                            : premiumAvailable
                              ? 'Premium RAG search locked — unlock it in the Rewards Store'
                              : premiumComingSoon
                                ? 'Premium RAG search — coming soon'
                                : 'Premium RAG search — not available right now'}
                    </div>

                    <div style={{ 
                        height: '150px', 
                        display: 'flex', 
                        justifyContent: 'center', 
                        alignItems: 'center',
                        position: 'relative'
                    }}>
                        {/* JARVIS ORB */}
                        <button type="button" ref={orbRef} disabled={isProcessing} aria-busy={isProcessing} aria-label={isListening ? 'Stop listening and send question' : 'Start voice question'} aria-pressed={isListening} style={{
                            border: 'none',
                            width: '80px',
                            height: '80px',
                            borderRadius: '50%',
                            background: isSpeaking ? 'radial-gradient(circle at 30% 30%, #7e22ce, var(--app-blue), #581c87)' : 
                                       isListening ? 'radial-gradient(circle at 30% 30%, #2563EB, #1d4ed8, #1e3a8a)' : 
                                       isProcessing ? 'radial-gradient(circle at 30% 30%, #b45309, #92400e, #78350f)' : 
                                                      'radial-gradient(circle at 30% 30%, #64748b, #475569, #1e293b)',
                            display: 'flex',
                            justifyContent: 'center',
                            alignItems: 'center',
                            cursor: 'pointer',
                            transition: 'background 0.5s ease',
                        }} onClick={toggleListening}>
                            {isProcessing ? <Loader className="spin" size={30} color="white" /> :
                             isListening ? <Mic size={30} color="white" /> :
                             <MicOff size={30} color="white" />}
                        </button>
                    </div>

                    <div role="status" aria-live="polite" style={{
                        minHeight: '80px',
                        maxHeight: 'min(42vh, 320px)',
                        overflowY: 'auto', 
                        background: 'var(--app-card-2)', 
                        borderRadius: '12px', 
                        padding: '12px',
                        fontSize: '0.9rem',
                        color: 'var(--app-ink)'
                    }}>
                        {isListening ? (
                            <p style={{ fontStyle: 'italic', color: 'var(--app-blue-text)' }}>{transcript || "Listening..."}</p>
                        ) : isProcessing ? (
                            <p style={{ fontStyle: 'italic', color: 'var(--app-amber-text)' }}>Analyzing your query...</p>
                        ) : aiResponse ? (
                            <StepwiseExplanation text={aiResponse} />
                        ) : (
                            <p style={{ color: 'var(--app-muted)' }}>Tap the orb and ask a question like &quot;Explain rotational mechanics&quot;, or type it below. Either way works.</p>
                        )}
                    </div>

                    <form onSubmit={submitTypedQuestion}>
                        <label htmlFor="voice-mentor-question" style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: 'var(--app-ink)', marginBottom: 6 }}>
                            Type your question
                        </label>
                        <div style={{ display: 'flex', gap: 8 }}>
                            <input
                                id="voice-mentor-question"
                                ref={textInputRef}
                                type="text"
                                value={typedQuestion}
                                onChange={(e) => setTypedQuestion(e.target.value)}
                                maxLength={2000}
                                autoComplete="off"
                                placeholder="Explain rotational mechanics"
                                aria-describedby="voice-mentor-question-help"
                                style={{
                                    flex: 1, minWidth: 0, minHeight: 44,
                                    borderRadius: 10, padding: '10px 12px',
                                    border: '1px solid var(--app-border)',
                                    background: 'var(--app-card-2)', color: 'var(--app-ink)',
                                    fontSize: '1rem',
                                }}
                            />
                            <button
                                type="submit"
                                disabled={!typedQuestion.trim() || isProcessing}
                                aria-busy={isProcessing}
                                style={{
                                    minHeight: 44, padding: '10px 16px',
                                    borderRadius: 10, border: 'none',
                                    background: 'var(--app-blue)', color: '#fff',
                                    fontWeight: 700,
                                    cursor: !typedQuestion.trim() || isProcessing ? 'not-allowed' : 'pointer',
                                    opacity: !typedQuestion.trim() || isProcessing ? 0.55 : 1,
                                }}
                            >
                                {isProcessing ? 'Asking…' : 'Ask'}
                            </button>
                        </div>
                        <p id="voice-mentor-question-help" style={{ margin: '6px 0 0', fontSize: '0.8rem', color: 'var(--app-muted)' }}>
                            No microphone needed. Voice transcripts land here too, so you can fix them before sending.
                        </p>
                    </form>
                </div>
            )}

            {!isOpen && (
                <button type="button"
                    ref={fabRef}
                    aria-label="Open voice mentor"
                    aria-expanded={isOpen}
                    onClick={toggleMentor}
                    style={{
                        width: '60px',
                        height: '60px',
                        borderRadius: '50%',
                        background: 'linear-gradient(135deg, #9333ea, var(--app-blue))',
                        border: 'none',
                        color: 'white',
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                        boxShadow: '0 10px 25px rgba(37, 99, 235, 0.4)',
                        cursor: 'pointer',
                        transition: 'transform 0.2s',
                    }}
                    onMouseOver={e => e.currentTarget.style.transform = 'scale(1.1)'}
                    onMouseOut={e => e.currentTarget.style.transform = 'scale(1)'}
                >
                    <Mic size={24} />
                </button>
            )}
        </div>
    );
};

export default VoiceMentor;
