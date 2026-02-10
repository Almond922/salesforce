import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { BookOpen, X, Minimize2, ChevronRight, ChevronLeft, Check } from 'lucide-react';
import { startupGuidePhases } from './StartUpGuide';
import type { Phase, PhaseOption } from './StartUpGuide';

// Custom hook for draggable functionality
const useDraggable = (initialPosition: { x: number; y: number }) => {
  const [position, setPosition] = useState(initialPosition);
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });

  const handleDragStart = useCallback((e: React.MouseEvent, widgetRect: DOMRect) => {
    setDragOffset({
      x: e.clientX - widgetRect.left,
      y: e.clientY - widgetRect.top,
    });
    setIsDragging(true);
  }, []);

  const handleDrag = useCallback((e: MouseEvent, widgetElement: HTMLElement) => {
    if (!isDragging) return;
    
    const widgetWidth = widgetElement.offsetWidth;
    const widgetHeight = widgetElement.offsetHeight;
    
    let newX = e.clientX - dragOffset.x;
    let newY = window.innerHeight - (e.clientY - dragOffset.y + widgetHeight);

    const margin = 24;
    newX = Math.min(Math.max(margin, newX), window.innerWidth - widgetWidth - margin);
    newY = Math.min(Math.max(margin, newY), window.innerHeight - widgetHeight - margin);
    
    setPosition({ x: newX, y: newY });
  }, [isDragging, dragOffset]);

  const handleDragEnd = useCallback(() => {
    setIsDragging(false);
  }, []);

  return { position, isDragging, handleDragStart, handleDrag, handleDragEnd };
};

// Optimized PhaseCard component
const PhaseCard = React.memo<{
  phase: Phase;
  onClick: () => void;
  isCompleted: boolean;
}>(({ phase, onClick, isCompleted }) => {
  const Icon = phase.icon;

  return (
    <button
      onClick={onClick}
      className="w-full p-3 rounded-lg border border-gray-200 dark:border-gray-700 hover:border-blue-400 dark:hover:border-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all text-left group"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 flex-1 min-w-0">
          <div className={`p-1 rounded flex-shrink-0 ${isCompleted ? 'bg-blue-600' : 'bg-blue-50 dark:bg-blue-900/30'}`}>
            {isCompleted ? (
              <Check className="w-3.5 h-3.5 text-white" />
            ) : (
              <Icon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-0.5 truncate">
              {phase.title}
            </h3>
            <p className="text-xs text-gray-600 dark:text-gray-400 line-clamp-1">
              {phase.subtitle}
            </p>
          </div>
        </div>
        <ChevronRight className="w-3.5 h-3.5 text-gray-400 group-hover:text-blue-600 transition-colors flex-shrink-0 mt-0.5" />
      </div>
    </button>
  );
});

PhaseCard.displayName = 'PhaseCard';

// Optimized JourneyStage component
const JourneyStage = React.memo<{
  option: PhaseOption;
  index: number;
  total: number;
  isActive: boolean;
}>(({ option, index, total, isActive }) => {
  const Icon = option.icon;
  
  const stageColors = useMemo(() => ({
    bg: ['bg-blue-700', 'bg-blue-600', 'bg-orange-500', 'bg-orange-400', 'bg-yellow-400'],
    text: ['text-blue-700 dark:text-blue-400', 'text-blue-600 dark:text-blue-300', 'text-orange-600 dark:text-orange-300', 'text-orange-500 dark:text-orange-200', 'text-yellow-600 dark:text-yellow-200']
  }), []);

  return (
    <div className="flex flex-col items-center relative">
      <div 
        className={`w-12 h-12 rounded-full flex items-center justify-center transition-all duration-300 ${
          isActive ? `${stageColors.bg[index % stageColors.bg.length]} shadow-lg scale-110` : 'bg-gray-200 dark:bg-gray-700'
        }`}
      >
        <Icon className={`w-5 h-5 ${isActive ? 'text-white' : 'text-gray-400 dark:text-gray-500'}`} />
      </div>
      
      <div className="mt-1.5 text-center max-w-[90px]">
        <div className="flex items-center justify-center gap-1 mb-0.5">
          <h4 className={`font-semibold text-[11px] ${isActive ? stageColors.text[index % stageColors.text.length] : 'text-gray-500 dark:text-gray-400'} truncate`}>
            {option.title}
          </h4>
          {option.badge && (
            <span className={`px-1 py-0.5 text-[9px] rounded-full flex-shrink-0 ${
              option.badge === 'Important'
                ? 'bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-medium'
                : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400'
            }`}>
              {option.badge}
            </span>
          )}
        </div>
        <p className="text-[9px] text-gray-600 dark:text-gray-400 line-clamp-2">
          {option.description}
        </p>
      </div>

      {index < total - 1 && (
        <div className="absolute top-6 left-full w-4 h-0.5 bg-gray-300 dark:bg-gray-600" />
      )}
    </div>
  );
});

JourneyStage.displayName = 'JourneyStage';

// Main Widget Component
const StartupGuideWidget: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [isHidden, setIsHidden] = useState(false);
  const [selectedPhase, setSelectedPhase] = useState<Phase | null>(null);
  const [currentStageIndex, setCurrentStageIndex] = useState(0);
  const [completedPhases, setCompletedPhases] = useState<string[]>([]);
  
  const widgetRef = useRef<HTMLDivElement>(null);
  const { position, isDragging, handleDragStart, handleDrag, handleDragEnd } = useDraggable({ x: 24, y: 24 });

  const handlePhaseClick = useCallback((phase: Phase) => {
    setSelectedPhase(phase);
    setCurrentStageIndex(0);
  }, []);

  const handleNext = useCallback(() => {
    if (selectedPhase && currentStageIndex < selectedPhase.options.length - 1) {
      setCurrentStageIndex(prev => prev + 1);
    }
  }, [selectedPhase, currentStageIndex]);

  const handlePrevious = useCallback(() => {
    if (currentStageIndex > 0) {
      setCurrentStageIndex(prev => prev - 1);
    }
  }, [currentStageIndex]);

  const handleBackToPhases = useCallback(() => {
    setSelectedPhase(null);
    setCurrentStageIndex(0);
  }, []);

  const markPhaseComplete = useCallback(() => {
    if (selectedPhase && !completedPhases.includes(selectedPhase.id)) {
      setCompletedPhases(prev => [...prev, selectedPhase.id]);
      setSelectedPhase(null);
      setCurrentStageIndex(0);
    }
  }, [selectedPhase, completedPhases]);

  const handleClose = useCallback(() => {
    setIsOpen(false);
    setSelectedPhase(null);
  }, []);

  const handleHide = useCallback(() => {
    setIsOpen(false);
    setIsHidden(true);
    setSelectedPhase(null);
  }, []);

  const handleUnhide = useCallback(() => {
    setIsHidden(false);
    setIsOpen(true);
  }, []);

  useEffect(() => {
    if (!isDragging || !widgetRef.current) return;

    const handleMove = (e: MouseEvent) => handleDrag(e, widgetRef.current!);
    
    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseup', handleDragEnd);

    return () => {
      document.removeEventListener('mousemove', handleMove);
      document.removeEventListener('mouseup', handleDragEnd);
    };
  }, [isDragging, handleDrag, handleDragEnd]);

  const currentStage = selectedPhase?.options[currentStageIndex];
  const progressPercentage = useMemo(() => 
    Math.round((completedPhases.length / startupGuidePhases.length) * 100), 
    [completedPhases.length]
  );

  if (isHidden) {
    return (
      <div 
        onClick={handleUnhide}
        className="fixed left-0 w-2.5 h-20 bg-blue-600/70 hover:bg-blue-600 rounded-r shadow-lg z-50 transition-all duration-200 cursor-pointer flex items-center justify-center group"
        style={{ bottom: `${position.y}px` }}
        title="Show Startup Guide"
      >
        <BookOpen size={14} className="text-white opacity-0 group-hover:opacity-100 transition-opacity" />
      </div>
    );
  }

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="fixed bottom-6 left-6 bg-blue-600 text-white p-2.5 rounded-full shadow-lg hover:bg-blue-700 hover:scale-105 transition-all z-50 group"
      >
        <BookOpen size={20} />
        <span className="absolute left-full ml-3 top-1/2 -translate-y-1/2 px-2 py-1 bg-gray-800 text-white text-xs rounded opacity-0 group-hover:opacity-100 whitespace-nowrap transition-opacity pointer-events-none">
          Startup Guide
        </span>
      </button>
    );
  }

  if (selectedPhase) {
    return (
      <div className="fixed inset-0 bg-white dark:bg-gray-900 z-50 flex flex-col">
        <div className="flex items-center justify-between px-3 py-2 border-b dark:border-gray-700 bg-blue-600 text-white flex-shrink-0">
          <div className="flex items-center gap-2">
            <BookOpen size={16} />
            <span className="font-semibold text-sm">{selectedPhase.title}</span>
          </div>
          <div className="flex items-center gap-0.5">
            <button 
              onClick={handleBackToPhases}
              className="p-1 hover:bg-blue-500 rounded transition-colors"
              title="Back to phases"
            >
              <ChevronLeft size={16} />
            </button>
            <button 
              onClick={handleClose}
              className="p-1 hover:bg-blue-500 rounded transition-colors"
            >
              <Minimize2 size={16} />
            </button>
            <button 
              onClick={handleHide}
              className="p-1 hover:bg-blue-500 rounded transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-gray-50 dark:bg-gray-900/50">
          <div className="max-w-5xl mx-auto p-4 md:p-6">
            <div className="flex justify-center items-center gap-4 mb-5 overflow-x-auto pb-2">
              {selectedPhase.options.map((option, index) => (
                <JourneyStage
                  key={option.id}
                  option={option}
                  index={index}
                  total={selectedPhase.options.length}
                  isActive={index === currentStageIndex}
                />
              ))}
            </div>

            {currentStage && (
  <div className="bg-white dark:bg-gray-800 rounded-lg p-4 md:p-6 border border-gray-200 dark:border-gray-700 mb-4">
    <div className="flex items-center gap-2 mb-4">
      <div className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-900/30 flex-shrink-0">
        {React.createElement(currentStage.icon, { className: "w-4 h-4 text-blue-600 dark:text-blue-400" })}
      </div>
      <div className="flex-1 min-w-0">
        <h3 className="text-base md:text-lg font-semibold text-gray-900 dark:text-white truncate">
          {currentStage.title}
        </h3>
        <p className="text-xs text-gray-600 dark:text-gray-400">
          Step {currentStageIndex + 1} of {selectedPhase.options.length}
        </p>
      </div>
    </div>
    
    <p className="text-sm md:text-base text-gray-700 dark:text-gray-300 leading-relaxed mb-4">
      {currentStage.content}
    </p>

    {/* Screenshots */}
    {(currentStage.imageLeft || currentStage.imageRight) && (
      <div className="grid grid-cols-2 gap-3 mb-4">
        {currentStage.imageLeft && (
          <img 
            src={currentStage.imageLeft} 
            alt={`${currentStage.title} - Left`}
            className="w-full rounded-lg border border-gray-200 dark:border-gray-700"
            style={{ aspectRatio: currentStage.imageAspectRatio || '2.6/1' }}
          />
        )}
        {currentStage.imageRight && (
          <img 
            src={currentStage.imageRight} 
            alt={`${currentStage.title} - Right`}
            className="w-full rounded-lg border border-gray-200 dark:border-gray-700"
            style={{ aspectRatio: currentStage.imageAspectRatio || '2.6/1' }}
          />
        )}
      </div>
    )}

    {/* Bullet Points */}
    {currentStage.bulletPoints && (
      <ul className="space-y-2 mb-4">
        {currentStage.bulletPoints.map((point, index) => (
          <li key={index} className="text-sm text-gray-700 dark:text-gray-300 flex items-start gap-2">
            <span className="text-blue-600 mt-1">•</span>
            <span>{point}</span>
          </li>
        ))}
      </ul>
    )}

    {/* Tutorial Note */}
    {currentStage.tutorialNote && (
      <p className="text-xs text-gray-500 dark:text-gray-400 italic">
        {currentStage.tutorialNote}
      </p>
    )}
  </div>
)}

            <div className="flex items-center justify-between gap-4 bg-white dark:bg-gray-800 rounded-lg p-2.5 border border-gray-200 dark:border-gray-700">
              <button
                onClick={handlePrevious}
                disabled={currentStageIndex === 0}
                className="px-3 py-1.5 rounded-lg bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-1 text-sm"
              >
                <ChevronLeft size={14} />
                Previous
              </button>

              <div className="flex items-center gap-1">
                {selectedPhase.options.map((_, index) => (
                  <div
                    key={index}
                    className={`h-1 rounded-full transition-all ${
                      index === currentStageIndex
                        ? 'bg-blue-600 w-5'
                        : 'bg-gray-300 dark:bg-gray-600 w-1'
                    }`}
                  />
                ))}
              </div>

              {currentStageIndex === selectedPhase.options.length - 1 ? (
                <button
                  onClick={markPhaseComplete}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-all flex items-center gap-1 text-sm"
                >
                  <Check size={14} />
                  Complete
                </button>
              ) : (
                <button
                  onClick={handleNext}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-all flex items-center gap-1 text-sm"
                >
                  Next
                  <ChevronRight size={14} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={widgetRef}
      className={`fixed bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-2xl rounded-2xl z-50 flex flex-col w-96 max-h-[90vh] ${
        isDragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
      style={{
        left: `${position.x}px`,
        bottom: `${position.y}px`,
      }}
    >
      <div 
        className="flex items-center justify-between px-3 py-2 border-b dark:border-gray-700 bg-blue-600 text-white rounded-t-2xl select-none flex-shrink-0"
        onMouseDown={(e) => {
          const rect = widgetRef.current?.getBoundingClientRect();
          if (rect) handleDragStart(e, rect);
        }}
      >
        <div className="flex items-center gap-2">
          <BookOpen size={16} />
          <span className="font-semibold text-sm">Startup Guide</span>
        </div>
        <div className="flex items-center gap-0.5">
          <button 
            onClick={handleClose}
            className="p-1 hover:bg-blue-500 rounded transition-colors"
          >
            <Minimize2 size={14} />
          </button>
          <button 
            onClick={handleHide}
            className="p-1 hover:bg-blue-500 rounded transition-colors"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 bg-gray-50 dark:bg-gray-900/50">
        <p className="text-xs text-gray-600 dark:text-gray-400 mb-3">
          Complete these steps to optimize your SpikedAI experience
        </p>

        <div className="space-y-2">
          {startupGuidePhases.map((phase) => (
            <PhaseCard
              key={phase.id}
              phase={phase}
              onClick={() => handlePhaseClick(phase)}
              isCompleted={completedPhases.includes(phase.id)}
            />
          ))}
        </div>

        <div className="mt-3 p-3 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className="text-xs font-semibold text-gray-900 dark:text-white">
                Progress
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                {completedPhases.length} of {startupGuidePhases.length} phases
              </p>
            </div>
            <div className="text-lg font-bold text-blue-600 dark:text-blue-400">
              {progressPercentage}%
            </div>
          </div>
          <div className="h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
            <div 
              className="h-full bg-blue-600 transition-all duration-500"
              style={{ width: `${progressPercentage}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default StartupGuideWidget;