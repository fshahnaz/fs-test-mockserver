# Mock API Server

A lightweight, zero-dependency Node.js mock server that serves canned JSON responses from a directory structure. Just drop JSON files into the `responses/` folder and the server automatically serves them as API endpoints.

## Quick Start

```bash
npm start
# Server runs at http://localhost:3000
```

## How It Works

Place JSON files inside the `responses/` directory organized by **HTTP method** and **URL path**:

```
responses/
├── GET/
│   ├── api/
│   │   ├── users.json          → GET  /api/users
│   │   ├── users/
│   │   │   └── __id__.json     → GET  /api/users/:id  (wildcard)
│   │   └── products.json       → GET  /api/products
├── POST/
│   └── api/
│       └── users.json          → POST /api/users
├── PUT/
│   └── api/
│       └── users/
│           └── __id__.json     → PUT  /api/users/:id
└── DELETE/
    └── api/
        └── users/
            └── __id__.json     → DELETE /api/users/:id
```

## Response File Formats

### Full format (with status code and custom headers)

```json
{
  "status": 201,
  "headers": { "X-Custom-Header": "value" },
  "body": {
    "id": 1,
    "name": "Alice"
  }
}
```

### Shorthand format (just the body — defaults to 200 OK)

```json
{
  "id": 1,
  "name": "Alice"
}
```

Or an array:

```json
[
  { "id": 1, "name": "Alice" },
  { "id": 2, "name": "Bob" }
]
```

## Wildcard / Dynamic Segments

Use double-underscore directories or files to match any value in a URL segment:

- `responses/GET/api/users/__id__.json` matches `GET /api/users/1`, `GET /api/users/42`, etc.
- `responses/GET/api/posts/__postId__/comments/__commentId__.json` matches `GET /api/posts/5/comments/12`

## Configuration (Environment Variables)

| Variable        | Default                | Description                          |
|-----------------|------------------------|--------------------------------------|
| `PORT`          | `3000`                 | Port the server listens on           |
| `RESPONSES_DIR` | `./responses`          | Path to the canned responses folder  |
| `DELAY`         | `0`                    | Simulated latency in milliseconds    |

Examples:

```bash
# Run on port 8080 with 500ms simulated latency
PORT=8080 DELAY=500 npm start

# Use a different responses directory
RESPONSES_DIR=./my-mocks npm start
```

## Special Endpoints

- `GET /__routes__` — Lists all registered mock routes as JSON

## CORS

CORS is enabled by default for all origins, so you can call the mock server from any frontend running on localhost.

## Adding a New Mock Endpoint

1. Decide the **method** and **path** (e.g., `GET /api/orders`)
2. Create the file: `responses/GET/api/orders.json`
3. Add your JSON response content
4. The server picks it up immediately (no restart needed — files are read on each request)

## Sample Calls (with curl)

```bash
# List all users
curl http://localhost:3000/api/users

# Get a single user (wildcard match)
curl http://localhost:3000/api/users/1

# Get products
curl http://localhost:3000/api/products

# Create a user
curl -X POST http://localhost:3000/api/users

# Update a user
curl -X PUT http://localhost:3000/api/users/1

# Delete a user
curl -X DELETE http://localhost:3000/api/users/1

# List all available routes
curl http://localhost:3000/__routes__
```
