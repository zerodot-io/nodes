# @zerodot/dataforseo

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/dataforseo/dataforseo.svg" alt="DataForSEO logo" width="48" height="48">

Use the DataForSEO API for SERP results, keyword data, backlinks, on-page audits, domain analytics, business data, app data, merchant data, content analysis, content generation, and AI optimization. Use it for SEO research and reports.

## Install

In zerodot, go to **System > Nodes** and install **DataForSEO**.

Manual: install `@zerodot/dataforseo` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

The package has 13 nodes. All nodes use the same credential. Each node has **Resource** (when it has more than one) and **Operation**. A node lists only the fields of its operation.

| Node                              | Type                           | Resources                                                                                                            |
| --------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| DataForSEO                        | `dataforseo.api`               | Backlink, SERP, Business Data, On Page, Keywords Data, Labs, AI Optimization (a short list of the common operations) |
| DataForSEO SERP API               | `dataforseo.serp`              | Google, Bing, Yahoo, Baidu, Naver, Seznam, YouTube                                                                   |
| DataForSEO Keywords Data API      | `dataforseo.keywords`          | Google Ads, Bing Ads Data, Google Trends, DataForSEO Trends, Clickstream Data                                        |
| DataForSEO Labs API               | `dataforseo.labs`              | Google, Bing, Amazon, Google Play, App Store                                                                         |
| DataForSEO Backlinks API          | `dataforseo.backlinks`         | no resource: 20 operations                                                                                           |
| DataForSEO OnPage API             | `dataforseo.onPage`            | no resource: 18 operations                                                                                           |
| DataForSEO Domain Analytics API   | `dataforseo.domainAnalytics`   | Technology, Whois                                                                                                    |
| DataForSEO Business Data API      | `dataforseo.businessData`      | Business Listing, Google, Trustpilot, Tripadvisor, Social Media                                                      |
| DataForSEO App Data API           | `dataforseo.appData`           | Google, Apple                                                                                                        |
| DataForSEO Merchant API           | `dataforseo.merchant`          | Google Shopping, Amazon                                                                                              |
| DataForSEO Content Analysis API   | `dataforseo.contentAnalysis`   | no resource: 6 operations                                                                                            |
| DataForSEO Content Generation API | `dataforseo.contentGeneration` | no resource: 7 operations                                                                                            |
| DataForSEO AI Optimization API    | `dataforseo.aiOptimization`    | Keyword Data, ChatGPT, Claude, Gemini, Perplexity, LLM Mentions                                                      |

The fields, defaults, and options follow the DataForSEO API. See the [DataForSEO docs](https://docs.dataforseo.com/v3/) for what each field does.

### How a request works

- **Live** operations send one call and return the answer.
- **Task** operations (the ones without "live" in the name) post a task. When DataForSEO answers that the task is created, the node asks for the result every 2 seconds, up to 150 times, until the task is ready. It returns the last answer.
- **OnPage** operations first post a crawl task with the crawl fields (target, crawl limits, browser, and checks), then ask for the pages, links, or other data of that task.
- The node returns the full DataForSEO answer (`version`, `status_code`, `tasks`, and so on). A task with an error has its own `status_code` in `tasks`. The node fails only on an HTTP error, such as 401 for a bad login or 402 for a low balance.
- A request sends only the fields that have a value. A field that you leave empty is not sent. A switch that is off is sent as `false`, where DataForSEO takes it.

### Lists and filters

- A list of values (keywords, targets, categories) is a list of items. Some operations also have a **JSON** mode (**Input Mode**) for a long list: a JSON array as text.
- **Filters** are JSON text, for example `[["keyword_data.keyword_info.search_volume", ">", 100]]`. Text that is not JSON fails the node with "Invalid Filters value".
- **Sort** rules are `field,direction` pairs. You can set at most three.

## Credential

**DataForSEO API** (`dataforseo.api`): `login` and `password` from **API Access** in the DataForSEO dashboard (HTTP Basic). The password is secret. It is the API password, not the password of your account. The **Test** button calls `GET /appendix/user_data`.

## License

AGPL-3.0-only
