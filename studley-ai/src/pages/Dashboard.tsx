import ProgressOverview from "../components/dashboard/ProgressOverview";
import QuickActions from "../components/dashboard/QuickActions";
import RecentMaterials from "../components/dashboard/RecentMaterials";
import WelcomeCard from "../components/dashboard/WelcomeCard";

export default function Dashboard() {
  return (
    <div className="dashboard-stack">
      <WelcomeCard />
      <QuickActions />
      <div className="dashboard-columns">
        <RecentMaterials />
        <ProgressOverview />
      </div>
    </div>
  );
}
