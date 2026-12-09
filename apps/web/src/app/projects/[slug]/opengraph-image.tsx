import { ImageResponse } from 'next/og';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { lookupProjectBySlug } from '@/lib/public-data';

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = 'image/png';

export default async function ProjectOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { project } = await lookupProjectBySlug(slug);

  const title = project?.title || 'Engineering Case Study';
  const category = (project?.category || 'Software Engineering').replace(/_/g, ' ');
  const summary =
    project?.summary ||
    `${CANONICAL_IDENTITY.primaryName} (${CANONICAL_IDENTITY.handle}) — Full-Stack Developer`;
  const stack = (project?.techStack || []).slice(0, 5);

  return new ImageResponse(
    <div
      style={{
        height: '100%',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '56px 64px',
        background: 'linear-gradient(135deg, #070b18 0%, #10182b 60%, #1d1238 100%)',
        color: '#f8fafc',
        fontFamily: 'Inter, system-ui, sans-serif',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            fontSize: '24px',
            fontWeight: 700,
            color: '#c084fc',
          }}
        >
          <span>{CANONICAL_IDENTITY.primaryName}</span>
          <span style={{ color: '#64748b' }}>/</span>
          <span style={{ color: '#94a3b8', fontWeight: 500 }}>@{CANONICAL_IDENTITY.handle}</span>
        </div>
        <div
          style={{
            padding: '8px 18px',
            borderRadius: '999px',
            border: '1px solid rgba(168, 85, 247, 0.45)',
            background: 'rgba(168, 85, 247, 0.16)',
            color: '#e9d5ff',
            fontSize: '18px',
            textTransform: 'capitalize',
          }}
        >
          {category}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', maxWidth: '1000px' }}>
        <div
          style={{
            fontSize: '54px',
            fontWeight: 800,
            lineHeight: 1.15,
            letterSpacing: '-0.02em',
            color: '#ffffff',
          }}
        >
          {title}
        </div>
        <div
          style={{
            fontSize: '24px',
            lineHeight: 1.4,
            color: '#cbd5e1',
          }}
        >
          {summary.length > 155 ? `${summary.slice(0, 152)}…` : summary}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {stack.map((tech) => (
            <div
              key={tech}
              style={{
                padding: '7px 14px',
                borderRadius: '999px',
                border: '1px solid rgba(148, 163, 184, 0.3)',
                background: 'rgba(15, 23, 42, 0.75)',
                color: '#e2e8f0',
                fontSize: '18px',
              }}
            >
              {tech}
            </div>
          ))}
        </div>
        <div style={{ fontSize: '20px', color: '#94a3b8' }}>chandraprakash.me</div>
      </div>
    </div>,
    {
      ...size,
    },
  );
}
