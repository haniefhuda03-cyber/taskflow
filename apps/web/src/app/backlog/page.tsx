export default function BacklogPage() {
  return (
    <section className="scheduled-page">
      <span className="eyebrow">WORKSPACE / BACKLOG</span>
      <h1>Backlog</h1>
      <p className="page-subtitle">List filters and audit history are scheduled for Phase 4.</p>
      <div className="scheduled-card">
        <span className="scheduled-icon">◷</span>
        <div>
          <strong>Scheduled for Phase 4</strong>
          <p>Task table, query filters, pagination, and global audit log.</p>
        </div>
      </div>
    </section>
  );
}
