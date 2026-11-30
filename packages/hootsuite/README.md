# @zerodot/hootsuite

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/hootsuite/hootsuite.svg" alt="Hootsuite logo" width="48" height="48">

Schedule and manage social media posts, upload media, and read profiles, teams, and members in Hootsuite. Use it to automate your social publishing.

## Install

In zerodot, go to **System > Nodes** and install **Hootsuite**.

Manual: install `@zerodot/hootsuite` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Hootsuite (`hootsuite.api`)

The node uses the Hootsuite REST API (`https://platform.hootsuite.com/v1`) and the SCIM 2.0 API (`/scim/v2`).

- **Me**: get the signed-in member, organizations, social profiles, ad accounts
- **Message**: schedule, get, get many, delete, approve, reject, get review history
- **Comment**: get, approve, reject
- **Media**: create upload URL, upload, get status
- **Social Profile**: get, get many, get teams
- **Member**: get, create, get organizations
- **Organization**: get members, remove member, get member permissions, teams, social profiles, and social profile permissions
- **Team**: get, get many, create, add member, get members, get member permissions, get social profiles
- **SCIM User**: create, get, get many, replace, update
- **SCIM Group**: create, get, get many, replace, update
- **SCIM Resource Type**: get many

### Schedule a message

Put the IDs of the social profiles in **Social Profile IDs**, with commas between. Set **Send Time** in ISO 8601 format, for example `2030-01-01T10:00:00Z`. If you leave it empty, Hootsuite sends the message now. A video must be at least 15 minutes in the future.

Hootsuite makes one message for each social profile. If some profiles fail, the output is `{ data, errors }`. If all profiles fail, the node stops with an error.

For Pinterest, use **Extended Info**. For targeting and privacy, use **Targeting** and **Privacy** (JSON).

### Upload media

The **Upload** operation reads binary data from the input (property `data`, or the name in **Binary Property**). It does the steps of the Hootsuite upload flow:

1. `POST /v1/media` with the size and the MIME type. Hootsuite gives an upload URL.
2. `PUT` the bytes to the upload URL. The node does not send your token to this URL.
3. `GET /v1/media/{mediaId}` until the state is `READY`.

The output is `{ id, state }`. Use the `id` in **Media IDs** of a message. To skip the status checks, turn off **Wait Until Ready**.

To attach a file to a message in one step, set **Binary Property** on **Schedule**. The node uploads the file, waits until it is ready, and adds it to the message.

Use **Create Upload URL** if you want to do the `PUT` yourself.

### Lists

**Message > Get Many** needs **Start Time** and **End Time**. The range can be 4 weeks at most. The node follows the cursor of Hootsuite. The SCIM lists use `startIndex` and `count`. A list has **Return All** and **Limit**. The most it returns is 5000 items.

## Credentials

- **Hootsuite OAuth2** (`hootsuite.oauth2`): `clientId`, `clientSecret`, and `scope` (default `offline`). The client secret and the tokens are secret.

You need a Hootsuite developer app to get the client ID and the client secret. Access to the API is for Hootsuite partners. Ask Hootsuite for access at https://developer.hootsuite.com/.

1. Make an app in the Hootsuite developer portal.
2. Add the redirect URL of your zerodot instance to the app.
3. Copy the client ID and the client secret into the credential in zerodot.
4. Connect the account. The credential uses the endpoints `https://platform.hootsuite.com/oauth2/auth` and `https://platform.hootsuite.com/oauth2/token`. The token request uses HTTP Basic authentication.

The scope `offline` gives a refresh token. Add `analytics:read` only if your app has access to analytics.

The credential does not support the `member_app` and `organization_app` grant types.

## License

AGPL-3.0-only
