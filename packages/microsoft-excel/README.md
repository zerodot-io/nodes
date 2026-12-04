# @zerodot/microsoft-excel

Read and write data in Microsoft Excel workbooks via Microsoft Graph.

## Credential

This package uses a Microsoft OAuth2 credential (`microsoft_excel.oauth2`) with delegated permissions.

- Tenant: `common` by default, or a specific tenant ID
- Scopes: `offline_access Files.ReadWrite`
- Test: `GET /v1.0/me?$select=id,displayName`

## Supported operations

- **Worksheet**: list worksheets, get used range, add worksheet
- **Table**: list tables, list rows, add rows
- **Range**: get range, update range

## Workbook locator

Provide either:

- **Workbook Item ID**: drive item ID of the workbook
- **Item Path**: path in OneDrive, for example `/Documents/book.xlsx`

## Notes

- Uses Microsoft Graph v1.0 workbook endpoints.
- Range updates and table row inserts use 2D `values` arrays.
- Table row listing can fetch all pages with **Return All**.
- Graph `429` responses are retried when `Retry-After` is present.
