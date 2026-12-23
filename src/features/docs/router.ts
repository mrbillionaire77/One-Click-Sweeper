import { useCallback, useEffect, useRef, useState } from 'react';

export type DocsRoute =
  | '/docs'
  | '/docs/setup/1'
  | '/docs/setup/2'
  | '/docs/setup/3'
  | '/docs/setup/4';

export type AppRoute = '/' | '/xpub' | DocsRoute;

export interface NavigateOptions {
  bypassGuard?: boolean;
}

const VALID_DOCS_ROUTES = new Set<DocsRoute>([
  '/docs',
  '/docs/setup/1',
  '/docs/setup/2',
  '/docs/setup/3',
  '/docs/setup/4',
]);

export function parseHashRoute(hash: string): AppRoute {
  const cleaned = hash.replace(/^#/, '').replace(/\/+$/, '') || '/';
  if (cleaned === '/xpub') {
    return '/xpub';
  }
  if (VALID_DOCS_ROUTES.has(cleaned as DocsRoute)) {
    return cleaned as DocsRoute;
  }
  return '/';
}

export function routeToHash(route: AppRoute): string {
  return route === '/' ? '#/' : `#${route}`;
}

export function isDocsAppRoute(route: AppRoute): route is DocsRoute {
  return VALID_DOCS_ROUTES.has(route as DocsRoute);
}

export function isXpubAppRoute(route: AppRoute): route is '/xpub' {
  return route === '/xpub';
}

export function useHashRoute() {
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window !== 'undefined' ? parseHashRoute(window.location.hash) : '/',
  );

  const guardRef = useRef<{
    shouldBlock: () => boolean;
    onBlocked: (target: AppRoute) => void;
  }>({
    shouldBlock: () => false,
    onBlocked: () => {},
  });

  const routeRef = useRef<AppRoute>(route);
  routeRef.current = route;

  const setNavigationGuard = useCallback(
    (shouldBlock: () => boolean, onBlocked: (target: AppRoute) => void) => {
      guardRef.current = { shouldBlock, onBlocked };
    },
    [],
  );

  const navigate = useCallback((target: AppRoute, options?: NavigateOptions) => {
    if (target === routeRef.current) return;
    if (!options?.bypassGuard && guardRef.current.shouldBlock()) {
      guardRef.current.onBlocked(target);
      return;
    }
    window.location.hash = routeToHash(target);
    setRoute(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const next = parseHashRoute(window.location.hash);
      if (next === routeRef.current) return;
      if (guardRef.current.shouldBlock()) {
        // Restore previous hash without unmounting wizard or wiping RAM
        window.history.replaceState(null, '', routeToHash(routeRef.current));
        guardRef.current.onBlocked(next);
        return;
      }
      setRoute(next);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  return { route, navigate, setNavigationGuard };
}
