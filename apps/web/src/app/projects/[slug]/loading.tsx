export default function ProjectDetailLoading() {
  return (
    <main className="subpage-shell" role="status" aria-label="Loading project case study">
      <div className="subpage-card" style={{ minHeight: '360px', opacity: 0.72 }}>
        <div
          style={{
            height: '20px',
            width: '140px',
            borderRadius: '999px',
            background: 'rgba(168, 85, 247, 0.2)',
            marginBottom: '18px',
          }}
        />
        <div
          style={{
            height: '36px',
            width: '60%',
            borderRadius: '8px',
            background: 'rgba(255, 255, 255, 0.1)',
            marginBottom: '16px',
          }}
        />
        <div
          style={{
            height: '220px',
            width: '100%',
            borderRadius: '14px',
            background: 'rgba(255, 255, 255, 0.05)',
          }}
        />
      </div>
    </main>
  );
}
