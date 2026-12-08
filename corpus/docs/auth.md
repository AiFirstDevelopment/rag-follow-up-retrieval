# Authentication

Every request to the Ferrylog server must carry a bearer token. This page explains how the server checks the token
and what it answers when the check fails.

### The bearer token

The host sends the token in the `Authorization` header of every request, as `Bearer` followed by the token. The
server looks the token up and reads the scopes it was granted. A token is valid for one hour.

### The 401 response

When a request has no token, or the token is unknown or expired, the server answers 401 Unauthorized. The 401
response carries a `WWW-Authenticate` header that names the server's protected resource metadata, so the host can
find the authorization server and start the sign-in. The body of the 401 response is a short JSON object with an
`error` field.

### Why the server answers 401 and not 403

A 401 response means the server does not know who sent the request. A 403 response means the server knows who sent
it but the token lacks a scope the request needs. The server answers 401 for a missing, unknown or expired token,
and 403 with `insufficient_scope` when the token is valid but too narrow.

### Scopes

The token's scope `timetable:read` lets the host call every tool. There is no write scope, because no tool changes
anything.

### Testing the 401

To see the 401 response yourself, send a request to the server without the `Authorization` header. The server
answers 401 with the `WWW-Authenticate` header, and the request never reaches a tool.
