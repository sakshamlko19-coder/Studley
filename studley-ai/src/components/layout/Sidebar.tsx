import { NavLink } from "react-router-dom";

const links = [
  ["Dashboard", "/"],
  ["Library", "/library"],
  ["Upload", "/upload"],
  ["AI Tutor", "/tutor"],
  ["Flashcards", "/flashcards"],
  ["Quizzes", "/quizzes"],
  ["Notes", "/notes"],
  ["Podcasts", "/podcasts"],
  ["Analytics", "/analytics"],
  ["Settings", "/settings"],
];

export default function Sidebar() {
  return (
    <aside className="sidebar">
      <NavLink className="brand" to="/" aria-label="Studley AI home">
        <img src="/logo.svg" alt="" />
        <span>studley<span className="brand-accent">.ai</span></span>
      </NavLink>
      <nav aria-label="Main navigation">
        {links.map(([label, path]) => (
          <NavLink key={path} to={path} end={path === "/"} className="nav-link">
            {label}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
