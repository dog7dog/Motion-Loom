# WEBAnimationMaker AI Framework

[日本語](../AI_FRAMEWORK.md) | English

A framework that integrates an AI chat feature into WEBAnimationMaker.
Give instructions in natural language, and the AI generates code for the Canvas API / Three.js / the app's internal API.
After previewing, you can apply it as a layer, turn it into a MOD, or send it to the editor.
You can also attach a canvas screenshot and ask the AI to review it (Vision supported).

> The internal system prompt (`AI_SYSTEM_PROMPT`) has been updated to the product name "WEBAnimationMaker".
> The `.mlc` field `app: 'Magic Paint'` is an internal identifier kept for compatibility with older files, so it is not changed.

## Safety mechanisms (`AppCore/ai/ai_guard.js`)

- **Trial run**: `aiProbe(code)` runs the code for 6 frames in a Web Worker (OffscreenCanvas + a no-op api) and calls `terminate()` if it does not return within 1.5 seconds. It also detects exceptions and any frame taking over 250 ms. Applying (`aiApplyCode`), previewing, and every `ai-code` shape in a loaded project must pass this check before running for real.
- **Monitoring**: `aiReportFrame` stops a shape after 3 heavy or throwing frames in a row and saves `aiDisabled: true` (it is also excluded from exports).
- **Recovery**: A marker is set in localStorage just before execution and cleared 1.5 seconds later if all went well. If the app starts with the marker still present, it enters AI code stop mode (a banner reads "Resume AI code"). `?noai=1` does the same.
- **Backup before applying**: `mpDoAutosave()` makes a backup, and you can also revert with ⌘Z.
- **Limits**: The real execution on the main thread cannot be stopped from outside. Infinite loops in code that behaves differently from the trial run cannot be prevented.

**No server is required.** Previously Flask (`ai_api.py`) relayed requests to each vendor's API,
but with the move to a static site, requests are now sent directly from the browser.

---

## Architecture

```text
User
↓
AI chat panel (AppCore/ai/ai_panel.js)
↓  ┌ Can attach: Vision image / scene info / selected shapes
AIClient (AppCore/ai/ai_client.js)
↓  direct fetch from the browser
OpenAI / Gemini / Claude / Grok
↓
Result → code display → dangerous-word check → preview (editable) → apply / make MOD / send to editor
```

### Files

```text
AppCore/ai/
├ ai_client.js  ... Calls each vendor's API / saves keys, conversations, stats / canvas capture
├ ai_panel.js   ... Chat UI / key management / history / stats
└ ai_apply.js   ... Dangerous-word check / preview / apply / MOD conversion
```

---

## Main features

### Chat & code generation
- Switch between 4 providers (OpenAI / Gemini / Claude / Grok)
- Register and delete API keys (masked display), connection test
- Model selection + direct entry of a custom model name
- Temperature (creativity) slider
- **Regenerate** button / **quick-action** chips (starry sky, fireworks, snow, flames, waves, particles, dot network, 3D)

### Vision (image understanding)
- 📷 Attach a canvas screenshot in one tap, then ask "review this"
- 📎 Attach image files (up to 3 images, 4MB each)

### Sending context
- 🧊 Pass scene info (shape list and sizes) to the AI to get consistent fix-up code
- 👆 Pass the JSON of the selected shapes for pinpoint fixes

### Handling generated code
- **Preview** (plays safely on a separate canvas; you can also edit the code in place)
- **Apply** (adds it as an `AI code` layer. Runs every frame with `t` / included in Undo and saving.
  It behaves the same in the Design tab, the Canvas tab (DOM/CSS mirror), and exported HTML.
  The applied content is also automatically reflected in the Text Editor's file list,
  so you can review it later)
- **Make MOD** (puts it into the same in-browser store as ZIP MODs and loads it immediately)
- **To editor** (adds it as a Text Editor file. The extension follows the code's
  language (JS/CSS/HTML))
- **Copy**

### Conversation management
- Conversations are saved automatically in the browser → load from history / rename / delete
- Export a conversation as Markdown
- New conversation button

### Other
- 📊 Usage stats (per provider: count, successes, images, average response ms, character count; past 30 days)
- Drag-to-resize panel width (remembered)
- `Ctrl + /` toggles the panel

---

## AIClient methods

`window.AIClient` is the only entry point used by the UI layer. All methods return a Promise.

| Method | Description |
|---|---|
| `listKeys()` | List providers (keys masked, with vision support flag) |
| `saveKey(provider, apiKey, model)` | Save a key |
| `saveModel(provider, model)` | Change the model only |
| `deleteKey(provider)` | Delete a key |
| `testConnection(provider, model)` | Connection test |
| `chat(provider, messages, opts)` | Send a chat (supports images, temperature, conversation ID) |
| `listConversations()` / `getConversation(id)` | List / get conversations |
| `renameConversation(id, title)` / `deleteConversation(id)` | Rename / delete |
| `stats()` | Usage stats (past 30 days) |
| `installMod(mod)` | Install an AI-generated MOD |
| `parseResponse(content)` | Extract ```` ``` ```` code blocks from a response |
| `captureCanvas(maxW)` | Get the canvas as a dataURL |

### Storage in the browser (localStorage)

```text
mpAiKeys           { provider: { api_key, model, updated_at } }
mpAiConversations  [{ id, title, provider, created_at, updated_at, messages:[...] }]
mpAiLogs           [{ provider, model, prompt_chars, response_chars,
                      image_count, duration_ms, ok, created_at }]  ... latest 500 entries
```

---

## Chat request format

```js
await AIClient.chat('openai', [
  { role: 'user', content: 'Make this picture brighter', images: ['data:image/png;base64,....'] }
], { model: 'gpt-4o', temperature: 0.7, conversationId: 12 });
```

Images are sent only with the last user message (to save tokens).

---

## Supported providers

| provider | Endpoint | Default model | Vision | Verified |
|---|---|---|---|---|
| openai | api.openai.com/v1/chat/completions | gpt-4o-mini | ✓ | Not verified |
| gemini | generativelanguage.googleapis.com | gemini-2.0-flash | ✓ | ✅ |
| claude | api.anthropic.com/v1/messages | claude-sonnet-4-5 | ✓ | Not verified |
| grok | api.x.ai/v1/chat/completions | grok-3-mini | ✓ | Not verified |

The model list can be changed in `AI_PROVIDERS` in `ai_client.js`.

Because the browser calls the APIs directly, each vendor must allow browser-originated
requests (CORS). Provider-specific handling is as follows.

- **Claude** — sends the `anthropic-dangerous-direct-browser-access: true` header
- **Gemini** — sends the key in the `x-goog-api-key` header instead of the URL `?key=`

If a connection fails, the chat area shows an error that includes the possibility of CORS.
Some browsers reject requests when the page is opened directly via `file://`, so open it through a local server.

---

## Security

- **API keys are stored in plain text in the browser's localStorage.**
  This is unavoidable without a server in between. They can be read by anyone who can use the same browser
  and by code running on this page (including installed MODs).
  Do not use this on a shared computer, and delete the keys from the settings screen when you are done.
- Keys are always masked on screen, and are replaced with `***` if they appear in an API error body
- Keys are not recorded in `mpAiLogs` either (stats are only character counts, counts, and durations)
- Generated code is **never executed immediately**. It always goes through the "Preview" or "Apply" action
- Code containing dangerous words (`fetch` / `XMLHttpRequest` / `localStorage` / `sessionStorage` /
  `document.cookie` / `eval(` / `new Function` / `importScripts` / `import(` /
  `WebSocket` / `indexedDB` / `navigator.sendBeacon`) triggers a warning before execution
- MOD installation restricts the ID to `^[a-z0-9_]{1,40}$` and allows only fixed file names
  (mod.json / main.js / style.css)
- Attached images must be image/* only, with a size limit
