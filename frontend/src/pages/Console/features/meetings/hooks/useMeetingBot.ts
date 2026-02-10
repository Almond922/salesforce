import { useState, useEffect, useCallback, useRef } from "react";
import { fetchEventSource } from "@microsoft/fetch-event-source";
import { useAuth } from "../../../../../AuthContext"; // Adjust path as needed
import { useBotId } from "../../../../../BotIdContext"; // Adjust path as needed
import { meetingApi } from "../api";
import { INITIAL_SENTIMENT_DATA } from "../constants";
import { SentimentData, BotStatus, TranscriptSegment } from "../types";

export const useMeetingBot = () => {
  const { session } = useAuth();
  const { botId, setBotId } = useBotId();

  const [meetingUrl, setMeetingUrl] = useState<string>(
    sessionStorage.getItem("spikedai_meeting_url") || ""
  );
  const [isBotRunning, setIsBotRunning] = useState<boolean>(
    sessionStorage.getItem("spikedai_is_bot_running") === "true"
  );
  const [status, setStatus] = useState<BotStatus>(isBotRunning ? "running" : "idle");
  const [sentimentData, setSentimentData] = useState<SentimentData>(INITIAL_SENTIMENT_DATA);
  const [transcript, setTranscript] = useState<TranscriptSegment[]>([]);
  const [error, setError] = useState<string | null>(null);

  const sseAbortController = useRef<AbortController | null>(null);

  // Persistence
  useEffect(() => {
    sessionStorage.setItem("spikedai_meeting_url", meetingUrl);
    sessionStorage.setItem("spikedai_is_bot_running", String(isBotRunning));
  }, [meetingUrl, isBotRunning]);

  // Connect Bot
  const connectBot = useCallback(async () => {
    if (!meetingUrl || !session?.access_token) return;
    setStatus("starting");
    setError(null);
    try {
      const data = await meetingApi.startBot(meetingUrl, session.access_token);
      setBotId(data.id);
      setIsBotRunning(true);
      setStatus("running");
    } catch (err: any) {
      console.error("Start Bot Error:", err);
      setError(err.message);
      setStatus("error");
    }
  }, [meetingUrl, session, setBotId]);

  // Disconnect Bot
  const disconnectBot = useCallback(async () => {
    if (sseAbortController.current) {
      sseAbortController.current.abort();
      sseAbortController.current = null;
    }
    
    if (botId && session?.access_token) {
      setStatus("stopping");
      try {
        await meetingApi.stopBot(botId, session.access_token);
      } catch (e) {
        console.warn("Bot already stopped or not found");
      }
    }
    
    setIsBotRunning(false);
    setStatus("idle");
    setBotId(null);
    setTranscript([]);
    setSentimentData(INITIAL_SENTIMENT_DATA);
  }, [botId, session, setBotId]);

  // 1. Transcription SSE
  useEffect(() => {
    if (!isBotRunning || !botId || !session?.access_token) return;

    const startSse = async () => {
      if (sseAbortController.current) sseAbortController.current.abort();
      sseAbortController.current = new AbortController();

      const url = meetingApi.getTranscriptSseUrl(botId);

      await fetchEventSource(url, {
        method: "GET",
        headers: { Authorization: `Bearer ${session.access_token}` },
        signal: sseAbortController.current.signal,
        openWhenHidden: true,
        onmessage(ev) {
          try {
            const data = JSON.parse(ev.data);
            const newSegment: TranscriptSegment = {
              id: Date.now() + Math.random(),
              speaker: data.speaker || "Unknown",
              text: data.text,
              start: data.start || 0,
              end: data.end || 0,
              language: "en",
              created_at: new Date().toISOString(),
              absolute_start_time: new Date().toISOString(),
              absolute_end_time: new Date().toISOString()
            };
            setTranscript((prev) => [...prev, newSegment]);
          } catch (e) {
            console.error("SSE Parse Error", e);
          }
        },
      });
    };

    startSse();
    return () => {
      if (sseAbortController.current) sseAbortController.current.abort();
    };
  }, [isBotRunning, botId, session]);

  // 2. Sentiment Polling (8s interval as seen in your file)
  useEffect(() => {
    if (!isBotRunning || !botId || !session?.access_token) return;

    const interval = setInterval(async () => {
      try {
        const data = await meetingApi.fetchSentimentData(botId, session.access_token);
        setSentimentData((prev) => ({
          ...prev,
          ...data,
          transcript: transcript, // Prefer SSE transcript if available
        }));
      } catch (e) {
        console.error("Sentiment Poll Error", e);
      }
    }, 8000);

    return () => clearInterval(interval);
  }, [isBotRunning, botId, session, transcript]);

  return {
    meetingUrl,
    setMeetingUrl,
    isBotRunning,
    status,
    error,
    sentimentData: { ...sentimentData, transcript },
    connectBot,
    disconnectBot,
  };
};