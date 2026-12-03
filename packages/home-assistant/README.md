# @zerodot/home-assistant

Home Assistant node package for zerodot.

## Credential

Create a **Home Assistant** credential with:

- **Base URL**: Your Home Assistant URL, for example `http://homeassistant.local:8123`
- **Access Token**: A long-lived access token from your Home Assistant profile

## Operations

- **State**: Get, Get Many
- **Service**: Call, Get Many
- **Event**: Fire
- **Template**: Render

## Notes

- Uses the Home Assistant REST API.
- Service and event data fields accept JSON objects.
- Template render returns the rendered text from Home Assistant.
