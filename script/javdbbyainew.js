// JavDB -> Jable/MissAV search -> JavPlay shortcut
// Stash response script

const body = typeof $response !== "undefined" && $response.body ? $response.body : "";

if (!body) {
  $done({});
} else {
  const code = extractMovieNumber(body);
  if (!code) {
    console.log("[JavDB-Zipym] 未找到当前影片番号");
    $done({ body });
  } else {
    const key = code.toLowerCase();
    const cacheKey = "javdb_search_lock_" + key;
    const now = Date.now();
    let last = 0;

    if (typeof $persistentStore !== "undefined") {
      last = parseInt($persistentStore.read(cacheKey) || "0", 10) || 0;
    }
    if (now - last < 10000) {
      $done({ body });
    } else {
      if (typeof $persistentStore !== "undefined") {
        $persistentStore.write(String(now), cacheKey);
      }
      console.log("[JavDB-Zipym] 开始搜索番号：" + key.toUpperCase());
      searchJable(key, body);
    }
  }
}

function extractMovieNumber(text) {
  try {
    const data = JSON.parse(text);
    const candidates = [
      data && data.data && data.data.movie && data.data.movie.number,
      data && data.movie && data.movie.number
    ];
    for (const value of candidates) {
      if (typeof value === "string" && value.trim()) return value.trim();
    }
  } catch (_) {}

  // Fallback: restrict extraction to the current movie object.
  const m = text.match(/"movie"\s*:\s*\{[\s\S]*?"number"\s*:\s*"([^"\\]+)"/i);
  return m ? m[1].trim() : "";
}

function headers(referer) {
  return {
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) " +
      "AppleWebKit/537.36 (KHTML, like Gecko) " +
      "Chrome/120.0.0.0 Safari/537.36",
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9," +
      "image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    Referer: referer
  };
}

function statusOf(response) {
  return response && (response.statusCode || response.status || 0);
}

function responseBody(response) {
  if (!response) return "";
  if (typeof response.body === "string") return response.body;
  if (typeof response.data === "string") return response.data;
  return "";
}

function searchJable(code, originalBody) {
  const q = encodeURIComponent(code);
  const url =
    "https://jable.tv/search/" + q +
    "/?mode=async&function=get_block" +
    "&block_id=list_videos_videos_list_search_result&q=" + q;

  $httpClient.get({ url, headers: headers("https://jable.tv/") }, function (error, response) {
    const html = responseBody(response);
    const status = statusOf(response);
    const page = extractJableUrl(html);

    console.log("[JavDB-Zipym] Jable status=" + status);
    if (!error && status >= 200 && status < 400 && page) {
      handleSuccess(code, page, "Jable", originalBody);
    } else {
      console.log("[JavDB-Zipym] Jable 搜索失败，尝试 MissAV");
      searchMissAV(code, originalBody);
    }
  });
}

function extractJableUrl(html) {
  const patterns = [
    /href=["'](https?:\/\/jable\.tv\/videos\/[^"'?#]+\/?)["']/i,
    /href=["'](\/videos\/[^"'?#]+\/?)["']/i
  ];
  for (const pattern of patterns) {
    const m = String(html || "").match(pattern);
    if (m) return m[1].startsWith("http") ? m[1] : "https://jable.tv" + m[1];
  }
  return "";
}

function searchMissAV(code, originalBody) {
  const url = "https://missav.fans/cn/search/" + encodeURIComponent(code);

  $httpClient.get(
    { url: url, headers: headers("https://missav.fans/") },
    function (error, response) {
      const html = responseBody(response);
      const status = statusOf(response);
      const page = extractMissAVUrl(html, code);

      console.log("[JavDB-Zipym] MissAV status=" + status);
      console.log("[JavDB-Zipym] MissAV body length=" + String(html).length);
      console.log("[JavDB-Zipym] MissAV result=" + page);

      if (!error && status >= 200 && status < 400 && page) {
        handleSuccess(code, page, "MissAV", originalBody);
        return;
      }

      console.log(
        "[JavDB-Zipym] Jable 和 MissAV 均未找到：" +
          code.toUpperCase()
      );
      $done({ body: originalBody });
    }
  );
}

function extractMissAVUrl(html, code) {
  const text = String(html || "");
  const wanted = String(code || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const linkPattern = /href\s*=\s*["']([^"']+)["']/gi;
  let match;

  while ((match = linkPattern.exec(text)) !== null) {
    let url = match[1];
    if (!url) continue;
    if (url.indexOf("//") === 0) url = "https:" + url;
    else if (url.charAt(0) === "/") url = "https://missav.fans" + url;

    const lower = url.toLowerCase();
    const normalized = lower.replace(/[^a-z0-9]/g, "");
    if (
      lower.indexOf("missav.fans/cn/") === -1 ||
      lower.indexOf("/search/") !== -1 ||
      lower.indexOf("/login") !== -1 ||
      lower.indexOf("/terms") !== -1 ||
      lower.indexOf("/privacy") !== -1 ||
      lower.indexOf("/contact") !== -1 ||
      lower.indexOf("/category") !== -1 ||
      lower.indexOf("/actress") !== -1 ||
      lower.indexOf("/genre") !== -1 ||
      lower.indexOf("/maker") !== -1 ||
      lower === "https://missav.fans/cn/"
    ) continue;

    if (normalized.indexOf(wanted) !== -1 || /\/cn\/[^/]+/.test(lower)) {
      return url.split("#")[0].split("?")[0];
    }
  }

  const fallback = text.match(/https?:\/\/missav\.fans\/cn\/[a-z0-9][a-z0-9-]+/i);
  return fallback ? fallback[0] : "";
}

function handleSuccess(code, pageUrl, source, originalBody) {
  const shortcutUrl =
    "shortcuts://run-shortcut?name=JavPlay&input=text&text=" +
    encodeURIComponent(pageUrl);
  const title = "解析成功 (" + source + "): " + code.toUpperCase();
  console.log("[JavDB-Zipym] " + title);
  console.log("[JavDB-Zipym] " + pageUrl);

  if (typeof $notification !== "undefined" && $notification.post) {
    try {
      $notification.post(title, "已找到播放网页", "点击通知交给 Zipym 播放", { url: shortcutUrl });
    } catch (_) {
      $notification.post(title, "已找到播放网页", "点击通知交给 Zipym 播放", shortcutUrl);
    }
  }
  $done({ body: originalBody });
}