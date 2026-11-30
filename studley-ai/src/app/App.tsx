
import { useEffect, useRef, useState } from "react";
import {
  LayoutDashboard, Library, Upload, Brain, Layers3,
  ClipboardList, NotebookPen, Headphones, ChartNoAxesCombined,
  Settings, Search, Bell, Sun, Moon, Plus, ArrowUpRight,
  FileText, Clock3, Flame, Sparkles, Menu, X,
  GraduationCap, BookOpen, Play, ChevronRight, CloudUpload
} from "lucide-react";
import "./index.css";

type Page = {
  name: string;
  icon: typeof LayoutDashboard;
  group: string;
};

const navigation: Page[] = [
  { name: "Dashboard", icon: LayoutDashboard, group: "LEARN" },
  { name: "My Library", icon: Library, group: "LEARN" },
  { name: "AI Tutor", icon: Brain, group: "LEARN" },
  { name: "Flashcards", icon: Layers3, group: "PRACTICE" },
  { name: "Quizzes", icon: ClipboardList, group: "PRACTICE" },
  { name: "My Notes", icon: NotebookPen, group: "PRACTICE" },
  { name: "Podcasts", icon: Headphones, group: "PRACTICE" },
  { name: "Analytics", icon: ChartNoAxesCombined, group: "ACCOUNT" },
  { name: "Settings", icon: Settings, group: "ACCOUNT" },
];

const actions = [
  { name: "AI Tutor", detail: "Ask anything and learn", icon: Brain },
  { name: "Flashcards", detail: "Remember important concepts", icon: Layers3 },
  { name: "Create Quiz", detail: "Test your knowledge", icon: ClipboardList },
  { name: "AI Notes", detail: "Generate smart summaries", icon: NotebookPen },
];

const initialMaterials = [
  { title: "Introduction to Biology", type: "PDF Document", date: "Recently added", icon: FileText },
  { title: "The Solar System", type: "Study Notes", date: "Yesterday", icon: NotebookPen },
  { title: "Algebra Fundamentals", type: "PDF Document", date: "2 days ago", icon: FileText },
];

export default function App() {
  const [dark, setDark] = useState(true);
  const [page, setPage] = useState("Dashboard");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [search, setSearch] = useState("");
  const [materials, setMaterials] = useState(initialMaterials);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const saved = localStorage.getItem("studley-theme");
    if (saved) setDark(saved === "dark");
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("studley-theme", dark ? "dark" : "light");
  }, [dark]);

  const navigate = (name: string) => {
    setPage(name);
    setMobileMenu(false);
  };

  const uploadFile = (file?: File) => {
    if (!file) return;
    setSelectedFile(file);
    setMaterials(previous => [
      {
        title: file.name,
        type: file.type || "Uploaded File",
        date: "Just now",
        icon: FileText
      },
      ...previous
    ]);
    setPage("My Library");
  };

  const filteredMaterials = materials.filter(material =>
    material.title.toLowerCase().includes(search.toLowerCase())
  );

  const current = navigation.find(item => item.name === page);
  const PageIcon = current?.icon || LayoutDashboard;

  return (
    <div className="app-shell">
      {mobileMenu && (
        <div className="mobile-overlay" onClick={() => setMobileMenu(false)} />
      )}

      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-icon"><GraduationCap size={23} /></div>
          <span>studley<span className="brand-dot">.</span></span>
          <button className="mobile-close icon-button" onClick={() => setMobileMenu(false)}>
            <X size={19} />
          </button>
        </div>

        <button className="workspace-button">
          <div className="workspace-avatar">S</div>
          <div className="workspace-info">
            <strong>My Workspace</strong>
            <span>Free Plan</span>
          </div>
          <ChevronRight size={16} className="muted" />
        </button>

        {["LEARN", "PRACTICE", "ACCOUNT"].map(group => (
          <div className="nav-group" key={group}>
            <p className="nav-label">{group}</p>
            {navigation.filter(item => item.group === group).map(item => {
              const Icon = item.icon;
              return (
                <button
                  key={item.name}
                  className={`nav-item ${page === item.name ? "active" : ""}`}
                  onClick={() => navigate(item.name)}
                >
                  <Icon size={18} />
                  <span>{item.name}</span>
                  {item.name === "AI Tutor" && <span className="new-tag">AI</span>}
                </button>
              );
            })}
          </div>
        ))}

        <div className="sidebar-bottom">
          <div className="upgrade-card">
            <div className="upgrade-icon"><Sparkles size={19} /></div>
            <strong>Unlock your potential</strong>
            <p>Explore more ways to study with Studley Unlimited.</p>
            <button onClick={() => navigate("Settings")}>
              Explore plans <ArrowUpRight size={14} />
            </button>
          </div>
          <div className="profile">
            <div className="profile-avatar">S</div>
            <div className="profile-info">
              <strong>Student</strong>
              <span>My account</span>
            </div>
            <Settings size={17} className="muted" />
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu-button" onClick={() => setMobileMenu(true)}>
              <Menu size={21} />
            </button>
            <div className="breadcrumb">Workspace <ChevronRight size={14} /> <strong>{page}</strong></div>
          </div>

          <div className="topbar-right">
            <label className="search-box">
              <Search size={17} />
              <input
                placeholder="Search your library..."
                value={search}
                onChange={e => {
                  setSearch(e.target.value);
                  if (e.target.value) setPage("My Library");
                }}
              />
              <kbd>⌘ K</kbd>
            </label>
            <button className="icon-button theme-button" onClick={() => setDark(!dark)} title="Toggle theme">
              {dark ? <Sun size={19} /> : <Moon size={19} />}
            </button>
            <button className="icon-button notification-button" title="Notifications">
              <Bell size={19} />
              <span />
            </button>
            <div className="top-avatar">S</div>
          </div>
        </header>

        <div className="page-content">
          {page === "Dashboard" ? (
            <>
              <section className="welcome-section">
                <div>
                  <div className="eyebrow"><Sparkles size={14} /> YOUR PERSONAL LEARNING SPACE</div>
                  <h1>Welcome back, <span>Student.</span></h1>
                  <p>Ready to make today a productive learning day?</p>
                </div>
                <button className="primary-button" onClick={() => fileInput.current?.click()}>
                  <Plus size={18} /> Add study material
                </button>
              </section>

              <section className="hero-card">
                <div className="hero-content">
                  <div className="hero-pill"><Sparkles size={13} /> STUDLEY AI</div>
                  <h2>Your knowledge.<br />One step ahead.</h2>
                  <p>Upload your study materials and let AI turn them into a smarter learning experience.</p>
                  <button className="hero-button" onClick={() => fileInput.current?.click()}>
                    <CloudUpload size={17} /> Upload material <ArrowUpRight size={15} />
                  </button>
                </div>
                <div className="hero-art">
                  <div className="orbit orbit-one" />
                  <div className="orbit orbit-two" />
                  <div className="brain-icon"><Brain size={75} strokeWidth={1.1} /></div>
                  <Sparkles className="spark spark-one" size={25} />
                  <Sparkles className="spark spark-two" size={17} />
                  <div className="floating-chip chip-one"><BookOpen size={15} /> Learn</div>
                  <div className="floating-chip chip-two"><Layers3 size={15} /> Practice</div>
                </div>
              </section>

              <section className="stats-grid">
                <Stat icon={FileText} label="Study materials" value={materials.length.toString()} detail="In your library" />
                <Stat icon={Clock3} label="Study time" value="0h 00m" detail="Start learning today" />
                <Stat icon={Flame} label="Study streak" value="0 days" detail="Build your streak" />
                <Stat icon={ChartNoAxesCombined} label="Average score" value="—" detail="Complete your first quiz" />
              </section>

              <section className="section-block">
                <div className="section-heading">
                  <div>
                    <h2>Quick actions</h2>
                    <p>Choose how you want to learn today.</p>
                  </div>
                </div>
                <div className="actions-grid">
                  {actions.map(action => {
                    const Icon = action.icon;
                    return (
                      <button className="action-card" key={action.name} onClick={() => navigate(action.name === "Create Quiz" ? "Quizzes" : action.name === "AI Notes" ? "My Notes" : action.name)}>
                        <div className="action-icon"><Icon size={21} /></div>
                        <strong>{action.name}</strong>
                        <span>{action.detail}</span>
                        <ArrowUpRight size={16} className="action-arrow" />
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="section-block">
                <div className="section-heading">
                  <div>
                    <h2>Recent materials</h2>
                    <p>Continue where you left off.</p>
                  </div>
                  <button className="text-button" onClick={() => navigate("My Library")}>View library <ArrowUpRight size={15} /></button>
                </div>
                <div className="materials-list">
                  {materials.slice(0, 4).map((material, i) => {
                    const Icon = material.icon;
                    return (
                      <div className="material-row" key={`${material.title}-${i}`}>
                        <div className="material-icon"><Icon size={20} /></div>
                        <div className="material-details">
                          <strong>{material.title}</strong>
                          <span>{material.type} · {material.date}</span>
                        </div>
                        <button className="icon-button" onClick={() => navigate("My Library")}><ArrowUpRight size={17} /></button>
                      </div>
                    );
                  })}
                  {materials.length === 0 && <p className="empty-text">Your library is empty. Upload your first material!</p>}
                </div>
              </section>
            </>
          ) : page === "My Library" ? (
            <section className="inner-page">
              <div className="page-title-row">
                <div><div className="eyebrow">YOUR KNOWLEDGE HUB</div><h1>My Library</h1><p>All your study materials in one place.</p></div>
                <button className="primary-button" onClick={() => fileInput.current?.click()}><Plus size={17}/> Upload</button>
              </div>
              <div className="materials-list">
                {filteredMaterials.map((material, i) => {
                  const Icon = material.icon;
                  return <div className="material-row" key={`${material.title}-${i}`}><div className="material-icon"><Icon size={20}/></div><div className="material-details"><strong>{material.title}</strong><span>{material.type} · {material.date}</span></div><button className="icon-button"><ArrowUpRight size={17}/></button></div>;
                })}
                {filteredMaterials.length === 0 && <p className="empty-text">No matching materials found.</p>}
              </div>
            </section>
          ) : (
            <section className="inner-page">
              <div className="page-title-row">
                <div>
                  <div className="eyebrow">YOUR LEARNING WORKSPACE</div>
                  <h1><PageIcon size={30} className="title-icon"/> {page}</h1>
                  <p>{getDescription(page)}</p>
                </div>
              </div>
              <div className="coming-card">
                <div className="coming-icon"><Sparkles size={28}/></div>
                <h2>{page} is coming to life.</h2>
                <p>We're building this module as part of the Studley AI learning experience.</p>
                <button className="primary-button" onClick={() => navigate("Dashboard")}>Back to dashboard <ArrowUpRight size={16}/></button>
              </div>
            </section>
          )}
        </div>
      </main>

      <input
        ref={fileInput}
        type="file"
        hidden
        accept=".pdf,.ppt,.pptx,.doc,.docx,.txt,.jpg,.jpeg,.png,.mp3,.wav,.mp4"
        onChange={e => uploadFile(e.target.files?.[0])}
      />
    </div>
  );
}

function Stat({ icon: Icon, label, value, detail }: {
  icon: typeof FileText;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="stat-card">
      <div className="stat-top"><span>{label}</span><Icon size={19}/></div>
      <strong>{value}</strong>
      <span className="stat-detail">{detail}</span>
    </div>
  );
}

function getDescription(page: string) {
  const descriptions: Record<string, string> = {
    "AI Tutor": "Your personal AI tutor, ready whenever you need help.",
    "Flashcards": "Turn your knowledge into powerful revision sessions.",
    "Quizzes": "Challenge yourself and measure what you know.",
    "My Notes": "Organise your ideas and build smarter study notes.",
    "Podcasts": "Listen to your lessons and learn on the go.",
    "Analytics": "Understand your learning progress and performance.",
    "Settings": "Manage your account and personalise your experience."
  };
  return descriptions[page] || "Explore your learning workspace.";
}
