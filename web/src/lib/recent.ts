export interface RecentImport {
  id: string;
  label: string;
  at: number;
}

const KEY = "suppliersync.recent";

export function loadRecent(): RecentImport[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function saveRecent(list: RecentImport[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 6)));
  } catch {
    // Storage can be blocked. The page works without it.
  }
}
