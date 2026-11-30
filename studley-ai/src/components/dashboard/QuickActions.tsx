import { Link } from "react-router-dom";

const actions = [
  ["Upload material", "/upload"],
  ["Ask AI Tutor", "/tutor"],
  ["Review flashcards", "/flashcards"],
];

export default function QuickActions() {
  return (
    <section>
      <h2 className="section-title">Quick actions</h2>
      <div className="action-grid">
        {actions.map(([label, path]) => <Link className="action-card" key={path} to={path}>{label}<span>→</span></Link>)}
      </div>
    </section>
  );
}
