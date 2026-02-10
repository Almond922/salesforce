import {
  DB_NAME,
  DB_VERSION,
  QA_HISTORY_STORE,
  TRANSCRIPTS_STORE,
} from "./types.ts";

export const formatSummary = (rawText: string): string => {
  if (!rawText) return rawText;

  const followupIndex = rawText.toLowerCase().indexOf("follow-up questions");
  const cleanText =
    followupIndex > -1 ? rawText.substring(0, followupIndex).trim() : rawText;

  return cleanText
    .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.*?)\*/g, "<strong>$1</strong>")
    .replace(/(\d+\.)/g, "\n$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
};

export const initDB = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;

      if (!db.objectStoreNames.contains(TRANSCRIPTS_STORE)) {
        db.createObjectStore(TRANSCRIPTS_STORE, { keyPath: "meetingId" });
      }

      if (!db.objectStoreNames.contains(QA_HISTORY_STORE)) {
        db.createObjectStore(QA_HISTORY_STORE, {
          keyPath: "id",
          autoIncrement: true,
        });
      }
    };
  });
};

export const saveToIndexedDB = async (storeName: string, data: any, key?: string) => {
  try {
    const db = await initDB();
    const transaction = db.transaction([storeName], "readwrite");
    const store = transaction.objectStore(storeName);

    if (key) {
      store.put({ ...data, meetingId: key });
    } else {
      store.add(data);
    }
  } catch (error) {
    console.error("Error saving to IndexedDB:", error);
  }
};

export const loadFromIndexedDB = async (
  storeName: string,
  key?: string
): Promise<any> => {
  try {
    const db = await initDB();
    const transaction = db.transaction([storeName], "readonly");
    const store = transaction.objectStore(storeName);

    if (key) {
      const request = store.get(key);
      return new Promise((resolve) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
      });
    } else {
      const request = store.getAll();
      return new Promise((resolve) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve([]);
      });
    }
  } catch (error) {
    console.error("Error loading from IndexedDB:", error);
    return key ? null : [];
  }
};

export const saveToSessionStorage = (key: string, data: any) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(data));
  } catch (error) {
    console.error("Error saving to session storage:", error);
  }
};

export const loadFromSessionStorage = (key: string, defaultValue: any = null) => {
  try {
    const data = sessionStorage.getItem(key);
    return data ? JSON.parse(data) : defaultValue;
  } catch (error) {
    console.error("Error loading from session storage:", error);
    return defaultValue;
  }
};

export const extractGoogleMeetId = (url: string): string | null => {
  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.hostname === "meet.google.com") {
      const pathParts = parsedUrl.pathname.split("/").filter((part) => part);
      if (pathParts.length > 0) {
        return pathParts[0];
      }
    }
    return null;
  } catch (e) {
    return null;
  }
};

export const getDefaultDueDate = (days: number = 7): string => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().split("T")[0];
};

export const extractTasksLocally = (
  summary: string,
  dealName: string,
  dealId: string
): any[] => {
  const tasks: any[] = [];

  let textToAnalyze = summary;
  const nextStepsMatch = summary.match(
    /\*\*Next Steps\*\*:?\s*([\s\S]*?)(?=\n\*\*|$)/i
  );
  if (nextStepsMatch) {
    textToAnalyze = nextStepsMatch[1].trim();
    console.log(`✅ Found Next Steps section in local extraction for ${dealName}`);
  }

  const lines = textToAnalyze.split(/\n+/);

  const priorityKeywords = {
    high: [
      "urgent",
      "asap",
      "immediately",
      "critical",
      "important",
      "must",
      "priority",
      "today",
      "this week",
      "blocking",
    ],
    low: [
      "can",
      "could",
      "might",
      "optional",
      "consider",
      "nice to have",
      "future",
      "eventually",
      "when possible",
    ],
  };

  const categoryPatterns = {
    technical: [
      "technical",
      "development",
      "setup",
      "configure",
      "code",
      "implement",
      "build",
      "deploy",
      "integration",
      "workaround",
      "solution",
    ],
    "follow-up": ["follow up", "follow-up", "call back", "check in", "reach out", "contact"],
    meeting: ["meet", "meeting", "call", "discussion", "sync", "schedule"],
    documentation: ["document", "write", "create doc", "prepare doc", "draft"],
    review: ["review", "check", "verify", "validate", "approve"],
    implementation: ["implement", "execute", "complete", "finish", "deliver"],
  };

  const dueDatePatterns = {
    today: 0,
    tomorrow: 1,
    "this week": 3,
    "next week": 7,
    urgent: 2,
    asap: 2,
    "end of week": 5,
    "end of month": 20,
    "next month": 30,
  } as Record<string, number>;

  lines.forEach((line, index) => {
    const cleanLine = line.replace(/^[\d\.\-\*•\s]+/, "").trim();

    if (!cleanLine || cleanLine.length < 10) return;

    const lowerLine = cleanLine.toLowerCase();

    const isQuestion = /\?/.test(cleanLine);
    const hasActionVerb = /^(resolve|address|investigate|determine|clarify|schedule|send|complete|review|follow up|check|verify|confirm|implement|develop|create|prepare|discuss|analyze|evaluate|assess|identify|explore|research|document|finalize|coordinate|update|provide|ensure|establish|define|plan|execute|monitor|track|manage|support|deliver|test|validate)[\s:]/i.test(
      cleanLine
    );
    const hasActionWords = /(?:will|should|must|need|have to|going to|plan to|needs? to|has to|can you|please|let's|we'll|I'll|are there|how will|what are|who will|when will|where will)/i.test(
      lowerLine
    );
    const inNextStepsSection = nextStepsMatch !== null;

    const isAction =
      isQuestion || hasActionVerb || hasActionWords || (inNextStepsSection && cleanLine.length > 20);

    const isDecision = /(?:decided|was decided|it was decided|agreed that|consensus|approval was given)/.test(
      lowerLine
    );

    if (isAction && !isDecision) {
      const cleanSentence = cleanLine
        .replace(/\*\*/g, "")
        .replace(/\*/g, "")
        .replace(/^[A-Z][a-z]+\s+-\s+/i, "")
        .trim();

      const title =
        cleanSentence.length > 150
          ? cleanSentence.substring(0, 147) + "..."
          : cleanSentence;

      let priority = "Medium";
      let priorityScore = 0;

      for (const keyword of priorityKeywords.high) {
        if (lowerLine.includes(keyword)) {
          priority = "High";
          priorityScore = 2;
          break;
        }
      }

      if (priorityScore === 0) {
        for (const keyword of priorityKeywords.low) {
          if (lowerLine.includes(keyword)) {
            priority = "Low";
            priorityScore = 1;
            break;
          }
        }
      }

      if (priorityScore === 0) {
        const priorityRotation = ["High", "Medium", "Low"];
        priority = priorityRotation[index % 3];
      }

      let category = "task";
      for (const [cat, keywords] of Object.entries(categoryPatterns)) {
        if (keywords.some((kw) => lowerLine.includes(kw))) {
          category = cat;
          break;
        }
      }

      let daysToAdd = 5;
      for (const [phrase, days] of Object.entries(dueDatePatterns)) {
        if (lowerLine.includes(phrase)) {
          daysToAdd = days;
          break;
        }
      }

      if (daysToAdd === 5) {
        if (priority === "High") daysToAdd = 3;
        else if (priority === "Low") daysToAdd = 7;
        else daysToAdd = 5;
      }

      daysToAdd += index % 3;

      tasks.push({
        id: `${dealId}-local-${index}`,
        deal_id: dealId,
        deal_name: dealName,
        title,
        description: cleanSentence,
        assignee: null,
        priority,
        due_date: getDefaultDueDate(daysToAdd),
        category,
      });
    }
  });

  return tasks.slice(0, 10);
};

export const parseNextStepsFromAnalysis = (analysis: string, dealId: string) => {
  console.log("=== PARSING NEW TASKS ===");
  console.log("Analysis text (first 500 chars):", analysis.substring(0, 500));

  const nextStepsMatch = analysis.match(
    /\*\*(New Tasks|Next Steps)[:\*]*\s*([\s\S]*?)(?=\*\*|$)/i
  );

  if (!nextStepsMatch) {
    console.log("❌ No New Tasks section found in analysis");
    return [];
  }

  const nextStepsText = nextStepsMatch[2];
  console.log("✅ Found Next Steps text:", nextStepsText);

  const lines = nextStepsText
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  console.log("📋 Lines found:", lines);

  const tasks = lines
    .map((line, index) => {
      console.log(`Processing line ${index}:`, line);

      let cleanLine = line.replace(/^[\d\-•*]\s*/, "").trim();

      if (cleanLine.length < 10) {
        console.log("  ⏭️ Skipping - too short");
        return null;
      }

      const dashMatch = cleanLine.match(/^([^-]+)\s*-\s*(.+)$/);
      let title = cleanLine;
      let assigneeName = "";

      if (dashMatch) {
        assigneeName = dashMatch[1].trim();
        title = dashMatch[2].trim();
        console.log(`  👤 Assignee: ${assigneeName}, Task: ${title}`);
      } else {
        console.log(`  📝 Plain task: ${title}`);
      }

      let priority = "Normal";
      if (/urgent|critical|asap|immediately/i.test(title)) {
        priority = "High";
      } else if (/low priority|optional|consider/i.test(title)) {
        priority = "Low";
      }

      return {
        id: `${dealId}-task-${index}`,
        title: title.substring(0, 200),
        description: assigneeName
          ? `Assigned to: ${assigneeName}`
          : "Task created from New Tasks",
        priority,
        due_date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
          .toISOString()
          .split("T")[0],
        assignee: assigneeName,
        enabled: true,
      };
    })
    .filter((task) => task !== null);

  console.log("✅ Final parsed tasks:", tasks);
  return tasks;
};
