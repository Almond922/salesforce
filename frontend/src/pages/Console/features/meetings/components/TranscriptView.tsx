import React, { useEffect, useRef } from "react";
import { User, Clock } from "lucide-react";
import { TranscriptSegment } from "../types";

export const TranscriptView: React.FC<{ transcript: TranscriptSegment[] }> = ({ transcript }) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [transcript.length]);

  return (
    <div className="flex flex-col h-full bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700">
      <div className="p-4 border-b dark:border-gray-700">
        <h3 className="font-semibold text-gray-800 dark:text-white flex items-center gap-2">
          <Clock className="w-4 h-4 text-blue-500" />
          Live Transcript ({transcript.length})
        </h3>
      </div>
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
        {transcript.length === 0 ? (
          <div className="text-center text-gray-400 mt-10">Waiting for speech...</div>
        ) : (
          transcript.map((seg) => (
            <div key={seg.id} className="flex gap-3">
              <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 flex-shrink-0">
                <User size={14} />
              </div>
              <div>
                <div className="text-xs text-gray-500 font-medium mb-1">
                  {seg.speaker} • {new Date(seg.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                </div>
                <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
                  {seg.text}
                </p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};