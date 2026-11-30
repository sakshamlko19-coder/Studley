import { Link } from "react-router-dom";

export default function Header() {
  return (
    <header className="app-header">
      <div>
        <p className="eyebrow">YOUR STUDY SPACE</p>
        <h1>Make today count</h1>
      </div>
      <Link className="button button-primary" to="/upload">+ Add material</Link>
    </header>
  );
}
