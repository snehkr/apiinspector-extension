<div align="center">
  <img src="src/assets/logo.png" width="112" alt="APIInspector Logo">
  <h1>APIInspector v2.0</h1>
  <p><strong>Advanced Chrome DevTools Platform for API Debugging, Traffic Analysis & Security Auditing</strong></p>
</div>

---

**APIInspector** turns Chrome DevTools into a high-speed, full-featured API debugging studio with live virtualized inspection, an interactive request composer, structural JSON diffing, live MV3 network rules, automated security/performance audits, GraphQL/JWT analyzers, schema generation, and multi-provider AI debugging.

---

## Features

### Live Traffic Inspector

- **Virtualized High-Throughput Table**: Powered by `@tanstack/react-virtual` with configurable ring buffer (1,000 to 20,000 requests), comfortable/compact density toggle, and O(1) indexed response body updates.
- **Recording Controls & Preserve Log**: Pause/resume capture (`Ctrl/Cmd+E`), preserve logs across page navigations, pin critical requests so clearing preserves them, and jump around with keyboard shortcuts (`J`/`K`, `↑`/`↓`, `/`, `Ctrl/Cmd+K`).
- **Power Filtering & Sorting**: Text, **Regex**, and **Invert (`!`)** filters, multi-method pills, status buckets (`2xx`, `3xx`, `4xx`, `5xx`, `Errors`, `Failed`), resource type, host/domain, and smart chips (**GraphQL**, **JWT**, **Slow**, **Pinned**, **Replayed**).
- **Mini Waterfall & Column Sorting**: Inline timeline offset bars per row, duplicate (N+1) detection badges, cache indicators, and click-to-sort columns.
- **Right-Click Context Menu**: Replay, Save to Collection, Compare/Diff, Pin, Copy URL/cURL/Fetch, Block Domain, or Delete.

### Deep Request & Response Inspector (12 Tabs)

- **Overview**: Protocol, server IP, initiator, timings summary, audit score, and persistent developer notes.
- **Headers, Params & Cookies**: Searchable tables with one-click copy and automatic **sensitive value masking** (toggle reveal per row or all).
- **Dual-Mode Body Viewer**: Interactive collapsible **JSON Tree** (with live search, copy path, copy value, expand/collapse all), formatted syntax-highlighted **Pretty/Raw** view (with match counter & word wrap), and sandboxed **HTML / Image Preview**.
- **Timing Waterfall**: Visual Gantt breakdown of Queueing, Stalled, DNS, Connect, TLS/SSL, Send, TTFB, and Download phases with health scoring.
- **GraphQL Analyzer**: Detects POST JSON, batched arrays, and GET query operations; parses operation type/name, variables, and GraphQL `errors` even on HTTP 200 responses.
- **RFC Base64URL JWT Decoder**: Extracts tokens from headers, cookies, query strings, and response bodies with full Base64URL + UTF-8 decoding, expiration countdowns, `nbf`/`iat`, and security warnings.
- **Security & Performance Audit**: Automated local checks for HTTP vs HTTPS, URL secrets, CORS misconfigurations, HSTS/CSP/XCTO headers, version disclosure, cookie flags, leaked API keys/tokens, high TTFB, missing compression, oversized payloads, and missing cache headers.
- **Schema & Type Generator**: Instant **TypeScript interfaces**, **Zod schemas**, and **JSON Schema (Draft 2020-12)** generated directly from JSON responses.
- **AI Insights**: Per-request cached analysis history with **Google Gemini** (`x-goog-api-key` header), **OpenAI**, and **Custom OpenAI-Compatible** endpoints (Ollama, Groq, OpenRouter, etc.), quick prompt presets (Explain, Debug, Security, Perf, TS Types), custom questions, abort support, and automatic secret redaction.

### Request Composer, Diffing, Collections & Rules

- **Edit & Replay Composer**: Modify method, URL, headers, body (with JSON formatter), credentials, and timeout; inspect live response headers/body and automatically log replayed requests.
- **Side-by-Side Diff Viewer**: Deep structural JSON diff (added, removed, changed, type-changed), header/param diff, and latency/size deltas with one-click swap.
- **Collections & Session Snapshots**: IndexedDB-backed (Dexie) bookmarking, custom collections, annotations, and full session snapshots you can restore or export as HAR anytime.
- **Network Rules & Overrides**: Real MV3 `chrome.declarativeNetRequest` rules to block URLs, inject/override/remove request headers, or override response headers (including quick CORS/analytics presets).
- **Traffic Analytics Dashboard**: KPIs (Total, Error Rate, Avg & P95 Latency, Payload Size, Audit Findings), status/method distribution bars, slowest endpoints, duplicate detector, and domain breakdown table.

### Exports & Imports

- **Code Snippets**: cURL (Bash & PowerShell), HTTPie, Fetch API (JS/TS), Axios, Python `requests`, Go `net/http`, and Markdown Report.
- **HAR 1.2 Export & Drag-and-Drop Import**: Spec-compliant export (with optional secret redaction) plus drag-and-drop `.har` file import directly onto the workspace.

### Themes & Customization

- 4 crafted themes (**Midnight**, **Obsidian**, **Graphite**, **Daylight**) plus **System**, live theme toggle, density toggle, connection tester, JSON backup export, and local-first settings storage (`chrome.storage.local` with automatic legacy migration).

---

## Installation & Development

```bash
npm install
npm run build
```

1. Open `chrome://extensions/`
2. Enable **Developer mode**
3. Click **Load unpacked** and select `dist/`

To preview the UI locally in a browser with sample traffic support:

```bash
npm run dev
```

---

## Tech Stack

- **UI**: React 19, TypeScript 6, Tailwind CSS v4, Lucide React
- **State & Storage**: Zustand 5, Dexie 4 (IndexedDB), `chrome.storage.local`
- **Performance**: TanStack Virtual, `react-resizable-panels`
- **Bundling**: Vite 8, CRXJS Vite Plugin (Manifest V3)
- **Rendering**: `react-syntax-highlighter`, `react-markdown` + `remark-gfm`

---

## Author & License

- **Author**: [Sneh Kr](https://github.com/snehkr)
- **Repository**: [github.com/snehkr/apiinspector-extension](https://github.com/snehkr/apiinspector-extension)
- **License**: GPL-3.0
