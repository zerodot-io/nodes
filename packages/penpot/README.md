# @zerodot/penpot

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/penpot/penpot.svg" alt="Penpot logo" width="48" height="48">

Read your Penpot profile, teams, projects, and files. Create, rename, and delete files. The node calls the Penpot RPC API of your Penpot instance. It works with the hosted Penpot and with a self-hosted instance. The node has no trigger.

## Install

In zerodot, go to **System > Nodes** and install **Penpot**.

Manual: install `@zerodot/penpot` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Penpot (`penpot.api`)

- **Profile**: get profile
- **Team**: list teams
- **Project**: list projects
- **File**: list project files, get file info, create file, rename file, delete file

**API.** The node calls `POST /api/rpc/command/<name>`. This is the internal RPC API of Penpot. It is not a stable public REST API, and it may change between Penpot versions. **Get file info** uses `get-file-info`. The node does not offer `get-file`, which can return very large answers.

**Required fields.**
- **Project**, list projects: **Team ID**.
- **File**, list project files: **Project ID**.
- **File**, get file info: **File ID**.
- **File**, create file: **Project ID** and **Name**.
- **File**, rename file: **File ID** and **Name**.
- **File**, delete file: **File ID**.

**Create file.** **Shared** creates the file as a shared library. The node sends the flag only when it is on.

**Output.** The node returns the JSON answer of Penpot. For a list operation, the answer is the list. If Penpot sends no body, the output is `{ "success": true }`.

**Pagination.** The node makes one request per run. It does not page.

**Destructive operations.** Delete file sends the delete command for the file ID. The node does not ask for a confirmation.

**Limits and retries.** Each call has a timeout (**timeoutMs**, 30000 by default, up to 300000). The node does not retry. For an error, the text shows the HTTP status and the Penpot message. For 400, 401, 403, 404, and 409, it also gives a short hint. The error text never includes the access token. A redirect from Penpot is an error.

## Credentials

- **Penpot API** (`penpot.api`).
  - **Base URL** (`baseUrl`): the address of your Penpot instance. The default is `https://design.penpot.app`. For a self-hosted instance, use its address. It must start with `http://` or `https://`. A trailing slash is removed.
  - **Access Token** (`accessToken`): a personal access token from Penpot. Secret.

  The node sends the token in an `Authorization: Token ...` header. The credential test calls the profile command. No scopes are used.

  Setup:
  1. In Penpot, create a personal access token for your account.
  2. Copy the token.
  3. In zerodot, open the Penpot API credential.
  4. Enter the base URL of your Penpot instance. Keep the default for the hosted service.
  5. Paste the token into **Access Token**.
  6. Run the credential test.

## License

AGPL-3.0-only
