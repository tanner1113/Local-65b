export type RouteAccess = 'public' | 'authenticated' | 'officer';

const PUBLIC_ROUTES = new Set([
  'GET /api/health',
  'GET /api/auth/status',
  'POST /api/auth/login',
  'POST /api/auth/logout',
]);

const OFFICER_GET_PREFIXES = ['/api/remote/audit', '/api/pair/info', '/api/remote/tunnel-status', '/api/remote/access'];

const STEWARD_WRITE_PATTERNS: Array<{ method: string; pattern: RegExp }> = [
  { method: 'POST', pattern: /^\/api\/cabinets\/[^/]+\/drawers\/[^/]+\/files\/[^/]+\/documents$/ },
  { method: 'POST', pattern: /^\/api\/pdf\/from-images$/ },
  { method: 'POST', pattern: /^\/api\/inbox\/[^/]+\/file$/ },
  { method: 'POST', pattern: /^\/api\/scanner\/scan$/ },
  { method: 'POST', pattern: /^\/api\/scanner\/jobs\/[^/]+\/save$/ },
];

export function normalizeApiPath(url: string): string {
  const pathOnly = url.split('?')[0] ?? url;
  if (pathOnly.length > 1 && pathOnly.endsWith('/')) {
    return pathOnly.slice(0, -1);
  }
  return pathOnly;
}

export function classifyRoute(method: string, url: string): RouteAccess {
  const pathOnly = normalizeApiPath(url);
  if (!pathOnly.startsWith('/api/')) {
    return 'public';
  }
  const key = `${method.toUpperCase()} ${pathOnly}`;
  if (PUBLIC_ROUTES.has(key)) {
    return 'public';
  }
  if (method.toUpperCase() === 'GET' || method.toUpperCase() === 'HEAD') {
    if (OFFICER_GET_PREFIXES.some((prefix) => pathOnly === prefix || pathOnly.startsWith(`${prefix}/`))) {
      return 'officer';
    }
    return 'authenticated';
  }
  if (STEWARD_WRITE_PATTERNS.some((rule) => rule.method === method.toUpperCase() && rule.pattern.test(pathOnly))) {
    return 'authenticated';
  }
  return 'officer';
}

export function roleMayAccess(role: 'officer' | 'steward' | null, access: RouteAccess): boolean {
  if (access === 'public') {
    return true;
  }
  if (!role) {
    return false;
  }
  if (access === 'authenticated') {
    return role === 'officer' || role === 'steward';
  }
  return role === 'officer';
}
