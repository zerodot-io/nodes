# @zerodot/gitlab

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/gitlab/gitlab.svg" alt="GitLab logo" width="48" height="48">

Work with issues, merge requests, projects, and branches in GitLab. Create, get, list, and update issues and merge requests, add notes to them, get and list projects, and create, get, list, and delete branches. Connect with a personal, project, or group access token.

## Install

In zerodot, go to **System > Nodes** and install **GitLab**.

Manual: install `@zerodot/gitlab` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### GitLab (`gitlab.api`)

- **Issue**: create, get, list, update, create note
- **Merge Request**: create, get, list, update, create note
- **Project**: get, list
- **Branch**: create, get, list, delete

**Project ID.** Required for every issue, merge request, and branch operation, and for Project Get. Write the path as plain text, for example `group/project`, or use the numeric ID, for example `123`. You can also enter the encoded path, for example `group%2Fproject`. The node encodes a plain path once and does not encode an encoded path again.

**IID.** The internal number of an issue or merge request, as shown in GitLab. Required for get, update, and create note.

**Issue.** Create needs **Title**. **Description** and **Labels** are optional. Labels are comma-separated label names. Update changes any of **Title**, **Description**, **Labels**, and **State**. For **State**, `closed` closes the issue and `opened` reopens it. `close`, `reopen`, and `open` also work, in any letter case. `all` changes nothing. Any other value fails with an error. List can filter by **State** and **Labels**.

**Merge request.** Create needs **Source Branch**, **Target Branch**, and **Title**. **Description** and **Labels** are optional. Update changes **Title**, **Description**, **Labels**, and **State**. For **State**, `closed` closes the merge request and `opened` reopens it. `close`, `reopen`, and `open` also work, in any letter case. `all` changes nothing. Any other value fails with an error. List can filter by **State** and **Labels**.

**Create note.** Works on issues and merge requests. **Body** is required. The note is added as a comment.

**Project.** Get needs **Project ID**. List can filter by **Search** (a project name) and **Owned** (only projects that the token owner owns).

**Branch.** Create needs **Branch** (the new branch name) and **Ref** (a branch name or a commit SHA to start from). Get and delete need **Branch**. The branch name is encoded in the path, so a name with a `/` works. List has no filters.

**Delete.** Branch Delete removes the branch from the project for good. The node does not ask for confirmation.

**Pagination.** List operations use **Limit** (50 by default, 1 to 5000) unless **Return All** is on. With **Return All**, the node follows GitLab's `Link` header to the next page and collects up to 5000 items. Each page asks for up to 100 items. The node only follows links to the same host as the server.

**Output.** List operations return an array of the items that GitLab sent. Other operations return the object that GitLab sent. An answer without a body (for example, after a branch delete) returns `{ "success": true }`.

**Errors.** A GitLab error stops the run and shows the status code and the message from GitLab. If GitLab sends no text message, the error says `no message`. For a 403 or 404, the error adds a hint to check the project path or ID and the token. The token is never in the error text. Redirects are errors.

**Limits.** Each request waits up to `timeoutMs` (30000 milliseconds by default, up to 300000). The node does not retry a request. Binary data is not used.

## Credentials

- **GitLab access token** (`gitlab.token`): the access token and the server URL.
  - **Access Token** (`accessToken`): a personal, project, or group access token. This value is secret.
  - **Server** (`server`): the GitLab API base URL. The default is `https://gitlab.com/api/v4`. Use your own API URL for a self-hosted GitLab, for example `https://gitlab.example.com/api/v4`. This value is not secret.

The node does not check token scopes. The token must be allowed to use each operation that you run. The credential test calls `GET /user`, so the token must be able to read the current user.

1. In GitLab, create a personal, project, or group access token.
2. Copy the token. GitLab shows it only once.
3. In zerodot, create a **GitLab access token** credential. Paste the token into **Access Token**.
4. For GitLab.com, keep the default **Server**. For a self-hosted GitLab, enter its API base URL, ending in `/api/v4`.
5. Save the credential and run the test.

## License

AGPL-3.0-only
