import {
  buildFileBrowserItems,
  buildFolderTree,
  createInitialLibrary,
  fileContentHold,
  fileAccessNotice,
  fileNeedsReview,
  formatBytes,
  formatShareUrl,
  getFolderDeletionScope,
  markFilesDeleted,
  mergeCompletedUploadFiles,
  mergeTags,
  normalizeActorEmail,
  previewKindForFile,
  reduceUploadQueue,
  resolveUploadFolderParts,
  resolveLibraryDisplay,
  splitUploadPath,
  sortFiles,
  summarizeFiles,
  userLoginUrl,
  type FileFilters,
  type FileBrowserItem,
  type FileQuickFilter,
  type FileSort,
  type UploadPathInfo,
  type UploadQueueItem,
} from "../lib/chemvault-files/client-state";
import {
  closeDelayForMotion,
  isTreeNodeExpanded,
  nextInspectorTabMotion,
  nextInspectorPanelCollapsed,
  nextModalMotionState,
  nextSidePanelCollapsed,
  nextWorkspaceView,
  toggleCollapsedId,
  type InspectorTab,
  type ModalMotionState,
  type TabMotionDirection,
  type WorkspaceView,
} from "../lib/chemvault-files/motion";
import {
  MULTIPART_UPLOAD_PART_SIZE_BYTES,
  assertUploadFileAllowed,
} from "../lib/chemvault-files/validation";
import type {
  ActorAccess,
  FileActivityRecord,
  FileRecord,
  FileScanStatus,
  FilePermissionLevel,
  FileRolePolicy,
  FileVisibility,
  FileShareListResponse,
  FileShareRecord,
  FolderRecord,
  LibraryResponse,
  ProjectRecord,
  ShareCreateResponse,
  TagRecord,
} from "../lib/chemvault-files/types";

interface HealthResponse {
  status: "ready" | "configuration-missing";
  api: string;
  d1: "online" | "missing";
  r2: "online" | "missing";
  environment: string;
  authStatus?: "authenticated" | "unauthenticated" | "forbidden";
  loginUrl?: string;
  actorEmail?: string | null;
  actorAccess?: ActorAccess | null;
}

type ShellAuthState = "checking" | "redirecting" | "ready";

interface InitUploadResponse {
  file: FileRecord;
  session: { id: string };
  upload: {
    mode: "direct" | "presigned" | "multipart";
    method: string;
    url: string;
    partSizeBytes?: number;
  };
}

interface MultipartCreateResponse {
  uploadId: string;
  partSizeBytes?: number;
}

interface MultipartUploadedPart {
  partNumber: number;
  etag: string;
}

interface ActivityResponse {
  activity: FileActivityRecord[];
}

interface InspectorAsyncState<T> {
  loading: boolean;
  data: T | null;
  error: string | null;
}

interface ShareUiState {
  loading: boolean;
  link: string | null;
  message: string | null;
  error: string | null;
  shares: FileShareRecord[] | null;
  listLoading: boolean;
  listError: string | null;
}

interface RolesResponse {
  roles: FileRolePolicy[];
  actorAccess: ActorAccess;
}

interface RoleSettingsState {
  loading: boolean;
  saving: boolean;
  error: string | null;
  message: string | null;
}

type SidebarNavKey = "all-files" | "recent" | "starred" | "shared" | "trash" | "storage" | "settings" | "failed" | "large";
type SidebarViewKey = SidebarNavKey | null;
type DriveTypeFilter = "all" | "image" | "document" | "spreadsheet" | "presentation" | "pdf" | "code" | "other";

interface DriveItemsResponse {
  files?: FileRecord[];
  folders?: FolderRecord[];
  items?: Array<{ type: "file"; file: FileRecord } | { type: "folder"; folder: FolderRecord }>;
}

interface TrashState {
  loading: boolean;
  loaded: boolean;
  error: string | null;
  files: FileRecord[];
  folders: FolderRecord[];
}

interface BrowserUploadSelection {
  file: File;
  relativePath?: string;
}

interface PreparedUploadTarget {
  queueId: string;
  file: File;
  displayName: string;
  queueName: string;
  pathInfo: UploadPathInfo;
}

interface BrowserLocationState {
  projectId: string | null;
  folderId: string | null;
}

interface FileBrowserNotice {
  message: string;
  tone: "info" | "error";
}

interface BrowserFileEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
}

interface BrowserFileSystemFileEntry extends BrowserFileEntry {
  file: (success: (file: File) => void, error?: (error: DOMException) => void) => void;
}

interface BrowserFileSystemDirectoryEntry extends BrowserFileEntry {
  createReader: () => {
    readEntries: (success: (entries: BrowserFileEntry[]) => void, error?: (error: DOMException) => void) => void;
  };
}

type FileActionMode = "rename" | "move" | "copy";

const seedProjects = [
  project("project_dossiers", "Dossiers", "dossiers", 10),
  project("project_methods", "Methods", "methods", 20),
  project("project_spectra", "Spectra", "spectra", 30),
  project("project_datasets", "Datasets", "datasets", 40),
  project("project_manuscripts", "Manuscripts", "manuscripts", 50),
];

const seedFolders = [
  folder("folder_spectra", "project_spectra", "NMR Archive", "nmr-archive", "/NMR Archive"),
  folder("folder_spectra_compound_14", "project_spectra", "Compound 14 NMR", "compound-14-nmr", "/NMR Archive/Compound 14 NMR", "folder_spectra"),
  folder("folder_spectra_reference_ir", "project_spectra", "Reference IR", "reference-ir", "/NMR Archive/Reference IR", "folder_spectra"),
  folder("folder_datasets", "project_datasets", "Experiment Runs", "experiment-runs", "/Experiment Runs"),
  folder("folder_datasets_kinetics", "project_datasets", "Kinetics Runs", "kinetics-runs", "/Experiment Runs/Kinetics Runs", "folder_datasets"),
  folder("folder_datasets_screen_042", "project_datasets", "Screen 042", "screen-042", "/Experiment Runs/Screen 042", "folder_datasets"),
];

const seedTags = [
  tag("tag_nmr", "NMR", "nmr", "#0071e3"),
  tag("tag_hplc", "HPLC", "hplc", null),
  tag("tag_ir", "IR", "ir", null),
  tag("tag_chiral", "Chiral", "chiral", null),
  tag("tag_dft", "DFT", "dft", null),
  tag("tag_kinetics", "Kinetics", "kinetics", null),
  tag("tag_pk_pd", "PK/PD", "pk-pd", null),
  tag("tag_raw_data", "Raw Data", "raw-data", "#1d7f42"),
  tag("tag_pdf", "PDF", "pdf", "#d70015"),
  tag("tag_screen", "Screen", "screen", null),
  tag("tag_si", "SI", "si", null),
  tag("tag_1h", "1H", "1h", null),
  tag("tag_13c", "13C", "13c", null),
];

const seedLibrary: LibraryResponse = {
  projects: seedProjects,
  folders: seedFolders,
  tags: seedTags,
  files: [
    file("file_seed_1", "project_spectra", "folder_spectra_compound_14", "2024-05-21_NMR_Compound_14.zip", "application/zip", 1331439861, ["NMR", "Raw Data"]),
    file("file_seed_2", "project_spectra", "folder_spectra_compound_14", "Compound_14_1H.jdx", "chemical/x-jcamp-dx", 13214592, ["NMR"]),
    file("file_seed_3", "project_spectra", "folder_spectra_compound_14", "Compound_14_13C.jdx", "chemical/x-jcamp-dx", 19188940, ["NMR"]),
    file("file_seed_4", "project_manuscripts", null, "NMR_Analysis_Report_Compound_14.pdf", "application/pdf", 1887436, ["PDF"]),
    file("file_seed_5", "project_datasets", "folder_datasets_kinetics", "kinetics_run_042_processed.csv", "text/csv", 47919923, ["Kinetics", "Raw Data"]),
    file("file_seed_6", "project_datasets", "folder_datasets_screen_042", "dataset_reaction_screen_042.h5", "application/x-hdf5", 2480343613, ["Raw Data", "Screen"]),
    file("file_seed_7", "project_datasets", "folder_datasets_screen_042", "failed_upload_package.zip", "application/zip", 3886942618, ["Raw Data"], "failed"),
    file("file_seed_8", "project_manuscripts", null, "Supplementary_Information.pdf", "application/pdf", 2516582, ["SI", "PDF"]),
    file("file_seed_9", "project_spectra", "folder_spectra_compound_14", "Compound_13_1H.jdx", "chemical/x-jcamp-dx", 11744051, ["NMR", "1H"]),
    file("file_seed_10", "project_spectra", "folder_spectra_reference_ir", "FTIR_Compound_14.dat", "application/octet-stream", 7025459, ["IR"]),
  ],
};

const emptyLibrary: LibraryResponse = {
  projects: [],
  folders: [],
  tags: [],
  files: [],
};

const seedUploadQueue: UploadQueueItem[] = [
  {
    id: "seed_upload_1",
    name: "2024-05-21_NMR_Compound_14.zip",
    sizeBytes: 1331439861,
    loadedBytes: 905379105,
    progress: 68,
    status: "uploading",
    message: "2m 18s left",
  },
  {
    id: "seed_upload_2",
    name: "kinetics_run_042_processed.csv",
    sizeBytes: 47919923,
    loadedBytes: 47919923,
    progress: 100,
    status: "complete",
    message: "Completed",
  },
];

const sidebarCollapsedStorageKey = "chemvault-files:sidebar-collapsed";
const inspectorCollapsedStorageKey = "chemvault-files:inspector-collapsed";
const toastDurationMs = 2200;
const browserPageSize = 50;

let library: LibraryResponse = createInitialLibrary(seedLibrary);
let filters: FileFilters = {
  search: "",
  projectId: null,
  folderId: null,
  tagSlug: null,
  quickFilter: null,
};
let browserHistory: BrowserLocationState[] = [{ projectId: null, folderId: null }];
let browserHistoryIndex = 0;
let collapsedProjectIds = new Set<string>();
let collapsedFolderIds = new Set<string>();
let selectedFileId: string | null = null;
let selectedFileIds = new Set<string>();
let uploadQueue: UploadQueueItem[] = [];
const completedUploadFiles = new Map<string, FileRecord>();
let deletingFolderIds = new Set<string>();
let fileBrowserNotice: FileBrowserNotice | null = null;
let configurationMissing = false;
let previewMode = false;
let libraryLoading = true;
let healthEnvironment = "local";
let authStatus: HealthResponse["authStatus"] = "unauthenticated";
let currentLoginUrl = "https://user.chemvault.science/login";
let currentActorEmail = "";
let currentActorAccess: ActorAccess = {
  actorEmail: currentActorEmail,
  roleId: "role_external",
  roleName: "Common_Out",
  permission: "none",
  canManageRoles: false,
};
let rolePolicies: FileRolePolicy[] = [];
let roleSettingsState: RoleSettingsState = { loading: false, saving: false, error: null, message: null };
let uploadVisibility: FileVisibility = "private";
let uploadRoleIds = new Set<string>(["role_internal", "role_external"]);
let fileSort: FileSort = { key: "modified", direction: "desc" };
let typeFilter: DriveTypeFilter = "all";
let viewMode: "list" | "grid" = "list";
let browserPage = 1;
let workspaceView: WorkspaceView = "library";
let sidebarView: SidebarViewKey = "all-files";
let inspectorTab: InspectorTab = "details";
let inspectorTabMotion: TabMotionDirection = "none";
let inspectorTabMotionSequence = 0;
let sidebarCollapsed = readStoredBoolean(sidebarCollapsedStorageKey, false);
let inspectorCollapsed = readStoredBoolean(inspectorCollapsedStorageKey, true);
const activityByFileId = new Map<string, InspectorAsyncState<FileActivityRecord[]>>();
const shareByFileId = new Map<string, ShareUiState>();
let trashState: TrashState = { loading: false, loaded: false, error: null, files: [], folders: [] };
let fileActionMode: FileActionMode | null = null;
let fileActionTargetId: string | null = null;
let fileActionSaving = false;
let toastTimer: number | null = null;

export function bootChemVaultFiles(): void {
  const shell = document.querySelector<HTMLElement>("[data-cv-shell]");
  if (!shell || shell.dataset.cvBooted === "true") return;

  shell.dataset.cvBooted = "true";
  setShellAuthState("checking");
  setAuthGateMessage("Checking Files access…");
  initializeRouteState();
  bindEvents();
  updateSidePanels();
  renderAccountIdentity();
  void loadRemoteState();
}

function readStoredBoolean(key: string, fallback: boolean): boolean {
  try {
    const value = window.localStorage.getItem(key);
    if (value === "true") return true;
    if (value === "false") return false;
  } catch {
    return fallback;
  }
  return fallback;
}

function initializeRouteState(): void {
  const routeView = sidebarViewFromPath(window.location.pathname);
  sidebarView = routeView;
  filters = { search: filters.search, projectId: null, folderId: null, tagSlug: null, quickFilter: null };
  if (routeView === "starred" || routeView === "shared") {
    filters.quickFilter = routeView;
  }
  if (routeView === "recent" || routeView === "trash") {
    viewMode = "list";
    fileSort = { key: "modified", direction: "desc" };
  }
  if (routeView === "storage" || routeView === "settings") {
    workspaceView = "insights";
  }
}

function sidebarViewFromPath(pathname: string): SidebarNavKey {
  if (pathname.includes("/files/recent")) return "recent";
  if (pathname.includes("/files/starred")) return "starred";
  if (pathname.includes("/files/shared")) return "shared";
  if (pathname.includes("/files/trash")) return "trash";
  if (pathname.includes("/files/settings")) return "settings";
  return "all-files";
}

function routeForSidebarNav(nav: SidebarNavKey): string | null {
  if (nav === "recent") return "/files/recent";
  if (nav === "starred") return "/files/starred";
  if (nav === "shared") return "/files/shared";
  if (nav === "trash") return "/files/trash";
  if (nav === "storage" || nav === "settings") return "/files/settings";
  if (nav === "all-files") return "/files";
  return null;
}

function writeStoredBoolean(key: string, value: boolean): void {
  try {
    window.localStorage.setItem(key, value ? "true" : "false");
  } catch {
    // State persistence is optional.
  }
}

function project(id: string, name: string, slug: string, sortOrder: number): ProjectRecord {
  const timestamp = "2026-06-11T00:00:00.000Z";
  return { id, name, slug, description: null, sortOrder, createdAt: timestamp, updatedAt: timestamp };
}

function folder(id: string, projectId: string, name: string, slug: string, path: string, parentId: string | null = null): FolderRecord {
  const timestamp = "2026-06-11T00:00:00.000Z";
  return { id, projectId, parentId, name, slug, path, createdAt: timestamp, updatedAt: timestamp };
}

function tag(id: string, name: string, slug: string, color: string | null): TagRecord {
  return { id, name, slug, color, createdAt: "2026-06-11T00:00:00.000Z" };
}

function file(
  id: string,
  projectId: string,
  folderId: string | null,
  displayName: string,
  mimeType: string | null,
  sizeBytes: number,
  tagNames: string[],
  status: FileRecord["status"] = "ready"
): FileRecord {
  const timestamp = "2026-05-21T10:41:00.000Z";
  const tags = tagNames.map((name) => {
    const existing = seedTags.find((entry) => entry.name === name);
    return existing ?? tag(`tag_${slugify(name)}`, name, slugify(name), null);
  });
  return {
    id,
    projectId,
    folderId,
    displayName,
    originalName: displayName,
    r2Key: `seed/${id}/${displayName}`,
    mimeType,
    sizeBytes,
    status,
    checksum: null,
    uploadSessionId: null,
    actorEmail: "owner@chemvault.science",
    downloadCount: 0,
    visibility: "public",
    roleIds: [],
    createdAt: timestamp,
    updatedAt: timestamp,
    deletedAt: null,
    tags,
  };
}

function bindEvents(): void {
  document.querySelector<HTMLButtonElement>("[data-cv-sidebar-toggle]")?.addEventListener("click", () => toggleSidebar());
  document.querySelector<HTMLButtonElement>("[data-cv-inspector-toggle]")?.addEventListener("click", () => toggleInspector());
  document.querySelector<HTMLButtonElement>("[data-cv-sidepanel-scrim]")?.addEventListener("click", () => closeFloatingSidePanels());
  window.addEventListener("resize", updateSidePanels);
  const folderPath = document.querySelector<HTMLElement>("[data-cv-file-browser-path]");
  if (folderPath && typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => {
      if (!folderPath.matches(":focus-within")) folderPath.scrollLeft = folderPath.scrollWidth;
    }).observe(folderPath);
  }
  window.addEventListener("popstate", () => {
    initializeRouteState();
    selectedFileId = null;
    selectedFileIds = new Set();
    browserPage = 1;
    if (sidebarView === "trash") void loadTrashItems();
    renderAll();
  });

  const searchInput = document.querySelector<HTMLInputElement>("[data-cv-search-input]");
  const shortcut = document.querySelector<HTMLElement>("[data-cv-search-shortcut]");
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform;
  const apple = /Mac|iPhone|iPad|iPod/i.test(platform);
  if (shortcut) shortcut.textContent = apple ? "Cmd K" : "Ctrl K";
  searchInput?.setAttribute("aria-keyshortcuts", apple ? "Meta+K Meta+/" : "Control+K Control+/");
  let searchOrigin: HTMLElement | null = null;
  searchInput?.addEventListener("blur", () => { searchOrigin = null; });
  document.querySelector<HTMLFormElement>("[data-cv-search-form]")?.addEventListener("submit", (event) => event.preventDefault());
  searchInput?.addEventListener("input", (event) => {
    fileBrowserNotice = null;
    const search = (event.currentTarget as HTMLInputElement).value;
    filters = { ...filters, search };
    sidebarView = search || filters.projectId || filters.folderId || filters.tagSlug || filters.quickFilter ? null : "all-files";
    browserPage = 1;
    renderFiles();
    renderInspector();
  });

  document.querySelector<HTMLElement>("[data-cv-workspace]")?.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const viewButton = target.closest<HTMLElement>("[data-cv-workspace-view-button]");
    if (viewButton) {
      workspaceView = nextWorkspaceView(workspaceView, viewButton.dataset.cvWorkspaceViewButton);
      updateWorkspaceView();
      return;
    }

    const historyButton = target.closest<HTMLButtonElement>("[data-cv-browser-history]");
    if (historyButton) {
      if (historyButton.disabled) return;
      navigateBrowserHistory(historyButton.dataset.cvBrowserHistory === "forward" ? 1 : -1);
      return;
    }

    const rootButton = target.closest<HTMLElement>("[data-cv-browser-root]");
    if (rootButton) {
      sidebarView = "all-files";
      navigateToBrowserLocation({ projectId: null, folderId: null });
      return;
    }

    if (handleFolderDeleteClick(event, target.closest<HTMLElement>("[data-cv-delete-folder-id]"))) return;

    const browserFolder = target.closest<HTMLElement>("[data-cv-browser-folder-id]");
    if (browserFolder?.dataset.cvBrowserFolderId) {
      sidebarView = null;
      navigateToBrowserLocation({
        projectId: browserFolder.dataset.cvBrowserProjectId || filters.projectId,
        folderId: browserFolder.dataset.cvBrowserFolderId,
      });
      return;
    }

    const browserProject = target.closest<HTMLElement>("[data-cv-browser-project-id]");
    if (browserProject?.dataset.cvBrowserProjectId) {
      sidebarView = null;
      navigateToBrowserLocation({ projectId: browserProject.dataset.cvBrowserProjectId, folderId: null });
      return;
    }

    const browserFile = target.closest<HTMLElement>("[data-cv-browser-file-id]");
    if (browserFile?.dataset.cvBrowserFileId) {
      selectedFileId = browserFile.dataset.cvBrowserFileId;
      selectedFileIds = new Set([selectedFileId]);
      revealInspectorForSelection();
      workspaceView = "library";
      renderFiles();
      renderInspector();
      updateWorkspaceView();
      return;
    }

    const quickFilter = target.closest<HTMLElement>("[data-cv-quick-filter]");
    if (!quickFilter || target.closest("[data-cv-file-panel]")) return;
    const next = quickFilter.dataset.cvQuickFilter || null;
    filters = {
      ...filters,
      quickFilter: next === filters.quickFilter ? null : (next as FileQuickFilter | null),
    };
    sidebarView = sidebarViewForQuickFilter(filters.quickFilter);
    fileBrowserNotice = null;
    workspaceView = "library";
    browserPage = 1;
    renderAll();
  });

  document.addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement | null;
    if (event.defaultPrevented || isImeEvent(event) || target?.closest("cv-products, cv-tools")) return;
    const modal = document.querySelector<HTMLElement>(".auth-modal:not([hidden])");
    if (modal) {
      if (event.key === "Escape") {
        event.preventDefault();
        if (modal.hasAttribute("data-cv-file-action-modal")) closeFileActionModal();
        else closeModal(modal);
      } else if (event.key === "Tab") {
        keepFocusWithin(modal, event);
      }
      return;
    }
    const floatingPanelOpen = isFloatingSidePanelLayout() && (!sidebarCollapsed || !inspectorCollapsed);
    if (floatingPanelOpen) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeFloatingSidePanels();
        return;
      }
      const panel = document.getElementById(sidebarCollapsed ? "file-inspector" : "file-sidebar");
      if (event.key === "Tab" && panel) keepFocusWithin(panel, event);
    }
    const tab = target?.closest<HTMLElement>('[role="tab"]');
    if (tab && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const tabs = [...tab.parentElement!.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
      const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 :
        (tabs.indexOf(tab as HTMLButtonElement) + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
      tabs[next]?.click();
      tabs[next]?.focus();
      return;
    }
    if (target?.matches("[data-cv-file-row]") && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      target.click();
      return;
    }
    if (target?.closest("button, a, summary") && !event.ctrlKey && !event.metaKey && event.key !== "Escape") return;
    if (searchInput && event.ctrlKey !== event.metaKey && !event.altKey && !event.shiftKey && !event.repeat &&
        ["k", "/"].includes(event.key.toLowerCase())) {
      if (floatingPanelOpen || !searchInput.getClientRects().length ||
          document.querySelector("dialog[open]") || document.querySelector("cv-products")?.shadowRoot?.querySelector("dialog[open]") ||
          event.composedPath().some((node) => node instanceof HTMLElement && (isTextInputTarget(node) || node.matches("dialog,[aria-modal=true]")))) return;
      event.preventDefault();
      searchOrigin = target;
      searchInput.focus();
      return;
    }
    if (searchInput && target === searchInput && event.key === "Escape" &&
        !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      if (event.repeat) return;
      if (searchInput.value) {
        searchInput.value = "";
        searchInput.dispatchEvent(new Event("input", { bubbles: true }));
      } else if (searchOrigin) {
        restoreSearchFocus(searchOrigin, searchInput);
      }
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "a" && !isTextInputTarget(target)) {
      event.preventDefault();
      const visibleFileIds = getSelectableVisibleFileIds();
      selectedFileIds = new Set(visibleFileIds);
      selectedFileId = visibleFileIds[0] ?? null;
      revealInspectorForSelection();
      renderFiles();
      renderInspector();
      return;
    }
    if ((event.key === "Delete" || event.key === "Backspace") && !isTextInputTarget(target)) {
      if (selectedFileIds.size || selectedFileId) {
        event.preventDefault();
        if (sidebarView === "trash" && selectedFileId) {
          void permanentlyDeleteTrashItem(selectedFileId);
        } else {
          void deleteSelectedFiles();
        }
      }
      return;
    }
    if (event.key === "Enter" && !isTextInputTarget(target)) {
      event.preventDefault();
      openSelectedFile();
      return;
    }
    if (event.key === "Escape" && !target?.closest("[data-cv-search-input]")) {
      if (selectedFileIds.size) {
        selectedFileIds = new Set();
        selectedFileId = null;
        renderFiles();
        renderInspector();
      }
    }
  });

  const fileInput = document.querySelector<HTMLInputElement>("[data-cv-file-input]");
  const folderInput = document.querySelector<HTMLInputElement>("[data-cv-folder-input]");
  if (folderInput) {
    folderInput.setAttribute("webkitdirectory", "");
    folderInput.setAttribute("directory", "");
  }
  document.querySelector<HTMLButtonElement>("[data-cv-new-folder-button]")?.addEventListener("click", () => openFolderModal());
  document.querySelector<HTMLButtonElement>("[data-cv-upload-button]")?.addEventListener("click", () => openUploadModal({ reset: true }));
  document.querySelector<HTMLButtonElement>("[data-cv-file-picker]")?.addEventListener("click", () => fileInput?.click());
  document.querySelector<HTMLButtonElement>("[data-cv-folder-picker]")?.addEventListener("click", () => folderInput?.click());
  document.querySelector<HTMLElement>("[data-cv-folder-modal]")?.addEventListener("submit", (event) => {
    const form = (event.target as HTMLElement).closest<HTMLFormElement>("[data-cv-folder-form]");
    if (!form) return;
    event.preventDefault();
    void createFolderFromModal(form);
  });
  document.querySelectorAll<HTMLElement>("[data-cv-folder-close]").forEach((element) => element.addEventListener("click", closeFolderModal));
  document.querySelector<HTMLElement>("[data-cv-upload-modal]")?.addEventListener("change", (event) => {
    const target = event.target as HTMLInputElement | null;
    if (!target) return;
    if (target.matches("[data-cv-upload-visibility]")) {
      uploadVisibility = target.value === "public" && currentActorAccess.canManageRoles ? "public" : target.value === "roles" ? "roles" : "private";
      renderUploadAccessControls();
      return;
    }
    if (target.matches("[data-cv-upload-role]")) {
      const roleId = target.value;
      if (target.checked) uploadRoleIds.add(roleId);
      else uploadRoleIds.delete(roleId);
      renderUploadAccessControls();
    }
  });
  fileInput?.addEventListener("change", () => {
    void handleFiles(fileInput.files);
    fileInput.value = "";
  });
  folderInput?.addEventListener("change", () => {
    void handleFiles(folderInput.files);
    folderInput.value = "";
  });

  const dropzone = document.querySelector<HTMLElement>("[data-cv-file-dropzone]");
  dropzone?.addEventListener("dragover", (event) => {
    event.preventDefault();
    dropzone.classList.add("is-dragover");
  });
  dropzone?.addEventListener("dragleave", () => dropzone.classList.remove("is-dragover"));
  dropzone?.addEventListener("drop", (event) => {
    event.preventDefault();
    dropzone.classList.remove("is-dragover");
    void handleDroppedUploads(event.dataTransfer);
  });

  document.querySelector<HTMLElement>("[data-cv-sidebar]")?.addEventListener("click", (event) => {
    const action = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-cv-sidebar-action]");
    if (action) {
      event.preventDefault();
      handleSidebarAction(action.dataset.cvSidebarAction);
      return;
    }

    const nav = (event.target as HTMLElement).closest<HTMLElement>("[data-cv-nav]");
    if (!nav) return;
    event.preventDefault();
    handleSidebarNavigation(nav.dataset.cvNav);
  });

  document.querySelector<HTMLElement>(".mobile-drive-nav")?.addEventListener("click", (event) => {
    const nav = (event.target as HTMLElement).closest<HTMLElement>("[data-cv-nav]");
    if (!nav) return;
    event.preventDefault();
    handleSidebarNavigation(nav.dataset.cvNav);
  });

  document.querySelector<HTMLElement>("[data-cv-folder-tree]")?.addEventListener("click", (event) => {
    if (handleFolderDeleteClick(event, (event.target as HTMLElement).closest<HTMLElement>("[data-cv-delete-folder-id]"))) return;

    const projectToggle = (event.target as HTMLElement).closest<HTMLElement>("[data-cv-toggle-project-id]");
    if (projectToggle?.dataset.cvToggleProjectId) {
      event.preventDefault();
      event.stopPropagation();
      collapsedProjectIds = toggleCollapsedId(collapsedProjectIds, projectToggle.dataset.cvToggleProjectId);
      renderSidebar();
      return;
    }

    const folderToggle = (event.target as HTMLElement).closest<HTMLElement>("[data-cv-toggle-folder-id]");
    if (folderToggle?.dataset.cvToggleFolderId) {
      event.preventDefault();
      event.stopPropagation();
      collapsedFolderIds = toggleCollapsedId(collapsedFolderIds, folderToggle.dataset.cvToggleFolderId);
      renderSidebar();
      return;
    }

    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-cv-project-id], [data-cv-folder-id]");
    if (!target) return;
    event.preventDefault();
    sidebarView = null;
    navigateToBrowserLocation({
      projectId: target.dataset.cvProjectId || null,
      folderId: target.dataset.cvFolderId || null,
    });
  });

  document.querySelector<HTMLElement>("[data-cv-tags]")?.addEventListener("click", (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-cv-tag-slug]");
    if (!target) return;
    filters = {
      ...filters,
      tagSlug: filters.tagSlug === target.dataset.cvTagSlug ? null : target.dataset.cvTagSlug || null,
    };
    fileBrowserNotice = null;
    browserPage = 1;
    closeSidebarAfterCompactAction();
    renderAll();
  });

  document.querySelector<HTMLElement>("[data-cv-active-filters]")?.addEventListener("click", (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-cv-clear-filters]");
    if (!target) return;
    filters = { ...filters, tagSlug: null, quickFilter: null };
    typeFilter = "all";
    sidebarView = filters.projectId || filters.folderId || filters.search ? null : "all-files";
    fileBrowserNotice = null;
    browserPage = 1;
    renderAll();
  });

  document.querySelector<HTMLElement>("[data-cv-file-table-body]")?.addEventListener("click", (event) => {
    const trashRestore = (event.target as HTMLElement).closest<HTMLElement>("[data-cv-trash-restore-id]");
    if (trashRestore?.dataset.cvTrashRestoreId) {
      event.preventDefault();
      event.stopPropagation();
      void restoreTrashItem(trashRestore.dataset.cvTrashRestoreId);
      return;
    }
    const trashPermanent = (event.target as HTMLElement).closest<HTMLElement>("[data-cv-trash-permanent-id]");
    if (trashPermanent?.dataset.cvTrashPermanentId) {
      event.preventDefault();
      event.stopPropagation();
      void permanentlyDeleteTrashItem(trashPermanent.dataset.cvTrashPermanentId);
      return;
    }
    const starButton = (event.target as HTMLElement).closest<HTMLElement>("[data-cv-star-file-id]");
    if (starButton?.dataset.cvStarFileId) {
      event.preventDefault();
      event.stopPropagation();
      void setFileStarred(starButton.dataset.cvStarFileId, starButton.dataset.cvStarValue === "true");
      return;
    }
    if (handleFolderDeleteClick(event, (event.target as HTMLElement).closest<HTMLElement>("[data-cv-delete-folder-id]"))) return;

    const row = (event.target as HTMLElement).closest<HTMLTableRowElement>("[data-cv-file-row]");
    if (!row) return;
    const kind = row.dataset.cvListKind ?? "file";
    if (kind !== "file") {
      sidebarView = null;
      navigateToBrowserLocation(
        {
          projectId: row.dataset.cvBrowserProjectId || null,
          folderId: row.dataset.cvBrowserFolderId || null,
        },
        { clearSelection: true }
      );
      return;
    }

    const checkbox = (event.target as HTMLElement).closest<HTMLInputElement>("input[type='checkbox']");
    if (checkbox) {
      toggleSelectedFile(row.dataset.cvFileId || null, checkbox.checked);
      revealInspectorForSelection();
      renderFiles();
      renderInspector();
      return;
    }

    selectedFileId = row.dataset.cvFileId || null;
    selectedFileIds = selectedFileId ? new Set([selectedFileId]) : new Set();
    revealInspectorForSelection();
    renderFiles();
    renderInspector();
  });

  document.querySelector<HTMLInputElement>("[data-cv-select-all]")?.addEventListener("change", (event) => {
    const checked = (event.currentTarget as HTMLInputElement).checked;
    const visibleFileIds = getSelectableVisibleFileIds();
    selectedFileIds = checked ? new Set(visibleFileIds) : new Set();
    selectedFileId = checked ? visibleFileIds[0] ?? null : null;
    revealInspectorForSelection();
    renderFiles();
    renderInspector();
  });

  (document.querySelector("[data-cv-type-filter]") as HTMLSelectElement | null)?.addEventListener("change", (event) => {
    const value = (event.currentTarget as HTMLSelectElement).value;
    typeFilter = driveTypeFilterFromValue(value);
    fileBrowserNotice = null;
    browserPage = 1;
    renderFiles();
    renderInspector();
  });

  document.querySelector<HTMLElement>("[data-cv-file-panel]")?.addEventListener("click", (event) => {
    const pageButton = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-cv-page]");
    if (pageButton) {
      if (pageButton.disabled) return;
      browserPage += pageButton.dataset.cvPage === "prev" ? -1 : 1;
      renderFiles();
      renderInspector();
      return;
    }

    const sortButton = (event.target as HTMLElement).closest<HTMLElement>("[data-cv-sort]");
    const trashRestore = (event.target as HTMLElement).closest<HTMLElement>("[data-cv-trash-restore-id]");
    if (trashRestore?.dataset.cvTrashRestoreId) {
      event.preventDefault();
      void restoreTrashItem(trashRestore.dataset.cvTrashRestoreId);
      return;
    }
    const trashPermanent = (event.target as HTMLElement).closest<HTMLElement>("[data-cv-trash-permanent-id]");
    if (trashPermanent?.dataset.cvTrashPermanentId) {
      event.preventDefault();
      void permanentlyDeleteTrashItem(trashPermanent.dataset.cvTrashPermanentId);
      return;
    }
    if (sortButton) {
      const key = sortButton.dataset.cvSort as FileSort["key"];
      fileSort = {
        key,
        direction: fileSort.key === key && fileSort.direction === "asc" ? "desc" : "asc",
      };
      browserPage = 1;
      renderFiles();
      return;
    }

    const quickFilter = (event.target as HTMLElement).closest<HTMLElement>("[data-cv-quick-filter]");
    if (quickFilter) {
      const next = quickFilter.dataset.cvQuickFilter || null;
      filters = {
        ...filters,
        quickFilter: next === filters.quickFilter ? null : (next as FileQuickFilter | null),
      };
      sidebarView = sidebarViewForQuickFilter(filters.quickFilter);
      fileBrowserNotice = null;
      browserPage = 1;
      renderAll();
      return;
    }

    const viewButton = (event.target as HTMLElement).closest<HTMLElement>("[data-cv-view-mode]");
    if (viewButton) {
      viewMode = viewButton.dataset.cvViewMode === "grid" ? "grid" : "list";
      browserPage = 1;
      renderFiles();
      return;
    }
  });

  document.querySelector<HTMLElement>("[data-cv-bulk-bar]")?.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    if (target.closest("[data-cv-bulk-clear]")) {
      selectedFileIds = new Set();
      selectedFileId = null;
      renderFiles();
      renderInspector();
      return;
    }
    if (target.closest("[data-cv-bulk-download]")) {
      void downloadSelectionManifest();
      return;
    }
    if (target.closest("[data-cv-bulk-tag]")) {
      applyLocalReviewTag();
      return;
    }
    if (target.closest("[data-cv-bulk-delete]")) {
      void deleteSelectedFiles();
    }
  });

  document.querySelector<HTMLElement>("[data-cv-inspector]")?.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    if (target.closest("[data-cv-inspector-close]")) {
      closeInspector();
      return;
    }

    const tabButton = target.closest<HTMLElement>("[data-cv-inspector-tab]");
    if (tabButton) {
      const nextTab = (tabButton.dataset.cvInspectorTab as InspectorTab) || "details";
      const transition = nextInspectorTabMotion(inspectorTab, nextTab, inspectorTabMotionSequence);
      inspectorTab = transition.tab;
      inspectorTabMotion = transition.direction;
      inspectorTabMotionSequence = transition.sequence;
      renderInspector();
      if (inspectorTab === "activity") void loadActivityForSelected();
      return;
    }

    if (target.closest("[data-cv-share-focus-button]")) {
      inspectorTab = "details";
      renderInspector();
      (document.querySelector("[data-cv-share-expiry]") as HTMLSelectElement | null)?.focus();
      return;
    }

    if (target.closest("[data-cv-copy-share]")) {
      void copySelectedShareLink();
      return;
    }

    const fileActionButton = target.closest<HTMLElement>("[data-cv-file-action-button]");
    if (fileActionButton?.dataset.cvFileActionButton) {
      openFileActionModal(fileActionButton.dataset.cvFileActionButton as FileActionMode);
      return;
    }

    const managedCopy = target.closest<HTMLElement>("[data-cv-copy-managed-share]");
    if (managedCopy?.dataset.cvShareToken) {
      void copyManagedShareLink(managedCopy.dataset.cvShareToken);
      return;
    }

    const managedDelete = target.closest<HTMLElement>("[data-cv-delete-share]");
    if (managedDelete?.dataset.cvShareToken) {
      void deleteManagedShare(managedDelete.dataset.cvShareToken);
    }
  });

  document.querySelector<HTMLElement>("[data-cv-inspector]")?.addEventListener("submit", (event) => {
    const form = (event.target as HTMLElement).closest<HTMLFormElement>("[data-cv-share-form]");
    if (form) {
      event.preventDefault();
      void createShareForSelected(form);
      return;
    }

    const updateForm = (event.target as HTMLElement).closest<HTMLFormElement>("[data-cv-share-update-form]");
    if (updateForm) {
      event.preventDefault();
      void updateManagedShare(updateForm);
    }
  });

  document.querySelector<HTMLElement>("[data-cv-inspector]")?.addEventListener("change", (event) => {
    const expirySelect = (event.target as HTMLElement).closest("[data-cv-share-expiry]") as HTMLSelectElement | null;
    if (expirySelect) syncShareCustomExpiry(expirySelect);
  });

  document.querySelector<HTMLElement>("[data-cv-role-modal]")?.addEventListener("submit", (event) => {
    const form = (event.target as HTMLElement).closest<HTMLFormElement>("[data-cv-role-form]");
    if (!form) return;
    event.preventDefault();
    void saveRoleSettings(form);
  });

  document.querySelector<HTMLButtonElement>("[data-cv-retry-access]")?.addEventListener("click", async (event) => {
    const retry = event.currentTarget as HTMLButtonElement;
    if (!configurationMissing || retry.disabled) return;
    retry.disabled = true;
    retry.textContent = "Retrying…";
    try {
      if (canReadCurrentAccess()) await reloadLibrary();
      else await loadRemoteState();
    } finally {
      retry.disabled = false;
      retry.textContent = "Retry";
      if (!retry.hidden) retry.focus();
    }
  });
  document.querySelector<HTMLElement>("[data-cv-account-button]")?.addEventListener("click", openAuthModal);
  document.querySelector<HTMLElement>("[data-cv-role-button]")?.addEventListener("click", openRoleModal);
  document.querySelector<HTMLButtonElement>("[data-cv-logout-button]")?.addEventListener("click", () => {
    void signOutCurrentUser();
  });
  document.querySelectorAll<HTMLElement>("[data-cv-auth-close]").forEach((element) => element.addEventListener("click", closeAuthModal));
  document.querySelectorAll<HTMLElement>("[data-cv-role-close]").forEach((element) => element.addEventListener("click", closeRoleModal));
  document.querySelectorAll<HTMLElement>("[data-cv-upload-close]").forEach((element) => element.addEventListener("click", closeUploadModal));
  document.querySelectorAll<HTMLElement>("[data-cv-file-action-close]").forEach((element) => element.addEventListener("click", closeFileActionModal));
  document.querySelector<HTMLFormElement>("[data-cv-file-action-form]")?.addEventListener("submit", (event) => {
    event.preventDefault();
    void submitFileAction();
  });

  document.querySelector<HTMLButtonElement>("[data-cv-download-button]")?.addEventListener("click", () => {
    const file = library.files.find((item) => item.id === selectedFileId);
    if (!file || fileContentHold(file) || !canReadCurrentAccess()) return;
    window.location.href = `/api/files/${encodeURIComponent(file.id)}/download`;
  });

  document.querySelector<HTMLButtonElement>("[data-cv-process-in-lab-button]")?.addEventListener("click", () => {
    openSelectedFileInLab();
  });

  document.querySelector<HTMLButtonElement>("[data-cv-delete-button]")?.addEventListener("click", () => {
    if (!selectedFileId) return;
    void deleteSelectedFile();
  });
}

function openSelectedFileInLab(): void {
  if (!selectedFileId) return;
  const selectedFile = library.files.find((entry) => entry.id === selectedFileId);
  if (!selectedFile || fileContentHold(selectedFile) || !canReadCurrentAccess()) return;

  const labUrl = new URL(
    import.meta.env.PUBLIC_CHEMVAULT_LAB_URL || "https://lab.chemvault.science/analyse",
  );
  labUrl.searchParams.set("source", "files");
  // Lab obtains the display name from the authorized download response.
  labUrl.searchParams.set("filesFileId", selectedFile.id);
  window.location.assign(labUrl.toString());
}

function handleFolderDeleteClick(event: Event, deleteButton: HTMLElement | null): boolean {
  const folderId = deleteButton?.dataset.cvDeleteFolderId;
  if (!folderId) return false;
  event.preventDefault();
  event.stopPropagation();
  void deleteFolder(folderId);
  return true;
}

function navigateToBrowserLocation(location: BrowserLocationState, options: { clearSelection?: boolean; history?: "push" | "replace" | "none" } = {}): void {
  fileBrowserNotice = null;
  const nextLocation = normalizeBrowserLocation(location);
  browserPage = 1;
  filters = {
    ...filters,
    projectId: nextLocation.projectId,
    folderId: nextLocation.folderId,
  };
  if (options.clearSelection ?? true) {
    selectedFileId = null;
    selectedFileIds = new Set();
  }
  if (options.history !== "none") {
    recordBrowserHistory(nextLocation, options.history ?? "push");
  }
  workspaceView = "library";
  closeSidebarAfterCompactAction();
  renderAll();
}

function navigateBrowserHistory(direction: 1 | -1): void {
  const nextIndex = browserHistoryIndex + direction;
  if (nextIndex < 0 || nextIndex >= browserHistory.length) return;
  browserHistoryIndex = nextIndex;
  navigateToBrowserLocation(browserHistory[browserHistoryIndex], { history: "none", clearSelection: true });
}

function recordBrowserHistory(location: BrowserLocationState, mode: "push" | "replace"): void {
  const nextLocation = normalizeBrowserLocation(location);
  const currentLocation = browserHistory[browserHistoryIndex] ?? { projectId: null, folderId: null };
  if (mode === "replace") {
    browserHistory[browserHistoryIndex] = nextLocation;
    return;
  }
  if (browserLocationsEqual(currentLocation, nextLocation)) return;
  browserHistory = browserHistory.slice(0, browserHistoryIndex + 1);
  browserHistory.push(nextLocation);
  browserHistoryIndex = browserHistory.length - 1;
}

function normalizeBrowserLocation(location: BrowserLocationState): BrowserLocationState {
  if (!location.folderId) {
    return { projectId: location.projectId, folderId: null };
  }
  const folderRecord = library.folders.find((entry) => entry.id === location.folderId) ?? null;
  return {
    projectId: folderRecord?.projectId ?? location.projectId,
    folderId: location.folderId,
  };
}

function browserLocationsEqual(left: BrowserLocationState, right: BrowserLocationState): boolean {
  return left.projectId === right.projectId && left.folderId === right.folderId;
}

async function loadRemoteState(): Promise<void> {
  setShellAuthState("checking");
  setAuthGateMessage("Checking Files access…");

  if (!shouldUseRemoteApi()) {
    configurationMissing = true;
    authStatus = "unauthenticated";
    currentLoginUrl = userLoginUrl(window.location.href);
    previewMode = true;
    renderHealth();
  } else {
    try {
      const health = await fetchJson<HealthResponse>(authAwareApiUrl("/api/health"), { signal: AbortSignal.timeout(15_000) });
      if (!health || !["ready", "configuration-missing"].includes(health.status)) throw new Error("Files status unavailable");
      configurationMissing = health.status !== "ready";
      healthEnvironment = health.environment || "local";
      authStatus = health.authStatus || (health.actorAccess ? "authenticated" : "unauthenticated");
      currentLoginUrl = health.loginUrl || userLoginUrl(window.location.href);
      currentActorEmail = normalizeActorEmail(health.actorEmail, "");
      currentActorAccess = normalizeActorAccess(health.actorAccess, currentActorEmail);
      renderAccountIdentity();
      renderHealth(health);
      if (authStatus === "unauthenticated" && healthEnvironment === "production" && currentLoginUrl) {
        setAuthGateMessage("Opening User Center…");
        setShellAuthState("redirecting");
        window.location.replace(currentLoginUrl);
        return;
      }
    } catch {
      configurationMissing = true;
      authStatus = "unauthenticated";
      currentActorEmail = "";
      currentActorAccess = normalizeActorAccess(null, "");
      currentLoginUrl = userLoginUrl(window.location.href);
      previewMode = false;
      renderHealth();
    }
  }

  if (!canReadCurrentAccess()) {
    library = createInitialLibrary(emptyLibrary);
    uploadQueue = [];
    libraryLoading = false;
    selectedFileId = null;
    selectedFileIds = new Set();
    renderAll();
    setShellAuthState("ready");
    return;
  }

  setAuthGateMessage("Loading your files…");
  try {
    const remoteLibrary = await readLibrary();
    const displayState = resolveLibraryDisplay({
      remoteLibrary,
      seedLibrary,
      environment: healthEnvironment,
      hostname: window.location.hostname,
    });
    configurationMissing = false;
    previewMode = displayState.previewMode;
    library = previewMode ? applyPreviewActorEmail(displayState.library) : displayState.library;
    uploadQueue = previewMode ? seedUploadQueue : [];
  } catch {
    configurationMissing = true;
    applyUnavailableLibraryFallback(false);
  }

  libraryLoading = false;
  selectedFileId = pickSelectedFileId();
  selectedFileIds = selectedFileId ? new Set([selectedFileId]) : new Set();
  renderAll();
  if (sidebarView === "trash") void loadTrashItems();
  setShellAuthState("ready");
}

async function readLibrary(): Promise<LibraryResponse> {
  const response = await fetchJson<LibraryResponse>("/api/library", { signal: AbortSignal.timeout(15_000) });
  if (![response?.files, response?.projects, response?.folders, response?.tags].every(Array.isArray)) {
    throw new Error("The file list could not be loaded.");
  }
  return response;
}

function shouldUseRemoteApi(): boolean {
  if (import.meta.env.PUBLIC_FILES_ENABLE_API === "true") return true;
  if ((window as typeof window & { CHEMVAULT_FILES_ENABLE_API?: boolean }).CHEMVAULT_FILES_ENABLE_API === true) return true;
  return !/^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname);
}

function applyPreviewActorEmail(source: LibraryResponse): LibraryResponse {
  return {
    ...source,
    files: source.files.map((fileRecord) => ({
      ...fileRecord,
      actorEmail:
        normalizeActorEmail(fileRecord.actorEmail) === "owner@chemvault.science"
          ? currentActorEmail
          : fileRecord.actorEmail,
    })),
  };
}

async function fetchJson<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init);
  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json") ? await response.json() : null;
  if (!response.ok) {
    const message = readErrorMessage(payload) || `${response.status} ${response.statusText}`;
    throw new Error(message);
  }
  if (payload && typeof payload === "object" && "error" in payload) {
    throw new Error(readErrorMessage(payload) || "Request failed");
  }
  return payload as T;
}

function authAwareApiUrl(path: string): string {
  const url = new URL(path, window.location.origin);
  url.searchParams.set("returnTo", window.location.href);
  return `${url.pathname}${url.search}`;
}

function readErrorMessage(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const error = (payload as { error?: { message?: unknown } }).error;
  return typeof error?.message === "string" ? error.message : null;
}

function renderAll(): void {
  updateSidePanels();
  renderAccountIdentity();
  renderSidebar();
  renderInsights();
  renderWorkspaceBoards();
  renderQueue();
  renderFiles();
  renderInspector();
  updateWorkspaceView();
}

function toggleSidebar(): void {
  sidebarCollapsed = nextSidePanelCollapsed(sidebarCollapsed, "toggle");
  if (!sidebarCollapsed && isFloatingSidePanelLayout()) inspectorCollapsed = true;
  writeStoredBoolean(sidebarCollapsedStorageKey, sidebarCollapsed);
  updateSidePanels();
}

function toggleInspector(): void {
  inspectorCollapsed = nextSidePanelCollapsed(inspectorCollapsed, "toggle");
  if (!inspectorCollapsed && isFloatingSidePanelLayout()) sidebarCollapsed = true;
  writeStoredBoolean(inspectorCollapsedStorageKey, inspectorCollapsed);
  updateSidePanels();
}

function closeFloatingSidePanels(): void {
  let changed = false;
  if (!sidebarCollapsed) {
    sidebarCollapsed = nextSidePanelCollapsed(sidebarCollapsed, "close");
    writeStoredBoolean(sidebarCollapsedStorageKey, sidebarCollapsed);
    changed = true;
  }
  if (!inspectorCollapsed) {
    inspectorCollapsed = nextSidePanelCollapsed(inspectorCollapsed, "close");
    writeStoredBoolean(inspectorCollapsedStorageKey, inspectorCollapsed);
    changed = true;
  }
  if (changed) updateSidePanels();
}

function closeSidebarAfterCompactAction(): void {
  if (!isFloatingSidePanelLayout() || sidebarCollapsed) return;
  sidebarCollapsed = nextSidePanelCollapsed(sidebarCollapsed, "close");
  writeStoredBoolean(sidebarCollapsedStorageKey, sidebarCollapsed);
}

function isFloatingSidePanelLayout(): boolean {
  return window.matchMedia?.("(max-width: 1100px)").matches ?? false;
}

function updateSidePanels(): void {
  const shell = document.querySelector<HTMLElement>("[data-cv-shell]");
  const sidebar = document.querySelector<HTMLElement>("[data-cv-sidebar]");
  const inspector = document.querySelector<HTMLElement>("[data-cv-inspector]");
  const sidebarToggle = document.querySelector<HTMLButtonElement>("[data-cv-sidebar-toggle]");
  const inspectorToggle = document.querySelector<HTMLButtonElement>("[data-cv-inspector-toggle]");
  const scrim = document.querySelector<HTMLButtonElement>("[data-cv-sidepanel-scrim]");
  const floating = isFloatingSidePanelLayout();
  const previousLayout = shell?.dataset.cvSidepanelLayout;

  if (floating && previousLayout !== "floating" && !sidebarCollapsed) {
    sidebarCollapsed = true;
  }

  shell?.setAttribute("data-cv-sidebar-collapsed", sidebarCollapsed ? "true" : "false");
  shell?.setAttribute("data-cv-inspector-collapsed", inspectorCollapsed ? "true" : "false");
  shell?.setAttribute("data-cv-sidepanel-layout", floating ? "floating" : "docked");

  const wasSidebarOpen = floating && sidebar?.dataset.cvSidebarState === "expanded";
  const wasInspectorOpen = floating && inspector?.getAttribute("aria-hidden") === "false";
  sidebar?.toggleAttribute("inert", floating && sidebarCollapsed);
  sidebar?.setAttribute("data-cv-sidebar-state", sidebarCollapsed ? "collapsed" : "expanded");

  inspector?.setAttribute("aria-hidden", inspectorCollapsed ? "true" : "false");
  inspector?.toggleAttribute("inert", inspectorCollapsed);

  if (sidebarToggle) {
    sidebarToggle.setAttribute("aria-expanded", sidebarCollapsed ? "false" : "true");
    sidebarToggle.setAttribute("aria-label", sidebarCollapsed ? "Open Library sidebar" : "Close Library sidebar");
    sidebarToggle.classList.toggle("is-active", !sidebarCollapsed);
  }
  if (inspectorToggle) {
    inspectorToggle.setAttribute("aria-expanded", inspectorCollapsed ? "false" : "true");
    inspectorToggle.setAttribute("aria-label", inspectorCollapsed ? "Open file inspector" : "Close file inspector");
    inspectorToggle.classList.toggle("is-active", !inspectorCollapsed);
  }
  if (scrim) {
    scrim.hidden = !floating || (sidebarCollapsed && inspectorCollapsed);
  }
  if (floating && previousLayout === "floating") {
    if (!sidebarCollapsed && !wasSidebarOpen) sidebar?.focus();
    else if (!inspectorCollapsed && !wasInspectorOpen) inspector?.querySelector<HTMLElement>("[data-cv-inspector-close]")?.focus();
    else if (sidebarCollapsed && inspectorCollapsed && wasSidebarOpen) sidebarToggle?.focus();
    else if (sidebarCollapsed && inspectorCollapsed && wasInspectorOpen) inspectorToggle?.focus();
  }
}

function showToast(message: string, tone: "success" | "error" | "info" = "success"): void {
  const region = document.querySelector<HTMLElement>("[data-cv-toast-region]");
  if (!region) return;
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  region.innerHTML = `<div class="toast toast--${tone}" role="status">${escapeHtml(message)}</div>`;
  toastTimer = window.setTimeout(() => {
    region.querySelector<HTMLElement>(".toast")?.setAttribute("data-cv-toast-state", "closing");
    toastTimer = window.setTimeout(() => {
      region.innerHTML = "";
      toastTimer = null;
    }, 180);
  }, toastDurationMs);
}

function setShellAuthState(state: ShellAuthState): void {
  const shell = document.querySelector<HTMLElement>("[data-cv-shell]");
  if (!shell) return;
  shell.dataset.cvAuthState = state;
  shell.setAttribute("aria-busy", state === "ready" ? "false" : "true");
}

function setAuthGateMessage(message: string): void {
  document.querySelectorAll<HTMLElement>("[data-cv-auth-gate-message]").forEach((element) => {
    element.textContent = message;
  });
}

function renderAccountIdentity(): void {
  const authenticated = authStatus === "authenticated" || authStatus === "forbidden";
  const email = authenticated ? normalizeActorEmail(currentActorEmail, "") : "";
  const label = email || (authStatus === "forbidden" ? "No file access" : "Sign in");
  const description = document.querySelector<HTMLElement>("[data-cv-account-description]");
  const continueButton = document.querySelector<HTMLButtonElement>("[data-cv-auth-close][data-cv-authenticated-only]");
  if (continueButton) continueButton.textContent = authStatus === "forbidden" ? "Close" : "Use this account";
  if (description) description.textContent = !authenticated
    ? "Sign in with ChemVault User to open your private files."
    : authStatus === "forbidden" ? "This account does not have access to Files."
    : "File actions are recorded with this account.";
  const notice = document.querySelector<HTMLElement>("[data-cv-access-notice]");
  const message = document.querySelector<HTMLElement>("[data-cv-access-message]");
  if (notice && message) {
    const state = fileAccessNotice(canReadCurrentAccess(), authStatus, configurationMissing && shouldUseRemoteApi());
    notice.hidden = state.action === "none";
    message.textContent = state.message;
    notice.querySelectorAll<HTMLElement>("[data-cv-login-link]").forEach(el => el.hidden = state.action !== "sign-in");
    notice.querySelectorAll<HTMLElement>("[data-cv-retry-access]").forEach(el => el.hidden = state.action !== "retry");
    notice.querySelectorAll<HTMLElement>("[data-cv-access-help]").forEach(el => el.hidden = state.action !== "support");
  }
  const initials = email ? initialsForEmail(email) : "CV";
  document.querySelectorAll<HTMLElement>("[data-cv-account-avatar], [data-cv-auth-avatar]").forEach((element) => {
    element.textContent = initials;
  });
  document.querySelectorAll<HTMLElement>("[data-cv-account-email]").forEach((element) => {
    element.textContent = label;
    element.title = email || label;
  });
  const footerAccountLabel = authenticated
    ? email || (authStatus === "forbidden" ? "ChemVault User verified" : "Signed in")
    : "Sign in required";
  const footerAccessLabel = authenticated
    ? authStatus === "forbidden"
      ? "No file access"
      : `${currentActorAccess.roleName} · ${permissionLabel(currentActorAccess.permission)}`
    : "ChemVault User required";
  document.querySelectorAll<HTMLElement>("[data-cv-footer-account]").forEach((element) => {
    element.textContent = footerAccountLabel;
    element.title = email || footerAccountLabel;
  });
  document.querySelectorAll<HTMLElement>("[data-cv-footer-access]").forEach((element) => {
    element.textContent = footerAccessLabel;
    element.title = footerAccessLabel;
  });
  document.querySelectorAll<HTMLInputElement>("[data-cv-auth-email]").forEach((element) => {
    element.value = email;
  });
  document.querySelectorAll<HTMLAnchorElement>("[data-cv-login-link]").forEach((element) => {
    element.href = currentLoginUrl || userLoginUrl(window.location.href);
  });
  document.querySelectorAll<HTMLElement>("[data-cv-authenticated-only]").forEach((element) => {
    element.hidden = !authenticated;
  });
  document.querySelectorAll<HTMLElement>("[data-cv-unauthenticated-only]").forEach((element) => {
    element.hidden = authenticated;
  });
  document.querySelectorAll<HTMLElement>("[data-cv-role-nav-permission]").forEach((element) => {
    element.textContent = permissionLabel(currentActorAccess.permission);
  });
  renderRoleSettings();
  renderUploadAccessControls();
  renderPermissionControls();
}

function renderPermissionControls(): void {
  const canWrite = canWriteCurrentAccess();
  const newFolderButton = document.querySelector<HTMLButtonElement>("[data-cv-new-folder-button]");
  const uploadButton = document.querySelector<HTMLButtonElement>("[data-cv-upload-button]");
  if (newFolderButton) {
    const target = folderCreationTarget();
    newFolderButton.disabled = !canWrite || !target;
    newFolderButton.title = !canWrite
      ? "Current role is read-only or no-read."
      : target
        ? `Create folder in ${target.label}`
        : "Open a project before creating a folder.";
  }
  if (uploadButton) {
    uploadButton.disabled = !canWrite;
    uploadButton.title = canWrite ? "" : "Current role is read-only or no-read.";
  }
  document.querySelectorAll<HTMLButtonElement>("[data-cv-sidebar-action='upload']").forEach((button) => {
    button.disabled = !canWrite;
    button.title = canWrite ? "Upload files or folders" : "Current role is read-only or no-read.";
  });
  document.querySelectorAll<HTMLButtonElement>("[data-cv-sidebar-action='new-folder']").forEach((button) => {
    const target = folderCreationTarget();
    button.disabled = !canWrite || !target;
    button.title = !canWrite
      ? "Current role is read-only or no-read."
      : target
        ? `Create folder in ${target.label}`
        : "Open a project before creating a folder.";
  });
  const roleSection = document.querySelector<HTMLElement>("[data-cv-role-section]");
  if (roleSection) roleSection.hidden = !currentActorAccess.canManageRoles;
}

function handleSidebarAction(action: string | undefined): void {
  if (action === "upload") {
    openUploadModal({ reset: true });
    closeSidebarAfterCompactAction();
    return;
  }
  if (action === "new-folder") {
    openFolderModal();
  }
}

function handleSidebarNavigation(value: string | undefined): void {
  const nav = sidebarNavFromValue(value);
  if (!nav) return;

  fileBrowserNotice = null;
  selectedFileId = null;
  selectedFileIds = new Set();
  browserPage = 1;
  workspaceView = "library";
  sidebarView = nav;

  if (nav === "all-files" || nav === "recent" || nav === "trash" || nav === "storage" || nav === "settings") {
    filters = { search: filters.search, projectId: null, folderId: null, tagSlug: null, quickFilter: null };
  } else {
    filters = { search: filters.search, projectId: null, folderId: null, tagSlug: null, quickFilter: nav as FileQuickFilter };
  }

  if (nav === "recent") {
    fileSort = { key: "modified", direction: "desc" };
    viewMode = "list";
  }
  if (nav === "storage" || nav === "settings") {
    workspaceView = "insights";
  }
  if (nav === "trash") {
    viewMode = "list";
    void loadTrashItems();
  }

  const nextRoute = routeForSidebarNav(nav);
  if (nextRoute && window.location.pathname !== nextRoute) {
    window.history.pushState({ chemvaultFilesView: nav }, "", nextRoute);
  }
  recordBrowserHistory({ projectId: null, folderId: null }, "push");
  closeSidebarAfterCompactAction();
  renderAll();
}

function sidebarNavFromValue(value: string | undefined): SidebarNavKey | null {
  return value === "all-files" ||
    value === "recent" ||
    value === "starred" ||
    value === "shared" ||
    value === "trash" ||
    value === "storage" ||
    value === "settings" ||
    value === "failed" ||
    value === "large"
    ? value
    : null;
}

function sidebarViewForQuickFilter(filter: FileQuickFilter | null | undefined): SidebarViewKey {
  if (filter === "shared" || filter === "starred" || filter === "failed" || filter === "large") return filter;
  if (filter) return null;
  return filters.projectId || filters.folderId || filters.search ? null : "all-files";
}

function renderRoleSettings(): void {
  const container = document.querySelector<HTMLElement>("[data-cv-role-settings]");
  if (!container) return;
  if (roleSettingsState.loading) {
    container.innerHTML = `<div class="role-settings__empty">Loading role permissions...</div>`;
    return;
  }
  const roles = visibleRolePolicies();
  const canManage = currentActorAccess.canManageRoles;
  const rows = roles.map((role) => renderRolePermissionRow(role, canManage)).join("");
  container.innerHTML = `
    <form class="role-settings__form" data-cv-role-form>
      <header>
        <div>
          <strong>Role permissions</strong>
          <span>${escapeHtml(currentActorAccess.roleName)} · ${escapeHtml(permissionLabel(currentActorAccess.permission))}</span>
        </div>
      </header>
      <div class="role-settings__rows">${rows}</div>
      ${roleSettingsState.error ? `<p class="form-status form-status--error">${escapeHtml(roleSettingsState.error)}</p>` : ""}
      ${roleSettingsState.message ? `<p class="form-status">${escapeHtml(roleSettingsState.message)}</p>` : ""}
      <button class="button button--secondary button--wide" type="submit" ${canManage && !roleSettingsState.saving ? "" : "disabled"}>${roleSettingsState.saving ? "Saving" : "Save role permissions"}</button>
    </form>
  `;
}

function renderRolePermissionRow(role: FileRolePolicy, canManage: boolean): string {
  const disabled = !canManage || role.scope === "owner";
  const active = role.id === currentActorAccess.roleId;
  return `
    <label class="role-permission-row${active ? " is-active" : ""}">
      <span>
        <strong>${escapeHtml(role.name)}</strong>
        <small>${escapeHtml(roleDescription(role))}</small>
      </span>
      <select name="permission:${escapeAttr(role.id)}" data-cv-role-permission data-cv-role-id="${escapeAttr(role.id)}" ${disabled ? "disabled" : ""}>
        ${permissionOption("none", role.permission)}
        ${permissionOption("read", role.permission)}
        ${permissionOption("write", role.permission)}
      </select>
    </label>
  `;
}

function permissionOption(value: FilePermissionLevel, selected: FilePermissionLevel): string {
  return `<option value="${value}" ${value === selected ? "selected" : ""}>${escapeHtml(permissionLabel(value))}</option>`;
}

function renderUploadAccessControls(): void {
  const container = document.querySelector<HTMLElement>("[data-cv-upload-access]");
  if (!container) return;
  syncUploadRoleSelection();
  const roles = selectableUploadRolePolicies();
  const roleControls = roles
    .map((role) => {
      const checked = uploadRoleIds.has(role.id);
      const disabled = uploadVisibility !== "roles";
      return `
        <label class="upload-access-role">
          <input type="checkbox" value="${escapeAttr(role.id)}" data-cv-upload-role ${checked ? "checked" : ""} ${disabled ? "disabled" : ""} />
          <span>
            <strong>${escapeHtml(role.name)}</strong>
            <small>${escapeHtml(roleDescription(role))}</small>
          </span>
        </label>
      `;
    })
    .join("");

  container.innerHTML = `
    <header>
      <div>
        <strong>Access and review</strong>
        <span>${currentActorAccess.canManageRoles ? "Uploads are accepted, then reviewed for content and application code before preview or download. Admins can publish files or choose any file role." : "Uploads are accepted, then reviewed for content and application code before preview or download. You can keep uploads private or limit them to your current role."}</span>
      </div>
    </header>
    <div class="upload-access-modes">
      <label>
        <input type="radio" name="uploadVisibility" value="private" data-cv-upload-visibility ${uploadVisibility === "private" ? "checked" : ""} />
        <span>Private</span>
      </label>
      ${
        currentActorAccess.canManageRoles
          ? `<label>
        <input type="radio" name="uploadVisibility" value="public" data-cv-upload-visibility ${uploadVisibility === "public" ? "checked" : ""} />
        <span>Public</span>
      </label>`
          : ""
      }
      <label>
        <input type="radio" name="uploadVisibility" value="roles" data-cv-upload-visibility ${uploadVisibility === "roles" ? "checked" : ""} />
        <span>Selected roles</span>
      </label>
    </div>
    <div class="upload-access-roles">${roleControls || `<div class="role-settings__empty">No file roles are available.</div>`}</div>
  `;
}

function renderHealth(health?: HealthResponse): void {
  const band = document.querySelector<HTMLElement>("[data-cv-status-band]");
  if (!band) return;

  const isReady = health?.status === "ready";
  const authLabel =
    health?.authStatus === "authenticated"
      ? "User signed in"
      : health?.authStatus === "forbidden"
        ? "No file access"
        : "Sign in required";
  const authState = health?.authStatus === "authenticated" ? "online" : "warning";
  const items = [
    { label: authLabel, state: authState, icon: true },
    { label: health?.r2 === "online" ? "R2 online" : "R2 missing", state: health?.r2 === "online" ? "online" : "warning" },
    { label: health?.d1 === "online" ? "D1 index" : "D1 missing", state: health?.d1 === "online" ? "online" : "warning" },
    { label: isReady ? "Ready" : "Configuration missing", state: isReady ? "online" : "warning", end: true },
  ];

  band.innerHTML = items
    .map(
      (item) => `
        <div class="status-item${item.end ? " status-item--end" : ""}">
          ${item.icon ? lockIcon() : ""}
          <span class="status-dot ${item.state === "warning" ? "status-dot--warning" : ""}"></span>
          <span class="status-item__text">${escapeHtml(item.label)}</span>
        </div>
      `
    )
    .join("");
}

function renderInsights(): void {
  const container = document.querySelector<HTMLElement>("[data-cv-insights]");
  const available = canReadCurrentAccess() && (!configurationMissing || previewMode);
  if (container) container.hidden = !available;
  if (!available || libraryLoading) {
    renderStorageMeter(null);
    if (container) {
      container.innerHTML = [
        insightCard("Visible file size", "Loading", "Reading the file index"),
        insightCard("Ready Files", "Loading", "Checking files"),
        insightCard("Needs Review", "Loading", "Checking uploads"),
        insightCard("Largest Object", "Loading", "Reading metadata"),
        insightCard("Latest Change", "Loading", "Reading activity"),
      ].join("");
    }
    return;
  }

  const activeFiles = library.files.filter((entry) => entry.status !== "deleted");
  const summary = summarizeFiles(activeFiles);
  renderStorageMeter(summary.totalBytes);
  if (!container) return;

  const reviewLabel = summary.failedCount ? "Check Review Flow" : "No issues in this index";
  const latestLabel = summary.latestFile ? summary.latestFile.displayName : "No visible activity";
  const largestLabel = summary.largestFile ? summary.largestFile.displayName : "No visible files";

  container.innerHTML = [
    insightCard("Visible file size", formatBytes(summary.totalBytes), `${fileCountLabel(activeFiles.length)} indexed`),
    insightCard("Ready Files", String(summary.readyCount), "Available to open"),
    insightCard("Needs Review", String(summary.failedCount), reviewLabel, summary.failedCount > 0),
    insightCard("Largest Object", summary.largestFile ? formatBytes(summary.largestFile.sizeBytes) : "0 B", largestLabel),
    insightCard("Latest Change", summary.latestFile ? formatDate(summary.latestFile.updatedAt) : "No changes", latestLabel),
  ].join("");
}

function renderStorageMeter(totalBytes: number | null): void {
  const caption = document.querySelector<HTMLElement>("[data-cv-storage-caption]");
  // The library is a window of recent records, including shared files.
  if (caption) caption.textContent = totalBytes === null
    ? libraryLoading ? "Checking files…" : "Unavailable"
    : `${formatBytes(totalBytes)} visible`;
}

function insightCard(label: string, value: string, detail: string, warning = false): string {
  return `
    <article class="insight-card${warning ? " insight-card--warning" : ""}">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
      <small>${escapeHtml(detail)}</small>
    </article>
  `;
}

function renderWorkspaceBoards(): void {
  renderFlowBoard();
  renderInsightsBoard();
}

function renderFlowBoard(): void {
  const lanes = document.querySelector<HTMLElement>("[data-cv-flow-lanes]");
  const timeline = document.querySelector<HTMLElement>("[data-cv-flow-timeline]");
  if (libraryLoading) {
    if (lanes) {
      lanes.innerHTML = [
        flowLane("Intake", "Loading", "Reading library", 0, "blue"),
        flowLane("Indexed", "Loading", "Reading D1", 0, "green"),
        flowLane("Review", "Loading", "Checking uploads", 0, "amber"),
        flowLane("Released", "Loading", "Checking access", 0, "teal"),
      ].join("");
    }
    if (timeline) timeline.innerHTML = `<li class="flow-empty">Loading activity...</li>`;
    return;
  }

  const activeFiles = library.files.filter((entry) => entry.status !== "deleted");
  const summary = summarizeFiles(activeFiles);
  const total = Math.max(activeFiles.length, 1);
  const releasedCount = activeFiles.filter((entry) => entry.visibility === "public" || entry.roleIds.length > 0).length;

  if (lanes) {
    lanes.innerHTML = [
      flowLane("Intake", String(activeFiles.length), "Files in vault", (activeFiles.length / total) * 100, "blue"),
      flowLane("Indexed", String(summary.readyCount), "Ready R2 objects", (summary.readyCount / total) * 100, "green"),
      flowLane("Needs review", String(summary.failedCount), "Pending review or blocked", (summary.failedCount / total) * 100, "amber"),
      flowLane("Released", String(releasedCount), "Access policy set", (releasedCount / total) * 100, "teal"),
    ].join("");
  }

  if (timeline) {
    const latestFiles = sortFiles(activeFiles, { key: "modified", direction: "desc" }).slice(0, 5);
    timeline.innerHTML = latestFiles.length
      ? latestFiles.map((fileRecord) => flowTimelineItem(fileRecord)).join("")
      : `<li class="flow-empty">No recent file activity.</li>`;
  }
}

function flowLane(label: string, value: string, detail: string, progress: number, tone: "blue" | "green" | "amber" | "teal"): string {
  const width = Math.max(5, Math.min(100, Math.round(progress)));
  return `
    <article class="flow-lane flow-lane--${tone}">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
      <small>${escapeHtml(detail)}</small>
      <div class="flow-lane__meter" aria-hidden="true"><span style="width: ${width}%"></span></div>
    </article>
  `;
}

function flowTimelineItem(fileRecord: FileRecord): string {
  const hold = fileContentHold(fileRecord);
  return `
    <li class="flow-event${hold ? " flow-event--warning" : ""}">
      <span class="flow-event__dot"></span>
      <div>
        <strong>${escapeHtml(fileRecord.displayName)}</strong>
        <small>${escapeHtml(typeLabel(fileRecord))} · ${formatBytes(fileRecord.sizeBytes)} · ${escapeHtml(formatDate(fileRecord.updatedAt))}</small>
      </div>
      <span>${escapeHtml(hold?.label ?? "Indexed")}</span>
    </li>
  `;
}

function renderInsightsBoard(): void {
  const container = document.querySelector<HTMLElement>("[data-cv-insights-board]");
  if (!container) return;
  if (libraryLoading || !canReadCurrentAccess() || (configurationMissing && !previewMode)) {
    container.innerHTML = `<div class="insight-board-empty">${libraryLoading ? "Loading file summary…" : "File summary unavailable."}</div>`;
    return;
  }

  const activeFiles = library.files.filter((entry) => entry.status !== "deleted");
  const summary = summarizeFiles(activeFiles);
  const projectRows = projectStorageRows(activeFiles);
  const tagRows = tagDistributionRows(activeFiles);
  const readyState = configurationMissing ? "Needs config" : "Ready";

  container.innerHTML = `
    <section class="storage-map" aria-label="Storage by project">
      <header>
        <h3>Visible size by project</h3>
        <span>${formatBytes(summary.totalBytes)}</span>
      </header>
      <div>${projectRows || `<p class="insight-board-empty">No files visible in this index.</p>`}</div>
    </section>
    <section class="tag-distribution" aria-label="Tag distribution">
      <header>
        <h3>Tag distribution</h3>
        <span>${tagRows ? "Top tags" : "No tags"}</span>
      </header>
      <div>${tagRows || `<p class="insight-board-empty">Tags appear after files are indexed.</p>`}</div>
    </section>
    <section class="readiness-grid" aria-label="Vault readiness">
      ${readinessCard("Access", canReadCurrentAccess() ? "Readable" : "No read", canReadCurrentAccess() ? "green" : "amber")}
      ${readinessCard("Write policy", canWriteCurrentAccess() ? "Writable" : "Read only", canWriteCurrentAccess() ? "blue" : "amber")}
      ${readinessCard("Index", readyState, configurationMissing ? "amber" : "green")}
      ${readinessCard("Review", `${summary.failedCount} pending`, summary.failedCount > 0 ? "amber" : "teal")}
    </section>
  `;
}

function projectStorageRows(files: FileRecord[]): string {
  const totalBytes = files.reduce((sum, entry) => sum + entry.sizeBytes, 0);
  return library.projects
    .map((projectRecord) => {
      const projectBytes = files.filter((entry) => entry.projectId === projectRecord.id).reduce((sum, entry) => sum + entry.sizeBytes, 0);
      return { projectRecord, projectBytes };
    })
    .filter((entry) => entry.projectBytes > 0)
    .sort((a, b) => b.projectBytes - a.projectBytes)
    .slice(0, 5)
    .map((entry) => {
      const width = totalBytes > 0 ? Math.max(3, Math.round((entry.projectBytes / totalBytes) * 100)) : 0;
      return `
        <article class="storage-map__row">
          <div>
            <strong>${escapeHtml(entry.projectRecord.name)}</strong>
            <span>${formatBytes(entry.projectBytes)}</span>
          </div>
          <div class="meter" aria-hidden="true"><span style="width: ${width}%"></span></div>
        </article>
      `;
    })
    .join("");
}

function tagDistributionRows(files: FileRecord[]): string {
  const counts = new Map<string, number>();
  files.forEach((fileRecord) => {
    fileRecord.tags.forEach((tagRecord) => counts.set(tagRecord.name, (counts.get(tagRecord.name) ?? 0) + 1));
  });
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([name, count]) => `<span class="tag-signal"><strong>${escapeHtml(name)}</strong><em>${count}</em></span>`)
    .join("");
}

function readinessCard(label: string, value: string, tone: "blue" | "green" | "amber" | "teal"): string {
  return `
    <article class="readiness-card readiness-card--${tone}">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
    </article>
  `;
}

function updateWorkspaceView(): void {
  const workspace = document.querySelector<HTMLElement>("[data-cv-workspace]");
  workspace?.setAttribute("data-cv-workspace-active", workspaceView);
  document.querySelectorAll<HTMLElement>("[data-cv-workspace-view-button]").forEach((button) => {
    const isActive = button.dataset.cvWorkspaceViewButton === workspaceView;
    button.tabIndex = isActive ? 0 : -1;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-selected", isActive ? "true" : "false");
  });
  document.querySelectorAll<HTMLElement>("[data-cv-workspace-view]").forEach((panel) => {
    const isActive = panel.dataset.cvWorkspaceView === workspaceView;
    panel.hidden = !isActive;
    panel.classList.toggle("is-active", isActive);
  });
}

function renderSidebar(): void {
  const heading = document.querySelector<HTMLElement>("[data-cv-workspace-title]");
  if (heading) heading.textContent = document.querySelector<HTMLElement>(
    `[data-cv-sidebar] [data-cv-nav="${sidebarView}"] span`
  )?.textContent || "Files";
  const folderTree = document.querySelector<HTMLElement>("[data-cv-folder-tree]");
  const tagsContainer = document.querySelector<HTMLElement>("[data-cv-tags]");
  const liveFiles = library.files.filter((entry) => entry.status !== "deleted");
  updateSidebarNavigation(liveFiles);
  if (folderTree) {
    folderTree.innerHTML = library.projects.map((projectRecord) => renderProject(projectRecord)).join("");
  }
  if (tagsContainer) {
    tagsContainer.innerHTML = library.tags.map((tagRecord) => renderTagButton(tagRecord)).join("");
  }
}

function updateSidebarNavigation(liveFiles: FileRecord[]): void {
  const counts: Record<SidebarNavKey, number> = {
    "all-files": liveFiles.length,
    recent: Math.min(5, liveFiles.length),
    starred: liveFiles.filter((entry) => entry.isStarred).length,
    shared: liveFiles.filter(isSharedFileRecord).length,
    trash: trashState.files.length + trashState.folders.length,
    storage: liveFiles.length,
    settings: 0,
    failed: liveFiles.filter(fileNeedsReview).length,
    large: liveFiles.filter((entry) => entry.sizeBytes >= 1024 ** 3).length,
  };

  document.querySelectorAll<HTMLElement>("[data-cv-nav]").forEach((element) => {
    const nav = sidebarNavFromValue(element.dataset.cvNav);
    const isActive = nav !== null && nav === sidebarView;
    element.setAttribute("aria-current", isActive ? "page" : "false");
    element.classList.toggle("is-active", isActive);
  });
  document.querySelectorAll<HTMLElement>("[data-cv-nav-count]").forEach((element) => {
    const nav = sidebarNavFromValue(element.dataset.cvNavCount);
    if (!nav) return;
    element.hidden = !canReadCurrentAccess() || configurationMissing;
    element.textContent = String(counts[nav]);
  });
  document.querySelectorAll<HTMLElement>("[data-cv-all-files-count]").forEach((element) => {
    element.hidden = !canReadCurrentAccess() || configurationMissing;
    element.textContent = String(counts["all-files"]);
  });
}

function isSharedFileRecord(fileRecord: FileRecord): boolean {
  const sharedStatus = "sharedStatus" in fileRecord ? (fileRecord as { sharedStatus?: "private" | "shared" | "public" }).sharedStatus : undefined;
  return (
    sharedStatus === "shared" ||
    sharedStatus === "public" ||
    fileRecord.visibility === "public" ||
    fileRecord.visibility === "roles"
  );
}

function renderProject(projectRecord: ProjectRecord): string {
  const count = library.files.filter((entry) => entry.projectId === projectRecord.id && entry.status !== "deleted").length;
  const isActive = filters.projectId === projectRecord.id && !filters.folderId;
  const childNodes = buildFolderTree(projectRecord.id, library.folders, library.files);
  const hasChildren = childNodes.length > 0;
  const isExpanded = isTreeNodeExpanded(collapsedProjectIds, projectRecord.id);
  const children = childNodes.map((node) => renderFolderNode(projectRecord.id, node)).join("");

  return `
    <li>
      <div class="folder-row-shell">
        ${hasChildren ? renderTreeToggle("project", projectRecord.id, projectRecord.name, isExpanded) : renderTreeTogglePlaceholder()}
        <a class="folder-row${isActive ? " is-active" : ""}" href="#" data-cv-project-id="${escapeAttr(projectRecord.id)}">
          ${folderIcon()}
          <span>${escapeHtml(projectRecord.name)}</span>
          <strong>${count}</strong>
        </a>
      </div>
      ${hasChildren ? `<div class="folder-children" data-cv-expanded="${isExpanded ? "true" : "false"}"><ul>${children}</ul></div>` : ""}
    </li>
  `;
}

function renderFolderNode(projectId: string, node: ReturnType<typeof buildFolderTree>[number]): string {
  const hasChildren = node.children.length > 0;
  const isExpanded = isTreeNodeExpanded(collapsedFolderIds, node.folder.id);
  const canDelete = canDeleteFolderNode();
  return `
    <li>
      <div class="folder-row-wrap${canDelete ? " folder-row-wrap--deletable" : ""}">
        <div class="folder-row-shell folder-row-shell--child" style="--folder-depth: ${node.depth}">
          ${hasChildren ? renderTreeToggle("folder", node.folder.id, node.folder.name, isExpanded) : renderTreeTogglePlaceholder()}
          <a class="folder-row folder-row--child${filters.folderId === node.folder.id ? " is-active" : ""}" href="#" data-cv-project-id="${escapeAttr(projectId)}" data-cv-folder-id="${escapeAttr(node.folder.id)}">
            ${folderIcon()}
            <span>${escapeHtml(node.folder.name)}</span>
            <strong>${node.totalFileCount}</strong>
          </a>
        </div>
        ${
          canDelete
            ? renderFolderDeleteButton(node.folder.id, node.folder.name, "folder-delete-button")
            : ""
        }
      </div>
      ${hasChildren ? `<div class="folder-children" data-cv-expanded="${isExpanded ? "true" : "false"}"><ul>${node.children.map((child) => renderFolderNode(projectId, child)).join("")}</ul></div>` : ""}
    </li>
  `;
}

function renderTreeToggle(kind: "project" | "folder", id: string, name: string, isExpanded: boolean): string {
  const dataAttribute = kind === "project" ? "data-cv-toggle-project-id" : "data-cv-toggle-folder-id";
  const action = isExpanded ? "Collapse" : "Expand";
  return `
    <button class="folder-toggle" type="button" aria-expanded="${isExpanded ? "true" : "false"}" aria-label="${action} ${escapeAttr(name)}" ${dataAttribute}="${escapeAttr(id)}">
      ${chevronIcon("down")}
    </button>
  `;
}

function renderTreeTogglePlaceholder(): string {
  return `<span class="folder-toggle folder-toggle--placeholder" aria-hidden="true">${chevronIcon("right")}</span>`;
}

function canDeleteFolderNode(): boolean {
  return canWriteCurrentAccess();
}

function renderTagButton(tagRecord: TagRecord): string {
  const count = library.files.filter((entry) => entry.tags.some((fileTag) => fileTag.slug === tagRecord.slug)).length;
  return `
    <button class="tag-pill${filters.tagSlug === tagRecord.slug ? " is-active" : ""}" type="button" data-cv-tag-slug="${escapeAttr(tagRecord.slug)}">
      <span>${escapeHtml(tagRecord.name)}</span>
      <strong>${count}</strong>
    </button>
  `;
}

function renderQueue(): void {
  const uploadTitle = document.querySelector<HTMLElement>("[data-cv-upload-title]");
  const uploadList = document.querySelector<HTMLElement>("[data-cv-upload-list]");
  if (uploadTitle) uploadTitle.textContent = uploadQueue.length ? `Upload Queue (${uploadQueue.length})` : "Upload Queue";
  if (!uploadList) return;

  if (uploadQueue.length === 0) {
    uploadList.innerHTML = `<li class="upload-row upload-row--empty">Ready for direct R2 upload. Drop files above to start.</li>`;
    return;
  }

  uploadList.innerHTML = uploadQueue
    .map((item) => {
      const ext = extensionForName(item.name);
      const isPending = item.status === "pending";
      const isQueued = item.status === "queued";
      const isUploading = item.status === "uploading";
      const isComplete = item.status === "complete";
      const isFailed = item.status === "failed";
      const statusText = isFailed
        ? item.message || "Failed"
        : isComplete
          ? item.message || "Completed"
          : isPending
            ? "Pending"
            : isQueued
              ? "Queued"
              : `${item.progress}%`;
      const detailText = item.message || (isPending ? "Waiting to start" : isQueued ? "Preparing" : isUploading ? "Uploading" : "");
      const statusMarkup = isComplete
        ? `<span class="upload-row__status upload-row__status--complete">${checkIcon()}<span>${escapeHtml(statusText)}</span></span>`
        : `<span class="upload-row__status${isFailed ? " upload-row__status--failed" : ""}"><span class="upload-row__status-text">${escapeHtml(statusText)}</span>${
            detailText ? `<small>${escapeHtml(detailText)}</small>` : ""
          }</span>`;
      return `
        <li class="upload-row upload-row--${escapeAttr(item.status)}${isFailed ? " is-failed" : ""}" data-cv-upload-row>
          <span class="file-type-icon" data-ext="${escapeAttr(ext)}">${escapeHtml(ext)}</span>
          <span class="upload-row__name">${escapeHtml(item.name)}</span>
          <span class="upload-row__size">${formatBytes(item.sizeBytes)}</span>
          ${
            isComplete
              ? `<span class="upload-row__bar upload-row__bar--complete" aria-hidden="true"><span></span></span>`
              : `<span class="progress" role="progressbar" aria-valuenow="${item.progress}" aria-valuemin="0" aria-valuemax="100"><span style="width: ${item.progress}%"></span></span>`
          }
          ${statusMarkup}
          <button class="ghost-icon" type="button" aria-label="Upload queue item">
            ${isFailed ? warningIcon() : closeIcon()}
          </button>
        </li>
      `;
    })
    .join("");
}

function renderFiles(): void {
  const filesTitle = document.querySelector<HTMLElement>("[data-cv-files-title]");
  const activeFilters = document.querySelector<HTMLElement>("[data-cv-active-filters]");
  const body = document.querySelector<HTMLElement>("[data-cv-file-table-body]");
  const listRegion = document.querySelector<HTMLElement>("[data-cv-list-region]");
  const fileBrowserGrid = document.querySelector<HTMLElement>("[data-cv-file-browser-grid]");
  const selectionSummary = document.querySelector<HTMLElement>("[data-cv-selection-summary]");
  const pageSummary = document.querySelector<HTMLElement>("[data-cv-page-summary]");
  const bulkBar = document.querySelector<HTMLElement>("[data-cv-bulk-bar]");
  const bulkSummary = document.querySelector<HTMLElement>("[data-cv-bulk-summary]");
  const selectAll = document.querySelector<HTMLInputElement>("[data-cv-select-all]");
  const allListItems = viewMode === "list" ? getBrowserItemsForListView() : getCurrentBrowserItems();
  const sortedListItems = viewMode === "list" ? pagedBrowserItems(allListItems) : allListItems;
  const pageButtons = document.querySelectorAll<HTMLButtonElement>("[data-cv-page]");
  const visibleFileItems = sortedListItems.filter((entry): entry is FileBrowserItem & { kind: "file" } => entry.kind === "file");
  const visibleFiles = visibleFileItems.map((entry) => entry.file);
  const visibleIds = new Set(visibleFiles.map((entry) => entry.id));

  selectedFileIds = new Set(Array.from(selectedFileIds).filter((id) => visibleIds.has(id)));

  if (selectedFileId && !visibleIds.has(selectedFileId)) {
    selectedFileId = selectedFileIds.values().next().value ?? visibleFiles[0]?.id ?? null;
  }
  if (!selectedFileId) {
    selectedFileId = selectedFileIds.values().next().value ?? visibleFiles[0]?.id ?? null;
  }

  const canShowCounts = canReadCurrentAccess() && !configurationMissing && !libraryLoading;
  const sectionLabel = sidebarView === "trash" ? "Recycle Bin" : "Items";
  if (filesTitle) filesTitle.textContent = canShowCounts ? `${sectionLabel} (${allListItems.length})` : sectionLabel;
  if (pageSummary) pageSummary.hidden = !canShowCounts && !libraryLoading;
  if (selectionSummary) selectionSummary.textContent = selectedFileIds.size ? `${selectedFileIds.size} selected` : "No files checked";
  if (pageSummary)
    pageSummary.textContent = libraryLoading
      ? "Loading"
      : allListItems.length
        ? `${(browserPage - 1) * browserPageSize + 1}-${Math.min(browserPage * browserPageSize, allListItems.length)} of ${allListItems.length}`
        : "0 files";
  pageButtons.forEach((button) => {
    const totalPages = Math.max(1, Math.ceil(allListItems.length / browserPageSize));
    const direction = button.dataset.cvPage;
    button.disabled = libraryLoading || viewMode !== "list" || allListItems.length <= browserPageSize || (direction === "prev" ? browserPage <= 1 : browserPage >= totalPages);
  });
  if (activeFilters) activeFilters.innerHTML = renderActiveFilters();
  if (bulkBar) bulkBar.hidden = selectedFileIds.size === 0;
  const bulkDownload = bulkBar?.querySelector<HTMLButtonElement>("[data-cv-bulk-download]");
  const unavailable = library.files.some((file) => selectedFileIds.has(file.id) && fileContentHold(file));
  const downloadReason = unavailable ? "Only ready files can be downloaded." : "";
  if (bulkDownload) {
    bulkDownload.disabled = !canReadCurrentAccess() || !selectedFileIds.size || unavailable;
    bulkDownload.title = downloadReason;
  }
  const bulkDelete = bulkBar?.querySelector<HTMLButtonElement>("[data-cv-bulk-delete]");
  const deleteReason = !canWriteCurrentAccess()
    ? "Delete requires write access."
    : selectedFileIds.size && !visibleFiles.some((file) => selectedFileIds.has(file.id) && file.status !== "deleted")
      ? "Already in the Recycle Bin."
      : "";
  if (bulkDelete) {
    bulkDelete.disabled = !selectedFileIds.size || Boolean(deleteReason);
    bulkDelete.title = deleteReason;
  }
  if (bulkSummary) {
    const count = `${fileCountLabel(selectedFileIds.size)} selected`;
    bulkSummary.textContent = [count, downloadReason, deleteReason].filter(Boolean).join(" · ");
  }
  if (selectAll) {
    const visibleFileIds = visibleFileItems.map((entry) => entry.id);
    selectAll.disabled = visibleFileIds.length === 0;
    selectAll.checked = visibleFileIds.length > 0 && visibleFileIds.every((entryId) => selectedFileIds.has(entryId));
    selectAll.indeterminate = selectedFileIds.size > 0 && !selectAll.checked;
  }
  updateSortButtons();
  updateQuickFilterButtons();
  updateViewModeButtons();
  updateTypeFilterControl();
  renderFileBrowser();

  const isGridView = viewMode === "grid";
  if (fileBrowserGrid) fileBrowserGrid.hidden = !isGridView;
  if (listRegion) listRegion.hidden = isGridView;

  if (body && !listRegion?.hidden) {
    body.innerHTML = libraryLoading
      ? `<tr><td colspan="8"><div class="empty-state">Loading file index...</div></td></tr>`
      : sortedListItems.length
        ? sortedListItems.map((item) => (sidebarView === "trash" ? renderTrashListRow(item) : renderFileListRow(item))).join("")
        : `<tr><td colspan="8"><div class="empty-state">${escapeHtml(emptyFilesLabel())}</div></td></tr>`;
  }
}

function renderFileBrowser(): void {
  const path = document.querySelector<HTMLElement>("[data-cv-file-browser-path]");
  const summary = document.querySelector<HTMLElement>("[data-cv-file-browser-summary]");
  const grid = document.querySelector<HTMLElement>("[data-cv-file-browser-grid]");
  updateBrowserHistoryButtons();
  if (summary) {
    const notice = libraryLoading ? null : fileBrowserNotice;
    summary.hidden = !notice && !libraryLoading && (!canReadCurrentAccess() || configurationMissing);
    summary.textContent = libraryLoading ? "Loading" : notice?.message ?? fileBrowserSummary();
    summary.classList.toggle("file-browser__summary--info", notice?.tone === "info");
    summary.classList.toggle("file-browser__summary--error", notice?.tone === "error");
  }
  if (path) {
    path.innerHTML = renderFileBrowserPath();
    // Keep the current folder in view without moving the entire workspace.
    path.scrollLeft = path.scrollWidth;
  }
  if (!grid) return;

  if (libraryLoading) {
    grid.innerHTML = `<div class="empty-state">Loading file browser...</div>`;
    return;
  }

  const items = getCurrentBrowserItems();
  grid.innerHTML = items.length
    ? items.map((item) => (sidebarView === "trash" ? renderTrashBrowserItem(item) : renderFileBrowserItem(item))).join("")
    : `<div class="empty-state">${escapeHtml(emptyFilesLabel())}</div>`;
}

function updateBrowserHistoryButtons(): void {
  const backButton = document.querySelector<HTMLButtonElement>("[data-cv-browser-history='back']");
  const forwardButton = document.querySelector<HTMLButtonElement>("[data-cv-browser-history='forward']");
  if (backButton) backButton.disabled = browserHistoryIndex <= 0;
  if (forwardButton) forwardButton.disabled = browserHistoryIndex >= browserHistory.length - 1;
}

function renderFileBrowserPath(): string {
  if (sidebarView === "trash") {
    return `<button type="button" data-cv-browser-root>My Files</button><span aria-hidden="true">/</span><button type="button" data-cv-nav="trash">Recycle Bin</button>`;
  }
  const activeFolder = filters.folderId ? library.folders.find((folderRecord) => folderRecord.id === filters.folderId) ?? null : null;
  const activeProjectId = filters.projectId ?? activeFolder?.projectId ?? null;
  const activeProject = activeProjectId ? library.projects.find((projectRecord) => projectRecord.id === activeProjectId) ?? null : null;
  const parts = [`<button type="button" data-cv-browser-root>My files</button>`];

  if (activeProject) {
    parts.push(
      `<span aria-hidden="true">/</span><button type="button" data-cv-browser-project-id="${escapeAttr(activeProject.id)}">${escapeHtml(activeProject.name)}</button>`
    );
  }

  for (const folderRecord of activeFolder ? folderAncestry(activeFolder.id) : []) {
    parts.push(
      `<span aria-hidden="true">/</span><button type="button" data-cv-browser-project-id="${escapeAttr(folderRecord.projectId)}" data-cv-browser-folder-id="${escapeAttr(folderRecord.id)}">${escapeHtml(folderRecord.name)}</button>`
    );
  }

  return parts.join("");
}

function folderAncestry(folderId: string): FolderRecord[] {
  const ancestry: FolderRecord[] = [];
  let current = library.folders.find((folderRecord) => folderRecord.id === folderId) ?? null;
  while (current) {
    ancestry.unshift(current);
    current = current.parentId ? library.folders.find((folderRecord) => folderRecord.id === current?.parentId) ?? null : null;
  }
  return ancestry;
}

function fileBrowserSummary(): string {
  if (sidebarView === "trash") {
    if (trashState.loading) return "Loading deleted items";
    if (trashState.error) return trashState.error;
  }
  const items = getCurrentBrowserItems();
  const folders = items.filter((item) => item.kind === "project" || item.kind === "folder").length;
  const files = items.filter((item) => item.kind === "file").length;
  const folderLabel = folders === 1 ? "1 folder" : `${folders} folders`;
  return `${folderLabel} · ${fileCountLabel(files)}`;
}

function renderFileBrowserItem(item: FileBrowserItem): string {
  if (item.kind === "project") {
    return `
      <button class="file-os-item file-os-item--folder" type="button" data-cv-file-os-item data-cv-browser-project-id="${escapeAttr(item.id)}">
        <span class="file-os-item__icon file-os-item__icon--folder">${folderIcon()}</span>
        <span class="file-os-item__name">${escapeHtml(item.name)}</span>
        <span class="file-os-item__meta">${escapeHtml(fileCountLabel(item.fileCount))} · ${formatBytes(item.totalBytes)}</span>
      </button>
    `;
  }

  if (item.kind === "folder") {
    const deleteButton = canDeleteFolderNode() ? renderFolderDeleteButton(item.id, item.name, "file-os-item__delete") : "";
    return `
      <div class="file-os-item file-os-item--folder file-os-item--deletable" data-cv-file-os-item>
        <button class="file-os-item__main" type="button" data-cv-browser-project-id="${escapeAttr(item.projectId)}" data-cv-browser-folder-id="${escapeAttr(item.id)}">
          <span class="file-os-item__icon file-os-item__icon--folder">${folderIcon()}</span>
          <span class="file-os-item__name">${escapeHtml(item.name)}</span>
          <span class="file-os-item__meta">${escapeHtml(fileCountLabel(item.fileCount))} · ${formatBytes(item.totalBytes)}</span>
        </button>
        ${deleteButton}
      </div>
    `;
  }

  const ext = extensionForFile(item.file);
  const hold = fileContentHold(item.file);
  const isSelected = selectedFileId === item.id;
  return `
    <button class="file-os-item file-os-item--file${isSelected ? " is-selected" : ""}" type="button" data-cv-file-os-item data-cv-browser-file-id="${escapeAttr(item.id)}" aria-selected="${isSelected ? "true" : "false"}">
      <span class="file-os-item__icon">
        <span class="file-type-icon" data-ext="${escapeAttr(ext)}">${escapeHtml(ext)}</span>
      </span>
      <span class="file-os-item__name">${escapeHtml(item.name)}</span>
      <span class="file-os-item__meta">${escapeHtml(hold?.label ?? typeLabel(item.file))} · ${formatBytes(item.file.sizeBytes)}</span>
    </button>
  `;
}

function renderTrashBrowserItem(item: FileBrowserItem): string {
  const name = item.kind === "file" ? item.file.displayName : item.name;
  const meta = item.kind === "file" ? `${typeLabel(item.file)} · ${formatBytes(item.file.sizeBytes)}` : "Deleted folder";
  const icon = item.kind === "file"
    ? `<span class="file-type-icon" data-ext="${escapeAttr(extensionForFile(item.file))}">${escapeHtml(extensionForFile(item.file))}</span>`
    : folderIcon();
  return `
    <article class="file-os-item file-os-item--trash" data-cv-file-os-item>
      <span class="file-os-item__icon">${icon}</span>
      <span class="file-os-item__name">${escapeHtml(name)}</span>
      <span class="file-os-item__meta">${escapeHtml(meta)}</span>
      <span class="trash-actions">
        <button class="button button--secondary" type="button" data-cv-trash-restore-id="${escapeAttr(item.id)}">Restore</button>
        <button class="button button--danger" type="button" data-cv-trash-permanent-id="${escapeAttr(item.id)}">Delete permanently</button>
      </span>
    </article>
  `;
}

function getCurrentBrowserItems(): FileBrowserItem[] {
  if (sidebarView === "trash") {
    return getTrashBrowserItems();
  }
  return buildFileBrowserItems(library, filters).filter((item) => item.kind !== "file" || fileMatchesTypeFilter(item.file));
}

function getTrashBrowserItems(): FileBrowserItem[] {
  const folderItems: FileBrowserItem[] = trashState.folders.map((folderRecord) => ({
    kind: "folder",
    id: folderRecord.id,
    projectId: folderRecord.projectId,
    parentId: folderRecord.parentId ?? null,
    name: folderRecord.name,
    path: folderRecord.path,
    fileCount: 0,
    totalBytes: 0,
  }));
  const fileItems: FileBrowserItem[] = trashState.files.filter(fileMatchesTypeFilter).map((fileRecord) => ({
    kind: "file",
    id: fileRecord.id,
    name: fileRecord.displayName,
    file: fileRecord,
  }));
  return [...folderItems, ...fileItems];
}

function getBrowserItemsForListView(): FileBrowserItem[] {
  return sortBrowserItemsForList(getCurrentBrowserItems(), fileSort);
}

function pagedBrowserItems(items: FileBrowserItem[]): FileBrowserItem[] {
  const pageCount = Math.max(1, Math.ceil(items.length / browserPageSize));
  browserPage = Math.min(Math.max(browserPage, 1), pageCount);
  const start = (browserPage - 1) * browserPageSize;
  return items.slice(start, start + browserPageSize);
}

function getSelectableVisibleFileIds(): string[] {
  const items = viewMode === "list" ? pagedBrowserItems(getBrowserItemsForListView()) : getCurrentBrowserItems();
  return items.filter((entry): entry is FileBrowserItem & { kind: "file" } => entry.kind === "file").map((entry) => entry.id);
}

function renderFileListRow(item: FileBrowserItem): string {
  if (item.kind === "project") {
    return renderFileListContainerRow("project", "Project", item.id, null, item.name, item.fileCount, item.totalBytes);
  }

  if (item.kind === "folder") {
    return renderFileListContainerRow("folder", "Folder", item.projectId, item.id, item.name, item.fileCount, item.totalBytes);
  }

  return renderFileListFileRow(item.file);
}

function renderTrashListRow(item: FileBrowserItem): string {
  const isFile = item.kind === "file";
  const name = isFile ? item.file.displayName : item.name;
  const type = isFile ? typeLabel(item.file) : "Folder";
  const size = isFile ? formatBytes(item.file.sizeBytes) : "-";
  const deletedAt = isFile
    ? item.file.trashedAt || item.file.deletedAt || item.file.updatedAt
    : trashState.folders.find((folderRecord) => folderRecord.id === item.id)?.deletedAt || "";
  const ext = isFile ? extensionForFile(item.file) : "FOLDER";
  return `
    <tr class="file-table__row file-table__row--trash" data-cv-file-row data-cv-list-kind="${isFile ? "file" : "folder"}" data-cv-file-id="${escapeAttr(item.id)}">
      <td class="select-cell"><span class="folder-row-placeholder" aria-hidden="true"></span></td>
      <td>
        <span class="file-name">
          <span class="file-type-icon" data-ext="${escapeAttr(ext)}">${escapeHtml(ext)}</span>
          <span>${escapeHtml(name)}</span>
        </span>
      </td>
      <td><span class="file-list-meta">Deleted item</span></td>
      <td>${escapeHtml(type)}</td>
      <td>${size}</td>
      <td class="date-cell">${escapeHtml(deletedAt ? formatDate(deletedAt) : "-")}</td>
      <td class="icon-cell"><button class="link-button" type="button" data-cv-trash-restore-id="${escapeAttr(item.id)}">Restore</button></td>
      <td class="icon-cell"><button class="button button--danger" type="button" data-cv-trash-permanent-id="${escapeAttr(item.id)}">Delete</button></td>
    </tr>
  `;
}

function sortBrowserItemsForList(items: FileBrowserItem[], sort: FileSort): FileBrowserItem[] {
  const rows = [...items];
  rows.sort((left, right) => {
    const leftGroup = listItemOrder(left);
    const rightGroup = listItemOrder(right);
    if (leftGroup !== rightGroup) return leftGroup - rightGroup;

    if (left.kind === "file" && right.kind === "file") {
      const leftValue = browserListSortValue(left.file, sort.key);
      const rightValue = browserListSortValue(right.file, sort.key);
      const compare =
        leftValue.kind === "string" && rightValue.kind === "string"
          ? leftValue.value.localeCompare(rightValue.value, undefined, { sensitivity: "base" })
          : (leftValue.kind === "number" && rightValue.kind === "number" ? leftValue.value - rightValue.value : 0);
      if (compare !== 0) return sort.direction === "asc" ? compare : -compare;
      return left.name.localeCompare(right.name, undefined, { sensitivity: "base" });
    }

    return left.name.localeCompare(right.name, undefined, { sensitivity: "base" });
  });
  return rows;
}

function listItemOrder(item: FileBrowserItem): number {
  if (item.kind === "project") return 0;
  if (item.kind === "folder") return 1;
  return 2;
}

function browserListSortValue(fileRecord: FileRecord, key: FileSort["key"]): { kind: "number"; value: number } | { kind: "string"; value: string } {
  if (key === "size") return { kind: "number", value: fileRecord.sizeBytes };
  if (key === "modified") return { kind: "number", value: Number.isFinite(new Date(fileRecord.updatedAt).getTime()) ? new Date(fileRecord.updatedAt).getTime() : 0 };

  if (key === "type") return { kind: "string", value: typeLabel(fileRecord) };
  return { kind: "string", value: fileRecord.displayName };
}

function renderFileListContainerRow(
  itemKind: "project" | "folder",
  itemTypeLabel: string,
  projectId: string,
  folderId: string | null,
  name: string,
  fileCount: number,
  totalBytes: number
): string {
  const deleteButton = itemKind === "folder" && folderId && canDeleteFolderNode() ? renderFolderDeleteButton(folderId, name, "file-list-delete-button") : "";
  return `
    <tr class="file-table__row file-table__row--folder" data-cv-file-row data-cv-list-kind="${escapeAttr(itemKind)}" data-cv-browser-project-id="${escapeAttr(projectId)}" ${folderId ? `data-cv-browser-folder-id="${escapeAttr(folderId)}"` : ""} tabindex="0">
      <td class="select-cell">
        <span class="folder-row-placeholder" aria-hidden="true"></span>
      </td>
      <td>
        <span class="file-name">
          <span class="folder-row-icon" aria-hidden="true">${folderIcon()}</span>
          <span>${escapeHtml(name)}</span>
        </span>
      </td>
      <td><span class="file-list-meta">${escapeHtml(fileCountLabel(fileCount))}</span></td>
      <td>${escapeHtml(itemTypeLabel)}</td>
      <td>${formatBytes(totalBytes)}</td>
      <td class="date-cell">-</td>
      <td class="icon-cell"><span class="file-list-meta">-</span></td>
      <td class="icon-cell">${deleteButton}</td>
    </tr>
  `;
}

function renderFolderDeleteButton(folderId: string, folderName: string, className: string): string {
  const isDeleting = deletingFolderIds.has(folderId);
  const label = isDeleting ? `Deleting ${folderName}` : `Delete ${folderName}`;
  return `<button class="ghost-icon ${escapeAttr(className)}${isDeleting ? " is-deleting" : ""}" type="button" aria-label="${escapeAttr(label)}" title="${escapeAttr(label)}" data-cv-delete-folder-id="${escapeAttr(folderId)}" ${isDeleting ? 'disabled aria-busy="true"' : ""}>${isDeleting ? spinnerIcon() : trashIcon()}</button>`;
}

function renderFileListFileRow(fileRecord: FileRecord): string {
  return renderFileRow(fileRecord);
}

function fileCountLabel(count: number): string {
  return count === 1 ? "1 file" : `${count} files`;
}

function emptyFilesLabel(): string {
  if (configurationMissing) return "The file index could not be loaded.";
  if (!canReadCurrentAccess()) return authStatus === "forbidden" ? "No file access." : "Your file list will appear here after sign-in.";
  if (sidebarView === "trash") {
    if (trashState.loading) return "Loading deleted items...";
    if (trashState.error) return trashState.error;
    return "Recycle Bin is empty.";
  }
  if (filters.search || filters.tagSlug || filters.quickFilter || typeFilter !== "all") return "No files match your search or filters.";
  return filters.folderId ? "This folder is empty." : "No files here yet.";
}

function renderActiveFilters(): string {
  const chips: string[] = [];
  const tagRecord = filters.tagSlug ? library.tags.find((entry) => entry.slug === filters.tagSlug) : null;

  if (tagRecord) chips.push(filterChip(tagRecord.name));
  if (filters.quickFilter) chips.push(filterChip(quickFilterLabel(filters.quickFilter)));
  if (typeFilter !== "all") chips.push(filterChip(typeFilterLabel(typeFilter)));

  return `${chips.join("")}${chips.length ? `<button class="link-button" type="button" data-cv-clear-filters>Clear filters</button>` : ""}`;
}

function filterChip(label: string): string {
  return `
    <button class="filter-chip" type="button" data-cv-clear-filters>
      ${escapeHtml(label)}
      ${closeIcon()}
    </button>
  `;
}

function typeFilterLabel(filter: DriveTypeFilter): string {
  if (filter === "image") return "Images";
  if (filter === "document") return "Documents";
  if (filter === "spreadsheet") return "Spreadsheets";
  if (filter === "presentation") return "Presentations";
  if (filter === "pdf") return "PDF";
  if (filter === "code") return "Code";
  if (filter === "other") return "Other";
  return "All types";
}

function renderFileRow(fileRecord: FileRecord): string {
  const ext = extensionForFile(fileRecord);
  const isSelected = selectedFileIds.has(fileRecord.id);
  const isFailed = fileRecord.status === "failed";
  const hold = fileContentHold(fileRecord);
  const isStarred = fileRecord.isStarred === true;
  return `
    <tr class="${isSelected ? "is-selected" : ""}${isFailed ? " is-failed" : ""}" data-cv-file-row data-cv-list-kind="file" data-cv-file-id="${escapeAttr(fileRecord.id)}" tabindex="0" aria-selected="${isSelected ? "true" : "false"}">
      <td class="select-cell">
        <label class="checkbox"><input type="checkbox" ${isSelected ? "checked" : ""} /><span></span><span class="sr-only">Select ${escapeHtml(fileRecord.displayName)}</span></label>
      </td>
      <td>
        <span class="file-name">
          <span class="file-type-icon" data-ext="${escapeAttr(ext)}">${escapeHtml(ext)}</span>
          <span class="file-name-text">
            <span>${escapeHtml(fileRecord.displayName)}</span>
            ${hold ? `<small class="file-list-meta">${escapeHtml(hold.label)}</small>` : ""}
          </span>
        </span>
      </td>
      <td><span class="chip-list">${fileRecord.tags.map((entry) => `<span class="mini-chip">${escapeHtml(entry.name)}</span>`).join("")}</span></td>
      <td>${escapeHtml(typeLabel(fileRecord))}</td>
      <td>${formatBytes(fileRecord.sizeBytes)}</td>
      <td class="date-cell">${escapeHtml(formatDate(fileRecord.updatedAt))}</td>
      <td class="icon-cell">${
        isFailed
          ? `<span class="failed-state">${warningIcon()} Failed</span>`
          : `<button class="star-button${isStarred ? " is-active" : ""}" type="button" aria-label="${isStarred ? "Remove from starred" : "Star file"}" data-cv-star-file-id="${escapeAttr(fileRecord.id)}" data-cv-star-value="${isStarred ? "false" : "true"}">${starIcon()}</button>`
      }</td>
      <td class="icon-cell"><button class="ghost-icon" type="button" aria-label="Open file actions">${moreIcon()}</button></td>
    </tr>
  `;
}

function renderInspector(): void {
  const selectedFile = library.files.find((entry) => entry.id === selectedFileId) ?? null;
  const name = document.querySelector<HTMLElement>("[data-cv-selected-file-name]");
  const icon = document.querySelector<HTMLElement>("[data-cv-selected-file-icon]");
  const body = document.querySelector<HTMLElement>("[data-cv-inspector-body]");
  const downloadButton = document.querySelector<HTMLButtonElement>("[data-cv-download-button]");
  const processInLabButton = document.querySelector<HTMLButtonElement>("[data-cv-process-in-lab-button]");
  const shareFocusButton = document.querySelector<HTMLButtonElement>("[data-cv-share-focus-button]");
  const deleteButton = document.querySelector<HTMLButtonElement>("[data-cv-delete-button]");
  const fileActionButtons = document.querySelectorAll<HTMLButtonElement>("[data-cv-file-action-button]");
  updateInspectorTabs();

  if (libraryLoading) {
    if (name) name.textContent = "Loading files";
    if (icon) {
      icon.textContent = "FILE";
      icon.dataset.ext = "FILE";
    }
    if (body) body.innerHTML = `<dl class="metadata-list"><div><dt>Status</dt><dd>Reading library metadata.</dd></div></dl>`;
    if (downloadButton) downloadButton.disabled = true;
    if (processInLabButton) processInLabButton.disabled = true;
    if (shareFocusButton) shareFocusButton.disabled = true;
    if (deleteButton) deleteButton.disabled = true;
    fileActionButtons.forEach((button) => {
      button.disabled = true;
    });
    return;
  }

  if (!selectedFile) {
    if (name) name.textContent = "No file selected";
    if (icon) {
      icon.textContent = "FILE";
      icon.dataset.ext = "FILE";
    }
    const statusText = canReadCurrentAccess() ? "Select a file to inspect its details." : emptyFilesLabel();
    if (body) body.innerHTML = `<dl class="metadata-list"><div><dt>Status</dt><dd>${escapeHtml(statusText)}</dd></div></dl>`;
    if (downloadButton) downloadButton.disabled = true;
    if (processInLabButton) processInLabButton.disabled = true;
    if (shareFocusButton) shareFocusButton.disabled = true;
    if (deleteButton) deleteButton.disabled = true;
    fileActionButtons.forEach((button) => {
      button.disabled = true;
    });
    return;
  }

  const ext = extensionForFile(selectedFile);
  if (name) name.textContent = selectedFile.displayName;
  if (icon) {
    icon.textContent = ext;
    icon.dataset.ext = ext;
  }
  const held = Boolean(fileContentHold(selectedFile));
  if (downloadButton) downloadButton.disabled = !canReadCurrentAccess() || held;
  if (processInLabButton) processInLabButton.disabled = !canReadCurrentAccess() || held;
  if (shareFocusButton) shareFocusButton.disabled = !canWriteCurrentAccess() || held;
  if (deleteButton) deleteButton.disabled = !canWriteCurrentAccess();
  fileActionButtons.forEach((button) => {
    button.disabled = !canWriteCurrentAccess() || (button.dataset.cvFileActionButton === "copy" && held);
  });
  if (body) body.innerHTML = renderInspectorBody(selectedFile);
  if (inspectorTab === "activity" && !activityByFileId.has(selectedFile.id)) {
    void loadActivityForSelected();
  }
  if (inspectorTab === "details") {
    void loadSharesForSelected();
  }
}

function updateInspectorTabs(): void {
  const shell = document.querySelector<HTMLElement>("[data-cv-shell]");
  const inspector = document.querySelector<HTMLElement>("[data-cv-inspector]");
  shell?.setAttribute("data-cv-inspector-mode", inspectorTab);
  inspector?.setAttribute("data-cv-inspector-mode", inspectorTab);
  inspector?.setAttribute("data-cv-inspector-tab-motion", inspectorTabMotion);
  inspector?.querySelector("[data-cv-inspector-body]")?.setAttribute("aria-labelledby", "inspector-tab-" + inspectorTab);
  updateSidePanels();
  document.querySelectorAll<HTMLElement>("[data-cv-inspector-tab]").forEach((button) => {
    const isActive = button.dataset.cvInspectorTab === inspectorTab;
    button.tabIndex = isActive ? 0 : -1;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-selected", isActive ? "true" : "false");
  });
}

function revealInspectorForSelection(): void {
  if (!selectedFileId) return;
  if (isFloatingSidePanelLayout()) sidebarCollapsed = true;
  inspectorCollapsed = nextInspectorPanelCollapsed(inspectorCollapsed, "select-file");
}

function closeInspector(): void {
  inspectorCollapsed = nextInspectorPanelCollapsed(inspectorCollapsed, "close");
  writeStoredBoolean(inspectorCollapsedStorageKey, inspectorCollapsed);
  updateInspectorTabs();
}

function renderInspectorBody(fileRecord: FileRecord): string {
  let content = `${renderDetailsPanel(fileRecord)}${renderSharePanel(fileRecord)}`;
  if (inspectorTab === "preview") content = renderPreviewPanel(fileRecord);
  if (inspectorTab === "activity") content = renderActivityPanel(fileRecord);
  return `<div data-cv-inspector-content data-cv-inspector-motion="${inspectorTabMotion}" data-cv-inspector-motion-key="${inspectorTabMotionSequence}">${content}</div>`;
}

function renderDetailsPanel(fileRecord: FileRecord): string {
  const hold = fileContentHold(fileRecord);
  const reason = hold ? metadataRow(hold.label, hold.message, false) : "";
  return `<dl class="metadata-list" data-cv-metadata-list>${reason}${renderMetadata(fileRecord)}</dl>`;
}

function renderMetadata(fileRecord: FileRecord): string {
  const projectRecord = library.projects.find((entry) => entry.id === fileRecord.projectId);
  const folderRecord = fileRecord.folderId ? library.folders.find((entry) => entry.id === fileRecord.folderId) : null;
  const isNmrPreview = previewMode && fileRecord.displayName === "Compound_14_1H.jdx";
  const rows: Array<[string, string]> = [
    ["Type", typeLabel(fileRecord)],
    ["Size", `${formatBytes(fileRecord.sizeBytes)} (${fileRecord.sizeBytes.toLocaleString()} bytes)`],
    ["Location", [projectRecord?.name, folderRecord?.name].filter(Boolean).join(" / ") || "Unfiled"],
    ["Modified", formatDate(fileRecord.updatedAt)],
    ["Created", formatDate(fileRecord.createdAt)],
    ["Owner", fileRecord.actorEmail || "owner@chemvault.science"],
    ["Visibility", fileVisibilityLabel(fileRecord)],
    ["Description", isNmrPreview ? "1H NMR spectrum of Compound 14 in CDCl3 at 400 MHz." : configurationMissing || previewMode ? "Preview data. Upload a file to replace this local seed row." : "ChemVault managed file metadata."],
    ...(isNmrPreview
      ? ([
          ["Sample ID", "C14-2024-05-21"],
          ["Instrument", "Bruker Avance III 400"],
          ["Solvent", "CDCl3"],
          ["Temperature", "298 K"],
          ["Spectrometer Frequency", "400.13 MHz"],
          ["Scans", "16"],
          ["Relaxation Delay", "2.0 s"],
          ["Spectral Width", "8012.8 Hz"],
          ["Data Points", "65536"],
          ["Format", "JCAMP-DX 5.00"],
          ["Checksum (MD5)", "8f2d6b7c3e4a9f6b5d7e2a1c9b0d8e7f"],
        ] satisfies Array<[string, string]>)
      : ([
          ["Format", extensionForFile(fileRecord)],
          ["Checksum (MD5)", fileRecord.checksum || "Not recorded"],
        ] satisfies Array<[string, string]>)),
  ];

  const tagRow = `
    <div>
      <dt>Tags</dt>
      <dd>
        <span class="chip-list">${fileRecord.tags.map((entry) => `<span class="mini-chip">${escapeHtml(entry.name)}</span>`).join("") || "No tags"}</span>
      </dd>
    </div>
  `;

  return `${rows
    .slice(0, 6)
    .map(([label, value]) => metadataRow(label, value, label === "Location"))
    .join("")}${tagRow}${rows
    .slice(6)
    .map(([label, value]) => metadataRow(label, value, false))
    .join("")}`;
}

function metadataRow(label: string, value: string, location: boolean): string {
  return `
    <div>
      <dt>${escapeHtml(label)}</dt>
      <dd class="${location ? "metadata-location" : ""}">
        ${location ? `${folderIcon()}<span>${escapeHtml(value)}</span>` : escapeHtml(value)}
      </dd>
    </div>
  `;
}

function renderPreviewPanel(fileRecord: FileRecord): string {
  const hold = fileContentHold(fileRecord);
  if (hold) {
    return `<div class="preview-empty">${warningIcon()}<strong>${escapeHtml(hold.label)}</strong><span>${escapeHtml(hold.message)}</span></div>`;
  }
  const kind = previewKindForFile(fileRecord);

  if (kind === "unsupported") {
    return `
      <div class="preview-empty">
        ${fileIcon()}
        <strong>No inline preview</strong>
        <span>${escapeHtml(typeLabel(fileRecord))} · ${escapeHtml(formatBytes(fileRecord.sizeBytes))}</span>
      </div>
    `;
  }

  if (previewMode) return renderSeedPreview(fileRecord, kind);

  const previewUrl = `/api/files/${encodeURIComponent(fileRecord.id)}/preview`;
  if (kind === "image") {
    return `
      <figure class="preview-pane">
        <img class="preview-image" src="${escapeAttr(previewUrl)}" alt="${escapeAttr(fileRecord.displayName)}" />
        <figcaption>${escapeHtml(typeLabel(fileRecord))} · ${escapeHtml(formatBytes(fileRecord.sizeBytes))}</figcaption>
      </figure>
    `;
  }

  return `
    <section class="preview-pane">
      <iframe class="preview-frame${kind === "csv" || kind === "text" ? " preview-frame--text" : ""}" src="${escapeAttr(previewUrl)}" title="${escapeAttr(fileRecord.displayName)} preview"></iframe>
    </section>
  `;
}

function renderSeedPreview(fileRecord: FileRecord, kind: ReturnType<typeof previewKindForFile>): string {
  if (kind === "csv") {
    return `
      <section class="preview-pane">
        <table class="preview-table">
          <thead><tr><th>time_min</th><th>conversion</th><th>temperature_c</th></tr></thead>
          <tbody>
            <tr><td>0</td><td>0.00</td><td>25.0</td></tr>
            <tr><td>15</td><td>0.34</td><td>25.1</td></tr>
            <tr><td>30</td><td>0.61</td><td>25.0</td></tr>
            <tr><td>60</td><td>0.88</td><td>25.2</td></tr>
          </tbody>
        </table>
      </section>
    `;
  }

  if (kind === "text") {
    return `
      <section class="preview-pane">
        <pre class="preview-text">##TITLE=Compound 14 1H NMR
##JCAMP-DX=5.00
##DATA TYPE=NMR SPECTRUM
##.OBSERVE FREQUENCY=400.13
##$SOLVENT=CDCl3
##PEAK TABLE=(XY..XY)
7.26, 1.00
6.91, 2.04
3.82, 3.01</pre>
      </section>
    `;
  }

  return `
    <div class="preview-empty preview-empty--ready">
      ${fileIcon()}
      <strong>${escapeHtml(fileRecord.displayName)}</strong>
      <span>${escapeHtml(typeLabel(fileRecord))} · ${escapeHtml(formatBytes(fileRecord.sizeBytes))}</span>
    </div>
  `;
}

function renderSharePanel(fileRecord: FileRecord): string {
  const state = getShareState(fileRecord.id);
  const shares = state.shares ?? [];
  if (fileContentHold(fileRecord)) {
    // Existing links must remain manageable, even when creation is unavailable.
    return shares.length ? `<section class="share-panel" aria-label="Existing links">${renderManagedShares(fileRecord.id, state)}</section>` : "";
  }
  const canWrite = canWriteCurrentAccess();
  const customExpiryValue = defaultShareCustomExpiryValue();
  const customExpiryMin = minShareCustomExpiryValue();
  const customExpiryMax = maxShareCustomExpiryValue();
  return `
    <section class="share-panel" aria-label="File sharing">
      <header>
        <h3>Share</h3>
        <span>${canWrite ? (shares.length ? `${shares.length} managed` : "Read-only link") : "Read-only role"}</span>
      </header>
      <form class="share-form" data-cv-share-form>
        <label class="share-expiry-control">
          <span>Expires</span>
          <div class="share-expiry-stack">
            <select name="expiresInDays" data-cv-share-expiry>
              <option value="1">1 day</option>
              <option value="7" selected>7 days</option>
              <option value="30">30 days</option>
              <option value="custom">Custom date/time</option>
            </select>
            <input type="datetime-local" name="expiresAtLocal" value="${escapeAttr(customExpiryValue)}" min="${escapeAttr(customExpiryMin)}" max="${escapeAttr(customExpiryMax)}" data-cv-share-custom-expiry hidden disabled />
          </div>
        </label>
        <label class="share-toggle">
          <input type="checkbox" name="allowDownload" ${canWrite ? "" : "disabled"} />
          <span>Allow download</span>
        </label>
        <label class="share-toggle">
          <input type="checkbox" name="isPublic" ${canWrite ? "" : "disabled"} />
          <span>Public link (no Cloudflare verification required)</span>
        </label>
        <button class="button button--primary" type="submit" ${state.loading || !canWrite ? "disabled" : ""}>${state.loading ? "Creating" : "Create link"}</button>
      </form>
      ${canWrite ? "" : `<p class="form-status">Current role can read files but cannot create or edit share links.</p>`}
      ${
        state.link
          ? `<div class="share-link-row"><input type="text" value="${escapeAttr(state.link)}" readonly data-cv-share-link /><button class="button button--secondary" type="button" data-cv-copy-share>Copy</button></div>`
          : ""
      }
      ${state.error ? `<p class="form-status form-status--error">${escapeHtml(state.error)}</p>` : ""}
      ${state.message ? `<p class="form-status">${escapeHtml(state.message)}</p>` : ""}
      ${renderManagedShares(fileRecord.id, state)}
    </section>
  `;
}

function renderManagedShares(fileId: string, state: ShareUiState): string {
  if (state.listLoading) return `<div class="share-list-status">Loading share links...</div>`;
  if (state.listError) return `<div class="share-list-status share-list-status--error">${escapeHtml(state.listError)}</div>`;
  const shares = state.shares ?? [];
  if (shares.length === 0) return `<div class="share-list-status">No active share links.</div>`;

  return `
    <div class="share-list" aria-label="Managed share links">
      ${shares.map((share) => renderManagedShareRow(fileId, share)).join("")}
    </div>
  `;
}

function renderManagedShareRow(fileId: string, share: FileShareRecord): string {
  const shareUrl = formatShareUrl(window.location.href, share.token, share.isPublic);
  const expired = new Date(share.expiresAt).getTime() <= Date.now();
  const canWrite = canWriteCurrentAccess();
  const accessLabel = share.isPublic ? "Public link" : "Authenticated only";
  const permissionLabel = share.allowDownload ? "Can download" : "View only";
  const customExpiryMin = minShareCustomExpiryValue();
  const customExpiryMax = maxShareCustomExpiryValue();
  const customExpiryValue = datetimeLocalValue(new Date(share.expiresAt));
  return `
    <form class="share-list__item" data-cv-share-update-form data-cv-file-id="${escapeAttr(fileId)}" data-cv-share-token="${escapeAttr(share.token)}">
      <div class="share-list__summary">
        <strong>${escapeHtml(share.token.slice(0, 12))}</strong>
        <span>${expired ? "Expired" : `Expires ${escapeHtml(formatDate(share.expiresAt))}`} · ${share.accessCount} opens · ${accessLabel} · ${permissionLabel}</span>
        <input type="text" value="${escapeAttr(shareUrl)}" readonly />
      </div>
      <div class="share-list__actions">
        <select name="sharePermission" aria-label="Permission for ${escapeAttr(share.token)}" ${canWrite ? "" : "disabled"}>
          <option value="view" ${share.allowDownload ? "" : "selected"}>View only</option>
          <option value="download" ${share.allowDownload ? "selected" : ""}>Can download</option>
          <option value="edit" disabled>Can edit (coming soon)</option>
        </select>
        <select name="shareAudience" aria-label="Audience for ${escapeAttr(share.token)}" ${canWrite ? "" : "disabled"}>
          <option value="auth" ${share.isPublic ? "" : "selected"}>Requires login</option>
          <option value="public" ${share.isPublic ? "selected" : ""}>Anyone with link</option>
        </select>
        <select name="expiresInDays" aria-label="New expiration for ${escapeAttr(share.token)}" data-cv-share-expiry ${canWrite ? "" : "disabled"}>
          <option value="1">1 day</option>
          <option value="7" selected>7 days</option>
          <option value="30">30 days</option>
          <option value="custom">Custom</option>
        </select>
        <input class="share-list__custom-expiry" type="datetime-local" name="expiresAtLocal" value="${escapeAttr(customExpiryValue)}" min="${escapeAttr(customExpiryMin)}" max="${escapeAttr(customExpiryMax)}" data-cv-share-custom-expiry hidden disabled />
        <button class="button button--secondary" type="submit" ${canWrite ? "" : "disabled"}>Update</button>
        <button class="button button--secondary" type="button" data-cv-copy-managed-share data-cv-share-token="${escapeAttr(share.token)}">Copy</button>
        <button class="button button--danger" type="button" data-cv-delete-share data-cv-share-token="${escapeAttr(share.token)}" ${canWrite ? "" : "disabled"}>Delete</button>
      </div>
    </form>
  `;
}

function renderActivityPanel(fileRecord: FileRecord): string {
  const state = activityByFileId.get(fileRecord.id);
  if (!state || state.loading) {
    return `<div class="activity-empty">Loading activity...</div>`;
  }
  if (state.error) {
    return `<div class="activity-empty activity-empty--error">${escapeHtml(state.error)}</div>`;
  }
  const items = state.data ?? [];
  if (items.length === 0) {
    return `<div class="activity-empty">No activity recorded.</div>`;
  }
  return `<ol class="activity-list">${items.map(renderActivityItem).join("")}</ol>`;
}

function renderActivityItem(activity: FileActivityRecord): string {
  const actor = activity.actorEmail || "Shared link";
  const metadata = activity.metadata;
  const token = typeof metadata?.token === "string" ? ` · ${metadata.token.slice(0, 10)}` : "";
  return `
    <li class="activity-item">
      <span class="activity-dot"></span>
      <div>
        <strong>${escapeHtml(activityEventLabel(activity.eventType))}${escapeHtml(token)}</strong>
        <span>${escapeHtml(actor)} · ${escapeHtml(formatDate(activity.createdAt))}</span>
      </div>
    </li>
  `;
}

function activityEventLabel(eventType: FileActivityRecord["eventType"]): string {
  switch (eventType) {
    case "preview":
      return "Previewed";
    case "download":
      return "Downloaded";
    case "share_created":
      return "Share link created";
    case "share_accessed":
      return "Share link opened";
    case "share_download":
      return "Share download";
  }
}

async function handleDroppedUploads(dataTransfer: DataTransfer | null): Promise<void> {
  const selections = await uploadSelectionsFromDataTransfer(dataTransfer);
  await handleFiles(selections.length ? selections : dataTransfer?.files ?? null);
}

async function uploadSelectionsFromDataTransfer(dataTransfer: DataTransfer | null): Promise<BrowserUploadSelection[]> {
  if (!dataTransfer?.items?.length) return [];
  const selections = await Promise.all(
    Array.from(dataTransfer.items).map((item) => {
      const entry = typeof item.webkitGetAsEntry === "function" ? (item.webkitGetAsEntry() as unknown as BrowserFileEntry | null) : null;
      return entry ? uploadSelectionsFromEntry(entry, "") : Promise.resolve([]);
    })
  );
  return selections.flat();
}

async function uploadSelectionsFromEntry(entry: BrowserFileEntry, prefix: string): Promise<BrowserUploadSelection[]> {
  if (entry.isFile) {
    const file = await readFileEntry(entry as BrowserFileSystemFileEntry);
    return [{ file, relativePath: `${prefix}${file.name}` }];
  }

  if (!entry.isDirectory) return [];
  const directory = entry as BrowserFileSystemDirectoryEntry;
  const entries = await readAllDirectoryEntries(directory);
  const childSelections = await Promise.all(entries.map((child) => uploadSelectionsFromEntry(child, `${prefix}${directory.name}/`)));
  return childSelections.flat();
}

function readFileEntry(entry: BrowserFileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => entry.file(resolve, reject));
}

async function readAllDirectoryEntries(directory: BrowserFileSystemDirectoryEntry): Promise<BrowserFileEntry[]> {
  const reader = directory.createReader();
  const entries: BrowserFileEntry[] = [];

  while (true) {
    const batch = await new Promise<BrowserFileEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (batch.length === 0) return entries;
    entries.push(...batch);
  }
}

async function handleFiles(fileList: FileList | BrowserUploadSelection[] | null): Promise<void> {
  if (!canWriteCurrentAccess()) {
    openUploadModal({ reset: false });
    const queueId = `local_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    uploadQueue = reduceUploadQueue(uploadQueue, { type: "add", id: queueId, name: "Upload request", sizeBytes: 0 });
    uploadQueue = reduceUploadQueue(uploadQueue, { type: "fail", id: queueId, message: "Current role does not allow uploads" });
    renderQueue();
    return;
  }
  const files = normalizeUploadSelections(fileList);
  if (files.length === 0) return;
  openUploadModal({ reset: false });
  const activeProjectId = filters.projectId || library.projects[0]?.id;
  if (!activeProjectId) {
    const queueId = `local_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    uploadQueue = reduceUploadQueue(uploadQueue, { type: "add", id: queueId, name: "Upload request", sizeBytes: 0 });
    uploadQueue = reduceUploadQueue(uploadQueue, { type: "fail", id: queueId, message: "Project is required before upload" });
    renderQueue();
    return;
  }

  const targets = files.map(prepareUploadTarget);
  uploadQueue = reduceUploadQueue(uploadQueue, {
    type: "stage",
    items: targets.map((target) => ({ id: target.queueId, name: target.queueName, sizeBytes: target.file.size })),
  });
  renderQueue();

  for (const target of targets) {
    try {
      const folderId = await ensureUploadFolderPath(activeProjectId, target.pathInfo.folderParts);
      await uploadBrowserFile(target.file, {
        queueId: target.queueId,
        displayName: target.displayName,
        queueName: target.queueName,
        folderId,
        pathInfo: target.pathInfo,
      });
    } catch (error) {
      uploadQueue = reduceUploadQueue(uploadQueue, { type: "fail", id: target.queueId, message: errorMessage(error) });
      renderQueue();
    }
  }
}

function prepareUploadTarget(selection: BrowserUploadSelection): PreparedUploadTarget {
  const browserFile = selection.file;
  const pathInfo = splitUploadPath({ name: browserFile.name, webkitRelativePath: browserFile.webkitRelativePath, relativePath: selection.relativePath });
  return {
    queueId: `local_${Date.now()}_${Math.random().toString(16).slice(2)}`,
    file: browserFile,
    displayName: pathInfo.name,
    queueName: pathInfo.relativePath,
    pathInfo,
  };
}

function normalizeUploadSelections(fileList: FileList | BrowserUploadSelection[] | null): BrowserUploadSelection[] {
  if (!fileList) return [];
  if (Array.isArray(fileList)) return fileList;
  return Array.from(fileList).map((file) => ({ file }));
}

async function uploadBrowserFile(
  browserFile: File,
  target: { queueId: string; displayName: string; queueName: string; folderId: string | null; pathInfo: UploadPathInfo }
): Promise<void> {
  uploadQueue = reduceUploadQueue(uploadQueue, { type: "start", id: target.queueId });
  renderQueue();

  try {
    assertUploadFileAllowed({ name: target.displayName, size: browserFile.size, mimeType: browserFile.type || null });
    const activeProjectId = filters.projectId || library.projects[0]?.id;
    if (!activeProjectId) throw new Error("Project is required before upload");

    if (previewMode) {
      uploadQueue = reduceUploadQueue(uploadQueue, { type: "progress", id: target.queueId, loadedBytes: browserFile.size });
      uploadQueue = reduceUploadQueue(uploadQueue, { type: "complete", id: target.queueId });
      const now = new Date().toISOString();
      const localFile: FileRecord = {
        id: `local_file_${Date.now()}_${Math.random().toString(16).slice(2)}`,
        projectId: activeProjectId,
        folderId: target.folderId,
        displayName: target.displayName,
        originalName: target.pathInfo.relativePath,
        r2Key: `preview/${target.pathInfo.relativePath}`,
        mimeType: browserFile.type || null,
        sizeBytes: browserFile.size,
        status: "ready",
        checksum: null,
        uploadSessionId: null,
        actorEmail: currentActorEmail,
        downloadCount: 0,
        ...uploadAccessPayload(),
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        tags: [],
      };
      library = { ...library, files: [localFile, ...library.files] };
      selectedFileId = localFile.id;
      selectedFileIds = new Set([localFile.id]);
      revealInspectorForSelection();
      renderAll();
      return;
    }

    const init = await fetchJson<InitUploadResponse>("/api/files/init", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: target.displayName,
        size: browserFile.size,
        mimeType: browserFile.type || null,
        projectId: activeProjectId,
        folderId: target.folderId,
        tags: filters.tagSlug ? [library.tags.find((entry) => entry.slug === filters.tagSlug)?.name].filter(Boolean) : [],
        ...uploadAccessPayload(),
      }),
    });

    const progressHandler = (loadedBytes: number) => {
      uploadQueue = reduceUploadQueue(uploadQueue, { type: "progress", id: target.queueId, loadedBytes });
      renderQueue();
    };
    if (init.upload.mode === "multipart") {
      await uploadFileMultipart(init.upload.url, browserFile, init.upload.partSizeBytes, progressHandler);
    } else {
      await uploadFileBytes(init.upload.url, browserFile, progressHandler);
    }

    const completed = await fetchJson<{ status: string; fileId: string; scanStatus?: FileScanStatus }>("/api/files/complete", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fileId: init.file.id, sessionId: init.session.id }),
    });

    const completedAt = new Date().toISOString();
    const completedFile: FileRecord = {
      ...init.file,
      id: completed.fileId || init.file.id,
      status: completed.status === "ready" ? "ready" : init.file.status,
      scanStatus: completed.scanStatus ?? init.file.scanStatus,
      updatedAt: completedAt,
    };
    if (completedFile.status === "ready") {
      completedUploadFiles.set(completedFile.id, completedFile);
      library = mergeCompletedUploadFiles(library, completedUploadFiles.values());
    }
    uploadQueue = reduceUploadQueue(uploadQueue, {
      type: "complete",
      id: target.queueId,
      message: uploadCompletionMessage(completed.scanStatus),
    });
    selectedFileId = completedFile.id;
    revealInspectorForSelection();
    await reloadLibrary();
  } catch (error) {
    uploadQueue = reduceUploadQueue(uploadQueue, { type: "fail", id: target.queueId, message: errorMessage(error) });
    renderQueue();
  }
}

function uploadCompletionMessage(scanStatus?: FileScanStatus): string {
  if (scanStatus === "clean") return "Review complete";
  if (scanStatus === "rejected") return "Rejected by review";
  if (scanStatus === "error") return "Review retry queued";
  return "Under review";
}

async function ensureUploadFolderPath(projectId: string, folderParts: string[]): Promise<string | null> {
  const activeFolder = filters.folderId ? library.folders.find((entry) => entry.id === filters.folderId) ?? null : null;
  let parentId = filters.folderId;
  for (const folderName of resolveUploadFolderParts(activeFolder, folderParts)) {
    parentId = await ensureUploadFolder(projectId, parentId, folderName);
  }
  return parentId;
}

async function ensureUploadFolder(projectId: string, parentId: string | null, name: string): Promise<string> {
  const existing = findFolder(projectId, parentId, name);
  if (existing) return existing.id;

  if (previewMode) {
    const folderRecord = createLocalFolder(projectId, parentId, name);
    library = { ...library, folders: [...library.folders, folderRecord] };
    renderSidebar();
    return folderRecord.id;
  }

  const response = await fetchJson<{ folder: FolderRecord }>("/api/folders", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ projectId, parentId, name }),
  });
  library = { ...library, folders: [...library.folders, response.folder] };
  renderSidebar();
  return response.folder.id;
}

function findFolder(projectId: string, parentId: string | null, name: string): FolderRecord | null {
  const normalizedName = name.trim().toLowerCase();
  return (
    library.folders.find(
      (folderRecord) =>
        folderRecord.projectId === projectId &&
        (folderRecord.parentId ?? null) === (parentId ?? null) &&
        folderRecord.name.trim().toLowerCase() === normalizedName
    ) ?? null
  );
}

function createLocalFolder(projectId: string, parentId: string | null, name: string): FolderRecord {
  const now = new Date().toISOString();
  const parent = parentId ? library.folders.find((entry) => entry.id === parentId) : null;
  const path = `${parent?.path || ""}/${name}`.replace(/\/+/g, "/");
  return {
    id: `local_folder_${Date.now()}_${Math.random().toString(16).slice(2)}`,
    projectId,
    parentId,
    name,
    slug: slugify(name),
    path,
    createdAt: now,
    updatedAt: now,
  };
}

function uploadFileBytes(url: string, fileToUpload: File, onProgress: (loadedBytes: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.setRequestHeader("content-type", fileToUpload.type || "application/octet-stream");
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) onProgress(event.loaded);
    });
    request.addEventListener("load", () => {
      if (request.status >= 200 && request.status < 300) {
        resolve();
      } else {
        reject(new Error(readUploadXhrError(request) || `Upload failed with ${request.status}`));
      }
    });
    request.addEventListener("error", () => reject(new Error("Upload failed")));
    request.send(fileToUpload);
  });
}

async function uploadFileMultipart(
  url: string,
  fileToUpload: File,
  configuredPartSize: number | undefined,
  onProgress: (loadedBytes: number) => void
): Promise<void> {
  const create = await fetchJson<MultipartCreateResponse>(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "create", contentType: fileToUpload.type || null }),
  });
  const partSize = normalizeMultipartPartSize(create.partSizeBytes ?? configuredPartSize);
  const parts: MultipartUploadedPart[] = [];
  let uploadedBytes = 0;

  try {
    for (let offset = 0, partNumber = 1; offset < fileToUpload.size; offset += partSize, partNumber += 1) {
      const chunk = fileToUpload.slice(offset, Math.min(offset + partSize, fileToUpload.size));
      const part = await uploadMultipartPart(url, create.uploadId, partNumber, chunk, (partLoadedBytes) => {
        onProgress(Math.min(fileToUpload.size, uploadedBytes + partLoadedBytes));
      });
      parts.push(part);
      uploadedBytes += chunk.size;
      onProgress(uploadedBytes);
    }

    await fetchJson<{ status: string; fileId: string }>(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "complete", uploadId: create.uploadId, parts }),
    });
  } catch (error) {
    await fetchJson(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "abort", uploadId: create.uploadId }),
    }).catch(() => null);
    throw error;
  }
}

function uploadMultipartPart(
  url: string,
  uploadId: string,
  partNumber: number,
  chunk: Blob,
  onProgress: (loadedBytes: number) => void
): Promise<MultipartUploadedPart> {
  return new Promise((resolve, reject) => {
    const partUrl = new URL(url, window.location.origin);
    partUrl.searchParams.set("uploadId", uploadId);
    partUrl.searchParams.set("partNumber", String(partNumber));
    const request = new XMLHttpRequest();
    request.open("PUT", `${partUrl.pathname}${partUrl.search}`);
    request.setRequestHeader("content-type", chunk.type || "application/octet-stream");
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) onProgress(event.loaded);
    });
    request.addEventListener("load", () => {
      if (request.status >= 200 && request.status < 300) {
        const payload = parseUploadXhrJson(request) as Partial<MultipartUploadedPart> | null;
        if (payload?.etag && payload.partNumber) {
          resolve({ partNumber: payload.partNumber, etag: payload.etag });
        } else {
          reject(new Error("Upload part response was invalid"));
        }
      } else {
        reject(new Error(readUploadXhrError(request) || `Upload part failed with ${request.status}`));
      }
    });
    request.addEventListener("error", () => reject(new Error("Upload part failed")));
    request.send(chunk);
  });
}

function normalizeMultipartPartSize(value: number | undefined): number {
  if (!Number.isFinite(value) || !value) return MULTIPART_UPLOAD_PART_SIZE_BYTES;
  return Math.max(5 * 1024 * 1024, Math.min(Math.floor(value), 90 * 1024 * 1024));
}

function parseUploadXhrJson(request: XMLHttpRequest): unknown {
  try {
    return request.responseText ? JSON.parse(request.responseText) : null;
  } catch {
    return null;
  }
}

function readUploadXhrError(request: XMLHttpRequest): string | null {
  const payload = parseUploadXhrJson(request);
  return readErrorMessage(payload);
}

async function reloadLibrary(): Promise<void> {
  try {
    const remoteLibrary = await readLibrary();
    const displayState = resolveLibraryDisplay({
      remoteLibrary,
      seedLibrary,
      environment: healthEnvironment,
      hostname: window.location.hostname,
    });
    configurationMissing = false;
    previewMode = displayState.previewMode;
    library = mergeCompletedUploadFiles(displayState.library, completedUploadFiles.values());
    for (const fileRecord of displayState.library.files) {
      if (fileRecord.status === "ready") completedUploadFiles.delete(fileRecord.id);
    }
  } catch {
    configurationMissing = true;
    applyUnavailableLibraryFallback(true);
  }
  libraryLoading = false;
  selectedFileId = pickSelectedFileId();
  selectedFileIds = selectedFileId ? new Set([selectedFileId]) : new Set();
  renderAll();
}

async function loadTrashItems(): Promise<void> {
  if (trashState.loading) return;
  trashState = { ...trashState, loading: true, error: null };
  renderFiles();
  try {
    const response = await fetchJson<DriveItemsResponse>("/api/trash");
    const folders = response.folders ?? response.items?.filter((item): item is { type: "folder"; folder: FolderRecord } => item.type === "folder").map((item) => item.folder) ?? [];
    const files = response.files ?? response.items?.filter((item): item is { type: "file"; file: FileRecord } => item.type === "file").map((item) => item.file) ?? [];
    trashState = { loading: false, loaded: true, error: null, files, folders };
  } catch (error) {
    trashState = { loading: false, loaded: true, error: errorMessage(error), files: [], folders: [] };
  }
  renderAll();
}

async function deleteSelectedFile(): Promise<void> {
  if (!selectedFileId) return;
  await deleteFileIds([selectedFileId], "Delete request");
}

async function deleteSelectedFiles(): Promise<void> {
  const fileIds = Array.from(selectedFileIds).filter((fileId) => library.files.some((entry) => entry.id === fileId && entry.status !== "deleted"));
  await deleteFileIds(fileIds, "Delete selected files");
}

async function setFileStarred(fileId: string, isStarred: boolean): Promise<void> {
  const previous = library;
  library = {
    ...library,
    files: library.files.map((fileRecord) => (fileRecord.id === fileId ? { ...fileRecord, isStarred, updatedAt: new Date().toISOString() } : fileRecord)),
  };
  renderAll();

  if (previewMode) {
    showToast(isStarred ? "Added to Starred" : "Removed from Starred");
    return;
  }

  try {
    await fetchJson<{ status: string }>(`/api/files/${encodeURIComponent(fileId)}/star`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ isStarred }),
    });
    showToast(isStarred ? "Added to Starred" : "Removed from Starred");
  } catch (error) {
    library = previous;
    renderAll();
    showToast(errorMessage(error), "error");
  }
}

async function deleteFileIds(fileIds: string[], queueName: string): Promise<void> {
  if (fileIds.length === 0 || !canWriteCurrentAccess()) return;
  const confirmed = window.confirm(fileIds.length === 1 ? "Move this item to the Recycle Bin?" : `Move ${fileIds.length} items to the Recycle Bin?`);
  if (!confirmed) return;

  if (previewMode) {
    const now = new Date().toISOString();
    library = { ...library, files: markFilesDeleted(library.files, new Set(fileIds), now) };
    selectedFileId = null;
    selectedFileIds = new Set();
    renderAll();
    showToast("Moved to Recycle Bin");
    return;
  }

  const failures: string[] = [];
  for (const fileId of fileIds) {
    try {
      await fetchJson<{ status: string; fileId: string }>(`/api/files/${encodeURIComponent(fileId)}`, { method: "DELETE" });
    } catch (error) {
      failures.push(errorMessage(error));
    }
  }

  selectedFileId = null;
  selectedFileIds = new Set();
  if (failures.length > 0) {
    uploadQueue = reduceUploadQueue(uploadQueue, {
      type: "add",
      id: `delete_${Date.now()}`,
      name: queueName,
      sizeBytes: 0,
    });
    const latest = uploadQueue[0];
    if (latest) {
      uploadQueue = reduceUploadQueue(uploadQueue, {
        type: "fail",
        id: latest.id,
        message: failures.length === 1 ? failures[0] : `${failures.length} delete requests failed`,
      });
    }
  }

  try {
    await reloadLibrary();
    selectedFileId = null;
    selectedFileIds = new Set();
    renderFiles();
    renderInspector();
    showToast(fileIds.length === 1 ? "Moved to Recycle Bin" : `${fileIds.length} items moved to Recycle Bin`);
  } catch (error) {
    uploadQueue = reduceUploadQueue(uploadQueue, {
      type: "add",
      id: `delete_${Date.now()}`,
      name: queueName,
      sizeBytes: 0,
    });
    const latest = uploadQueue[0];
    if (latest) {
      uploadQueue = reduceUploadQueue(uploadQueue, { type: "fail", id: latest.id, message: errorMessage(error) });
    }
    renderQueue();
  }
}

async function restoreTrashItem(itemId: string): Promise<void> {
  if (!itemId || !canWriteCurrentAccess()) return;
  try {
    await fetchJson<{ status: string }>(`/api/trash/${encodeURIComponent(itemId)}/restore`, { method: "POST" });
    trashState = {
      ...trashState,
      files: trashState.files.filter((fileRecord) => fileRecord.id !== itemId),
      folders: trashState.folders.filter((folderRecord) => folderRecord.id !== itemId),
    };
    await reloadLibrary();
    if (sidebarView === "trash") await loadTrashItems();
    showToast("Restored");
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

async function permanentlyDeleteTrashItem(itemId: string): Promise<void> {
  if (!itemId || !canWriteCurrentAccess()) return;
  const confirmed = window.confirm("Permanently delete this item? This cannot be undone.");
  if (!confirmed) return;
  try {
    await fetchJson<{ status: string }>(`/api/trash/${encodeURIComponent(itemId)}/permanent`, { method: "DELETE" });
    trashState = {
      ...trashState,
      files: trashState.files.filter((fileRecord) => fileRecord.id !== itemId),
      folders: trashState.folders.filter((folderRecord) => folderRecord.id !== itemId),
    };
    renderAll();
    showToast("Permanently deleted");
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

async function deleteFolder(folderId: string): Promise<void> {
  if (!folderId || deletingFolderIds.has(folderId)) return;
  if (!canWriteCurrentAccess()) {
    fileBrowserNotice = { message: "Current role cannot delete folders.", tone: "error" };
    renderFileBrowser();
    return;
  }
  const folderRecord = library.folders.find((entry) => entry.id === folderId);
  if (!folderRecord) return;
  const scope = getFolderDeletionScope(library.folders, library.files, folderId);
  const hasContents = scope.folderIds.length > 1 || scope.fileIds.length > 0;
  if (hasContents && !window.confirm(folderDeleteConfirmationMessage(folderRecord.name, scope.folderIds.length, scope.fileIds.length))) return;
  const folderIdSet = new Set(scope.folderIds);
  const fileIdSet = new Set(scope.fileIds);
  setFolderDeleting(folderId, true);
  fileBrowserNotice = { message: `Deleting "${folderRecord.name}"...`, tone: "info" };
  renderFiles();

  try {
    if (previewMode) {
      const now = new Date().toISOString();
      library = {
        ...library,
        folders: library.folders.filter((entry) => !folderIdSet.has(entry.id)),
        files: markFilesDeleted(library.files, fileIdSet, now),
      };
      if (filters.folderId && folderIdSet.has(filters.folderId)) {
        filters = { ...filters, folderId: null, projectId: folderRecord.projectId };
        recordBrowserHistory({ projectId: folderRecord.projectId, folderId: null }, "replace");
      }
      if (selectedFileId && fileIdSet.has(selectedFileId)) {
        selectedFileId = null;
        selectedFileIds = new Set();
      }
      fileBrowserNotice = { message: `Deleted "${folderRecord.name}".`, tone: "info" };
      renderAll();
      return;
    }

    await fetchJson<{ status: string; folderId: string }>(`/api/folders/${encodeURIComponent(folderId)}`, {
      method: "DELETE",
      headers: hasContents ? { "content-type": "application/json" } : undefined,
      body: hasContents ? JSON.stringify({ recursive: true }) : undefined,
    });
    if (filters.folderId && folderIdSet.has(filters.folderId)) {
      filters = { ...filters, folderId: null, projectId: folderRecord.projectId };
      recordBrowserHistory({ projectId: folderRecord.projectId, folderId: null }, "replace");
    }
    fileBrowserNotice = { message: `Deleted "${folderRecord.name}".`, tone: "info" };
    await reloadLibrary();
  } catch (error) {
    fileBrowserNotice = { message: `Delete failed: ${errorMessage(error)}`, tone: "error" };
    uploadQueue = reduceUploadQueue(uploadQueue, {
      type: "add",
      id: `delete_folder_${Date.now()}`,
      name: folderRecord.name,
      sizeBytes: 0,
    });
    const latest = uploadQueue[0];
    if (latest) {
      uploadQueue = reduceUploadQueue(uploadQueue, { type: "fail", id: latest.id, message: errorMessage(error) });
    }
    renderQueue();
    renderFiles();
    renderSidebar();
  } finally {
    setFolderDeleting(folderId, false);
    renderFiles();
    renderSidebar();
  }
}

function setFolderDeleting(folderId: string, isDeleting: boolean): void {
  const next = new Set(deletingFolderIds);
  if (isDeleting) next.add(folderId);
  else next.delete(folderId);
  deletingFolderIds = next;
}

function folderDeleteConfirmationMessage(folderName: string, folderCount: number, fileCount: number): string {
  const nestedFolderCount = Math.max(0, folderCount - 1);
  const folderLabel = nestedFolderCount === 1 ? "1 nested folder" : `${nestedFolderCount} nested folders`;
  const fileLabel = fileCount === 1 ? "1 file" : `${fileCount} files`;
  return `Delete "${folderName}" and all contained content? This will remove ${folderLabel} and ${fileLabel}.`;
}

async function loadActivityForSelected(): Promise<void> {
  const fileId = selectedFileId;
  if (!fileId) return;
  if (previewMode) {
    const selectedFile = library.files.find((entry) => entry.id === fileId);
    activityByFileId.set(fileId, {
      loading: false,
      error: null,
      data: [
        {
          id: `seed_activity_${fileId}_1`,
          fileId,
          actorEmail: selectedFile?.actorEmail ?? currentActorEmail,
          eventType: "preview",
          metadata: { mode: "seed" },
          createdAt: new Date("2026-06-17T08:00:00.000Z").toISOString(),
        },
        {
          id: `seed_activity_${fileId}_2`,
          fileId,
          actorEmail: currentActorEmail,
          eventType: "share_created",
          metadata: { mode: "seed" },
          createdAt: new Date("2026-06-16T13:30:00.000Z").toISOString(),
        },
      ],
    });
    renderInspector();
    return;
  }

  const existing = activityByFileId.get(fileId);
  if (existing?.loading || existing?.data) return;

  activityByFileId.set(fileId, { loading: true, data: null, error: null });
  renderInspector();
  try {
    const response = await fetchJson<ActivityResponse>(`/api/files/${encodeURIComponent(fileId)}/activity`);
    activityByFileId.set(fileId, { loading: false, data: response.activity, error: null });
  } catch (error) {
    activityByFileId.set(fileId, { loading: false, data: null, error: errorMessage(error) });
  }
  if (selectedFileId === fileId && inspectorTab === "activity") renderInspector();
}

async function loadRoleSettings(): Promise<void> {
  if (roleSettingsState.loading) return;
  roleSettingsState = { ...roleSettingsState, loading: true, error: null };
  renderRoleSettings();
  try {
    const response = await fetchJson<RolesResponse>("/api/roles");
    rolePolicies = response.roles;
    currentActorAccess = normalizeActorAccess(response.actorAccess, currentActorEmail);
    roleSettingsState = { loading: false, saving: false, error: null, message: null };
  } catch (error) {
    const message = errorMessage(error);
    roleSettingsState = { loading: false, saving: false, error: previewMode && message === "404 Not Found" ? null : message, message: null };
  }
  renderAccountIdentity();
  renderInspector();
}

async function saveRoleSettings(form: HTMLFormElement): Promise<void> {
  if (!currentActorAccess.canManageRoles) return;
  const updates = Array.from(form.querySelectorAll("[data-cv-role-permission]")).map((element) => {
    const select = element as unknown as HTMLSelectElement;
    return {
      id: select.dataset.cvRoleId || "",
      permission: select.value as FilePermissionLevel,
    };
  });
  roleSettingsState = { ...roleSettingsState, saving: true, error: null, message: null };
  renderRoleSettings();
  try {
    const response = await fetchJson<RolesResponse>("/api/roles", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ roles: updates }),
    });
    rolePolicies = response.roles;
    currentActorAccess = normalizeActorAccess(response.actorAccess, currentActorEmail);
    roleSettingsState = { loading: false, saving: false, error: null, message: "Role permissions saved." };
  } catch (error) {
    roleSettingsState = { loading: false, saving: false, error: errorMessage(error), message: null };
  }
  renderAccountIdentity();
  renderInspector();
}

interface ShareExpiryPayload {
  expiresInDays?: number;
  expiresAt?: string;
}

interface ShareUpdatePayload extends ShareExpiryPayload {
  allowDownload: boolean;
  isPublic: boolean;
}

function syncShareCustomExpiry(select: HTMLSelectElement): void {
  const form = select.closest<HTMLFormElement>("form");
  const input = form?.querySelector<HTMLInputElement>("[data-cv-share-custom-expiry]");
  if (!input) return;
  const custom = select.value === "custom";
  input.hidden = !custom;
  input.disabled = !custom;
  if (custom && !input.value) input.value = defaultShareCustomExpiryValue();
  if (custom) input.focus();
}

function shareExpiryPayloadFromForm(form: HTMLFormElement): ShareExpiryPayload {
  const formData = new FormData(form);
  const mode = String(formData.get("expiresInDays") || "7");
  if (mode === "custom") {
    const rawValue = String(formData.get("expiresAtLocal") || "");
    const expiresAt = new Date(rawValue);
    if (!rawValue || !Number.isFinite(expiresAt.getTime())) throw new Error("Choose a valid custom expiration time.");
    if (expiresAt.getTime() <= Date.now()) throw new Error("Choose a future expiration time.");
    if (expiresAt.getTime() > Date.now() + 365 * 24 * 60 * 60 * 1000) throw new Error("Choose an expiration within 365 days.");
    return { expiresAt: expiresAt.toISOString() };
  }

  const expiresInDays = Number(mode);
  return { expiresInDays: [1, 7, 30].includes(expiresInDays) ? expiresInDays : 7 };
}

function shareUpdatePayloadFromForm(form: HTMLFormElement, fallback: FileShareRecord): ShareUpdatePayload {
  const formData = new FormData(form);
  const permission = String(formData.get("sharePermission") || (fallback.allowDownload ? "download" : "view"));
  const audience = String(formData.get("shareAudience") || (fallback.isPublic ? "public" : "auth"));
  return {
    ...shareExpiryPayloadFromForm(form),
    allowDownload: permission === "download",
    isPublic: audience === "public",
  };
}

function expiresAtFromShareExpiryPayload(payload: ShareExpiryPayload): string {
  if (payload.expiresAt) return payload.expiresAt;
  const expiresInDays = payload.expiresInDays ?? 7;
  return new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString();
}

function defaultShareCustomExpiryValue(): string {
  return datetimeLocalValue(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
}

function minShareCustomExpiryValue(): string {
  return datetimeLocalValue(new Date(Date.now() + 60 * 1000));
}

function maxShareCustomExpiryValue(): string {
  return datetimeLocalValue(new Date(Date.now() + 365 * 24 * 60 * 60 * 1000));
}

function datetimeLocalValue(date: Date): string {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60 * 1000);
  return localDate.toISOString().slice(0, 16);
}

async function createShareForSelected(form: HTMLFormElement): Promise<void> {
  const fileId = selectedFileId;
  if (!fileId) return;
  const file = library.files.find((item) => item.id === fileId);
  if (!file || fileContentHold(file) || !canWriteCurrentAccess()) return;
  const formData = new FormData(form);
  const allowDownload = formData.get("allowDownload") === "on";
  const isPublic = formData.get("isPublic") === "on";
  const previous = getShareState(fileId);
  let expiryPayload: ShareExpiryPayload;
  try {
    expiryPayload = shareExpiryPayloadFromForm(form);
  } catch (error) {
    shareByFileId.set(fileId, { ...previous, loading: false, message: null, error: errorMessage(error) });
    renderInspector();
    return;
  }
  shareByFileId.set(fileId, { ...previous, loading: true, message: null, error: null });
  renderInspector();

  if (previewMode) {
    const link = formatShareUrl(window.location.href, `preview_${fileId}`, isPublic);
    shareByFileId.set(fileId, {
      ...previous,
      loading: false,
      link,
      message: allowDownload ? "Preview share link includes download permission." : "Preview share link is read-only.",
      error: null,
      shares: [
        {
          token: `preview_${fileId}`,
          fileId,
          createdByEmail: currentActorEmail,
          allowDownload,
          isPublic,
          expiresAt: expiresAtFromShareExpiryPayload(expiryPayload),
          createdAt: new Date().toISOString(),
          revokedAt: null,
          accessCount: 0,
          lastAccessedAt: null,
        },
      ],
    });
    activityByFileId.delete(fileId);
    renderInspector();
    showToast("链接已创建");
    return;
  }

  try {
    const response = await fetchJson<ShareCreateResponse>(`/api/files/${encodeURIComponent(fileId)}/share`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...expiryPayload, allowDownload, isPublic }),
    });
    shareByFileId.set(fileId, {
      ...previous,
      loading: false,
      link: formatShareUrl(window.location.href, response.share.token, response.share.isPublic),
      message: response.share.allowDownload ? "Link ready with download access." : "Read-only link ready.",
      error: null,
      shares: [response.share, ...(previous.shares ?? [])],
      listLoading: false,
      listError: null,
    });
    activityByFileId.delete(fileId);
    showToast("链接已创建");
  } catch (error) {
    shareByFileId.set(fileId, { ...previous, loading: false, link: null, message: null, error: errorMessage(error) });
    showToast("Create failed", "error");
  }
  renderInspector();
  if (inspectorTab === "activity") void loadActivityForSelected();
}

async function loadSharesForSelected(force = false): Promise<void> {
  const fileId = selectedFileId;
  if (!fileId || previewMode) return;
  const state = getShareState(fileId);
  if (!force && (state.listLoading || state.shares)) return;

  shareByFileId.set(fileId, { ...state, listLoading: true, listError: null });
  renderInspector();
  try {
    const response = await fetchJson<FileShareListResponse>(`/api/files/${encodeURIComponent(fileId)}/share`);
    shareByFileId.set(fileId, { ...getShareState(fileId), shares: response.shares, listLoading: false, listError: null });
  } catch (error) {
    shareByFileId.set(fileId, { ...getShareState(fileId), listLoading: false, listError: errorMessage(error) });
  }
  if (selectedFileId === fileId && inspectorTab === "details") renderInspector();
}

async function updateManagedShare(form: HTMLFormElement): Promise<void> {
  const fileId = selectedFileId;
  const token = form.dataset.cvShareToken;
  if (!fileId || !token) return;
  if (!canWriteCurrentAccess()) return;
  const state = getShareState(fileId);
  const currentShare = (state.shares ?? []).find((share) => share.token === token);
  if (!currentShare) return;
  let updatePayload: ShareUpdatePayload;
  try {
    updatePayload = shareUpdatePayloadFromForm(form, currentShare);
  } catch (error) {
    shareByFileId.set(fileId, { ...state, message: null, error: errorMessage(error) });
    renderInspector();
    return;
  }
  shareByFileId.set(fileId, { ...state, message: "Updating share link...", error: null });
  renderInspector();

  if (previewMode || token.startsWith("preview_")) {
    const expiresAt = expiresAtFromShareExpiryPayload(updatePayload);
    const nextShares = (getShareState(fileId).shares ?? []).map((share) =>
      share.token === token
        ? { ...share, expiresAt, allowDownload: updatePayload.allowDownload, isPublic: updatePayload.isPublic }
        : share
    );
    shareByFileId.set(fileId, { ...getShareState(fileId), shares: nextShares, message: "Share link updated.", error: null });
    renderInspector();
    showToast("已更新");
    return;
  }

  try {
    const response = await fetchJson<{ share: FileShareRecord }>(
      `/api/files/${encodeURIComponent(fileId)}/shares/${encodeURIComponent(token)}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(updatePayload),
      }
    );
    const nextShares = (getShareState(fileId).shares ?? []).map((share) => (share.token === token ? response.share : share));
    shareByFileId.set(fileId, { ...getShareState(fileId), shares: nextShares, message: "Share link updated.", error: null });
    showToast("已更新");
  } catch (error) {
    shareByFileId.set(fileId, { ...getShareState(fileId), message: null, error: errorMessage(error) });
    showToast("Update failed", "error");
  }
  renderInspector();
}

async function deleteManagedShare(token: string): Promise<void> {
  const fileId = selectedFileId;
  if (!fileId) return;
  if (!canWriteCurrentAccess()) return;
  const state = getShareState(fileId);
  shareByFileId.set(fileId, { ...state, message: "Deleting share link...", error: null });
  renderInspector();

  if (previewMode || token.startsWith("preview_")) {
    shareByFileId.set(fileId, { ...getShareState(fileId), shares: [], link: null, message: "Share link deleted.", error: null });
    renderInspector();
    showToast("已删除");
    return;
  }

  try {
    await fetchJson<{ status: string; token: string }>(`/api/files/${encodeURIComponent(fileId)}/shares/${encodeURIComponent(token)}`, {
      method: "DELETE",
    });
    const nextShares = (getShareState(fileId).shares ?? []).filter((share) => share.token !== token);
    shareByFileId.set(fileId, { ...getShareState(fileId), shares: nextShares, message: "Share link deleted.", error: null });
    showToast("已删除");
  } catch (error) {
    shareByFileId.set(fileId, { ...getShareState(fileId), message: null, error: errorMessage(error) });
    showToast("Delete failed", "error");
  }
  renderInspector();
}

async function copyManagedShareLink(token: string): Promise<void> {
  const fileId = selectedFileId;
  if (!fileId) return;
  const state = getShareState(fileId);
  const share = (state.shares ?? []).find((entry) => entry.token === token);
  try {
    await navigator.clipboard.writeText(formatShareUrl(window.location.href, token, share?.isPublic ?? false));
    shareByFileId.set(fileId, { ...state, message: "Copied.", error: null });
    showToast("已复制");
  } catch {
    shareByFileId.set(fileId, { ...state, message: "Copy failed.", error: null });
    showToast("Copy failed", "error");
  }
  renderInspector();
}

function getShareState(fileId: string): ShareUiState {
  return (
    shareByFileId.get(fileId) ?? {
      loading: false,
      link: null,
      message: null,
      error: null,
      shares: null,
      listLoading: false,
      listError: null,
    }
  );
}

async function copySelectedShareLink(): Promise<void> {
  const fileId = selectedFileId;
  if (!fileId) return;
  const state = shareByFileId.get(fileId);
  if (!state?.link) return;
  try {
    await navigator.clipboard.writeText(state.link);
    shareByFileId.set(fileId, { ...state, message: "Copied.", error: null });
    showToast("已复制");
  } catch {
    document.querySelector<HTMLInputElement>("[data-cv-share-link]")?.select();
    shareByFileId.set(fileId, { ...state, message: "Link selected.", error: null });
    showToast("已选中链接");
  }
  renderInspector();
}

function pickSelectedFileId(): string | null {
  const requestedFileId = new URLSearchParams(window.location.search).get("fileId");
  if (requestedFileId && library.files.some((entry) => entry.id === requestedFileId && entry.status !== "deleted")) {
    return requestedFileId;
  }
  if (selectedFileId && library.files.some((entry) => entry.id === selectedFileId && entry.status !== "deleted")) {
    return selectedFileId;
  }
  return library.files.find((entry) => entry.status !== "deleted")?.id ?? null;
}

function applyUnavailableLibraryFallback(preserveCurrentLibrary: boolean): void {
  const displayState = resolveLibraryDisplay({
    remoteLibrary: createInitialLibrary(seedLibrary),
    seedLibrary,
    environment: healthEnvironment,
    hostname: window.location.hostname,
  });
  previewMode = displayState.previewMode;
  if (previewMode) {
    library = displayState.library;
    uploadQueue = seedUploadQueue;
    return;
  }
  if (!preserveCurrentLibrary) {
    library = createInitialLibrary(emptyLibrary);
    uploadQueue = [];
  }
}

function normalizeActorAccess(value: ActorAccess | null | undefined, actorEmail: string): ActorAccess {
  if (!value) {
    return {
      actorEmail,
      roleId: "role_external",
      roleName: "Common_Out",
      permission: "none",
      canManageRoles: false,
    };
  }
  return {
    actorEmail: normalizeActorEmail(value.actorEmail || actorEmail, actorEmail || ""),
    roleId: value.roleId || "role_external",
    roleName: value.roleName || "Common_Out",
    permission: normalizePermission(value.permission),
    canManageRoles: value.canManageRoles === true,
  };
}

function normalizePermission(value: unknown): FilePermissionLevel {
  return value === "none" || value === "read" || value === "write" ? value : "read";
}

function canReadCurrentAccess(): boolean {
  return currentActorAccess.permission === "read" || currentActorAccess.permission === "write";
}

function canWriteCurrentAccess(): boolean {
  return currentActorAccess.permission === "write";
}

function uploadAccessPayload(): { visibility: FileVisibility; roleIds: string[] } {
  const allowedRoleIds = new Set(selectableUploadRolePolicies().map((role) => role.id));
  const roleIds = Array.from(uploadRoleIds).filter((roleId) => allowedRoleIds.has(roleId));
  if (uploadVisibility === "public" && !currentActorAccess.canManageRoles) {
    return { visibility: "private", roleIds: [] };
  }
  return {
    visibility: uploadVisibility,
    roleIds: uploadVisibility === "roles" ? roleIds : [],
  };
}

function permissionLabel(permission: FilePermissionLevel): string {
  if (permission === "none") return "No access";
  if (permission === "read") return "Read-only";
  return "Read and write";
}

function roleDescription(role: FileRolePolicy): string {
  if (role.scope === "owner") return "Owner / Super";
  if (role.scope === "domain") return `${role.domain || "domain"} ChemVault User`;
  return "External ChemVault User";
}

function fileVisibilityLabel(fileRecord: Pick<FileRecord, "visibility" | "roleIds">): string {
  if (fileRecord.visibility === "private") return "Private";
  if (fileRecord.visibility === "public") return "Public";
  const names = fileRecord.roleIds
    .map((roleId) => rolePolicies.find((role) => role.id === roleId)?.name || fallbackRolePolicies().find((role) => role.id === roleId)?.name || roleId)
    .join(", ");
  return names ? `Selected roles: ${names}` : "Selected roles";
}

function visibleRolePolicies(): FileRolePolicy[] {
  const roles = rolePolicies.length ? rolePolicies : fallbackRolePolicies();
  if (currentActorAccess.canManageRoles) return roles;
  const currentRole = roles.find((role) => role.id === currentActorAccess.roleId);
  return currentRole ? [currentRole] : [currentActorRolePolicy()];
}

function selectableUploadRolePolicies(): FileRolePolicy[] {
  return visibleRolePolicies().filter((role) => role.scope !== "owner");
}

function syncUploadRoleSelection(): void {
  if (uploadVisibility === "public" && !currentActorAccess.canManageRoles) {
    uploadVisibility = "private";
  }
  const selectableRoles = selectableUploadRolePolicies();
  const selectableRoleIds = new Set(selectableRoles.map((role) => role.id));
  uploadRoleIds = new Set(Array.from(uploadRoleIds).filter((roleId) => selectableRoleIds.has(roleId)));

  if (uploadVisibility === "roles" && !currentActorAccess.canManageRoles && selectableRoleIds.has(currentActorAccess.roleId)) {
    uploadRoleIds = new Set([currentActorAccess.roleId]);
  }
}

function currentActorRolePolicy(): FileRolePolicy {
  const now = "2026-06-18T00:00:00.000Z";
  return {
    id: currentActorAccess.roleId,
    name: currentActorAccess.roleName,
    description: "Current ChemVault User file role.",
    scope: "external",
    domain: null,
    permission: currentActorAccess.permission,
    isDefault: false,
    createdAt: now,
    updatedAt: now,
  };
}

function fallbackRolePolicies(): FileRolePolicy[] {
  const now = "2026-06-18T00:00:00.000Z";
  return [
    {
      id: "role_super",
      name: "Super",
      description: "Owner role with full file access.",
      scope: "owner",
      domain: null,
      permission: "write",
      isDefault: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "role_internal",
      name: "Common_In",
      description: "ChemVault User accounts from the ChemVault domain.",
      scope: "domain",
      domain: "chemvault.science",
      permission: "read",
      isDefault: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "role_external",
      name: "Common_Out",
      description: "External ChemVault User accounts.",
      scope: "external",
      domain: null,
      permission: "read",
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function toggleSelectedFile(fileId: string | null, selected: boolean): void {
  if (!fileId) return;
  const next = new Set(selectedFileIds);
  if (selected) {
    next.add(fileId);
    selectedFileId = fileId;
  } else {
    next.delete(fileId);
    if (selectedFileId === fileId) selectedFileId = next.values().next().value ?? null;
  }
  selectedFileIds = next;
}

function openSelectedFile(): void {
  const fileId = selectedFileId || selectedFileIds.values().next().value || null;
  if (!fileId || sidebarView === "trash") return;
  const fileRecord = library.files.find((entry) => entry.id === fileId && entry.status !== "deleted");
  if (!fileRecord) return;
  selectedFileId = fileRecord.id;
  selectedFileIds = new Set([fileRecord.id]);
  inspectorTab = previewKindForFile(fileRecord) === "unsupported" ? "details" : "preview";
  revealInspectorForSelection();
  renderFiles();
  renderInspector();
}

function isImeEvent(event: { isComposing: boolean; keyCode?: number }): boolean {
  // Some input methods report only the legacy composition code at the start or end of a conversion.
  return event.isComposing || event.keyCode === 229;
}

function isTextInputTarget(target: HTMLElement | null): boolean {
  if (!target) return false;
  return target.isContentEditable || Boolean(target.closest("input, textarea, select, [role=textbox], [role=searchbox], [role=combobox], [role=application]"));
}

function restoreSearchFocus(origin: HTMLElement, input: HTMLInputElement): void {
  if (origin.isConnected && origin !== document.body) origin.focus();
  if (document.activeElement !== input) return;

  // Filtering rebuilds the list and grid. Return to the same visible item, never its old row number.
  const row = origin.closest("[data-cv-file-row], [data-cv-browser-file-id], [data-cv-browser-folder-id], [data-cv-browser-project-id]");
  const key = ["data-cv-file-id", "data-cv-browser-file-id", "data-cv-browser-folder-id", "data-cv-browser-project-id"]
    .find((attribute) => row?.hasAttribute(attribute));
  const id = key && row?.getAttribute(key);
  if (id) {
    const items = document.querySelectorAll<HTMLElement>(`[${key}="${CSS.escape(id)}"]`);
    [...items].find((item) => item.getClientRects().length && item.tabIndex >= 0)?.focus();
  }
  if (document.activeElement === input) document.getElementById("files-workspace")?.focus();
}

function updateSortButtons(): void {
  document.querySelectorAll<HTMLElement>("[data-cv-sort]").forEach((button) => {
    const isActive = button.dataset.cvSort === fileSort.key;
    button.classList.toggle("is-active", isActive);
    const column = button.closest("th");
    if (isActive) column?.setAttribute("aria-sort", fileSort.direction === "asc" ? "ascending" : "descending");
    else column?.removeAttribute("aria-sort");
    button.dataset.cvSortDirection = isActive ? fileSort.direction : "";
  });
}

function updateQuickFilterButtons(): void {
  document.querySelectorAll<HTMLElement>("[data-cv-quick-filter]").forEach((button) => {
    const value = button.dataset.cvQuickFilter || null;
    const isActive = value === (filters.quickFilter ?? null);
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", isActive ? "true" : "false");
  });
}

function updateViewModeButtons(): void {
  document.querySelectorAll<HTMLElement>("[data-cv-view-mode]").forEach((button) => {
    const isActive = button.dataset.cvViewMode === viewMode;
    button.classList.toggle("segmented-control__button--active", isActive);
    button.setAttribute("aria-pressed", isActive ? "true" : "false");
  });
}

function updateTypeFilterControl(): void {
  document.querySelectorAll("[data-cv-type-filter]").forEach((select) => {
    (select as unknown as HTMLSelectElement).value = typeFilter;
  });
}

function quickFilterLabel(filter: FileQuickFilter): string {
  if (filter === "ready") return "Ready";
  if (filter === "starred") return "Starred";
  if (filter === "shared") return "Shared";
  if (filter === "failed") return "Needs review";
  return "Large objects";
}

async function downloadSelectionManifest(): Promise<void> {
  const selectedFiles = library.files.filter((entry) => selectedFileIds.has(entry.id));
  if (!canReadCurrentAccess() || !selectedFiles.length || selectedFiles.some(fileContentHold)) return;
  if (selectedFiles.length === 1) {
    window.location.href = `/api/files/${encodeURIComponent(selectedFiles[0].id)}/download`;
    return;
  }

  if (!previewMode) {
    try {
      const response = await fetch("/api/files/bulk-download", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fileIds: selectedFiles.map((entry) => entry.id) }),
      });
      if (!response.ok) {
        const payload = response.headers.get("content-type")?.includes("application/json") ? await response.json() : null;
        throw new Error(readErrorMessage(payload) || `${response.status} ${response.statusText}`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = downloadFilenameFromHeaders(response.headers, "chemvault-files.zip");
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast("已下载");
      return;
    } catch (error) {
      showToast(`Download failed: ${errorMessage(error)}`, "error");
      return;
    }
  }

  const manifest = {
    exportedAt: new Date().toISOString(),
    source: "ChemVault Files selection",
    files: selectedFiles.map((entry) => ({
      id: entry.id,
      name: entry.displayName,
      sizeBytes: entry.sizeBytes,
      type: typeLabel(entry),
      tags: entry.tags.map((tagRecord) => tagRecord.name),
    })),
  };
  const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "chemvault-selection-manifest.json";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast("已下载");
}

function downloadFilenameFromHeaders(headers: Headers, fallback: string): string {
  const disposition = headers.get("content-disposition") || "";
  const match = disposition.match(/filename="([^"]+)"/i) || disposition.match(/filename=([^;]+)/i);
  return match?.[1]?.trim() || fallback;
}

function applyLocalReviewTag(): void {
  if (selectedFileIds.size === 0) return;
  const reviewTag = tag("tag_review", "Review", "review", "#ff9f0a");
  library = {
    ...library,
    tags: mergeTags(library.tags, [reviewTag]),
    files: library.files.map((fileRecord) => {
      if (!selectedFileIds.has(fileRecord.id) || fileRecord.tags.some((entry) => entry.slug === reviewTag.slug)) return fileRecord;
      return { ...fileRecord, tags: [...fileRecord.tags, reviewTag] };
    }),
  };
  renderAll();
  showToast("The Review tag is temporary. Reloading this page clears it.", "info");
}

const modalCloseTimers = new WeakMap<HTMLElement, number>();
const modalCloseListeners = new WeakMap<HTMLElement, (event: TransitionEvent) => void>();
const modalCloseTokens = new WeakMap<HTMLElement, symbol>();
const modalTriggers = new WeakMap<HTMLElement, HTMLElement>();

function keepFocusWithin(container: HTMLElement, event: KeyboardEvent): void {
  const elements = [...container.querySelectorAll<HTMLElement>(
    'button, a[href], input, select, textarea, summary, [tabindex="0"]'
  )].filter(el => el.tabIndex >= 0 && !el.matches(":disabled") && !el.closest("[inert]") && el.getClientRects().length);
  if (!elements.length) return;
  // WebKit can skip links and buttons during native Tab navigation.
  const current = elements.findIndex(el => el === document.activeElement);
  const next = current < 0 ? (event.shiftKey ? elements.length - 1 : 0)
    : (current + (event.shiftKey ? -1 : 1) + elements.length) % elements.length;
  event.preventDefault();
  elements[next]?.focus();
}

function clearModalClose(modal: HTMLElement): void {
  const timer = modalCloseTimers.get(modal);
  if (timer !== undefined) window.clearTimeout(timer);
  modalCloseTimers.delete(modal);

  const listener = modalCloseListeners.get(modal);
  if (listener) modal.removeEventListener("transitionend", listener);
  modalCloseListeners.delete(modal);
  modalCloseTokens.delete(modal);
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

function modalState(modal: HTMLElement): ModalMotionState {
  const value = modal.dataset.cvModalState;
  return value === "opening" || value === "open" || value === "closing" ? value : "closed";
}

function openModal(modal: HTMLElement, focusSelector: string): void {
  clearModalClose(modal);

  const current = modalState(modal);
  if (current === "open" || current === "opening") return;

  if (document.activeElement instanceof HTMLElement) modalTriggers.set(modal, document.activeElement);
  modal.dataset.cvModalState = nextModalMotionState(current, "open");
  modal.hidden = false;
  requestAnimationFrame(() => {
    if (modalState(modal) === "opening") {
      modal.dataset.cvModalState = nextModalMotionState("opening", "opened");
    }
    const initial = modal.querySelector<HTMLElement>(focusSelector);
    (initial?.getClientRects().length ? initial : modal.querySelector<HTMLElement>("header button"))?.focus();
  });
}

function closeModal(modal: HTMLElement): void {
  const current = modalState(modal);
  const next = nextModalMotionState(current, "close");
  if (next === current) return;

  modal.dataset.cvModalState = next;
  const closeToken = Symbol();
  modalCloseTokens.set(modal, closeToken);
  const finish = () => {
    if (modalCloseTokens.get(modal) !== closeToken || modalState(modal) !== "closing") return;
    clearModalClose(modal);
    modal.hidden = true;
    modal.dataset.cvModalState = nextModalMotionState("closing", "closed");
    const trigger = modalTriggers.get(modal);
    if (trigger?.isConnected && !document.querySelector(".auth-modal:not([hidden])")) trigger.focus();
    modalTriggers.delete(modal);
  };

  const delay = closeDelayForMotion(prefersReducedMotion());
  if (delay === 0) {
    finish();
    return;
  }

  const onTransitionEnd = (event: TransitionEvent) => {
    if (event.target === modal && event.propertyName === "opacity") finish();
  };
  modalCloseListeners.set(modal, onTransitionEnd);
  modal.addEventListener("transitionend", onTransitionEnd);
  modalCloseTimers.set(modal, window.setTimeout(finish, delay + 80));
}

function openAuthModal(): void {
  const modal = document.querySelector<HTMLElement>("[data-cv-auth-modal]");
  if (!modal) return;
  renderAccountIdentity();
  openModal(modal, authStatus === "unauthenticated" ? "[data-cv-login-link]" : "[data-cv-auth-email]");
}

function closeAuthModal(): void {
  const modal = document.querySelector<HTMLElement>("[data-cv-auth-modal]");
  if (modal) closeModal(modal);
}

async function signOutCurrentUser(): Promise<void> {
  try {
    const response = await fetchJson<{ loginUrl?: string }>("/api/auth/logout", { method: "POST" });
    window.location.assign(response.loginUrl || currentLoginUrl || userLoginUrl(window.location.href));
  } catch {
    window.location.assign(currentLoginUrl || userLoginUrl(window.location.href));
  }
}

function openRoleModal(): void {
  const modal = document.querySelector<HTMLElement>("[data-cv-role-modal]");
  if (!modal) return;
  renderAccountIdentity();
  void loadRoleSettings();
  openModal(modal, "[data-cv-role-permission]:not(:disabled)");
}

function closeRoleModal(): void {
  const modal = document.querySelector<HTMLElement>("[data-cv-role-modal]");
  if (modal) closeModal(modal);
}

function folderCreationTarget(): { projectId: string; parentId: string | null; label: string } | null {
  const activeFolder = filters.folderId ? library.folders.find((folderRecord) => folderRecord.id === filters.folderId) ?? null : null;
  if (activeFolder) {
    return { projectId: activeFolder.projectId, parentId: activeFolder.id, label: activeFolder.name };
  }

  const activeProject = filters.projectId
    ? library.projects.find((projectRecord) => projectRecord.id === filters.projectId) ?? null
    : library.projects.length === 1
      ? library.projects[0]
      : null;

  return activeProject ? { projectId: activeProject.id, parentId: null, label: activeProject.name } : null;
}

function openFolderModal(): void {
  const modal = document.querySelector<HTMLElement>("[data-cv-folder-modal]");
  if (!modal) return;
  if (!canWriteCurrentAccess()) {
    showToast("Current role cannot create folders.", "error");
    return;
  }
  const target = folderCreationTarget();
  if (!target) {
    showToast("Open a project before creating a folder.", "info");
    return;
  }

  const input = modal.querySelector<HTMLInputElement>("[data-cv-folder-name]");
  const targetText = modal.querySelector<HTMLElement>("[data-cv-folder-target]");
  const status = modal.querySelector<HTMLElement>("[data-cv-folder-status]");
  const submit = modal.querySelector<HTMLButtonElement>("[data-cv-folder-submit]");
  if (input) input.value = "";
  if (targetText) targetText.textContent = `Create a folder in ${target.label}.`;
  if (status) {
    status.hidden = true;
    status.textContent = "";
    status.classList.remove("form-status--error");
  }
  if (submit) {
    submit.disabled = false;
    submit.textContent = "Create folder";
  }
  openModal(modal, "[data-cv-folder-name]");
  closeSidebarAfterCompactAction();
}

function closeFolderModal(): void {
  const modal = document.querySelector<HTMLElement>("[data-cv-folder-modal]");
  if (modal) closeModal(modal);
}

function openFileActionModal(mode: FileActionMode): void {
  if (!isFileActionMode(mode) || !selectedFileId) return;
  if (!canWriteCurrentAccess()) {
    showToast("Current role cannot modify files.", "error");
    return;
  }
  const fileRecord = library.files.find((entry) => entry.id === selectedFileId);
  const modal = document.querySelector<HTMLElement>("[data-cv-file-action-modal]");
  if (!fileRecord || !modal || (mode === "copy" && fileContentHold(fileRecord))) return;

  fileActionMode = mode;
  fileActionTargetId = fileRecord.id;
  fileActionSaving = false;

  const title = modal.querySelector<HTMLElement>("[data-cv-file-action-title]");
  const copy = modal.querySelector<HTMLElement>("[data-cv-file-action-copy]");
  const nameWrap = modal.querySelector<HTMLElement>("[data-cv-file-action-name-wrap]");
  const nameLabel = modal.querySelector<HTMLElement>("[data-cv-file-action-name-label]");
  const nameInput = modal.querySelector<HTMLInputElement>("[data-cv-file-action-name]");
  const folderWrap = modal.querySelector<HTMLElement>("[data-cv-file-action-folder-wrap]");
  const folderSelect = modal.querySelector("[data-cv-file-action-folder]") as HTMLSelectElement | null;
  const status = modal.querySelector<HTMLElement>("[data-cv-file-action-status]");
  const submit = modal.querySelector<HTMLButtonElement>("[data-cv-file-action-submit]");

  const actionLabels = fileActionLabels(mode);
  if (title) title.textContent = actionLabels.title;
  if (copy) copy.textContent = actionLabels.copy(fileRecord.displayName);
  if (nameLabel) nameLabel.textContent = mode === "copy" ? "Copy name" : "File name";
  if (nameInput) {
    nameInput.value = mode === "copy" ? copyFileName(fileRecord.displayName) : fileRecord.displayName;
    nameInput.required = mode !== "move";
  }
  if (nameWrap) nameWrap.hidden = mode === "move";
  if (folderWrap) folderWrap.hidden = mode === "rename";
  if (folderSelect) {
    folderSelect.innerHTML = renderFolderDestinationOptions(fileRecord);
    folderSelect.value = mode === "copy" || mode === "move" ? fileRecord.folderId ?? "" : "";
  }
  setFileActionStatus(status, "", false, true);
  if (submit) {
    submit.disabled = false;
    submit.textContent = actionLabels.submit;
  }
  openModal(modal, mode === "move" ? "[data-cv-file-action-folder]" : "[data-cv-file-action-name]");
}

function closeFileActionModal(): void {
  const modal = document.querySelector<HTMLElement>("[data-cv-file-action-modal]");
  if (modal) closeModal(modal);
  fileActionSaving = false;
  fileActionMode = null;
  fileActionTargetId = null;
}

async function submitFileAction(): Promise<void> {
  if (!fileActionMode || !fileActionTargetId || fileActionSaving) return;
  const modal = document.querySelector<HTMLElement>("[data-cv-file-action-modal]");
  const fileRecord = library.files.find((entry) => entry.id === fileActionTargetId);
  if (!modal || !fileRecord) return;

  const status = modal.querySelector<HTMLElement>("[data-cv-file-action-status]");
  if (fileActionMode === "copy") {
    const hold = fileContentHold(fileRecord);
    if (hold) {
      setFileActionStatus(status, hold.message, true);
      return;
    }
  }
  const submit = modal.querySelector<HTMLButtonElement>("[data-cv-file-action-submit]");
  const name = modal.querySelector<HTMLInputElement>("[data-cv-file-action-name]")?.value.trim() ?? "";
  const folderId = (modal.querySelector("[data-cv-file-action-folder]") as HTMLSelectElement | null)?.value.trim() || null;

  if ((fileActionMode === "rename" || fileActionMode === "copy") && !name) {
    setFileActionStatus(status, "File name is required.", true);
    modal.querySelector<HTMLInputElement>("[data-cv-file-action-name]")?.focus();
    return;
  }

  fileActionSaving = true;
  if (submit) {
    submit.disabled = true;
    submit.textContent = "Working";
  }
  setFileActionStatus(status, "Updating file...", false);

  try {
    if (fileActionMode === "rename") {
      await renameFile(fileRecord.id, name);
      showToast("已更新");
    } else if (fileActionMode === "move") {
      await moveFile(fileRecord.id, folderId);
      showToast("已移动");
    } else {
      await copyFileRecord(fileRecord.id, name, folderId);
      showToast("已复制");
    }
    closeFileActionModal();
    renderAll();
  } catch (error) {
    setFileActionStatus(status, errorMessage(error), true);
    showToast(errorMessage(error), "error");
  } finally {
    fileActionSaving = false;
    if (submit && !modal.hidden) {
      submit.disabled = false;
      submit.textContent = fileActionMode ? fileActionLabels(fileActionMode).submit : "Apply";
    }
  }
}

async function renameFile(fileId: string, displayName: string): Promise<void> {
  const updatedAt = new Date().toISOString();
  if (!previewMode) {
    await fetchJson<{ status: string; fileId: string }>(`/api/files/${encodeURIComponent(fileId)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ displayName }),
    });
  }
  library = {
    ...library,
    files: library.files.map((fileRecord) => (fileRecord.id === fileId ? { ...fileRecord, displayName, updatedAt } : fileRecord)),
  };
}

async function moveFile(fileId: string, folderId: string | null): Promise<void> {
  const folderRecord = folderId ? library.folders.find((entry) => entry.id === folderId) ?? null : null;
  const updatedAt = new Date().toISOString();
  let projectId = folderRecord?.projectId ?? library.files.find((entry) => entry.id === fileId)?.projectId ?? null;
  if (!previewMode) {
    const response = await fetchJson<{ status: string; fileId: string; folderId: string | null; projectId: string; updatedAt: string }>(
      `/api/files/${encodeURIComponent(fileId)}/move`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ folderId }),
      }
    );
    projectId = response.projectId;
  }
  library = {
    ...library,
    files: library.files.map((fileRecord) =>
      fileRecord.id === fileId
        ? { ...fileRecord, folderId, parentId: folderId, projectId: projectId ?? fileRecord.projectId, updatedAt }
        : fileRecord
    ),
  };
}

async function copyFileRecord(fileId: string, displayName: string, folderId: string | null): Promise<void> {
  const source = library.files.find((entry) => entry.id === fileId);
  if (!source) throw new Error("File was not found.");

  if (previewMode) {
    const folderRecord = folderId ? library.folders.find((entry) => entry.id === folderId) ?? null : null;
    const now = new Date().toISOString();
    library = {
      ...library,
      files: [
        {
          ...source,
          id: `local_copy_${Date.now()}_${Math.random().toString(16).slice(2)}`,
          displayName,
          originalName: displayName,
          folderId,
          parentId: folderId,
          projectId: folderRecord?.projectId ?? source.projectId,
          createdAt: now,
          updatedAt: now,
          downloadCount: 0,
        },
        ...library.files,
      ],
    };
    return;
  }

  const response = await fetchJson<{ status: string; file: FileRecord }>(`/api/files/${encodeURIComponent(fileId)}/copy`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: displayName, folderId }),
  });
  library = {
    ...library,
    files: [response.file, ...library.files.filter((entry) => entry.id !== response.file.id)],
  };
  selectedFileId = response.file.id;
  selectedFileIds = new Set([response.file.id]);
}

function renderFolderDestinationOptions(fileRecord: FileRecord): string {
  const projectRecord = library.projects.find((entry) => entry.id === fileRecord.projectId);
  const parts = [`<option value="">${escapeHtml(projectRecord ? `${projectRecord.name} root` : "Current project root")}</option>`];
  const foldersByProject = new Map<string, FolderRecord[]>();
  for (const folderRecord of library.folders) {
    const current = foldersByProject.get(folderRecord.projectId) ?? [];
    current.push(folderRecord);
    foldersByProject.set(folderRecord.projectId, current);
  }
  for (const project of library.projects) {
    const folders = foldersByProject.get(project.id) ?? [];
    if (folders.length === 0) continue;
    parts.push(`<optgroup label="${escapeAttr(project.name)}">`);
    for (const folderRecord of folders.sort((left, right) => left.path.localeCompare(right.path))) {
      const depth = Math.max(0, folderRecord.path.split("/").filter(Boolean).length - 1);
      const prefix = depth ? `${"  ".repeat(depth)}- ` : "";
      parts.push(`<option value="${escapeAttr(folderRecord.id)}">${escapeHtml(prefix + folderRecord.name)}</option>`);
    }
    parts.push("</optgroup>");
  }
  return parts.join("");
}

function fileActionLabels(mode: FileActionMode): { title: string; submit: string; copy: (name: string) => string } {
  if (mode === "rename") return { title: "Rename file", submit: "Rename", copy: (name) => `Rename ${name}.` };
  if (mode === "move") return { title: "Move file", submit: "Move", copy: (name) => `Move ${name} to another folder.` };
  return { title: "Copy file", submit: "Copy", copy: (name) => `Create a copy of ${name}.` };
}

function copyFileName(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return `${name} copy`;
  return `${name.slice(0, dot)} copy${name.slice(dot)}`;
}

function isFileActionMode(value: string | null | undefined): value is FileActionMode {
  return value === "rename" || value === "move" || value === "copy";
}

function setFileActionStatus(element: HTMLElement | null, message: string, isError: boolean, hidden = false): void {
  if (!element) return;
  element.hidden = hidden;
  element.textContent = message;
  element.classList.toggle("form-status--error", isError);
}

async function createFolderFromModal(form: HTMLFormElement): Promise<void> {
  const modal = document.querySelector<HTMLElement>("[data-cv-folder-modal]");
  const input = form.querySelector<HTMLInputElement>("[data-cv-folder-name]");
  const status = form.querySelector<HTMLElement>("[data-cv-folder-status]");
  const submit = form.querySelector<HTMLButtonElement>("[data-cv-folder-submit]");
  const target = folderCreationTarget();
  const name = input?.value.trim() ?? "";

  if (!target) {
    setFolderModalStatus(status, "Open a project before creating a folder.", true);
    return;
  }
  if (!name) {
    setFolderModalStatus(status, "Folder name is required.", true);
    input?.focus();
    return;
  }

  if (submit) {
    submit.disabled = true;
    submit.textContent = "Creating";
  }

  try {
    const response = await fetchJson<{ folder: FolderRecord }>("/api/folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId: target.projectId, parentId: target.parentId, name }),
    });
    library = {
      ...library,
      folders: upsertFolder(library.folders, response.folder),
    };
    sidebarView = null;
    filters = { ...filters, projectId: response.folder.projectId, folderId: response.folder.id, tagSlug: null, quickFilter: null };
    recordBrowserHistory({ projectId: response.folder.projectId, folderId: response.folder.id }, "push");
    selectedFileId = null;
    selectedFileIds = new Set();
    fileBrowserNotice = { tone: "info", message: `Opened ${response.folder.name}` };
    if (modal) closeModal(modal);
    showToast(`Folder ready: ${response.folder.name}`, "success");
    renderAll();
  } catch (error) {
    setFolderModalStatus(status, errorMessage(error), true);
  } finally {
    if (submit) {
      submit.disabled = false;
      submit.textContent = "Create folder";
    }
  }
}

function setFolderModalStatus(element: HTMLElement | null, message: string, isError: boolean): void {
  if (!element) return;
  element.hidden = false;
  element.textContent = message;
  element.classList.toggle("form-status--error", isError);
}

function upsertFolder(folders: FolderRecord[], folder: FolderRecord): FolderRecord[] {
  const exists = folders.some((entry) => entry.id === folder.id);
  return exists ? folders.map((entry) => (entry.id === folder.id ? folder : entry)) : [...folders, folder];
}

function openUploadModal(options: { reset?: boolean } = {}): void {
  const modal = document.querySelector<HTMLElement>("[data-cv-upload-modal]");
  if (!modal) return;
  if (options.reset) resetUploadModalState(modal);
  renderQueue();
  renderUploadAccessControls();
  void loadRoleSettings();
  openModal(modal, "[data-cv-file-picker]");
}

function resetUploadModalState(modal: HTMLElement): void {
  uploadQueue = reduceUploadQueue(uploadQueue, { type: "clear" });
  uploadVisibility = "private";
  uploadRoleIds = new Set(selectableUploadRolePolicies().map((role) => role.id));
  modal.querySelectorAll<HTMLInputElement>("[data-cv-file-input], [data-cv-folder-input]").forEach((input) => {
    input.value = "";
  });
}

function closeUploadModal(): void {
  const modal = document.querySelector<HTMLElement>("[data-cv-upload-modal]");
  if (modal) closeModal(modal);
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function driveTypeFilterFromValue(value: string): DriveTypeFilter {
  return value === "image" ||
    value === "document" ||
    value === "spreadsheet" ||
    value === "presentation" ||
    value === "pdf" ||
    value === "code" ||
    value === "other"
    ? value
    : "all";
}

function fileMatchesTypeFilter(fileRecord: FileRecord): boolean {
  if (typeFilter === "all") return true;
  return driveTypeForFile(fileRecord) === typeFilter;
}

function driveTypeForFile(fileRecord: FileRecord): Exclude<DriveTypeFilter, "all"> {
  const name = fileRecord.displayName.toLowerCase();
  const mime = (fileRecord.mimeType || "").toLowerCase();
  if (previewKindForFile(fileRecord) === "image") return "image";
  if (mime.includes("pdf") || name.endsWith(".pdf")) return "pdf";
  if (mime.includes("spreadsheet") || /\.(xlsx|xls|csv|tsv)$/.test(name)) return "spreadsheet";
  if (mime.includes("presentation") || /\.(ppt|pptx|key)$/.test(name)) return "presentation";
  if (mime.includes("word") || mime.includes("document") || /\.(doc|docx|rtf|odt)$/.test(name)) return "document";
  if (/(\.ts|\.tsx|\.js|\.jsx|\.json|\.css|\.html|\.md|\.py|\.sql|\.r|\.java|\.cpp|\.c|\.h)$/.test(name)) return "code";
  return "other";
}

function typeLabel(fileRecord: FileRecord): string {
  if (fileRecord.mimeType?.includes("jcamp")) return "JCAMP-DX";
  if (fileRecord.mimeType === "application/pdf") return "PDF";
  if (fileRecord.mimeType === "text/csv") return "CSV";
  return extensionForFile(fileRecord);
}

function extensionForFile(fileRecord: FileRecord): string {
  if (fileRecord.mimeType?.includes("jcamp")) return "JCAMP";
  return extensionForName(fileRecord.displayName);
}

function extensionForName(name: string): string {
  const extension = name.includes(".") ? name.split(".").pop() || "FILE" : "FILE";
  return extension.slice(0, 5).toUpperCase();
}

function initialsForEmail(email: string): string {
  const localPart = email.split("@")[0] || "cv";
  const parts = localPart.split(/[._-]+/).filter(Boolean);
  const initials = parts.length > 1 ? `${parts[0][0] ?? ""}${parts[1][0] ?? ""}` : localPart.slice(0, 2);
  return initials.toUpperCase() || "CV";
}

function slugify(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "untitled";
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Request failed";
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

function lockIcon(): string {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3M6.5 10h11A1.5 1.5 0 0 1 19 11.5v7A1.5 1.5 0 0 1 17.5 20h-11A1.5 1.5 0 0 1 5 18.5v-7A1.5 1.5 0 0 1 6.5 10Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" /></svg>`;
}

function folderIcon(): string {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H10l2 2h5.5A2.5 2.5 0 0 1 20 9.5v7A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5v-9Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" /></svg>`;
}

function chevronIcon(direction: "down" | "right"): string {
  const path = direction === "down" ? "m8 10 4 4 4-4" : "m10 8 4 4-4 4";
  return `<svg class="icon folder-row__chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>`;
}

function closeIcon(): string {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>`;
}

function checkIcon(): string {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 12 3.2 3.2L17.5 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8" /></svg>`;
}

function warningIcon(): string {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 4 9 16H3l9-16Zm0 5v5m0 3v.1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>`;
}

function spinnerIcon(): string {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 1-8.5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>`;
}

function fileIcon(): string {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h6l4 4V20a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 6 20V5A1.5 1.5 0 0 1 7.5 3.5Zm6 0V8h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" /></svg>`;
}

function starIcon(): string {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.8 2.5 5.1 5.6.8-4.1 4 1 5.6-5-2.6-5 2.6 1-5.6-4.1-4 5.6-.8L12 3.8Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" /></svg>`;
}

function moreIcon(): string {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6.5h.01M12 12h.01M12 17.5h.01" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" /></svg>`;
}

function trashIcon(): string {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11v6m6-6v6M5 7h14m-2 0-.8 12.2A2 2 0 0 1 14.2 21H9.8a2 2 0 0 1-2-1.8L7 7m3-3h4l1 3H9l1-3Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>`;
}
