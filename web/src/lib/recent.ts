export interface RecentImport {
  id: string;
  label: string;
  at: number;
}

const privateWorkspace = !!sessionStorage.getItem("workspaceKey");
const KEY = "suppliersync.recent";
const storage = privateWorkspace ? sessionStorage : localStorage;

export function loadRecent(): RecentImport[] {
  try {
    const parsed = JSON.parse(storage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function saveRecent(list: RecentImport[]) {
  try {
    storage.setItem(KEY, JSON.stringify(list.slice(0, 6)));
  } catch {
    // Storage can be blocked. The page works without it.
  }
}
