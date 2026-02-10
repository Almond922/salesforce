import { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Users,
  BarChart3,
  Loader,
  User,
  Globe,
  Target,
  AlertCircle,
  X,
  ListChecks,
  CheckCircle,
  Clock,
  Maximize2,
  Minimize2,
  ChevronUp,
  ChevronDown,
  Printer,
  History,
  FileClock,
  Eye,
  Calendar,
  FileText,
  Key,
  Save,
  UploadCloud,
  RotateCcw // Added for Reset button
} from "lucide-react";
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm'; 
import { saveAs } from "file-saver";
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

import HelpChatWidget from "../../HelpChatWidget"; 
import { SettingsCard, FormLabel, CustomInput, CustomTextArea, Select } from "../components/Shared";
import { useAuth } from "../../../AuthContext";
import { api } from "../api";
import { JobStatusResponseV2, ProfileRequestV2, JobProgress } from "../types";

// --- CONFIGURATION ---
const API_BASE_URL = "https://spikedai-production-application-409019309412.us-central1.run.app"; 
const INDUSTRIES = [
    "Technology / SaaS", "Healthcare", "Finance", "Banking", "Insurance", "E-commerce",
    "Education", "Manufacturing", "Retail", "Telecommunications", "Real Estate",
    "Media & Entertainment", "Logistics & Supply Chain", "Energy & Utilities",
    "Government / Public Sector", "Other",
];

// --- Types ---
interface HistoryProfile {
  id: string;
  user_id: string;
  job_id: string;
  job_data: {
    // V2 Structure
    buyer_snapshot?: { name?: string; content?: string; status?: string };
    comprehensive_report?: { content?: string; status?: string };
    keywords?: { content?: string; status?: string };
    // Legacy / Fallback support
    buyer_persona?: { name?: string; content?: string };
    company_mapping?: { buyer_company?: string; content?: string };
    [key: string]: any; 
  };
  created_at: string;
  updated_at: string;
}

// --- Enhanced Markdown Component ---
const RichMarkdown = ({ content }: { content: string }) => {
    return (
        <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
                h1: ({ node, ...props }) => (
                    <h1 className="text-2xl md:text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-blue-700 to-purple-600 mb-6 mt-8 pb-2 border-b border-gray-200 dark:border-gray-700" {...props} />
                ),
                h2: ({ node, ...props }) => (
                    <h2 className="text-xl md:text-2xl font-bold text-gray-800 dark:text-gray-100 mt-6 mb-3 flex items-center" {...props} />
                ),
                h3: ({ node, ...props }) => (
                    <h3 className="text-lg font-semibold text-blue-700 dark:text-blue-400 mt-4 mb-2" {...props} />
                ),
                p: ({ node, ...props }) => (
                    <p className="text-gray-600 dark:text-gray-300 leading-relaxed mb-4 text-sm md:text-base" {...props} />
                ),
                ul: ({ node, ...props }) => (
                    <ul className="list-disc list-outside ml-5 space-y-2 mb-4 text-gray-600 dark:text-gray-300" {...props} />
                ),
                ol: ({ node, ...props }) => (
                    <ol className="list-decimal list-outside ml-5 space-y-2 mb-4 text-gray-600 dark:text-gray-300" {...props} />
                ),
                li: ({ node, ...props }) => (
                    <li className="pl-1" {...props} />
                ),
                blockquote: ({ node, ...props }) => (
                    <blockquote className="border-l-4 border-purple-500 bg-purple-50 dark:bg-purple-900/20 pl-4 py-3 pr-2 my-4 rounded-r-lg italic text-gray-700 dark:text-gray-300 shadow-sm" {...props} />
                ),
                table: ({ node, ...props }) => (
                    <div className="overflow-x-auto my-6 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
                        <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700" {...props} />
                    </div>
                ),
                thead: ({ node, ...props }) => (
                    <thead className="bg-gray-50 dark:bg-gray-800" {...props} />
                ),
                th: ({ node, ...props }) => (
                    <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider" {...props} />
                ),
                td: ({ node, ...props }) => (
                    <td className="px-6 py-4 whitespace-normal text-sm text-gray-600 dark:text-gray-300 border-t border-gray-100 dark:border-gray-800" {...props} />
                ),
                a: ({ node, ...props }) => (
                    <a className="text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 underline underline-offset-2 transition-colors" target="_blank" rel="noopener noreferrer" {...props} />
                ),
                hr: ({ node, ...props }) => (
                    <hr className="my-8 border-t border-gray-200 dark:border-gray-700" {...props} />
                )
            }}
        >
            {content}
        </ReactMarkdown>
    );
};

// --- Modal Component ---
const UserProfileModal = ({
    isVisible,
    onClose,
    profile,
    onSave,
}: {
    isVisible: boolean;
    onClose: () => void;
    profile: {
        sellerName: string;
        sellerCompany: string;
        sellerIndustry: string;
        sellerLinkedinUrl: string;
        sellerWebsite: string;
        sellerJobProfile: string;
        sellerTargetSolution: string;
        sellerBrochure: string;
    };
    onSave: (newProfile: typeof profile) => void;
}) => {
    const [localProfile, setLocalProfile] = useState(profile);

    useEffect(() => {
        if (isVisible) {
            setLocalProfile(profile);
        }
    }, [isVisible, profile]);

    const handleChange = (key: keyof typeof profile, value: string) => {
        setLocalProfile((prev: any) => ({ ...prev, [key]: value }));
    };

    if (!isVisible) return null;

    return (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4 overflow-y-auto print:hidden">
            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl w-full max-w-2xl transform transition-all my-8">
                <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-700">
                    <h2 className="text-xl font-semibold text-gray-900 dark:text-white flex items-center space-x-2">
                        <User className="w-5 h-5 text-blue-500" />
                        <span>My User Profile (Deal Strategy Info)</span>
                    </h2>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                        <X className="w-6 h-6" />
                    </button>
                </div>
                <div className="p-6 space-y-6 max-h-[70vh] overflow-y-auto">
                    <p className="text-sm text-gray-500 dark:text-gray-400 bg-blue-50 dark:bg-blue-900/20 p-3 rounded-lg border border-blue-100 dark:border-blue-800">
                        This information is used by the AI to generate a personalized deal strategy based on your role, company, and specific solution focus.
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="md:col-span-2">
                            <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-2 border-b pb-1 border-gray-100 dark:border-gray-700">Identity</h3>
                        </div>
                        <div>
                            <FormLabel htmlFor="seller-name">Your Name *</FormLabel>
                            <CustomInput id="seller-name" value={localProfile.sellerName} onChange={(e: any) => handleChange('sellerName', e.target.value)} placeholder="Jane Smith" />
                        </div>
                        <div>
                            <FormLabel htmlFor="seller-job">Your Job Profile</FormLabel>
                            <CustomInput id="seller-job" value={localProfile.sellerJobProfile} onChange={(e: any) => handleChange('sellerJobProfile', e.target.value)} placeholder="Account Executive" />
                        </div>
                        <div>
                            <FormLabel htmlFor="seller-company">Your Company *</FormLabel>
                            <CustomInput id="seller-company" value={localProfile.sellerCompany} onChange={(e: any) => handleChange('sellerCompany', e.target.value)} placeholder="SpikedAI" />
                        </div>
                         <div>
                            <FormLabel htmlFor="seller-website">Company Website</FormLabel>
                            <CustomInput id="seller-website" value={localProfile.sellerWebsite} onChange={(e: any) => handleChange('sellerWebsite', e.target.value)} placeholder="https://company.com" />
                        </div>
                        <div className="md:col-span-2">
                             <FormLabel htmlFor="seller-industry">Your Industry</FormLabel>
                             <select
                                id="seller-industry"
                                value={localProfile.sellerIndustry}
                                onChange={(e) => handleChange('sellerIndustry', e.target.value)}
                                className="w-full border rounded-lg px-3 py-2 bg-gray-50 dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white focus:ring-blue-500 focus:border-blue-500"
                            >
                                <option value="">Select an industry</option>
                                {INDUSTRIES.map((industry) => (
                                <option key={industry} value={industry}>
                                    {industry}
                                </option>
                                ))}
                            </select>
                        </div>
                        <div className="md:col-span-2">
                             <FormLabel htmlFor="seller-linkedin">Your LinkedIn URL (Optional)</FormLabel>
                             <CustomInput id="seller-linkedin" value={localProfile.sellerLinkedinUrl} onChange={(e: any) => handleChange('sellerLinkedinUrl', e.target.value)} placeholder="https://linkedin.com/in/..." />
                        </div>

                        <div className="md:col-span-2 mt-2">
                            <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-2 border-b pb-1 border-gray-100 dark:border-gray-700">Product & Strategy</h3>
                        </div>
                        <div className="md:col-span-2">
                            <FormLabel htmlFor="target-solution">Target Solution / Product Focus</FormLabel>
                            <CustomInput id="target-solution" value={localProfile.sellerTargetSolution} onChange={(e: any) => handleChange('sellerTargetSolution', e.target.value)} placeholder="e.g., Enterprise Cloud Platform" />
                        </div>
                        <div className="md:col-span-2">
                            <FormLabel htmlFor="seller-brochure">Product Brochure / Value Prop (Plain Text)</FormLabel>
                            <CustomTextArea 
                                id="seller-brochure" 
                                value={localProfile.sellerBrochure} 
                                onChange={(e: any) => handleChange('sellerBrochure', e.target.value)} 
                                rows={5}
                                placeholder="Paste your product description, key benefits, pricing model, and value proposition here..." 
                            />
                        </div>
                    </div>
                </div>
                <div className="p-5 flex justify-end items-center space-x-3 bg-gray-50 dark:bg-gray-800/50 border-t border-gray-100 dark:border-gray-700 rounded-b-xl">
                    <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-300 dark:border-gray-600">Cancel</button>
                    <button onClick={() => onSave(localProfile)} className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 shadow-sm">Save Profile</button>
                </div>
            </div>
        </div>
    );
};

const EmptyProfileNotification = ({ onOpenProfile }: { onOpenProfile: () => void }) => (
    <div className="p-4 bg-yellow-50 dark:bg-yellow-900/30 border border-yellow-200 dark:border-yellow-800/50 rounded-lg flex items-start space-x-3 print:hidden">
        <AlertCircle className="w-5 h-5 text-yellow-600 flex-shrink-0 mt-0.5" />
        <div className="flex-1">
            <p className="text-sm font-medium text-yellow-800 dark:text-yellow-300">
                Seller Profile is Incomplete
            </p>
            <p className="text-xs text-yellow-700 dark:text-yellow-400 mt-1">
                For a complete **Deal Strategy** analysis, please update your User Profile with your Name, Company, and Product details.
            </p>
        </div>
        <button 
            onClick={onOpenProfile} 
            className="flex-shrink-0 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-100 rounded-md hover:bg-blue-200 dark:bg-blue-900/50 dark:text-blue-300 dark:hover:bg-blue-900"
        >
            Update Profile
        </button>
    </div>
);

const JobProgressTracker = ({ progress, sections, errors }: { progress: JobProgress, sections: JobStatusResponseV2['sections'], errors: string[] }) => {
    
    // V2 Pipeline Stages
    const phases = [
        {
            name: "Phase 1: Data Collection",
            steps: [
                { key: "buyer_linkedin_search", label: "Buyer LinkedIn Search" },
                { key: "buyer_linkedin_scraping", label: "Buyer Profile Analysis" },
                { key: "seller_linkedin_search", label: "Seller LinkedIn Search" },
                { key: "seller_linkedin_scraping", label: "Seller Profile Analysis" },
            ]
        },
        {
            name: "Phase 2: SpikedAI Multi-Agent System at Work",
            steps: [
                 { key: "unified_generation", label: "Generating Comprehensive Report & Strategy" },
            ]
        }
    ];

    const getStatusConfig = (status: string) => {
        switch(status) {
            case 'completed': return { icon: CheckCircle, color: 'text-green-500', bg: 'bg-green-100 text-green-700' };
            case 'running': return { icon: Loader, color: 'text-blue-500 animate-spin', bg: 'bg-blue-100 text-blue-700' }; 
            case 'failed': case 'error': return { icon: AlertCircle, color: 'text-red-500', bg: 'bg-red-100 text-red-700' };
            case 'skipped': return { icon: X, color: 'text-gray-400', bg: 'bg-gray-100 text-gray-500' }; 
            default: return { icon: Clock, color: 'text-gray-300', bg: 'bg-gray-100 text-gray-400' };
        }
    };
    
    const totalSteps = phases.reduce((acc, phase) => acc + phase.steps.length, 0);

    // Only count completed steps that are visible in the phases to prevent >100%
    const completedSteps = phases.reduce((acc, phase) => {
        return acc + phase.steps.filter(step => progress[step.key] === 'completed').length;
    }, 0);

    const percentage = Math.round((completedSteps / totalSteps) * 100);

    return (
        <div className="p-5 bg-gray-50 dark:bg-gray-700/50 rounded-lg space-y-4 border dark:border-gray-600 print:hidden">
            <div className="flex justify-between items-center mb-2">
                 <h4 className="font-semibold text-gray-800 dark:text-gray-200 flex items-center space-x-2">
                    <ListChecks className="w-5 h-5 text-blue-600" />
                    <span>Processing Pipeline (V2)</span>
                </h4>
                <span className="text-sm font-bold text-blue-600 dark:text-blue-400">{Math.min(percentage, 100)}%</span>
            </div>
            
            <div className="w-full bg-gray-200 dark:bg-gray-600 rounded-full h-2.5 mb-6">
                <div className="bg-blue-600 h-2.5 rounded-full transition-all duration-500 ease-out" style={{ width: `${Math.min(percentage, 100)}%` }}></div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {phases.map((phase, idx) => (
                    <div key={idx} className="space-y-3">
                        <h5 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-600 pb-1">
                            {phase.name}
                        </h5>
                        <ul className="space-y-2">
                            {phase.steps.map((step) => {
                                const status = progress[step.key] || 'pending';
                                const { icon: Icon, color, bg } = getStatusConfig(status);
                                return (
                                  <li key={step.key} className="flex items-center justify-between text-xs">
                                    <div className="flex items-center space-x-2 text-gray-700 dark:text-gray-300">
                                        <Icon className={`w-3.5 h-3.5 flex-shrink-0 ${color}`} />
                                        <span>{step.label}</span>
                                    </div>
                                    {status !== 'pending' && (
                                        <span className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-bold ${bg}`}>
                                            {status}
                                        </span>
                                    )}
                                  </li>
                                );
                            })}
                        </ul>
                    </div>
                ))}
            </div>
            
             {errors.length > 0 && (
                <div className="mt-4 p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800/50 text-red-700 dark:text-red-300 text-sm rounded-lg">
                    <div className="font-medium flex items-center gap-2 mb-1">
                        <AlertCircle className="w-4 h-4" />
                        Processing Errors:
                    </div>
                    <ul className="list-disc list-inside space-y-1">
                        {errors.map((err, index) => <li key={index} className="text-xs">{err}</li>)}
                    </ul>
                </div>
            )}
        </div>
    );
};

const FinalReportDisplay = ({ 
    sections, 
    errors, 
    jobId, 
    isSummarized, 
    onSaveContext,
    buyerInfo
}: { 
    sections: JobStatusResponseV2['sections'], 
    errors: string[], 
    jobId: string, 
    isSummarized: boolean, 
    onSummarize: (jobId: string) => void,
    onSaveContext: (type: 'keywords' | 'snapshot', content: string) => void,
    buyerInfo: { name: string; company: string }
}) => {
    const { session } = useAuth();
    const [viewMode, setViewMode] = useState<'list'>('list');
    const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
        'comprehensive_report': true 
    });
    const [savingKey, setSavingKey] = useState<string | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    
    // Ref for PDF generation
    const reportRef = useRef<HTMLDivElement>(null);

    const toggleSection = (key: string) => {
        setExpandedSections(prev => ({
            ...prev,
            [key]: !prev[key]
        }));
    };

    const expandAll = () => {
        const allKeys = orderedSections.map(s => s.key).reduce((acc, key) => ({ ...acc, [key]: true }), {});
        setExpandedSections(allKeys);
    };

    const collapseAll = () => {
        setExpandedSections({});
    };

    const handlePrint = () => {
        window.print();
    };
    
    // --- UPDATED SAVE FUNCTION ---
    const handleSaveToHub = async () => {
        if (!session?.access_token) {
            alert("Authentication required to save to Content Hub.");
            return;
        }

        setIsUploading(true);
        try {
            const input = reportRef.current;
            if (!input) throw new Error("Report template not found");

            // 1. Generate Canvas with Scale 1.0 (Standard DPI)
            const canvas = await html2canvas(input, { 
                scale: 1.0,  // Reduced from 1.5/2.0 to 1.0 to save memory
                useCORS: true,
                logging: false
            });

            // 2. Export as JPEG with 0.7 Quality (Huge size reduction)
            const imgData = canvas.toDataURL('image/jpeg', 0.7); 

            const pdf = new jsPDF('p', 'mm', 'a4');
            const pdfWidth = pdf.internal.pageSize.getWidth();
            const pdfHeight = pdf.internal.pageSize.getHeight();
            
            // Calculate image height based on canvas dimensions
            const imgWidth = pdfWidth;
            const imgHeight = (canvas.height * imgWidth) / canvas.width;

            let heightLeft = imgHeight;
            let position = 0;

            // 3. Add Image as JPEG to PDF
            pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, imgHeight);
            heightLeft -= pdfHeight;

            while (heightLeft >= 0) {
                position = heightLeft - imgHeight;
                pdf.addPage();
                pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, imgHeight);
                heightLeft -= pdfHeight;
            }

            // Create Blob and File
            const pdfBlob = pdf.output('blob');
            
            // Log size for verification
            console.log(`Generated PDF Size: ${(pdfBlob.size / 1024 / 1024).toFixed(2)} MB`);

            const sanitizedName = `${buyerInfo.name}_${buyerInfo.company}`.replace(/[^a-z0-9]/gi, '_');
            const filename = `KYC_Report_${sanitizedName}_${jobId.slice(0,6)}.pdf`;
            const file = new File([pdfBlob], filename, { type: "application/pdf" });

            // 1. Download Locally (Optional)
            saveAs(pdfBlob, filename);

            // 2. Upload to Content Hub
            await api.uploadDocument(
                file, 
                `KYC Analysis Report for ${buyerInfo.name} at ${buyerInfo.company}`, 
                ["KYC_Reports"], 
                true,
                session.access_token
            );

            alert("Report successfully downloaded and saved to Content Hub!");

        } catch (error: any) {
            console.error("Failed to save report:", error);
            alert(`Failed to save report: ${error.message}`);
        } finally {
            setIsUploading(false);
        }
    };
    // ----------------------------

    const handleSaveClick = async (key: string, content: string) => {
        setSavingKey(key);
        const type = key === 'keywords' ? 'keywords' : 'snapshot';
        await onSaveContext(type, content);
        setSavingKey(null);
    };
    
    // V2 Sections
    const orderedSections = [
        { key: 'buyer_snapshot', title: "Executive Snapshot", icon: User, color: "text-blue-600" },
        { key: 'keywords', title: "Strategic Keywords", icon: Key, color: "text-purple-600" },
        { key: 'comprehensive_report', title: "Comprehensive Analysis Report", icon: FileText, color: "text-gray-900" },
    ];

    const PrintPortal = ({ children }: { children: React.ReactNode }) => {
      if (typeof window === "undefined") return null;
      return createPortal(
        <div id="print-root" className="hidden print:block absolute top-0 left-0 w-full h-full bg-white z-[9999]">
             <style>{`
                @media print {
                  body > *:not(#print-root) {
                    display: none !important;
                  }
                  body {
                    margin: 0;
                    padding: 0;
                    overflow: visible !important;
                  }
                  #print-root {
                    display: block !important;
                    position: absolute !important;
                    top: 0;
                    left: 0;
                    width: 100%;
                    height: auto;
                    visibility: visible !important;
                  }
                }
            `}</style>
          {children}
        </div>,
        document.body
      );
    };

    if (errors.length > 0 && Object.keys(sections).length === 0) {
        return (
            <div className="space-y-6">
                <div className="p-6 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800/50 text-red-700 dark:text-red-300 rounded-xl">
                    <AlertCircle className="w-8 h-8 mx-auto mb-2 text-red-500" />
                    <h3 className="font-bold text-lg mb-2 text-center">Generation Failed</h3>
                     <ul className="list-disc list-inside space-y-1 text-sm bg-white dark:bg-gray-800 p-4 rounded-lg border dark:border-gray-700 shadow-sm">
                        {errors.map((err, index) => <li key={index}>{err}</li>)}
                    </ul>
                </div>
            </div>
        );
    }

    if (Object.keys(sections).length === 0) {
         return (
            <div className="text-center p-6 bg-yellow-50 dark:bg-yellow-900/30 border border-yellow-200 dark:border-yellow-800/50 text-yellow-700 dark:text-yellow-300 rounded-xl">
                <AlertCircle className="w-8 h-8 mx-auto mb-2 text-yellow-500" />
                <p className="font-medium">No results to display</p>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-col xl:flex-row justify-between items-center p-4 bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 sticky top-0 z-10 backdrop-blur-xl bg-white/90 dark:bg-gray-800/90 transition-all print:hidden">
                <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-3 xl:mb-0 flex items-center">
                    <BarChart3 className="w-6 h-6 mr-2 text-blue-600"/>
                    {isSummarized ? "Executive Summary Report" : "Full Deep Analysis Report"}
                </h2>
                
                <div className="flex flex-wrap items-center gap-2 justify-center xl:justify-end w-full xl:w-auto">
                    {viewMode === 'list' && (
                        <div className="flex bg-gray-100 dark:bg-gray-700 rounded-lg p-1 mr-2 md:flex">
                            <button onClick={expandAll} className="p-1.5 text-gray-600 dark:text-gray-300 hover:text-blue-600 rounded-md" title="Expand All"><Maximize2 className="w-4 h-4" /></button>
                            <div className="w-px bg-gray-300 dark:bg-gray-600 mx-1 my-1"></div>
                            <button onClick={collapseAll} className="p-1.5 text-gray-600 dark:text-gray-300 hover:text-blue-600 rounded-md" title="Collapse All"><Minimize2 className="w-4 h-4" /></button>
                        </div>
                    )}

                    <button
                        onClick={handleSaveToHub}
                        disabled={isUploading}
                        className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:bg-blue-400 transition-colors shadow-sm flex items-center mr-2"
                    >
                        {isUploading ? <Loader className="w-4 h-4 mr-2 animate-spin" /> : <UploadCloud className="w-4 h-4 mr-2" />}
                        Save to Content Hub
                    </button>

                    <button
                        onClick={handlePrint}
                        className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 border border-gray-300 rounded-lg hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-600 transition-colors shadow-sm flex items-center"
                    >
                        <Printer className="w-4 h-4 mr-2" />
                        Print / Save PDF
                    </button>
                </div>
            </div>

            {viewMode === 'list' && (
                <div className="space-y-4 print:hidden">
                    {orderedSections.map((item) => {
                        const section = sections[item.key as keyof typeof sections];
                        if (!section || (section.status === 'pending' && !section.content)) return null;

                        const isExpanded = expandedSections[item.key];
                        // Show "Update Call Context" buttons only for keywords and snapshot
                        const showSaveButton = item.key === 'keywords' || item.key === 'buyer_snapshot';

                        return (
                            <div key={item.key} className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden transition-all duration-300">
                                <button 
                                    onClick={() => toggleSection(item.key)}
                                    className={`w-full flex items-center justify-between p-5 text-left hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors ${isExpanded ? 'bg-gray-50/80 dark:bg-gray-700/30 border-b border-gray-100 dark:border-gray-700' : ''}`}
                                >
                                    <div className="flex items-center space-x-4">
                                        <div className={`p-2.5 rounded-lg bg-opacity-10 ${item.color.replace('text-', 'bg-')} ring-1 ring-inset ring-black/5 dark:ring-white/5`}>
                                            <item.icon className={`w-5 h-5 ${item.color}`}/>
                                        </div>
                                        <h3 className="text-lg font-bold text-gray-900 dark:text-white tracking-tight">
                                            {item.title}
                                        </h3>
                                    </div>
                                    {isExpanded ? <ChevronUp className="w-5 h-5 text-gray-400"/> : <ChevronDown className="w-5 h-5 text-gray-400"/>}
                                </button>
                                
                                {isExpanded && (
                                    <div className="p-6 md:p-8 animate-fade-in-down bg-white dark:bg-gray-800">
                                        <RichMarkdown content={section.content} />
                                        
                                        {showSaveButton && (
                                            <div className="mt-6 flex justify-end pt-4 border-t border-gray-100 dark:border-gray-700">
                                                <button
                                                    onClick={() => handleSaveClick(item.key, section.content)}
                                                    disabled={savingKey === item.key}
                                                    className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:bg-gray-400 dark:disabled:bg-gray-600 transition-colors"
                                                >
                                                    {savingKey === item.key ? (
                                                        <Loader className="w-4 h-4 mr-2 animate-spin" />
                                                    ) : (
                                                        <Save className="w-4 h-4 mr-2" />
                                                    )}
                                                    {savingKey === item.key ? 'Updating...' : 'Update Call Context'}
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Print Portal */}
            <PrintPortal>
            <div className="bg-white text-black font-sans">
                <style>{`
                @media print {
                    @page {
                    margin: 1in 0.75in;
                    }
                    body {
                    print-color-adjust: exact;
                    -webkit-print-color-adjust: exact;
                    }
                }
                `}</style>

                <div className="flex items-center justify-between border-b-2 border-gray-800 pb-4 mb-8">
                <div className="flex items-center space-x-4">
                    <img
                    src="/logo.png"
                    alt="SpikedAI Logo"
                    className="w-12 h-12 rounded-lg object-contain"
                    />
                    <div>
                    <h1 className="text-2xl font-extrabold uppercase tracking-wide text-gray-900">
                        SpikedAI
                    </h1>
                    <p className="text-gray-600 text-sm mt-0.5">
                        Know Your Customer Report
                    </p>
                    </div>
                </div>
                <div className="text-right">
                    <p className="text-xs text-gray-500">
                    Generated: {new Date().toLocaleDateString('en-US', { 
                        year: 'numeric', 
                        month: 'long', 
                        day: 'numeric' 
                    })}
                    </p>
                    <p className="text-xs text-gray-400 font-mono mt-1">
                    ID: {jobId?.slice(0, 12)}...
                    </p>
                </div>
                </div>

                <div className="space-y-10">
                {orderedSections.map((item, index) => {
                    const section = sections[item.key as keyof typeof sections];
                    const isCompleted = section && section.status === "completed" && section.content;

                    if (!isCompleted) return null;

                    return (
                    <div
                        key={item.key}
                        className={`${
                        index !== orderedSections.length - 1
                            ? "print:page-break-after-always pb-8"
                            : ""
                        }`}
                    >
                        <div className="flex items-center space-x-3 mb-4 border-b-2 border-gray-200 pb-2">
                        <div className="flex-shrink-0">
                            <item.icon className="w-5 h-5 text-gray-700" />
                        </div>
                        <h2 className="text-xl font-bold tracking-tight text-gray-900">
                            {item.title}
                        </h2>
                        </div>

                        <div className="prose prose-sm max-w-none text-gray-800 leading-relaxed">
                        <RichMarkdown content={section.content} />
                        </div>
                    </div>
                    );
                })}
                </div>

                <div className="mt-12 pt-4 border-t border-gray-300 text-center">
                <p className="text-xs text-gray-500">
                    Generated by <span className="font-semibold text-gray-700">SpikedAI</span>
                    {' • '} {new Date().toLocaleDateString('en-US', { 
                    year: 'numeric', 
                    month: 'long', 
                    day: 'numeric' 
                    })}
                </p>
                <p className="text-xs text-gray-400 mt-1">
                    Confidential & Proprietary
                </p>
                </div>
            </div>
            </PrintPortal>

            {/* Hidden Container for PDF Generation */}
            <div style={{ position: "fixed", top: -10000, left: -10000, width: "210mm", minHeight: "297mm" }}>
                <div ref={reportRef} className="bg-white p-8 text-black">
                     {/* Header for PDF */}
                    <div className="flex items-center justify-between border-b-2 border-gray-800 pb-4 mb-8">
                        <div className="flex items-center space-x-4">
                            <img
                                src="/logo.png"
                                alt="SpikedAI Logo"
                                className="w-12 h-12 rounded-lg object-contain"
                                onError={(e) => {
                                    (e.target as HTMLImageElement).style.display = 'none';
                                }}
                            />
                            <div className={!isSummarized ? '' : 'pl-0'}>
                                <h1 className="text-2xl font-extrabold uppercase tracking-wide text-gray-900">SpikedAI</h1>
                                <p className="text-gray-600 text-sm mt-0.5">Know Your Customer Report</p>
                            </div>
                        </div>
                        <div className="text-right">
                            <p className="text-xs text-gray-500">
                                Generated: {new Date().toLocaleDateString()}
                            </p>
                            <p className="text-xs text-gray-400 font-mono mt-1">ID: {jobId?.slice(0, 12)}...</p>
                        </div>
                    </div>

                    {/* Content for PDF */}
                    <div className="space-y-8">
                        {orderedSections.map((item) => {
                            const section = sections[item.key as keyof typeof sections];
                            const isCompleted = section && section.status === "completed" && section.content;

                            if (!isCompleted) return null;

                            return (
                                <div key={item.key} className="pb-6">
                                    <div className="flex items-center space-x-3 mb-4 border-b border-gray-200 pb-2">
                                        <h2 className="text-xl font-bold tracking-tight text-gray-900">{item.title}</h2>
                                    </div>
                                    <div className="prose prose-sm max-w-none text-gray-800">
                                        <RichMarkdown content={section.content} />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                     
                     {/* Footer for PDF */}
                    <div className="mt-12 pt-4 border-t border-gray-300 text-center">
                        <p className="text-xs text-gray-500">
                            Generated by SpikedAI • {new Date().toLocaleDateString()}
                        </p>
                    </div>
                </div>
            </div>

        </div>
    );
};

const HistoryView = ({ 
    items, 
    isLoading, 
    onSelect 
}: { 
    items: HistoryProfile[], 
    isLoading: boolean, 
    onSelect: (item: HistoryProfile) => void 
}) => {
    
    if (isLoading && items.length === 0) {
        return (
            <div className="p-12 flex flex-col items-center justify-center text-gray-500">
                <Loader className="w-8 h-8 animate-spin mb-4 text-blue-500" />
                <p>Loading history...</p>
            </div>
        );
    }

    if (items.length === 0) {
        return (
            <div className="p-12 text-center bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
                <div className="w-16 h-16 bg-gray-100 dark:bg-gray-700 rounded-full flex items-center justify-center mx-auto mb-4">
                    <FileClock className="w-8 h-8 text-gray-400 dark:text-gray-500" />
                </div>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">No History Available</h3>
                <p className="text-gray-500 dark:text-gray-400 max-w-sm mx-auto">
                    Past analysis reports will appear here automatically. Start a new analysis to build your history.
                </p>
            </div>
        );
    }

    return (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-gray-600 dark:text-gray-300">
                    <thead className="bg-gray-50 dark:bg-gray-700/50 text-xs uppercase text-gray-500 dark:text-gray-400">
                        <tr>
                            <th className="px-6 py-4 font-semibold">Date</th>
                            <th className="px-6 py-4 font-semibold">Buyer Name</th>
                            <th className="px-6 py-4 font-semibold">Status</th>
                            <th className="px-6 py-4 font-semibold text-right">Action</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                        {items.map((item) => {
                            // Metadata access for V2
                            const buyerName = item.job_data?.buyer_snapshot?.name || item.job_data?.buyer_persona?.name || "Unknown";
                            // const company = item.job_data?.buyer_company 
                            //     || item.job_data?.company_mapping?.buyer_company 
                            //     || "Unknown";
                            
                            const date = new Date(item.created_at).toLocaleDateString(undefined, {
                                year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
                            });

                            return (
                                <tr key={item.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                                    <td className="px-6 py-4 whitespace-nowrap">
                                        <div className="flex items-center text-gray-900 dark:text-white font-medium">
                                            <Calendar className="w-4 h-4 mr-2 text-gray-400" />
                                            {date}
                                        </div>
                                        <div className="text-xs text-gray-400 mt-1 font-mono">{item.job_id.slice(0, 8)}...</div>
                                    </td>
                                    <td className="px-6 py-4 font-medium text-gray-900 dark:text-white">
                                        {buyerName}
                                    </td>
                                    {/* <td className="px-6 py-4">
                                        {company}
                                    </td> */}
                                    <td className="px-6 py-4">
                                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300">
                                            Completed
                                        </span>
                                    </td>
                                    <td className="px-6 py-4 text-right">
                                        <button 
                                            onClick={() => onSelect(item)}
                                            className="inline-flex items-center px-3 py-1.5 text-sm font-medium text-blue-600 bg-blue-50 rounded-lg hover:bg-blue-100 dark:bg-blue-900/20 dark:text-blue-400 dark:hover:bg-blue-900/40 transition-colors"
                                        >
                                            <Eye className="w-4 h-4 mr-1.5" />
                                            View Report
                                        </button>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

const KnowYourCustomerPage = () => {
  const { session } = useAuth();
  
  // Tab State
  const [activeTab, setActiveTab] = useState<'new' | 'history'>('new');

  // Input States
  const [buyerName, setBuyerName] = useState("");
  const [buyerCompany, setBuyerCompany] = useState("");
  const [buyerJobProfile, setBuyerJobProfile] = useState(""); 
  const [buyerLinkedin, setBuyerLinkedin] = useState("");
  const [buyerWebsite, setBuyerWebsite] = useState("");
  const [buyerIndustry, setBuyerIndustry] = useState("");
  const [buyerInterest, setBuyerInterest] = useState("");

  const [aiModel, setAiModel] = useState("openai"); 
  
  const [userProfile, setUserProfile] = useState({
      sellerName: "",
      sellerCompany: "",
      sellerIndustry: "", 
      sellerLinkedinUrl: "",
      sellerWebsite: "",
      sellerJobProfile: "",
      sellerTargetSolution: "",
      sellerBrochure: "",
  });

  // Job Status
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<JobStatusResponseV2 | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false); 
  const [showProfileModal, setShowProfileModal] = useState(false);

  // History State
  const [historyItems, setHistoryItems] = useState<HistoryProfile[]>([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  
  // Reset State
  const [isResetting, setIsResetting] = useState(false);

  // Storage Keys
  const PROFILE_STORAGE_KEY = "kycUserProfileV3"; 
  const FORM_STORAGE_KEY = "kycFormInputCache";
  const JOB_STORAGE_KEY = "kycActiveJobId";
  const JOB_TIMESTAMP_KEY = "kycActiveJobTimestamp"; // New key for tracking job age
  const POLLING_INTERVAL = 5000;

  // --- 1. Load User Profile on Mount ---
  useEffect(() => {
    const savedProfile = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (savedProfile) {
        try {
            setUserProfile(JSON.parse(savedProfile));
        } catch (e) {
            console.warn("Failed to parse saved profile, resetting.", e);
            localStorage.removeItem(PROFILE_STORAGE_KEY);
        }
    }
  }, []);

  // --- 2. Load Cached Form Inputs on Mount ---
  useEffect(() => {
    const cachedForm = localStorage.getItem(FORM_STORAGE_KEY);
    if (cachedForm) {
        try {
            const parsed = JSON.parse(cachedForm);
            setBuyerName(parsed.buyerName || "");
            setBuyerCompany(parsed.buyerCompany || "");
            setBuyerJobProfile(parsed.buyerJobProfile || "");
            setBuyerLinkedin(parsed.buyerLinkedin || "");
            setBuyerWebsite(parsed.buyerWebsite || "");
            setBuyerIndustry(parsed.buyerIndustry || "");
            setBuyerInterest(parsed.buyerInterest || "");
        } catch (e) {
             console.warn("Failed to parse form cache, resetting.", e);
             localStorage.removeItem(FORM_STORAGE_KEY);
        }
    }
  }, []);

  // --- 3. Save Form Inputs to Cache on Change ---
  useEffect(() => {
    const formData = {
        buyerName,
        buyerCompany,
        buyerJobProfile,
        buyerLinkedin,
        buyerWebsite,
        buyerIndustry,
        buyerInterest
    };
    localStorage.setItem(FORM_STORAGE_KEY, JSON.stringify(formData));
  }, [buyerName, buyerCompany, buyerJobProfile, buyerLinkedin, buyerWebsite, buyerIndustry, buyerInterest]);

  // --- 4. Load Active Job ID on Mount (Persistence) ---
  useEffect(() => {
    const activeJobId = localStorage.getItem(JOB_STORAGE_KEY);
    const timestampStr = localStorage.getItem(JOB_TIMESTAMP_KEY);

    if (activeJobId) {
        // Fix: Check if job is older than 24 hours (86400000 ms)
        const isExpired = timestampStr && (Date.now() - parseInt(timestampStr, 10) > 86400000);

        if (isExpired) {
            console.log("Cached job is expired, clearing.");
            localStorage.removeItem(JOB_STORAGE_KEY);
            localStorage.removeItem(JOB_TIMESTAMP_KEY);
        } else {
            setJobId(activeJobId);
            setIsGenerating(true); 
        }
    }
  }, []);

  // --- 5. Fetch History when Tab changes ---
  const fetchHistory = useCallback(async () => {
      if (activeTab !== 'history' || !session?.access_token) return;
      
      setIsHistoryLoading(true);
      try {
        const headers = api.getHeaders(session.access_token);
        const fullUrl = `${API_BASE_URL}/api/profiles/v2/history?limit=20&offset=0`;

        // FIX: Add cache: 'no-store' to prevent browser caching of old history
        const response = await fetch(fullUrl, {
            method: 'GET',
            headers: headers,
            cache: 'no-store' 
        });
        
        if (!response.ok) {
            throw new Error(`Failed to fetch history: ${response.status} ${response.statusText}`);
        }
        
        const data = await response.json();
        if (data && data.profiles) {
            setHistoryItems(data.profiles);
        }
      } catch (error) {
          console.error("Failed to fetch history:", error);
      } finally {
          setIsHistoryLoading(false);
      }
  }, [activeTab, session?.access_token]);

  useEffect(() => {
      fetchHistory();
  }, [fetchHistory]);

  const handleSaveContext = async (type: 'keywords' | 'snapshot', content: string) => {
      try {
          let payload;
          if (type === 'keywords') {
              // Parse comma-separated string into array
              const keywordsArray = content.split(',').map(s => s.trim()).filter(s => s.length > 0);
              payload = { strategic_keywords: keywordsArray };
          } else {
              payload = { executive_snapshot: content };
          }
          
          await api.updateUserConfig(payload, session?.access_token);
          alert("Call context updated successfully! This will now be available in the main console.");
      } catch (error: any) {
          console.error("Failed to update context:", error);
          alert(`Failed to update context: ${error.message}`);
      }
  };
  
  const handleResetContext = async () => {
      if (!confirm("Are you sure you want to clear your saved Strategic Keywords and Executive Snapshot? This cannot be undone.")) return;

      setIsResetting(true);
      try {
          // Send empty values to clear them
          await api.updateUserConfig({
              strategic_keywords: [],
              executive_snapshot: ""
          }, session?.access_token);
          alert("Strategic Keywords and Executive Snapshot have been reset.");
      } catch (error: any) {
          console.error("Failed to reset context:", error);
          alert(`Failed to reset context: ${error.message}`);
      } finally {
          setIsResetting(false);
      }
  };


  const isProfileEmpty = !userProfile.sellerName || !userProfile.sellerCompany;
  
  const aiModels = [
    { value: "openai", label: "OpenAI (GPT-4o)" },
  ];

  const handleProfileSave = (newProfile: typeof userProfile) => {
    setUserProfile(newProfile);
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(newProfile));
    setShowProfileModal(false);
  };

  const handleGenerate = async () => {
    if (isProfileEmpty) {
        setShowProfileModal(true);
        return; 
    }
    
    if (!buyerName.trim() || !buyerCompany.trim()) {
      alert("Please enter both Buyer Name and Buyer Company.");
      return;
    }

    setIsGenerating(true);
    setJobStatus(null);
    setJobId(null);
    
    // Clear old job data before starting new one
    localStorage.removeItem(JOB_STORAGE_KEY); 
    localStorage.removeItem(JOB_TIMESTAMP_KEY);

    const request: ProfileRequestV2 = {
        seller_name: userProfile.sellerName.trim(),
        seller_company: userProfile.sellerCompany.trim(),
        seller_linkedin_url: userProfile.sellerLinkedinUrl.trim() || null,
        seller_website: userProfile.sellerWebsite.trim() || null,
        seller_job_profile: userProfile.sellerJobProfile.trim() || null,
        seller_target_solution: userProfile.sellerTargetSolution.trim() || null,
        seller_brochure: userProfile.sellerBrochure.trim() || null,

        buyer_name: buyerName.trim(),
        buyer_company: buyerCompany.trim(),
        buyer_linkedin_url: buyerLinkedin.trim() || null,
        buyer_website: buyerWebsite.trim() || null,
        buyer_industry: buyerIndustry.trim() || null,
        buyer_job_profile: buyerJobProfile.trim() || null,
        buyer_interest: buyerInterest.trim() || null,

        prompt_type: aiModel,
    };
    
    try {
        const response = await api.startProfileGenerationV2(request, session?.access_token);
        setJobId(response.job_id);
        
        // Save Job ID and Timestamp
        localStorage.setItem(JOB_STORAGE_KEY, response.job_id);
        localStorage.setItem(JOB_TIMESTAMP_KEY, Date.now().toString());

        setJobStatus({
            job_id: response.job_id,
            status: response.status,
            progress: {} as JobProgress,
            sections: {} as JobStatusResponseV2['sections'],
            errors: [],
            is_summarized: false,
        });
    } catch (error: any) {
        alert(`Error starting job: ${error.message}`);
        setIsGenerating(false);
    }
  };

  // --- POLLING EFFECT ---
  useEffect(() => {
    if (!jobId || (jobStatus?.status === 'completed' || jobStatus?.status === 'failed')) {
        if (jobStatus?.status === 'completed' || jobStatus?.status === 'failed') {
          setIsGenerating(false);
        }
        return;
    }

    const fetchStatus = async () => {
        try {
            const statusResponse = await api.getProfileJobStatusV2(jobId, session?.access_token);
            setJobStatus(statusResponse);
            
            if (statusResponse.status === 'completed' || statusResponse.status === 'failed') {
                setIsGenerating(false);
            }
        } catch (error) {
            console.error("Polling error:", error);
            
            // --- HANDLE LOST JOBS ---
            setIsGenerating(false);
            setJobStatus(prev => prev ? { ...prev, status: 'failed', errors: ['Job not found or connection failed.'] } : null);
            localStorage.removeItem(JOB_STORAGE_KEY); 
            localStorage.removeItem(JOB_TIMESTAMP_KEY);
        }
    };

    const interval = setInterval(fetchStatus, POLLING_INTERVAL);
    fetchStatus();

    return () => clearInterval(interval);
  }, [jobId, jobStatus?.status, session]);

  const handleSummarize = async (jobId: string) => {
        if (!jobId || jobStatus?.status !== 'completed') {
            alert("Job must be completed to generate summaries.");
            return;
        }

        setIsSummarizing(true);
        try {
            const summarizeResponse = await api.summarizeJobV2(jobId, session?.access_token);
            setJobStatus(prev => {
                if (prev) {
                    return {
                        ...prev,
                        sections: summarizeResponse.sections,
                        is_summarized: true, 
                    };
                }
                return null;
            });

        } catch (error: any) {
            alert(`Summarization Error: ${error.message}`);
        } finally {
            setIsSummarizing(false);
        }
  };

  const handleHistorySelect = (item: HistoryProfile) => {
      setJobId(item.job_id);
      
      const buyerName = item.job_data?.buyer_snapshot?.name || item.job_data?.buyer_persona?.name;
      const buyerCompany = item.job_data?.buyer_company || item.job_data?.company_mapping?.buyer_company;

      setJobStatus({
          job_id: item.job_id,
          status: 'completed', 
          progress: {} as JobProgress,
          sections: item.job_data as unknown as JobStatusResponseV2['sections'],
          errors: [],
          is_summarized: false, 
      });
      
      if (buyerName) setBuyerName(buyerName);
      if (buyerCompany) setBuyerCompany(buyerCompany);

      setActiveTab('new');
  };

  const isFormValid = buyerName.trim() && buyerCompany.trim() && aiModel;
  const isJobRunning = isGenerating; 

  return (
    <div className="space-y-6">
      <HelpChatWidget />
      
      {/* Top Controls / Tabs */}
      <div className="flex items-center justify-between print:hidden">
          <div className="flex items-center gap-3">
              <div className="flex bg-gray-100 dark:bg-gray-800 p-1 rounded-lg">
                  <button
                    onClick={() => setActiveTab('new')}
                    className={`px-4 py-2 text-sm font-medium rounded-md transition-all ${
                        activeTab === 'new' 
                        ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm' 
                        : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                    }`}
                  >
                      {jobStatus?.status === 'completed' && activeTab === 'new' ? 'Current Report' : 'New Analysis'}
                  </button>
                  <button
                    onClick={() => setActiveTab('history')}
                    className={`flex items-center space-x-2 px-4 py-2 text-sm font-medium rounded-md transition-all ${
                        activeTab === 'history' 
                        ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm' 
                        : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                    }`}
                  >
                      <History className="w-4 h-4 mr-2" />
                      History
                  </button>
              </div>

              {/* Reset Context Button */}
                <button
                onClick={handleResetContext}
                disabled={isResetting}
                title="Reset Strategic Keywords & Executive Snapshot"
                className={`
                    inline-flex items-center gap-2
                    px-3 py-2 text-sm font-medium rounded-lg
                    border shadow-sm transition-all duration-200
                    focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500
                    ${
                    isResetting
                        ? 'cursor-not-allowed opacity-70 bg-gray-100 text-gray-400 dark:bg-gray-700 dark:text-gray-500'
                        : 'bg-white text-gray-700 hover:bg-gray-50 border-gray-300 dark:bg-gray-700 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-600'
                    }
                `}
                >
                <RotateCcw
                    className={`w-4 h-4 ${
                    isResetting ? 'animate-spin text-gray-400' : ''
                    }`}
                />

                <span className="hidden sm:inline">
                    {isResetting ? 'Resetting…' : 'Reset Context'}
                </span>
                </button>

          </div>
          
          <button
            onClick={() => setShowProfileModal(true)}
            className="flex items-center space-x-3 px-2 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-600 transition-colors shadow-sm"
          >
            <User className="w-5 h-5 text-blue-500" />
            <span className="truncate max-w-[150px]">{userProfile.sellerName || "Setup Profile"}</span>
          </button>
      </div>

      {activeTab === 'history' ? (
          <HistoryView 
            items={historyItems} 
            isLoading={isHistoryLoading} 
            onSelect={handleHistorySelect} 
          />
      ) : (
          <div className="print:hidden space-y-6">
              <SettingsCard
                title="Know Your Customer (V3)"
                description="AI-driven account intelligence combining web and social insights—ready inside SpikedAI to elevate every customer interaction."
                icon={Users}
              >

                <div className="flex flex-col space-y-4 mb-6">
                  {isProfileEmpty && (
                    <EmptyProfileNotification onOpenProfile={() => setShowProfileModal(true)} />
                  )}
                </div>

                <div className="space-y-6" style={{ opacity: (isJobRunning || isSummarizing) ? 0.6 : 1, pointerEvents: (isJobRunning || isSummarizing) ? 'none' : 'auto' }}>
                    
                    <div>
                        <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-3 border-b pb-1 border-gray-100 dark:border-gray-700 flex items-center">
                            <User className="w-4 h-4 mr-2"/> User Identity
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <FormLabel htmlFor="buyer-name">User Name <span className="text-red-500">*</span></FormLabel>
                                <CustomInput id="buyer-name" value={buyerName} onChange={(e: any) => setBuyerName(e.target.value)} placeholder="Satya Nadella" required />
                            </div>
                            <div>
                                <FormLabel htmlFor="buyer-company">User Company <span className="text-red-500">*</span></FormLabel>
                                <CustomInput id="buyer-company" value={buyerCompany} onChange={(e: any) => setBuyerCompany(e.target.value)} placeholder="Microsoft" required />
                            </div>
                            <div>
                                <FormLabel htmlFor="buyer-job-profile">Job Title</FormLabel>
                                <CustomInput id="buyer-job-profile" value={buyerJobProfile} onChange={(e: any) => setBuyerJobProfile(e.target.value)} placeholder="CEO" />
                            </div>
                            <div>
                            <FormLabel htmlFor="buyer-industry">Industry</FormLabel>

                            <select
                                id="buyer-industry"
                                value={buyerIndustry}
                                onChange={(e) => setBuyerIndustry(e.target.value)}
                                className="
                                w-full border rounded px-3 py-2
                                bg-white text-black border-gray-300
                                dark:bg-gray-900 dark:text-white dark:border-gray-700
                                focus:outline-none focus:ring-2 focus:ring-primary
                                "
                            >
                                <option value="" disabled className="bg-white text-black dark:bg-gray-900 dark:text-white">
                                Select an industry
                                </option>

                                {INDUSTRIES.map((industry) => (
                                <option
                                    key={industry}
                                    value={industry}
                                    className="bg-white text-black dark:bg-gray-900 dark:text-white"
                                >
                                    {industry}
                                </option>
                                ))}
                            </select>
                            </div>
                        </div>
                    </div>

                    <div>
                        <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-3 border-b pb-1 border-gray-100 dark:border-gray-700 flex items-center">
                            <Globe className="w-4 h-4 mr-2"/> Digital Footprint (Optional - Improves Accuracy)
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <FormLabel htmlFor="buyer-linkedin">User LinkedIn URL</FormLabel>
                                <CustomInput id="buyer-linkedin" value={buyerLinkedin} onChange={(e: any) => setBuyerLinkedin(e.target.value)} placeholder="https://linkedin.com/in/satyanadella" />
                            </div>
                            <div>
                                <FormLabel htmlFor="buyer-website">Company Website</FormLabel>
                                <CustomInput id="buyer-website" value={buyerWebsite} onChange={(e: any) => setBuyerWebsite(e.target.value)} placeholder="https://microsoft.com" />
                            </div>
                        </div>
                    </div>

                    <div>
                        <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-3 border-b pb-1 border-gray-100 dark:border-gray-700 flex items-center">
                            <Target className="w-4 h-4 mr-2"/> Context & Strategy
                        </h3>
                        <div className="grid grid-cols-1 gap-4">
                            <div>
                                <FormLabel htmlFor="buyer-interest">Specific User Interests / Pain Points</FormLabel>
                                <CustomTextArea 
                                    id="buyer-interest" 
                                    value={buyerInterest} 
                                    onChange={(e: any) => setBuyerInterest(e.target.value)} 
                                    rows={2}
                                    placeholder="e.g., Interested in reducing cloud infrastructure costs and AI adoption." 
                                />
                            </div>
                        </div>
                    </div>

                    <div className="pt-2">
                        <Select
                            label="AI Model for Analysis"
                            value={aiModel}
                            onChange={(e: any) => setAiModel(e.target.value)}
                        >
                            {aiModels.map(model => <option key={model.value} value={model.value}>{model.label}</option>)}
                        </Select>
                    </div>
                </div>
                
                <p className="mt-3 text-sm text-red-600">
                ⚠️ This process may take approximately 3–8 minutes to complete.
                </p>
                <button
                  onClick={handleGenerate}
                  disabled={!isFormValid || isGenerating || isSummarizing}
                  className="w-full px-5 py-3 text-lg font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:bg-gray-400 dark:disabled:bg-gray-500 flex items-center justify-center transition-colors shadow-sm disabled:cursor-not-allowed mt-8"
                >
                  {isGenerating ? (
                    <Loader className="w-5 h-5 mr-3 animate-spin" />
                  ) : (
                    <BarChart3 className="w-5 h-5 mr-3" />
                  )}
                  {isGenerating ? "Running V2 Analysis..." : "Start Deep Analysis"}
                </button>
              </SettingsCard>
          
              {jobStatus && (isJobRunning || isSummarizing) && (
                <SettingsCard
                  title={isSummarizing ? "Generating Summaries..." : "Live V2 Analysis Status"}
                  description={`Job ID: ${jobId}`}
                  icon={isSummarizing ? Loader : Clock}
                >
                  <JobProgressTracker 
                      progress={jobStatus.progress || {} as JobProgress} 
                      sections={jobStatus.sections || {} as JobStatusResponseV2['sections']} 
                      errors={jobStatus.errors || []}
                  />
                </SettingsCard>
              )}

              {jobStatus?.status === 'completed' && jobStatus.sections && (
                <FinalReportDisplay 
                    jobId={jobId!}
                    sections={jobStatus.sections} 
                    errors={jobStatus.errors || []}
                    isSummarized={jobStatus.is_summarized || false} 
                    onSummarize={handleSummarize}
                    onSaveContext={handleSaveContext}
                    buyerInfo={{ name: buyerName, company: buyerCompany }}
                />
              )}
              
              {jobStatus?.status === 'failed' && (
                <div className="p-6 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800/50 text-red-700 dark:text-red-300 rounded-xl">
                  <AlertCircle className="w-8 h-8 mx-auto mb-2 text-red-500" />
                  <p className="font-medium">Analysis Failed</p>
                  <p className="text-sm mt-1">The job encountered a fatal error.</p>
                  {jobStatus.errors.length > 0 && (
                      <ul className="list-disc list-inside mt-2 text-xs">
                          {jobStatus.errors.map((err, index) => <li key={index}>{err}</li>)}
                      </ul>
                  )}
                </div>
              )}
          </div>
      )}

      <UserProfileModal 
          isVisible={showProfileModal} 
          onClose={() => setShowProfileModal(false)}
          profile={userProfile}
          onSave={handleProfileSave}
      />
    </div>
  );
};

export default KnowYourCustomerPage;