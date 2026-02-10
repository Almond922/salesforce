import React, { useState, useEffect, useMemo } from "react";
import {
  ArrowLeft,
  Save,
  MessageSquare,
  Bot,
  RotateCcw,
  Loader2,
  CheckCircle,
  X,
  Target,
  PlusCircle,
  Edit,
  Key,
  Briefcase,
  Building2,
  UserCheck,
  Package,
  Compass,
  Info
} from "lucide-react";
import { useAuth } from "../AuthContext";
import HelpChatWidget from "./HelpChatWidget";
import { useTheme } from "../ThemeContext"; 

const API_BASE_URL =
  "https://spikedai-production-application-409019309412.us-central1.run.app"; 

interface SettingsModel {
  // CamelCase (Frontend standard)
  botName?: string | null;
  selectedPersona?: string | null;
  selectedAnswerStyles?: string[] | null;
  customPrompt?: string | null;
  meetingDomains?: string[] | null;
  strategicKeywords?: string[] | null;
  executiveSnapshot?: string | null;
  sellerCompany?: string | null;
  productsServices?: string | null;
  productDomain?: string | null;
  clientCompany?: string | null;
  sellerName?: string | null;
  clientNames?: string | null;

  // Snake_case (Backend standard - returned by Python/Pydantic)
  bot_name?: string | null;
  selected_persona?: string | null;
  selected_answer_styles?: string[] | null;
  custom_prompt?: string | null;
  meeting_domains?: string[] | null;
  strategic_keywords?: string[] | null;
  executive_snapshot?: string | null;
  seller_company?: string | null;
  products_services?: string | null;
  product_domain?: string | null;
  client_company?: string | null;
  seller_name?: string | null;
  client_names?: string | null;
}

interface CustomerPersona {
  id: string;
  name: string;
  description: string;
  prompt: string;
}

interface AnswerStyle {
  id: string;
  name: string;
  description: string;
  prompt: string;
}

interface MeetingGoal {
  id: string;
  goal_description: string;
  emoji_icon: string | null;
  evaluation_criteria: string;
}

const Toast: React.FC<{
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
  const Icon = isSuccess ? CheckCircle : X;

  return (
    <div className={`fixed top-6 right-6 z-50 flex items-center p-4 rounded-lg text-white shadow-lg animate-fade-in-down ${bgColor}`}>
      <Icon className="w-5 h-5 mr-3" />
      <span>{message}</span>
    </div>
  );
};

// Reusable Tag Input Component
interface GenericTagInputProps {
  items: string[];
  setItems: (items: string[]) => void;
  suggestions?: string[];
  placeholder: string;
  isDarkMode: boolean;
}

const GenericTagInput: React.FC<GenericTagInputProps> = ({ items, setItems, suggestions = [], placeholder, isDarkMode }) => {
  const [inputValue, setInputValue] = useState("");
  const [filteredSuggestions, setFilteredSuggestions] = useState<string[]>([]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setInputValue(value);
    if (value && suggestions.length > 0) {
      const filtered = suggestions.filter((suggestion) => 
        suggestion.toLowerCase().includes(value.toLowerCase()) && !items.includes(suggestion)
      );
      setFilteredSuggestions(filtered);
    } else {
      setFilteredSuggestions([]);
    }
  };

  const addItem = (item: string) => {
    const trimmed = item.trim();
    if (trimmed && !items.includes(trimmed)) {
      setItems([...items, trimmed]);
    }
    setInputValue("");
    setFilteredSuggestions([]);
  };

  const removeItem = (itemToRemove: string) => {
    setItems(items.filter((item) => item !== itemToRemove));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addItem(inputValue);
    }
  };

  return (
    <div className="relative">
      <div className={`flex flex-wrap gap-2 rounded-xl p-2 min-h-[48px] border focus-within:border-blue-500 focus-within:ring-2 transition-all duration-200 ${isDarkMode ? "bg-gray-700 border-gray-600 focus-within:ring-blue-800" : "bg-gray-50 border-gray-300 focus:ring-blue-200"}`}>
        {items.map((item, index) => (
          <div key={index} className={`flex items-center gap-2 px-3 py-1 rounded-md text-sm font-medium ${isDarkMode ? "bg-gray-600 text-gray-100" : "bg-gray-200 text-gray-800"}`}>
            {item}
            <button onClick={() => removeItem(item)} className={`p-0.5 rounded-full ${isDarkMode ? "hover:bg-gray-500" : "hover:bg-gray-300"}`}><X className="w-3.5 h-3.5" /></button>
          </div>
        ))}
        <input type="text" value={inputValue} onChange={handleInputChange} onKeyDown={handleKeyDown} className="flex-grow bg-transparent p-1 focus:outline-none min-w-[120px]" placeholder={placeholder} />
      </div>
      {filteredSuggestions.length > 0 && (
        <div className={`absolute z-10 w-full mt-2 rounded-lg shadow-lg border overflow-hidden ${isDarkMode ? "bg-gray-800 border-gray-600" : "bg-white border-gray-200"}`}>
          <ul className="max-h-40 overflow-y-auto">
            {filteredSuggestions.map((suggestion, index) => (
              <li key={index} onClick={() => addItem(suggestion)} className={`px-4 py-2 cursor-pointer text-sm ${isDarkMode ? "hover:bg-gray-700" : "hover:bg-gray-100"}`}>
                {suggestion}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

// Modal Component for Adding/Editing Goals
const GoalModal: React.FC<{ isOpen: boolean; onClose: () => void; onSave: (goal: MeetingGoal) => void; goal: MeetingGoal | null; isDarkMode: boolean; }> = ({ isOpen, onClose, onSave, goal, isDarkMode }) => {
  const [description, setDescription] = useState("");
  const [criteria, setCriteria] = useState("");
  const [emoji, setEmoji] = useState("🎯");

  useEffect(() => {
    if (goal) {
      setDescription(goal.goal_description);
      setCriteria(goal.evaluation_criteria);
      setEmoji(goal.emoji_icon || "🎯");
    } else {
      setDescription("");
      setCriteria("");
      setEmoji("🎯");
    }
  }, [goal]);

  if (!isOpen) return null;

  const handleSave = () => {
    if (description.trim() && criteria.trim()) {
      onSave({
        id: goal?.id || `temp-${Date.now()}`,
        goal_description: description,
        evaluation_criteria: criteria,
        emoji_icon: emoji,
      });
    }
  };
  
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-60 backdrop-blur-sm">
      <div className={`rounded-2xl border shadow-2xl w-full max-w-lg p-8 m-4 animate-fade-in-down ${isDarkMode ? "bg-gray-800 border-gray-700 text-white" : "bg-white border-gray-200 text-gray-900"}`}>
        <h2 className="text-2xl font-bold mb-6">{goal ? "Edit Goal" : "Add New Goal"}</h2>
        <div className="space-y-5">
            <div>
              <label className="block text-sm font-medium mb-1.5">Emoji</label>
              <input type="text" value={emoji} onChange={(e) => setEmoji(e.target.value)} maxLength={2} className={`w-20 text-center px-3 py-2 border rounded-lg focus:border-blue-500 focus:outline-none focus:ring-2 text-xl ${ isDarkMode ? "bg-gray-700 border-gray-600 focus:ring-blue-800" : "bg-gray-50 border-gray-300 focus:ring-blue-200"}`} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">Goal Description</label>
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="e.g., Secure a follow-up meeting with the CTO" className={`w-full px-3 py-2 border rounded-lg focus:border-blue-500 focus:outline-none focus:ring-2 resize-none ${ isDarkMode ? "bg-gray-700 border-gray-600 focus:ring-blue-800" : "bg-gray-50 border-gray-300 focus:ring-blue-200"}`} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">Evaluation Criteria</label>
              <textarea value={criteria} onChange={(e) => setCriteria(e.target.value)} rows={3} placeholder="e.g., A calendar invitation is sent and accepted." className={`w-full px-3 py-2 border rounded-lg focus:border-blue-500 focus:outline-none focus:ring-2 resize-none ${ isDarkMode ? "bg-gray-700 border-gray-600 focus:ring-blue-800" : "bg-gray-50 border-gray-300 focus:ring-blue-200"}`} />
            </div>
        </div>
        <div className="flex justify-end gap-4 mt-8">
            <button onClick={onClose} className={`px-5 py-2.5 rounded-lg font-medium transition-colors ${ isDarkMode ? "bg-gray-700 hover:bg-gray-600" : "bg-gray-200 hover:bg-gray-300"}`}>Cancel</button>
            <button onClick={handleSave} disabled={!description.trim() || !criteria.trim()} className="px-6 py-2.5 rounded-lg font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors">Save Goal</button>
        </div>
      </div>
    </div>
  );
};

const SpikedAISettings: React.FC = () => {
  const { session } = useAuth();
  const { isDarkMode } = useTheme();
  
  const [activeTab, setActiveTab] = useState<"context" | "quality" | "goals" | "general">("context");

  // State initialization
  const [selectedPersona, setSelectedPersona] = useState<string>("balanced");
  const [customPrompt, setCustomPrompt] = useState("");
  const [selectedAnswerStyles, setSelectedAnswerStyles] = useState<string[]>([]);
  const [botName, setBotName] = useState("SpikedAI");
  const [strategicKeywords, setStrategicKeywords] = useState<string[]>([]);
  const [executiveSnapshot, setExecutiveSnapshot] = useState("");
  
  // Meeting Context Fields
  const [sellerCompany, setSellerCompany] = useState("");
  const [sellerName, setSellerName] = useState("");
  const [clientCompany, setClientCompany] = useState("");
  const [clientNames, setClientNames] = useState("");
  const [productsServices, setProductsServices] = useState("");
  const [productDomain, setProductDomain] = useState("");
  const [meetingDomains, setMeetingDomains] = useState<string[]>([]); // New Meeting Focus Array

  const [meetingGoals, setMeetingGoals] = useState<MeetingGoal[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<MeetingGoal | null>(null);
  const [initialSettings, setInitialSettings] = useState<SettingsModel | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "loading" | "saved">("idle");
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);

  // Provided domains for auto-suggestions in the Tag Input
  const domainSuggestions = useMemo(() => [
    "SaaS Pricing Models", 
    "Cloud Security", 
    "AWS Services", 
    "Enterprise Software", 
    "B2B Marketing", 
    "Financial Projections", 
    "Technical Due Diligence", 
    "API Integration", 
    "Supply Chain Logistics",
    "Customer Retention",
    "Digital Transformation"
  ], []);

  const showToast = (message: string, type: "success" | "error" = "success") => {
    setToast({ message, type });
  };

  const api = useMemo(() => {
    const getHeaders = () => {
      const headers: HeadersInit = { "Content-Type": "application/json" };
      if (session?.access_token) {
        headers["Authorization"] = `Bearer ${session.access_token}`;
      }
      return headers;
    };

    return {
      fetchSettings: async (): Promise<SettingsModel> => {
        const response = await fetch(`${API_BASE_URL}/settings`, { headers: getHeaders() });
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        return response.json();
      },
      saveSettings: async (settings: SettingsModel) => {
        const response = await fetch(`${API_BASE_URL}/settings`, {
          method: "POST",
          headers: getHeaders(),
          body: JSON.stringify(settings),
        });
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        return response.json();
      },
      fetchMeetingGoals: async (): Promise<MeetingGoal[]> => {
        const response = await fetch(`${API_BASE_URL}/meetingGoals`, { headers: getHeaders() });
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        return response.json();
      },
      addMeetingGoal: async (goal: Omit<MeetingGoal, 'id'>): Promise<MeetingGoal> => {
        const response = await fetch(`${API_BASE_URL}/meetingGoals`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify(goal),
        });
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        return response.json();
      },
      updateMeetingGoal: async (goal: MeetingGoal): Promise<MeetingGoal> => {
        const response = await fetch(`${API_BASE_URL}/meetingGoals/${goal.id}`, {
            method: 'PUT',
            headers: getHeaders(),
            body: JSON.stringify(goal),
        });
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        return response.json();
      },
      deleteMeetingGoal: async (goalId: string): Promise<void> => {
        const response = await fetch(`${API_BASE_URL}/meetingGoals/${goalId}`, {
            method: 'DELETE',
            headers: getHeaders(),
        });
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      }
    };
  }, [session]);

  useEffect(() => {
    const fetchInitialSettings = async () => {
      if (!session) return;
      try {
        const data = await api.fetchSettings();

        setBotName(data.botName || data.bot_name || "SpikedAI");
        setSelectedPersona(data.selectedPersona || data.selected_persona || "balanced");
        setSelectedAnswerStyles(data.selectedAnswerStyles || data.selected_answer_styles || []);
        setCustomPrompt(data.customPrompt || data.custom_prompt || "");
        
        // Advanced Fields
        setStrategicKeywords(data.strategicKeywords || data.strategic_keywords || []);
        setExecutiveSnapshot(data.executiveSnapshot || data.executive_snapshot || "");
        
        // Context / Detection Fields 
        setSellerCompany(data.sellerCompany || data.seller_company || "");
        setSellerName(data.sellerName || data.seller_name || "");
        setClientCompany(data.clientCompany || data.client_company || "");
        setClientNames(data.clientNames || data.client_names || "");
        setProductsServices(data.productsServices || data.products_services || "");
        setProductDomain(data.productDomain || data.product_domain || "");
        setMeetingDomains(data.meetingDomains || data.meeting_domains || []); // Load Meeting Domains
        
        setInitialSettings(data);
      } catch (error) {
        showToast("Could not load saved settings", "error");
      }
    };

    const fetchInitialGoals = async () => {
        if (!session) return;
        try {
            const goals = await api.fetchMeetingGoals();
            setMeetingGoals(goals || []);
        } catch (error) {
            showToast("Could not load meeting goals", "error");
        }
    }

    fetchInitialSettings();
    fetchInitialGoals();
  }, [session, api]);

  useEffect(() => {
    if (!initialSettings) return;
    const currentSettings: SettingsModel = {
      botName,
      selectedPersona,
      selectedAnswerStyles,
      customPrompt,
      meetingDomains,
      strategicKeywords,
      executiveSnapshot,
      sellerCompany,
      sellerName,
      clientCompany,
      clientNames,
      productsServices,
      productDomain
    };
    
    // Simplistic dirty check matching the OR operator fallback
    const isStateDirty = 
      botName !== (initialSettings.botName || initialSettings.bot_name || "SpikedAI") ||
      selectedPersona !== (initialSettings.selectedPersona || initialSettings.selected_persona || "balanced") ||
      executiveSnapshot !== (initialSettings.executiveSnapshot || initialSettings.executive_snapshot || "") ||
      sellerCompany !== (initialSettings.sellerCompany || initialSettings.seller_company || "") ||
      sellerName !== (initialSettings.sellerName || initialSettings.seller_name || "") ||
      clientCompany !== (initialSettings.clientCompany || initialSettings.client_company || "") ||
      clientNames !== (initialSettings.clientNames || initialSettings.client_names || "") ||
      productsServices !== (initialSettings.productsServices || initialSettings.products_services || "") ||
      productDomain !== (initialSettings.productDomain || initialSettings.product_domain || "") ||
      JSON.stringify(selectedAnswerStyles) !== JSON.stringify(initialSettings.selectedAnswerStyles || initialSettings.selected_answer_styles || []) ||
      JSON.stringify(meetingDomains) !== JSON.stringify(initialSettings.meetingDomains || initialSettings.meeting_domains || []) ||
      JSON.stringify(strategicKeywords) !== JSON.stringify(initialSettings.strategicKeywords || initialSettings.strategic_keywords || []);

    setIsDirty(isStateDirty);
  }, [botName, selectedPersona, selectedAnswerStyles, customPrompt, meetingDomains, strategicKeywords, executiveSnapshot, sellerCompany, sellerName, clientCompany, clientNames, productsServices, productDomain, initialSettings]);

  const customerPersonas: CustomerPersona[] = [
    {
      id: "balanced",
      name: "Balanced (Default)",
      description: "Versatile profile for general business users in B2B settings",
      prompt:
        "Speak to a general B2B audience. Use clear, professional language. Balance business value with practical explanation. Avoid heavy jargon while maintaining credibility."
    },
    {
      id: "technical",
      name: "Technical",
      description: "Deep technical, jargon-friendly (CTO, VP Engineering, Tech Lead, Solution Architect)",
      prompt:
        "Speak to a technical decision maker (CTO, VP Engineering, Tech Lead, Solution Architect). Use precise technical language. Focus on architecture, APIs/SDKs, scalability, performance, security, integrations, and deployment. Assume strong technical knowledge. Avoid simplifications."
    },
    {
      id: "finance",
      name: "Financial",
      description: "ROI-driven, cost-benefit analysis (CFO, Financial Controller, Budget Owner)",
      prompt:
        "Speak to a finance executive (CFO, Controller, Budget Owner). Focus on ROI, TCO, pricing clarity, cost optimization, and financial risk. Use numbers and comparisons where possible. Avoid technical depth unless it impacts cost or returns."
    },
    {
      id: "executive",
      name: "Business Executives",
      description: "Layman, operational clarity, strategic impact (CEO, MD, Founder, Business Head)",
      prompt:
        "Speak to a senior executive (CEO, Founder, Managing Director). Focus on strategic impact, growth, competitive advantage, scalability, and long-term outcomes. Use simple language. Avoid technical or operational detail."
    },
  ];

  const answerStyles: AnswerStyle[] = useMemo(() => [
    {
      id: "concise",
      name: "Concise Answer",
      description: "Extremely brief, direct answer for quick reading",
      prompt:
        "Answer in a single short paragraph or a few sentences. State the core answer only. No headings, no conclusions, no examples, no extra context. Max 150 words."
    },
    {
      id: "in_depth",
      name: "In-Depth Response",
      description: "Comprehensive, structured explanation with depth",
      prompt:
        "Provide a detailed, structured explanation. Include context, explanation, benefits, challenges, and comparisons where relevant. Use headings if helpful. Optimize for clarity and completeness."
    },
    {
      id: "points_format",
      name: "Answer in Points",
      description: "Scannable, bullet-point-based responses",
      prompt:
        "Respond only using bullet points or numbered lists. Each point should cover one idea. Keep points concise and scannable. No long paragraphs."
    },
    {
      id: "with_analogy",
      name: "Use Analogy",
      description: "Explain concepts using relatable comparisons",
      prompt:
        "Explain using a simple real-world analogy. Clearly map the analogy to the actual concept. Keep it accurate and easy to understand. Avoid unnecessary detail."
    },
    {
      id: "technical_terms",
      name: "Define Technical Terms",
      description: "Clarify technical vocabulary",
      prompt:
        "Define technical terms inline using: 'Term: Definition'. Keep definitions short and plain-language. Do not over-explain or repeat definitions unnecessarily."
    },
    {
      id: "sales_points",
      name: "Sales Points",
      description: "Persuasive, benefit-focused framing",
      prompt:
        "Frame the response as clear value propositions. Emphasize benefits, outcomes, and customer pain points. Use confident, persuasive, benefit-driven language."
    },
    {
      id: "key_statistics",
      name: "Key Statistics",
      description: "Data-backed highlights",
      prompt:
        "Include 3-5 relevant metrics or statistics. Present them clearly in bullets or short statements. Use realistic, credible, and decision-relevant numbers."
    },
    {
      id: "case_study",
      name: "Case Study Summary",
      description: "Scenario-based illustration",
      prompt:
        "Summarize a case study using SPSR: Situation, Problem, Solution, Result. Keep each section short. Focus on measurable outcomes and impact."
    },
    {
      id: "competitive_comparison",
      name: "Competitive Comparison",
      description: "Clear comparison with alternatives",
      prompt:
        "Compare against alternatives using bullets or a table. Evaluate features, performance, pricing, integrations, and support. Clearly highlight differentiators."
    },
    {
      id: "customer_queries",
      name: "Anticipated Customer Questions",
      description: "Likely follow-up questions",
      prompt:
        "List likely follow-up questions a customer may ask. Phrase them as direct questions. Focus on pricing, usage, limitations, risks, and implementation."
    },
    {
      id: "information_gap",
      name: "Information Gap",
      description: "Missing or unclear inputs",
      prompt:
        "Identify missing or unclear information. Explain briefly why it matters and how it affects decisions or recommendations."
    },
    {
      id: "pricing_summary",
      name: "Pricing Overview",
      description: "High-level pricing clarity",
      prompt:
        "Summarize pricing models, tiers, customization options, and TCO. Emphasize transparency, scalability, and value for money."
    },
  ], []);


  const updateCustomPrompt = (personaId: string, styleIds: string[]) => {
    const personaPrompt = customerPersonas.find((p) => p.id === personaId)?.prompt || "";
    const stylePrompts = styleIds.map((id) => answerStyles.find((s) => s.id === id)?.prompt).filter(Boolean).join("\n\n");
    setCustomPrompt([personaPrompt, stylePrompts].filter(Boolean).join("\n\n").trim());
  };

  const handlePersonaSelect = (personaId: string) => {
    setSelectedPersona(personaId);
    updateCustomPrompt(personaId, selectedAnswerStyles);
  };

  const handleAnswerStyleToggle = (styleId: string) => {
    const conflicts: Record<string, string> = { concise: "in_depth", in_depth: "concise" };
    let newStyles: string[];
    if (selectedAnswerStyles.includes(styleId)) {
      newStyles = selectedAnswerStyles.filter((id) => id !== styleId);
    } else {
      const conflictingStyle = conflicts[styleId];
      const stylesWithoutConflict = selectedAnswerStyles.filter((id) => id !== conflictingStyle);
      newStyles = [...stylesWithoutConflict, styleId];
    }
    setSelectedAnswerStyles(newStyles);
    updateCustomPrompt(selectedPersona, newStyles);
  };

  const handleSave = async () => {
    if (!isDirty) return;
    setSaveState("loading");
    
    // Explicitly mapping both CamelCase (frontend standard) 
    // AND snake_case (backend standard) in the payload to guarantee the backend saves it.
    const settingsToSave: SettingsModel = {
      // CamelCase entries
      botName,
      selectedPersona,
      selectedAnswerStyles,
      customPrompt,
      meetingDomains,
      strategicKeywords,
      executiveSnapshot,
      sellerCompany,
      sellerName,
      clientCompany,
      clientNames,
      productsServices,
      productDomain,

      // Snake_case entries (Safety Fallback for strict Python backends)
      bot_name: botName,
      selected_persona: selectedPersona,
      selected_answer_styles: selectedAnswerStyles,
      custom_prompt: customPrompt,
      meeting_domains: meetingDomains,
      strategic_keywords: strategicKeywords,
      executive_snapshot: executiveSnapshot,
      seller_company: sellerCompany,
      seller_name: sellerName,
      client_company: clientCompany,
      client_names: clientNames,
      products_services: productsServices,
      product_domain: productDomain
    };

    try {
      await api.saveSettings(settingsToSave);
      setInitialSettings(settingsToSave);
      setSaveState("saved");
      showToast("Settings saved successfully!");
      setTimeout(() => setSaveState("idle"), 2000);
    } catch (error) {
      showToast("Error saving settings", "error");
      setSaveState("idle");
    }
  };

  const handleReset = () => {
    if (initialSettings) {
      setBotName(initialSettings.botName || initialSettings.bot_name || "SpikedAI");
      setSelectedPersona(initialSettings.selectedPersona || initialSettings.selected_persona || "balanced");
      setSelectedAnswerStyles(initialSettings.selectedAnswerStyles || initialSettings.selected_answer_styles || []);
      setCustomPrompt(initialSettings.customPrompt || initialSettings.custom_prompt || "");
      setMeetingDomains(initialSettings.meetingDomains || initialSettings.meeting_domains || []);
      setStrategicKeywords(initialSettings.strategicKeywords || initialSettings.strategic_keywords || []);
      setExecutiveSnapshot(initialSettings.executiveSnapshot || initialSettings.executive_snapshot || "");
      setSellerCompany(initialSettings.sellerCompany || initialSettings.seller_company || "");
      setSellerName(initialSettings.sellerName || initialSettings.seller_name || "");
      setClientCompany(initialSettings.clientCompany || initialSettings.client_company || "");
      setClientNames(initialSettings.clientNames || initialSettings.client_names || "");
      setProductsServices(initialSettings.productsServices || initialSettings.products_services || "");
      setProductDomain(initialSettings.productDomain || initialSettings.product_domain || "");
      showToast("Changes have been reset");
    }
  };

  const handleSaveGoal = async (goalToSave: MeetingGoal) => {
    const isEditing = !!editingGoal;
    try {
      if (isEditing) {
        const updatedGoal = await api.updateMeetingGoal(goalToSave);
        setMeetingGoals(goals => goals.map(g => (g.id === updatedGoal.id ? updatedGoal : g)));
        showToast("Goal updated successfully!");
      } else {
        const { id, ...newGoalPayload } = goalToSave;
        const addedGoal = await api.addMeetingGoal(newGoalPayload);
        setMeetingGoals(goals => [...goals, addedGoal]);
        showToast("Goal added successfully!");
      }
    } catch (error) {
      showToast(`Error: Could not ${isEditing ? 'update' : 'add'} goal`, "error");
    } finally {
      setIsModalOpen(false);
      setEditingGoal(null);
    }
  };
  
  const removeMeetingGoal = async (goalId: string) => {
    try {
      await api.deleteMeetingGoal(goalId);
      setMeetingGoals(goals => goals.filter((goal) => goal.id !== goalId));
      showToast("Goal removed successfully.");
    } catch (error) {
      showToast("Error: Could not remove goal", "error");
    }
  };

  const renderSaveButtonContent = () => {
    switch (saveState) {
      case "loading": return (<><Loader2 className="w-4 h-4 animate-spin" /><span>Saving...</span></>);
      case "saved": return (<><CheckCircle className="w-4 h-4" /><span>Saved!</span></>);
      default: return (<><Save className="w-4 h-4" /><span>Save Changes</span></>);
    }
  };

  const inputClass = `w-full px-4 py-3 border rounded-xl focus:border-blue-500 focus:outline-none focus:ring-2 transition-all duration-200 ${isDarkMode ? "bg-gray-700 border-gray-600 text-white placeholder-gray-400 focus:ring-blue-800" : "bg-gray-50 border-gray-300 text-gray-900 placeholder-gray-500 focus:ring-blue-200"}`;

  return (
    <div className={`min-h-screen transition-colors duration-300 ${isDarkMode ? "bg-gray-900 text-white" : "bg-gray-50 text-gray-900"}`}>
      <HelpChatWidget />
      {toast && (<Toast message={toast.message} type={toast.type} onDismiss={() => setToast(null)} />)}
      <GoalModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} onSave={handleSaveGoal} goal={editingGoal} isDarkMode={isDarkMode} />

      <div className="max-w-5xl mx-auto p-6">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center space-x-5">
            <button onClick={() => window.location.href = "/"} className={`p-2.5 rounded-xl transition-all duration-200 ${isDarkMode ? "hover:bg-gray-800 text-gray-400 hover:text-white" : "hover:bg-gray-200 text-gray-600 hover:text-gray-900"}`}>
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">Personalisation</h1>
              <p className={`text-sm mt-1 ${isDarkMode ? "text-gray-400" : "text-gray-600"}`}>Configure your AI sales copilot</p>
            </div>
          </div>
          <div className="flex items-center space-x-4">
            <button onClick={handleReset} disabled={!isDirty} className={`px-5 py-3 rounded-xl font-medium transition-all duration-200 flex items-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed ${isDarkMode ? "bg-gray-700 hover:bg-gray-600" : "bg-gray-200 hover:bg-gray-300"}`} title="Reset to last saved">
              <RotateCcw className="w-4 h-4" />
            </button>
            <button onClick={handleSave} disabled={!isDirty || saveState !== "idle"} className={`w-40 text-center bg-gradient-to-r text-white px-5 py-3 rounded-xl font-medium transition-all duration-200 flex items-center justify-center space-x-2 shadow-lg disabled:opacity-50 disabled:cursor-not-allowed ${saveState === "saved" ? "from-green-500 to-green-600" : "from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800"}`}>
              {renderSaveButtonContent()}
            </button>
          </div>
        </div>

        {/* --- TABS --- */}
        <div className={`flex flex-wrap border-b mb-8 ${isDarkMode ? "border-gray-700" : "border-gray-200"}`}>
          <button onClick={() => setActiveTab("context")} className={`flex items-center gap-2 px-6 py-4 font-medium transition-colors border-b-2 ${activeTab === "context" ? "border-blue-500 text-blue-500" : "border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"}`}><Target className="w-4 h-4" /> Meeting Context</button>
          <button onClick={() => setActiveTab("quality")} className={`flex items-center gap-2 px-6 py-4 font-medium transition-colors border-b-2 ${activeTab === "quality" ? "border-purple-500 text-purple-500" : "border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"}`}><MessageSquare className="w-4 h-4" /> Answer Quality</button>
          <button onClick={() => setActiveTab("goals")} className={`flex items-center gap-2 px-6 py-4 font-medium transition-colors border-b-2 ${activeTab === "goals" ? "border-red-500 text-red-500" : "border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"}`}><Compass className="w-4 h-4" /> Goals</button>
          <button onClick={() => setActiveTab("general")} className={`flex items-center gap-2 px-6 py-4 font-medium transition-colors border-b-2 ${activeTab === "general" ? "border-green-500 text-green-500" : "border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"}`}><Bot className="w-4 h-4" /> General & Bot</button>
        </div>

        <div className={`rounded-2xl p-8 shadow-sm border transition-colors duration-200 ${isDarkMode ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"}`}>
          
          {/* TAB 1: CONTEXT (DETECTION) */}
          {activeTab === "context" && (
            <div className="space-y-8 animate-fade-in">
              <div>
                <h2 className="text-xl font-semibold mb-1">Question Detection Context</h2>
                <p className={`text-sm ${isDarkMode ? "text-gray-400" : "text-gray-600"}`}>These fields help the AI listen for and detect relevant questions with higher accuracy.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="flex items-center gap-2 text-sm font-medium mb-2"><Building2 className="w-4 h-4 text-blue-500"/> Seller Company</label>
                  <input type="text" value={sellerCompany} onChange={e => setSellerCompany(e.target.value)} className={inputClass} placeholder="e.g., Salesforce" />
                </div>
                <div>
                  <label className="flex items-center gap-2 text-sm font-medium mb-2"><UserCheck className="w-4 h-4 text-blue-500"/> Seller Name(s)</label>
                  <input type="text" value={sellerName} onChange={e => setSellerName(e.target.value)} className={inputClass} placeholder="e.g., John Doe" />
                </div>
                <div>
                  <label className="flex items-center gap-2 text-sm font-medium mb-2"><Building2 className="w-4 h-4 text-orange-500"/> Client Company</label>
                  <input type="text" value={clientCompany} onChange={e => setClientCompany(e.target.value)} className={inputClass} placeholder="e.g., Acme Corp" />
                </div>
                <div>
                  <label className="flex items-center gap-2 text-sm font-medium mb-2"><UserCheck className="w-4 h-4 text-orange-500"/> Client Name(s)</label>
                  <input type="text" value={clientNames} onChange={e => setClientNames(e.target.value)} className={inputClass} placeholder="e.g., Jane Smith, CTO" />
                </div>
              </div>

              <div className="border-t pt-6 mt-6 dark:border-gray-700">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="flex items-center gap-2 text-sm font-medium mb-2"><Package className="w-4 h-4 text-purple-500"/> Target Products / Services</label>
                    <textarea value={productsServices} onChange={e => setProductsServices(e.target.value)} rows={3} className={inputClass} placeholder="e.g., Cloud ERP, Analytics Module" />
                  </div>
                  <div className="flex flex-col gap-6">
                    <div>
                      <label className="flex items-center gap-2 text-sm font-medium mb-2"><Target className="w-4 h-4 text-purple-500"/> Product Domain</label>
                      <input type="text" value={productDomain} onChange={e => setProductDomain(e.target.value)} className={inputClass} placeholder="e.g., Enterprise Software" />
                    </div>
                  </div>
                </div>

                {/* --- NEW: Meeting Focus / Domains --- */}
                <div className="mt-6">
                  <label className="flex items-center gap-2 text-sm font-medium mb-2"><Compass className="w-4 h-4 text-purple-500"/> Meeting Focus / Domains</label>
                  <p className={`text-xs mb-3 ${isDarkMode ? "text-gray-400" : "text-gray-600"}`}>Key topics the AI should prioritize during the conversation.</p>
                  <GenericTagInput 
                    items={meetingDomains} 
                    setItems={setMeetingDomains} 
                    suggestions={domainSuggestions} 
                    placeholder="Add a focus area..." 
                    isDarkMode={isDarkMode} 
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ANSWER QUALITY */}
          {activeTab === "quality" && (
            <div className="space-y-10 animate-fade-in">
              <div>
                <h2 className="text-xl font-semibold mb-1">Customer Persona</h2>
                <p className={`text-sm mb-4 ${isDarkMode ? "text-gray-400" : "text-gray-600"}`}>Choose the profile of the person you are meeting to adjust AI depth and tone.</p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  {customerPersonas.map((persona) => (
                    <button key={persona.id} onClick={() => handlePersonaSelect(persona.id)} className={`p-4 rounded-xl border-2 text-left transition-all duration-200 ${selectedPersona === persona.id ? (isDarkMode ? "border-purple-500 bg-purple-900/20" : "border-purple-500 bg-purple-50") : (isDarkMode ? "border-gray-600 hover:border-gray-500 hover:bg-gray-700" : "border-gray-200 hover:border-gray-300 hover:bg-gray-50")}`}>
                      <h3 className={`font-semibold mb-1 ${isDarkMode ? "text-white" : "text-gray-900"}`}>{persona.name}</h3>
                      <p className={`text-xs leading-relaxed ${isDarkMode ? "text-gray-400" : "text-gray-600"}`}>{persona.description}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h2 className="text-xl font-semibold mb-1">Answer Styles</h2>
                <p className={`text-sm mb-4 ${isDarkMode ? "text-gray-400" : "text-gray-600"}`}>Select styles to format your generated responses.</p>
                <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-3">
                  {answerStyles.map((style) => (
                    <button key={style.id} onClick={() => handleAnswerStyleToggle(style.id)} className={`p-3 rounded-lg border-2 text-left transition-all duration-200 ${selectedAnswerStyles.includes(style.id) ? (isDarkMode ? "border-green-500 bg-green-900/20" : "border-green-500 bg-green-50") : (isDarkMode ? "border-gray-600 hover:bg-gray-700" : "border-gray-200 hover:bg-gray-50")}`}>
                      <h3 className={`font-semibold text-sm mb-1 ${isDarkMode ? "text-white" : "text-gray-900"}`}>{style.name}</h3>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-6 border-t dark:border-gray-700">
                <div>
                  <h2 className="flex items-center gap-2 text-xl font-semibold mb-1"><Briefcase className="w-5 h-5 text-amber-500"/> Executive Snapshot</h2>
                  <p className={`text-sm mb-4 ${isDarkMode ? "text-gray-400" : "text-gray-600"}`}>Provide a brief summary of the account/opportunity.</p>
                  <textarea value={executiveSnapshot} onChange={(e) => setExecutiveSnapshot(e.target.value)} rows={7} className={inputClass} placeholder="e.g., Q3 renewal discussion, focus is on expanding to 500 seats..." />
                </div>
                <div>
                  <h2 className="flex items-center gap-2 text-xl font-semibold mb-1"><Key className="w-5 h-5 text-teal-500"/> Strategic Keywords</h2>
                  <p className={`text-sm mb-4 ${isDarkMode ? "text-gray-400" : "text-gray-600"}`}>Key jargon or competitors the AI should watch for.</p>
                  <GenericTagInput items={strategicKeywords} setItems={setStrategicKeywords} placeholder="Add a keyword..." isDarkMode={isDarkMode} />
                </div>
              </div>

              {/* Base System Prompt */}
              <div className="pt-6 border-t dark:border-gray-700">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-xl font-semibold mb-1">Base System Prompt</h2>
                    <p className={`text-sm ${isDarkMode ? "text-gray-400" : "text-gray-600"}`}>
                      Auto-generated based on your Persona and Style choices.
                    </p>
                  </div>
                  <div className="relative group">
                    <Info className="w-5 h-5 text-gray-500 cursor-help" />
                    <div className={`absolute bottom-full right-0 mb-2 w-64 p-3 rounded-lg text-sm text-white opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none z-10 ${isDarkMode ? "bg-gray-700" : "bg-gray-800"}`}>
                      You can edit this prompt directly if you need to override the automatic generation.
                    </div>
                  </div>
                </div>
                <textarea 
                  value={customPrompt} 
                  onChange={(e) => setCustomPrompt(e.target.value)} 
                  rows={6} 
                  className={inputClass} 
                  placeholder="System prompt will appear here as you select options..." 
                />
              </div>

            </div>
          )}

          {/* TAB 3: GOALS */}
          {activeTab === "goals" && (
            <div className="animate-fade-in">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-xl font-semibold">Custom Meeting Goals</h2>
                  <p className={`text-sm mt-1 ${isDarkMode ? "text-gray-400" : "text-gray-600"}`}>Define objectives to track meeting success.</p>
                </div>
                <button onClick={() => { setEditingGoal(null); setIsModalOpen(true); }} className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-semibold text-sm transition-colors ${isDarkMode ? "bg-red-600 text-white hover:bg-red-700" : "bg-red-500 text-white hover:bg-red-600"}`}>
                  <PlusCircle className="w-4 h-4" /> Add Goal
                </button>
              </div>
              <div className="space-y-3">
                {meetingGoals.length > 0 ? (
                  meetingGoals.map((goal) => (
                    <div key={goal.id} className={`group p-4 rounded-lg border transition-all duration-200 ${isDarkMode ? "bg-gray-700/50 border-gray-600" : "bg-gray-50 border-gray-200"}`}>
                      <div className="flex items-start justify-between">
                        <div className="flex items-start gap-4">
                          <span className="text-2xl mt-1">{goal.emoji_icon}</span>
                          <div>
                            <p className="font-semibold leading-snug">{goal.goal_description}</p>
                            <p className="text-sm text-gray-600 dark:text-gray-300 mt-1"><span className="font-medium">Criteria:</span> {goal.evaluation_criteria}</p>
                          </div>
                        </div>
                        <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button onClick={() => { setEditingGoal(goal); setIsModalOpen(true); }} className={`p-1.5 rounded-full ${isDarkMode ? "hover:bg-gray-600" : "hover:bg-gray-200"}`}><Edit className="w-4 h-4" /></button>
                          <button onClick={() => removeMeetingGoal(goal.id)} className={`p-1.5 rounded-full ${isDarkMode ? "hover:bg-gray-600" : "hover:bg-gray-200"}`}><X className="w-4 h-4" /></button>
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className={`text-center py-10 px-6 rounded-lg border-2 border-dashed ${isDarkMode ? "border-gray-700" : "border-gray-300"}`}>
                    <Compass className="mx-auto w-10 h-10 text-gray-400" />
                    <h3 className="mt-4 text-lg font-semibold">No goals defined yet</h3>
                    <p className="mt-1 text-sm text-gray-500">Click "Add Goal" to get started.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: GENERAL & BOT */}
          {activeTab === "general" && (
            <div className="space-y-8 animate-fade-in max-w-xl">
              <div>
                <label className="text-sm font-medium mb-2 block">Bot Name</label>
                <input type="text" value={botName} onChange={(e) => setBotName(e.target.value)} className={inputClass} placeholder="Enter bot name" />
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
};

export default SpikedAISettings;