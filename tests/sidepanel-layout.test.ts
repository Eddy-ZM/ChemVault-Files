import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const appShellSource = readFileSync(new URL("../src/components/AppShell.astro", import.meta.url), "utf8");
const sidebarSource = readFileSync(new URL("../src/components/Sidebar.astro", import.meta.url), "utf8");
const clientSource = readFileSync(new URL("../src/scripts/chemvault-files.ts", import.meta.url), "utf8");
const stylesSource = readFileSync(new URL("../src/styles/chemvault-files.css", import.meta.url), "utf8");

describe("collapsible side panel layout", () => {
  it("starts with a readable sidebar and exposes topbar controls", () => {
    expect(appShellSource).toContain('data-cv-sidebar-collapsed="false"');
    expect(appShellSource).toContain('data-cv-inspector-collapsed="true"');
    expect(appShellSource).toContain("data-cv-sidebar-toggle");
    expect(appShellSource).toContain("data-cv-inspector-toggle");
    expect(appShellSource).toContain("data-cv-sidepanel-scrim");
    expect(appShellSource).toContain("data-cv-toast-region");
    expect(appShellSource).toContain("© 2026 ChemVault. All rights reserved.");
    expect(appShellSource).toContain("data-cv-footer-account");
    expect(appShellSource).toContain("data-cv-footer-access");
    expect(sidebarSource).toContain('id="file-sidebar"');
    expect(sidebarSource).toContain("data-cv-rail-label");
    expect(sidebarSource).toContain('data-cv-sidebar-action="upload"');
    expect(sidebarSource).toContain('data-cv-sidebar-action="new-folder"');
    expect(sidebarSource).toContain('data-cv-nav="recent"');
    expect(sidebarSource).toContain('data-cv-nav="shared"');
    expect(sidebarSource).not.toContain('aria-label="Create project"');
    expect(sidebarSource).not.toContain('aria-label="Create folder"');
    expect(sidebarSource).not.toContain("data-cv-new-tag");
    expect(appShellSource).toContain("data-cv-folder-modal");
  });

  it("keeps the workspace fluid while side panels collapse", () => {
    expect(stylesSource).toContain("--cv-sidebar-collapsed-width: 82px");
    expect(stylesSource).toContain('grid-template-columns: var(--cv-sidebar-width) minmax(0, 1fr) var(--cv-inspector-width)');
    expect(stylesSource).toContain('.files-shell[data-cv-sidebar-collapsed="true"] .files-workbench');
    expect(stylesSource).toContain('.files-shell[data-cv-inspector-collapsed="true"] .files-workbench');
    expect(stylesSource).toContain("@media (max-width: 1100px)");
    expect(stylesSource).toContain("@keyframes sidepanel-scrim-in");
    expect(stylesSource).toContain(".folder-children");
    expect(stylesSource).toMatch(/\.folder-children\s*\{[^}]*border-left: 1px solid var\(--line\)/);
    expect(stylesSource).toContain("--line: var(--cv-line)");
    expect(stylesSource).toContain(".sidebar__section--folders");
    expect(stylesSource).toContain("grid-template-rows: auto minmax(0, 1fr)");
    expect(stylesSource).toContain("overflow-y: auto");
    expect(stylesSource).toContain(".nav-row[aria-current=\"page\"]");
    expect(stylesSource).toContain(".sidebar-action--primary");
    expect(stylesSource).toContain(".files-shell[data-cv-sidebar-collapsed=\"true\"] .sidebar-action");
    expect(stylesSource).toContain(".files-shell[data-cv-sidebar-collapsed=\"true\"] .nav-row span");
    expect(stylesSource).toMatch(/\.nav-row span\s*\{[^}]*font-size: 12px/);
    expect(stylesSource).toContain("grid-template-rows: auto minmax(0, 1fr) auto");
    expect(stylesSource).toContain("height: 100dvh");
    expect(stylesSource).toContain(".files-footer");
    expect(stylesSource).toMatch(/\.files-footer\s*\{[^}]*font-size: 12px/);
    expect(stylesSource).toContain("@media (max-width: 980px)");
    expect(stylesSource).toMatch(/\.files-workbench\s*\{[^}]*position: relative/);
    expect(stylesSource).toMatch(/@media \(max-width: 1100px\)[\s\S]*?\.sidebar, \.inspector\s*\{[^}]*position: absolute;\s*inset-block: 0/);
    expect(appShellSource).toMatch(/<main class="files-workbench"[\s\S]*data-cv-sidepanel-scrim[^<]*<\/button>\s*<\/main>/);
    expect(stylesSource).toContain("overscroll-behavior: contain");
  });

  it("persists side panel state and reopens the inspector on file selection", () => {
    expect(clientSource).toContain("chemvault-files:sidebar-collapsed");
    expect(clientSource).toContain("readStoredBoolean(sidebarCollapsedStorageKey, false)");
    expect(clientSource).toContain("chemvault-files:inspector-collapsed");
    expect(clientSource).toContain("function updateSidePanels");
    expect(clientSource).toContain("function toggleSidebar");
    expect(clientSource).toContain("function toggleInspector");
    expect(clientSource).toContain('previousLayout !== "floating"');
    expect(clientSource).toContain("sidebarCollapsed = true");
    expect(clientSource).toContain('nextInspectorPanelCollapsed(inspectorCollapsed, "select-file")');
    expect(clientSource).toContain("function showToast");
    expect(clientSource).toContain("footerAccountLabel");
    expect(clientSource).toContain("[data-cv-footer-access]");
  });
});
