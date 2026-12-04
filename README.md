# zerodot-nodes

Official node packages for [zerodot](https://github.com/zerodot-io/zerodot). zerodot ships with the core nodes only. Install the rest when you need them.

## Usage

**Recommended:** in zerodot, go to **System > Nodes** and install the package.

Manual: install the package where the web app and the worker run, and list it:

```sh
ZERODOT_NODE_PACKAGES=@zerodot/redis
```

## Nodes

- <img src="packages/activecampaign/activecampaign.svg" alt="" width="16" height="16"> [`activecampaign`](packages/activecampaign): Manage contacts, deals, accounts, tags, and lists in ActiveCampaign
- <img src="packages/ai/ai.svg" alt="" width="16" height="16"> [`ai`](packages/ai): text, images, audio, and embeddings from OpenAI, Anthropic, Gemini, Mistral, Groq, xAI, DeepSeek, OpenRouter, Ollama, Azure, Bedrock, Vertex, and compatible APIs
- <img src="packages/ai-agent/ai-agent.svg" alt="" width="16" height="16"> [`ai-agent`](packages/ai-agent): an AI agent with ports for a chat model, memory, and tools, and the embeddings, text splitters, loader, reranker, and tool for vector stores
- <img src="packages/airtable/airtable.svg" alt="" width="16" height="16"> [`airtable`](packages/airtable): Create and manage records in Airtable bases
- <img src="packages/apify/apify.svg" alt="" width="16" height="16"> [`apify`](packages/apify): run Actors and tasks, get runs, datasets, and records, fetch web pages, and run events
- <img src="packages/asana/asana.svg" alt="" width="16" height="16"> [`asana`](packages/asana): Create and manage tasks and projects in Asana
- <img src="packages/baserow/baserow.svg" alt="" width="16" height="16"> [`baserow`](packages/baserow): Manage rows and tables in Baserow
- <img src="packages/beehiiv/beehiiv.svg" alt="" width="16" height="16"> [`beehiiv`](packages/beehiiv): subscribers, posts, segments, automations, and webhook events
- <img src="packages/bitly/bitly.svg" alt="" width="16" height="16"> [`bitly`](packages/bitly): Create, manage, and measure Bitly short links
- <img src="packages/bitwarden/bitwarden.svg" alt="" width="16" height="16"> [`bitwarden`](packages/bitwarden): Collections, members, groups, and events in Bitwarden
- <img src="packages/bluesky/bluesky.svg" alt="" width="16" height="16"> [`bluesky`](packages/bluesky): posts, profiles, search, and timelines on Bluesky
- <img src="packages/brevo/brevo.svg" alt="" width="16" height="16"> [`brevo`](packages/brevo): Manage contacts and send transactional emails in Brevo
- <img src="packages/buffer/buffer.svg" alt="" width="16" height="16"> [`buffer`](packages/buffer): schedule and manage posts, ideas, tags, and channels in Buffer
- <img src="packages/clickhouse/clickhouse.svg" alt="" width="16" height="16"> [`clickhouse`](packages/clickhouse): Run queries and explore databases and tables in ClickHouse
- <img src="packages/clickup/clickup.svg" alt="" width="16" height="16"> [`clickup`](packages/clickup): Tasks, lists, folders, and spaces in ClickUp
- <img src="packages/cloudflare/cloudflare.svg" alt="" width="16" height="16"> [`cloudflare`](packages/cloudflare): zones and DNS records in Cloudflare
- <img src="packages/cloudinary/cloudinary.svg" alt="" width="16" height="16"> [`cloudinary`](packages/cloudinary): Upload and manage assets in Cloudinary
- <img src="packages/contentful/contentful.svg" alt="" width="16" height="16"> [`contentful`](packages/contentful): entries, assets, content types, and webhook events from the Delivery, Preview, and Management APIs
- <img src="packages/convertkit/convertkit.svg" alt="" width="16" height="16"> [`convertkit`](packages/convertkit): Manage subscribers, tags, forms, and broadcasts in Kit
- <img src="packages/convex/convex.svg" alt="" width="16" height="16"> [`convex`](packages/convex): Run Convex functions
- <img src="packages/crisp/crisp.svg" alt="" width="16" height="16"> [`crisp`](packages/crisp): Manage conversations, messages, and people in Crisp
- <img src="packages/dataforseo/dataforseo.svg" alt="" width="16" height="16"> [`dataforseo`](packages/dataforseo): SEO data from DataForSEO: SERP, keywords, backlinks, on-page audits, labs, business, app, merchant, content, and AI data
- <img src="packages/discord/discord.svg" alt="" width="16" height="16"> [`discord`](packages/discord): bot messages, webhooks, and slash commands
- <img src="packages/discourse/discourse.svg" alt="" width="16" height="16"> [`discourse`](packages/discourse): Topics, posts, and users in Discourse
- <img src="packages/drip/drip.svg" alt="" width="16" height="16"> [`drip`](packages/drip): Manage subscribers, tags, events, campaigns, and workflows in Drip
- <img src="packages/dropbox/dropbox.svg" alt="" width="16" height="16"> [`dropbox`](packages/dropbox): Manage files and folders in Dropbox
- <img src="packages/duckdb/duckdb.svg" alt="" width="16" height="16"> [`duckdb`](packages/duckdb): Queries and rows in DuckDB
- [`edit-image`](packages/edit-image): resize, crop, rotate, and convert images
- <img src="packages/elasticsearch/elasticsearch.svg" alt="" width="16" height="16"> [`elasticsearch`](packages/elasticsearch): Index and search documents in Elasticsearch
- <img src="packages/elevenlabs/elevenlabs.svg" alt="" width="16" height="16"> [`elevenlabs`](packages/elevenlabs): Generate speech and manage voices in ElevenLabs
- [`email`](packages/email): send email and react to new mail
- <img src="packages/feedbackjar/feedbackjar.svg" alt="" width="16" height="16"> [`feedbackjar`](packages/feedbackjar): posts, comments, votes, and webhook triggers
- <img src="packages/firecrawl/firecrawl.svg" alt="" width="16" height="16"> [`firecrawl`](packages/firecrawl): Scrape, crawl, map, and search the web with Firecrawl
- <img src="packages/freshdesk/freshdesk.svg" alt="" width="16" height="16"> [`freshdesk`](packages/freshdesk): Manage tickets, contacts, and companies in Freshdesk
- <img src="packages/ghost/ghost.svg" alt="" width="16" height="16"> [`ghost`](packages/ghost): posts, pages, members, newsletters, content, and webhook events
- <img src="packages/gitea/gitea.svg" alt="" width="16" height="16"> [`gitea`](packages/gitea): Issues and repositories in Gitea
- <img src="packages/github/github.svg" alt="" width="16" height="16"> [`github`](packages/github): issues, repos, files, and webhook triggers
- <img src="packages/gitlab/gitlab.svg" alt="" width="16" height="16"> [`gitlab`](packages/gitlab): issues, merge requests, projects, and branches in GitLab
- <img src="packages/gmail/gmail.svg" alt="" width="16" height="16"> [`gmail`](packages/gmail): send, read, and label emails in Gmail
- <img src="packages/google-analytics/google-analytics.svg" alt="" width="16" height="16"> [`google-analytics`](packages/google-analytics): reports and user activity from Google Analytics
- <img src="packages/google-calendar/google-calendar.svg" alt="" width="16" height="16"> [`google-calendar`](packages/google-calendar): events, availability, and new-event triggers
- <img src="packages/google-docs/google-docs.svg" alt="" width="16" height="16"> [`google-docs`](packages/google-docs): Create and edit Google Docs documents
- <img src="packages/google-drive/google-drive.svg" alt="" width="16" height="16"> [`google-drive`](packages/google-drive): find, upload, download, and share files
- <img src="packages/google-sheets/google-sheets.svg" alt="" width="16" height="16"> [`google-sheets`](packages/google-sheets): read and write rows in spreadsheets
- <img src="packages/gotify/gotify.svg" alt="" width="16" height="16"> [`gotify`](packages/gotify): Messages, applications, and clients in Gotify
- <img src="packages/grafana/grafana.svg" alt="" width="16" height="16"> [`grafana`](packages/grafana): Manage dashboards, folders, datasources, and annotations in Grafana
- <img src="packages/graphql/graphql.svg" alt="" width="16" height="16"> [`graphql`](packages/graphql): Execute queries and mutations against GraphQL endpoints
- <img src="packages/gupshup/gupshup.svg" alt="" width="16" height="16"> [`gupshup`](packages/gupshup): Send WhatsApp messages and manage templates in Gupshup
- <img src="packages/higgsfield/higgsfield.svg" alt="" width="16" height="16"> [`higgsfield`](packages/higgsfield): AI image and video generation
- <img src="packages/home-assistant/home-assistant.svg" alt="" width="16" height="16"> [`home-assistant`](packages/home-assistant): States, services, events, and templates in Home Assistant
- <img src="packages/hootsuite/hootsuite.svg" alt="" width="16" height="16"> [`hootsuite`](packages/hootsuite): schedule posts, upload media, and manage teams in Hootsuite
- <img src="packages/hubspot/hubspot.svg" alt="" width="16" height="16"> [`hubspot`](packages/hubspot): contacts, companies, deals, tickets, engagements, lists, and app webhook events
- <img src="packages/immich/immich.svg" alt="" width="16" height="16"> [`immich`](packages/immich): Assets, albums, and users in Immich
- <img src="packages/intercom/intercom.svg" alt="" width="16" height="16"> [`intercom`](packages/intercom): Manage contacts, conversations, and notes in Intercom
- <img src="packages/jira/jira.svg" alt="" width="16" height="16"> [`jira`](packages/jira): Manage issues and projects in Jira Cloud
- <img src="packages/karakeep/karakeep.svg" alt="" width="16" height="16"> [`karakeep`](packages/karakeep): Save and organize bookmarks in Karakeep
- <img src="packages/klaviyo/klaviyo.svg" alt="" width="16" height="16"> [`klaviyo`](packages/klaviyo): Manage profiles, lists, events, and campaigns in Klaviyo
- <img src="packages/linear/linear.svg" alt="" width="16" height="16"> [`linear`](packages/linear): issues, comments, projects, and webhook triggers
- <img src="packages/linkedin/linkedin.svg" alt="" width="16" height="16"> [`linkedin`](packages/linkedin): Posts and profile on LinkedIn
- <img src="packages/mailcheap/mailcheap.svg" alt="" width="16" height="16"> [`mailcheap`](packages/mailcheap): newsletters, contacts, segments, automations, and images
- <img src="packages/mailchimp/mailchimp.svg" alt="" width="16" height="16"> [`mailchimp`](packages/mailchimp): members, tags, groups, campaigns, and audience events
- <img src="packages/mailgun/mailgun.svg" alt="" width="16" height="16"> [`mailgun`](packages/mailgun): send email and get delivery events
- <img src="packages/mastodon/mastodon.svg" alt="" width="16" height="16"> [`mastodon`](packages/mastodon): posts, timelines, search, and interactions on Mastodon
- <img src="packages/matrix/matrix.svg" alt="" width="16" height="16"> [`matrix`](packages/matrix): Messages and rooms in Matrix
- <img src="packages/mautic/mautic.svg" alt="" width="16" height="16"> [`mautic`](packages/mautic): Manage contacts, companies, campaigns, emails, and segments in Mautic
- <img src="packages/mcp/mcp.svg" alt="" width="16" height="16"> [`mcp`](packages/mcp): call tools on an MCP server
- <img src="packages/medium/medium.svg" alt="" width="16" height="16"> [`medium`](packages/medium): Profile, publications, and posts on Medium
- <img src="packages/meilisearch/meilisearch.svg" alt="" width="16" height="16"> [`meilisearch`](packages/meilisearch): Search and manage documents in Meilisearch
- <img src="packages/mem0/mem0.svg" alt="" width="16" height="16"> [`mem0`](packages/mem0): long-term memory and AI Agent memory/tools for Mem0
- <img src="packages/meta/meta.svg" alt="" width="16" height="16"> [`meta`](packages/meta): publish to Instagram, Facebook Pages, and Threads
- <img src="packages/microsoft-excel/microsoft-excel.svg" alt="" width="16" height="16"> [`microsoft-excel`](packages/microsoft-excel): Read and write Excel workbooks via Microsoft Graph
- <img src="packages/microsoft-outlook/microsoft-outlook.svg" alt="" width="16" height="16"> [`microsoft-outlook`](packages/microsoft-outlook): Send and manage Outlook mail via Microsoft Graph
- <img src="packages/microsoft-teams/microsoft-teams.svg" alt="" width="16" height="16"> [`microsoft-teams`](packages/microsoft-teams): Send and read Teams messages via Microsoft Graph
- <img src="packages/mongodb/mongodb.svg" alt="" width="16" height="16"> [`mongodb`](packages/mongodb): documents in MongoDB
- <img src="packages/mqtt/mqtt.svg" alt="" width="16" height="16"> [`mqtt`](packages/mqtt): Publish and subscribe to MQTT topics
- <img src="packages/mssql/mssql.svg" alt="" width="16" height="16"> [`mssql`](packages/mssql): Queries on Microsoft SQL Server
- <img src="packages/mysql/mysql.svg" alt="" width="16" height="16"> [`mysql`](packages/mysql): queries and rows in MySQL
- <img src="packages/nextcloud/nextcloud.svg" alt="" width="16" height="16"> [`nextcloud`](packages/nextcloud): files, folders, shares, trashbin, users, and groups in Nextcloud
- <img src="packages/notion/notion.svg" alt="" width="16" height="16"> [`notion`](packages/notion): pages, databases, blocks, and search
- <img src="packages/ntfy/ntfy.svg" alt="" width="16" height="16"> [`ntfy`](packages/ntfy): Publish and read notifications in ntfy topics
- <img src="packages/onedrive/onedrive.svg" alt="" width="16" height="16"> [`onedrive`](packages/onedrive): Manage files and folders in OneDrive
- <img src="packages/openweather/openweather.svg" alt="" width="16" height="16"> [`openweather`](packages/openweather): current weather, forecasts, and geocoding
- <img src="packages/paypal/paypal.svg" alt="" width="16" height="16"> [`paypal`](packages/paypal): Create orders, invoices, and payouts in PayPal
- <img src="packages/pdf/pdf.svg" alt="" width="16" height="16"> [`pdf`](packages/pdf): create, read, merge, split, and rotate PDF files
- <img src="packages/penpot/penpot.svg" alt="" width="16" height="16"> [`penpot`](packages/penpot): Manage teams, projects, and files in Penpot
- <img src="packages/pihole/pihole.svg" alt="" width="16" height="16"> [`pihole`](packages/pihole): Stats, blocking, and recent queries in Pi-hole
- <img src="packages/pinterest/pinterest.svg" alt="" width="16" height="16"> [`pinterest`](packages/pinterest): Pins, boards, and profile on Pinterest
- <img src="packages/pipedrive/pipedrive.svg" alt="" width="16" height="16"> [`pipedrive`](packages/pipedrive): Manage deals and contacts in Pipedrive
- <img src="packages/plane/plane.svg" alt="" width="16" height="16"> [`plane`](packages/plane): Projects and work items in Plane
- <img src="packages/plausible/plausible.svg" alt="" width="16" height="16"> [`plausible`](packages/plausible): stats, events, sites, goals, and guests in Plausible
- <img src="packages/post-bridge/post-bridge.svg" alt="" width="16" height="16"> [`post-bridge`](packages/post-bridge): publish and schedule social media posts, upload media, and read results and analytics
- <img src="packages/postgres/postgresql.svg" alt="" width="16" height="16"> [`postgres`](packages/postgres): queries, rows, change triggers, AI Agent memory, and a pgvector vector store for Postgres
- <img src="packages/posthog/posthog.svg" alt="" width="16" height="16"> [`posthog`](packages/posthog): events, persons, feature flags, insights, experiments, and surveys in PostHog
- <img src="packages/postiz/postiz.svg" alt="" width="16" height="16"> [`postiz`](packages/postiz): schedule and publish social media posts, channels, media, analytics, and AI videos with Postiz
- <img src="packages/pushover/pushover.svg" alt="" width="16" height="16"> [`pushover`](packages/pushover): Send push notifications with Pushover
- <img src="packages/razorpay/razorpay.svg" alt="" width="16" height="16"> [`razorpay`](packages/razorpay): Manage payments and invoices in Razorpay
- <img src="packages/reddit/reddit.svg" alt="" width="16" height="16"> [`reddit`](packages/reddit): Posts, search, subreddits, and profiles on Reddit
- <img src="packages/redis/redis.svg" alt="" width="16" height="16"> [`redis`](packages/redis): keys, lists, messages, and AI Agent memory in Redis
- <img src="packages/s3/amazon-s3.svg" alt="" width="16" height="16"> [`s3`](packages/s3): files and buckets in S3 and compatible storage
- <img src="packages/salesforce/salesforce.svg" alt="" width="16" height="16"> [`salesforce`](packages/salesforce): Create and manage records in Salesforce
- <img src="packages/sendgrid/sendgrid.svg" alt="" width="16" height="16"> [`sendgrid`](packages/sendgrid): Send email and manage SendGrid marketing resources
- <img src="packages/sendy/sendy.svg" alt="" width="16" height="16"> [`sendy`](packages/sendy): Subscribers and campaigns in Sendy
- <img src="packages/sentry/sentry.svg" alt="" width="16" height="16"> [`sentry`](packages/sentry): issues, projects, and organizations in Sentry
- <img src="packages/shopify/shopify.svg" alt="" width="16" height="16"> [`shopify`](packages/shopify): orders, products, and store webhook events
- <img src="packages/signoz/signoz.svg" alt="" width="16" height="16"> [`signoz`](packages/signoz): Dashboards, alert rules, and telemetry queries in SigNoz
- <img src="packages/simple-analytics/simple-analytics.svg" alt="" width="16" height="16"> [`simple-analytics`](packages/simple-analytics): stats, events, raw data export, and websites in Simple Analytics
- <img src="packages/slack/slack.svg" alt="" width="16" height="16"> [`slack`](packages/slack): messages, channels, files, and Slack events
- <img src="packages/spotify/spotify.svg" alt="" width="16" height="16"> [`spotify`](packages/spotify): Tracks, artists, albums, playlists, and search on Spotify
- <img src="packages/spreadsheet/spreadsheet.svg" alt="" width="16" height="16"> [`spreadsheet`](packages/spreadsheet): read and write CSV and XLSX files
- <img src="packages/sql/sql.svg" alt="" width="16" height="16"> [`sql`](packages/sql): Run parameterized SQL queries on Postgres or MySQL
- [`ssh`](packages/ssh): remote commands and file transfer over SSH, FTP, and SFTP
- <img src="packages/strapi/strapi.svg" alt="" width="16" height="16"> [`strapi`](packages/strapi): entries, single types, media, users, auth, and webhook events
- <img src="packages/strava/strava.svg" alt="" width="16" height="16"> [`strava`](packages/strava): Activities, athletes, and clubs on Strava
- <img src="packages/stripe/stripe.svg" alt="" width="16" height="16"> [`stripe`](packages/stripe): customers, payments, subscriptions, and events
- <img src="packages/substack/substack.svg" alt="" width="16" height="16"> [`substack`](packages/substack): Read publication metadata and posts from Substack
- <img src="packages/supabase/supabase.svg" alt="" width="16" height="16"> [`supabase`](packages/supabase): query and manage rows in Supabase tables
- <img src="packages/supermemory/supermemory.svg" alt="" width="16" height="16"> [`supermemory`](packages/supermemory): long-term memory, profiles, and AI Agent memory/tools for Supermemory
- <img src="packages/syncthing/syncthing.svg" alt="" width="16" height="16"> [`syncthing`](packages/syncthing): System status, folders, devices, and rescans in Syncthing
- <img src="packages/tailscale/tailscale.svg" alt="" width="16" height="16"> [`tailscale`](packages/tailscale): Devices and DNS settings in Tailscale
- <img src="packages/technitium-dns/technitium-dns.svg" alt="" width="16" height="16"> [`technitium-dns`](packages/technitium-dns): Zones and DNS records in Technitium DNS Server
- <img src="packages/telegram/telegram.svg" alt="" width="16" height="16"> [`telegram`](packages/telegram): send messages and react to bot updates
- <img src="packages/todoist/todoist.svg" alt="" width="16" height="16"> [`todoist`](packages/todoist): Manage tasks and projects in Todoist
- <img src="packages/trello/trello.svg" alt="" width="16" height="16"> [`trello`](packages/trello): Cards, lists, and boards in Trello
- <img src="packages/twilio/twilio.svg" alt="" width="16" height="16"> [`twilio`](packages/twilio): SMS, WhatsApp, calls, lookups, and message events
- <img src="packages/umami/umami.svg" alt="" width="16" height="16"> [`umami`](packages/umami): website stats, events, sessions, reports, teams, and event sending (Cloud or self-hosted)
- <img src="packages/uptime-kuma/uptime-kuma.svg" alt="" width="16" height="16"> [`uptime-kuma`](packages/uptime-kuma): Public status pages and Push monitor heartbeats in Uptime Kuma
- <img src="packages/whatsapp/whatsapp.svg" alt="" width="16" height="16"> [`whatsapp`](packages/whatsapp): send messages and templates, manage media, and WhatsApp events
- <img src="packages/woocommerce/woocommerce.svg" alt="" width="16" height="16"> [`woocommerce`](packages/woocommerce): customers, orders, products, and store events
- <img src="packages/wordpress/wordpress.svg" alt="" width="16" height="16"> [`wordpress`](packages/wordpress): posts, pages, users, terms, comments, media, plugins, and settings
- <img src="packages/x/x.svg" alt="" width="16" height="16"> [`x`](packages/x): posts, search, users, and timelines on X
- <img src="packages/yourls/yourls.svg" alt="" width="16" height="16"> [`yourls`](packages/yourls): Shorten URLs and read statistics in YOURLS
- <img src="packages/youtube/youtube.svg" alt="" width="16" height="16"> [`youtube`](packages/youtube): Videos, channels, search, and playlists on YouTube
- <img src="packages/zendesk/zendesk.svg" alt="" width="16" height="16"> [`zendesk`](packages/zendesk): Manage tickets, users, and organizations in Zendesk
- <img src="packages/zoho-crm/zoho-crm.svg" alt="" width="16" height="16"> [`zoho-crm`](packages/zoho-crm): Manage leads, contacts, accounts, and deals in Zoho CRM

## Create your own node

Start from the [create](https://github.com/zerodot-io/create) template:

1. Click **Use this template** on GitHub.
2. Rename `packages/example`, and set `name`, `description`, and `zerodot.label` in its `package.json`. The name must start with `zerodot-`, such as `zerodot-slack` or `@acme/zerodot-slack`.
   To list the package in this repository, also set `zerodot.categories`, such as `["email", "marketing"]`. The list of categories is in `scripts/build-catalog.mjs`. Add the same categories to `keywords`, after `zerodot-node-package`.
3. Change the nodes in `src`. Start each node type with your own prefix, such as `acme.slack.send`.
4. Run `pnpm test`, then publish the package to npm.

The template explains the package contract and how to list the package in a registry. The packages in this repository are working examples of triggers, polling, webhooks, and binary data.

## Develop

```sh
pnpm install
pnpm run check-types && pnpm test && pnpm run build
pnpm run check-labels
```

A label (`title`, `labels`, or the label of a node or an action) must be words, such as "Hello Label". `check-labels` fails on a code name, such as `helloLabel` or `hello_label`. If a service writes a name in that form, add it to the list in `scripts/check-labels.mjs`.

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
