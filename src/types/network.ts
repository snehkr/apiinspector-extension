export type HttpMethod =
  | 'GET'
  | 'POST'
  | 'PUT'
  | 'PATCH'
  | 'DELETE'
  | 'OPTIONS'
  | 'HEAD'
  | 'TRACE'
  | 'CONNECT'
  | string;

export type ResourceType =
  | 'fetch'
  | 'xhr'
  | 'document'
  | 'stylesheet'
  | 'script'
  | 'image'
  | 'font'
  | 'media'
  | 'websocket'
  | 'manifest'
  | 'other';

export interface KeyValuePair {
  name: string;
  value: string;
  comment?: string;
}

export interface FormParam {
  name: string;
  value?: string;
  fileName?: string;
  contentType?: string;
}

export interface PostData {
  mimeType: string;
  text?: string;
  params?: FormParam[];
}

export interface TimingPhases {
  blocked?: number;
  dns?: number;
  connect?: number;
  ssl?: number;
  send?: number;
  wait?: number;
  receive?: number;
  blocked_queueing?: number;
  [key: string]: number | undefined;
}

export interface NetworkRequest {
  id: string;
  url: string;
  method: HttpMethod;
  status: number;
  statusText?: string;
  httpVersion?: string;
  time: number;
  timestamp: number;
  startedDateTime: string;
  requestHeaders: KeyValuePair[];
  responseHeaders: KeyValuePair[];
  queryString: KeyValuePair[];
  requestCookies: KeyValuePair[];
  responseCookies: KeyValuePair[];
  timings?: TimingPhases;
  postData?: PostData;
  responseBody?: string;
  responseEncoding?: string;
  responseMimeType?: string;
  responseSize?: number;
  transferSize?: number;
  requestBodySize?: number;
  headersSize?: number;
  resourceType?: ResourceType;
  serverIPAddress?: string;
  connection?: string;
  redirectURL?: string;
  fromCache?: boolean;
  initiator?: string;
  isReplayed?: boolean;
  isMocked?: boolean;
  responsePending?: boolean;
  pinned?: boolean;
  notes?: string;
  tags?: string[];
  source?: 'live' | 'har' | 'demo' | 'replay';
}

export interface ReplayRequestPayload {
  url: string;
  method: string;
  requestHeaders: KeyValuePair[];
  postData?: PostData;
  credentials?: RequestCredentials;
  timeoutMs?: number;
}

export interface ReplayResult {
  id: string;
  originalRequestId?: string;
  request: ReplayRequestPayload;
  success: boolean;
  status?: number;
  statusText?: string;
  headers?: KeyValuePair[];
  body?: string;
  duration?: number;
  size?: number;
  finalUrl?: string;
  redirected?: boolean;
  error?: string;
  timestamp: number;
}

export type AuditSeverity = 'critical' | 'warning' | 'info' | 'pass';
export type AuditCategory = 'security' | 'performance' | 'reliability' | 'best-practice';

export interface AuditIssue {
  id: string;
  severity: AuditSeverity;
  category: AuditCategory;
  title: string;
  description: string;
  recommendation: string;
  evidence?: string;
}

export type RuleType = 'block' | 'modify_request_header' | 'modify_response_header';
export type HeaderOperation = 'set' | 'append' | 'remove';

export interface RequestRule {
  id: string;
  numericId: number;
  name: string;
  enabled: boolean;
  type: RuleType;
  urlFilter: string;
  headerName?: string;
  headerValue?: string;
  headerOperation?: HeaderOperation;
  resourceTypes?: string[];
  createdAt: number;
}

export type AIProvider = 'openai' | 'gemini' | 'custom';

export type ThemeId = 'midnight' | 'obsidian' | 'graphite' | 'light' | 'system';

export type Density = 'comfortable' | 'compact';

export interface AppSettings {
  aiProvider: AIProvider;
  aiApiKey: string;
  aiModel: string;
  aiCustomBaseUrl: string;
  aiMaxBodyChars: number;
  aiRedactSecrets: boolean;
  aiTemperature: number;
  maxRequests: number;
  preserveLogDefault: boolean;
  slowThresholdMs: number;
  theme: ThemeId;
  density: Density;
  autoScroll: boolean;
  showWaterfallColumn: boolean;
  redactInHarExport: boolean;
  storageMode: 'local' | 'sync';
}

export const DEFAULT_MODELS: Record<AIProvider, { label: string; value: string }[]> = {
  openai: [
    { label: 'GPT-6.2 Sol (Recommended)', value: 'gpt-6.2-sol' },
    { label: 'GPT-6.3 Astra (Flagship Reasoning)', value: 'gpt-6.3-astra' },
    { label: 'GPT-6.1 Terra (Fast & Efficient)', value: 'gpt-6.1-terra' },
    { label: 'GPT-6 Luna (Cost-Efficient)', value: 'gpt-6-luna' },
    { label: 'GPT-5.4 Mini (Legacy)', value: 'gpt-5.4-mini' },
    { label: 'GPT-5 (Legacy)', value: 'gpt-5' },
  ],
  gemini: [
    { label: 'Gemini 4 Hydrogen (Recommended)', value: 'gemini-4-hydrogen' },
    { label: 'Gemini 4 Neon (Balanced)', value: 'gemini-4-neon' },
    { label: 'Gemini 4 Carbon (Flagship Reasoning)', value: 'gemini-4-carbon' },
    { label: 'Gemini 3.8 Flash (Previous Gen)', value: 'gemini-3.8-flash' },
    { label: 'Gemini 2.5 Flash (Legacy)', value: 'gemini-2.5-flash' },
    { label: 'Gemini 2.5 Pro (Legacy)', value: 'gemini-2.5-pro' },
  ],
  custom: [
    { label: 'Custom Model (enter below)', value: 'llama-3.3-70b-versatile' },
  ],
};

export const DEFAULT_SETTINGS: AppSettings = {
  aiProvider: 'gemini',
  aiApiKey: '',
  aiModel: 'gemini-4-hydrogen',
  aiCustomBaseUrl: 'http://localhost:11434/v1',
  aiMaxBodyChars: 8000,
  aiRedactSecrets: true,
  aiTemperature: 0.3,
  maxRequests: 5000,
  preserveLogDefault: false,
  slowThresholdMs: 500,
  theme: 'midnight',
  density: 'comfortable',
  autoScroll: false,
  showWaterfallColumn: true,
  redactInHarExport: false,
  storageMode: 'local',
};

export type StatusBucket = 'ALL' | '2XX' | '3XX' | '4XX' | '5XX' | 'ERROR' | 'PENDING';
export type SortField = 'timestamp' | 'method' | 'url' | 'status' | 'time' | 'size';
export type SortDirection = 'asc' | 'desc';
export type WorkspaceView = 'traffic' | 'collections' | 'rules' | 'analytics';

export interface FilterState {
  text: string;
  useRegex: boolean;
  invert: boolean;
  methods: string[];
  statusBucket: StatusBucket;
  resourceType: 'ALL' | ResourceType;
  domain: string;
  onlyGraphQL: boolean;
  onlyJWT: boolean;
  onlySlow: boolean;
  onlyPinned: boolean;
  onlyReplayed: boolean;
  minTimeMs: number | null;
}

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  description?: string;
}

export interface AIInsightEntry {
  content: string;
  promptLabel: string;
  model: string;
  provider: AIProvider;
  timestamp: number;
}
