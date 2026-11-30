import { NavLink } from "react-router-dom";

const links = [
  ["Home", "/"],
  ["Library", "/library"],
  ["Tutor", "/tutor"],
  ["Settings", "/settings"],
];

export default function MobileNav() {
  return (
    <nav className="mobile-nav" aria-label="Mobile navigation">
      {links.map(([label, path]) => (
        <NavLink key={path} to={path} end={path === "/"}>{label}</NavLink>
      ))}
    </nav>
  );
}
