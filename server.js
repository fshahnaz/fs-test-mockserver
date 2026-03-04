const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const PORT = process.env.PORT || 3000;
const RESPONSES_DIR = process.env.RESPONSES_DIR || path.join(__dirname, 'responses');
const DELAY = parseInt(process.env.DELAY || '0', 10); // simulated latency in ms

/**
 * Mock Server - serves canned JSON responses from a directory structure.
 *
 * Directory convention:
 *   responses/<METHOD>/<path>.json
 *
 * Examples:
 *   GET  /api/users       -> responses/GET/api/users.json
 *   GET  /api/users/1     -> responses/GET/api/users/1.json
 *   POST /api/users       -> responses/POST/api/users.json
 *
 * Response file format (full):
 *   {
 *     "status": 200,
 *     "headers": { "X-Custom": "value" },
 *     "body": { "id": 1, "name": "Alice" }
 *   }
 *
 * Response file format (shorthand - just the body):
 *   { "id": 1, "name": "Alice" }
 *   (defaults to status 200, Content-Type: application/json)
 */

function findResponseFile(method, reqPath) {
  // Normalize: strip trailing slash, leading slash
  const clean = reqPath.replace(/\/+$/, '').replace(/^\/+/, '');

  // Try exact match first: responses/GET/api/users.json
  const exactFile = path.join(RESPONSES_DIR, method, clean + '.json');
  if (fs.existsSync(exactFile)) return exactFile;

  // Try index file: responses/GET/api/users/index.json
  const indexFile = path.join(RESPONSES_DIR, method, clean, 'index.json');
  if (fs.existsSync(indexFile)) return indexFile;

  // Try wildcard segments: e.g. responses/GET/api/users/__id__.json
  // Walk up the path segments looking for __param__ placeholders
  const segments = clean.split('/');
  return findWildcardMatch(path.join(RESPONSES_DIR, method), segments, 0);
}

function findWildcardMatch(basePath, segments, index) {
  if (index >= segments.length) {
    // We've matched all segments via directories; look for index.json
    const indexFile = path.join(basePath, 'index.json');
    if (fs.existsSync(indexFile)) return indexFile;
    return null;
  }

  const segment = segments[index];
  const isLast = index === segments.length - 1;

  if (isLast) {
    // Try exact file
    const exactFile = path.join(basePath, segment + '.json');
    if (fs.existsSync(exactFile)) return exactFile;

    // Try exact dir with index.json
    const exactDirIndex = path.join(basePath, segment, 'index.json');
    if (fs.existsSync(exactDirIndex)) return exactDirIndex;
  }

  // Try exact directory match first
  const exactDir = path.join(basePath, segment);
  if (fs.existsSync(exactDir) && fs.statSync(exactDir).isDirectory()) {
    const result = findWildcardMatch(exactDir, segments, index + 1);
    if (result) return result;
  }

  // Try wildcard directories (anything starting/ending with __)
  if (fs.existsSync(basePath) && fs.statSync(basePath).isDirectory()) {
    const entries = fs.readdirSync(basePath);
    for (const entry of entries) {
      if (entry.startsWith('__') && entry.endsWith('__')) {
        const wildcardDir = path.join(basePath, entry);
        if (fs.statSync(wildcardDir).isDirectory()) {
          const result = findWildcardMatch(wildcardDir, segments, index + 1);
          if (result) return result;
        }
      }
      // Also check for wildcard .json files on last segment
      if (isLast && entry.startsWith('__') && entry.endsWith('__.json')) {
        return path.join(basePath, entry);
      }
    }
  }

  return null;
}

function parseResponseFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf-8');
  const data = JSON.parse(raw);

  // Full format: has explicit "body" key and optionally "status"/"headers"
  if (data !== null && typeof data === 'object' && !Array.isArray(data) && 'body' in data) {
    return {
      status: data.status || 200,
      headers: data.headers || {},
      body: data.body,
    };
  }

  // Shorthand: the entire file IS the response body
  return {
    status: 200,
    headers: {},
    body: data,
  };
}

function listRoutes() {
  const routes = [];
  if (!fs.existsSync(RESPONSES_DIR)) return routes;

  function walk(dir, prefix) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        walk(path.join(dir, entry.name), prefix + '/' + entry.name);
      } else if (entry.name.endsWith('.json')) {
        const routePath = prefix + '/' + entry.name.replace(/\.json$/, '');
        routes.push(routePath.replace(/\/index$/, '') || '/');
      }
    }
  }

  const methods = fs.readdirSync(RESPONSES_DIR, { withFileTypes: true });
  for (const m of methods) {
    if (m.isDirectory()) {
      walk(path.join(RESPONSES_DIR, m.name), m.name + ':');
    }
  }
  return routes;
}

const server = http.createServer((req, res) => {
  const parsed = url.parse(req.url, true);
  const method = req.method.toUpperCase();
  const reqPath = parsed.pathname;

  // CORS headers for local dev
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // Special route: list all available mock endpoints
  if (reqPath === '/__routes__') {
    const routes = listRoutes();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ routes }, null, 2));
    return;
  }

  const responseFile = findResponseFile(method, reqPath);

  if (!responseFile) {
    console.log(`[404] ${method} ${reqPath} - no mock found`);
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      error: 'No mock response found',
      method,
      path: reqPath,
      hint: `Create file: responses/${method}${reqPath}.json`,
    }, null, 2));
    return;
  }

  try {
    const { status, headers, body } = parseResponseFile(responseFile);

    const respond = () => {
      const allHeaders = { 'Content-Type': 'application/json', ...headers };
      res.writeHead(status, allHeaders);
      res.end(JSON.stringify(body, null, 2));
      console.log(`[${status}] ${method} ${reqPath} -> ${path.relative(RESPONSES_DIR, responseFile)}`);
    };

    if (DELAY > 0) {
      setTimeout(respond, DELAY);
    } else {
      respond();
    }
  } catch (err) {
    console.error(`[500] ${method} ${reqPath} - error parsing ${responseFile}:`, err.message);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Error parsing mock response', details: err.message }));
  }
});

server.listen(PORT, () => {
  console.log(`\n🚀 Mock server running at http://localhost:${PORT}`);
  console.log(`📁 Serving responses from: ${RESPONSES_DIR}`);
  if (DELAY > 0) console.log(`⏱  Simulated latency: ${DELAY}ms`);
  console.log(`\nAvailable routes:`);
  const routes = listRoutes();
  if (routes.length === 0) {
    console.log('  (none yet - add .json files to the responses/ directory)');
  } else {
    routes.forEach(r => console.log(`  ${r}`));
  }
  console.log(`\nVisit http://localhost:${PORT}/__routes__ to see all routes as JSON\n`);
});
