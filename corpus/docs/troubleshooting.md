# Troubleshooting

The problems hosts most often meet when they connect to the Ferrylog server, and what each one means.

### Every request gets 401

If every request gets a 401 response, the host is not sending a token, or it is sending an expired one. Check that
the `Authorization` header is present on each request and that the host finished the sign-in. A 401 response always
carries the `WWW-Authenticate` header; a host that ignores it never signs in.

### The first request works, later requests get 401

The token has expired. Tokens last one hour. The host should start the sign-in again when a request gets 401.

### A request gets 429

The host sent more requests than its rate limit allows. Wait for the number of seconds in the `Retry-After` header.

### A request gets a JSON-RPC error -32601

The request named a method the server does not have. The server knows `initialize`, `tools/list` and
`tools/call`, and nothing else.

### A request gets a JSON-RPC error -32700

The body of the request is not valid JSON. Check that the host sends `Content-Type: application/json` and a complete
JSON object.

### A tool answers with isError

The request reached the tool, but the tool could not answer, for example because a port name is misspelled. The
result's text says what was wrong.
