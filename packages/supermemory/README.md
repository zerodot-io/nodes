# @zerodot/supermemory

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/supermemory/supermemory.svg" alt="Supermemory logo" width="48" height="48">

Add documents and conversations, search memories and chunks, fetch user profiles, forget memories, keep persistent AI Agent memory, and expose Supermemory tools to an AI Agent via the [Supermemory](https://supermemory.ai) REST API (`/ns/{namespace}/...`).

## Install

In zerodot, go to **System > Nodes** and install **Supermemory**.

Manual: install `@zerodot/supermemory` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Supermemory (`supermemory.api`)

Step node with optional AI Agent tool supply modes:

- **Add Content**: ingest text, conversations, URLs, or documents (`taskType: "memory" | "superrag"`)
- **Search**: semantic or hybrid search across `memories`, `chunks`, or `hybrid`
- **Get Profile**: retrieve the synthesized `static`, `dynamic`, and bucketed profile for a namespace
- **List Resources**: paginate through `memories`, `documents`, or `chunks`
- **Forget Memories by ID / Forget Memories by Query**: soft-delete memories by ID list or semantic query (with `dryRun` support)
- **Search as Tool / Save Memory as Tool / Get Profile as Tool**: attach the node directly to an AI Agent's **Tools** port

### Supermemory Memory (`supermemory.memory`)

Supply node (`ai.memory`) for the AI Agent's **Memory** port:

- Loads the namespace's profile (plus semantic memory search when **Search Query** is set) before the agent run
- Saves the turn's user and assistant messages to Supermemory after the run
- Supports `loadAll` and `clear` in the Chat Memory Manager

## Credential

**Supermemory API** (`supermemory.api`):

- **API Key**: Bearer API key from your Supermemory console (secret)
- **Base URL**: optional (defaults to `https://api.supermemory.ai`)
- **Default Namespace**: optional fallback namespace when a node leaves **Namespace** empty

## License

AGPL-3.0-only
