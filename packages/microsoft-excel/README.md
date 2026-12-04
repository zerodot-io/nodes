# @zerodot/microsoft-excel

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/microsoft-excel/microsoft-excel.svg" alt="Microsoft Excel logo" width="48" height="48">

Read and write Excel workbooks through Microsoft Graph. List and add worksheets, read used ranges, list and add table rows, and get and update cell ranges. The workbook is a file in the OneDrive of the signed-in user. Connect with a Microsoft sign-in.

## Install

In zerodot, go to **System > Nodes** and install **Microsoft Excel**.

Manual: install `@zerodot/microsoft-excel` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Microsoft Excel (`microsoft_excel.api`)

- **Worksheet**: list, get used range, add
- **Table**: list, list rows, add rows
- **Range**: get, update

**Workbook.** Every operation needs a workbook. Set **Workbook Item ID** (the drive item ID of the file) or **Item Path** (for example `/Documents/book.xlsx`). The node also accepts `workbookId` as an alias of the item ID. If you set both, the item ID is used. The workbook must be in the OneDrive of the signed-in user, which is `/me/drive` in Microsoft Graph.

**Worksheet.**

- **List** gives the worksheets of the workbook.
- **Get Used Range** needs **Worksheet**. Turn on **Values Only** to get only the values, without formatting or formulas.
- **Add** adds a worksheet. **Name** is optional. Without a name, Excel names the sheet.

**Table.**

- **List** gives the tables of the workbook. Set **Worksheet** to list only the tables of one worksheet.
- **List Rows** needs **Table**. **Top** sets the number of rows per page, from 1 to 5000. Turn on **Return All** to get every row. The node follows the pages and puts all rows in `value`.
- **Add Rows** needs **Table** and **Values**. The node adds the rows to the table.

**Range.**

- **Get** needs **Worksheet** and **Range**. The range is an A1 address, such as `A1:B2`.
- **Update** needs **Worksheet**, **Range**, and **Values**. The values are written to the range.

**Values.** Values are a 2D array in JSON, with one inner array for each row. For example, `[[1, 2], [3, 4]]`. The node does not check the cell values. Use the same shape for **Add Rows** and **Update**.

**Behavior notes**

- **Required fields.** The node checks the fields of each operation before it calls Graph. For example, **Get** needs a worksheet and a range, and **Add Rows** needs a table and values. Names of worksheets and tables are URL-encoded, so names with spaces or braces work. In a range address, a single quote is doubled.
- **Search and filter.** The node has no search or filter. **Table List Rows** returns the rows of a table, with `$top` set by **Top**.
- **Pagination.** Without **Return All**, the output is the first page, as Graph gives it. Graph may add `@odata.nextLink` to the output, which means more rows exist. With **Return All**, the node follows `@odata.nextLink` and puts every row in `value`.
- **Output shape.** The output is the answer of Microsoft Graph. The node uses the Graph v1.0 workbook endpoints.
- **Binary data.** The node does not read or write binary data.
- **Destructive operations.** **Update** overwrites the values in the range. **Add Rows** and **Add** add data. The node has no delete operation.
- **Timeouts.** Each Graph call stops after **timeoutMs** (30000 by default, up to 300000).
- **Retries.** A `429` response is retried up to 3 times when Graph sends a `Retry-After` header. Other errors are not retried.
- **Tokens.** The node uses the stored access token until one minute before it ends. Then it gets a new token with the refresh token. The new token is kept in memory only.
- **Errors.** A Graph error gives the action, the HTTP status, Graph's error code, and Graph's message. For `401`, `403`, `404`, and `429`, the message adds a short hint.

## Credentials

### Microsoft Excel OAuth2 (`microsoft_excel.oauth2`)

- **Tenant** (`tenant`): the Microsoft tenant ID or domain. The default is `common`.
- **Client ID** (`clientId`): the Application (client) ID of the app.
- **Client Secret** (`clientSecret`): required and secret. The client secret value of the app.
- **Access token**, **refresh token**, **expires at**, **token type**, and **granted scope**: written by zerodot after the sign-in. The access token and the refresh token are secret.

The node asks for these scopes: `offline_access` and `Files.ReadWrite`. The sign-in uses PKCE. The credential test calls `GET /v1.0/me?$select=id,displayName`.

Setup:

1. In the Microsoft Entra admin center, register an application.
2. Copy the **Application (client) ID** into **Client ID**.
3. Create a client secret for the app. Copy its value into **Client Secret**.
4. Under API permissions, add the delegated Microsoft Graph permission `Files.ReadWrite`.
5. Set **Tenant** to `common`, or to your tenant ID for a single-tenant app.
6. Connect the credential in zerodot and sign in with the Microsoft account that owns the workbook.

## License

AGPL-3.0-only
