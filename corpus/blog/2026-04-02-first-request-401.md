# Why the first request to an MCP server gets a 401

Hosts that connect to Ferrylog for the first time are often surprised that the server's first answer is an error.
It is not an error in the host. It is how an MCP server asks the host to sign in.

### The request without a token

The host's first request to the server is `initialize`, and the host has no token yet. The server cannot know who
sent the request, so it answers 401 Unauthorized before the request goes any further. The request never reaches a
tool, and it does not spend a rate-limit credit.

### What the server sends back

The server's 401 response carries a `WWW-Authenticate` header. The header names the URL of the server's protected
resource metadata, and that document names the authorization server. Here is the code snippet the server uses to
build that 401 response:

```ts
export function unauthorized(resourceMetadataUrl: string): Response {
  return new Response(JSON.stringify({ error: 'unauthorized' }), {
    status: 401,
    headers: {
      'Content-Type': 'application/json',
      'WWW-Authenticate': `Bearer resource_metadata="${resourceMetadataUrl}"`,
    },
  })
}
```

### What the host does next

The host reads the header, fetches the metadata, signs in, and sends the same request again with the token. From
then on every request carries the token, and the server answers normally.

### The takeaway

A 401 on the first request is the server working as designed. If your host stops at the 401, it is not reading the
`WWW-Authenticate` header.
