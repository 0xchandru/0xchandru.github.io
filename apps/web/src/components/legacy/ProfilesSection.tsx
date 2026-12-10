'use client';

import { useState } from 'react';
import type { PublicSocialLink } from '@/lib/public-data';

interface ProfilesSectionProps {
  fullName: string;
  handle: string;
  socialLinks: PublicSocialLink[];
}

function getProviderIcon(provider: string, iconUrl?: string) {
  switch (provider) {
    case 'github':
      return <i className="fa-brands fa-github" style={{ color: '#fff' }} aria-hidden="true" />;
    case 'tryhackme':
      return (
        <i className="fa-solid fa-shield-halved" style={{ color: '#a855f7' }} aria-hidden="true" />
      );
    case 'linkedin':
      return (
        <i className="fa-brands fa-linkedin" style={{ color: '#0077b5' }} aria-hidden="true" />
      );
    case 'x':
      return <i className="fa-brands fa-x-twitter" style={{ color: '#fff' }} aria-hidden="true" />;
    case 'youtube':
      return <i className="fa-brands fa-youtube" style={{ color: '#ef4444' }} aria-hidden="true" />;
    case 'instagram':
      return (
        <i className="fa-brands fa-instagram" style={{ color: '#ec4899' }} aria-hidden="true" />
      );
    case 'discord':
      return <i className="fa-brands fa-discord" style={{ color: '#818cf8' }} aria-hidden="true" />;
    case 'telegram':
      return (
        <i className="fa-brands fa-telegram" style={{ color: '#38bdf8' }} aria-hidden="true" />
      );
    case 'whatsapp':
      return (
        <i className="fa-brands fa-whatsapp" style={{ color: '#22c55e' }} aria-hidden="true" />
      );
    case 'gitlab':
      return <i className="fa-brands fa-gitlab" style={{ color: '#fc6d26' }} aria-hidden="true" />;
    case 'facebook':
      return (
        <i className="fa-brands fa-facebook" style={{ color: '#1877f2' }} aria-hidden="true" />
      );
    case 'threads':
      return <i className="fa-brands fa-threads" style={{ color: '#fff' }} aria-hidden="true" />;
    default:
      if (iconUrl) {
        return (
          /* eslint-disable-next-line @next/next/no-img-element -- Custom admin-uploaded/Lucide icon URL */
          <img
            src={iconUrl}
            alt=""
            loading="lazy"
            decoding="async"
            style={{ width: '28px', height: '28px', objectFit: 'contain' }}
          />
        );
      }
      return <i className="fa-solid fa-globe" style={{ color: '#a855f7' }} aria-hidden="true" />;
  }
}

export function ProfilesSection({ fullName, handle, socialLinks }: ProfilesSectionProps) {
  const [imageMissing, setImageMissing] = useState(false);

  return (
    <section className="profiles-section" id="profiles">
      <h2 className="section-title">
        Web Presence - <span className="purple-text">Dev Network!</span>
      </h2>

      <div className="profile-header">
        <div className="profile-img-main">
          {imageMissing ? (
            <div
              role="img"
              aria-label={`Chandraprakash (${fullName} / ${handle}) avatar monogram`}
              style={{
                width: '100%',
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '50%',
                background: 'radial-gradient(circle at 30% 30%, #7e22ce, #1e1b4b)',
                color: '#ffffff',
                fontSize: '2.5rem',
                fontWeight: 800,
                letterSpacing: '0.04em',
              }}
            >
              {fullName.slice(0, 1).toUpperCase()}
            </div>
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element -- Preserves exact legacy circular crop */
            <img
              src="/images/profile.webp"
              alt={`Chandraprakash (${fullName} / ${handle} / Chandru) — Full-Stack Developer`}
              width={800}
              height={800}
              loading="lazy"
              decoding="async"
              onError={() => setImageMissing(true)}
            />
          )}
        </div>
        <div className="profile-text">
          <p className="purple-text">@{handle}</p>
        </div>
      </div>

      <div className="profiles-grid">
        {socialLinks.map((social) => (
          <a
            key={social.provider}
            href={social.url}
            target="_blank"
            rel="me noopener noreferrer"
            className="profile-card"
          >
            <div className="profile-icon">{getProviderIcon(social.provider, social.iconUrl)}</div>
            <div className="profile-info">
              <h3>{social.label}</h3>
              <p>Explore</p>
            </div>
          </a>
        ))}
      </div>

      <br />
      <p className="profile-note">
        You can explore further by clicking on any of the verified profile cards above!
      </p>
    </section>
  );
}
