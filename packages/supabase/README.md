# @zerodot/supabase

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/supabase/supabase.svg" alt="Supabase logo" width="48" height="48">

Read, create, update, and delete rows in Supabase tables through the Supabase REST API (PostgREST). The node sends one request per run. It has no trigger.

## Install

In zerodot, go to **System > Nodes** and install **Supabase**.

Manual: install `@zerodot/supabase` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Supabase (`supabase.api`)

- **Row**: Get Many, Get, Create, Update, Delete

**Table.** Every operation needs **Table**, the name of the table, for example `users`.

**Select.** The columns to return, for example `*` (default) or `id,name,email`. Create, Update, and Delete also use **Select**.

**Filters.** The filters are a raw PostgREST query string, for example:

- `id=eq.1`
- `status=eq.active&age=gt.18`

A leading `?` is removed. The node reads the string as a URL query string and adds each pair to the URL. Write a literal `+` as `%2B`. Get Many, Get, Update, and Delete use **Filters**. Create does not.

**Get Many and Get.** Both send the same kind of request. **Limit** (1 to 1000) sets the maximum number of rows. **Order** sorts the rows, for example `created_at.desc` or `name.asc`. The node adds no limit for **Get**. To read one row, set a filter on the key and set **Limit** to 1.

**Create.** **Data** is the JSON body. Use a JSON object for one row, or a JSON array for many rows. Data that is not valid JSON fails the run.

**Update.** Sends a PATCH request with **Data**, for the rows that match **Filters**. **Filters** is required. The node fails before the request when it is empty.

**Delete.** Sends a DELETE request for the rows that match **Filters**. **Filters** is required. The node fails before the request when it is empty.

**Output.** Create, Update, and Delete ask Supabase to return the affected rows. The node returns the JSON answer in `data`. Get Many and Get return an array of rows. When Supabase sends no body, the output is `{ "success": true }`.

**Errors.** When Supabase returns an error, the run fails. The message has the status code and the detail from Supabase. For status 401, 403, 404, and 409, the message also has a short hint.

**Limits.** Each call stops after **Timeout** (`timeoutMs`, default 30000 ms, maximum 300000 ms). The node does not retry. The node does not page through rows. Use **Limit** to set how many rows come back.

**Binary data.** The node does not read or write binary data.

**Destructive operations.**

- **Update** and **Delete** need at least one row filter. `select`, `order`, `limit`, `offset`, `columns`, and `on_conflict` do not count. Without a row filter, the node fails and sends no request. To change every row on purpose, write a filter that matches every row, such as `id=not.is.null`.

## Credentials

### Supabase API key (`supabase.apiKey`)

- **Project URL** (`projectUrl`): the project URL, for example `https://your-project.supabase.co`. It must start with `http://` or `https://`. A trailing slash is removed. A path is kept, so a project behind a sub-path such as `https://example.com/supabase` works. A trailing `/rest/v1`, a query, and a hash are removed. This field is not secret.
- **API Key** (`apiKey`): a project API key. Use the service role key for server-side access. Use the anon key for public access. The anon key is subject to Row Level Security. This field is secret.

The node sends the key in the `apikey` header and as a Bearer token. The credential test calls the REST root, `/rest/v1/`.

Setup:

1. Open your Supabase project and copy the project URL.
2. Copy an API key. Use the service role key for server-side access, or the anon key for public access.
3. In zerodot, create a **Supabase API key** credential.
4. Paste the URL into **Project URL** and the key into **API Key**.
5. Save the credential. zerodot runs the test.

## License

AGPL-3.0-only
