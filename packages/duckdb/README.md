# @zerodot/duckdb

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/duckdb/duckdb.svg" alt="DuckDB logo" width="48" height="48">

Run SQL queries on [DuckDB](https://duckdb.org/). Run one query for each input item, with values bound to `?` marks, and get the rows back as JSON.

## Install

In zerodot, go to **System > Nodes** and install **DuckDB**.

Manual: install `@zerodot/duckdb` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### DuckDB (`duckdb.database`)

- **Execute SQL**: runs the **Query** for each input item.

**Query.** Required. The query runs once for each input item, in order. An expression in `{{ }}` is not written into the SQL. Its value is sent to DuckDB as a query parameter, in the place of the expression. So an expression cannot change the SQL. There is one exception. When the whole **Query** is one expression, such as `{{ $json.sql }}`, its value is run as SQL. Use this only for SQL that you trust. Use `?` marks for the values from the **Query Parameters** field. Example:

```sql
SELECT id, name FROM product WHERE quantity > ? AND price <= ?
```

Inside an expression, `$item` and `$json` are the current item, and `$index` is its position.

- An expression gives one value. An array gives one `?` mark for each element. An empty array gives `NULL`.
- An expression cannot be inside quotes or dollar quotes, for example `'{{ $json.name }}'`. The run fails. For a pattern, join the text in SQL, for example `name LIKE '%' || {{ $json.name }} || '%'`.
- An expression cannot be a table name, a column name, or a keyword such as `DESC`. It is a value. In `ORDER BY` a text value does not sort by that column. Write names in the query text itself.
- An expression cannot follow a type word, as in `INTERVAL {{ $json.days }} DAY`. Use a function such as `to_days({{ $json.days }})`.
- With several statements in one query, only the last statement can have expressions or `?` marks.
- Expressions in comments are ignored.

**Query Parameters.** Values for the `?` marks that are written in the query, in order. Use commas to separate them, or use expressions. Example:

```
{{ $json.quantity }},{{ $json.price }}
```

- Each expression gives one value. The value can contain commas.
- An expression that returns a list gives one value for each element.
- An object is sent as JSON text. A date is sent as an ISO 8601 string.
- A missing value or `null` is sent as `NULL`.
- Without expressions, the text splits on commas, and spaces around each value are removed. Empty entries between commas are dropped, so `a, , b` gives `a` and `b`.

**Replace Empty Strings with NULL.** Off by default. When on, each top-level field of an item with an empty string is changed to `NULL` before the query runs. This helps with data from spreadsheets.

**Output.** Each row of a query result is one item of the output, with the column names as keys. The output is in the order of the queries. DuckDB answers `INSERT`, `UPDATE`, and `DELETE` with a `Count` column, so they give an item such as `{ "Count": "2" }`. `CREATE TABLE` returns no rows, so it adds no item. A result with no columns gives `{ "success": true }`, plus `rowsAffected` when DuckDB reports the number of changed rows.

**Value types.** Numbers, strings, and booleans are sent as they are. Big integers are sent as strings. Other DuckDB types are converted to JSON-friendly values:

- `DATE`: text, for example `"2024-01-02"`.
- `TIMESTAMP`, `TIME`, `INTERVAL`, `UUID`: text in the DuckDB text form, for example `"2024-01-02 03:04:05"`.
- `DECIMAL`: text, for example `"1.50"`.
- `LIST` and `ARRAY`: an array of values.
- `STRUCT`: an object with the field names as keys.
- `MAP`: an object with the keys as text.
- `BLOB`: base64 text.

A cast in the query gives the same text, for example `CAST(created AS VARCHAR)`.

**Input.** If there are no input items, no query runs and the output is an empty list.

**Connections.** Each run opens the database, runs all queries on one connection, and closes the database at the end. Nothing is kept between runs. An in-memory database is empty at the start of each run. Aborting the run interrupts the running query.

**Destructive queries.** The node runs the SQL as it is written. `DELETE`, `DROP`, and other changes are not blocked.

**Limits.** The node has no row limit. It holds all rows in memory before it returns them.

**Binary data.** The node does not read or write binary data.

**Triggers.** This package has no trigger.

## Credentials

### DuckDB (`duckdb`)

- **Path** (`path`): the path to a DuckDB database file, or `:memory:` for an in-memory database. If it is empty, the node uses `:memory:`. This field is not secret.

No scopes and no secret fields.

Setup steps:

1. In zerodot, create a **DuckDB** credential.
2. In **Path**, enter the path to a DuckDB file, or leave it empty to use `:memory:`.
3. Save. zerodot checks the credential by running `SELECT 1`.

## License

AGPL-3.0-only
