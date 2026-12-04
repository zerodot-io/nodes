# @zerodot/elasticsearch

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/elasticsearch/elasticsearch.svg" alt="Elasticsearch logo" width="48" height="48">

Index, search, and manage documents in Elasticsearch. Index, get, search, update, and delete documents, and create indexes. Connect with an API key or with a user name and password.

## Install

In zerodot, go to **System > Nodes** and install **Elasticsearch**.

Manual: install `@zerodot/elasticsearch` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Elasticsearch (`elasticsearch.api`)

- **Document**: Index Document, Get, Search, Update, Delete
- **Index**: Create

**Index.** Every operation needs **Index**, the index name. The name is sent in the URL, so special characters are encoded.

**Index Document.** Needs **Document**, a JSON object. Without **Document ID**, Elasticsearch creates an ID. With **Document ID**, the document is written to that ID. Elasticsearch replaces a document that already has the ID.

**Get.** Needs **Document ID**. **Source Includes** and **Source Excludes** are comma-separated field names. They are sent as `_source_includes` and `_source_excludes`. A missing document is not an error. The output is the Elasticsearch answer, with `found: false`.

**Search.** Needs **Query**, the full search body as JSON. Example:

```json
{ "query": { "match": { "message": "error" } } }
```

The node sends one search request and does not page through results. Set `from` and `size` in the JSON body to choose which hits are returned. **Source Includes** and **Source Excludes** work as in Get. The output is the Elasticsearch answer, with the hits.

**Update.** Needs **Document ID** and **Doc**, a JSON object with the fields to change. The node sends it as `{ "doc": ... }` to the update endpoint.

**Delete.** Needs **Document ID**. It removes the document. If the document does not exist, Elasticsearch answers 404 and the node fails with an error.

**Create (index).** Needs **Index**. **Mappings** and **Settings** are optional JSON objects. If both are empty, the node sends no body.

**Refresh.** For Index Document, Update, Delete, and Create, **Refresh** can be `True`, `False`, or `Wait for`. It is sent as the `refresh` parameter.

**JSON fields.** Document, Query, Doc, Mappings, and Settings must be valid JSON. If not, the run fails before the request is sent.

**Output.** The output is the JSON answer of Elasticsearch. If the answer has no body, the output is `{ "success": true }`.

**Errors.** An error includes the Elasticsearch error type and reason. For HTTP 400, 401, 403, 404, and 409, a short hint is added. Error messages never include the credentials. For Get, a 404 answer with `found: false` is returned as output, not as an error. For Delete, a 404 is an error.

**Limits and timeouts.** The node sends one request for each run and does not retry. **Timeout Ms** limits the request. The default is 30000 (30 seconds), and the maximum is 300000. A redirect is an error.

**Binary data.** The node does not use binary data.

**Triggers.** This package has no trigger.

## Credentials

### Elasticsearch (`elasticsearch.api`)

- **Base URL** (`baseUrl`): the URL of the cluster, for example `https://localhost:9200`. It must start with `http://` or `https://`. A trailing slash is removed. Not secret.
- **Authentication Type** (`authType`): `API Key` (default) or `Basic Auth`.
- **API Key** (`apiKey`): used with `API Key`. Sent as `Authorization: ApiKey <value>`. Secret.
- **Username** (`username`): used with `Basic Auth`. Not secret.
- **Password** (`password`): used with `Basic Auth`. Secret.

Secret fields: **API Key** and **Password**.

The code does not set scopes. The API key or the user must have the permissions for the operations that you use. An error with HTTP 403 means Elasticsearch denied the action, which can happen when a permission is missing.

Setup steps:

1. Get the URL of your Elasticsearch cluster. Enter it as **Base URL**.
2. For an API key, choose **API Key**. Create an API key in Elasticsearch and enter it as **API Key**.
3. For a user name and password, choose **Basic Auth**. Enter the **Username** and the **Password**.
4. Save. zerodot checks the credential with a `GET /` request.

## License

AGPL-3.0-only
