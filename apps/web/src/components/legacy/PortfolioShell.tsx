'use client';

import { useState } from 'react';
import type { PortfolioBootstrapData } from '@/lib/public-data';
import { MotionOrchestrator } from '../motion/MotionOrchestrator';
import { AnalyticsTracker } from '../analytics/AnalyticsTracker';
import { AboutSection } from './AboutSection';
import { AnnouncementBanner } from './AnnouncementBanner';
import { BootPreloader } from './BootPreloader';
import { CertificationsSection } from './CertificationsSection';
import { ContactSection } from './ContactSection';
import { ExperienceSection } from './ExperienceSection';
import { FloatingNav } from './FloatingNav';
import { FooterSection } from './FooterSection';
import { HeroSection } from './HeroSection';
import { ProfilesSection } from './ProfilesSection';
import { ProjectsSection } from './ProjectsSection';
import { ResumeModal } from './ResumeModal';
import { ScrollProgressAndCursor } from './ScrollProgressAndCursor';
import { SkillsSection } from './SkillsSection';
import { StarfieldCanvas } from './StarfieldCanvas';

interface PortfolioShellProps {
  data: PortfolioBootstrapData;
}

export function PortfolioShell({ data }: PortfolioShellProps) {
  const [resumeOpen, setResumeOpen] = useState(false);
  const hasExperience = data.experiences.length > 0;
  const hasCertifications = data.certifications.length > 0;

  return (
    <>
      <ScrollProgressAndCursor />
      <AnalyticsTracker />
      <AnnouncementBanner announcement={data.siteSettings.announcement} />
      <FloatingNav hasExperience={hasExperience} hasCertifications={hasCertifications} />
      <BootPreloader />
      <StarfieldCanvas />
      <MotionOrchestrator />

      <HeroSection
        fullName={data.profile.fullName}
        handle={data.profile.handle}
        primaryRole={data.profile.primaryRole}
        tagline={data.profile.tagline}
        availability={data.siteSettings.availability}
        resumeUrl={data.siteSettings.resume.url}
        onOpenResume={() => setResumeOpen(true)}
      />

      <AboutSection heroSummary={data.profile.heroSummary} education={data.education} />

      <br />

      <ExperienceSection experiences={data.experiences} />

      {hasExperience ? <br /> : null}

      <ProjectsSection projects={data.projects} />

      <br />

      <SkillsSection skillGroups={data.skillGroups} />

      <CertificationsSection certifications={data.certifications} />

      {hasCertifications ? <br /> : null}

      <ProfilesSection
        fullName={data.profile.fullName}
        handle={data.profile.handle}
        socialLinks={data.siteSettings.socialLinks}
      />

      <br />

      <ContactSection />

      <br />

      <FooterSection
        tagline={data.profile.alternativeTagline}
        hasExperience={hasExperience}
        hasCertifications={hasCertifications}
        socialLinks={data.siteSettings.socialLinks}
      />

      <ResumeModal
        open={resumeOpen}
        resumeUrl={data.siteSettings.resume.url}
        onClose={() => setResumeOpen(false)}
      />
    </>
  );
}
