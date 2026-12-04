# @zerodot/duckdb

Run SQL queries on [DuckDB](https://duckdb.org/).

## Credentials

Create a **DuckDB** credential with:

- **Path**: Path to a DuckDB database file, or `:memory:` for a temporary in-memory database. Defaults to `:memory:`.

## Nodes

### DuckDB (`duckdb.database`)

Execute SQL queries against DuckDB. Use `?` placeholders and **Query Parameters** to bind values safely.
