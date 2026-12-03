# @zerodot/signoz

SigNoz node package for zerodot.

## Credential

Create a **SigNoz API key** credential with:

- **Base URL**: Your SigNoz instance URL, for example `https://example.signoz.cloud`
- **API Key**: An API key from **Settings > Service Accounts** in SigNoz

## Operations

- **Dashboard**: List, Get
- **Alert Rule**: List, Get
- **Query**: Run a `query_range` request for logs, metrics, or traces

## Notes

- Dashboard operations use SigNoz `/api/v2/dashboards` endpoints.
- Alert rule list uses `/api/v3/rules`, and alert rule get uses `/api/v2/rules/{id}`.
- Query Run posts to `/api/v5/query_range`. Provide `startMs`, `endMs`, `requestType`, and a `compositeQuery` object matching the SigNoz query schema.
