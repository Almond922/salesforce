import { useState, useEffect, useRef } from 'react';

interface UseSpeechRecognitionProps {
  onResult: (transcript: string, isFinal: boolean) => void;
  onEnd?: () => void;
  onError?: (error: string) => void;
}

export const useSpeechRecognition = ({ onResult, onEnd, onError }: UseSpeechRecognitionProps) => {
  const [isListening, setIsListening] = useState(false);
  const [isSupported, setIsSupported] = useState(false);
  const [error, setError] = useState<string>("");
  const recognitionRef = useRef<any>(null);
  const micTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if ("webkitSpeechRecognition" in window || "SpeechRecognition" in window) {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      const instance = new SpeechRecognition();

      instance.continuous = true;
      instance.interimResults = true;
      instance.lang = "en-US";
      instance.maxAlternatives = 1;

      instance.onstart = () => {
        setIsListening(true);
        setError("");
      };

      instance.onresult = (event: any) => {
        let interim = "";
        let final = "";

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            final += transcript;
          } else {
            interim += transcript;
          }
        }
        
        // Pass both final and interim results up
        if (final) onResult(final, true);
        if (interim) onResult(interim, false);
      };

      instance.onerror = (event: any) => {
        console.error("Speech recognition error:", event.error);
        setIsListening(false);
        
        let msg = "Speech recognition error.";
        switch (event.error) {
          case "no-speech": msg = "No speech detected."; break;
          case "audio-capture": msg = "Microphone not accessible."; break;
          case "not-allowed": msg = "Microphone access denied."; break;
          case "network": msg = "Network error."; break;
        }
        setError(msg);
        if (onError) onError(msg);
      };

      instance.onend = () => {
        setIsListening(false);
        if (onEnd) onEnd();
      };

      recognitionRef.current = instance;
      setIsSupported(true);
    } else {
      setIsSupported(false);
    }

    return () => {
      if (micTimeoutRef.current) clearTimeout(micTimeoutRef.current);
      if (recognitionRef.current) recognitionRef.current.stop();
    };
  }, []);

  const startListening = () => {
    if (recognitionRef.current && !isListening) {
      try {
        recognitionRef.current.start();
        // Auto-stop after 10 seconds of silence/inactivity safety valve
        micTimeoutRef.current = setTimeout(() => {
          if (isListening) stopListening();
        }, 10000); 
      } catch (err) {
        console.error("Error starting speech:", err);
      }
    }
  };

  const stopListening = () => {
    if (recognitionRef.current && isListening) {
      recognitionRef.current.stop();
      if (micTimeoutRef.current) clearTimeout(micTimeoutRef.current);
    }
  };

  const toggleListening = () => {
    if (isListening) stopListening();
    else startListening();
  };

  return {
    isListening,
    isSupported,
    error,
    startListening,
    stopListening,
    toggleListening
  };
};