import { useState, useCallback, useEffect } from "react";
import { Routes, Route, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { useBotId, BotIdProvider } from "./BotIdContext";
import { useTheme } from "./ThemeContext";

/* Components */
import AppHeader from "./components/NavBar";

/* Pages */
import AuthPages from "./login";
import SpikedAIrecall from "./components/SpikedAI_recall";
import DocumentsPage from "./pages/documents";
import SpikedAISettings from "./pages/settings";
import MeetingPrep from "./pages/meeting-prep";
import DashboardPage from "./pages/notetaker";
import AdminPage from "./pages/admin";
import SpikedAIvexa from "./pages/SpikedAI_vexa";
import ProtectedRoute from "./ProtectedRoute";
import Integrations from "./pages/Integrations";
import TutorialsHub from "./pages/TutorialsHub";
import KnowledgeBase from "./pages/knowledge_base";
import KnowledgeContent from "./pages/knowledge_content";
import JiraDashboard from "./pages/JiraDashboard";
import HubSpotDashboard from "./pages/hubspotdashboard";
import SalesforceDashboard from "./pages/SalesforceDashboard";

/* ================= CONFIG ================= */
const service_url_recall =
  import.meta.env.VITE_RECALL_API_URL ||
  import.meta.env.VITE_API_URL ||
  "https://recall-backend-production-409019309412.us-central1.run.app";

/* ================= HELPERS ================= */
const establishSseConnections = async (botId: string) => {
  console.log(`[MainLayout] Establishing SSE for botId: ${botId}`);
};

const fetchSentimentDataStaggered = () => {
  console.log("[MainLayout] Simulating staggered sentiment fetch");
};

/* ================= MAIN LAYOUT ================= */
const MainLayout = () => {
  const { isDarkMode } = useTheme();
  const location = useLocation();
  const { session } = useAuth();
  const { botId, setBotId } = useBotId();

  const shouldShowNavBar = location.pathname !== "/";

  const [meetingUrl, setMeetingUrl] = useState("");
  const [botStatus, setBotStatus] = useState<
    "idle" | "starting" | "running" | "stopping" | "error"
  >("idle");

  const isBotRunning = botStatus === "running";
  const apiStatus: "online" | "offline" | "pending" = "online";

  /* ================= BOT START ================= */
  const startBot = useCallback(async () => {
    if (!meetingUrl) return;

    try {
      setBotStatus("starting");

      const response = await fetch(`${service_url_recall}/start`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session?.access_token ?? ""}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ meeting_url: meetingUrl }),
      });

      if (!response.ok) {
        throw new Error(await response.text());
      }

      const { id } = await response.json();

      if (!id) throw new Error("No bot ID received");

      setBotId(id);
      setBotStatus("running");

      setTimeout(fetchSentimentDataStaggered, 5000);
    } catch (err) {
      console.error(err);
      setBotId(null);
      setBotStatus("error");
      alert("Failed to start bot");
    }
  }, [meetingUrl, session?.access_token, setBotId]);

  /* ================= BOT STOP ================= */
  const stopBot = useCallback(() => {
    setBotStatus("stopping");
    setBotId(null);
    setTimeout(() => setBotStatus("idle"), 1000);
  }, [setBotId]);

  useEffect(() => {
    if (botId) establishSseConnections(botId);
  }, [botId]);

  /* ================= LAYOUT ================= */
  const [layout, setLayout] = useState("default");

  return (
    <div className="min-h-screen flex flex-col">
      {shouldShowNavBar && (
        <AppHeader
          isDarkMode={isDarkMode}
          apiStatus={apiStatus}
          meetingUrl={meetingUrl}
          setMeetingUrl={setMeetingUrl}
          isBotRunning={isBotRunning}
          botStatus={botStatus === "error" ? "stopping" : botStatus}
          stopBot={stopBot}
          handleConnectClick={startBot}
          layout={layout}
          handleLayoutChange={setLayout}
          fetchSelectedJiraTasks={() =>
            console.log("Fetching Jira tasks")
          }
        />
      )}

      <main className="flex-grow">
        <Outlet />
      </main>
    </div>
  );
};

/* ================= 404 ================= */
const NotFoundPage = () => (
  <div className="text-center mt-20">
    <h1 className="text-3xl font-bold">404</h1>
    <p>Page not found</p>
  </div>
);

/* ================= APP ================= */
export default function App() {
  return (
    <BotIdProvider>
      <Routes>
        <Route path="/login" element={<AuthPages />} />

        <Route element={<ProtectedRoute />}>
          <Route element={<MainLayout />}>
            <Route path="/" element={<SpikedAIrecall />} />
            <Route path="/documents" element={<DocumentsPage />} />
            <Route path="/settings" element={<SpikedAISettings />} />
            <Route path="/meeting-prep" element={<MeetingPrep />} />
            <Route path="/note-taker" element={<DashboardPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/vexa" element={<SpikedAIvexa />} />

            <Route path="/integrations" element={<Integrations />} />
            <Route path="/integrations/jira" element={<JiraDashboard />} />
            <Route path="/integrations/hubspot" element={<HubSpotDashboard />} />
            <Route
              path="/integrations/salesforce"
              element={<SalesforceDashboard />}
            />

            <Route path="/tutorial" element={<TutorialsHub />} />
            <Route path="/knowledge_base" element={<KnowledgeBase />} />
            <Route
              path="/knowledge_content"
              element={<KnowledgeContent />}
            />
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BotIdProvider>
  );
}
