// Sentiment Feature API Functions
// Extracted from SpikedAI_recall__12_.tsx

import {
  SentimentData,
  CriticalAlert,
  BuyingSignalsData,
  ParticipantCard,
  ConversationHealth,
  SentimentTranscriptSegment,
  TrackedTaskProgress,
  MedpicCategoryKey,
} from "./types";

const SERVICE_URL_RECALL =
  import.meta.env.VITE_RECALL_API_URL ||
  import.meta.env.VITE_API_URL ||
  "https://recall-backend-production-409019309412.us-central1.run.app";

// ============================================================================
// COMPREHENSIVE SENTIMENT ANALYSIS
// ============================================================================

export const fetchSentimentAnalysis = async (
  meetingId: string,
  accessToken: string
): Promise<SentimentData | null> => {
  try {
    console.log("Fetching comprehensive sentiment analysis");
    const response = await fetch(`${SERVICE_URL_RECALL}/sentiment/analysis`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ meeting_id: meetingId }),
    });

    if (response.ok) {
      const data = await response.json();
      console.log("Sentiment analysis received:", data);
      return data;
    } else {
      throw new Error(
        `Sentiment analysis failed with status: ${response.status}`
      );
    }
  } catch (error) {
    console.error("Error fetching sentiment analysis:", error);
    return null;
  }
};

// ============================================================================
// INDIVIDUAL SENTIMENT COMPONENTS
// ============================================================================

export const fetchSentimentComponent = async (
  component: string,
  meetingId: string,
  accessToken: string
): Promise<any> => {
  try {
    console.log(`Fetching sentiment component: ${component}`);
    const response = await fetch(
      `${SERVICE_URL_RECALL}/sentiment/${component}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ meeting_id: meetingId }),
      }
    );

    if (!response.ok) {
      if (response.status === 403 || response.status === 401) {
        console.warn(`Sentiment ${component} access issue: ${response.status}`);
        return null;
      }
      const errorText = await response.text();
      console.error(`Sentiment ${component} request failed:`, response.status, errorText);
      return null;
    }

    console.log(`Sentiment component ${component} data received`);
    const data = await response.json();
    return data;
  } catch (error) {
    console.error(`Error fetching sentiment component ${component}:`, error);
    return null;
  }
};

// ============================================================================
// CRITICAL ALERTS
// ============================================================================

export const fetchCriticalAlerts = async (
  meetingId: string,
  accessToken: string
): Promise<CriticalAlert[]> => {
  try {
    const response = await fetch(`${SERVICE_URL_RECALL}/sentiment/alerts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ meeting_id: meetingId }),
    });

    if (response.ok) {
      const data = await response.json();
      return data.critical_alerts || [];
    }
    return [];
  } catch (error) {
    console.error("Error fetching critical alerts:", error);
    return [];
  }
};

export const acknowledgeCriticalAlert = async (
  alertId: string,
  accessToken: string
): Promise<boolean> => {
  try {
    const response = await fetch(
      `${SERVICE_URL_RECALL}/sentiment/alerts/${alertId}/acknowledge`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (!response.ok) {
      console.error("Failed to acknowledge alert");
      return false;
    }
    console.log(`Alert ${alertId} acknowledged successfully`);
    return true;
  } catch (error) {
    console.error("Error acknowledging alert:", error);
    return false;
  }
};

// ============================================================================
// PARTICIPANT CARDS
// ============================================================================

export const fetchParticipantCards = async (
  meetingId: string,
  accessToken: string
): Promise<ParticipantCard[]> => {
  try {
    const response = await fetch(
      `${SERVICE_URL_RECALL}/sentiment/participants`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ meeting_id: meetingId }),
      }
    );

    if (response.ok) {
      const data = await response.json();
      return data.participant_cards || [];
    }
    return [];
  } catch (error) {
    console.error("Error fetching participant cards:", error);
    return [];
  }
};

export const fetchParticipantDetails = async (
  speaker: string,
  detailType: "buying-signals" | "concerns" | "detailed-recommendation",
  meetingId: string,
  accessToken: string
): Promise<any> => {
  try {
    const endpoint =
      detailType === "detailed-recommendation"
        ? `${SERVICE_URL_RECALL}/sentiment/participant/${encodeURIComponent(speaker)}/detailed-recommendation`
        : `${SERVICE_URL_RECALL}/sentiment/participant/${encodeURIComponent(speaker)}/${detailType}-details`;

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ meeting_id: meetingId }),
    });

    if (response.ok) {
      const data = await response.json();
      return data;
    }
    return null;
  } catch (error) {
    console.error(`Error fetching participant ${detailType}:`, error);
    return null;
  }
};

// ============================================================================
// BUYING SIGNALS
// ============================================================================

export const fetchBuyingSignals = async (
  meetingId: string,
  accessToken: string
): Promise<BuyingSignalsData | null> => {
  try {
    const response = await fetch(
      `${SERVICE_URL_RECALL}/sentiment/buying-signals`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ meeting_id: meetingId }),
      }
    );

    if (response.ok) {
      const data = await response.json();
      return data.buying_signals || null;
    }
    return null;
  } catch (error) {
    console.error("Error fetching buying signals:", error);
    return null;
  }
};

// ============================================================================
// CONVERSATION HEALTH
// ============================================================================

export const fetchConversationHealth = async (
  meetingId: string,
  accessToken: string
): Promise<ConversationHealth | null> => {
  try {
    const response = await fetch(`${SERVICE_URL_RECALL}/sentiment/health`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ meeting_id: meetingId }),
    });

    if (response.ok) {
      const data = await response.json();
      return data.conversation_health || null;
    }
    return null;
  } catch (error) {
    console.error("Error fetching conversation health:", error);
    return null;
  }
};

// ============================================================================
// MEDPIC / SALES FRAMEWORK
// ============================================================================

export const analyzeMedpicCategory = async (
  category: string,
  meetingId: string,
  accessToken: string
): Promise<any> => {
  try {
    const response = await fetch(
      `${SERVICE_URL_RECALL}/sentiment/medpic/${category}/analyze`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ meeting_id: meetingId }),
      }
    );

    if (response.ok) {
      return await response.json();
    }
    return null;
  } catch (error) {
    console.error(`Error analyzing MEDPIC category ${category}:`, error);
    return null;
  }
};

export const navigateMedpicQnA = async (
  category: MedpicCategoryKey,
  direction: "next" | "previous",
  meetingId: string,
  accessToken: string
): Promise<any> => {
  try {
    const response = await fetch(
      `${SERVICE_URL_RECALL}/sentiment/medpic/${meetingId}/navigate/${category}/${direction}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (response.ok) {
      return await response.json();
    }
    return null;
  } catch (error) {
    console.error(`Error navigating MEDPIC Q&A:`, error);
    return null;
  }
};

// ============================================================================
// TRACKED TASKS (JIRA)
// ============================================================================

export const fetchTrackedTasks = async (
  meetingId: string,
  accessToken: string
): Promise<TrackedTaskProgress[]> => {
  try {
    const response = await fetch(
      `${SERVICE_URL_RECALL}/sentiment/tracked-tasks`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ meeting_id: meetingId }),
      }
    );

    if (response.ok) {
      const data = await response.json();
      return data.tracked_tasks_progress || [];
    }
    return [];
  } catch (error) {
    console.error("Error fetching tracked tasks:", error);
    return [];
  }
};

// ============================================================================
// TRANSCRIPT STREAMING
// ============================================================================

export const sendTranscriptToSentimentBackend = async (
  segment: {
    text: string;
    speaker: string;
    timestamp: string;
  },
  meetingId: string,
  accessToken: string
): Promise<void> => {
  try {
    const sentimentSegment: SentimentTranscriptSegment = {
      text: segment.text,
      speaker: segment.speaker,
      timestamp: segment.timestamp,
    };

    await fetch(`${SERVICE_URL_RECALL}/sentiment/transcript`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        meeting_id: meetingId,
        segment: sentimentSegment,
      }),
    });
  } catch (error) {
    console.error("Error sending transcript to sentiment backend:", error);
  }
};

// ============================================================================
// STAGGERED COMPONENT FETCHING (POLLING)
// ============================================================================

export const fetchSentimentDataStaggered = async (
  meetingId: string,
  accessToken: string,
  onUpdate: (component: string, data: any) => void
): Promise<void> => {
  try {
    console.log("Fetching sentiment data...");

    // Priority 1: Critical alerts (immediate)
    const alertsData = await fetchSentimentComponent("alerts", meetingId, accessToken);
    if (alertsData) {
      onUpdate("alerts", alertsData);
    }

    // Priority 2: Participant cards (high)
    const participantsData = await fetchSentimentComponent("participants", meetingId, accessToken);
    if (participantsData) {
      onUpdate("participants", participantsData);
    }

    // Priority 3: Custom goals (high)
    const customGoalsData = await fetchSentimentComponent("custom-goals", meetingId, accessToken);
    if (customGoalsData) {
      onUpdate("custom-goals", customGoalsData);
    }

    // Priority 4: Buying signals (medium)
    const buyingSignalsData = await fetchSentimentComponent("buying-signals", meetingId, accessToken);
    if (buyingSignalsData) {
      onUpdate("buying-signals", buyingSignalsData);
    }

    // Priority 5: MEDPIC (lower)
    const medpicData = await fetchSentimentComponent("medpic", meetingId, accessToken);
    if (medpicData) {
      onUpdate("medpic", medpicData);
    }

    // Priority 6: Tracked tasks (lower)
    const trackedTasksData = await fetchSentimentComponent("tracked-tasks", meetingId, accessToken);
    if (trackedTasksData) {
      onUpdate("tracked-tasks", trackedTasksData);
    }

    console.log("Sentiment cycle completed");
  } catch (error) {
    console.error("Error in sentiment fetching:", error);
  }
};