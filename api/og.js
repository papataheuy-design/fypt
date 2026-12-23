export default async function handler(req, res) {
  const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const id = String(rawId || "").replace(/[^a-zA-Z0-9_-]/g, "");

  const projectId = "fypt-1000";
  const host = req.headers["x-forwarded-host"] || req.headers.host || "fypt.vercel.app";
  const proto = req.headers["x-forwarded-proto"] || "https";
  const origin = `${proto}://${host}`;

  const playerUrl = id
    ? `${origin}/show.html?id=${encodeURIComponent(id)}`
    : `${origin}/show.html`;
  const shareUrl = id
    ? `${origin}/show?id=${encodeURIComponent(id)}`
    : `${origin}/show`;

  let title = "Saksikan Video Ini!";
  let description = "Cek langsung video menarik ini.";
  let image = `${origin}/thumb-default.jpg`;

  if (id) {
    try {
      const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery`;
      const response = await fetch(firestoreUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: "links" }],
            where: {
              fieldFilter: {
                field: { fieldPath: "authLink" },
                op: "EQUAL",
                value: { stringValue: id }
              }
            },
            limit: 1
          }
        })
      });

      if (response.ok) {
        const rows = await response.json();
        const fields = rows?.[0]?.document?.fields;

        if (fields) {
          const videoLink = fields.videoLink?.stringValue || "";
          const customThumb = fields.thumbnailUrl?.stringValue || "";
          const popupTitle = fields.settings?.mapValue?.fields?.popupTitle?.stringValue;
          const bannerText = fields.settings?.mapValue?.fields?.bannerText?.stringValue;

          title = popupTitle || title;
          description = bannerText || description;
          image =
            (isHttpUrl(customThumb) ? customThumb : null) ||
            extractYouTubeThumbnail(videoLink) ||
            (isTikTokUrl(videoLink) ? await fetchTikTokThumb(videoLink) : null) ||
            image;
        }
      }
    } catch (err) {
      console.error("OG Firestore lookup failed:", err);
    }
  }

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>

  <meta property="og:type" content="video.other">
  <meta property="og:site_name" content="FYPT">
  <meta property="og:url" content="${escapeHtml(shareUrl)}">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:image" content="${escapeHtml(image)}">
  <meta property="og:image:secure_url" content="${escapeHtml(image)}">
  <meta property="og:image:width" content="1280">
  <meta property="og:image:height" content="720">

  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  <meta name="twitter:image" content="${escapeHtml(image)}">

  <meta http-equiv="refresh" content="0;url=${escapeHtml(playerUrl)}">
</head>
<body>
  <p>Mengalihkan ke pemutar video...</p>
  <script>window.location.replace(${JSON.stringify(playerUrl)});</script>
</body>
</html>`;

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=86400");
  return res.status(200).send(html);
}

function isHttpUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function extractYouTubeThumbnail(url) {
  if (!url) return null;
  const match = url.match(/(?:v=|\/shorts\/|\/embed\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match ? `https://i.ytimg.com/vi/${match[1]}/hqdefault.jpg` : null;
}

function isTikTokUrl(url) {
  return /tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com/i.test(url || "");
}

async function fetchTikTokThumb(videoUrl) {
  try {
    const res = await fetch(
      `https://www.tiktok.com/oembed?url=${encodeURIComponent(videoUrl)}`,
      { signal: AbortSignal.timeout(2500) }
    );
    if (!res.ok) return null;
    const data = await res.json();
    return isHttpUrl(data?.thumbnail_url) ? data.thumbnail_url : null;
  } catch {
    return null;
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[ch]));
}
