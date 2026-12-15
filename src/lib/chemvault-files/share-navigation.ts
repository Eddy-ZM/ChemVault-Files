const pendingKey = "chemvault.files.pendingShare";
const lifetime = 10 * 60 * 1000;
type Tab = () => Pick<Storage, "getItem" | "removeItem" | "setItem">;

function validToken(value: unknown): value is string {
  return typeof value === "string" && /^(?:sh|preview)_[A-Za-z0-9_-]{1,128}$/.test(value);
}

// Only a private share that needs sign-in needs a temporary copy. Never send
// the link, filename or share token to the User Center in the return address.
export function rememberShare(tab: Tab, path: string, token: string, now = Date.now()): boolean {
  if (!validToken(token)) return false;
  try {
    tab().setItem(pendingKey, JSON.stringify({ path, token, savedAt: now }));
    return true;
  } catch {
    return false;
  }
}

export function readShareLink(url: URL, tab: Tab, now = Date.now()): { token: string; resumed: boolean } {
  const direct = [...url.searchParams.getAll("token"), ...new URLSearchParams(url.hash.slice(1)).getAll("token")];
  let pending = null;
  try {
    const store = tab();
    const raw = store.getItem(pendingKey);
    store.removeItem(pendingKey);
    if (raw && !url.search && !url.hash) pending = JSON.parse(raw);
  } catch {
    // Opening a complete link works even when the browser blocks storage.
  }
  if (direct.length === 1 && validToken(direct[0])) return { token: direct[0], resumed: false };
  if (pending?.path === url.pathname && validToken(pending.token) && Number.isFinite(pending.savedAt)
      && now >= pending.savedAt && now - pending.savedAt < lifetime) {
    return { token: pending.token, resumed: true };
  }
  return { token: "", resumed: false };
}
