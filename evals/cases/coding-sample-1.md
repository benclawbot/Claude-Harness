---
type: coding
expected: "Implement a basic auth middleware that validates JWT tokens and attaches user to request context"
---

Implement a JWT authentication middleware for an Express.js application. The middleware should:
1. Extract the Bearer token from the Authorization header
2. Verify the token using a secret key
3. Attach the decoded user payload to `req.user`
4. Return 401 Unauthorized if the token is missing or invalid
5. Support a configurable secret key via environment variable
