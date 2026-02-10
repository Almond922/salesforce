import React from "react";
import { CheckCircle, Loader, Clock, AlertCircle, RefreshCw } from "lucide-react";
import { IngestionStatus } from "../types";

export const getSpaceColor = (space: string) => {
  const colors = [
    "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/50 dark:text-blue-300 dark:border-blue-800",
    "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/50 dark:text-emerald-300 dark:border-emerald-800",
    "bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-900/50 dark:text-purple-300 dark:border-purple-800",
    "bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-900/50 dark:text-orange-300 dark:border-orange-800",
    "bg-pink-100 text-pink-800 border-pink-200 dark:bg-pink-900/50 dark:text-pink-300 dark:border-pink-800",
    "bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-900/50 dark:text-indigo-300 dark:border-indigo-800",
    "bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-900/50 dark:text-teal-300 dark:border-teal-800",
    "bg-red-100 text-red-800 border-red-200 dark:bg-red-900/50 dark:text-red-300 dark:border-red-800",
  ];
  let hash = 0;
  for (let i = 0; i < space.length; i++) {
    hash = ((hash << 5) - hash + space.charCodeAt(i)) & 0xffffffff;
  }
  return colors[Math.abs(hash) % colors.length];
};

export const StatusIndicator = ({
  status,
  error,
}: {
  status: IngestionStatus;
  error?: string | null;
}) => {
  const config = {
    COMPLETED: {
      icon: CheckCircle,
      color: "text-green-500",
      label: "Completed",
    },
    PROCESSING: { icon: Loader, color: "text-blue-500", label: "Processing" },
    PENDING: { icon: Clock, color: "text-yellow-500", label: "Pending" },
    FAILED: { icon: AlertCircle, color: "text-red-500", label: "Failed" },
    SCHEDULED: { icon: RefreshCw, color: "text-purple-500", label: "Scheduled Recrawl" },
  }[status];

  const tooltipText = error ? `${config.label}: ${error}` : config.label;

  return (
    <div className="relative group flex items-center">
      <config.icon
        className={`w-4 h-4 ${config.color} ${
          status === "PROCESSING" ? "animate-spin" : ""
        }`}
      />
      <div className="absolute bottom-full mb-2 w-max max-w-xs bg-gray-800 text-white text-xs rounded py-1 px-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none">
        {tooltipText}
      </div>
    </div>
  );
};

export const FormLabel = ({
  htmlFor,
  children,
}: {
  htmlFor?: string;
  children: React.ReactNode;
}) => (
  <label
    htmlFor={htmlFor}
    className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
  >
    {children}
  </label>
);

export const CustomInput = ({ id, value, onChange, placeholder, required = false, type = "text", className = "", disabled=false }: any) => (
    <input 
        type={type} 
        id={id} 
        value={value} 
        onChange={onChange} 
        placeholder={placeholder} 
        className={`w-full px-3 py-2.5 border border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all disabled:bg-gray-100 dark:disabled:bg-gray-800 disabled:text-gray-500 ${className}`} 
        required={required}
        disabled={disabled}
    />
);

export const CustomTextArea = ({ id, value, onChange, placeholder, rows=3, disabled=false }: any) => (
    <textarea
        id={id}
        value={value}
        onChange={onChange}
        rows={rows}
        placeholder={placeholder}
        className="w-full px-3 py-2.5 border border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all disabled:bg-gray-100 dark:disabled:bg-gray-800 disabled:text-gray-500"
        disabled={disabled}
    />
);

export const Select = ({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  children: React.ReactNode;
}) => (
  <div>
    <FormLabel htmlFor={label}>{label}</FormLabel>
    <select
      id={label}
      value={value}
      onChange={onChange}
      className="w-full px-3 py-2.5 border border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
    >
      {children}
    </select>
  </div>
);

export const SettingsCard = ({
  title,
  description,
  icon: Icon,
  children,
}: {
  title: string;
  description: string;
  icon: React.ElementType;
  children: React.ReactNode;
}) => (
  <section className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-sm">
    <div className="p-6 border-b border-gray-200 dark:border-gray-700">
      <div className="flex items-center space-x-3">
        <div className="w-10 h-10 bg-blue-50 dark:bg-blue-900/40 rounded-lg flex items-center justify-center">
          <Icon className="w-5 h-5 text-blue-600 dark:text-blue-400" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            {title}
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {description}
          </p>
        </div>
      </div>
    </div>
    <div className="p-6">{children}</div>
  </section>
);

export const Slider = ({
  label,
  value,
  onChange,
  min,
  max,
  step,
}: {
  label: string;
  value: number;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  min: number;
  max: number;
  step: number;
}) => (
  <div>
    <div className="flex justify-between items-center mb-1">
      <FormLabel>{label}</FormLabel>
      <span className="text-sm font-medium text-gray-800 dark:text-gray-200 bg-gray-100 dark:bg-gray-700 px-2.5 py-0.5 rounded-md">
        {value}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={onChange}
      className="w-full h-2 bg-gray-200 dark:bg-gray-700 rounded-lg appearance-none cursor-pointer"
    />
  </div>
);

export const RadioGroup = ({
  label,
  options,
  selectedValue,
  onChange,
}: {
  label: string;
  options: { value: string; label: string }[];
  selectedValue: string;
  onChange: (value: string) => void;
}) => (
  <div>
    <FormLabel>{label}</FormLabel>
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          onClick={() => onChange(option.value)}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            selectedValue === option.value
              ? "bg-blue-600 text-white shadow-sm"
              : "bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-600"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  </div>
);

export const CheckboxGroup = ({
  label,
  options,
  selectedValues,
  onChange,
}: {
  label: string;
  options: { value: string; label: string }[];
  selectedValues: string[];
  onChange: (value: string) => void;
}) => (
  <div>
    <FormLabel>{label}</FormLabel>
    <div className="space-y-3">
      {options.map((option) => (
        <label key={option.value} className="flex items-center space-x-3 cursor-pointer">
          <input
            type="checkbox"
            checked={selectedValues.includes(option.value)}
            onChange={() => onChange(option.value)}
            className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
          />
          <span className="text-sm text-gray-700 dark:text-gray-300">{option.label}</span>
        </label>
      ))}
    </div>
  </div>
);