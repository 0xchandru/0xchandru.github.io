export default function GlobalLoading() {
  return (
    <main className="subpage-shell" role="status" aria-label="Loading portfolio view">
      <div className="subpage-card" style={{ minHeight: '280px', opacity: 0.72 }}>
        <div
          style={{
            height: '28px',
            width: '220px',
            borderRadius: '8px',
            background: 'rgba(168, 85, 247, 0.18)',
            marginBottom: '18px',
          }}
        />
        <div
          style={{
            height: '16px',
            width: '85%',
            borderRadius: '6px',
            background: 'rgba(255, 255, 255, 0.08)',
            marginBottom: '12px',
          }}
        />
        <div
          style={{
            height: '16px',
            width: '65%',
            borderRadius: '6px',
            background: 'rgba(255, 255, 255, 0.06)',
          }}
        />
      </div>
    </main>
  );
}
