# Eval, after the fix

17 of 17 turns run passed (17 in the set). Models: claude-haiku-5-5 (rewrite), claude-sonnet-5-5 (answer). Spent $0.0864 of the $0.50 cap.

| Case | Turn | Status | Answered | Expected answer | Must cite | Quotes verified | Shows code | Pass | Cited |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| conversation-mcp-requests | 1 | run | yes | yes | yes | yes |  | yes | blog/2026-05-14-one-request-end-to-end#intro |
| conversation-mcp-requests | 2 | run | yes | yes | yes | yes | yes | yes | code/server#handleRequest |
| conversation-mcp-requests | 3 | run | yes | yes | yes | yes | yes | yes | code/server#handleRequest, docs/overview#what-the-server-does |
| rate-limit | 1 | run | yes | yes | yes | yes |  | yes | docs/rate-limits#the-limit |
| no-token | 1 | run | yes | yes | yes | yes |  | yes | docs/auth#the-401-response |
| find-crossing | 1 | run | yes | yes | yes | yes |  | yes | docs/tools#find-crossing |
| cyclist-fare | 1 | run | yes | yes | yes | yes |  | yes | docs/tools#fare-for, code/tools#fareFor |
| own-tokens | 1 | run | yes | yes | yes | yes |  | yes | docs/deploying#what-you-need, docs/deploying#starting-the-server |
| booking | 1 | run | yes | yes | yes | yes |  | yes | docs/overview#what-the-server-does, docs/tools#intro |
| not-covered-parking | 1 | run | no | yes |  |  |  | yes |  |
| not-covered-captain | 1 | run | no | yes |  |  |  | yes |  |
| code-rate-limiter | 1 | run | yes | yes | yes | yes | yes | yes | code/rate-limit#takeCredit |
| code-401 | 1 | run | yes | yes | yes | yes | yes | yes | code/auth#unauthorized, docs/auth#the-401-response |
| follow-up-429 | 1 | run | yes | yes | yes | yes |  | yes | docs/rate-limits#the-limit, docs/rate-limits#the-429-response |
| follow-up-429 | 2 | run | yes | yes | yes | yes |  | yes | docs/rate-limits#the-429-response, docs/troubleshooting#a-request-gets-429 |
| follow-up-token-code | 1 | run | yes | yes | yes | yes |  | yes | docs/auth#the-bearer-token, code/auth#authenticate |
| follow-up-token-code | 2 | run | yes | yes | yes | yes | yes | yes | code/auth#authenticate |
