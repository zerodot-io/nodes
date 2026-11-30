# @zerodot/mem0

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/mem0/mem0.svg" alt="Mem0 logo" width="48" height="48">

Add, search, list, update, and delete long-term memories with [Mem0](https://mem0.ai), keep persistent AI Agent memory, and expose Mem0 search/save tools to an AI Agent. Supports both Mem0 Cloud and self-hosted OSS servers.

## Install

In zerodot, go to **System > Nodes** and install **Mem0**.

Manual: install `@zerodot/mem0` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Mem0 (`mem0.api`)

Step node with optional AI Agent tool supply modes:

- **Add Memories**: extract and store facts from plain text or a JSON array of `{ role, content }` messages
- **Search Memories**: natural-language search across stored memories
- **Get All Memories**: paginated list of memories for a scope
- **Get Memory / Update Memory / Delete Memory / Get Memory History**: manage individual memories by ID
- **Delete All Memories**: clear all memories matching the scope (`userId`, `agentId`, `runId`, `appId`)
- **Search Memories as Tool / Save Memory as Tool**: attach the node directly to an AI Agent's **Tools** port

### Mem0 Memory (`mem0.memory`)

Supply node (`ai.memory`) for the AI Agent's **Memory** port:

- Loads stored memories before the agent run (via semantic search when **Search Query** is set, or paginated list when empty)
- Saves the turn's user and assistant messages to Mem0 after the run
- Supports `loadAll` and `clear` in the Chat Memory Manager

## Credential

**Mem0 API** (`mem0.api`):

- **Deployment**: `Mem0 Cloud` (uses `https://api.mem0.ai`, `/v3/memories/...` + `/v1/memories/...`, and `Authorization: Token <apiKey>`) or `Self-Hosted (OSS)` (uses your `baseUrl`, `/memories` + `/search`, and optional `X-API-Key`)
- **API Key**: secret key (required for Cloud; optional for self-hosted servers without auth)
- **Organization ID / Project ID**: optional scoping for Mem0 Cloud

## License

AGPL-3.0-only
