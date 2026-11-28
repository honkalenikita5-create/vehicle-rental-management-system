import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, MessageSquare, Mic, RotateCcw, Send, X } from 'lucide-react';
import { useCompare } from '../context/CompareContext.tsx';
import {
  createInitialSupportMessages,
  generateSupportReply,
  SUPPORT_QUICK_PROMPTS,
  type SupportChatMessage,
} from '../shared/supportAssistant.ts';
import { LiveVoicePanel } from './LiveVoicePanel.tsx';

function formatMessageTime(iso: string): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return '';
  return new Date(parsed).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SupportWidget() {
  const location = useLocation();
  const { compareIds, notice } = useCompare();

  const [isOpen, setIsOpen] = useState(false);
  const [activeMode, setActiveMode] = useState<'chat' | 'voice'>('chat');
  const [messages, setMessages] = useState<SupportChatMessage[]>(() => createInitialSupportMessages());
  const [inputValue, setInputValue] = useState('');
  const [isTyping, setIsTyping] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const replyTimerRef = useRef<number | null>(null);

  const isAdminRoute = location.pathname.startsWith('/admin');
  const compareTrayVisible =
    (compareIds.length > 0 && location.pathname !== '/compare') || Boolean(notice);

  useEffect(() => {
    return () => {
      if (replyTimerRef.current !== null) {
        window.clearTimeout(replyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen || activeMode !== 'chat') return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [isOpen, activeMode, messages, isTyping]);

  useEffect(() => {
    if (!isOpen) return;
    const focusTimer =
      activeMode === 'chat'
        ? window.setTimeout(() => {
            inputRef.current?.focus();
          }, 60)
        : null;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        window.setTimeout(() => triggerRef.current?.focus(), 0);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      if (focusTimer !== null) {
        window.clearTimeout(focusTimer);
      }
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, activeMode]);

  if (isAdminRoute) {
    return null;
  }

  const sendQuestion = (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || isTyping) return;

    const now = new Date();
    const userMessage: SupportChatMessage = {
      id: `user-${now.getTime()}`,
      sender: 'user',
      text: trimmed,
      timestamp: now.toISOString(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputValue('');
    setIsTyping(true);

    if (replyTimerRef.current !== null) {
      window.clearTimeout(replyTimerRef.current);
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const delayMs = prefersReducedMotion ? 50 : 280;

    replyTimerRef.current = window.setTimeout(() => {
      const replyTime = new Date();
      const reply = generateSupportReply(trimmed, `reply-${replyTime.getTime()}`);
      const assistantMessage: SupportChatMessage = {
        id: `assistant-${replyTime.getTime()}`,
        sender: 'assistant',
        text: reply.answer,
        timestamp: replyTime.toISOString(),
        reply,
      };
      setMessages((prev) => [...prev, assistantMessage]);
      setIsTyping(false);
      replyTimerRef.current = null;
    }, delayMs);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    sendQuestion(inputValue);
  };

  const handleResetConversation = () => {
    if (replyTimerRef.current !== null) {
      window.clearTimeout(replyTimerRef.current);
      replyTimerRef.current = null;
    }
    setIsTyping(false);
    setMessages(createInitialSupportMessages());
    setInputValue('');
    inputRef.current?.focus();
  };

  const triggerBottomClass = compareTrayVisible
    ? 'bottom-20 md:bottom-5'
    : 'bottom-5';

  const panelBottomClass = compareTrayVisible
    ? 'bottom-[8.5rem] md:bottom-20'
    : 'bottom-20';

  const lastAssistantMessage = [...messages].reverse().find((m) => m.sender === 'assistant');
  const suggestedFollowUps = lastAssistantMessage?.reply?.followUpPrompts ?? [];
  const showInitialQuickPrompts = messages.length <= 1;

  return (
    <div className="print:hidden">
      {isOpen && (
        <section
          id="pruvo-support-dialog"
          role="dialog"
          aria-label="PRUVO Support and Live Voice"
          className={`fixed ${panelBottomClass} right-4 sm:right-5 z-50 w-[calc(100vw-2rem)] sm:w-[390px] max-h-[min(560px,calc(100vh-7rem))] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden`}
        >
          {/* Header */}
          <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <h2 className="text-sm font-bold tracking-tight truncate">PRUVO Support</h2>
              <p className="text-[11px] text-slate-300 truncate">
                {activeMode === 'voice'
                  ? 'Real-time voice conversation with PRUVO'
                  : 'Ask about bookings, policies, or vehicle features'}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {activeMode === 'chat' && messages.length > 1 && (
                <button
                  type="button"
                  onClick={handleResetConversation}
                  aria-label="Reset chat conversation"
                  title="New conversation"
                  className="w-8 h-8 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  window.setTimeout(() => triggerRef.current?.focus(), 0);
                }}
                aria-label="Close Support chat"
                className="w-8 h-8 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Mode Switcher */}
          <div
            role="tablist"
            aria-label="Support interaction mode"
            className="grid grid-cols-2 bg-slate-100 p-1 border-b border-slate-200 shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeMode === 'chat'}
              onClick={() => setActiveMode('chat')}
              className={`min-h-[36px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeMode === 'chat'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Text Chat</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeMode === 'voice'}
              onClick={() => setActiveMode('voice')}
              className={`min-h-[36px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeMode === 'voice'
                  ? 'bg-white text-blue-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Mic className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Live Voice</span>
            </button>
          </div>

          {activeMode === 'voice' ? (
            <LiveVoicePanel />
          ) : (
            <>
              {/* Messages Viewport */}
              <div
                className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50"
                aria-live="polite"
                aria-label="Support messages"
              >
            {messages.map((msg) => {
              if (msg.sender === 'user') {
                return (
                  <div key={msg.id} className="flex flex-col items-end">
                    <div className="max-w-[85%] bg-blue-700 text-white rounded-xl rounded-tr-xs px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed shadow-2xs">
                      {msg.text}
                    </div>
                    <span className="mt-1 text-[10px] text-slate-400 tabular-nums">
                      {formatMessageTime(msg.timestamp)}
                    </span>
                  </div>
                );
              }

              const reply = msg.reply;
              const hasHighlights = Boolean(reply && reply.highlights.length > 0);
              const hasLinks = Boolean(reply && reply.links.length > 0);

              return (
                <div key={msg.id} className="flex flex-col items-start">
                  <div className="max-w-[92%] bg-white border border-slate-200 text-slate-800 rounded-xl rounded-tl-xs px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed space-y-2 shadow-2xs">
                    {reply?.title && msg.id !== 'support-welcome' && (
                      <p className="text-xs font-bold text-slate-900">{reply.title}</p>
                    )}
                    <p>{msg.text}</p>

                    {hasHighlights && (
                      <ul className="space-y-1 pt-1 border-t border-slate-100 text-[11px] sm:text-xs text-slate-600 list-disc pl-4">
                        {reply?.highlights.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    )}

                    {hasLinks && (
                      <div className="pt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                        {reply?.links.map((link) => (
                          <Link
                            key={link.to + link.label}
                            to={link.to}
                            onClick={() => setIsOpen(false)}
                            className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-blue-700 hover:text-blue-800 hover:underline whitespace-nowrap"
                          >
                            <span>{link.label}</span>
                            <ArrowRight className="w-3 h-3" aria-hidden="true" />
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                  <span className="mt-1 text-[10px] text-slate-400 tabular-nums">
                    {formatMessageTime(msg.timestamp)}
                  </span>
                </div>
              );
            })}

            {isTyping && (
              <div className="flex items-start">
                <div className="bg-white border border-slate-200 text-slate-500 rounded-xl rounded-tl-xs px-3.5 py-2 text-xs">
                  PRUVO Support is typing...
                </div>
              </div>
            )}

            {/* Quick-start or Contextual Follow-up Buttons */}
            {!isTyping && (showInitialQuickPrompts || suggestedFollowUps.length > 0) && (
              <div className="pt-1 space-y-1.5">
                <p className="text-[11px] font-medium text-slate-500">
                  {showInitialQuickPrompts ? 'Common topics' : 'Suggested follow-ups'}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {showInitialQuickPrompts
                    ? SUPPORT_QUICK_PROMPTS.map((prompt) => (
                        <button
                          key={prompt.id}
                          type="button"
                          onClick={() => sendQuestion(prompt.query)}
                          className="text-left px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-blue-50 hover:text-blue-800 border border-slate-200 hover:border-blue-300 rounded-lg transition-colors cursor-pointer"
                        >
                          {prompt.label}
                        </button>
                      ))
                    : suggestedFollowUps.map((followUp) => (
                        <button
                          key={followUp}
                          type="button"
                          onClick={() => sendQuestion(followUp)}
                          className="text-left px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-blue-50 hover:text-blue-800 border border-slate-200 hover:border-blue-300 rounded-lg transition-colors cursor-pointer"
                        >
                          {followUp}
                        </button>
                      ))}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Composer */}
          <form onSubmit={handleSubmit} className="border-t border-slate-200 bg-white p-3 shrink-0">
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Ask about bookings, deposits, EVs..."
                aria-label="Ask a support question"
                maxLength={300}
                className="flex-1 min-w-0 h-10 px-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-2 focus:outline-blue-700"
              />
              <button
                type="submit"
                disabled={!inputValue.trim() || isTyping}
                aria-label="Send message"
                className="h-10 px-3.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </div>
          </form>
            </>
          )}
        </section>
      )}

      {/* Floating Bottom-Right Trigger */}
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-controls="pruvo-support-dialog"
        aria-label={isOpen ? 'Close Support and Live Voice' : 'Open Support chat and Live Voice'}
        className={`fixed ${triggerBottomClass} right-4 sm:right-5 z-50 h-11 min-h-[44px] px-4 rounded-full bg-slate-900 hover:bg-blue-700 text-white border border-slate-700/80 shadow-lg inline-flex items-center gap-2 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700`}
      >
        {isOpen ? (
          <>
            <X className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Close</span>
          </>
        ) : (
          <>
            <MessageSquare className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Support &amp; Voice</span>
          </>
        )}
      </button>
    </div>
  );
}
