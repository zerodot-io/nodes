# @zerodot/pihole

Pi-hole node package for zerodot.

## Credential

Create a **Pi-hole API** credential with:

- **Base URL**: Your Pi-hole URL, for example `http://pi.hole`
- **Password**: Your Pi-hole password or app password

Pi-hole v6 app passwords can be created in **Settings > Web interface / API**.

## Operations

- **Stats**: Get Summary, Get Recent Blocked
- **Blocking**: Get Status, Enable, Disable
- **Queries**: Get Recent

## Notes

- This node uses the Pi-hole v6 API (`/api/*`).
- Disable Blocking accepts an optional timer in seconds to re-enable blocking automatically.
- Get Recent Queries uses the Pi-hole query log endpoint and accepts an optional length.
