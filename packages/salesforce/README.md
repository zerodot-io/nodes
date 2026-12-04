# @zerodot/salesforce

Salesforce node package for zerodot.

## Credential

Create a **Salesforce OAuth2** credential.

- Use the Production environment for `login.salesforce.com` or Sandbox for `test.salesforce.com`.
- Set your Salesforce connected app `Client ID` and `Client Secret`.
- After connecting, the platform stores tokens and the `instanceUrl` returned by Salesforce.
- If the instance URL is missing, set the **Instance URL** field (for example `https://mydomain.my.salesforce.com`).

## Operations

- **Account / Contact / Lead / Opportunity**: Create, Get, Update, Delete, Get Many (SOQL)
- **SObject**: Create, Get, Update, Delete (by API name)
- **Query**: Execute SOQL

## Notes

- API requests are sent to your Salesforce `instanceUrl` (not to `login.salesforce.com`).
- Default API version is `v60.0`; override with the **API Version** field if needed.
- For Get Many, provide a SOQL query in **SOQL**, or leave it empty to use a default query.
- Salesforce data API errors are returned as structured messages from Salesforce.
