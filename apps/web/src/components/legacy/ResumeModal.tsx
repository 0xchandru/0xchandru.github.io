'use client';

import { useEffect, useRef } from 'react';

interface ResumeModalProps {
  open: boolean;
  resumeUrl: string | null;
  onClose: () => void;
}

export function ResumeModal({ open, resumeUrl, onClose }: ResumeModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) {
      document.body.style.overflow = '';
      return;
    }

    document.body.style.overflow = 'hidden';
    closeBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!resumeUrl) return null;

  return (
    <div
      id="resumeModal"
      className={`resume-modal${open ? ' show' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="resumeModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="resume-modal-content glass-card">
        <button
          ref={closeBtnRef}
          type="button"
          className="close-modal"
          id="closeResumeBtn"
          aria-label="Close resume modal"
          onClick={onClose}
        >
          <i className="fa-solid fa-xmark" aria-hidden="true" />
        </button>
        <h2 id="resumeModalTitle" style={{ marginBottom: '20px' }}>
          My Resume - <span className="purple-text">On Paper!</span>
        </h2>
        <div className="resume-iframe-container">
          <iframe
            src={resumeUrl}
            title="Chandraprakash C Resume"
            width="100%"
            height="100%"
            style={{ border: 'none' }}
          />
        </div>
        <div
          className="resume-modal-actions"
          style={{
            marginTop: '18px',
            display: 'flex',
            justifyContent: 'center',
            gap: '15px',
            flexWrap: 'wrap',
          }}
        >
          <a
            href={resumeUrl}
            target="_blank"
            rel="noopener noreferrer"
            download
            className="btn-resume"
          >
            <i className="fa-solid fa-download" aria-hidden="true" /> Download PDF
          </a>
          <a href={resumeUrl} target="_blank" rel="noopener noreferrer" className="btn-resume">
            <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" /> Open in New
            Tab
          </a>
        </div>
      </div>
    </div>
  );
}
