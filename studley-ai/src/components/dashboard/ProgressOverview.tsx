export default function ProgressOverview() {
  return (
    <section className="panel">
      <h2 className="section-title">Progress overview</h2>
      <p className="muted">Your learning progress will show here as you study.</p>
      <div className="progress-track" role="img" aria-label="No study progress yet"><span /></div>
      <small className="muted">Start a study session to begin tracking progress.</small>
    </section>
  );
}
