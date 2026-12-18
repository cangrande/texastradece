export async function postJson<T = Record<string, unknown>>(url: string, body: unknown): Promise<{ status: number; data: T & { ok?: boolean; error?: string } }> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
  let data: unknown = {};
  try {
    data = await res.json();
  } catch {
    /* non-JSON error body */
  }
  return { status: res.status, data: data as T & { ok?: boolean; error?: string } };
}
