# @zerodot/google-docs

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/google-docs/google-docs.svg" alt="Google Docs logo" width="48" height="48">

Create and edit Google Docs documents. Create a document, get a document with its content, insert text, replace all text, and run raw batch update requests. Connect with Google sign-in (OAuth2) or with a service account.

## Install

In zerodot, go to **System > Nodes** and install **Google Docs**.

Manual: install `@zerodot/google-docs` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Google Docs (`google_docs.api`)

- **Document**: create, get, insert text, replace all text, batch update

**Authentication.** Choose **OAuth2** or **Service Account**. The node shows only the credential type that matches.

**Document.** Enter the document URL or its ID. The node reads the ID from a URL that contains `/document/d/<id>`. A bare ID may contain letters, digits, `-`, and `_`. Any other value stops the run.

**Create.** **Title** is optional. The node creates an empty document, with the title if one is given. The output is the document that Google returns.

**Get.** Returns the document that Google returns. **Include Tabs Content** (off by default) adds the content of every tab. **Suggestions View Mode** sets how suggestions are shown. The default is **Default for Current Access**. The other modes are **Suggestions Inline**, **Preview Suggestions Accepted**, and **Preview Without Suggestions**.

**Insert Text.** **Text** is required. **Insert At** is **End of Segment** (the default) or **Index**. With **Index**, **Index** is required. It is a UTF-16 position of at least 1. Google Docs indexes count UTF-16 code units. **Segment ID** is optional. If it is empty, the text goes to the document body. **Tab ID** is optional. If it is empty, the node does not send a tab, so Google uses the first tab. The output is the response of Google's batch update call.

**Replace All Text.** **Search Text** is required. **Replace Text** may be empty, which removes each match. **Match Case** (off by default) matches only the same capitalization. The output is the batch update response. The count of changed matches is in `replies`, for example `replies[0].replaceAllText.occurrencesChanged`.

**Batch Update.** **Requests** is a list of raw Google Docs request objects, and it needs at least one item. The node sends the list as it is. The output is the batch update response.

**Changes.** Insert Text, Replace All Text, and Batch Update change the document. The node has no delete operation.

**Pagination.** The node makes one call per operation. It does not follow pages.

**Binary data.** Not used.

**Errors.** A Google error stops the run. The message shows the action, the status code, the Google status, and Google's text. For some status codes, the error adds a hint:

- 401: connect the credential again.
- 403: share the document with the account of the credential, and turn on the Google Docs API in the Google Cloud project.
- 404: check the document ID.
- 429: Google limits the requests per minute. Try again later.

The access token is never in the error text. Redirects are errors.

**Limits.** Each request waits up to `timeoutMs` (30000 milliseconds by default, up to 300000). The node does not retry a request.

## Credentials

- **Google Docs OAuth2** (`google_docs.oauth2`): a Google sign-in.
  - **Client ID** (`clientId`): the client ID of a Google Cloud OAuth client. This value is not secret.
  - **Client Secret** (`clientSecret`): the client secret of that OAuth client. This value is secret.
  - **Access Token** (`accessToken`) and **Refresh Token** (`refreshToken`): set by zerodot after sign-in. Both are secret. The server refreshes the access token.
  - **Expires At** (`expiresAt`), **Token Type** (`tokenType`), and **Granted Scope** (`grantedScope`): set by zerodot after sign-in.
  - Scope: `https://www.googleapis.com/auth/documents`. The sign-in asks for offline access and uses PKCE.
- **Google Docs service account** (`google_docs.service_account`): the JSON key of a service account.
  - **Service Account Key** (`serviceAccountKey`): the JSON key file, as text. It must have `client_email` and `private_key`. The key is secret.
  - The node signs a JWT with the key and asks Google for an access token with scope `https://www.googleapis.com/auth/documents`. The token is kept in memory and is fetched again 60 seconds before it ends.
  - To work with an existing document, share it with the email address of the service account (`client_email`).

The test of either credential gets an access token. Then it asks for a document that does not exist, with a timeout of 10 seconds. A 404 or 400 answer passes the test. Other errors, such as 401 or 403, fail it.

**Setup for OAuth2:**

1. In Google Cloud, open the project and turn on the Google Docs API.
2. Create an OAuth client in the project. Copy its client ID and client secret.
3. In zerodot, create a **Google Docs OAuth2** credential. Enter the client ID and the client secret.
4. Sign in with the Google account that can edit the documents. zerodot stores the tokens.
5. Run the credential test.

**Setup for a service account:**

1. In Google Cloud, open the project and turn on the Google Docs API.
2. Create a service account and a JSON key for it. Download the key file.
3. Open each document that the node will use and share it with the service account's email address (`client_email` in the key file).
4. In zerodot, create a **Google Docs service account** credential. Paste the full contents of the key file into **Service Account Key**.
5. Run the credential test.

## License

AGPL-3.0-only
