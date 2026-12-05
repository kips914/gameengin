'use strict';
const path = require('node:path');

const TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml'
});

// Returns an allowed relative resource path, never an arbitrary filesystem path.
function resourcePath(rawURL) {
  let url, decoded;
  try { url = new URL(rawURL); decoded = decodeURIComponent(url.pathname); }
  catch { return null; }
  if (url.protocol !== 'astraforge:' || url.hostname !== 'studio' || url.port || url.username || url.password) return null;
  if (decoded.includes('\\') || decoded.includes('\0')) return null;
  const parts = decoded.split('/').filter(Boolean);
  if (parts.some(p => p === '.' || p === '..' || p.startsWith('.'))) return null;
  if (parts.length === 0) return 'visual-editor/index.html';
  const inEditor = parts[0] === 'visual-editor' && parts.length >= 2;
  const inEngine = parts[0] === 'engine' && parts[1] === 'web' && parts.length >= 3;
  if (!inEditor && !inEngine) return null;
  const relative = parts.join('/');
  return TYPES[path.extname(relative).toLowerCase()] ? relative : null;
}

function within(root, candidate) {
  const rel = path.relative(root, candidate);
  return rel !== '' && !rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel);
}
module.exports = {resourcePath, within, TYPES};
