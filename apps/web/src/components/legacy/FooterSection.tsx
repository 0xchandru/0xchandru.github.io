'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import type { PublicSocialLink } from '@/lib/public-data';

interface FooterSectionProps {
  tagline: string;
  hasExperience: boolean;
  hasCertifications?: boolean;
  socialLinks: PublicSocialLink[];
}

export function FooterSection({
  tagline,
  hasExperience,
  hasCertifications = true,
  socialLinks,
}: FooterSectionProps) {
  const [bounce, setBounce] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 50;
      setBounce(atBottom);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <footer className="footer">
      <div className="footer-container">
        <div className="footer-brand">
          <h2 className="footer-logo">
            <span className="purple-text">0xchandru</span>
          </h2>
          <p className="footer-tagline">{tagline}</p>
        </div>

        <ul className="footer-nav-links">
          <li>
            <Link href="/#home">Home</Link>
          </li>
          <li>
            <Link href="/#about">About</Link>
          </li>
          {hasExperience ? (
            <li>
              <Link href="/#experience">Experience</Link>
            </li>
          ) : null}
          <li>
            <Link href="/#projects">Projects</Link>
          </li>
          <li>
            <Link href="/#skills">Skills</Link>
          </li>
          {hasCertifications ? (
            <li>
              <Link href="/#certifications">Certifications</Link>
            </li>
          ) : null}
          <li>
            <Link href="/#profiles">Profiles</Link>
          </li>
          <li>
            <Link href="/#contact">Contact</Link>
          </li>
        </ul>

        <div className="footer-socials">
          {socialLinks.map((social) => {
            const isBuiltinBrand = [
              'github',
              'tryhackme',
              'linkedin',
              'x',
              'youtube',
              'instagram',
              'discord',
              'telegram',
              'whatsapp',
              'gitlab',
              'facebook',
              'threads',
            ].includes(social.provider);
            return (
              <a
                key={social.provider}
                href={social.url}
                target="_blank"
                rel="me noopener noreferrer"
                className={`social-link ${social.provider}`}
                aria-label={social.label}
              >
                {!isBuiltinBrand && social.iconUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element -- Custom admin-uploaded/Lucide icon URL */
                  <img
                    src={social.iconUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    style={{ width: '18px', height: '18px', objectFit: 'contain' }}
                  />
                ) : (
                  <i
                    className={
                      social.provider === 'tryhackme'
                        ? 'fa-solid fa-shield-halved'
                        : social.provider === 'x'
                          ? 'fa-brands fa-x-twitter'
                          : `fa-brands fa-${social.provider}`
                    }
                    aria-hidden="true"
                  />
                )}
              </a>
            );
          })}
          <a
            href={`mailto:${CANONICAL_IDENTITY.email}`}
            className="social-link email"
            aria-label="Email"
          >
            <i className="fa-solid fa-envelope" aria-hidden="true" />
          </a>
        </div>

        <div className="footer-legal-links">
          <Link href="/projects">Projects Archive</Link>
          <Link href="/privacy">Privacy Policy</Link>
          <Link href="/accessibility">Accessibility</Link>
          <a href="/llms.txt">llms.txt</a>
        </div>
      </div>

      <div className="footer-bottom">
        <p>
          &copy; 2026 {CANONICAL_IDENTITY.name} ({CANONICAL_IDENTITY.handle}). All rights reserved.
        </p>
        <button
          id="backToTop"
          type="button"
          className={`back-to-top${bounce ? ' bounce' : ''}`}
          aria-label="Back to Top"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <i className="fa-solid fa-arrow-up" aria-hidden="true" />
        </button>
      </div>
    </footer>
  );
}
