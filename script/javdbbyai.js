const body =
  typeof $response !== "undefined" && $response.body
    ? $response.body
    : "";

if (!body) {
  $done({});
} else {
  const code = extractMovieNumber(body);

  if (!code) {
    console.log("[JavDB-SenPlayer] 未找到当前影片番号");
    $done({ body });
  } else {
    const codeLower = code.toLowerCase();
    const cacheKey = "javdb_stash_lock_" + codeLower;
    const now = Date.now();
    let lastTime = 0;

    if (typeof $persistentStore !== "undefined") {
      const cached = $persistentStore.read(cacheKey);
      if (cached) {
        lastTime = parseInt(cached, 10) || 0;
      }
    }

    if (now - lastTime < 10000) {
      console.log(
        "[JavDB-SenPlayer] 10 秒内重复请求：" + code.toUpperCase()
      );
      $done({ body });
    } else {
      if (typeof $persistentStore !== "undefined") {
        $persistentStore.write(String(now), cacheKey);
      }

      console.log(
        "[JavDB-SenPlayer] 开始搜索番号：" + code.toUpperCase()
      );

      runJableSearch(codeLower, body);
    }
  }
}

/**
 * 优先从 JSON 的 data.movie.number 读取番号。
 * JSON 解析失败时，再用正则读取当前 movie 对象中的 number。
 */
function extractMovieNumber(text) {
  try {
    const json = JSON.parse(text);

    if (
      json &&
      json.data &&
      json.data.movie &&
      typeof json.data.movie.number === "string"
    ) {
      const number = json.data.movie.number.trim();

      if (number) {
        return number;
      }
    }
  } catch (error) {
    console.log("[JavDB-SenPlayer] JSON 解析失败，使用正则回退");
  }

  const match = text.match(
    /"movie"\s*:\s*\{[\s\S]*?"number"\s*:\s*"([^"]+)"/i
  );

  return match ? match[1].trim() : "";
}

/**
 * 1. Jable 原番号
 */
function runJableSearch(code, originalBody) {
  const url = "https://jable.tv/videos/" + code + "/";

  $httpClient.get(
    {
      url: url,
      headers: getFakeHeaders()
    },
    function (error, response) {
      if (!error && response && response.status === 200) {
        handleSuccess(code, url, "Jable", originalBody);
      } else {
        console.log(
          "[JavDB-SenPlayer] Jable 未找到，尝试 -c 后缀"
        );
        runJableCSearch(code, originalBody);
      }
    }
  );
}

/**
 * 2. Jable -c 后缀
 */
function runJableCSearch(code, originalBody) {
  const url = "https://jable.tv/videos/" + code + "-c/";

  $httpClient.get(
    {
      url: url,
      headers: getFakeHeaders()
    },
    function (error, response) {
      if (!error && response && response.status === 200) {
        handleSuccess(code, url, "Jable (-c)", originalBody);
      } else {
        console.log(
          "[JavDB-SenPlayer] Jable 未找到，尝试 MissAV"
        );
        runMissAVSearch(code, originalBody);
      }
    }
  );
}

/**
 * 3. MissAV 主线路
 */
function runMissAVSearch(code, originalBody) {
  const url = "https://missav.ai/cn/" + code + "/";

  $httpClient.get(
    {
      url: url,
      headers: getFakeHeaders()
    },
    function (error, response) {
      if (!error && response && response.status === 200) {
        handleSuccess(code, url, "MissAV", originalBody);
      } else {
        console.log(
          "[JavDB-SenPlayer] MissAV 主线路未找到，尝试备用线路"
        );
        runMissAV123Search(code, originalBody);
      }
    }
  );
}

/**
 * 4. MissAV 备用线路
 */
function runMissAV123Search(code, originalBody) {
  const url = "https://missav123.com/" + code + "/";

  $httpClient.get(
    {
      url: url,
      headers: getFakeHeaders()
    },
    function (error, response) {
      if (!error && response && response.status === 200) {
        handleSuccess(code, url, "MissAV 备用线路", originalBody);
      } else {
        console.log(
          "[JavDB-SenPlayer] Jable 和 MissAV 均未找到：" +
            code.toUpperCase()
        );
        $done({ body: originalBody });
      }
    }
  );
}

/**
 * 请求头
 */
function getFakeHeaders() {
  return {
    "User-Agent":
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) " +
      "AppleWebKit/605.1.15 (KHTML, like Gecko) " +
      "Version/17.0 Mobile/15E148 Safari/604.1",
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh-Hans;q=0.9",
    Connection: "keep-alive"
  };
}

/**
 * 找到播放页后发送通知
 */
function handleSuccess(code, pageUrl, source, originalBody) {
  const shortcutUrl =
    "shortcuts://run-shortcut?name=JavPlay" +
    "&input=text&text=" +
    encodeURIComponent(pageUrl);

  const title =
    "解析成功 (" + source + "): " + code.toUpperCase();
  const subtitle = "已找到播放网页";
  const content = "点击通知跳转播放页面";

  console.log("[JavDB-SenPlayer] " + title);
  console.log("[JavDB-SenPlayer] " + pageUrl);

  if (
    typeof $environment !== "undefined" &&
    $environment["stash-version"]
  ) {
    $notification.post(
      title,
      subtitle,
      content,
      {
        url: shortcutUrl
      }
    );
  } else {
    $notification.post(
      title,
      subtitle,
      content,
      shortcutUrl
    );
  }

  $done({ body: originalBody });
}