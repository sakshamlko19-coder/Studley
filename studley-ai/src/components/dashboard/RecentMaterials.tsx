import { Link } from "react-router-dom";

export default function RecentMaterials() {
  return (
    <section className="panel">
      <div className="section-heading">
        <h2 className="section-title">Recent materials</h2>
        <Link to="/library">View library →</Link>
      </div>
      <p className="muted">Your uploaded study materials will appear here.</p>
    </section>
  );
}
