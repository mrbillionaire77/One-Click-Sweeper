import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEMO_DERIVED_ADDRESSES,
  DEMO_GAS_MODELS,
  DEMO_STATE_STEPS,
} from '@/features/docs/data/demoData';
import { DOCS_COPY } from '@/features/docs/i18n/docsCopy';
import { parseHashRoute, routeToHash } from '@/features/docs/router';
import { ar } from '@/i18n/ar';
import { en } from '@/i18n/en';

describe('Isolated #/docs guide, AML/CEX warnings & Safeguard 5 CSP hygiene', () => {
  it('parses and normalizes hash routes cleanly', () => {
    expect(parseHashRoute('')).toBe('/');
    expect(parseHashRoute('#/')).toBe('/');
    expect(parseHashRoute('#/docs')).toBe('/docs');
    expect(parseHashRoute('#/docs/setup/3/')).toBe('/docs/setup/3');
    expect(parseHashRoute('#/unknown')).toBe('/');
    expect(routeToHash('/docs/setup/2')).toBe('#/docs/setup/2');
  });

  it('provides complete bilingual EN/AR docs content, static demo fixtures, and CEX deposit warnings', () => {
    expect(DOCS_COPY.en.lessons).toHaveLength(4);
    expect(DOCS_COPY.ar.lessons).toHaveLength(4);
    expect(DEMO_DERIVED_ADDRESSES.length).toBeGreaterThanOrEqual(5);
    expect(DEMO_GAS_MODELS).toHaveLength(3);
    expect(DEMO_STATE_STEPS).toHaveLength(4);

    // Verify bilingual AML/CEX deposit warnings exist in Step 1, Step 3, and #/docs Lesson 4
    expect(en.step1.cexDepositWarning).toMatch(/CEX|exchange/i);
    expect(ar.step1.cexDepositWarning).toMatch(/CEX|منصة/);
    expect(en.step3.cexDepositWarning).toMatch(/CEX|exchange/i);
    expect(ar.step3.cexDepositWarning).toMatch(/CEX|منصة/);
    expect(DOCS_COPY.en.lesson4.cexWarningTitle).toMatch(/CEX|Exchange/i);
    expect(DOCS_COPY.ar.lesson4.cexWarningTitle).toMatch(/CEX|المنصات/);
  });

  it('Safeguard 5: index.html Meta CSP omits frame-ancestors while public/_headers enforces it', () => {
    const root = process.cwd();
    const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const headers = fs.readFileSync(path.join(root, 'public', '_headers'), 'utf8');

    const metaMatch = indexHtml.match(/http-equiv="Content-Security-Policy"[^>]*content="([^"]+)"/i);
    expect(metaMatch).not.toBeNull();
    const metaCsp = metaMatch![1];

    expect(metaCsp).toContain("script-src 'self'");
    expect(metaCsp).toContain("worker-src 'self'");
    expect(metaCsp).toContain("connect-src 'self' https:");
    expect(metaCsp).not.toContain('frame-ancestors');

    expect(headers).toContain("frame-ancestors 'none'");
    expect(headers).toContain('X-Frame-Options: DENY');
  });
});
