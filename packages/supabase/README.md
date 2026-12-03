# @zerodot/supabase

Supabase node package for zerodot.

## Credential

Create a **Supabase API key** credential with:

- **Project URL**: your Supabase project URL, such as `https://your-project.supabase.co`
- **API Key**: a project API key. Use the service role key for server-side access, or the anon key for public access subject to Row Level Security

## Operations

- **Row**: Get Many, Get, Create, Update, Delete

## Notes

- Uses the Supabase REST API (`/rest/v1`).
- `Filters` accepts PostgREST filter query parameters, such as `id=eq.1` or `status=eq.active`.
- `Data` must be valid JSON. Use an object for one row or an array for multiple rows.
- Create, update, and delete operations return the affected rows when available.
