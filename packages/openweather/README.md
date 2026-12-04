# @zerodot/openweather

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/openweather/openweather.svg" alt="OpenWeather logo" width="48" height="48">

Get current weather, a 5-day forecast, and geocoding results from OpenWeather. Look up weather by city name, coordinates, or ZIP code. Turn a place name into coordinates, or coordinates into place names. The node has no trigger.

## Install

In zerodot, go to **System > Nodes** and install **OpenWeather**.

Manual: install `@zerodot/openweather` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### OpenWeather (`openweather.api`)

- **Current Weather**: get
- **Forecast**: get (5-day forecast with 3-hour steps)
- **Geocoding**: direct (place name to coordinates), reverse (coordinates to place names)

**Location.** For current weather and forecast, choose **Location By**:
- **City Name** (default): set **Location** to a city, with an optional state code and country code. For example `London`, `London,GB`, or `London,OH,US`.
- **Coordinates**: set **Latitude** and **Longitude**, for example `51.5074` and `-0.1278`.
- **ZIP Code**: set **ZIP Code**, for example `94040,US`.

Direct geocoding uses **Location**. Reverse geocoding uses **Latitude** and **Longitude**. A required field that is empty stops the run with an error that names the field.

**Units.** **Units** sets the unit of temperature:
- **Metric (Celsius)** (default)
- **Standard (Kelvin)**
- **Imperial (Fahrenheit)**

**Language.** **Language** is an optional code, for example `en`, `fr`, or `de`. It sets the language of the descriptions. The node sends it only when it is not empty. It applies to current weather and forecast.

**Limit.** For direct geocoding only. It sets the number of places to return, from 1 to 5. The default is 5.

**Output.** The node returns the answer of OpenWeather as it is. The node does not change the fields.
- Current weather returns one object.
- Forecast returns one object with a `list` of forecast steps.
- Direct and reverse geocoding return an array of places.

**Limits and retries.** The node makes one request per run. It does not page or retry. Each call has a timeout (**timeoutMs**, 30000 by default, up to 300000). The node sends the API key as the `appid` parameter. It removes the key from error text. For 401, 404, and 429, the error text also gives a short hint.

## Credentials

- **OpenWeather API key** (`openweather.apiKey`).
  - **API Key** (`apiKey`): the key from your OpenWeather account. Secret.
  - **Base URL** (`baseUrl`): the address of the API. The default is `https://api.openweathermap.org`. Change it only for a proxy or a compatible endpoint. It must start with `http://` or `https://`. A trailing slash is removed.

  The API key is sent as a query parameter. The credential test calls direct geocoding for `London` with one result. No scopes are used.

  Setup:
  1. Sign in to your OpenWeather account. Open the API keys page at `https://home.openweathermap.org/api_keys`.
  2. Create a key or copy an existing one.
  3. In zerodot, open the OpenWeather API key credential. Paste the key into **API Key**.
  4. Leave **Base URL** at the default, unless you use a proxy.
  5. Run the credential test.

## License

AGPL-3.0-only
