# @zerodot/gitea

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/gitea/gitea.svg" alt="Gitea logo" width="48" height="48">

Create, get, and list issues and repositories on a Gitea instance. Connect with the API base URL of the instance and a personal access token.

## Install

In zerodot, go to **System > Nodes** and install **Gitea**.

Manual: install `@zerodot/gitea` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Gitea (`gitea.api`)

- **Issue**: create, get, list
- **Repository**: create, get, list

**Issue create.** Set **Owner** and **Repository**. Both are required. Set **Title**. It is required. **Body** is optional. The node sends it as the issue body. The issue is created with `POST /repos/{owner}/{repo}/issues`.

**Issue get.** Set **Owner**, **Repository**, and **Issue Index**. The issue index is the number of the issue in the repository. It must be at least 1.

**Issue list.** Set **Owner** and **Repository**. **State** filters the issues: **Open** (the default), **Closed**, or **All**. The node always sends `type=issues`, so pull requests are not in the list. **Page** and **Limit** set the page and its size. **Limit** is from 1 to 50. Both are not sent when empty. The node reads one page only.

**Repository create.** Set **Repository Name**. It is required. **Description** is optional. **Private** is off by default.

- With **Owner** empty, the node creates the repository in the account of the token, with `POST /user/repos`.
- With **Owner** set, the node creates the repository in that organization, with `POST /orgs/{owner}/repos`.

**Repository get.** Set **Owner** and **Repository**. Both are required.

**Repository list.** **Scope** selects the repositories:

- **Authenticated User** (the default): the repositories of the token owner, from `GET /user/repos`.
- **User**: the repositories of a user, from `GET /users/{owner}/repos`. **Owner** is required.
- **Organization**: the repositories of an organization, from `GET /orgs/{owner}/repos`. **Owner** is required.

**Page** and **Limit** apply to repository list as well. The node reads one page only.

**Output.** Each operation gives the JSON answer of Gitea as it is. An issue list and a repository list give an array. If the answer has no body, the output is `{ "success": true }`.

**Paging.** The node reads one page for each list. To read more, change **Page** and run the node again. The node has no option to read all pages.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** The node has no delete or update operation.

**Timeout and errors.** `timeoutMs` is the time for one call, in milliseconds. The default is 30000, and the range is 1 to 300000. Redirects are an error.

An error has the Gitea message and a short hint for the status code. The message does not include the access token. The node does not retry a failed call.

## Credentials

### Gitea API (`gitea.api`)

- **Base URL** (required): the Gitea API base URL, for example `https://gitea.example.com/api/v1`. The node adds the path of each endpoint to it. Include the `/api/v1` path. A trailing slash is removed. When Gitea answers with success but the body is not JSON, the run fails. That error, and a 404 error for a URL without `/api/v1`, tell you to check the Base URL.
- **Access Token** (secret, required): a Gitea personal access token.

The node sends the token in the `authorization` header, as `token <token>`. The credential test calls `GET /user`, with a timeout of 10 seconds.

Setup:

1. Sign in to your Gitea instance.
2. Create a personal access token for your account. Give it the access that your nodes need.
3. In zerodot, create a **Gitea API** credential.
4. Enter the **Base URL** of your instance, with `/api/v1` at the end.
5. Paste the token into **Access Token**.
6. Run the credential test.

## License

AGPL-3.0-only
