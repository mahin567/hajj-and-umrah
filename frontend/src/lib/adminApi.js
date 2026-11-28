import { useCallback, useEffect, useState } from "react";
import { API } from "@/config";

// The admin token lives only in this browser tab (sessionStorage): closing the tab signs you out.
const KEY = "otw_admin_token";
export const getToken = () => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
export const setToken = (t) => { try { t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY); } catch { /* storage blocked */ } };

export async function adminFetch(path, { method = "GET", body } = {}) {
  const token = getToken();
  try {
    const r = await fetch(`${API}/manage${path}`, {
      method,
      credentials: "omit",
      headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Token ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try { data = await r.json(); } catch { /* empty body */ }
    if ((r.status === 401 || r.status === 403) && token) { setToken(null); window.dispatchEvent(new Event("admin-logout")); }
    return { ok: r.ok, status: r.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

/** Loads a list once and lets screens patch rows locally. */
export function useList(path) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    const r = await adminFetch(`/${path}/`);
    if (r.ok) setItems(Array.isArray(r.data) ? r.data : r.data?.results || []);
    else setError(r.status === 0 ? "Cannot reach the server. Is Django running?" : "Could not load this list.");
  }, [path]);
  useEffect(() => { setItems(null); load(); }, [load]);
  return { items, setItems, error, reload: load };
}

/** Download a file the server protects with the staff login (for example a visitor's quotation PDF). */
export async function adminDownload(path, filename) {
  const token = getToken();
  try {
    const r = await fetch(`${API}/manage${path}`, { credentials: "omit", headers: token ? { Authorization: `Token ${token}` } : {} });
    if (!r.ok) return false;
    const a = document.createElement("a"); a.href = URL.createObjectURL(await r.blob()); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    return true;
  } catch { return false; }
}

/** Upload one picture (multipart). Returns { ok, status, data }. */
export async function adminUpload(path, file) {
  const token = getToken();
  const form = new FormData();
  form.append("file", file, file.name || "picture.jpg");
  try {
    const r = await fetch(`${API}/manage${path}`, { method: "POST", credentials: "omit", headers: { Accept: "application/json", ...(token ? { Authorization: `Token ${token}` } : {}) }, body: form });
    let data = null;
    try { data = await r.json(); } catch { /* empty body */ }
    if ((r.status === 401 || r.status === 403) && token) { setToken(null); window.dispatchEvent(new Event("admin-logout")); }
    return { ok: r.ok, status: r.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

/** Shrink a photo before upload (max 1600 px wide, JPEG). Phone photos are often 5 MB+; this makes them ~200 KB and removes location data. Falls back to the original file. */
export async function shrinkImage(file, maxSide = 1600) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); // transparent PNGs get a white background, not black
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.85));
    return blob ? new File([blob], "picture.jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}
