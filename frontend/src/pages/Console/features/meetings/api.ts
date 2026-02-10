const BASE_URL =
  import.meta.env.VITE_RECALL_API_URL ||
  import.meta.env.VITE_API_URL ||
  "https://recall-backend-production-409019309412.us-central1.run.app";

export const meetingApi = {
  async startBot(meetingUrl: string, token: string) {
    const response = await fetch(`${BASE_URL}/start`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ meeting_url: meetingUrl }),
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.detail || "Failed to start bot");
    }
    return response.json(); // Returns { id: "bot_id_..." }
  },

  async stopBot(botId: string, token: string) {
    const response = await fetch(`${BASE_URL}/remove-bot/${encodeURIComponent(botId)}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error("Failed to stop bot");
    return response.json();
  },

  async fetchSentimentData(botId: string, token: string) {
    const response = await fetch(`${BASE_URL}/sentiment/${botId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error("Failed to fetch sentiment");
    return response.json();
  },

  getTranscriptSseUrl(botId: string) {
    return `${BASE_URL}/transcripts/${encodeURIComponent(botId)}`;
  }
};