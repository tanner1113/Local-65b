export function currentAppPath(): string {
  return `${window.location.pathname}${window.location.search}`;
}

export function loginPathFor(nextPath = currentAppPath()): string {
  const safeNext = nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '/';
  return `/login?next=${encodeURIComponent(safeNext)}`;
}

export function redirectIfUnauthorized(status: number): boolean {
  if (status !== 401 || typeof window === 'undefined') {
    return false;
  }
  if (window.location.pathname === '/login') {
    return false;
  }
  window.location.assign(loginPathFor());
  return true;
}
