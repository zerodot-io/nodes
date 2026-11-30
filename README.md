# zerodot-nodes

Official node packages for [zerodot](https://github.com/zerodot-io/zerodot). zerodot ships with the core nodes only. Install the rest when you need them.

## Usage

**Recommended:** in zerodot, go to **System > Nodes** and install the package.

Manual: install the package where the web app and the worker run, and list it:

```sh
ZERODOT_NODE_PACKAGES=@zerodot/redis
```

## Nodes

- [`ai-agent`](packages/ai-agent): an AI agent with ports for a chat model, memory, and tools, and the embeddings, text splitters, loader, reranker, and tool for vector stores
- [`ai`](packages/ai): text, images, audio, and embeddings from OpenAI, Anthropic, Gemini, Mistral, Groq, xAI, DeepSeek, OpenRouter, Ollama, Azure, Bedrock, Vertex, and compatible APIs
- [`apify`](packages/apify): run Actors and tasks, get runs, datasets, and records, fetch web pages, and run events
- [`beehiiv`](packages/beehiiv): subscribers, posts, segments, automations, and webhook events
- [`buffer`](packages/buffer): schedule and manage posts, ideas, tags, and channels in Buffer
- [`contentful`](packages/contentful): entries, assets, content types, and webhook events from the Delivery, Preview, and Management APIs
- [`dataforseo`](packages/dataforseo): SEO data from DataForSEO: SERP, keywords, backlinks, on-page audits, labs, business, app, merchant, content, and AI data
- [`discord`](packages/discord): bot messages, webhooks, and slash commands
- [`edit-image`](packages/edit-image): resize, crop, rotate, and convert images
- [`email`](packages/email): send email and react to new mail
- [`feedbackjar`](packages/feedbackjar): posts, comments, votes, and webhook triggers
- [`ghost`](packages/ghost): posts, pages, members, newsletters, content, and webhook events
- [`github`](packages/github): issues, repos, files, and webhook triggers
- [`gmail`](packages/gmail): send, read, and label emails in Gmail
- [`google-analytics`](packages/google-analytics): reports and user activity from Google Analytics
- [`google-calendar`](packages/google-calendar): events, availability, and new-event triggers
- [`google-drive`](packages/google-drive): find, upload, download, and share files
- [`google-sheets`](packages/google-sheets): read and write rows in spreadsheets
- [`higgsfield`](packages/higgsfield): AI image and video generation
- [`hootsuite`](packages/hootsuite): schedule posts, upload media, and manage teams in Hootsuite
- [`hubspot`](packages/hubspot): contacts, companies, deals, tickets, engagements, lists, and app webhook events
- [`linear`](packages/linear): issues, comments, projects, and webhook triggers
- [`mailcheap`](packages/mailcheap): newsletters, contacts, segments, automations, and images
- [`mailchimp`](packages/mailchimp): members, tags, groups, campaigns, and audience events
- [`mailgun`](packages/mailgun): send email and get delivery events
- [`mcp`](packages/mcp): call tools on an MCP server
- [`mem0`](packages/mem0): long-term memory and AI Agent memory/tools for Mem0
- [`mongodb`](packages/mongodb): documents in MongoDB
- [`mysql`](packages/mysql): queries and rows in MySQL
- [`nextcloud`](packages/nextcloud): files, folders, shares, trashbin, users, and groups in Nextcloud
- [`notion`](packages/notion): pages, databases, blocks, and search
- [`pdf`](packages/pdf): create, read, merge, split, and rotate PDF files
- [`plausible`](packages/plausible): stats, events, sites, goals, and guests in Plausible
- [`post-bridge`](packages/post-bridge): publish and schedule social media posts, upload media, and read results and analytics
- [`postgres`](packages/postgres): queries, rows, change triggers, AI Agent memory, and a pgvector vector store for Postgres
- [`posthog`](packages/posthog): events, persons, feature flags, insights, experiments, and surveys in PostHog
- [`postiz`](packages/postiz): schedule and publish social media posts, channels, media, analytics, and AI videos with Postiz
- [`redis`](packages/redis): keys, lists, messages, and AI Agent memory in Redis
- [`s3`](packages/s3): files and buckets in S3 and compatible storage
- [`shopify`](packages/shopify): orders, products, and store webhook events
- [`simple-analytics`](packages/simple-analytics): stats, events, raw data export, and websites in Simple Analytics
- [`slack`](packages/slack): messages, channels, files, and Slack events
- [`spreadsheet`](packages/spreadsheet): read and write CSV and XLSX files
- [`ssh`](packages/ssh): remote commands and file transfer over SSH, FTP, and SFTP
- [`strapi`](packages/strapi): entries, single types, media, users, auth, and webhook events
- [`stripe`](packages/stripe): customers, payments, subscriptions, and events
- [`supermemory`](packages/supermemory): long-term memory, profiles, and AI Agent memory/tools for Supermemory
- [`telegram`](packages/telegram): send messages and react to bot updates
- [`twilio`](packages/twilio): SMS, WhatsApp, calls, lookups, and message events
- [`umami`](packages/umami): website stats, events, sessions, reports, teams, and event sending (Cloud or self-hosted)
- [`whatsapp`](packages/whatsapp): send messages and templates, manage media, and WhatsApp events
- [`woocommerce`](packages/woocommerce): customers, orders, products, and store events
- [`wordpress`](packages/wordpress): posts, pages, users, terms, comments, media, plugins, and settings

## Create your own node

Start from the [create](https://github.com/zerodot-io/create) template:

1. Click **Use this template** on GitHub.
2. Rename `packages/example`, and set `name`, `description`, and `zerodot.label` in its `package.json`. The name must start with `zerodot-`, such as `zerodot-slack` or `@acme/zerodot-slack`.
   To list the package in this repository, also set `zerodot.categories`, such as `["email", "marketing"]`. The list of categories is in `scripts/build-catalog.mjs`.
3. Change the nodes in `src`. Start each node type with your own prefix, such as `acme.slack.send`.
4. Run `pnpm test`, then publish the package to npm.

The template explains the package contract and how to list the package in a registry. The packages in this repository are working examples of triggers, polling, webhooks, and binary data.

## Develop

```sh
pnpm install
pnpm run check-types && pnpm test && pnpm run build
```

## Verified community packages

`verified.json` lists versions of community packages that the zerodot team reviewed. zerodot reads it from this repository. A version in the list shows a "Verified" badge, and an instance with `ZERODOT_UNVERIFIED_NODES=false` installs only versions in the list.

```json
{
  "packages": [
    {
      "name": "@acme/zerodot-slack",
      "version": "1.2.0",
      "integrity": "sha512-...",
      "source": "https://github.com/acme/zerodot-slack/tree/v1.2.0"
    }
  ]
}
```

A version matches only when the name, the version, and the npm checksum (`integrity`) are all the same.

To ask for a review, open an issue with the package name, the version, the checksum from its `registry.json`, and the address of the source at that version. The reviewer:

1. Reads the source at that tag: what the nodes send, to which hosts, and what the dependencies are.
2. Builds the package from the source and checks that the files are the files on npm (`npm pack` of the version, then compare).
3. Checks that `integrity` is the one that npm has for the version (`npm view <name>@<version> dist.integrity`).
4. Adds the entry in a pull request.

Each new version needs a new review. A version that turns out to be bad is removed from the list.
