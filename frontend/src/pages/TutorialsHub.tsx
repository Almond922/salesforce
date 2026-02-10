// TutorialsHub.tsx
import React, { useState, useEffect, useCallback } from 'react';
import { Book, Settings, FileText, Mic, Layout, ArrowLeft, ChevronDown, Search, ChevronRight, Users, Puzzle, PenTool, LayoutGrid, Target, TrendingUp, Bot } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { topics } from './tutorialsdata';
import Heading from '../components/Heading';
import Paragraph from '../components/Paragraph';
import ImageLayout from '../components/ImageLayout';
import TableOfContents from '../components/TableOfContents';

interface Question {
  id: string;
  title: string;
  emoji: string;
  description: string;
  details?: string;
  content?: any[];
  subQuestions?: SubQuestion[];
}

interface SubQuestion {
  id: string;
  question: string;
  answer: any;
}

interface Item {
  id: string;
  title: string;
  description: string;
  questions: Question[];
}

interface Topic {
  cardId: string;
  cardTitle: string;
  cardDescription: string;
  icon: JSX.Element;
  emoji: string;
  items: Item[];
}

const topicIcons: Record<string, JSX.Element> = {
  personalization: <Settings size={18} />,
  content: <FileText size={18} />,
  integrations: <Puzzle size={18} />,
  noteTaker: <PenTool size={18} />,
  layout: <LayoutGrid size={18} />,
  admin: <Users size={18} />,
  coachAssist: <Bot size={18} />,
  gettingStarted: <Bot size={18} />,
  tutorials: <Book size={18} />,
  settings: <Settings size={18} />
};

const AnswerContent: React.FC<{ content: any }> = ({ content }) => {
  if (!content) return null;

  const renderBlock = (block: any, index: number) => {
    switch (block.type) {
      case 'paragraph':
        return (
          <p key={index} className="mb-5 leading-[1.8] text-gray-700 text-[15px]">
            {block.content.split(/(<strong>.*?<\/strong>)/g).map((part: string, i: number) => {
              if (part.startsWith('<strong>')) {
                return <strong key={i}>{part.replace(/<\/?strong>/g, '')}</strong>;
              }
              return part;
            })}
          </p>
        );

      case 'list':
        const ListTag = block.variant === 'ordered' ? 'ol' : 'ul';
        return (
          <ListTag key={index} className={`m-0 mb-6 pl-6 ${block.variant === 'unordered' ? 'list-disc' : ''}`}>
            {block.items.map((item: any, itemIndex: number) => (
              <li key={itemIndex} className={`pl-2 ${itemIndex === block.items.length - 1 ? 'mb-0' : 'mb-3'}`}>
                {typeof item === 'string' ? (
                  item.split(/(<strong>.*?<\/strong>)/g).map((part: string, i: number) => {
                    if (part.startsWith('<strong>')) {
                      return <strong key={i}>{part.replace(/<\/?strong>/g, '')}</strong>;
                    }
                    return part;
                  })
                ) : (
                  <>
                    {item.text.split(/(<strong>.*?<\/strong>)/g).map((part: string, i: number) => {
                      if (part.startsWith('<strong>')) {
                        return <strong key={i}>{part.replace(/<\/?strong>/g, '')}</strong>;
                      }
                      return part;
                    })}
                    {item.nested && (
                      <ul className="mt-2 list-disc pl-6">
                        {item.nested.map((nestedItem: string, nestedIndex: number) => (
                          <li key={nestedIndex} className="mb-1">{nestedItem}</li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </li>
            ))}
          </ListTag>
        );

      case 'infoBox':
        return (
          <p key={index} className={`p-4 bg-gray-50 border-l-[3px] border-l-blue-600 rounded text-sm ${block.margin || 'my-6'}`}>
            {block.content.split(/(<strong>.*?<\/strong>)/g).map((part: string, i: number) => {
              if (part.startsWith('<strong>')) {
                return <strong key={i}>{part.replace(/<\/?strong>/g, '')}</strong>;
              }
              return part;
            })}
          </p>
        );

      case 'image':
        return (
          <img
            key={index}
            src={block.src}
            alt={block.alt}
            className="w-full h-auto block rounded-lg object-contain mt-3"
            style={{ imageRendering: '-webkit-optimize-contrast' }}
          />
        );

      case 'grid':
        return (
          <div key={index} className="grid grid-cols-2 gap-5">
            {block.columns.map((column: any, colIndex: number) => (
              <div key={colIndex}>
                <p className="m-0 mb-3 font-semibold">{column.title}</p>
                <ul className="m-0 pl-5">
                  {column.items.map((item: string, itemIndex: number) => (
                    <li key={itemIndex} className={`m-0 pl-2 ${itemIndex === column.items.length - 1 ? '' : 'mb-2'}`}>
                      {item.split(/(<strong>.*?<\/strong>)/g).map((part: string, i: number) => {
                        if (part.startsWith('<strong>')) {
                          return <strong key={i}>{part.replace(/<\/?strong>/g, '')}</strong>;
                        }
                        return part;
                      })}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        );

      case 'exampleList':
        return (
          <div key={index}>
            <p className="mb-2 font-semibold">{block.title}</p>
            <ul className="m-0 pl-6 list-none">
              {block.examples.map((example: any, exIndex: number) => (
                <li key={exIndex} className={`pl-2 font-mono ${exIndex === block.examples.length - 1 ? 'mb-0' : 'mb-2'}`}>
                  {example.icon} {example.text} — <span className={example.status === 'Strong' ? 'text-emerald-600' : 'text-red-600'}>{example.status}</span>
                </li>
              ))}
            </ul>
          </div>
        );

      default:
        return null;
    }
  };

  return <div className="leading-[1.8] text-gray-700 text-[15px]">{content.map(renderBlock)}</div>;
};

const TutorialsHub: React.FC = () => {
  const [selectedTopic, setSelectedTopic] = useState<string>('gettingStarted');
  const [selectedArticle, setSelectedArticle] = useState<string>('signup');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [showSearchResults, setShowSearchResults] = useState<boolean>(false);
  const navigate = useNavigate();

  useEffect(() => {
    const currentTheme = localStorage.getItem('theme');
    if (currentTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, []);

  useEffect(() => {
    if (selectedTopic && topics[selectedTopic]) {
      const firstItem = topics[selectedTopic].items[0];
      if (firstItem) {
        const firstQuestion = firstItem.questions?.[0];
        if (firstQuestion) {
          setSelectedArticle(firstQuestion.id);
        }
      }
    }
  }, [selectedTopic]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const searchContainer = document.querySelector('.search-container');
      if (showSearchResults && searchContainer && !searchContainer.contains(event.target as Node)) {
        setShowSearchResults(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showSearchResults]);

  const handleSearch = useCallback((query: string) => {
    setSearchQuery(query);
    if (query.trim() === '') {
      setSearchResults([]);
      setShowSearchResults(false);
      return;
    }

    const results: any[] = [];
    Object.entries(topics as Record<string, Topic>).forEach(([topicKey, topic]) => {
      topic.items.forEach(item => {
        item.questions.forEach((question: Question) => {
          const lowerCaseQuery = query.toLowerCase();
          const matchTitle = question.title.toLowerCase().includes(lowerCaseQuery);
          const matchDescription = question.description?.toLowerCase().includes(lowerCaseQuery);

          if (matchTitle || matchDescription) {
            results.push({
              ...question,
              topicKey: topicKey,
              topicTitle: topic.cardTitle,
              itemId: item.id,
            });
          }
        });
      });
    });
    
    setSearchResults(results);
    setShowSearchResults(true);
  }, []);

  const renderArticleContent = () => {
    if (!selectedArticle) {
      return (
        <div className="flex items-center justify-center h-full text-gray-400 text-base">
          Select a topic from the sidebar to get started
        </div>
      );
    }

    const article = Object.values(topics)
      .flatMap(topic => topic.items)
      .flatMap(item => item.questions)
      .find(q => q.id === selectedArticle);

    if (!article) return null;

    return (
      <div className="max-w-[900px]">
        <h1 className="text-[32px] font-bold text-gray-900 mb-[25px] leading-tight">
          {article.title}
        </h1>

        {article.content && article.content.map((block, index) => {
          switch (block.type) {
            case 'toc':
              return <TableOfContents key={index} links={block.links} />;
            
            case 'heading':
              return <div id={block.anchorId} key={index}><Heading text={block.text} /></div>;
            
            case 'paragraph':
              return <Paragraph key={index} htmlContent={block.text} />;
              
            case 'imageLayout':
              return (
                <ImageLayout
                  key={index}
                  htmlContent={block.htmlContent}
                  imgSrc={block.imgSrc}
                  altText={block.altText}
                />
              );
              
            default:
              return null;
          }
        })}

        {article.subQuestions && article.subQuestions.map((subQ) => (
          <div key={subQ.id} id={subQ.id} className="scroll-mt-[100px] mb-10">
            <h2 className="text-[26px] font-bold text-gray-900 mb-4">
              {subQ.question}
            </h2>
            <AnswerContent content={subQ.answer} />
          </div>
        ))}
      </div>
    );
  };

  const currentTopic = topics[selectedTopic];
  const allQuestions = currentTopic?.items.flatMap(item => item.questions) || [];

  return (
    <div className="flex flex-col h-screen font-sans">
      <nav className="flex items-center p-0 bg-white border-b border-gray-200 h-16 shadow-sm">
        <div className="w-[280px] flex items-center justify-center px-5 border-r border-gray-200 h-full">
          <button
            onClick={() => navigate('/admin')}
            onMouseOver={(e) => {
              e.currentTarget.classList.add('bg-blue-600', 'text-white');
            }}
            onMouseOut={(e) => {
              e.currentTarget.classList.remove('bg-blue-600', 'text-white');
            }}
            className="flex items-center gap-1.5 px-4 py-2 bg-transparent text-blue-600 border border-blue-600 rounded-md text-sm font-medium cursor-pointer transition-all"
          >
            <ArrowLeft size={16} />
            Back to Dashboard
          </button>
        </div>
        
        <div className="flex gap-1 flex-1 px-5 items-center overflow-x-auto overflow-y-hidden">
          {allQuestions.map((question) => (
            <button
              key={question.id}
              onClick={() => setSelectedArticle(question.id)}
              onMouseOver={(e) => {
                if (selectedArticle !== question.id) {
                  e.currentTarget.classList.add('bg-gray-50', 'text-gray-900');
                }
              }}
              onMouseOut={(e) => {
                if (selectedArticle !== question.id) {
                  e.currentTarget.classList.remove('bg-gray-50', 'text-gray-900');
                }
              }}
              className={`flex items-center gap-2 px-5 py-3 border-none h-16 rounded-none whitespace-nowrap flex-shrink-0 text-sm transition-all ${
                selectedArticle === question.id
                  ? 'bg-blue-50 text-blue-600 border-b-[3px] border-b-blue-600 font-semibold'
                  : 'bg-transparent text-gray-500 border-b-[3px] border-b-transparent font-medium'
              }`}
            >
              {question.title}
            </button>
          ))}
        </div>
        
        <div className="px-5 flex items-center min-w-[280px] max-w-[350px]">
          <div className="search-container relative w-full">
            <input
              type="text"
              placeholder="Search tutorials..."
              value={searchQuery}
              onChange={(e) => handleSearch(e.target.value)}
              onFocus={(e) => {
                e.currentTarget.classList.remove('bg-gray-50', 'border-gray-300');
                e.currentTarget.classList.add('border-blue-600', 'bg-white');
                if (searchQuery.trim() !== '') setShowSearchResults(true);
              }}
              onBlur={(e) => {
                e.currentTarget.classList.remove('border-blue-600', 'bg-white');
                e.currentTarget.classList.add('border-gray-300', 'bg-gray-50');
              }}
              className="w-full py-2 pr-3 pl-10 rounded-lg border border-gray-300 text-sm outline-none transition-all bg-gray-50"
            />
            <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            
            {showSearchResults && searchResults.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-gray-200 rounded-lg shadow-xl max-h-[400px] overflow-y-auto z-[1000] w-[350px]">
                <div className="p-3 border-b border-gray-100">
                  <span className="text-xs font-bold text-gray-500 uppercase tracking-wide">
                    {searchResults.length} Result{searchResults.length !== 1 ? 's' : ''}
                  </span>
                </div>
                {searchResults.map((result: any, index: number) => (
                  <div
                    key={index}
                    onClick={() => {
                      setSelectedTopic(result.topicKey);
                      setSelectedArticle(result.id);
                      setShowSearchResults(false);
                      setSearchQuery('');
                    }}
                    onMouseOver={(e) => e.currentTarget.classList.add('bg-gray-50')}
                    onMouseOut={(e) => e.currentTarget.classList.remove('bg-gray-50')}
                    className={`p-3.5 cursor-pointer transition-colors ${
                      index < searchResults.length - 1 ? 'border-b border-gray-100' : ''
                    }`}
                  >
                    <div className="flex flex-col gap-1.5">
                      <div className="text-sm font-semibold text-gray-900 leading-snug">
                        {result.title}
                      </div>
                      <div className="text-xs text-blue-600 font-medium">
                        📂 {result.topicTitle}
                      </div>
                      {result.description && (
                        <div className="text-[13px] text-gray-500 leading-normal">
                          {result.description.substring(0, 100)}{result.description.length > 100 ? '...' : ''}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </nav>

      <div className="flex flex-1 overflow-hidden">
        <aside className="w-[280px] bg-gray-50 border-r border-gray-200 overflow-y-auto pt-6">
          <div className="px-5 pb-5">
            <h2 className="text-[17px] font-bold text-gray-900 mb-1.5 tracking-tight">
              Topics
            </h2>
            <p className="text-[13px] text-gray-500 leading-relaxed">
              Browse through {Object.keys(topics).length} categories
            </p>
          </div>

          <div className="flex flex-col gap-1 px-4">
            {Object.entries(topics as Record<string, Topic>).map(([key, topic]) => (
              <button
                key={key}
                onClick={() => setSelectedTopic(key)}
                onMouseOver={(e) => {
                  if (selectedTopic !== key) {
                    e.currentTarget.classList.add('bg-white', 'border-gray-200', 'shadow-sm');
                  }
                }}
                onMouseOut={(e) => {
                  if (selectedTopic !== key) {
                    e.currentTarget.classList.remove('bg-white', 'border-gray-200', 'shadow-sm');
                  }
                }}
                className={`flex items-center justify-between p-3 rounded-lg cursor-pointer text-left text-sm w-full mb-1 leading-snug transition-all ${
                  selectedTopic === key
                    ? 'bg-white text-blue-600 border border-blue-100 shadow-md font-semibold'
                    : 'bg-transparent text-gray-700 border border-transparent font-medium'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {topicIcons[key] || topic.icon}
                  <span>{topic.cardTitle}</span>
                </div>
                {selectedTopic === key && (
                  <ChevronRight size={18} className="text-blue-600 flex-shrink-0" />
                )}
              </button>
            ))}
          </div>
        </aside>

        <main className="flex-1 overflow-y-auto bg-white">
          <div className="py-12 px-14 max-w-[1100px]">
            {renderArticleContent()}
          </div>
        </main>
      </div>

      <style>{`
        * {
          box-sizing: border-box;
        }
        
        h2 {
          font-size: 28px;
          font-weight: 700;
          color: #111827;
          margin-bottom: 16px;
          margin-top: 32px;
        }
        
        h2:first-child {
          margin-top: 0;
        }
        
        p {
          margin-bottom: 16px;
        }
        
        ul, ol {
          margin-bottom: 20px;
          padding-left: 24px;
        }
        
        li {
          margin-bottom: 10px;
          line-height: 1.6;
        }
        
        ::-webkit-scrollbar {
          width: 10px;
          height: 10px;
        }
        
        ::-webkit-scrollbar-track {
          background: #F3F4F6;
        }
        
        ::-webkit-scrollbar-thumb {
          background: #D1D5DB;
          border-radius: 5px;
        }
        
        ::-webkit-scrollbar-thumb:hover {
          background: #9CA3AF;
        }
      `}</style>
    </div>
  );
};

export default TutorialsHub;