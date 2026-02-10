import React, { useState, useEffect, useCallback } from "react";
import {
  FileSearch,
  Loader,
  AlertCircle,
  ChevronDown,
  FileText,
  Globe,
} from "lucide-react";
import HelpChatWidget from "../../HelpChatWidget"; // Adjust path if necessary
import { useAuth } from "../../../AuthContext"; // Adjust path if necessary
import { api } from "../api";
import { Source, Chunk } from "../types";

// --- Sub-Component: SourceChunksViewer ---
const SourceChunksViewer = ({ sourceId }: { sourceId: string }) => {
  const { session } = useAuth();
  const [chunks, setChunks] = useState<Chunk[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const CHUNKS_PER_PAGE = 10;

  const loadChunks = useCallback(
    async (pageNum: number) => {
      setIsLoading(true);
      setError(null);
      try {
        const newChunks = await api.fetchChunksForSource(
          sourceId,
          pageNum,
          CHUNKS_PER_PAGE,
          session?.access_token
        );
        if (newChunks.length < CHUNKS_PER_PAGE) {
          setHasMore(false);
        }
        setChunks((prev) =>
          pageNum === 1 ? newChunks : [...prev, ...newChunks]
        );
        setPage(pageNum);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setIsLoading(false);
      }
    },
    [sourceId, session?.access_token]
  );

  useEffect(() => {
    if (session) {
      loadChunks(1);
    }
  }, [loadChunks, session]);

  return (
    <div className="p-6 bg-gray-50/50 dark:bg-gray-900/50 border-t border-gray-100 dark:border-gray-700">
      <div className="space-y-4 max-h-96 overflow-y-auto pr-4 custom-scrollbar">
        {chunks.map((chunk, index) => (
          <div
            key={chunk.id}
            className="p-4 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 transition-colors"
          >
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-mono text-gray-500 bg-gray-100 dark:bg-gray-700 dark:text-gray-400 px-2 py-1 rounded">
                Chunk #{index + 1}
              </p>
              <p className="text-xs text-gray-400 dark:text-gray-500 font-mono">
                ID: ...{chunk.id.slice(-8)}
              </p>
            </div>
            <p className="text-sm text-gray-800 dark:text-gray-300 whitespace-pre-wrap leading-relaxed">
              {chunk.content}
            </p>
          </div>
        ))}
      </div>

      {error && (
        <div className="text-center p-4 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800/50 text-red-600 dark:text-red-300 text-sm rounded-lg mt-4">
          {error}
        </div>
      )}

      {hasMore && !isLoading && (
        <div className="mt-6 text-center">
          <button
            onClick={() => loadChunks(page + 1)}
            className="px-5 py-2 text-sm font-medium text-blue-600 bg-blue-50 dark:bg-blue-900/30 dark:text-blue-300 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
          >
            Load More Chunks
          </button>
        </div>
      )}
      {isLoading && (
        <div className="flex justify-center items-center h-20">
          <Loader className="w-6 h-6 animate-spin text-blue-600" />
        </div>
      )}

      {!isLoading && chunks.length === 0 && !error && (
        <div className="text-center py-8">
          <div className="w-12 h-12 bg-gray-100 dark:bg-gray-700/50 rounded-full flex items-center justify-center mx-auto mb-3">
            <FileSearch className="w-6 h-6 text-gray-400" />
          </div>
          <p className="text-gray-500 dark:text-gray-400 font-medium">
            No chunks found
          </p>
          <p className="text-gray-400 dark:text-gray-500 text-sm mt-1">
            This source may not have been processed yet.
          </p>
        </div>
      )}
    </div>
  );
};

// --- Main Page Component ---
const BrowsePage = () => {
  const { session } = useAuth();
  const [sources, setSources] = useState<Source[]>([]);
  const [isLoadingSources, setIsLoadingSources] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedSourceId, setExpandedSourceId] = useState<string | null>(null);

  useEffect(() => {
    const fetchAllSources = async () => {
      if (!session) return;
      setIsLoadingSources(true);
      setError(null);
      try {
        const docsPromise = api.fetchDocuments(session.access_token);
        const sitesPromise = api.fetchWebsites(session.access_token);
        const [docs, sites] = await Promise.all([docsPromise, sitesPromise]);
        setSources(
          [...docs, ...sites].sort((a, b) =>
            a.filename.localeCompare(b.filename)
          )
        );
      } catch (err: any) {
        setError(err.message);
      } finally {
        setIsLoadingSources(false);
      }
    };
    fetchAllSources();
  }, [session]);

  const toggleSource = (sourceId: string) => {
    setExpandedSourceId((prevId) => (prevId === sourceId ? null : sourceId));
  };

  if (isLoadingSources) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center p-6 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800/50 text-red-700 dark:text-red-300 rounded-xl">
        <AlertCircle className="w-8 h-8 mx-auto mb-2 text-red-500" />
        <p className="font-medium">Error loading sources</p>
        <p className="text-sm mt-1">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <HelpChatWidget />
      {sources.map((source) => (
        <div
          key={source.id}
          className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-sm hover:shadow-md transition-all duration-200 overflow-hidden"
        >
          <button
            className="w-full p-5 text-left flex items-center justify-between hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
            onClick={() => toggleSource(source.id)}
          >
            <div className="flex items-center space-x-4">
              <div
                className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${
                  source.url.startsWith("gcs:")
                    ? "bg-blue-50 dark:bg-blue-900/40"
                    : "bg-emerald-50 dark:bg-emerald-900/40"
                }`}
              >
                {source.url.startsWith("gcs:") ? (
                  <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                ) : (
                  <Globe className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                )}
              </div>
              <div>
                <h2
                  className="text-lg font-semibold text-gray-800 dark:text-gray-200 truncate"
                  title={source.filename}
                >
                  {source.filename}
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                  Created {new Date(source.created_at).toLocaleDateString()}
                </p>
              </div>
            </div>
            <ChevronDown
              className={`w-5 h-5 text-gray-400 transition-transform transform ${
                expandedSourceId === source.id ? "rotate-180" : ""
              }`}
            />
          </button>
          {expandedSourceId === source.id && (
            <SourceChunksViewer sourceId={source.id} />
          )}
        </div>
      ))}

      {sources.length === 0 && (
        <div className="text-center py-16 bg-gray-100/50 dark:bg-gray-800/50 rounded-xl">
          <div className="w-16 h-16 bg-white dark:bg-gray-700 border dark:border-gray-600 rounded-full flex items-center justify-center mx-auto mb-4">
            <FileSearch className="w-8 h-8 text-gray-400" />
          </div>
          <p className="text-gray-600 dark:text-gray-300 font-medium text-lg">
            No sources found
          </p>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">
            Upload documents or add websites to browse their chunks.
          </p>
        </div>
      )}
    </div>
  );
};

export default BrowsePage;