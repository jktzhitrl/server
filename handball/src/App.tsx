import { useEffect, lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth, isCoach } from './lib/auth';
import { appSubtitle, useData } from './lib/data';
import { Layout } from './components/Layout';
import { Spinner, Toasts } from './components/ui';
import { LoginPage, SetupPage, SharePage, LandingPage } from './pages/Access';
import { PrivacyPage } from './pages/Privacy';
import { Dashboard } from './pages/Dashboard';
import { GamesPage } from './pages/Games';
import { GameEditPage } from './pages/GameEdit';
import { GameReportPage } from './pages/GameReport';
import { TeamPage, PlayerEditPage } from './pages/Team';
import { PlayersPage, PlayerProfilePage } from './pages/Players';
import { SeasonPage } from './pages/Season';
import { LeaderboardPage } from './pages/Leaderboards';
import { LeaguePage } from './pages/League';
import { ComparePage } from './pages/Compare';
import { SettingsPage } from './pages/Settings';

const LivePage = lazy(() => import('./live/LivePage'));

function hexToRgb(hex: string) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m ? `${parseInt(m[1], 16)} ${parseInt(m[2], 16)} ${parseInt(m[3], 16)}` : null;
}

export default function App() {
  const auth = useAuth();
  const data = useData();
  const loc = useLocation();
  const team = data.team[0];

  // Vereinsfarben anwenden
  useEffect(() => {
    const p = team && hexToRgb(team.primary_color);
    const s = team && hexToRgb(team.secondary_color);
    if (p) document.documentElement.style.setProperty('--brand', p);
    if (s) document.documentElement.style.setProperty('--brand2', s);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', team?.primary_color || '#0f766e');
    document.title = team?.name ? `${team.name} – ${appSubtitle(data)}` : 'Handball Analytics';
  }, [team, data]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);

  if (!auth.loaded)
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner />
      </div>
    );

  const coach = isCoach(auth.role);
  const open = (
    <>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/setup" element={<SetupPage />} />
      <Route path="/zugang/:token" element={<SharePage />} />
      <Route path="/datenschutz" element={<PrivacyPage />} />
    </>
  );

  if (!auth.role)
    return (
      <>
        <Routes>
          {open}
          <Route path="*" element={auth.needsSetup ? <Navigate to="/setup" replace /> : <LandingPage />} />
        </Routes>
        <Toasts />
      </>
    );

  return (
    <>
      <Routes>
        {open}
        <Route
          path="/live/:id"
          element={
            coach ? (
              <Suspense fallback={<Spinner />}>
                <LivePage />
              </Suspense>
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path="*"
          element={
            <Layout>
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/spiele" element={<GamesPage />} />
                <Route path="/spiele/neu" element={coach ? <GameEditPage /> : <Navigate to="/spiele" />} />
                <Route path="/spiele/:id" element={<GameReportPage />} />
                <Route path="/spiele/:id/bearbeiten" element={coach ? <GameEditPage /> : <Navigate to="/spiele" />} />
                <Route path="/mannschaft" element={<TeamPage />} />
                <Route path="/mannschaft/spieler/:id" element={coach ? <PlayerEditPage /> : <Navigate to="/mannschaft" />} />
                <Route path="/spieler" element={<PlayersPage />} />
                <Route path="/spieler/:id" element={<PlayerProfilePage />} />
                <Route path="/saison" element={<SeasonPage />} />
                <Route path="/liga" element={<LeaguePage />} />
                <Route path="/ranglisten" element={<LeaderboardPage />} />
                <Route path="/vergleich" element={<ComparePage />} />
                <Route path="/einstellungen" element={coach ? <SettingsPage /> : <Navigate to="/" />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Layout>
          }
        />
      </Routes>
      <Toasts />
    </>
  );
}
