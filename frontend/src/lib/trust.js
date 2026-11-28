import { useMemo } from "react";
import { LICENCE } from "@/config";
import { POLICIES } from "@/content/trust";
import { useGet } from "@/lib/hooks";
import { getCached } from "@/lib/api";

// The Trust Centre is written in the admin panel (Admin > Trust centre). src/config.js and src/content/trust.js
// are only the fallback while the server cannot be reached.
export const paragraphs = (text) => String(text || "").split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);

export const toLicence = (d) => ({
  number: d?.licence?.number ?? LICENCE.number,
  authority: d?.licence?.authority ?? LICENCE.authority,
  validUntil: d?.licence?.valid_until ?? LICENCE.validUntil,
  verifyUrl: d?.licence?.verify_url ?? LICENCE.verifyUrl,
});

export function useTrust() {
  const { data, loading, error } = useGet("/trust/");
  return useMemo(() => ({
    loading,
    licence: toLicence(data),
    policies: data ? data.policies : error ? POLICIES.map((p, i) => ({ id: p.id, title: p.title, body: p.body.join("\n\n") })) : [],
    board: data?.board || [],
    team: data?.team || [],
  }), [data, loading, error]);
}

// For code that is not a React component (the quotation PDF)
export async function fetchLicence() {
  try { const r = await getCached("/trust/"); return toLicence(r.ok ? r.data : null); } catch { return toLicence(null); }
}
