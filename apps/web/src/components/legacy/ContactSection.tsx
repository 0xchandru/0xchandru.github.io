'use client';

import { useEffect, useRef, useState } from 'react';

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      theme?: 'light' | 'dark' | 'auto';
      callback?: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
    },
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const TURNSTILE_SITE_KEY = (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '').trim();

const PURPOSE_OPTIONS = [
  'Full-time / Internship Opportunity',
  'Project Collaboration / Freelance',
  'Technical Advisory / Mentorship',
  'Networking / Discussion',
  'Other Inquiries',
];

const TYPEWRITER_CASES = [
  {
    name: 'Priya Nair',
    email: 'priya.nair@techstudio.dev',
    purpose: 'Full-time / Internship Opportunity',
    message:
      'Hi Chandraprakash, we reviewed your full-stack work and would love to discuss a software engineering role.',
  },
  {
    name: 'Arjun Mehta',
    email: 'arjun@productlabs.io',
    purpose: 'Project Collaboration / Freelance',
    message:
      'Hey Chandru, we are building a Next.js + FastAPI platform and looking for a security-conscious full-stack developer.',
  },
  {
    name: 'Jordan Chen',
    email: 'jordan.chen@cloudscale.dev',
    purpose: 'Networking / Discussion',
    message:
      'Hi 0xchandru, enjoyed exploring your engineering architecture and security-first API design.',
  },
];

export function ContactSection() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [purpose, setPurpose] = useState('');
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);

  const [placeholders, setPlaceholders] = useState({
    name: '',
    email: '',
    purpose: '\u00A0',
    message: '',
  });
  const [isInteracting, setIsInteracting] = useState(false);

  const [submitState, setSubmitState] = useState<'idle' | 'sending' | 'success' | 'error'>('idle');
  const [statusMessage, setStatusMessage] = useState('');

  const hasUserInput =
    name.trim().length > 0 ||
    email.trim().length > 0 ||
    message.trim().length > 0 ||
    purpose.length > 0 ||
    isInteracting;

  // Synchronous typewriter placeholder animation matching legacy script.js
  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion || hasUserInput) {
      return;
    }

    const section = sectionRef.current;
    if (!section) return;

    let caseIndex = 0;
    let progress = 0;
    let phase: 'typing' | 'holding' | 'deleting' | 'paused' = 'paused';
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const TYPE_DURATION = 1800;
    const DELETE_DURATION = 750;
    const HOLD_TIME = 2600;
    const PAUSE_BETWEEN = 250;
    const TICK = 30;

    const renderSlice = (p: number) => {
      const c = TYPEWRITER_CASES[caseIndex]!;
      const clamped = Math.max(0, Math.min(1, p));
      setPlaceholders({
        name: c.name.substring(0, Math.ceil(c.name.length * clamped)),
        email: c.email.substring(0, Math.ceil(c.email.length * clamped)),
        purpose: c.purpose.substring(0, Math.ceil(c.purpose.length * clamped)) || '\u00A0',
        message: c.message.substring(0, Math.ceil(c.message.length * clamped)),
      });
    };

    const tickDeleting = () => {
      if (cancelled || phase !== 'deleting') return;
      progress -= TICK / DELETE_DURATION;
      if (progress <= 0) {
        progress = 0;
        renderSlice(0);
        caseIndex = (caseIndex + 1) % TYPEWRITER_CASES.length;
        phase = 'typing';
        timerId = setTimeout(tickTyping, PAUSE_BETWEEN);
        return;
      }
      renderSlice(progress);
      timerId = setTimeout(tickDeleting, TICK);
    };

    const tickTyping = () => {
      if (cancelled || phase !== 'typing') return;
      progress += TICK / TYPE_DURATION;
      if (progress >= 1) {
        progress = 1;
        renderSlice(1);
        phase = 'holding';
        timerId = setTimeout(() => {
          if (cancelled) return;
          phase = 'deleting';
          tickDeleting();
        }, HOLD_TIME);
        return;
      }
      renderSlice(progress);
      timerId = setTimeout(tickTyping, TICK);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            if (phase === 'paused') {
              phase = 'typing';
              progress = 0;
              timerId = setTimeout(tickTyping, 300);
            }
          } else {
            phase = 'paused';
            if (timerId) clearTimeout(timerId);
          }
        });
      },
      { threshold: 0.2 },
    );

    observer.observe(section);

    return () => {
      cancelled = true;
      observer.disconnect();
      if (timerId) clearTimeout(timerId);
    };
  }, [hasUserInput]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
        setFocusedIndex(-1);
      }
    };
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return;

    const mountWidget = () => {
      const container = turnstileContainerRef.current;
      if (!container || !window.turnstile || turnstileWidgetIdRef.current) return;
      turnstileWidgetIdRef.current = window.turnstile.render(container, {
        sitekey: TURNSTILE_SITE_KEY,
        theme: 'dark',
        callback: (token: string) => setTurnstileToken(token),
        'expired-callback': () => setTurnstileToken(''),
        'error-callback': () => setTurnstileToken(''),
      });
    };

    if (window.turnstile) {
      mountWidget();
    } else {
      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]',
      );
      if (existingScript) {
        existingScript.addEventListener('load', mountWidget, { once: true });
      } else {
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.onload = mountWidget;
        document.head.appendChild(script);
      }
    }

    return () => {
      if (turnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.remove(turnstileWidgetIdRef.current);
        turnstileWidgetIdRef.current = null;
      }
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitState === 'sending') return;

    const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL || '').replace(/\/+$/, '');
    if (!apiBase) {
      setSubmitState('error');
      setStatusMessage(
        'Contact service URL is not configured yet. Reach out directly at chandraprakash.codes@gmail.com.',
      );
      return;
    }

    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      setSubmitState('error');
      setStatusMessage('Please complete the verification challenge before sending.');
      return;
    }

    setSubmitState('sending');
    setStatusMessage('');

    try {
      const response = await fetch(`${apiBase}/v1/public/contact`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          name,
          email,
          purpose: purpose || 'General Inquiry',
          message,
          sourcePage: '/',
          ...(turnstileToken ? { turnstileToken } : {}),
          _gotcha: honeypot,
        }),
      });

      const json = (await response.json().catch(() => ({}))) as {
        data?: { message?: string };
        detail?: string;
        title?: string;
      };

      if (response.ok) {
        setSubmitState('success');
        setStatusMessage(
          json.data?.message || 'Thank you! Your message has been sent successfully.',
        );
        setName('');
        setEmail('');
        setPurpose('');
        setMessage('');
        setHoneypot('');
        setIsInteracting(false);
      } else {
        setSubmitState('error');
        setStatusMessage(json.detail || json.title || 'Error sending message. Please retry.');
      }
    } catch {
      setSubmitState('error');
      setStatusMessage('Network error. Please check your connection and try again.');
    } finally {
      if (TURNSTILE_SITE_KEY && window.turnstile && turnstileWidgetIdRef.current) {
        window.turnstile.reset(turnstileWidgetIdRef.current);
        setTurnstileToken('');
      }
      setTimeout(() => {
        setSubmitState((prev) => (prev === 'sending' ? prev : 'idle'));
      }, 4000);
    }
  };

  return (
    <section className="contact-section" id="contact" ref={sectionRef}>
      <div className="contact-container">
        <h2 className="section-title">
          Get In Touch - <span className="purple-text">Ask Me Anything!</span>
        </h2>
        <h4 className="contact-note">
          Ready to collaborate or have a project in mind?
          <br />
          I&apos;m always open to meaningful engineering conversations.
        </h4>
        <div className="contact-card">
          <form id="contactForm" className="contact-form" ref={formRef} onSubmit={handleSubmit}>
            <div className="form-honeypot" style={{ display: 'none' }} aria-hidden="true">
              <input
                type="text"
                name="_gotcha"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </div>

            <div className="form-group">
              <input
                type="text"
                id="name"
                name="name"
                required
                placeholder={isInteracting ? '' : placeholders.name}
                autoComplete="name"
                maxLength={100}
                value={name}
                onFocus={() => setIsInteracting(true)}
                onBlur={() => setIsInteracting(false)}
                onChange={(e) => setName(e.target.value)}
              />
              <label htmlFor="name">Name</label>
              <i className="fa-solid fa-user input-icon" aria-hidden="true" />
            </div>

            <div className="form-group">
              <input
                type="email"
                id="email"
                name="email"
                required
                placeholder={isInteracting ? '' : placeholders.email}
                autoComplete="email"
                maxLength={160}
                value={email}
                onFocus={() => setIsInteracting(true)}
                onBlur={() => setIsInteracting(false)}
                onChange={(e) => setEmail(e.target.value)}
              />
              <label htmlFor="email">Email</label>
              <i className="fa-solid fa-envelope input-icon" aria-hidden="true" />
            </div>

            <div
              className={`form-group form-group-select${dropdownOpen ? ' open' : ''}${purpose ? ' has-value' : ''}`}
            >
              <select
                id="purpose"
                name="purpose"
                required
                className="native-select-hidden"
                tabIndex={-1}
                aria-hidden="true"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
              >
                <option value="" disabled hidden>
                  Select the primary reason for reaching out...
                </option>
                {PURPOSE_OPTIONS.map((opt) => (
                  <option value={opt} key={opt}>
                    {opt}
                  </option>
                ))}
              </select>

              <div
                ref={dropdownRef}
                className={`custom-select-wrapper${dropdownOpen ? ' open' : ''}${purpose ? ' has-value' : ''}`}
                id="customPurposeDropdown"
                role="combobox"
                aria-controls="purposeListbox"
                aria-haspopup="listbox"
                aria-expanded={dropdownOpen}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (dropdownOpen && focusedIndex >= 0) {
                      setPurpose(PURPOSE_OPTIONS[focusedIndex]!);
                      setDropdownOpen(false);
                    } else {
                      setDropdownOpen((prev) => !prev);
                    }
                  } else if (e.key === 'Escape') {
                    setDropdownOpen(false);
                  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    if (!dropdownOpen) {
                      setDropdownOpen(true);
                      setFocusedIndex(0);
                      return;
                    }
                    setFocusedIndex((idx) =>
                      e.key === 'ArrowDown'
                        ? (idx + 1) % PURPOSE_OPTIONS.length
                        : (idx - 1 + PURPOSE_OPTIONS.length) % PURPOSE_OPTIONS.length,
                    );
                  }
                }}
              >
                <div
                  className="custom-select-trigger"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDropdownOpen((prev) => !prev);
                  }}
                >
                  <span className={`custom-select-text${purpose ? '' : ' placeholder'}`}>
                    {purpose || placeholders.purpose}
                  </span>
                  <i className="fa-solid fa-chevron-down custom-select-arrow" aria-hidden="true" />
                </div>

                <ul className="custom-select-options" id="purposeListbox" role="listbox">
                  {PURPOSE_OPTIONS.map((opt, idx) => (
                    <li
                      key={opt}
                      className={`custom-select-option${purpose === opt ? ' selected' : ''}${focusedIndex === idx ? ' focused' : ''}`}
                      role="option"
                      aria-selected={purpose === opt}
                      data-value={opt}
                      onClick={(e) => {
                        e.stopPropagation();
                        setPurpose(opt);
                        setDropdownOpen(false);
                      }}
                    >
                      <span className="option-indicator" />
                      <span className="option-text">{opt}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <label htmlFor="purpose">Purpose</label>
            </div>

            <div className="form-group">
              <textarea
                id="message"
                name="message"
                rows={4}
                required
                placeholder={isInteracting ? '' : placeholders.message}
                maxLength={3000}
                value={message}
                onFocus={() => setIsInteracting(true)}
                onBlur={() => setIsInteracting(false)}
                onChange={(e) => setMessage(e.target.value)}
              />
              <label htmlFor="message">Message</label>
              <i className="fa-solid fa-comment input-icon" aria-hidden="true" />
            </div>

            {TURNSTILE_SITE_KEY ? (
              <div
                ref={turnstileContainerRef}
                className="turnstile-widget-slot"
                style={{ margin: '0.5rem 0', minHeight: '65px' }}
              />
            ) : null}

            <div
              id="formStatus"
              className={`form-status${submitState === 'success' ? ' success' : submitState === 'error' ? ' error' : ''}`}
              role="status"
              aria-live="polite"
            >
              {statusMessage}
            </div>

            <button
              type="submit"
              className="btn-resume btn-submit"
              disabled={submitState === 'sending'}
            >
              {submitState === 'sending' ? (
                <>
                  <span>Sending...</span>
                  <i className="fa-solid fa-spinner fa-spin" aria-hidden="true" />
                </>
              ) : submitState === 'success' ? (
                <>
                  <span>Message Delivered!</span>
                  <i className="fa-solid fa-check" aria-hidden="true" />
                </>
              ) : submitState === 'error' ? (
                <>
                  <span>Error, Please Retry!</span>
                  <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
                </>
              ) : (
                <>
                  <span>Send Message</span>
                  <i className="fa-solid fa-paper-plane" aria-hidden="true" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
