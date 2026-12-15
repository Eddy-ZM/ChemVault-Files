import { formatBytes } from "../lib/chemvault-files/client-state";
import { readShareLink, rememberShare } from "../lib/chemvault-files/share-navigation";
import type { SharePublicResponse } from "../lib/chemvault-files/types";

export function bootChemVaultShare(): void {
  const root = document.querySelector<HTMLElement>("[data-cv-share-page]");
  if (!root || root.dataset.cvBooted === "true") return;
  root.dataset.cvBooted = "true";
  bindProtectedPreviewGuards();
  window.addEventListener("hashchange", () => void loadShare());
  void loadShare();
}

let shareRequest = 0;

async function loadShare(): Promise<void> {
  const container = document.querySelector<HTMLElement>("[data-cv-share-view]");
  if (!container) return;
  const request = ++shareRequest;
  const url = new URL(window.location.href);
  const tab = () => window.sessionStorage;
  const { token, resumed } = readShareLink(url, tab);
  setProtectedPreviewMode(false);
  if (!token) {
    container.innerHTML = renderShareError("Reopen the original share link to continue.");
    return;
  }
  if (token.startsWith("preview_")) {
    container.innerHTML = renderShareError("Local preview links are not public share links.");
    return;
  }

  const returnTo = url.origin + url.pathname;
  const api = new URL(`/api/shares/${encodeURIComponent(token)}`, url.origin);
  api.searchParams.set("returnTo", returnTo);
  container.innerHTML = '<p role="status">Checking share access…</p>';
  try {
    // Also upgrade old query links and restore the address after a one-time handoff.
    history.replaceState(history.state, "", `${returnTo}#token=${encodeURIComponent(token)}`);
    const response = await fetch(api, { referrerPolicy: "no-referrer", signal: AbortSignal.timeout(15000) });
    if (request !== shareRequest) return;
    if (response.status === 401) {
      const payload = (await response.json()) as { error?: { loginUrl?: string } };
      if (request !== shareRequest) return;
      if (!payload?.error?.loginUrl) throw new Error();
      const login = new URL(payload.error.loginUrl);
      const local = ["localhost", "127.0.0.1"].includes(login.hostname) && login.protocol === "http:";
      if ((!local && login.protocol !== "https:") || login.username || login.password) throw new Error();
      login.search = "";
      login.hash = "";
      if (!resumed && rememberShare(tab, url.pathname, token)) {
        login.searchParams.set("returnTo", returnTo);
        const link = document.createElement("a");
        link.referrerPolicy = "no-referrer";
        link.href = login.href;
        link.click();
        return;
      }
      container.innerHTML = renderShareError(
        "Sign in to open this private file.",
        "Use a new tab to sign in. Then return here and retry or reopen the original share link.",
        true, login.href
      );
    } else if (response.status === 403) {
      container.innerHTML = renderShareError(
        "This account does not have access to the shared file.",
        "Check which account you used or ask the file owner for access."
      );
    } else if (response.status === 404 || response.status === 410) {
      container.innerHTML = renderShareError("This share link is unavailable or has expired.");
    } else {
      if (!response.ok) throw new Error();
      const share = (await response.json()) as SharePublicResponse;
      if (request !== shareRequest) return;
      setProtectedPreviewMode(isProtectedSharePreview(share));
      container.innerHTML = renderShare(share);
    }
  } catch {
    if (request !== shareRequest) return;
    setProtectedPreviewMode(false);
    container.innerHTML = renderShareError("Could not open this file.", "Check your connection and try again.", true);
  }
  container.querySelector("[data-cv-share-retry]")?.addEventListener("click", () => void loadShare());
}

function renderShare(share: SharePublicResponse): string {
  return `
    <header class="share-view__header">
      <span class="file-type-icon" data-ext="${escapeAttr(extensionForName(share.file.displayName))}">${escapeHtml(extensionForName(share.file.displayName))}</span>
      <div>
        <h1>${escapeHtml(share.file.displayName)}</h1>
        <p>${escapeHtml(formatBytes(share.file.sizeBytes))} · expires ${escapeHtml(formatDate(share.share.expiresAt))}</p>
      </div>
      <span class="share-badge ${share.share.isPublic ? "share-badge--public" : ""}">${share.share.isPublic ? "Public link" : "ChemVault User sign-in required"}</span>
      ${
        share.downloadUrl
          ? `<a class="button button--primary" href="${escapeAttr(share.downloadUrl)}">Download</a>`
          : `<span class="share-badge">Read-only</span>`
      }
    </header>
    ${renderPreview(share)}
  `;
}

function renderPreview(share: SharePublicResponse): string {
  if (!share.previewUrl) {
    return `<div class="preview-empty">${fileIcon()}<strong>No inline preview</strong><span>${escapeHtml(share.file.mimeType || "file")}</span></div>`;
  }
  if (share.file.previewKind === "unsupported") {
    return `<div class="preview-empty">${fileIcon()}<strong>No inline preview</strong><span>${escapeHtml(share.file.mimeType || "file")}</span></div>`;
  }
  const protectedMode = isProtectedSharePreview(share);
  const protectedOverlay = protectedMode
    ? `<div class="protected-preview__overlay" aria-hidden="true"><span>Read-only preview · ${escapeHtml(share.share.token.slice(0, 12))}</span></div>`
    : "";
  const protectedClass = protectedMode ? " protected-preview" : "";
  if (share.file.previewKind === "image") {
    return `<figure class="preview-pane share-preview${protectedClass}" data-cv-protected-preview="${protectedMode ? "true" : "false"}"><img class="preview-image" src="${escapeAttr(share.previewUrl)}" alt="${escapeAttr(share.file.displayName)}" draggable="false" />${protectedOverlay}</figure>`;
  }
  const sandbox = protectedMode ? ` sandbox="allow-scripts allow-same-origin" referrerpolicy="no-referrer"` : "";
  const previewUrl = protectedMode && share.file.previewKind === "pdf" ? `${share.previewUrl}#toolbar=0&navpanes=0&view=FitH` : share.previewUrl;
  return `<section class="preview-pane share-preview${protectedClass}" data-cv-protected-preview="${protectedMode ? "true" : "false"}"><iframe class="preview-frame" src="${escapeAttr(previewUrl)}" title="${escapeAttr(share.file.displayName)} preview"${sandbox}></iframe>${protectedOverlay}</section>`;
}

export function isProtectedSharePreview(share: SharePublicResponse): boolean {
  return !share.share.isPublic && !share.downloadUrl;
}

function setProtectedPreviewMode(enabled: boolean): void {
  document.body.classList.toggle("share-body--protected", enabled);
  document.querySelector<HTMLElement>("[data-cv-share-page]")?.classList.toggle("is-protected-share", enabled);
}

function bindProtectedPreviewGuards(): void {
  document.addEventListener("contextmenu", (event) => {
    if (document.body.classList.contains("share-body--protected")) event.preventDefault();
  });
  document.addEventListener("dragstart", (event) => {
    if (document.body.classList.contains("share-body--protected")) event.preventDefault();
  });
  document.addEventListener("copy", (event) => {
    if (document.body.classList.contains("share-body--protected")) event.preventDefault();
  });
  window.addEventListener("keydown", (event) => {
    if (!document.body.classList.contains("share-body--protected")) return;
    const key = event.key.toLowerCase();
    if ((event.metaKey || event.ctrlKey) && ["c", "p", "s"].includes(key)) {
      event.preventDefault();
    }
    if (key === "printscreen") {
      event.preventDefault();
    }
  });
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(date);
}

function extensionForName(name: string): string {
  const extension = name.includes(".") ? name.split(".").pop() || "FILE" : "FILE";
  return extension.slice(0, 5).toUpperCase();
}

function renderShareError(
  message: string,
  hint = "Check the complete link or ask the file owner for a new one.",
  retry = false,
  signIn = ""
): string {
  return `<div class="share-error" role="alert">
    <h1>Shared file unavailable</h1>
    <p>${escapeHtml(message)}</p>
    <p>${escapeHtml(hint)}</p>
    ${signIn ? `<a class="button button--primary" href="${escapeAttr(signIn)}" rel="noopener noreferrer" target="_blank">Sign in (new tab)</a>` : ""}
    ${retry ? '<button type="button" class="button button--secondary" data-cv-share-retry>Retry</button>' : ""}
    <a class="button button--secondary" href="/files/">Open My files</a>
  </div>`;
}

function fileIcon(): string {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h6l4 4V20a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 6 20V5A1.5 1.5 0 0 1 7.5 3.5Zm6 0V8h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" /></svg>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeAttr(value: string): string {
  return escapeHtml(value);
}
