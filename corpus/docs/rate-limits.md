# Rate limits

The Ferrylog server limits how many requests one token may send, so a runaway host cannot slow the timetable for
everyone else.

### The limit

Each token may send 60 requests a minute, with bursts of up to 10 requests at once. The limit is a token bucket:
the bucket holds 10 request credits and refills at one credit a second.

### The 429 response

When a request arrives and the bucket is empty, the server answers 429 Too Many Requests. The response carries a
`Retry-After` header with the number of seconds until the next credit. The request is not processed.

### Order of the checks

The server checks the token before the rate limit. A request without a valid token gets 401 and does not spend a
credit; a request with a valid token and an empty bucket gets 429.

### Raising the limit

The limit is fixed for the public server. If you run your own copy, the bucket's size and refill rate are constants
in the rate limiter's code.
