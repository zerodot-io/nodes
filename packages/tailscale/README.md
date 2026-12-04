# @zerodot/tailscale

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/tailscale/tailscale.svg" alt="Tailscale logo" width="48" height="48">

List, get, authorize, and delete devices in a Tailscale tailnet, and get the DNS nameservers of the tailnet. The node calls the Tailscale API v2 (`https://api.tailscale.com/api/v2`) with an API access token. It has no trigger.

## Install

In zerodot, go to **System > Nodes** and install **Tailscale**.

Manual: install `@zerodot/tailscale` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Tailscale (`tailscale.api`)

- **Device**: List, Get, Authorize, Delete
- **DNS**: Get Nameservers

**Device ID.** Get, Authorize, and Delete need **Device ID** (`deviceId`), the ID of the device in Tailscale.

**List.** Lists the devices of the tailnet of the credential. The request is `/api/v2/tailnet/<tailnet>/devices`.

**Get.** Returns one device.

**Authorize.** Sends a POST request with the body `{ "authorized": true }` to the device. The node only sets the device to authorized. This is for tailnets that require device approval.

**Delete.** Sends a DELETE request for the device. The node does not ask for confirmation.

**Get Nameservers.** Gets the global DNS nameservers of the tailnet of the credential. The request is `/api/v2/tailnet/<tailnet>/dns/nameservers`.

**Output.** The node returns the JSON answer of Tailscale in `data`. The answer is not changed. For example, the List answer has the devices under `devices`. When Tailscale sends no body, the output is `{ "success": true }`.

**Errors.** When Tailscale returns an error, the run fails. The message has the status code and the message from Tailscale. For status 401, 403, 404, and 429, the message also has a short hint.

**Limits.** Each call stops after **Timeout** (`timeoutMs`, default 30000 ms, maximum 300000 ms). The node does not retry.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** **Delete** removes a device with its ID. Authorize changes the approval of a device.

## Credentials

### Tailscale API key (`tailscale.apiKey`)

- **API Key** (`apiKey`): an API access token from the Tailscale admin console. This field is secret.
- **Tailnet** (`tailnet`): the tailnet name or ID. Use `-` for the default tailnet of the API key. The default is `-`.

The node sends the key as a Bearer token. The credential test lists the devices of the tailnet.

Setup:

1. In the [Tailscale admin console](https://login.tailscale.com/admin/settings/keys), create an API access token.
2. Copy the token.
3. In zerodot, create a **Tailscale API key** credential.
4. Paste the token into **API Key**. Enter the tailnet name, or `-` for the default tailnet.
5. Save the credential. zerodot runs the test.

## License

AGPL-3.0-only
