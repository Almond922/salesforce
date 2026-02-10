import React, { useState, useMemo } from "react";
import { SlidersHorizontal, Filter, Tag, Bot, MessageSquare, LayoutGrid, Loader, X, Info, Users } from "lucide-react";
import HelpChatWidget from "../../HelpChatWidget";
import { SettingsCard, FormLabel, Slider, Select, RadioGroup, CheckboxGroup } from "../components/Shared";
import { SettingsModel, CustomerPersona, AnswerStyle } from "../types";

// --- Vector Config ---
export const VectorConfigPage = () => {
  const [topK, setTopK] = useState(5);
  const [chunkSize, setChunkSize] = useState(512);
  const [model, setModel] = useState("text-embedding-3-small");
  const [overlap, setOverlap] = useState("small");

  return (
    <div className="space-y-6">
      <HelpChatWidget />
      <SettingsCard
        title="Vector Configuration"
        description="Settings for how content is chunked and vectorized."
        icon={SlidersHorizontal}
      >
        <div className="space-y-6">
          <Slider
            label="Top K Results"
            value={topK}
            onChange={(e) => setTopK(Number(e.target.value))}
            min={1}
            max={20}
            step={1}
          />
          <Slider
            label="Chunk Size (Tokens)"
            value={chunkSize}
            onChange={(e) => setChunkSize(Number(e.target.value))}
            min={128}
            max={2048}
            step={128}
          />
          <Select
            label="Vector Embedding Model"
            value={model}
            onChange={(e) => setModel(e.target.value)}
          >
            <option value="intfloat/en5-large-v2">intfloat/en5-large-v2 (Default)</option>
          </Select>
          <RadioGroup
            label="Chunk Overlap"
            options={[
              { value: "none", label: "None" },
              { value: "small", label: "Small (10%)" },
              { value: "medium", label: "Medium (20%)" },
            ]}
            selectedValue={overlap}
            onChange={setOverlap}
          />
        </div>
      </SettingsCard>
    </div>
  );
};

// --- Retrieval Config ---
export const RetrievalPage = () => {
  const [retrievalMode, setRetrievalMode] = useState("hybrid");
  const [threshold, setThreshold] = useState(0.75);
  const [filtering, setFiltering] = useState(["enable"]);

  const handleFilterChange = (value: string) => {
    setFiltering(prev =>
      prev.includes(value)
        ? prev.filter(v => v !== value)
        : [...prev, value]
    );
  };

  return (
    <div className="space-y-6">
      <HelpChatWidget />
      <SettingsCard
        title="Retrieval Settings"
        description="Customize how the system fetches relevant information."
        icon={Filter}
      >
        <div className="space-y-6">
          <RadioGroup
            label="Retrieval Mode"
            options={[
              { value: "vector", label: "Vector Search" },
              { value: "hybrid", label: "Hybrid Search (Default)" },
              { value: "keyword", label: "Keyword Search" },
            ]}
            selectedValue={retrievalMode}
            onChange={setRetrievalMode}
          />
          <Slider
            label="Similarity Threshold"
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            min={0.5}
            max={1.0}
            step={0.01}
          />
          <CheckboxGroup
            label="Data Source Filtering"
            options={[
              { value: "enable", label: "Enable Data Source Filtering" },
              { value: "use_spaces", label: "Use 'Spaces' for fine-grained filtering" },
            ]}
            selectedValues={filtering}
            onChange={handleFilterChange}
          />
        </div>
      </SettingsCard>
    </div>
  );
};

// --- Business Rules ---
const MeetingDomainInput = ({
  meetingDomains,
  setMeetingDomains,
} : {
  meetingDomains: string[];
  setMeetingDomains: (domains: string[]) => void;
}) => {
  const [inputValue, setInputValue] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const allSuggestions = useMemo(() => ["SaaS Pricing Models", "Cloud Security", "AWS Services", "Enterprise Software", "B2B Marketing", "Financial Projections", "Technical Due Diligence", "API Integration", "Supply Chain Logistics"], []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setInputValue(value);
    if (value) {
      const filtered = allSuggestions.filter((suggestion) => suggestion.toLowerCase().includes(value.toLowerCase()) && !meetingDomains.includes(suggestion));
      setSuggestions(filtered);
    } else {
      setSuggestions([]);
    }
  };

  const addDomain = (domain: string) => {
    const trimmedDomain = domain.trim();
    if (trimmedDomain && !meetingDomains.includes(trimmedDomain)) {
      setMeetingDomains([...meetingDomains, trimmedDomain]);
    }
    setInputValue("");
    setSuggestions([]);
  };

  const removeDomain = (domainToRemove: string) => {
    setMeetingDomains(meetingDomains.filter((domain) => domain !== domainToRemove));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addDomain(inputValue);
    }
  };

  return (
    <div className="relative">
      <div className={`flex flex-wrap gap-2 rounded-xl p-2 min-h-[48px] border focus-within:border-blue-500 focus-within:ring-2 transition-all duration-200 bg-gray-50 border-gray-300 dark:bg-gray-700 dark:border-gray-600 dark:focus-within:ring-blue-800 focus-within:ring-blue-200`}>
        {meetingDomains.map((domain, index) => (
          <div key={index} className={`flex items-center gap-2 px-3 py-1 rounded-md text-sm font-medium bg-gray-200 text-gray-800 dark:bg-gray-600 dark:text-gray-100`}>
            {domain}
            <button onClick={() => removeDomain(domain)} className={`p-0.5 rounded-full hover:bg-gray-300 dark:hover:bg-gray-500`}><X className="w-3.5 h-3.5" /></button>
          </div>
        ))}
        <input type="text" value={inputValue} onChange={handleInputChange} onKeyDown={handleKeyDown} className="flex-grow bg-transparent p-1 focus:outline-none min-w-[120px]" placeholder="Add a topic..." />
      </div>
      {suggestions.length > 0 && (
        <div className={`absolute z-10 w-full mt-2 rounded-lg shadow-lg border overflow-hidden bg-white border-gray-200 dark:bg-gray-800 dark:border-gray-600`}>
          <ul className="max-h-40 overflow-y-auto">
            {suggestions.map((suggestion, index) => (<li key={index} onClick={() => addDomain(suggestion)} className={`px-4 py-2 cursor-pointer text-sm hover:bg-gray-100 dark:hover:bg-gray-700`}>{suggestion}</li>))}
          </ul>
        </div>
      )}
    </div>
  );
};

export const BusinessRulesPage = ({
  settings,
  setSettings,
}: {
  settings: SettingsModel | null;
  setSettings: React.Dispatch<React.SetStateAction<SettingsModel | null>>;
}) => {

  const handleDomainsChange = (domains: string[]) => {
    setSettings(prev => prev ? { ...prev, meetingDomains: domains } : null);
  };
  
  const handlePromptChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newPrompt = e.target.value;
    setSettings(prev => prev ? { ...prev, questionPrompt: newPrompt } : null);
  };

  if (!settings) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <HelpChatWidget />
      <SettingsCard
        title="Meeting Focus"
        description="Add topics to focus the AI Question detection"
        icon={Tag}
      >
        <MeetingDomainInput 
          meetingDomains={settings.meetingDomains}
          setMeetingDomains={handleDomainsChange}
        />
      </SettingsCard>

      <SettingsCard
        title="Question Detection Logic"
        description="Customize the system prompt used to identify questions during meetings."
        icon={Bot}
      >
        <FormLabel htmlFor="question-prompt">System Prompt for Question Detection</FormLabel>
        <textarea
          id="question-prompt"
          value={settings.questionPrompt}
          onChange={handlePromptChange}
          rows={6}
          className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all text-sm leading-relaxed"
          placeholder="Enter prompt logic..."
        />
      </SettingsCard>
    </div>
  );
};

// --- Answer Config ---
export const AnswerConfigPage = ({
  settings,
  setSettings,
}: {
  settings: SettingsModel | null;
  setSettings: React.Dispatch<React.SetStateAction<SettingsModel | null>>;
}) => {
  const customerPersonas: CustomerPersona[] = [
    { id: "balanced", name: "Balanced (Default)", description: "Versatile profile for general business users in B2B settings", prompt: "" },
    { id: "technical", name: "Technical", description: "Deep technical, jargon-friendly (CTO, VP Engineering, Tech Lead, Solution Architect)", prompt: "You are speaking to a technical decision maker — such as a CTO, VP Engineering, Tech Lead, or Solution Architect. Use deep technical language and industry-specific terminology where appropriate. Focus on topics like backend architecture, API/SDK availability, developer documentation, scalability, latency benchmarks, data residency, encryption standards, CI/CD compatibility, and how the solution fits into their existing stack. Provide detailed, technically sound answers, and be prepared to back claims with architecture diagrams or benchmarks." },
    { id: "finance", name: "Financial", description: "ROI-driven, cost-benefit analysis (CFO, Financial Controller, Budget Owner)", prompt: "You are speaking to a finance executive — such as a CFO, Controller, or Procurement Lead. Your tone should be ROI-driven, concise, and focused on financial impact. Emphasize cost-efficiency, pricing model clarity, return on investment (ROI), total cost of ownership (TCO), and how the investment aligns with budget cycles. Support claims with financial data, comparisons, or break-even analysis. Avoid fluff — every point should speak to value and resource optimization." },
    { id: "executive", name: "Business Executives", description: "Layman, operational clarity, Strategic, high-level impact (CEO, Managing Director, Founder, Business Head)", prompt: "You are speaking to a senior business executive — such as a CEO, Founder, or Managing Director. Use a strategic, visionary tone. Focus on long-term business impact, market differentiation, competitive positioning, growth enablement, and leadership alignment. Emphasize how the solution supports strategic goals, future scalability, and innovation. Speak in terms of outcomes, high-level KPIs, and category leadership. Avoid deep technical or operational detail unless asked." },
  ];

  const answerStyles: AnswerStyle[] = [
    { id: "concise", name: "Concise Answer", description: "Give a short, high-level answer suitable for quick consumption or alerts", prompt: "Provide a quick summary or one-sentence insight. Avoid depth. Designed for immediate clarity without elaboration."},
    { id: "in_depth", name: "In-Depth Response", description: "Comprehensive, structured answer with examples, comparisons, and rich detail", prompt: "Offer a full breakdown of the topic. Include contextual background, examples, benefits, challenges, and comparisons. Prioritize clarity, completeness, and readability."},
    { id: "points_format", name: "Answer in Points", description: "Structure responses as bullet points", prompt: "Structure all responses as clear, concise bullet points. Use numbered lists or bullet points to organize information. Make each point actionable and easy to scan. Avoid long paragraphs and break down complex information into digestible points."},
    { id: "with_analogy", name: "Use Analogy", description: "Use real-world analogies or metaphors to explain technical concepts", prompt: "Explain the topic using a familiar metaphor or analogy. Ensure the analogy simplifies the concept without distorting the meaning. Clarify both the analogy and its real-world mapping."},
    { id: "technical_terms", name: "Define Technical Terms", description: "Include brief, clear definitions of key technical concepts used in the answer", prompt: "Where relevant, define technical terms in plain language. Format as 'Term: Definition'. Keep explanations short and understandable."},
    { id: "sales_points", name: "Sales Points", description: "Present benefits as persuasive selling points", prompt: "Highlight key advantages of the product/service in a way that resonates with buyer pain points. Focus on ROI, usability, efficiency, and ease of integration."},
    { id: "key_statistics", name: "Key Statistics", description: "Include impactful, quantitative data points", prompt: "Insert 3-7 high-impact stats or KPIs that reinforce the argument. Format cleanly. Prioritize relevance and credibility."},
    { id: "case_study", name: "Case Study Summary", description: "Use a real or hypothetical success story to illustrate impact", prompt: "Summarize a real-world scenario using SPSR: Situation, Problem, Solution, Result. Keep each section concise but informative."},
    { id: "competitive_comparison", name: "Competitive Comparison", description: "Provide a side-by-side comparison of your solution and others", prompt: "Use a table or bullets to compare your solution with alternatives across multiple criteria (features, integration, pricing, support, etc.). Highlight clear advantages."},
    { id: "customer_queries", name: "Anticipated Customer Questions", description: "Predict what the customer might ask next", prompt: "List common follow-up questions a customer or stakeholder might ask. Use these to guide future responses or FAQs."},
    { id: "information_gap", name: "Information Gap", description: "Call out missing or unclear information the user should consider", prompt: "Identify what is *not* yet known or shared and what further information could enhance the analysis or decision-making."},
    { id: "pricing_summary", name: "Pricing Overview", description: "Offer an overview of pricing models, tiers, or TCO", prompt: "Summarize the pricing structure, customization options, and overall value proposition. Highlight flexibility or TCO advantages where relevant."},
  ];

  const handlePersonaSelect = (personaId: string) => {
    const personaPrompt = customerPersonas.find((p) => p.id === personaId)?.prompt || "";
    const stylePrompts = settings?.selectedAnswerStyles
      .map((id) => answerStyles.find((s) => s.id === id)?.prompt)
      .filter(Boolean)
      .join("\n\n") || "";
    const newPrompt = [personaPrompt, stylePrompts].filter(Boolean).join("\n\n").trim();

    setSettings(prev => prev ? { 
      ...prev, 
      selectedPersona: personaId, 
      customPrompt: newPrompt 
    } : null);
  };

  const handleAnswerStyleToggle = (styleId: string) => {
    if (!settings) return;
    
    const newStyles = settings.selectedAnswerStyles.includes(styleId) 
      ? settings.selectedAnswerStyles.filter((id) => id !== styleId) 
      : [...settings.selectedAnswerStyles, styleId];

    const personaPrompt = customerPersonas.find((p) => p.id === settings.selectedPersona)?.prompt || "";
    const stylePrompts = newStyles
      .map((id) => answerStyles.find((s) => s.id === id)?.prompt)
      .filter(Boolean)
      .join("\n\n");
    const newPrompt = [personaPrompt, stylePrompts].filter(Boolean).join("\n\n").trim();

    setSettings(prev => prev ? { 
      ...prev, 
      selectedAnswerStyles: newStyles, 
      customPrompt: newPrompt 
    } : null);
  };
  
  const handleCustomPromptChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newPrompt = e.target.value;
    setSettings(prev => prev ? { ...prev, customPrompt: newPrompt } : null);
  };
  
  if (!settings) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <HelpChatWidget />
      <div className="lg:col-span-2 space-y-6">
        <SettingsCard
          title="Customer Persona"
          description="Choose one persona to affect the AI's tone, depth, and focus."
          icon={Users}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {customerPersonas.map((persona) => (
              <button 
                key={persona.id} 
                onClick={() => handlePersonaSelect(persona.id)} 
                className={`p-5 rounded-xl border-2 text-left transition-all duration-200 hover:shadow-md ${
                  settings.selectedPersona === persona.id
                    ? "border-blue-500 bg-blue-50 dark:bg-blue-900/30 dark:border-blue-500"
                    : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
                }`}
              >
                <h3 className="font-semibold mb-1 text-gray-900 dark:text-gray-100">{persona.name}</h3>
                <p className="text-sm leading-relaxed text-gray-600 dark:text-gray-400">{persona.description}</p>
              </button>
            ))}
          </div>
        </SettingsCard>

        <SettingsCard
          title="Answer Styles"
          description="Select multiple styles to customize responses."
          icon={MessageSquare}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {answerStyles.map((style) => (
              <button 
                key={style.id} 
                onClick={() => handleAnswerStyleToggle(style.id)} 
                className={`p-5 rounded-xl border-2 text-left transition-all duration-200 hover:shadow-md ${
                  settings.selectedAnswerStyles.includes(style.id)
                    ? "border-blue-500 bg-blue-50 dark:bg-blue-900/30 dark:border-blue-500"
                    : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
                }`}
              >
                <h3 className="font-semibold mb-1 text-gray-900 dark:text-gray-100">{style.name}</h3>
                <p className="text-sm leading-relaxed text-gray-600 dark:text-gray-400">{style.description}</p>
              </button>
            ))}
          </div>
        </SettingsCard>
      </div>

      <div className="lg:col-span-1">
        <div className="sticky top-6 space-y-6">
          <SettingsCard
            title="System Prompt"
            description="Customize your AI Copilot."
            icon={Bot}
          >
            <div className="flex items-center justify-between mb-2">
              <FormLabel htmlFor="system-prompt">Generated System Prompt</FormLabel>
              <div className="relative group">
                <Info className="w-4 h-4 text-gray-400 dark:text-gray-500" />
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-60 p-2 bg-gray-800 text-white text-xs rounded shadow-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                  The system prompt is auto-generated, but you can edit it directly.
                </div>
              </div>
            </div>
            <textarea
              id="system-prompt"
              value={settings.customPrompt}
              onChange={handleCustomPromptChange}
              rows={20}
              className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all text-sm leading-relaxed"
              placeholder="Select a persona or style to generate a prompt..."
            />
          </SettingsCard>
        </div>
      </div>
    </div>
  );
};

// --- Search Results Config ---
export const SearchResultsPage = () => {
  const [showOptions, setShowOptions] = useState(["snippet", "score", "filename"]);
  const [sortOrder, setSortOrder] = useState("relevance");
  const [highlighting, setHighlighting] = useState(true);

  const handleShowOptionsChange = (value: string) => {
    setShowOptions(prev =>
      prev.includes(value)
        ? prev.filter(v => v !== value)
        : [...prev, value]
    );
  };

  return (
    <div className="space-y-6">
      <SettingsCard
        title="Search Result Presentation"
        description="Configure how search results are displayed to the user."
        icon={LayoutGrid}
      >
        <div className="space-y-6">
          <CheckboxGroup
            label="Visible Result Components"
            options={[
              { value: "snippet", label: "Show Content Snippet" },
              { value: "score", label: "Show Relevance Score" },
              { value: "filename", label: "Show Source Filename" },
              { value: "url", label: "Show Source URL (if available)" },
            ]}
            selectedValues={showOptions}
            onChange={handleShowOptionsChange}
          />
          <RadioGroup
            label="Default Sort Order"
            options={[
              { value: "relevance", label: "Relevance" },
              { value: "date_desc", label: "Date Added (Newest First)" },
              { value: "date_asc", label: "Date Added (Oldest First)" },
            ]}
            selectedValue={sortOrder}
            onChange={setSortOrder}
          />
          <div>
            <FormLabel>Search Term Highlighting</FormLabel>
            <button
              onClick={() => setHighlighting(!highlighting)}
              className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 dark:focus:ring-offset-gray-900 ${
                highlighting ? "bg-blue-600" : "bg-gray-200 dark:bg-gray-700"
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white dark:bg-gray-300 shadow ring-0 transition duration-200 ease-in-out ${
                  highlighting ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>
        </div>
      </SettingsCard>
    </div>
  );
};