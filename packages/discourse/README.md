# @zerodot/discourse

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/discourse/discourse.svg" alt="Discourse logo" width="48" height="48">

Create and manage topics, posts, and users in Discourse. The node calls the Discourse REST API for one site. It can create and read topics, list the latest topics, reply to a topic, and read a user.

## Install

In zerodot, go to **System > Nodes** and install **Discourse**.

Manual: install `@zerodot/discourse` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Discourse (`discourse.api`)

- **Topic**: create, get, list latest
- **Post**: create
- **User**: get

**Topic create.** Needs **Title** and **Content**. Content is Markdown. **Category ID** and **Tags** are optional. Tags are comma-separated. The node sends the title, the content, the category, and the tags to `POST /posts.json`.

**Topic get.** Needs **Topic ID**, a whole number of 1 or more. The node calls `GET /t/{topicId}.json`.

**Topic list latest.** Calls `GET /latest.json`. The node sends no paging values. It returns the answer of the first page that Discourse gives.

**Post create.** Needs **Topic ID** and **Content**. Content is Markdown. The node sends the topic ID and the content to `POST /posts.json`. This is how a reply is made.

**User get.** Needs **Username**. The node calls `GET /u/{username}.json`. The username is URL-encoded.

**Output.** The output is the JSON answer of Discourse. If Discourse sends no body, the output is `{ "success": true }`. The node does not return binary data.

## Behavior notes

- **Required fields.** Each operation checks its required fields before it calls Discourse. A missing field fails the run.
- **Binary data.** The node has no binary input or output.
- **Errors.** An error names the action, the HTTP status, and Discourse's message. Discourse messages are read from the `errors` list, or from the `error`, `message`, or `error_type` fields. It adds a short hint for statuses 401, 403, 404, and 429. The API key never appears in an error.
- **Retries.** The node does not retry. A 429 status fails the run.
- **Redirects.** The node does not follow redirects.
- **Timeout.** Each run has a timeout of 30 seconds by default. The maximum is 300 seconds.

## Credentials

### Discourse API key (`discourse.apiKey`)

- **Base URL** (`baseUrl`): The URL of your Discourse site, for example `https://forum.example.com`. It must use `http` or `https`. A trailing slash is removed. Not secret.
- **API Key** (`apiKey`): The API key from **Admin > API > Keys**. Secret.
- **API Username** (`apiUsername`): The Discourse username that owns the API key, or `system`. Not secret.

The credential has no scope setting. The node sends the key in the `Api-Key` header and the username in the `Api-Username` header.

The credential test calls `GET /session/current.json`.

Setup:

1. In Discourse, go to **Admin > API > Keys**.
2. Create an API key. Note the username that the key is for.
3. In zerodot, create a **Discourse API key** credential.
4. Enter the base URL, the API key, and the API username. Save the credential.

## License

AGPL-3.0-only
