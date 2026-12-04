# @zerodot/grafana

Grafana node package for zerodot.

## Credential

Create a **Grafana API** credential with:

- **Base URL**: Your Grafana base URL, for example `https://grafana.example.com`
- **API Token**: A Grafana service account token
- **Organization ID**: Optional organization ID sent as `X-Grafana-Org-Id`

## Operations

- **Dashboard**: Get by UID, Delete, Search, Create or Update
- **Folder**: List, Get by UID, Create, Update, Delete
- **Datasource**: List, Get by UID, Create, Update, Delete
- **Annotation**: List, Create, Delete

## Notes

- Dashboard Create or Update uses the Grafana `/api/dashboards/db` endpoint and accepts a dashboard JSON object.
- Annotation List and Create accept comma-separated tags.
