import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const isConfigured = Boolean(
  url && key && !url.includes("YOUR-PROJECT"),
);
export const supabase = isConfigured ? createClient(url, key) : null;
export const PHOTO_BUCKET = "visit-photos";

/** Signed URLs for private photos. Returns { [path]: url }. */
export async function signPhotos(paths, expiresIn = 3600) {
  const unique = [...new Set(paths.filter(Boolean))];
  const out = {};
  for (let i = 0; i < unique.length; i += 100) {
    const chunk = unique.slice(i, i + 100);
    const { data, error } = await supabase.storage
      .from(PHOTO_BUCKET)
      .createSignedUrls(chunk, expiresIn);
    if (error) throw error;
    data.forEach((d) => {
      if (d.signedUrl) out[d.path] = d.signedUrl;
    });
  }
  return out;
}

export function errMsg(e) {
  return e?.message || e?.error_description || String(e);
}
