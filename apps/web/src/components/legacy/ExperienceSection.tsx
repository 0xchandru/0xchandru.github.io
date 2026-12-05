'use client';

import { useEffect, useRef } from 'react';
import type { PublicExperience } from '@/lib/public-data';

interface ExperienceSectionProps {
  experiences: PublicExperience[];
}

export function ExperienceSection({ experiences }: ExperienceSectionProps) {
  const timelineRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timelineSection = timelineRef.current;
    if (!timelineSection) return;

    const timelineProgress = timelineSection.querySelector<HTMLDivElement>('.timeline-progress');
    const timelineDots = timelineSection.querySelectorAll<HTMLDivElement>('.timeline-dot');
    if (!timelineProgress) return;

    let targetProgress = 0;
    let currentProgress = 0;
    let isRunning = false;
    let rafId = 0;

    const applyProgress = (pct: number) => {
      timelineProgress.style.height = `${pct.toFixed(2)}%`;
      const progressPx = (pct / 100) * timelineSection.offsetHeight;
      timelineDots.forEach((dot) => {
        const dotCenter = dot.offsetTop + dot.offsetHeight / 2;
        if (progressPx >= dotCenter) {
          dot.classList.add('active');
        } else {
          dot.classList.remove('active');
        }
      });
    };

    const renderSmoothTimeline = () => {
      const diff = targetProgress - currentProgress;
      if (Math.abs(diff) > 0.05) {
        currentProgress += diff * 0.12;
        applyProgress(currentProgress);
        rafId = requestAnimationFrame(renderSmoothTimeline);
      } else {
        currentProgress = targetProgress;
        applyProgress(currentProgress);
        isRunning = false;
      }
    };

    const calculateTarget = () => {
      const rect = timelineSection.getBoundingClientRect();
      const startOffset = window.innerHeight * 0.55;
      const scrollDistance = startOffset - rect.top;
      const pct = rect.height > 0 ? (scrollDistance / rect.height) * 100 : 0;
      targetProgress = Math.max(0, Math.min(100, pct));

      if (!isRunning) {
        isRunning = true;
        rafId = requestAnimationFrame(renderSmoothTimeline);
      }
    };

    window.addEventListener('scroll', calculateTarget, { passive: true });
    window.addEventListener('resize', calculateTarget, { passive: true });
    calculateTarget();

    return () => {
      window.removeEventListener('scroll', calculateTarget);
      window.removeEventListener('resize', calculateTarget);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [experiences.length]);

  // Experience starts empty unless verified records exist.
  if (experiences.length === 0) {
    return null;
  }

  return (
    <section className="projects-section" id="experience">
      <h2 className="section-title">
        Work Experience - <span className="purple-text">Professional Journey!</span>
      </h2>
      <br />
      <div className="timeline" ref={timelineRef}>
        <div className="timeline-line">
          <div className="timeline-progress" />
        </div>

        {experiences.map((exp, idx) => {
          const side = idx % 2 === 0 ? 'left' : 'right';
          const num = String(idx + 1).padStart(2, '0');
          return (
            <div className={`timeline-item ${side}`} key={exp.id}>
              <div className="timeline-number">{num}</div>
              <div className="timeline-content">
                <div className="project-tag">{exp.employer}</div>
                <h3>{exp.role}</h3>
                <p style={{ textAlign: 'left', padding: '10px 0' }}>
                  {exp.highlights.length > 0
                    ? exp.highlights.map((bullet, bIdx) => (
                        <span key={bIdx}>
                          • {bullet}
                          {bIdx < exp.highlights.length - 1 ? (
                            <>
                              <br />
                              <br />
                            </>
                          ) : null}
                        </span>
                      ))
                    : exp.summary}
                </p>
              </div>
              <div className="timeline-date">
                {exp.startDate} – {exp.isCurrent ? 'PRESENT' : (exp.endDate ?? '')}
              </div>
              <div className="timeline-dot" />
            </div>
          );
        })}
      </div>
    </section>
  );
}
