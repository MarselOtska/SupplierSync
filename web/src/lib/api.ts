// Every call goes to /api. Vite (dev) and nginx (production) forward it to the ingestion API and
// add the bearer token, so no credential is shipped to the browser.

export type FaultMode = "healthy" | "throttle" | "timeout" | "offline";

export interface ImportStatus {
  id: string;
  status: string;
  rows: number;
  rejects: number;
  pending: number;
  delivered: number;
  rejectUrl: string | null;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    const headers = new Headers(init?.headers);
    const key = sessionStorage.getItem("workspaceKey");
    if (key) headers.set("Authorization", "Bearer " + key);
    res = await fetch(`/api${path}`, { ...init, headers });
  } catch {
    throw new ApiError("Cannot reach the API. Check that the stack is running with docker compose up -d.", 0);
  }
  const text = await res.text();
  if (!res.ok) {
    const detail = text.replace(/^"|"$/g, "").slice(0, 160);
    throw new ApiError(detail ? `${detail} (HTTP ${res.status})` : `The API answered HTTP ${res.status}.`, res.status);
  }
  return (text ? JSON.parse(text) : undefined) as T;
}

export const createImport = (supplier:string) =>
  request<{ id: string; uploadUrl: string }>(`/imports?supplier=${encodeURIComponent(supplier)}`, { method: "POST" });

export const finalizeImport = (id: string) =>
  request<{ id: string; statusUrl: string }>(`/imports/${id}/finalize`, { method: "POST" });

export const getImport = (id: string, signal?: AbortSignal) =>
  request<ImportStatus>(`/imports/${id}`, { signal });

export const setFault = (mode: FaultMode) =>
  request<void>(`/fake/fault/${mode}`, { method: "POST" });

export async function checkHealth(): Promise<boolean> {
  try {
    const res = await fetch("/api/health/ready");
    return res.ok;
  } catch {
    return false;
  }
}

/** PUT the file to the presigned URL. XMLHttpRequest is used because fetch cannot report upload progress. */
export function uploadToPresignedUrl(url: string, file: Blob, onProgress: (fraction: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new ApiError(`The storage upload was refused (HTTP ${xhr.status}).`, xhr.status));
    xhr.onerror = () =>
      reject(new ApiError("The browser could not reach the upload URL. The storage CORS rule may be missing.", 0));
    // A Blob with no type keeps the browser from adding a Content-Type the signature did not cover.
    xhr.send(new Blob([file]));
  });
}
