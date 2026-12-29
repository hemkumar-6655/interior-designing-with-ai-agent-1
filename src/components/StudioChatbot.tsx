import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Loader2,
  MessageSquare,
  Play,
  Send,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import type { AppSection } from './TopBar';
import { useAuth } from '../context/AuthContext';

interface ToolCallTrace {
  name: string;
  arguments: Record<string, unknown>;
  summary: string;
  isError?: boolean;
  resultPreview: string;
}

interface SuggestedAction {
  label: string;
  section: AppSection;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text: string;
  toolCalls?: ToolCallTrace[];
  suggestedActions?: SuggestedAction[];
  timestamp: string;
}

interface McpToolItem {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

interface McpResourceItem {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
}

interface McpPromptItem {
  name: string;
  description: string;
  arguments: Array<{ name: string; description: string; required?: boolean }>;
}

interface McpManifest {
  protocolVersion: string;
  serverInfo: { name: string; version: string; description: string };
  endpoint: string;
  transport: string;
  toolCount: number;
  resourceCount: number;
  promptCount: number;
  tools: McpToolItem[];
  resources: McpResourceItem[];
  prompts: McpPromptItem[];
}

export interface ActiveRoomSummaryContext {
  name?: string;
  roomType?: string;
  width?: number;
  length?: number;
  height?: number;
  itemCount?: number;
  floorMaterial?: string;
  wallFinish?: string;
  lightingPreset?: string;
  estimatedTotalUsd?: number;
}

interface StudioChatbotProps {
  currentSection: AppSection;
  activeRoomSummary?: ActiveRoomSummaryContext | null;
  onNavigate: (section: AppSection) => void;
}

const STORAGE_KEY = 'gruhabuddy_chat_history_v1';

const STARTER_PROMPTS = [
  'Find walnut or travertine pieces under $2,000',
  'Compare flooring & lighting presets',
  'Show me living room templates & prices',
  'How do I submit a design request?',
];

const SAMPLE_TOOL_ARGS: Record<string, string> = {
  search_catalog: '{\n  "query": "sofa",\n  "maxPriceUsd": 4000,\n  "limit": 5\n}',
  list_materials_and_lighting: '{\n  "kind": "all"\n}',
  list_room_templates: '{\n  "roomType": "living"\n}',
  estimate_room_budget: '{\n  "items": [\n    { "assetId": "asset_sofa_3", "quantity": 1 },\n    { "assetId": "asset_coffee_travertine", "quantity": 1 }\n  ],\n  "includeInstallation": true\n}',
  get_current_room_summary: '{}',
  get_studio_navigation_guide: '{\n  "topic": "all"\n}',
  navigate_to_section: '{\n  "section": "library",\n  "label": "Browse Library"\n}',
  auth_session_info: '{}',
};

function renderInlineSegments(line: string, keyPrefix: string) {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return parts.map((part, idx) => {
    const key = `${keyPrefix}_${idx}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-semibold text-[#1C1B19] dark:text-[#F2EFE9]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={key}
          className="rounded-sm bg-[#F1EDE6] px-1 py-0.5 font-mono text-[10px] text-[#6A573E] dark:bg-[#26241F] dark:text-[#D8C7AE]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={key} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    return part;
  });
}

function FormattedReply({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5">
      {lines.map((raw, i) => {
        const line = raw.trimEnd();
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        const headingMatch = trimmed.match(/^#{1,3}\s+(.+)$/);
        if (headingMatch) {
          return (
            <p
              key={i}
              className="pt-1 text-[11px] font-semibold tracking-[0.02em] text-[#1C1B19] dark:text-[#F2EFE9]"
            >
              {renderInlineSegments(headingMatch[1], `h${i}`)}
            </p>
          );
        }
        const bulletMatch = trimmed.match(/^[-*]\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={i} className="flex items-start gap-1.5 pl-0.5">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#8A7152] dark:bg-[#B59C7A]" />
              <span>{renderInlineSegments(bulletMatch[1], `b${i}`)}</span>
            </div>
          );
        }
        return <p key={i}>{renderInlineSegments(trimmed, `p${i}`)}</p>;
      })}
    </div>
  );
}

function loadSavedMessages(): ChatMessage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-24) : [];
  } catch {
    return [];
  }
}

export function StudioChatbot({
  currentSection,
  activeRoomSummary,
  onNavigate,
}: StudioChatbotProps) {
  const { isAuthenticated, getIdTokenHeader } = useAuth();
  const [open, setOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<'chat' | 'mcp'>('chat');
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadSavedMessages());
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [expandedTraceId, setExpandedTraceId] = useState<string | null>(null);

  // MCP Inspector state
  const [manifest, setManifest] = useState<McpManifest | null>(null);
  const [mcpLoading, setMcpLoading] = useState(false);
  const [mcpError, setMcpError] = useState<string | null>(null);
  const [selectedTool, setSelectedTool] = useState('search_catalog');
  const [toolArgsDraft, setToolArgsDraft] = useState(SAMPLE_TOOL_ARGS.search_catalog);
  const [mcpBusy, setMcpBusy] = useState(false);
  const [mcpOutput, setMcpOutput] = useState<string | null>(null);
  const [copiedConfig, setCopiedConfig] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);
  const mcpOutputRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-24)));
    } catch {
      // Ignore storage quota errors
    }
  }, [messages]);

  useEffect(() => {
    if (open && panelTab === 'chat') {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, panelTab, busy]);

  useEffect(() => {
    if (open && panelTab === 'mcp' && mcpOutput) {
      mcpOutputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [open, panelTab, mcpOutput]);

  const loadManifest = useCallback(async () => {
    setMcpLoading(true);
    setMcpError(null);
    try {
      const res = await fetch('/api/mcp');
      if (!res.ok) throw new Error('Unable to load MCP server manifest.');
      const data = (await res.json()) as McpManifest;
      setManifest(data);
    } catch (err) {
      setMcpError(err instanceof Error ? err.message : 'Unable to reach /api/mcp.');
    } finally {
      setMcpLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open && panelTab === 'mcp' && !manifest && !mcpLoading) {
      void loadManifest();
    }
  }, [open, panelTab, manifest, mcpLoading, loadManifest]);

  const sendMessage = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean || busy) return;

      const userMsg: ChatMessage = {
        id: `c_${Date.now()}_u`,
        role: 'user',
        text: clean,
        timestamp: new Date().toISOString(),
      };
      const nextHistory = [...messages, userMsg];
      setMessages(nextHistory);
      setDraft('');
      setBusy(true);

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 45_000);

      try {
        const authHeaders = isAuthenticated ? await getIdTokenHeader() : {};
        const payloadMessages = nextHistory
          .filter((m): m is ChatMessage & { role: 'user' | 'assistant' } => m.role !== 'error')
          .slice(-12)
          .map((m) => ({ role: m.role, text: m.text }));

        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          signal: controller.signal,
          body: JSON.stringify({
            messages: payloadMessages,
            context: {
              currentSection,
              activeRoomSummary: activeRoomSummary ?? undefined,
            },
          }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          reply?: string;
          error?: string;
          toolCalls?: ToolCallTrace[];
          suggestedActions?: SuggestedAction[];
        };

        if (!res.ok) {
          setMessages((prev) => [
            ...prev,
            {
              id: `c_${Date.now()}_e`,
              role: 'error',
              text: data.error || 'The assistant could not respond right now. Please try again.',
              timestamp: new Date().toISOString(),
            },
          ]);
          return;
        }

        setMessages((prev) => [
          ...prev,
          {
            id: `c_${Date.now()}_a`,
            role: 'assistant',
            text: data.reply || 'Done.',
            toolCalls: Array.isArray(data.toolCalls) ? data.toolCalls : [],
            suggestedActions: Array.isArray(data.suggestedActions) ? data.suggestedActions : [],
            timestamp: new Date().toISOString(),
          },
        ]);
      } catch (err) {
        const timedOut = err instanceof Error && err.name === 'AbortError';
        setMessages((prev) => [
          ...prev,
          {
            id: `c_${Date.now()}_e`,
            role: 'error',
            text: timedOut
              ? 'The assistant took too long to respond. Please try again with a shorter question.'
              : 'Network error while reaching the GruhaBuddy assistant.',
            timestamp: new Date().toISOString(),
          },
        ]);
      } finally {
        window.clearTimeout(timeoutId);
        setBusy(false);
      }
    },
    [busy, messages, isAuthenticated, getIdTokenHeader, currentSection, activeRoomSummary]
  );

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(draft);
  };

  const handleInvokeMcpTool = async () => {
    let parsedArgs: Record<string, unknown> = {};
    try {
      const candidate = JSON.parse(toolArgsDraft || '{}');
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        parsedArgs = candidate as Record<string, unknown>;
      } else {
        setMcpOutput(JSON.stringify({ error: 'Arguments must be a JSON object.' }, null, 2));
        return;
      }
    } catch {
      setMcpOutput(JSON.stringify({ error: 'Invalid JSON in tool arguments.' }, null, 2));
      return;
    }

    setMcpBusy(true);
    try {
      const authHeaders = isAuthenticated ? await getIdTokenHeader() : {};
      const res = await fetch('/api/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: Date.now(),
          method: 'tools/call',
          params: { name: selectedTool, arguments: parsedArgs },
        }),
      });
      const json = await res.json();
      setMcpOutput(JSON.stringify(json, null, 2));
    } catch (err) {
      setMcpOutput(JSON.stringify({ error: err instanceof Error ? err.message : 'Request failed' }, null, 2));
    } finally {
      setMcpBusy(false);
    }
  };

  const handleReadResource = async (uri: string) => {
    setMcpBusy(true);
    try {
      const res = await fetch('/api/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: Date.now(),
          method: 'resources/read',
          params: { uri },
        }),
      });
      const json = await res.json();
      setMcpOutput(JSON.stringify(json, null, 2));
    } catch (err) {
      setMcpOutput(JSON.stringify({ error: err instanceof Error ? err.message : 'Request failed' }, null, 2));
    } finally {
      setMcpBusy(false);
    }
  };

  const mcpEndpointUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/mcp` : '/api/mcp';

  const copyClientConfig = async () => {
    const snippet = JSON.stringify(
      {
        mcpServers: {
          gruhabuddy: {
            url: mcpEndpointUrl,
            transport: 'http',
          },
        },
      },
      null,
      2
    );
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedConfig(true);
      window.setTimeout(() => setCopiedConfig(false), 1800);
    } catch {
      setMcpOutput(snippet);
    }
  };

  // Keep studio bottom-right inspector unobstructed by shifting launcher subtly when needed
  const isStudio = currentSection === 'studio';

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open GruhaBuddy Studio Assistant and MCP tools"
          className={`fixed z-50 inline-flex min-h-[44px] items-center gap-2 rounded-sm border border-[#322F29] bg-[#1C1B19] px-4 text-xs font-medium text-[#F6F4F0] shadow-lg transition-colors hover:bg-[#565A42] dark:border-[#E0DAD0] dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer ${
            isStudio ? 'bottom-20 left-5' : 'bottom-5 right-5'
          }`}
        >
          <MessageSquare className="h-4 w-4" />
          <span className="hidden sm:inline">Studio Assistant</span>
          <span className="border-l border-[#F6F4F0]/25 pl-2 text-[10px] tracking-[0.08em] uppercase text-[#D8C7AE] dark:border-[#131311]/20 dark:text-[#6A573E]">
            MCP
          </span>
        </button>
      )}

      {open && (
        <aside
          aria-label="GruhaBuddy Studio Assistant"
          className={`fixed bottom-0 z-50 flex h-[min(640px,88vh)] w-full flex-col border border-[#D3CBC0] bg-[#FAF8F5] text-[#1C1B19] shadow-2xl dark:border-[#3A362E] dark:bg-[#191815] dark:text-[#F2EFE9] sm:w-[410px] sm:rounded-sm ${
            isStudio ? 'left-0 sm:bottom-20 sm:left-5' : 'right-0 sm:bottom-5 sm:right-5'
          }`}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[#E0DAD0] px-4 py-3 dark:border-[#322F29]">
            <div>
              <h2 className="font-display text-xl font-medium leading-none">Studio Assistant</h2>
              <p className="mt-1 text-[11px] text-[#6A573E] dark:text-[#B59C7A]">
                Gemini Concierge · MCP 2025-03-26
              </p>
            </div>
            <div className="flex items-center gap-1">
              {panelTab === 'chat' && messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  aria-label="Clear conversation"
                  title="Clear conversation"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-[#7D776C] hover:bg-[#EFECE6] hover:text-[#1C1B19] dark:hover:bg-[#24221E] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Studio Assistant"
                className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-[#5F5B53] hover:bg-[#EFECE6] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:bg-[#24221E] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Segmented Mode Tabs */}
          <div className="grid grid-cols-2 border-b border-[#E0DAD0] bg-[#F6F4F0] dark:border-[#322F29] dark:bg-[#131311]">
            <button
              type="button"
              onClick={() => setPanelTab('chat')}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 border-b-2 text-xs font-medium transition-colors cursor-pointer ${
                panelTab === 'chat'
                  ? 'border-[#565A42] bg-[#FAF8F5] text-[#1C1B19] dark:border-[#B59C7A] dark:bg-[#191815] dark:text-[#F2EFE9]'
                  : 'border-transparent text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096]'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Chat
            </button>
            <button
              type="button"
              onClick={() => setPanelTab('mcp')}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 border-b-2 text-xs font-medium transition-colors cursor-pointer ${
                panelTab === 'mcp'
                  ? 'border-[#565A42] bg-[#FAF8F5] text-[#1C1B19] dark:border-[#B59C7A] dark:bg-[#191815] dark:text-[#F2EFE9]'
                  : 'border-transparent text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096]'
              }`}
            >
              <Wrench className="h-3.5 w-3.5" />
              MCP Tools
            </button>
          </div>

          {panelTab === 'chat' ? (
            <>
              <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
                {messages.length === 0 && (
                  <div className="space-y-4">
                    <p className="text-xs leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
                      Ask about GruhaBuddy furniture, materials, lighting presets, room templates, USD budgets, or account setup. I call live studio MCP tools to ground every answer.
                    </p>
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-[#7D776C]">Suggested prompts</p>
                      {STARTER_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => void sendMessage(prompt)}
                          className="flex w-full items-center justify-between rounded-sm border border-[#E0DAD0] bg-white px-3 py-2 text-left text-xs text-[#1C1B19] transition-colors hover:border-[#8A7152] dark:border-[#322F29] dark:bg-[#131311] dark:text-[#F2EFE9] cursor-pointer"
                        >
                          <span>{prompt}</span>
                          <ArrowRight className="h-3 w-3 shrink-0 text-[#7D776C]" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[90%] rounded-sm px-3.5 py-2.5 text-xs leading-relaxed ${
                        msg.role === 'user'
                          ? 'whitespace-pre-wrap bg-[#1C1B19] text-[#F6F4F0] dark:bg-[#F2EFE9] dark:text-[#131311]'
                          : msg.role === 'error'
                            ? 'whitespace-pre-wrap border border-[#9E4A3E]/40 bg-[#FBECE9] text-[#7A2F25] dark:bg-[#2B1B18] dark:text-[#F0B7AE]'
                            : 'border border-[#E0DAD0] bg-white text-[#1C1B19] dark:border-[#322F29] dark:bg-[#131311] dark:text-[#F2EFE9]'
                      }`}
                    >
                      {msg.role === 'assistant' ? <FormattedReply text={msg.text} /> : msg.text}
                    </div>

                    {/* MCP Tool Calls Trace */}
                    {msg.toolCalls && msg.toolCalls.length > 0 && (
                      <div className="mt-1.5 w-[90%] space-y-1">
                        {msg.toolCalls.map((trace, idx) => {
                          const traceKey = `${msg.id}_t_${idx}`;
                          const expanded = expandedTraceId === traceKey;
                          return (
                            <div
                              key={traceKey}
                              className="rounded-sm border border-[#E0DAD0] bg-[#F6F4F0] text-[11px] dark:border-[#322F29] dark:bg-[#1C1B18]"
                            >
                              <button
                                type="button"
                                onClick={() => setExpandedTraceId(expanded ? null : traceKey)}
                                className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096] cursor-pointer"
                              >
                                <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                                  <Wrench className="h-3 w-3 shrink-0 text-[#6A573E] dark:text-[#B59C7A]" />
                                  <code className="font-mono text-[10px] font-medium">{trace.name}</code>
                                  <span className="truncate opacity-80">· {trace.summary}</span>
                                </span>
                                {expanded ? (
                                  <ChevronUp className="h-3 w-3 shrink-0" />
                                ) : (
                                  <ChevronDown className="h-3 w-3 shrink-0" />
                                )}
                              </button>
                              {expanded && (
                                <pre className="max-h-40 overflow-auto border-t border-[#E0DAD0] bg-white p-2 font-mono text-[10px] leading-snug text-[#4C473E] dark:border-[#322F29] dark:bg-[#131311] dark:text-[#C8C2B8]">
                                  {`args: ${JSON.stringify(trace.arguments)}\n${trace.resultPreview}`}
                                </pre>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* One-click navigation buttons from navigate_to_section tool */}
                    {msg.suggestedActions && msg.suggestedActions.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {msg.suggestedActions.map((action) => (
                          <button
                            key={`${msg.id}_${action.section}`}
                            type="button"
                            onClick={() => onNavigate(action.section)}
                            className="inline-flex items-center gap-1.5 rounded-sm border border-[#565A42]/50 bg-[#EFECE6] px-2.5 py-1.5 text-[11px] font-medium text-[#1C1B19] hover:border-[#565A42] dark:border-[#B59C7A]/50 dark:bg-[#24221E] dark:text-[#F2EFE9] cursor-pointer"
                          >
                            {action.label}
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                {busy && (
                  <div className="inline-flex items-center gap-2 rounded-sm border border-[#E0DAD0] bg-white px-3 py-2 text-xs text-[#5F5B53] dark:border-[#322F29] dark:bg-[#131311]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Thinking &amp; querying MCP tools...
                  </div>
                )}
                <div ref={endRef} />
              </div>

              <form
                onSubmit={handleChatSubmit}
                className="flex items-center gap-2 border-t border-[#E0DAD0] bg-white p-3 dark:border-[#322F29] dark:bg-[#131311]"
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Ask about rooms, prices, or design..."
                  aria-label="Message Studio Assistant"
                  maxLength={1000}
                  className="min-h-[40px] flex-1 rounded-sm border border-[#D3CBC0] bg-[#FAF8F5] px-3 text-xs text-[#1C1B19] placeholder:text-[#8E887E] focus:border-[#565A42] focus:outline-none dark:border-[#3A362E] dark:bg-[#191815] dark:text-[#F2EFE9]"
                />
                <button
                  type="submit"
                  disabled={busy || !draft.trim()}
                  aria-label="Send message"
                  className="inline-flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-sm bg-[#1C1B19] text-[#F6F4F0] hover:bg-[#565A42] disabled:opacity-50 dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 text-xs">
              {mcpLoading ? (
                <div className="flex items-center gap-2 py-8 text-[#5F5B53]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading MCP manifest from /api/mcp...
                </div>
              ) : mcpError ? (
                <div className="rounded-sm border border-[#9E4A3E]/40 bg-[#FBECE9] p-3 text-[#7A2F25]">
                  {mcpError}
                </div>
              ) : manifest ? (
                <>
                  {/* Server summary */}
                  <div className="rounded-sm border border-[#E0DAD0] bg-white p-3.5 dark:border-[#322F29] dark:bg-[#131311]">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-[11px] font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                          {manifest.serverInfo.name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#7D776C]">
                          v{manifest.serverInfo.version} · Protocol {manifest.protocolVersion}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyClientConfig()}
                        className="inline-flex items-center gap-1 rounded-sm border border-[#D3CBC0] px-2 py-1 text-[10px] font-medium hover:border-[#8A7152] dark:border-[#3A362E] cursor-pointer"
                      >
                        {copiedConfig ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {copiedConfig ? 'Copied' : 'Copy Config'}
                      </button>
                    </div>
                    <p className="mt-2 font-mono text-[10px] text-[#5F5B53] dark:text-[#A6A096]">
                      Endpoint: {manifest.endpoint} (JSON-RPC 2.0)
                    </p>
                  </div>

                  {/* Interactive Tool Runner */}
                  <div className="space-y-2 rounded-sm border border-[#E0DAD0] bg-white p-3.5 dark:border-[#322F29] dark:bg-[#131311]">
                    <p className="font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                      Invoke Tool ({manifest.toolCount})
                    </p>
                    <select
                      value={selectedTool}
                      aria-label="Select MCP tool"
                      onChange={(e) => {
                        const name = e.target.value;
                        setSelectedTool(name);
                        setToolArgsDraft(SAMPLE_TOOL_ARGS[name] ?? '{}');
                      }}
                      className="w-full min-h-[36px] rounded-sm border border-[#D3CBC0] bg-[#FAF8F5] px-2 font-mono text-[11px] dark:border-[#3A362E] dark:bg-[#191815]"
                    >
                      {manifest.tools.map((t) => (
                        <option key={t.name} value={t.name}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                      {manifest.tools.find((t) => t.name === selectedTool)?.description}
                    </p>
                    <textarea
                      rows={4}
                      value={toolArgsDraft}
                      onChange={(e) => setToolArgsDraft(e.target.value)}
                      aria-label="MCP tool JSON arguments"
                      className="w-full rounded-sm border border-[#D3CBC0] bg-[#FAF8F5] p-2 font-mono text-[11px] focus:border-[#565A42] focus:outline-none dark:border-[#3A362E] dark:bg-[#191815]"
                    />
                    <button
                      type="button"
                      disabled={mcpBusy}
                      onClick={() => void handleInvokeMcpTool()}
                      className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-sm bg-[#1C1B19] px-3 text-xs font-medium text-[#F6F4F0] hover:bg-[#565A42] disabled:opacity-60 dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
                    >
                      {mcpBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3 w-3" />}
                      Run tools/call
                    </button>
                  </div>

                  {/* Resources */}
                  <div className="space-y-1.5">
                    <p className="font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                      Resources ({manifest.resourceCount})
                    </p>
                    {manifest.resources.map((r) => (
                      <div
                        key={r.uri}
                        className="flex items-center justify-between gap-2 rounded-sm border border-[#E0DAD0] bg-white px-3 py-2 dark:border-[#322F29] dark:bg-[#131311]"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-mono text-[10px] text-[#6A573E] dark:text-[#B59C7A]">
                            {r.uri}
                          </p>
                          <p className="truncate text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                            {r.name}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={mcpBusy}
                          onClick={() => void handleReadResource(r.uri)}
                          className="shrink-0 rounded-sm border border-[#D3CBC0] px-2 py-1 text-[10px] font-medium hover:border-[#8A7152] dark:border-[#3A362E] cursor-pointer"
                        >
                          Read
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Prompts */}
                  <div className="space-y-1.5">
                    <p className="font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                      Prompts ({manifest.promptCount})
                    </p>
                    {manifest.prompts.map((p) => (
                      <button
                        key={p.name}
                        type="button"
                        onClick={() => {
                          setPanelTab('chat');
                          setDraft(
                            p.name === 'design_room_brief'
                              ? 'Help me draft a GruhaBuddy design request for a Japandi living room under $18,000.'
                              : p.name === 'material_pairing'
                                ? 'Recommend a coordinated floor, wall, ceiling, and lighting pairing for a warm serene mood.'
                                : 'Suggest a living room furnishing list under $12,000 and calculate the budget including installation.'
                          );
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-sm border border-[#E0DAD0] bg-white px-3 py-2 text-left hover:border-[#8A7152] dark:border-[#322F29] dark:bg-[#131311] cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="font-mono text-[10px] font-medium">{p.name}</p>
                          <p className="truncate text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                            {p.description}
                          </p>
                        </div>
                        <ArrowRight className="h-3 w-3 shrink-0 text-[#7D776C]" />
                      </button>
                    ))}
                  </div>

                  {mcpOutput && (
                    <div ref={mcpOutputRef} className="space-y-1">
                      <p className="text-[11px] font-medium text-[#7D776C]">JSON-RPC Response</p>
                      <pre className="max-h-56 overflow-auto rounded-sm border border-[#E0DAD0] bg-[#1C1B19] p-2.5 font-mono text-[10px] leading-relaxed text-[#EFECE6] dark:border-[#322F29]">
                        {mcpOutput}
                      </pre>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          )}
        </aside>
      )}
    </>
  );
}
