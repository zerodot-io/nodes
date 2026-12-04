# @zerodot/signoz

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/signoz/signoz.svg" alt="SigNoz logo" width="48" height="48">

Query dashboards, alert rules, and telemetry in SigNoz. List and get dashboards and alert rules, and run logs, metrics, or traces queries. Connect with a SigNoz API key and the base URL of your SigNoz instance.

## Install

In zerodot, go to **System > Nodes** and install **SigNoz**.

Manual: install `@zerodot/signoz` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### SigNoz (`signoz.api`)

- **Dashboard**: list, get
- **Alert Rule**: list, get
- **Query**: run

**Required fields.**
- Dashboard get needs **Dashboard ID**.
- Alert Rule get needs **Alert Rule ID**. The ID goes in the path, and the node encodes it.
- Query run needs **Start (ms)** and **End (ms)**, Unix timestamps in milliseconds. It also needs **Request Type** (`raw`, `time_series`, `scalar`, or `trace`) and **Composite Query**, a JSON object.

**Query run.** The node posts the request to SigNoz `query_range` (`/api/v5/query_range`). It sends the start, the end, the request type, and the composite query. **Schema Version** (for example `v1`) and **Variables** (a JSON object) are optional. The composite query holds the builder, formula, PromQL, or ClickHouse queries of SigNoz. For example, this builder query reads the metric `up`:

```json
{
  "queries": [
    {
      "type": "builder_query",
      "spec": {
        "name": "A",
        "signal": "metrics",
        "aggregations": [{ "metricName": "up" }]
      }
    }
  ]
}
```

**Endpoints.** Dashboard operations use `/api/v2/dashboards`. Alert rule list uses `/api/v3/rules`. Alert rule get uses `/api/v2/rules/{id}`.

**List.** Dashboard list and alert rule list send these optional fields to SigNoz: **Query** (a filter expression), **Limit** (1 to 200), and **Offset**. Empty values are left out. The node does not go through pages by itself. To read the next page, change **Offset**.

**Output.** The node gives the JSON answer of SigNoz as it is. If SigNoz sends no body, the output is `{ "success": true }`. If SigNoz sends a JSON array or another value that is not an object, the output is `{ "value": ... }`.

**Errors and limits.** When SigNoz returns an error, the node fails with the status code and the message of SigNoz. For 401, 403, 404, and 429 errors, the message adds a short hint. The API key is never part of an error message. The node does not follow redirects. The **Timeout** (`timeoutMs`) of a request is 30000 ms by default, and up to 300000 ms.

**Destructive operations.** The node has no operation that changes or deletes data. Query run sends a POST with the query in the body, to the `query_range` endpoint.

**Binary data.** The node does not read or write binary data.

## Credentials

- **SigNoz API key** (`signoz.apiKey`):
  - **Base URL** (`baseUrl`): the URL of your SigNoz instance, for example `https://example.signoz.cloud`. A trailing slash is removed.
  - **API Key** (`apiKey`): a SigNoz API key. This field is secret. The node sends it in the `SIGNOZ-API-KEY` header.

The code does not list the permissions that the key needs. A 403 error can mean that the key lacks a permission for the operation.

Setup steps:

1. In SigNoz, go to **Settings > Service Accounts** and create an API key.
2. In zerodot, create a **SigNoz API key** credential.
3. Set **Base URL** to the URL of your SigNoz instance.
4. Paste the key into **API Key**.
5. Save the credential. zerodot lists one dashboard to test it.

## License

AGPL-3.0-only
