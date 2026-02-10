import React, { useState, useEffect, useCallback } from "react";
import { TrendingUp, Trash2 } from "lucide-react";
import {
  SentimentData,
  initialSentimentData,
  CriticalAlert,
} from "../types";
import {
  fetchSentimentDataStaggered,
  acknowledgeCriticalAlert,
  fetchParticipantDetails,
  analyzeMedpicCategory,
} from "../api";
import { CriticalAlerts } from "./CriticalAlerts";
import { ParticipantCards } from "./ParticipantCards";
import { BuyingSignalsCard } from "./BuyingSignalsCard";
import { ConversationHealthCard } from "./ConversationHealthCard";
import { SalesFrameworkCard } from "./SalesFrameworkCard";
import { CustomGoalsCard } from "./CustomGoalsCard";
import { TrackedTasksCard } from "./TrackedTasksCard";

interface SentimentDashboardProps {
  session: any;
  meetingUrl: string;
  isDarkMode: boolean;
  isActive: boolean; // Whether bot is active
  selectedCategories: string[];
}

export const SentimentDashboard: React.FC<SentimentDashboardProps> = ({
  session,
  meetingUrl,
  isDarkMode,
  isActive,
  selectedCategories,
}) => {
  const [sentimentData, setSentimentData] = useState<SentimentData>(initialSentimentData);
  const [visibleAlerts, setVisibleAlerts] = useState<CriticalAlert[]>([]);
  const [seenAlerts, setSeenAlerts] = useState<Set<string>>(new Set());
  const [sentimentPollingInterval, setSentimentPollingInterval] = useState<NodeJS.Timeout | null>(null);
  const [buyingSignalsSummary, setBuyingSignalsSummary] = useState<string>("");
  const [signalsGenerationTime, setSignalsGenerationTime] = useState<string>("");

  // ============================================================================
  // UTILITY FUNCTIONS
  // ============================================================================

  const formatTimeAgo = (timestamp: string): string => {
    try {
      const now = new Date();
      const then = new Date(timestamp);
      const diffMs = now.getTime() - then.getTime();
      const diffMins = Math.floor(diffMs / 60000);

      if (diffMins < 1) return "just now";
      if (diffMins < 60) return `${diffMins}m ago`;
      const diffHours = Math.floor(diffMins / 60);
      if (diffHours < 24) return `${diffHours}h ago`;
      const diffDays = Math.floor(diffHours / 24);
      return `${diffDays}d ago`;
    } catch {
      return "recently";
    }
  };

  const extractGoogleMeetId = (url: string): string => {
    try {
      const parsedUrl = new URL(url);
      if (parsedUrl.hostname === "meet.google.com") {
        const pathParts = parsedUrl.pathname.split("/").filter((part) => part);
        if (pathParts.length > 0) {
          return pathParts[0];
        }
      }
      return url;
    } catch {
      return url;
    }
  };

  // ============================================================================
  // SENTIMENT DATA FETCHING
  // ============================================================================

  const updateSentimentComponent = useCallback((component: string, data: any) => {
    switch (component) {
      case "alerts":
        const newAlerts = data.critical_alerts || [];
        setSentimentData((prev) => {
          const existingAlertIds = new Set(prev.critical_alerts.map((a) => a.id));
          const uniqueNewAlerts = newAlerts.filter((alert: CriticalAlert) => !existingAlertIds.has(alert.id));
          return {
            ...prev,
            critical_alerts: [...prev.critical_alerts, ...uniqueNewAlerts],
          };
        });
        break;

      case "participants":
        setSentimentData((prev) => ({
          ...prev,
          participant_cards: data.participant_cards || [],
        }));
        break;

      case "buying-signals":
        if (data.buying_signals) {
          setSentimentData((prev) => ({
            ...prev,
            buying_signals: data.buying_signals,
          }));
          if (data.buying_signals.llm_summary) {
            setBuyingSignalsSummary(data.buying_signals.llm_summary);
            setSignalsGenerationTime(new Date().toISOString());
          }
        }
        break;

      case "custom-goals":
        setSentimentData((prev) => ({
          ...prev,
          custom_goals_progress: data.custom_goals_progress || [],
        }));
        break;

      case "medpic":
        setSentimentData((prev) => ({
          ...prev,
          medpic_progress: data.medpic_progress || prev.medpic_progress,
        }));
        break;

      case "tracked-tasks":
        setSentimentData((prev) => ({
          ...prev,
          tracked_tasks_progress: data.tracked_tasks_progress || [],
        }));
        break;
    }
  }, []);

  const fetchSentiment = useCallback(async () => {
    if (!session?.access_token || !meetingUrl) {
      console.log("No active bot session, skipping sentiment fetch");
      return;
    }

    const meetingId = extractGoogleMeetId(meetingUrl);
    await fetchSentimentDataStaggered(
      meetingId,
      session.access_token,
      updateSentimentComponent
    );
  }, [session, meetingUrl, updateSentimentComponent]);

  // ============================================================================
  // CRITICAL ALERTS MANAGEMENT
  // ============================================================================

  useEffect(() => {
    sentimentData.critical_alerts.forEach((alert) => {
      if (!seenAlerts.has(alert.id) && alert.severity === "negative_high") {
        setSeenAlerts((prev) => new Set(prev).add(alert.id));
        setSentimentData((prev) => ({
          ...prev,
          critical_alerts: prev.critical_alerts.filter((a) => a.id !== alert.id),
        }));
      }
    });
  }, [sentimentData.critical_alerts, seenAlerts]);

  useEffect(() => {
    const unacknowledgedAlerts = sentimentData.critical_alerts.filter(
      (alert) => !alert.acknowledged
    );
    setVisibleAlerts(unacknowledgedAlerts);
  }, [sentimentData.critical_alerts]);

  const handleAcknowledgeAlert = async (alertId: string) => {
    setVisibleAlerts((prev) => prev.filter((a) => a.id !== alertId));

    if (session?.access_token) {
      const success = await acknowledgeCriticalAlert(alertId, session.access_token);
      if (!success) {
        const alert = sentimentData.critical_alerts.find((a) => a.id === alertId);
        if (alert) {
          setVisibleAlerts((prev) => [...prev, alert]);
        }
      }
    }
  };

  // ============================================================================
  // POLLING SETUP
  // ============================================================================

  useEffect(() => {
    if (isActive && session?.access_token && meetingUrl) {
      // Initial fetch
      fetchSentiment();

      // Set up polling every 5 seconds
      const interval = setInterval(() => {
        fetchSentiment();
      }, 5000);

      setSentimentPollingInterval(interval);

      return () => {
        if (interval) {
          clearInterval(interval);
        }
      };
    } else {
      if (sentimentPollingInterval) {
        clearInterval(sentimentPollingInterval);
        setSentimentPollingInterval(null);
      }
    }
  }, [isActive, session, meetingUrl, fetchSentiment]);

  // ============================================================================
  // PARTICIPANT DETAILS FETCHING
  // ============================================================================

  const handleFetchParticipantDetails = async (
    speaker: string,
    type: "buying-signals" | "concerns"
  ) => {
    if (!session?.access_token || !meetingUrl) return null;
    
    const meetingId = extractGoogleMeetId(meetingUrl);
    return await fetchParticipantDetails(speaker, type, meetingId, session.access_token);
  };

  // ============================================================================
  // MEDPIC/FRAMEWORK HANDLERS
  // ============================================================================

  const handleAnalyzeCategory = async (category: string) => {
    if (!session?.access_token || !meetingUrl) return;
    
    const meetingId = extractGoogleMeetId(meetingUrl);
    await analyzeMedpicCategory(category, meetingId, session.access_token);
  };

  const handleRefreshAllCategories = async () => {
    // Trigger refresh for all MEDPIC categories
    const categories = ["metrics", "economic_buyer", "decision_criteria", "decision_process", "identify_pain", "champion"];
    for (const category of categories) {
      await handleAnalyzeCategory(category);
    }
  };

  // ============================================================================
  // RESET HANDLER
  // ============================================================================

  const resetSentimentData = () => {
    setSentimentData(initialSentimentData);
    setVisibleAlerts([]);
    setSeenAlerts(new Set());
    setBuyingSignalsSummary("");
    setSignalsGenerationTime("");
  };

  // ============================================================================
  // RENDER CHECK
  // ============================================================================

  const shouldShowSentiment =
    selectedCategories.includes("all") || selectedCategories.includes("sentiment");

  if (!shouldShowSentiment) {
    return null;
  }

  // ============================================================================
  // RENDER
  // ============================================================================

  return (
    <div className="space-y-4">
      <h4
        className={`text-base font-semibold mb-3 flex items-center justify-between ${
          isDarkMode ? "text-purple-400" : "text-purple-600"
        }`}
      >
        <div className="flex items-center space-x-2">
          <TrendingUp className="w-5 h-5" />
          <span>Live Sentiment</span>
        </div>
      </h4>

      {/* Critical Alerts */}
      <CriticalAlerts
        alerts={visibleAlerts}
        onAcknowledge={handleAcknowledgeAlert}
        isDarkMode={isDarkMode}
        formatTimeAgo={formatTimeAgo}
      />

      {/* Participant Cards */}
      <ParticipantCards
        cards={sentimentData.participant_cards}
        isDarkMode={isDarkMode}
        formatTimeAgo={formatTimeAgo}
        onFetchDetails={handleFetchParticipantDetails}
      />

      {/* Buying Signals Card */}
      <BuyingSignalsCard
        buyingSignals={sentimentData.buying_signals}
        isDarkMode={isDarkMode}
        llmSummary={buyingSignalsSummary}
        generationTime={signalsGenerationTime}
      />

      {/* Conversation Health Card */}
      {sentimentData.conversation_health.overall_score > 0 && (
        <ConversationHealthCard
          health={sentimentData.conversation_health}
          isDarkMode={isDarkMode}
        />
      )}

      {/* Sales Framework Card */}
      <SalesFrameworkCard
        medpicProgress={sentimentData.medpic_progress}
        isDarkMode={isDarkMode}
        onAnalyzeCategory={handleAnalyzeCategory}
        onRefreshAll={handleRefreshAllCategories}
      />

      {/* Custom Goals Card */}
      <CustomGoalsCard
        goals={sentimentData.custom_goals_progress}
        isDarkMode={isDarkMode}
      />

      {/* Tracked Tasks Card */}
      <TrackedTasksCard
        tasks={sentimentData.tracked_tasks_progress}
        isDarkMode={isDarkMode}
      />

      {/* Reset Button */}
      <div className="mt-6 flex justify-left">
        <button
          onClick={resetSentimentData}
          className={`flex items-center space-x-2 px-4 py-2 rounded-full text-xs font-medium transition-all duration-300 transform hover:scale-105 ${
            isDarkMode
              ? "bg-slate-700/50 text-slate-300 hover:bg-slate-600/50 border border-slate-600/50"
              : "bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200"
          }`}
          title="Reset all sentiment data"
        >
          <Trash2 className="w-4 h-4" />
          <span>Reset Sentiment</span>
        </button>
      </div>
    </div>
  );
};