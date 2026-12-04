# @zerodot/home-assistant

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/home-assistant/home-assistant.svg" alt="Home Assistant logo" width="48" height="48">

Get states, call services, fire events, and render templates in Home Assistant. The node calls the Home Assistant REST API with a long-lived access token.

## Install

In zerodot, go to **System > Nodes** and install **Home Assistant**.

Manual: install `@zerodot/home-assistant` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Home Assistant (`home_assistant.api`)

- **State**: get, get many
- **Service**: call, get many
- **Event**: fire
- **Template**: render

**Get.** Set **Entity ID**, for example `light.living_room`. The node reads `/api/states/<entity ID>` and returns the state object.

**Get Many.** Returns all states. The node reads `/api/states`.

**Call.** Set **Domain** and **Service**, for example `light` and `turn_on`. **Service Data** is an optional JSON object, for example `{"entity_id":"light.kitchen","brightness":200}`. The node sends a `POST` to `/api/services/<domain>/<service>`. Without Service Data, the request has no body.

**Get Many (services).** Returns the list of services. The node reads `/api/services`.

**Fire.** Set **Event Type**, for example `my_custom_event`. **Event Data** is an optional JSON object. The node sends a `POST` to `/api/events/<event type>`.

**Render.** Set **Template**, for example `{{ states('sensor.time') }}`. The node sends a `POST` to `/api/template` and returns the rendered result.

**Required fields and formats.**

- **Get** needs **Entity ID**.
- **Call** needs **Domain** and **Service**.
- **Fire** needs **Event Type**.
- **Render** needs **Template**.
- **Service Data** and **Event Data** must be JSON objects. Arrays and other JSON values are refused.
- The node encodes IDs in the URL path. A value with a `/` stays one path segment.

**Output shape.**

- **Get** returns the state object as it comes from Home Assistant.
- **Get Many** and **Get Many (services)** return `{ "items": [...] }`. Home Assistant sends a list, and the node puts it under `items`.
- **Call** returns `{ "items": [...] }` when Home Assistant sends a list of changed states. When the answer has no body, it returns `{ "success": true }`. Other answers are returned as objects.
- **Fire** returns the JSON object from Home Assistant, for example `{ "message": "Event fired." }`.
- **Render** parses the rendered text as JSON when it can. A JSON object is returned as it is. A list is returned as `{ "items": [...] }`. A number, a boolean, or a JSON string is returned as `{ "value": ... }`. Text that is not JSON, and the text `null`, are returned as a string in `value`. An empty result returns `{ "success": true }`.

**Service calls and events change your home.** **Call** can switch devices, and **Fire** can start automations. The node does not ask for confirmation.

**Timeout.** Every request has a timeout. **Timeout** (`timeoutMs`) is 30,000 ms by default. It can be set from 1 to 300,000 ms. A request that takes longer fails.

**Pagination.** The node does not page. Get Many returns all items in one answer.

**Binary data.** The node does not read or write binary data.

**Retries and redirects.** The node does not retry a failed request. It does not follow redirects. A redirect is an error.

**Errors.** An error includes the status code and the message from Home Assistant. For 400, 401, 403, 404, and 405 the node adds a short hint. Error messages never include the access token.

## Credentials

- **Home Assistant** (`home_assistant.api`):
  - **Base URL** (`baseUrl`): the URL of your Home Assistant instance, for example `http://homeassistant.local:8123`. Not secret.
  - **Access Token** (`accessToken`): a long-lived access token. The token is secret.

The credential test calls `GET /api/` with the token, with a timeout of 10 seconds. It passes when Home Assistant answers with a success status.

Setup steps:

1. Open your Home Assistant web page and sign in.
2. Open your user profile.
3. Scroll to **Long-lived access tokens** and create a token. Give it a name, for example `zerodot`.
4. Copy the token.
5. In zerodot, create a **Home Assistant** credential. Enter the **Base URL** and the **Access Token**.
6. Save the credential and run the test.

If an action fails with 403, the token may lack permission for it.

## License

AGPL-3.0-only
