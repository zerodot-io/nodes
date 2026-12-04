# @zerodot/pinterest

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/pinterest/pinterest.svg" alt="Pinterest logo" width="48" height="48">

Create pins, manage boards, and read profile data on Pinterest. Use it to publish pins, list boards, and fetch account information. Connect with a Pinterest API v5 access token.

## Install

In zerodot, go to **System > Nodes** and install **Pinterest**.

Manual: install `@zerodot/pinterest` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Pinterest (`pinterest.api`)

- **Pin**: create, get, delete
- **Board**: list, get
- **User**: get current user

**Create a pin.** Set **Board ID** and **Image URL**. The image URL must be public. Pinterest fetches the image from this URL. The node sends it as a media source of type `image_url`. **Title**, **Description**, **Link**, and **Alt Text** are optional. Empty values are left out of the request.

**Get and delete a pin.** Set **Pin ID**.

**List boards.** **Page Size** sets the number of boards per page, from 1 to 250. The default is 25. To get the next page, set **Bookmark** to the `bookmark` value of the previous answer. The node does not follow pages by itself.

**Get a board.** Set **Board ID**.

**Get current user.** Returns the account of the access token.

**API.** The node calls the Pinterest API v5 at `https://api.pinterest.com/v5`. It makes one request per run and does not retry.

**Output.** The node returns the JSON answer of Pinterest on the `out` port. For an answer with no body, for example after a delete, the output is `{ "success": true }`.

**IDs.** IDs are put in the request path and are encoded. A slash in an ID does not change the path.

**Errors.** A failed call stops the run with the status and the message of Pinterest. For 401, 403, 404, and 429 the message also says what to check. The access token is never part of an error message.

**Timeout.** The `timeoutMs` field sets the time limit of one call in milliseconds. The default is 30000. The maximum is 300000.

## Credentials

- **Pinterest access token** (`pinterest.accessToken`): one field.
  - **Access Token** (`accessToken`, secret): a Pinterest API v5 OAuth 2.0 access token. The field is required.

zerodot tests the credential with a call to the user account endpoint of Pinterest.

Setup:

1. Create an app in the Pinterest Developer Portal.
2. Get a Pinterest API v5 OAuth 2.0 access token for the app and the account you want to use.
3. In zerodot, create a **Pinterest access token** credential and paste the token into **Access Token**.

The token must allow the actions you use. Pinterest returns 403 when it does not.

## License

AGPL-3.0-only
