# @zerodot/meilisearch

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/meilisearch/meilisearch.svg" alt="Meilisearch logo" width="48" height="48">

Search documents in a Meilisearch index, add, replace, update, get, and delete documents, create indexes, and get the status of tasks. Connect with the base URL of a Meilisearch server and an API key.

## Install

In zerodot, go to **System > Nodes** and install **Meilisearch**.

Manual: install `@zerodot/meilisearch` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Meilisearch (`meilisearch.api`)

- **Documents**: search, add or replace documents, add or update documents, get document, delete document
- **Indexes**: create index
- **Tasks**: get task

**Search.** Set **Index UID**. The other fields are optional:

- **Query** (`q`): the search text.
- **Limit** (`limit`): the maximum number of results. Must be 0 or more.
- **Offset** (`offset`): the number of results to skip. Must be 0 or more.
- **Filter** (`filter`): a filter expression, or an array of filter expressions. The node sends it as given. For example, `year > 2000`.
- **Sort** (`sort`): one sort attribute, or an array of them. For example, `["price:asc"]`.

The node sends these fields as the JSON body of a `POST` to `/indexes/{indexUid}/search`. Fields that are not set are not sent. Searches have no pagination in the node. Use **Limit** and **Offset** to read more results.

**Add or replace documents.** Set **Index UID** and **Documents**. **Documents** is a list of JSON objects. It must not be empty. **Primary Key** (`primaryKey`) is optional, and is sent as a query value. The node sends the documents with a `POST` request to `/indexes/{indexUid}/documents`.

**Add or update documents.** The same fields as **Add or replace documents**. The node sends the documents with a `PUT` request.

**Get document.** Set **Index UID** and **Document ID**. The ID can be a string or a whole number.

**Delete document.** Set **Index UID** and **Document ID**. The node sends a `DELETE` request for this document. It does not ask for confirmation.

**Create index.** Set **Index UID** (`uid`). **Primary Key** (`primaryKey`) is optional. The node sends them to `/indexes`.

**Get task.** Set **Task UID** (`taskUid`), a whole number. Use it to check the status of an asynchronous task.

**IDs in paths.** Index UIDs, document IDs, and task UIDs are encoded in the request path.

**Output.** Each operation returns one item on the `out` port with the JSON answer of Meilisearch. An answer with no body returns `{ "success": true }`.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** **Delete document** removes a document. **Add or replace documents** and **Add or update documents** can change documents that exist. The node does not ask for confirmation.

**Timeout.** `timeoutMs` sets the time limit of one call. The default is 30000. The allowed range is 1 to 300000.

**Errors.** When Meilisearch returns an error status, the run fails. The message has the status, the message from Meilisearch, and the error code. For 401, 403, and 404 the message adds a hint. A redirect is an error. The API key never appears in an error message.

**Limits.** The node makes one call for each run. It makes no retries.

## Credentials

### Meilisearch API (`meilisearch.api`)

- **Base URL** (`baseUrl`): the address of the Meilisearch server, for example `http://localhost:7700`. It must start with `http://` or `https://`. A trailing slash is removed. It is not secret. The default is `http://localhost:7700`.
- **API Key** (`apiKey`): the Meilisearch API key. It is secret.

The node sends the key as a Bearer token. The node calls `/version` to test the credential, with a timeout of 10 seconds. The node does not check the permissions of the key. If a call fails with 403, the key may lack access to that resource.

Setup:

1. Get an API key from your Meilisearch server. Use a key that can access the indexes and operations you need.
2. In zerodot, create a **Meilisearch API** credential.
3. Enter the address of the server in **Base URL**.
4. Paste the key into **API Key**.
5. Run the credential test.

## License

AGPL-3.0-only
