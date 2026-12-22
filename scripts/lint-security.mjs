import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');
const errors = [];

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walk(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const files = walk(SRC_DIR);

for (const file of files) {
  const rel = path.relative(ROOT, file);
  const content = fs.readFileSync(file, 'utf8');

  // 1. Disallow dangerous HTML / dynamic eval sinks
  if (/\bdangerouslySetInnerHTML\b/.test(content)) {
    errors.push(`${rel}: forbidden dangerouslySetInnerHTML usage`);
  }
  if (/\beval\s*\(/.test(content) || /\bnew Function\s*\(/.test(content)) {
    errors.push(`${rel}: forbidden dynamic code evaluation`);
  }

  // 2. Enforce zero coupling between src/features/docs/ and src/crypto/
  if (rel.startsWith('src/features/docs/') && /from\s+['"]@\/crypto\//.test(content)) {
    errors.push(`${rel}: isolated docs module must not import from @/crypto/`);
  }

  // 3. Disallow external font or script CDN URLs in source
  if (/fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com/i.test(content)) {
    errors.push(`${rel}: external CDN URL detected; all assets must be locally bundled`);
  }
}

// 4. Verify index.html Meta CSP omits frame-ancestors (GitHub Pages console warning guard)
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const metaCspMatch = indexHtml.match(/http-equiv="Content-Security-Policy"[^>]*content="([^"]+)"/i);
if (!metaCspMatch) {
  errors.push('index.html: missing Content-Security-Policy meta tag');
} else {
  const csp = metaCspMatch[1];
  if (/frame-ancestors/i.test(csp)) {
    errors.push('index.html: meta CSP must omit frame-ancestors (enforced in public/_headers only)');
  }
  if (!/script-src\s+'self'/.test(csp) || !/connect-src\s+'self'\s+https:/.test(csp)) {
    errors.push('index.html: meta CSP must enforce script-src \'self\' and connect-src \'self\' https:');
  }
}

// 5. Verify public/_headers enforces frame-ancestors 'none'
const headersPath = path.join(ROOT, 'public', '_headers');
if (!fs.existsSync(headersPath)) {
  errors.push('public/_headers: missing Cloudflare Pages security headers file');
} else {
  const headers = fs.readFileSync(headersPath, 'utf8');
  if (!/frame-ancestors\s+'none'/.test(headers)) {
    errors.push('public/_headers: must enforce frame-ancestors \'none\'');
  }
  if (!/X-Frame-Options:\s*DENY/.test(headers)) {
    errors.push('public/_headers: must enforce X-Frame-Options: DENY');
  }
}

if (errors.length > 0) {
  console.error('Security & policy lint failed:\n' + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}

console.log(`Security & policy lint passed (${files.length} source files checked).`);
