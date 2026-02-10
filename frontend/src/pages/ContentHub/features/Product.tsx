import React, { useState, useRef } from "react";
import { Wrench, FileText, Target, Loader, X } from "lucide-react";
import ReactMarkdown from 'react-markdown';
import HelpChatWidget from "../../HelpChatWidget";
import { SettingsCard, FormLabel, CustomTextArea, CustomInput } from "../components/Shared";

const FileDropZone = ({ 
  onFileSelect, 
  files, 
  isUploading,
  setFiles,
}: { 
  onFileSelect: (files: FileList | null) => void;
  files: File[];
  isUploading: boolean;
  setFiles: React.Dispatch<React.SetStateAction<File[]>>;
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    onFileSelect(e.dataTransfer.files);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };
  
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onFileSelect(e.target.files);
  };
  
  const handleRemoveFile = (fileName: string) => {
    setFiles(prev => prev.filter(f => f.name !== fileName));
  };

  return (
    <div className="space-y-3">
      <div
        className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors border-gray-300 dark:border-gray-600 hover:border-blue-400 dark:hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-900/20 cursor-pointer ${isUploading ? 'opacity-50' : ''}`}
        onClick={() => !isUploading && fileInputRef.current?.click()}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragEnter={handleDragOver}
      >
        <div className="w-12 h-12 bg-gray-100 dark:bg-gray-700 rounded-full flex items-center justify-center mx-auto mb-4">
          <FileText className="w-6 h-6 text-gray-500 dark:text-gray-400" />
        </div>
        <p className="text-gray-700 dark:text-gray-300 mb-2">
          <span className="font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300">
            Click to upload files
          </span>{" "}
          or drag and drop
        </p>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Upload product documentation, specs, etc. (Max 5 files)
        </p>
        <input ref={fileInputRef} type="file" multiple onChange={handleFileChange} className="hidden" disabled={isUploading} />
      </div>
      
      {files.length > 0 && (
        <ul className="space-y-1">
          {files.map((file, index) => (
            <li key={index} className="flex justify-between items-center p-2 bg-gray-50 dark:bg-gray-700/50 rounded-lg text-sm text-gray-800 dark:text-gray-200">
              <span className="flex-1 truncate">{file.name}</span>
              <span className="text-xs text-gray-500 dark:text-gray-400 mx-3">
                {(file.size / 1024 / 1024).toFixed(2)} MB
              </span>
              <button 
                onClick={(e) => { e.stopPropagation(); handleRemoveFile(file.name); }}
                className="text-gray-400 hover:text-red-500 p-1 rounded-full transition-colors"
                disabled={isUploading}
              >
                <X className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const UnderstandProductPage = () => {
  const [productDescription, setProductDescription] = useState("");
  const [targetCustomer, setTargetCustomer] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [strategyResult, setStrategyResult] = useState("");

  const handleFileSelect = (selectedFiles: FileList | null) => {
    if (selectedFiles) {
      const selectedArray = Array.from(selectedFiles).slice(0, 5); 
      setFiles(selectedArray);
    }
  };

  const handleProcess = () => {
    setIsProcessing(true);
    setStrategyResult("");
    
    setTimeout(() => {
      const fileNames = files.map(f => f.name).join(", ") || "No files uploaded.";
      
      setStrategyResult(`
        ## Generated Sales Strategy Report

        **Core Product Summary (AI-Extracted):** ${productDescription.substring(0, 150)}... (Full extraction processed from: ${fileNames})

        **Target Customer Persona:** ${targetCustomer || "General Enterprise"}

        **AI-Recommended Sales Strategy:**
        * **Value Proposition:** Focus on *Efficiency and Cost Reduction*. The product features (from description and files) suggest a high degree of automation and resource optimization.
        * **Key Talking Points:** 1.  **Metric:** Estimated 30% reduction in manual effort (extrapolated from data in documentation).
            2.  **Feature Focus:** Seamless, low-friction integration with existing CRM/ERP systems.
            3.  **Differentiator:** Proprietary AI-Core for superior data processing accuracy and speed.
        * **Next Steps for Seller:** Prepare a detailed comparison chart against the top 3 competitors to establish clear product superiority in key areas.
      `);
      setIsProcessing(false);
    }, 3000);
  };
  
  const isFormValid = productDescription.length >= 50;

  return (
    <div className="space-y-6">
      <HelpChatWidget />
      <SettingsCard
        title="Understand Product"
        description="Analyze your product and documentation to generate a tailored sales strategy."
        icon={Wrench}
      >
        <div className="space-y-6">
          <FormLabel htmlFor="product-description">Product Description (Min 50 chars) <span className="text-red-500">*</span></FormLabel>
          <CustomTextArea
            id="product-description"
            value={productDescription}
            onChange={(e: any) => setProductDescription(e.target.value)}
            rows={4}
            placeholder="Describe the product you want to sell, including its key benefits and target users."
            disabled={isProcessing}
          />
          
          <div>
            <FormLabel htmlFor="target-customer">Target Customer/Job Profile</FormLabel>
            <CustomInput id="target-customer" value={targetCustomer} onChange={(e: any) => setTargetCustomer(e.target.value)} placeholder="e.g., CFO of a mid-market SaaS company" disabled={isProcessing} />
          </div>

          <FormLabel>Product Documentation (Files)</FormLabel>
          <FileDropZone 
            onFileSelect={handleFileSelect} 
            files={files} 
            setFiles={setFiles}
            isUploading={isProcessing}
          />

          <button
            onClick={handleProcess}
            disabled={!isFormValid || isProcessing}
            className="w-full px-5 py-3 text-lg font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:bg-gray-400 dark:disabled:bg-gray-500 flex items-center justify-center transition-colors shadow-sm disabled:cursor-not-allowed mt-6"
          >
            {isProcessing ? (
              <Loader className="w-5 h-5 mr-3 animate-spin" />
            ) : (
              <Target className="w-5 h-5 mr-3" />
            )}
            {isProcessing ? "Analyzing Product..." : "Generate Sales Strategy"}
          </button>
        </div>
      </SettingsCard>
      
      {strategyResult && (
        <div className="p-6 bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-200 dark:border-gray-700">
          <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4">Sales Strategy Report</h3>
          <div className="prose dark:prose-invert max-w-none text-sm whitespace-pre-wrap p-3 bg-gray-50 dark:bg-gray-700 rounded-lg border dark:border-gray-600">
            <ReactMarkdown>
                {strategyResult}
            </ReactMarkdown>
          </div>
        </div>
      )}
    </div>
  );
};

export default UnderstandProductPage;