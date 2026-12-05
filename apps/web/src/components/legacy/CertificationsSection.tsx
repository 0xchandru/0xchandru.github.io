import type { PublicCertification } from '@/lib/public-data';

interface CertificationsSectionProps {
  certifications: PublicCertification[];
}

const CLASSIFICATION_LABEL: Record<PublicCertification['classification'], string> = {
  certification: 'Professional Certificate',
  course: 'Course Credential',
  learning_path: 'Learning Path',
  workshop: 'Workshop',
  other: 'Credential',
};

export function CertificationsSection({ certifications }: CertificationsSectionProps) {
  return (
    <section className="certifications-section" id="certifications">
      <h2 className="section-title">
        Certifications - <span className="purple-text">Learning Milestones!</span>
      </h2>

      <div className="cert-grid">
        {certifications.map((cert) => (
          <div className="cert-item" key={cert.id}>
            <div className="cert-info" style={{ justifyContent: 'flex-start', padding: '26px' }}>
              <span className="cert-classification-pill">
                {CLASSIFICATION_LABEL[cert.classification]}
              </span>
              <h3>{cert.title}</h3>
              <p style={{ color: '#c084fc', fontWeight: 600, marginBottom: '10px', opacity: 1 }}>
                {cert.issuer}
              </p>
              <p>{cert.description}</p>
              {cert.credentialUrl ? (
                <div style={{ marginTop: '18px' }}>
                  <a
                    href={cert.credentialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="project-btn primary-btn"
                    style={{ display: 'inline-flex', width: 'auto', padding: '8px 18px' }}
                  >
                    <span>View Profile</span>
                    <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />
                  </a>
                </div>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
