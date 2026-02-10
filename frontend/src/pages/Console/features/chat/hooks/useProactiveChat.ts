import { useState, useEffect, useRef } from 'react';

const service_url_base = "https://spikedai-production-application-409019309412.us-central1.run.app";

interface UseProactiveChatProps {
  session: any;
  isBotRunning: boolean;
  isAutoMode: boolean;
  autoAnswerEnabled: boolean;
  transcriptText: string[]; // Sliding window of recent text
  onQuestionDetected: (question: string) => void; // Callback when a question is confirmed
  onSuggestionDetected: (question: string) => void; // Callback for manual suggestions
}

export const useProactiveChat = ({
  session,
  isBotRunning,
  isAutoMode,
  autoAnswerEnabled,
  transcriptText,
  onQuestionDetected,
  onSuggestionDetected
}: UseProactiveChatProps) => {
  const [questionProcessingQueue, setQuestionProcessingQueue] = useState<string[]>([]);
  const [processedQuestions, setProcessedQuestions] = useState<string[]>([]);
  const [questionCooldown, setQuestionCooldown] = useState<Map<string, number>>(new Map());
  const [isDetecting, setIsDetecting] = useState(false);
  const [lastAnalyzed, setLastAnalyzed] = useState<string>("");

  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  // Helper: Check if question was recently asked
  const isQuestionInCooldown = (question: string): boolean => {
    const normalized = question.toLowerCase().trim();
    const lastAsked = questionCooldown.get(normalized);
    if (!lastAsked) return false;
    // 1 minute cooldown
    return (Date.now() - lastAsked) < 60000;
  };

  const detectQuestion = async (text: string) => {
    if (!session || !text || text.length < 10) return null;
    
    try {
      const response = await fetch(`${service_url_base}/detect-question-new`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ message: text }),
      });
      
      if (!response.ok) return null;
      return await response.json(); // returns { is_question: boolean, question?: string }
    } catch (error) {
      console.error("Error detecting question:", error);
      return null;
    }
  };

  const processText = async () => {
    const currentText = transcriptText.join(" ");
    if (currentText === lastAnalyzed || isDetecting) return;
    
    setIsDetecting(true);
    
    try {
      const result = await detectQuestion(currentText);
      
      if (result?.is_question && result.question) {
        const q = result.question;
        const normalized = q.toLowerCase().trim();

        const alreadyProcessed = processedQuestions.some(pq => pq.toLowerCase().trim() === normalized);
        const inCooldown = isQuestionInCooldown(q);
        const inQueue = questionProcessingQueue.some(pq => pq.toLowerCase().trim() === normalized);

        if (!alreadyProcessed && !inCooldown && !inQueue) {
          if (isAutoMode && autoAnswerEnabled) {
            // Auto Mode: Queue it for answering
            setQuestionProcessingQueue(prev => [...prev, q]);
          } else {
            // Manual Mode: Suggest it
            onSuggestionDetected(q);
          }
        }
      }
      setLastAnalyzed(currentText);
    } finally {
      setIsDetecting(false);
    }
  };

  // Background Detection Loop
  useEffect(() => {
    if (isBotRunning) {
      intervalRef.current = setInterval(processText, 2000); // Check every 2s
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isBotRunning, transcriptText, isAutoMode]);

  // Queue Processing Loop (Auto Mode)
  useEffect(() => {
    if (questionProcessingQueue.length > 0 && autoAnswerEnabled) {
      const q = questionProcessingQueue[0];
      
      // Update state before firing callback to prevent duplicates
      setQuestionProcessingQueue(prev => prev.slice(1));
      setProcessedQuestions(prev => [...prev, q]);
      setQuestionCooldown(prev => new Map(prev).set(q.toLowerCase().trim(), Date.now()));
      
      // Fire callback to main app to ask the question
      onQuestionDetected(q);
    }
  }, [questionProcessingQueue, autoAnswerEnabled, onQuestionDetected]);

  // Cleanup old cooldowns periodically
  useEffect(() => {
    const cleanup = setInterval(() => {
      const oneHourAgo = Date.now() - 3600000;
      setQuestionCooldown(prev => {
        const next = new Map();
        for (const [k, v] of prev.entries()) {
          if (v > oneHourAgo) next.set(k, v);
        }
        return next;
      });
    }, 600000); // 10 mins

    return () => clearInterval(cleanup);
  }, []);

  return {
    isDetecting
  };
};