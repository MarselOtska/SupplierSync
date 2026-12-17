// Links to the other tools the stack runs. The hostname follows the page so 127.0.0.1 works too.
const host = typeof window === "undefined" ? "localhost" : window.location.hostname;

export const GRAFANA_URL = `http://${host}:15300/d/supplier-ops`;
export const JAEGER_URL = `http://${host}:15686`;

export function jaegerSearchUrl(importId: string): string {
  const tags = encodeURIComponent(JSON.stringify({ import_id: importId }));
  return `${JAEGER_URL}/search?service=catalog&tags=${tags}`;
}
