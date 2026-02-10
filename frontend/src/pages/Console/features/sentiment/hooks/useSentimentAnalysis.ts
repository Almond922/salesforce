import { useState, useEffect, useCallback, useRef } from 'react';
import { SentimentData, CriticalAlert, MedpicCategoryKey } from '../types';
import { 
  fetchSentimentDataStaggered,
  acknowledgeCriticalAlert,
  fetchParticipantDetails,
  analyzeMedpicCategory,
  navigateMedpicQnA,
  sendTranscriptToSentimentBackend
} from '../api';
import { INITIAL_SENTIMENT_DATA, SENTIMENT_POLLING_INTERVALS } from '../constants';

interface UseSentimentAnalysisProps {
  session: any;
  botId: string | null;
  isBotRunning: boolean;
  transcript: any[];
}

export const useSentimentAnalysis = ({ 
  session, 
  botId, 
  isBotRunning,
  transcript 
}: UseSentimentAnalysisProps) => {
  // Sentiment Data State
  const [sentimentData, setSentimentData] = useState<SentimentData>(INITIAL_SENTIMENT_DATA);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Participant Details States
  const [selectedParticipant, setSelectedParticipant] = useState<string | null>(null);
  const [participantDetails, setParticipantDetails] = useState<any>(null);
  const [loadingParticipantDetails, setLoadingParticipantDetails] = useState(false);
  
  // MEDPIC States
  const [analyzingCategory, setAnalyzingCategory] = useState<string | null>(null);
  const [categoryAnalyses, setCategoryAnalyses] = useState<Record<string, any>>({});
  
  // Alert States
  const [acknowledgingAlert, setAcknowledgingAlert] = useState<string | null>(null);
  
  // Polling Refs
  const pollingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const lastTranscriptIndexRef = useRef(0);

  // Update Sentiment Component
  const updateSentimentComponent = useCallback((component: string, data: any) => {
    setSentimentData(prev => {
      const updated = { ...prev };
      
      switch (component) {
        case 'alerts':
          updated.critical_alerts = data.critical_alerts || [];
          break;
        case 'participants':
          updated.participant_cards = data.participant_cards || [];
          updated.engagement_scores = data.engagement_scores || [];
          break;
        case 'buying-signals':
          updated.buying_signals = data.buying_signals || prev.buying_signals;
          break;
        case 'health':
          updated.conversation_health = data.conversation_health || prev.conversation_health;
          break;
        case 'medpic':
          updated.medpic_progress = data.medpic_progress || prev.medpic_progress;
          break;
        case 'custom-goals':
          updated.custom_goals_progress = data.custom_goals_progress || [];
          break;
        case 'tracked-tasks':
          updated.tracked_tasks_progress = data.tracked_tasks_progress || [];
          break;
        default:
          break;
      }
      
      updated.last_updated = new Date().toISOString();
      return updated;
    });
  }, []);

  // Fetch Sentiment Data
  const fetchSentiment = useCallback(async () => {
    if (!botId || !session?.access_token || !isBotRunning) return;
    
    setIsLoading(true);
    setError(null);
    
    try {
      await fetchSentimentDataStaggered(
        botId, 
        session.access_token,
        updateSentimentComponent
      );
    } catch (err) {
      console.error('Error fetching sentiment:', err);
      setError('Failed to fetch sentiment analysis');
    } finally {
      setIsLoading(false);
    }
  }, [botId, session, isBotRunning, updateSentimentComponent]);

  // Acknowledge Alert
  const acknowledgeAlert = useCallback(async (alertId: string) => {
    if (!session?.access_token) return;
    
    setAcknowledgingAlert(alertId);
    
    try {
      const success = await acknowledgeCriticalAlert(alertId, session.access_token);
      
      if (success) {
        setSentimentData(prev => ({
          ...prev,
          critical_alerts: prev.critical_alerts.map(alert =>
            alert.id === alertId ? { ...alert, acknowledged: true } : alert
          )
        }));
      }
    } catch (error) {
      console.error('Error acknowledging alert:', error);
    } finally {
      setAcknowledgingAlert(null);
    }
  }, [session]);

  // Fetch Participant Details
  const fetchParticipant = useCallback(async (
    speaker: string, 
    detailType: 'buying-signals' | 'concerns' | 'detailed-recommendation'
  ) => {
    if (!botId || !session?.access_token) return;
    
    setLoadingParticipantDetails(true);
    setSelectedParticipant(speaker);
    
    try {
      const details = await fetchParticipantDetails(
        speaker,
        detailType,
        botId,
        session.access_token
      );
      
      setParticipantDetails(details);
    } catch (error) {
      console.error('Error fetching participant details:', error);
      setParticipantDetails(null);
    } finally {
      setLoadingParticipantDetails(false);
    }
  }, [botId, session]);

  // Analyze MEDPIC Category
  const analyzeMedpic = useCallback(async (category: string) => {
    if (!botId || !session?.access_token) return;
    
    setAnalyzingCategory(category);
    
    try {
      const analysis = await analyzeMedpicCategory(category, botId, session.access_token);
      
      if (analysis) {
        setCategoryAnalyses(prev => ({
          ...prev,
          [category]: analysis
        }));
      }
    } catch (error) {
      console.error('Error analyzing MEDPIC category:', error);
    } finally {
      setAnalyzingCategory(null);
    }
  }, [botId, session]);

  // Navigate MEDPIC Q&A
  const navigateMedpic = useCallback(async (
    category: MedpicCategoryKey,
    direction: 'next' | 'previous'
  ) => {
    if (!botId || !session?.access_token) return;
    
    try {
      const result = await navigateMedpicQnA(category, direction, botId, session.access_token);
      
      if (result && result.medpic_progress) {
        setSentimentData(prev => ({
          ...prev,
          medpic_progress: result.medpic_progress
        }));
      }
    } catch (error) {
      console.error('Error navigating MEDPIC:', error);
    }
  }, [botId, session]);

  // Stream Transcript to Backend
  const streamTranscript = useCallback(async () => {
    if (!botId || !session?.access_token || !isBotRunning) return;
    
    const newSegments = transcript.slice(lastTranscriptIndexRef.current);
    
    if (newSegments.length === 0) return;
    
    for (const segment of newSegments) {
      try {
        await sendTranscriptToSentimentBackend(
          {
            text: segment.text,
            speaker: segment.speaker || 'Unknown',
            timestamp: segment.absolute_start_time || new Date().toISOString()
          },
          botId,
          session.access_token
        );
      } catch (error) {
        console.error('Error streaming transcript segment:', error);
      }
    }
    
    lastTranscriptIndexRef.current = transcript.length;
  }, [botId, session, isBotRunning, transcript]);

  // Reset Sentiment
  const resetSentiment = useCallback(() => {
    setSentimentData(INITIAL_SENTIMENT_DATA);
    setCategoryAnalyses({});
    setSelectedParticipant(null);
    setParticipantDetails(null);
    lastTranscriptIndexRef.current = 0;
  }, []);

  // Polling Effect
  useEffect(() => {
    if (isBotRunning && botId && session?.access_token) {
      // Initial fetch
      fetchSentiment();
      
      // Set up polling
      pollingIntervalRef.current = setInterval(
        fetchSentiment,
        SENTIMENT_POLLING_INTERVALS.PARTICIPANT_CARDS
      );
      
      return () => {
        if (pollingIntervalRef.current) {
          clearInterval(pollingIntervalRef.current);
        }
      };
    }
  }, [isBotRunning, botId, session, fetchSentiment]);

  // Transcript Streaming Effect
  useEffect(() => {
    if (isBotRunning && botId && transcript.length > 0) {
      streamTranscript();
    }
  }, [isBotRunning, botId, transcript, streamTranscript]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
      }
    };
  }, []);

  return {
    // Data
    sentimentData,
    isLoading,
    error,
    
    // Participant Details
    selectedParticipant,
    setSelectedParticipant,
    participantDetails,
    loadingParticipantDetails,
    
    // MEDPIC
    analyzingCategory,
    categoryAnalyses,
    
    // Alerts
    acknowledgingAlert,
    
    // Actions
    fetchSentiment,
    acknowledgeAlert,
    fetchParticipant,
    analyzeMedpic,
    navigateMedpic,
    resetSentiment,
    updateSentimentComponent
  };
};
