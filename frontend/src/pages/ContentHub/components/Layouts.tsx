import React, { memo, useState, useEffect } from "react";
import {
  Menu,
  ArrowLeft,
  Search,
  CheckCircle,
  AlertCircle,
  Loader,
  FileText,
  Globe,
  FileSearch,
  SlidersHorizontal,
  Filter,
  Tag,
  MessageSquare,
  LayoutGrid,
  Users,
  Wrench,
  ChevronDown,
  Link2
} from "lucide-react";

export const Toast: React.FC<{
  message: string;
  type: "success" | "error";
  onDismiss: () => void;
}> = ({ message, type, onDismiss }) => {
  useEffect(() => {
    const timer = setTimeout(onDismiss, 3000);
    return () => clearTimeout(timer);
  }, [onDismiss]);

  const isSuccess = type === "success";
  const bgColor = isSuccess ? "bg-green-600" : "bg-red-600";
  const Icon = isSuccess ? CheckCircle : AlertCircle;

  return (
    <div
      className={`fixed top-24 right-6 z-50 flex items-center p-4 rounded-lg text-white shadow-lg animate-fade-in-down ${bgColor}`}
    >
      <Icon className="w-5 h-5 mr-3" />
      <span>{message}</span>
    </div>
  );
};

type SectionKey = "content" | "index" | "responses" | "advanced";

export const Sidebar = memo(
  ({
    currentPage,
    onPageChange,
    isCollapsed,
    onToggleCollapse,
    onBack,
  }: {
    currentPage: string;
    onPageChange: (page: string) => void;
    isCollapsed: boolean;
    onBack: () => void;
    onToggleCollapse: () => void;
  }) => {
    const [expandedSections, setExpandedSections] = useState<
      Record<SectionKey, boolean>
    >({
      content: true,
      index: true,
      responses: true,
      advanced: true,
    });

    const toggleSection = (section: SectionKey) =>
      setExpandedSections((prev) => ({ ...prev, [section]: !prev[section] }));

    const menuItems = [
      {
        section: "content" as SectionKey,
        title: "CONTENT",
        items: [
          { id: "documents", label: "KnowledgeHub AI", icon: FileText },
          { id: "websites", label: "WebAgent AI", icon: Globe },
          // { id: "connectors", label: "Connect-Assist", icon: Link2 },
        ],
      },
      {
        section: "index" as SectionKey,
        title: "INDEX",
        items: [
          { id: "browse", label: "Browse Chunks", icon: FileSearch },
          { id: "vectorconfig", label: "Vector Configuration", icon: SlidersHorizontal },
        ],
      },
      {
        section: "responses" as SectionKey,
        title: "RESPONSES",
        items: [
          { id: "retrieval", label: "Retrieval", icon: Filter },
          { id: "businessrules", label: "Business Rules", icon: Tag },
          { id: "answerconfig", label: "Answer Configuration", icon: MessageSquare },
          // { id: "searchresults", label: "Search Results", icon: LayoutGrid },
        ],
      },
      {
        section: "advanced" as SectionKey,
        title: "ADVANCED",
        items: [
          { id: "kyc", label: "Know Your Customer", icon: Users },
          // { id: "understandproduct", label: "Understand Product", icon: Wrench },
        ],
      },
    ];

    return (
      <div className={`bg-white dark:bg-gray-800 border-r border-gray-100 dark:border-gray-700 flex flex-col h-screen transition-all duration-300 ${isCollapsed ? "w-20" : "w-64"}`}>
        <div className="p-4 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between flex-shrink-0 h-20">
          {!isCollapsed && (
            <div className="flex items-center space-x-3">
              <button
                onClick={onBack}
                className="flex items-center space-x-2 text-sm font-medium text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 transition-colors p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 -ml-2"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <span className="font-semibold text-lg text-gray-800 dark:text-gray-200">
                Content Hub
              </span>
            </div>
          )}
          <button
            onClick={onToggleCollapse}
            className="w-10 h-10 flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
          >
            <Menu className="w-5 h-5 text-gray-600 dark:text-gray-400" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto p-3">
          {isCollapsed ? (
            <div className="space-y-2">
              {menuItems.flatMap((section) =>
                section.items.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => onPageChange(item.id)}
                    className={`w-full p-3 flex items-center justify-center rounded-lg transition-all duration-200 ${
                      currentPage === item.id
                        ? "bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300"
                        : "text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-200"
                    }`}
                    title={item.label}
                  >
                    <item.icon className="w-5 h-5" />
                  </button>
                ))
              )}
            </div>
          ) : (
            menuItems.map((section) => (
              <div key={section.section} className="mb-4">
                <button
                  onClick={() => toggleSection(section.section)}
                  className="w-full px-2 py-2 text-left text-xs font-semibold text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 flex items-center justify-between transition-colors"
                >
                  <span>{section.title}</span>
                  <ChevronDown
                    className={`w-4 h-4 transform transition-transform ${
                      expandedSections[section.section] ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {expandedSections[section.section] && (
                  <div className="space-y-1 mt-2">
                    {section.items.map((item) => (
                      <button
                        key={item.id}
                        onClick={() => onPageChange(item.id)}
                        className={`w-full px-3 py-2.5 text-left text-sm flex items-center space-x-3 rounded-lg transition-all duration-200 ${
                          currentPage === item.id
                            ? "bg-blue-50 text-blue-600 font-medium dark:bg-blue-900/30 dark:text-blue-300"
                            : "text-gray-600 hover:bg-gray-50 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-700/50 dark:hover:text-gray-200"
                        }`}
                      >
                        <item.icon className="w-5 h-5 flex-shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </nav>
      </div>
    );
  }
);

export const Layout = memo(
  ({
    children,
    title,
    description,
    showSave = false,
    onSave,
    isSaving,
    isDirty,
  }: {
    children: React.ReactNode;
    title: string;
    description?: string;
    showSave?: boolean;
    onSave?: () => void;
    isSaving?: boolean;
    isDirty?: boolean;
  }) => (
    <div className="flex-1 flex flex-col overflow-hidden">
      <header className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm border-b border-gray-200 dark:border-gray-700 px-6 py-5 flex-shrink-0 h-20 flex items-center justify-between">
        <div className="flex items-center space-x-4">
          <div className="w-9 h-9 bg-gradient-to-br from-blue-500 to-blue-600 rounded-lg flex items-center justify-center shadow-md">
            <Search className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
              {title}
            </h1>
            {description && (
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                {description}
              </p>
            )}
          </div>
        </div>
        {showSave && (
          <button
            onClick={onSave}
            disabled={isSaving || !isDirty}
            className="px-5 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:bg-gray-400 dark:disabled:bg-gray-500 flex items-center transition-colors shadow-sm disabled:cursor-not-allowed"
          >
            {isSaving ? (
              <Loader className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <CheckCircle className="w-4 h-4 mr-2" />
            )}
            {isSaving ? "Saving..." : "Save Changes"}
          </button>
        )}
      </header>
      <main className="flex-1 p-6 overflow-y-auto bg-gray-50/50 dark:bg-gray-900">
        <div className="max-w-7xl mx-auto">{children}</div>
      </main>
    </div>
  )
);