import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  X,
  Loader,
  FileText,
  AlertCircle,
  RefreshCw,
  MoreHorizontal,
  ExternalLink,
  Trash2,
  Globe,
  Search,
  Plus,
  Folder,
  LayoutGrid,
  List as ListIcon,
  ArrowLeft,
  CheckSquare
} from "lucide-react";
import { saveAs } from "file-saver";
import { api, API_BASE_URL } from "../api";
import { useAuth } from "../../../AuthContext";
import { Source, RecrawlSchedule } from "../types";
import { getSpaceColor, StatusIndicator } from "../components/Shared";

// ... [SpacesInput, EditableField, EditableDescription, EditableSpaces, RecrawlModal remain unchanged] ...
export const SpacesInput = ({
  spaces,
  setSpaces,
  allSpaces,
}: {
  spaces: string[];
  setSpaces: (spaces: string[]) => void;
  allSpaces: string[];
}) => {
  const [inputValue, setInputValue] = useState("");
  const handleAddSpace = (space: string) => {
    const newSpace = space.trim();
    if (newSpace && !spaces.includes(newSpace))
      setSpaces([...spaces, newSpace]);
    setInputValue("");
  };
  const handleRemoveSpace = (spaceToRemove: string) =>
    setSpaces(spaces.filter((s) => s !== spaceToRemove));

  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
        Folders (Optional)
      </label>
      <div className="p-2 border border-gray-200 dark:border-gray-600 rounded-lg min-h-[44px]">
        <div className="flex flex-wrap gap-2 items-center">
          {spaces.map((space) => (
            <span
              key={space}
              className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border ${getSpaceColor(
                space
              )}`}
            >
              {space}
              <button
                onClick={() => handleRemoveSpace(space)}
                className="ml-1.5 text-current hover:text-red-600 transition-colors"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAddSpace(inputValue)}
            placeholder="Add a space..."
            className="flex-grow p-1 border-none focus:ring-0 text-sm bg-transparent"
          />
        </div>
      </div>
    </div>
  );
};

export const EditableField = ({
  label,
  value,
  onSave,
  placeholder,
  children,
}: {
  label: string;
  value: string;
  onSave: (newValue: string) => Promise<void>;
  placeholder: string;
  children: (
    isEditing: boolean,
    text: string,
    setText: (t: string) => void,
    ref: React.RefObject<any>
  ) => React.ReactNode;
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [text, setText] = useState(value);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isEditing) inputRef.current?.focus();
  }, [isEditing]);

  const handleSave = async () => {
    if (text === value) {
      setIsEditing(false);
      return;
    }
    try {
      await onSave(text);
      setIsEditing(false);
    } catch (error) {
      console.error("Failed to save:", error);
    }
  };

  return (
    <div
      className="group"
      onDoubleClick={() => !isEditing && setIsEditing(true)}
    >
      <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
        {label}
      </label>
      {isEditing ? (
        <div className="mt-1">
          {children(isEditing, text, setText, inputRef)}
          <div className="flex space-x-2 mt-2">
            <button
              onClick={handleSave}
              className="px-3 py-1 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700"
            >
              Save
            </button>
            <button
              onClick={() => {
                setText(value);
                setIsEditing(false);
              }}
              className="px-3 py-1 text-xs font-medium text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200 dark:bg-gray-600 dark:text-gray-200 dark:hover:bg-gray-500"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-1 p-2 rounded-lg group-hover:bg-gray-50/80 dark:group-hover:bg-white/5 cursor-pointer min-h-[24px] transition-colors text-sm text-gray-700 dark:text-gray-300">
          {value || (
            <span className="text-gray-400 dark:text-gray-500 italic">
              {placeholder}
            </span>
          )}
        </p>
      )}
    </div>
  );
};

export const EditableDescription = ({
  source,
  onUpdate,
}: {
  source: Source;
  onUpdate: (updatedSource: Source) => void;
}) => {
  const { session } = useAuth();
  return (
    <EditableField
      label="Description"
      value={source.description || ""}
      placeholder="Double-click to add description..."
      onSave={async (newDesc) => {
        await api.updateSource(
          source.id,
          { description: newDesc },
          session?.access_token
        );
        onUpdate({ ...source, description: newDesc });
      }}
    >
      {(isEditing, text, setText, ref) => (
        <textarea
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="w-full p-2 border border-gray-300 dark:border-gray-600 dark:bg-gray-700 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent transition"
          rows={3}
        />
      )}
    </EditableField>
  );
};

export const EditableSpaces = ({
  source,
  onUpdate,
}: {
  source: Source;
  onUpdate: (updatedSource: Source) => void;
}) => {
  const { session } = useAuth();
  const [isEditing, setIsEditing] = useState(false);
  const [spaces, setSpaces] = useState<string[]>(source.spaces || []);
  const [inputValue, setInputValue] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  const handleAddSpace = (space: string) => {
    const newSpace = space.trim();
    if (newSpace && !spaces.includes(newSpace))
      setSpaces([...spaces, newSpace]);
    setInputValue("");
  };
  const handleRemoveSpace = (spaceToRemove: string) =>
    setSpaces(spaces.filter((s) => s !== spaceToRemove));

  const handleSave = async () => {
    setIsEditing(false);
    const originalSpaces = source.spaces || [];
    if (JSON.stringify(spaces.sort()) === JSON.stringify(originalSpaces.sort()))
      return;
    try {
      await api.updateSource(source.id, { spaces }, session?.access_token!);
      onUpdate({ ...source, spaces });
    } catch (error) {
      console.error("Failed to save folder:", error);
      setSpaces(source.spaces || []);
    }
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node) &&
        isEditing
      )
        handleSave();
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isEditing, spaces]);

  return (
    <div ref={containerRef} className="group">
      <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
        Folders
      </label>
      <div
        className="mt-1 flex flex-wrap gap-2 items-center p-2 rounded-lg group-hover:bg-gray-50/80 dark:group-hover:bg-white/5 cursor-pointer transition-colors min-h-[24px]"
        onDoubleClick={() => !isEditing && setIsEditing(true)}
      >
        {spaces.map((space) => (
          <span
            key={space}
            className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border ${getSpaceColor(
              space
            )}`}
          >
            {space}
            {isEditing && (
              <button
                onClick={() => handleRemoveSpace(space)}
                className="ml-1.5 text-current hover:text-red-600"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </span>
        ))}
        {!isEditing && spaces.length === 0 && (
          <span className="text-gray-400 dark:text-gray-500 italic text-sm">
            Double-click to add to folder...
          </span>
        )}
        {isEditing && (
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAddSpace(inputValue)}
            placeholder="Add space..."
            className="text-xs p-1 border border-gray-300 dark:bg-gray-700 dark:border-gray-600 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
        )}
      </div>
    </div>
  );
};

export const RecrawlModal = ({ 
  source,
  onClose,
  onRecrawlInitiated,
}: {
  source: Source;
  onClose: () => void;
  onRecrawlInitiated: (updatedSource: Source) => void;
}) => {
  const { session } = useAuth();
  const [schedule, setSchedule] = useState<RecrawlSchedule>(source.recrawl_schedule || "NONE");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scheduleOptions: { value: RecrawlSchedule; label: string }[] = [
    { value: "NONE", label: "No Automatic Recrawl" },
    { value: "DAILY", label: "Daily" },
    { value: "WEEKLY", label: "Weekly" },
    { value: "MONTHLY", label: "Monthly" },
  ];

  const handleRecrawlNow = async () => await handleSubmit("ONCE");
  const handleSubmitSchedule = async () => await handleSubmit(schedule);

  const handleSubmit = async (selectedSchedule: RecrawlSchedule) => {
    setIsSubmitting(true);
    setError(null);

    try {
      await api.recrawlSource(source.id, selectedSchedule, session?.access_token);

      const newStatus =
        selectedSchedule === "ONCE"
          ? "PENDING"
          : selectedSchedule === "NONE"
          ? "COMPLETED"
          : "SCHEDULED";

      onRecrawlInitiated({
        ...source,
        recrawl_schedule: selectedSchedule !== "ONCE" ? selectedSchedule : source.recrawl_schedule, 
        status: newStatus,
      });

      onClose();
    } catch (err: any) {
      setError(err.message || "Recrawl failed.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const RecrawlRadioGroup = ({
    label,
    options,
    selectedValue,
    onChange,
  }: {
    label: string;
    options: { value: RecrawlSchedule; label: string }[];
    selectedValue: RecrawlSchedule;
    onChange: (value: RecrawlSchedule) => void;
  }) => (
    <div>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
        {label}
      </label>

      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option.value}
            onClick={() => onChange(option.value)}
            disabled={isSubmitting}
            className={`px-3 py-1.5 rounded-lg text-sm border font-medium transition-colors shadow-sm ${
              selectedValue === option.value
                ? "bg-gray-800 text-white border-gray-800 shadow-sm dark:bg-gray-200 dark:text-gray-900 dark:border-gray-200"
                : "bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-600"
            } focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 dark:focus:ring-offset-gray-800`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );

  const savedScheduleLabel = scheduleOptions.find(o => o.value === source.recrawl_schedule)?.label || "N/A (None)";
  const selectedScheduleLabel = scheduleOptions.find(o => o.value === schedule)?.label || "N/A";


  return (
    <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl w-full max-w-md transform transition-all">
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            Manage Recrawl for "<span className="font-bold">{source.filename}</span>"
          </h2>

          <button
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1 rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-6">
          <section className="space-y-3 p-4 bg-gray-50 dark:bg-gray-700/30 rounded-lg border border-gray-200 dark:border-gray-700">
            <h3 className="text-md font-semibold text-gray-900 dark:text-white flex items-center space-x-2">
              <RefreshCw className="w-4 h-4 text-blue-600" />
              <span>Schedule Automatic Recrawl</span>
            </h3>

            <p className="text-sm text-gray-500 dark:text-gray-400">
              Set a recurring schedule for the system to fetch and re-index content automatically.
            </p>

            <RecrawlRadioGroup
              label="Recrawl Frequency"
              options={scheduleOptions}
              selectedValue={schedule}
              onChange={setSchedule}
            />

            <button
              onClick={handleSubmitSchedule}
              disabled={isSubmitting || schedule === source.recrawl_schedule}
              className="w-full px-4 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:bg-blue-400 flex items-center justify-center transition-colors shadow-md mt-3"
            >
              {isSubmitting && schedule !== "ONCE" && (
                <Loader className="w-4 h-4 mr-2 animate-spin" />
              )}
              Save Schedule ({selectedScheduleLabel})
            </button>
          </section>

          <div className="flex items-center">
            <div className="flex-grow border-t border-gray-300 dark:border-gray-700"></div>
            <span className="px-2 text-sm text-gray-500">OR</span>
            <div className="flex-grow border-t border-gray-300 dark:border-gray-700"></div>
          </div>

          <section className="space-y-3">
            <h3 className="text-md font-semibold text-gray-900 dark:text-white">Recrawl Now (One-time)</h3>

            <p className="text-sm text-gray-500 dark:text-gray-400">
              Initiates an immediate re-index. This action will not change your recurring schedule:
              <span className="font-semibold text-gray-800 dark:text-gray-200">
                {" "}
                {savedScheduleLabel}
              </span>
            </p>

            <button
              onClick={handleRecrawlNow}
              disabled={isSubmitting}
              className="w-full px-4 py-2.5 text-sm font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:bg-gray-100 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800/50 dark:hover:bg-blue-900/50 flex items-center justify-center transition-colors"
            >
              {isSubmitting && schedule === "ONCE" && (
                <Loader className="w-4 h-4 mr-2 animate-spin" />
              )}
              Recrawl Website Now
            </button>
          </section>

          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800/50 text-red-700 dark:text-red-300 text-sm rounded-lg">
              <div className="font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                Error:
              </div>
              <p>{error}</p>
            </div>
          )}
        </div>

        <div className="p-3 flex justify-end bg-gray-50 dark:bg-gray-800/50 border-t border-gray-200 dark:border-gray-700 rounded-b-xl">
          <button
            onClick={onClose}
            disabled={isSubmitting}
            className="px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-100 disabled:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-600"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export const DocumentUploadModal = ({
  onClose,
  onUploadComplete,
  initialSpaces = [],
}: {
  onClose: () => void;
  onUploadComplete: () => void;
  initialSpaces?: string[];
}) => {
  const { session } = useAuth();
  const [file, setFile] = useState<File | null>(null);
  const [description, setDescription] = useState("");
  const [spaces, setSpaces] = useState<string[]>(initialSpaces);
  const [useFocus, setUseFocus] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (selectedFiles: FileList | null) => {
    if (selectedFiles && selectedFiles.length > 0) {
      const selectedFile = selectedFiles[0];
      const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB

      if (selectedFile.size > MAX_FILE_SIZE) {
        setError("File size cannot exceed 50 MB.");
        setFile(null);
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
      } else {
        setFile(selectedFile);
        setError(null);
      }
    }
  };

  const handleSubmit = async () => {
    if (!file) {
      if (!error) {
        setError("Please select a file.");
      }
      return;
    }
    setIsUploading(true);
    setError(null);
    try {
      await api.uploadDocument(
        file,
        description,
        spaces,
        useFocus,
        session?.access_token
      );
      onUploadComplete();
      onClose();
    } catch (err: any) {
      setError(err.message || "Upload failed. Please try again.");
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl w-full max-w-lg transform transition-all">
        <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-700">
          <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
            Upload Document
          </h2>
          <button
            onClick={onClose}
            disabled={isUploading}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          >
            <X className="w-6 h-6" />
          </button>
        </div>
        <div className="p-6 space-y-5">
          <div
            className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
              error
                ? "border-red-400 bg-red-50/50 dark:border-red-500 dark:bg-red-900/20"
                : "border-gray-300 dark:border-gray-600 hover:border-blue-400 dark:hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-900/20"
            } cursor-pointer`}
            onClick={() => fileInputRef.current?.click()}
          >
            <div className="w-12 h-12 bg-gray-100 dark:bg-gray-700 rounded-full flex items-center justify-center mx-auto mb-4">
              <FileText className="w-6 h-6 text-gray-500 dark:text-gray-400" />
            </div>
            <p className="text-gray-700 dark:text-gray-300 mb-2">
              <span className="font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300">
                Click to upload
              </span>{" "}
              or drag and drop
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              PDF, DOC, TXT, etc. (Max 50 MB)
            </p>
            <input
              ref={fileInputRef}
              type="file"
              onChange={(e) => handleFileSelect(e.target.files)}
              className="hidden"
            />
            {file && (
              <div className="mt-4 p-3 bg-gray-50 dark:bg-gray-700/50 rounded-lg border dark:border-gray-600 text-left">
                <div className="text-sm text-gray-800 dark:text-gray-200 font-medium">
                  {file.name}
                </div>
                <div className="text-xs text-gray-500 dark:text-gray-400">
                  {(file.size / 1024 / 1024).toFixed(2)} MB
                </div>
              </div>
            )}
          </div>
          <div>
            <label
              htmlFor="description"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
            >
              Description (Optional)
            </label>
            <textarea
              id="description"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isUploading}
              className="w-full px-4 py-2.5 border border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:bg-gray-50 dark:disabled:bg-gray-700 transition-all"
              placeholder="Add a brief description..."
            />
          </div>
          <SpacesInput spaces={spaces} setSpaces={setSpaces} allSpaces={[]} />
          
          <div className="flex items-start">
            <div className="flex items-center h-5">
              <input
                id="use-focus"
                type="checkbox"
                checked={useFocus}
                onChange={(e) => setUseFocus(e.target.checked)}
                disabled={isUploading}
                className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded dark:bg-gray-700 dark:border-gray-600"
              />
            </div>
            <div className="ml-2 text-sm">
              <label htmlFor="use-focus" className="font-medium text-gray-700 dark:text-gray-300">
                Use as Meeting Focus
              </label>
              <p className="text-gray-500 dark:text-gray-400">
                Analyze content to extract key topics for relevant meeting suggestions.
              </p>
            </div>
          </div>

          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800/50 rounded-lg">
              <p className="text-red-700 dark:text-red-300 text-sm">{error}</p>
            </div>
          )}
        </div>
        <div className="p-5 flex justify-end items-center space-x-3 bg-gray-50 dark:bg-gray-800/50 border-t border-gray-100 dark:border-gray-700 rounded-b-xl">
          <button
            onClick={onClose}
            disabled={isUploading}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:bg-gray-100 transition-colors dark:bg-gray-700 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-600 dark:disabled:bg-gray-600"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={isUploading || !file} 
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:bg-blue-300 flex items-center transition-colors shadow-sm"
          >
            {isUploading && <Loader className="w-4 h-4 mr-2 animate-spin" />}{" "}
            Upload Document
          </button>
        </div>
      </div>
    </div>
  );
};

export const WebsiteCrawlModal = ({
  onClose,
  onCrawlComplete,
  initialSpaces = [],
}: {
  onClose: () => void;
  onCrawlComplete: () => void;
  initialSpaces?: string[];
}) => {
  const { session } = useAuth();
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [spaces, setSpaces] = useState<string[]>(initialSpaces);
  const [useFocus, setUseFocus] = useState(true);
  const [status, setStatus] = useState<"idle" | "crawling" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!url.trim()) {
      setError("Please enter a valid website URL.");
      return;
    }
    setStatus("crawling");
    setError(null);
    try {
      await api.crawlWebsite(url, description, spaces, useFocus, session?.access_token);
      onCrawlComplete();
      onClose();
    } catch (err: any) {
      setError(err.message || "Failed to crawl website.");
      setStatus("error");
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl w-full max-w-lg transform transition-all">
        <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-700">
          <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
            Add Website
          </h2>
          <button
            onClick={onClose}
            disabled={status === "crawling"}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          >
            <X className="w-6 h-6" />
          </button>
        </div>
        <div className="p-6 space-y-5">
          <div>
            <label
              htmlFor="url-input"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
            >
              Website URL
            </label>
            <input
              id="url-input"
              type="url"
              placeholder="https://example.com"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={status === "crawling"}
              className="w-full px-4 py-2.5 border border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:bg-gray-50 dark:disabled:bg-gray-700 transition-all"
            />
          </div>
          <div>
            <label
              htmlFor="desc-input"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
            >
              Description (Optional)
            </label>
            <input
              id="desc-input"
              type="text"
              placeholder="A brief description of the site"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={status === "crawling"}
              className="w-full px-4 py-2.5 border border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:bg-gray-50 dark:disabled:bg-gray-700 transition-all"
            />
          </div>
          <SpacesInput spaces={spaces} setSpaces={setSpaces} allSpaces={[]} />

          <div className="flex items-start">
            <div className="flex items-center h-5">
              <input
                id="use-focus-web"
                type="checkbox"
                checked={useFocus}
                onChange={(e) => setUseFocus(e.target.checked)}
                disabled={status === "crawling"}
                className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded dark:bg-gray-700 dark:border-gray-600"
              />
            </div>
            <div className="ml-2 text-sm">
              <label htmlFor="use-focus-web" className="font-medium text-gray-700 dark:text-gray-300">
                Use as Meeting Focus
              </label>
              <p className="text-gray-500 dark:text-gray-400">
                 Analyze website content to extract key topics for relevant meeting suggestions.
              </p>
            </div>
          </div>

          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800/50 rounded-lg">
              <p className="text-red-700 dark:text-red-300 text-sm">{error}</p>
            </div>
          )}
        </div>
        <div className="p-5 flex justify-end items-center space-x-3 bg-gray-50 dark:bg-gray-800/50 border-t border-gray-100 dark:border-gray-700 rounded-b-xl">
          <button
            onClick={onClose}
            disabled={status === "crawling"}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:bg-gray-100 transition-colors dark:bg-gray-700 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-600 dark:disabled:bg-gray-600"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={status === "crawling" || !url}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:bg-blue-300 flex items-center transition-colors shadow-sm"
          >
            {status === "crawling" && (
              <Loader className="w-4 h-4 mr-2 animate-spin" />
            )}{" "}
            Add Website
          </button>
        </div>
      </div>
    </div>
  );
};

// ... [SourceCard and SourcesListPage remain unchanged] ...
export const SourceCard = ({
  source,
  onUpdate,
  onDelete,
  token,
}: {
  source: Source;
  onUpdate: (updatedSource: Source) => void;
  onDelete: (source: Source) => void;
  token?: string;
}) => {
  const isWebsite = !source.url.startsWith("gcs:");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showRecrawlModal, setShowRecrawlModal] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const handleDownload = async () => {
    if (!token) {
      console.error("No auth token provided for download.");
      alert("Authentication error. Cannot download file.");
      return;
    }
    try {
      const response = await fetch(`${API_BASE_URL}/download/${source.id}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.detail || "Download failed. Please try again.");
      }

      const blob = await response.blob();
      const contentDisposition = response.headers.get("Content-Disposition");
      let filename = source.filename;

      if (contentDisposition) {
        const match = contentDisposition.match(/filename="(.+)"/);
        if (match?.[1]) {
          filename = match[1];
        }
      }

      if (filename.toLowerCase().endsWith(".pdf") && blob.type === "application/pdf") {
        const pdfUrl = URL.createObjectURL(blob);
        window.open(pdfUrl, "_blank");
        setTimeout(() => URL.revokeObjectURL(pdfUrl), 60000);
      } else {
        saveAs(blob, filename);
      }
    } catch (error: any) {
      console.error("Error downloading file:", error);
      alert(`Download Error: ${error.message}`);
    }
  };
  
  const handleRecrawl = () => {
    setShowRecrawlModal(true);
  };


  const handleMenuAction = (action: () => void) => {
    action();
    setIsMenuOpen(false);
  };

  return (
    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-sm hover:shadow-lg p-5 flex flex-col space-y-4 transition-all duration-300 hover:border-blue-300 dark:hover:border-blue-500">
      <div className="flex justify-between items-start">
        <div className="flex items-center space-x-4 flex-1 min-w-0">
          <div
            className={`w-11 h-11 rounded-lg flex items-center justify-center flex-shrink-0 ${
              isWebsite
                ? "bg-emerald-50 dark:bg-emerald-900/40"
                : "bg-blue-50 dark:bg-blue-900/40"
            }`}
          >
            {isWebsite ? (
              <Globe className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <FileText className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h3
              className="font-semibold text-gray-800 dark:text-gray-200 truncate text-base"
              title={source.filename}
            >
              {source.filename}
            </h3>
            <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
              Added on {new Date(source.created_at).toLocaleDateString()}
            </p>
          </div>
        </div>
        <div className="flex items-center space-x-1 flex-shrink-0 ml-2">
          <StatusIndicator status={source.status} />
          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setIsMenuOpen((prev) => !prev)}
              className="p-2 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-all"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
            <div
              className={`absolute top-full right-0 mt-2 w-48 bg-white dark:bg-gray-800 border dark:border-gray-600 rounded-lg shadow-xl z-10 transition-all duration-200 ${
                isMenuOpen
                  ? "opacity-100 pointer-events-auto"
                  : "opacity-0 pointer-events-none"
              }`}
            >
              {isWebsite ? (
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center w-full text-left px-3 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"
                  title="Open URL"
                >
                  <ExternalLink className="w-4 h-4 mr-2" />
                  Open URL
                </a>
              ) : (
                <button
                  onClick={() => handleMenuAction(handleDownload)}
                  className="flex items-center w-full text-left px-3 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"
                  title="Download File"
                >
                  <ExternalLink className="w-4 h-4 mr-2" />
                  Open/Download
                </button>
              )}

              {isWebsite && (
                <button
                  onClick={() => handleMenuAction(handleRecrawl)}
                  className="flex items-center w-full text-left px-3 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"
                >
                  <RefreshCw className="w-4 h-4 mr-2" /> Recrawl/Schedule
                </button>
              )}
              <button
                onClick={() => handleMenuAction(() => onDelete(source))}
                className="flex items-center w-full text-left px-3 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
              >
                <Trash2 className="w-4 h-4 mr-2" /> Delete
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <EditableDescription source={source} onUpdate={onUpdate} />
        <EditableSpaces source={source} onUpdate={onUpdate} />
      </div>
      
      {showRecrawlModal && (
        <RecrawlModal
          source={source}
          onClose={() => setShowRecrawlModal(false)}
          onRecrawlInitiated={onUpdate}
        />
      )}
    </div>
  );
};

export const SourcesListPage = ({
  sources,
  type,
  isLoading,
  error,
  onUpdate,
  onDelete,
  onAdd,
  searchQuery,
  setSearchQuery,
  token,
}: {
  sources: Source[];
  type: "document" | "website";
  isLoading: boolean;
  error: string | null;
  onUpdate: (updatedSource: Source) => void;
  onDelete: (source: Source) => void;
  onAdd: (initialSpace?: string) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  token?: string;
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'folder'>('list');
  const [activeFolder, setActiveFolder] = useState<string | null>(null);

  const filteredSources = useMemo(() => {
    return sources.filter(
      (s) =>
        s.filename.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (s.description || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
        (s.spaces || []).some((space) =>
          space.toLowerCase().includes(searchQuery.toLowerCase())
        )
    );
  }, [sources, searchQuery]);

  const groupedSources = useMemo(() => {
    const groups: Record<string, { displayName: string; items: Source[] }> = {};
    const uncategorizedKey = "__uncategorized__";

    filteredSources.forEach(source => {
      if (!source.spaces || source.spaces.length === 0) {
        if (!groups[uncategorizedKey]) {
          groups[uncategorizedKey] = { displayName: "Uncategorized", items: [] };
        }
        groups[uncategorizedKey].items.push(source);
      } else {
        source.spaces.forEach(space => {
          const key = space.toLowerCase();
          if (!groups[key]) {
            groups[key] = { displayName: space, items: [] };
          }
          groups[key].items.push(source);
        });
      }
    });
    return groups;
  }, [filteredSources]);

  const SOURCE_LIMIT = 20;
  const limitReached = sources.length >= SOURCE_LIMIT;
  const countLabel = type === "document" ? "Documents" : "Web Crawls";

  const handleAddClick = () => {
     if (viewMode === 'folder' && activeFolder && activeFolder !== "__uncategorized__") {
        // Find the display name for the active folder ID
        const displayName = groupedSources[activeFolder]?.displayName || activeFolder;
        onAdd(displayName);
     } else {
        onAdd();
     }
  };

  const renderFolderGrid = () => {
    const folderKeys = Object.keys(groupedSources).sort();
    
    if (folderKeys.length === 0) {
       return (
          <div className="col-span-full text-center py-16 bg-gray-100/50 dark:bg-gray-800/50 rounded-xl">
             <div className="w-16 h-16 bg-white dark:bg-gray-700 border dark:border-gray-600 rounded-full flex items-center justify-center mx-auto mb-4">
                 <Folder className="w-8 h-8 text-gray-400" />
             </div>
             <p className="text-gray-600 dark:text-gray-300 font-medium text-lg">
                No folders found
             </p>
             <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">
                Sources with spaces will appear here as folders.
             </p>
          </div>
       );
    }

    return (
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
        {folderKeys.map(key => {
          const folder = groupedSources[key];
          return (
            <div 
              key={key}
              onDoubleClick={() => setActiveFolder(key)}
              className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-6 flex flex-col items-center justify-center text-center cursor-pointer hover:shadow-lg hover:border-blue-400 dark:hover:border-blue-500 transition-all group"
            >
               <div className="w-16 h-16 bg-blue-50 dark:bg-blue-900/20 rounded-2xl flex items-center justify-center mb-3 group-hover:bg-blue-100 dark:group-hover:bg-blue-900/40 transition-colors">
                 <Folder className="w-8 h-8 text-blue-600 dark:text-blue-400 fill-current" />
               </div>
               <h3 className="font-semibold text-gray-800 dark:text-gray-200 truncate w-full" title={folder.displayName}>
                 {folder.displayName}
               </h3>
               <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                 {folder.items.length} {folder.items.length === 1 ? 'item' : 'items'}
               </p>
            </div>
          );
        })}
      </div>
    );
  };

  const renderActiveFolder = () => {
    if (!activeFolder) return null;
    const folderData = groupedSources[activeFolder];
    // If folder disappears due to search, handle gracefully
    if (!folderData) {
        return (
            <div className="text-center py-12">
                <p className="text-gray-500">Folder empty or filtered out.</p>
                <button onClick={() => setActiveFolder(null)} className="text-blue-600 hover:underline mt-2">Go Back</button>
            </div>
        )
    }

    return (
      <div className="space-y-6">
        <div className="flex items-center space-x-2">
            <button 
                onClick={() => setActiveFolder(null)}
                className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg text-gray-600 dark:text-gray-400 transition-colors"
            >
                <ArrowLeft className="w-5 h-5" />
            </button>
            <h2 className="text-xl font-bold text-gray-800 dark:text-gray-200 flex items-center gap-2">
                <Folder className="w-5 h-5 text-gray-400" />
                {folderData.displayName}
            </h2>
            <span className="text-sm text-gray-500 bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded-full">
                {folderData.items.length}
            </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
          {folderData.items.map((source) => (
              <SourceCard
                key={source.id}
                source={source}
                onUpdate={onUpdate}
                onDelete={onDelete}
                token={token}
              />
          ))}
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div className="flex items-center space-x-4 flex-grow">
          <div className="relative flex-grow md:flex-grow-0">
            <Search className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder={`Search ${type}s...`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-11 pr-4 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg w-full md:w-80 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all bg-white dark:bg-gray-800 dark:text-gray-200"
            />
          </div>
          
          <div className="hidden md:block font-medium text-sm text-gray-600 dark:text-gray-400 whitespace-nowrap">
            {countLabel}:{" "}
            <span className="font-bold text-gray-800 dark:text-gray-200">
              {sources.length}
            </span>
            <span className="text-gray-500"> / {SOURCE_LIMIT}</span>
          </div> 
        </div>

        <div className="flex items-center space-x-3">
             <div className="flex bg-gray-100 dark:bg-gray-700 p-1 rounded-lg">
                <button
                    onClick={() => { setViewMode('list'); setActiveFolder(null); }}
                    className={`p-2 rounded-md transition-all ${viewMode === 'list' ? 'bg-white dark:bg-gray-600 shadow-sm text-blue-600 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700'}`}
                    title="List View"
                >
                    <ListIcon className="w-5 h-5" />
                </button>
                <button
                    onClick={() => setViewMode('folder')}
                    className={`p-2 rounded-md transition-all ${viewMode === 'folder' ? 'bg-white dark:bg-gray-600 shadow-sm text-blue-600 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700'}`}
                    title="Folder View"
                >
                    <LayoutGrid className="w-5 h-5" />
                </button>
            </div>

            <button
            onClick={handleAddClick}
            disabled={limitReached}
            className="inline-flex items-center px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-all duration-200 shadow-sm hover:shadow-md font-medium text-sm disabled:bg-gray-400 dark:disabled:bg-gray-500 disabled:cursor-not-allowed whitespace-nowrap"
            >
            <Plus className="w-5 h-5 mr-2 -ml-1" />
            {type === "document" ? "Upload" : "Add Website"}
            </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center items-center h-64">
          <Loader className="w-8 h-8 animate-spin text-blue-600" />
        </div>
      ) : error ? (
        <div className="text-center p-6 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800/50 text-red-700 dark:text-red-300 rounded-xl">
          <AlertCircle className="w-8 h-8 mx-auto mb-2 text-red-500" />
          <p className="font-medium">Error loading {type}s</p>
          <p className="text-sm mt-1">{error}</p>
        </div>
      ) : (
        <>
            {viewMode === 'folder' && !activeFolder && renderFolderGrid()}
            
            {viewMode === 'folder' && activeFolder && renderActiveFolder()}

            {viewMode === 'list' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
                {filteredSources.length > 0 ? (
                    filteredSources.map((source) => (
                    <SourceCard
                        key={source.id}
                        source={source}
                        onUpdate={onUpdate}
                        onDelete={onDelete}
                        token={token}
                    />
                    ))
                ) : (
                    <div className="col-span-full text-center py-16 bg-gray-100/50 dark:bg-gray-800/50 rounded-xl">
                    <div className="w-16 h-16 bg-white dark:bg-gray-700 border dark:border-gray-600 rounded-full flex items-center justify-center mx-auto mb-4">
                        {type === "document" ? (
                        <FileText className="w-8 h-8 text-gray-400" />
                        ) : (
                        <Globe className="w-8 h-8 text-gray-400" />
                        )}
                    </div>
                    <p className="text-gray-600 dark:text-gray-300 font-medium text-lg">
                        No {type}s found
                    </p>
                    <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">
                        {searchQuery
                        ? `Try adjusting your search terms`
                        : `Click 'Add ${type}' to get started`}
                    </p>
                    </div>
                )}
                </div>
            )}
        </>
      )}
    </>
  );
};