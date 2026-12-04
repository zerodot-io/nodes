# @zerodot/mautic

Zerodot node for Mautic.

## Credential

Create a **Mautic basic auth** credential with:

- **Base URL**: your Mautic instance URL, for example `https://mautic.example.com`
- **Username**: your Mautic username
- **Password**: your Mautic password

The credential test calls `GET /api/contacts?limit=1`.

## Resources and operations

- **Contact**: get, get many, create, update, delete
- **Company**: get, get many, create, update, delete, add contact, remove contact
- **Campaign**: get, get many, add contact, remove contact
- **Email**: get, get many, send to contact, send to segment
- **Segment**: get, get many, add contact, remove contact

## Notes

- Uses Mautic REST API v1 with Basic authentication.
- Create and update operations accept field aliases/values in the **Fields** object.
- Company create requires `companyname` in **Fields**.
- Segment list responses use Mautic's `list`/`lists` envelope keys.
- Get Many supports pagination with **Return All** and **Limit**.
