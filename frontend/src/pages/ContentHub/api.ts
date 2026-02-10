import {
  Source,
  Chunk,
  SettingsModel,
  ProfileRequestV2,
  JobResponse,
  JobStatusResponseV2,
  RecrawlSchedule,
} from "./types";

export const API_BASE_URL = "https://spikedai-production-application-409019309412.us-central1.run.app";
export const PROFILES_API_BASE_URL =
  "https://spikedai-production-application-409019309412.us-central1.run.app/api/profiles";

export const api = {
  getHeaders: (token: string | undefined) => {
    const headers: HeadersInit = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = `Bearer ${token}`;
    return headers;
  },

  fetchDocuments: async (token?: string): Promise<Source[]> => {
    const res = await fetch(`${API_BASE_URL}/documents`, {
      headers: api.getHeaders(token),
    });
    if (!res.ok) throw new Error("Failed to fetch documents.");
    return res.json();
  },

  fetchWebsites: async (token?: string): Promise<Source[]> => {
    const res = await fetch(`${API_BASE_URL}/websites`, {
      headers: api.getHeaders(token),
    });
    if (!res.ok) throw new Error("Failed to fetch websites.");
    return res.json();
  },

  updateSource: async (
    sourceId: string,
    data: { description?: string; spaces?: string[] },
    token?: string
  ): Promise<Source> => {
    const res = await fetch(`${API_BASE_URL}/sources/${sourceId}`, {
      method: "PATCH",
      headers: api.getHeaders(token),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || "Failed to update source.");
    }
    return res.json();
  },

  uploadDocument: async (
    file: File,
    description: string | null,
    spaces: string[],
    useFocus: boolean,
    token?: string
  ): Promise<any> => {
    const formData = new FormData();
    formData.append("file", file);
    if (description) formData.append("description", description);
    if (spaces.length > 0) formData.append("spaces", spaces.join(","));
    formData.append("use_focus", String(useFocus));

    const headers = api.getHeaders(token);
    delete (headers as any)["Content-Type"];

    const res = await fetch(`${API_BASE_URL}/upload`, {
      method: "POST",
      headers,
      body: formData,
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || "Upload failed");
    }
    return res.json();
  },

  crawlWebsite: async (
    url: string,
    description: string | null,
    spaces: string[],
    useFocus: boolean,
    token?: string
  ): Promise<any> => {
    const res = await fetch(`${API_BASE_URL}/crawl`, {
      method: "POST",
      headers: api.getHeaders(token),
      body: JSON.stringify({
        url,
        description,
        spaces,
        use_focus: useFocus,
      }),
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || "Crawl failed");
    }
    return res.json();
  },

  recrawlSource: async (
    sourceId: string,
    schedule: RecrawlSchedule,
    token?: string
  ): Promise<any> => {
    const res = await fetch(`${API_BASE_URL}/sources/${sourceId}/recrawl`, {
      method: "PATCH",
      headers: api.getHeaders(token),
      body: JSON.stringify({ schedule }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || "Failed to initiate recrawl.");
    }
    return res.json();
  },

  deleteSource: async (sourceId: string, token?: string): Promise<void> => {
    const res = await fetch(`${API_BASE_URL}/documents/${sourceId}`, {
      method: "DELETE",
      headers: api.getHeaders(token),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || "Failed to delete source.");
    }
  },

  fetchChunksForSource: async (
    sourceId: string,
    page: number,
    pageSize: number,
    token?: string
  ): Promise<Chunk[]> => {
    const res = await fetch(
      `${API_BASE_URL}/sources/${sourceId}/chunks?page=${page}&page_size=${pageSize}`,
      { headers: api.getHeaders(token) }
    );
    if (!res.ok) throw new Error("Failed to fetch chunks.");
    return res.json();
  },

  fetchSettings: async (token?: string): Promise<SettingsModel> => {
    const res = await fetch(`${API_BASE_URL}/settings`, {
      headers: api.getHeaders(token),
    });

    if (!res.ok) {
      if (res.status === 404) {
        return {
          botName: "SpikedAI",
          selectedPersona: "balanced",
          selectedAnswerStyles: [],
          customPrompt: "",
          meetingDomains: [],
          questionPrompt:
            "Analyze the user's message. If it is a direct question, a request for information, or implies a lack of knowledge, classify it as 'QUESTION'. Otherwise, classify it as 'STATEMENT'.",
        };
      }
      throw new Error(`HTTP error ${res.status}`);
    }

    const data = await res.json();
    if (!data.questionPrompt) {
      data.questionPrompt =
        "Analyze the user's message. If it is a direct question, a request for information, or implies a lack of knowledge, classify it as 'QUESTION'. Otherwise, classify it as 'STATEMENT'.";
    }
    return data;
  },

  saveSettings: async (settings: SettingsModel, token?: string) => {
    const res = await fetch(`${API_BASE_URL}/settings`, {
      method: "POST",
      headers: api.getHeaders(token),
      body: JSON.stringify(settings),
    });
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    return res.json();
  },

  startProfileGenerationV2: async (
    request: ProfileRequestV2,
    token?: string
  ): Promise<JobResponse> => {
    const res = await fetch(`${PROFILES_API_BASE_URL}/v2/start`, {
      method: "POST",
      headers: api.getHeaders(token),
      body: JSON.stringify(request),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || "Failed to start job.");
    }
    return res.json();
  },

  getProfileJobStatusV2: async (
    jobId: string,
    token?: string
  ): Promise<JobStatusResponseV2> => {
    const res = await fetch(`${PROFILES_API_BASE_URL}/v2/status/${jobId}`, {
      headers: api.getHeaders(token),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || "Failed to fetch job status.");
    }
    return res.json();
  },

  summarizeJobV2: async (
    jobId: string,
    token?: string
  ): Promise<JobStatusResponseV2> => {
    const res = await fetch(`${PROFILES_API_BASE_URL}/v2/summarize/${jobId}`, {
      method: "POST",
      headers: api.getHeaders(token),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || "Failed to summarize job.");
    }
    return res.json();
  },

  getProfileHistory: async (
    token?: string,
    limit = 20,
    offset = 0
  ): Promise<any> => {
    const res = await fetch(
      `${PROFILES_API_BASE_URL}/v2/history?limit=${limit}&offset=${offset}`,
      { headers: api.getHeaders(token), cache: "no-store" }
    );
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || "Failed to fetch profile history.");
    }
    return res.json();
  },

  getProfile: async (jobId: string, token?: string): Promise<any> => {
    const res = await fetch(
      `${PROFILES_API_BASE_URL}/v2/history/${jobId}`,
      { headers: api.getHeaders(token) }
    );
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || "Failed to fetch profile.");
    }
    return res.json();
  },

  updateUserConfig: async (
    config: Record<string, any>,
    token?: string
  ): Promise<any> => {
    try {
      const currentSettings = await api.fetchSettings(token);

      if (config.strategic_keywords) {
        delete (currentSettings as any)["strategicKeywords"];
        delete (currentSettings as any)["strategic_keywords"];
      }

      if (config.executive_snapshot) {
        delete (currentSettings as any)["executiveSnapshot"];
        delete (currentSettings as any)["executive_snapshot"];
      }

      const mergedSettings = {
        ...currentSettings,
        ...config,
      };

      const response = await fetch(`${API_BASE_URL}/settings`, {
        method: "POST",
        headers: api.getHeaders(token),
        body: JSON.stringify(mergedSettings),
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.detail || "Failed to update user configuration.");
      }
      return response.json();
    } catch (error) {
      console.error("Error in updateUserConfig:", error);
      throw error;
    }
  },
};