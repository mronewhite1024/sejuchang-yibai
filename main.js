// 色剧场站源 · 1.0.0
// 苹果 CMS 伪静态模板：9 个镜像域名同库，按速度排序自动切换
const SITES = [
  "https://www.sejuchang8.cc",
  "https://www.sejuchang4.cc",
  "https://www.sejuchang3.cc",
  "https://www.sejuchang5.cc",
  "https://www.sejuchang7.cc",
  "https://www.sejuchang9.cc",
  "https://www.sejuchang10.cc",
  "https://www.sejuchang6.cc",
  "https://www.sejuchang2.cc",
];
const userAgent =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36";
const channel = "色剧场";
const numericIdPattern = /^[1-9][0-9]{0,17}$/;
const playHrefPattern = /\/vodplay\/(\d+)-(\d+)-(\d+)\.html/i;

function text(value) {
  return value === null || value === undefined ? "" : String(value).trim();
}

function htmlUnescape(value) {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return String(value).replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (entity, body) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    }
    return Object.prototype.hasOwnProperty.call(named, body) ? named[body] : entity;
  });
}

function stripTags(value) {
  return htmlUnescape(String(value || "").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function truncate(value, limit) {
  const chars = Array.from(text(value));
  return chars.length <= limit ? chars.join("") : chars.slice(0, limit).join("") + "...";
}

function parseInteger(value) {
  return /^[+-]?\d+$/.test(text(value)) ? parseInt(value, 10) : NaN;
}

function pathEscape(value) {
  return encodeURIComponent(text(value))
    .replace(/[!'()*]/g, (ch) => "%" + ch.charCodeAt(0).toString(16).toUpperCase());
}

function siteIndex() {
  let value = 0;
  try {
    value = parseInt(host.loadState("sejuchangSite") || "0", 10) || 0;
  } catch (error) {
    value = 0;
  }
  return value >= 0 && value < SITES.length ? value : 0;
}

function setSiteIndex(index) {
  try {
    host.saveState("sejuchangSite", String(index));
  } catch (error) {}
}

function fetchText(path, referer) {
  const start = siteIndex();
  let lastError = "";
  for (let retry = 0; retry < SITES.length; retry++) {
    const index = (start + retry) % SITES.length;
    const base = SITES[index];
    try {
      const response = host.fetchText({
        url: base + path,
        referer: referer || base + "/",
        userAgent: userAgent,
      });
      const body = text(response.body);
      if (!body) {
        lastError = "页面内容为空";
        continue;
      }
      if (/System Error|访问验证|Just a moment/i.test(body.slice(0, 500))) {
        lastError = "站点错误页";
        continue;
      }
      if (index !== start) setSiteIndex(index);
      return { body: body, base: base, url: base + path };
    } catch (error) {
      lastError = String((error && error.message) || error);
    }
  }
  throw new Error("色剧场站点请求失败" + (lastError ? "（" + lastError + "）" : ""));
}

function coverAddress(value, base) {
  const raw = htmlUnescape(text(value)).replace(/\\\//g, "/");
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw.replace(/^http:\/\//i, "https://");
  if (raw.indexOf("//") === 0) return "https:" + raw;
  if (raw.charAt(0) === "/") return base + raw;
  return base + "/" + raw;
}

function validCategory(category) {
  const value = text(category);
  return value === "" || (value.length <= 6 && numericIdPattern.test(value));
}

function categories() {
  const { body } = fetchText("/");
  const items = [];
  const seen = {};
  const re = /href=["']\/vodtype\/(\d+)\.html["'][^>]*>([^<]{1,40})<\/a>/gi;
  let match;
  while ((match = re.exec(body)) !== null) {
    const id = match[1];
    const name = stripTags(match[2]);
    if (!numericIdPattern.test(id) || !name || seen[id] || name.length > 40) continue;
    seen[id] = true;
    items.push({ id: id, name: name });
  }
  if (items.length === 0) {
    throw new Error("色剧场未返回有效分类");
  }
  return items;
}

function parseCards(body, base) {
  const items = [];
  const seen = {};
  const re = /<a\s+class=["']thumbnail["']\s+href=["']\/voddetail\/(\d+)\.html["'][^>]*>\s*<img[^>]*src=["']([^"']*)["'][^>]*alt=["']([^"']*)["']/gi;
  let match;
  while ((match = re.exec(body)) !== null) {
    const id = match[1];
    const cover = coverAddress(match[2], base);
    const title = stripTags(match[3]);
    if (!numericIdPattern.test(id) || !title || seen[id]) continue;
    seen[id] = true;
    items.push({
      id: host.dramaId(id),
      source: host.source,
      sourceId: id,
      title: truncate(title, 512),
      name: truncate(title, 512),
      cover: cover,
      coverUrl: cover,
      channelName: channel,
      totalEpisode: 0,
      episodeCount: 0,
    });
    if (items.length >= 500) break;
  }
  return items;
}

function pageCount(body, category) {
  let max = 1;
  // 站点分页是连字符格式：/vodtype/20-2.html，尾页链接形如 /vodtype/20-159.html
  const re = new RegExp("/vodtype/" + category + "-(\\d+)\\.html", "gi");
  let match;
  while ((match = re.exec(body)) !== null) {
    const value = parseInteger(match[1]);
    if (value > max && value < 100000) max = value;
  }
  // 兜底：读取“共4750条数据,当前1/159页”中的总页数
  const label = body.match(/当前\s*(\d+)\s*\/\s*(\d+)\s*页/);
  if (label) {
    const value = parseInteger(label[2]);
    if (value > max && value < 100000) max = value;
  }
  return max;
}

function catalogAddress(page, category) {
  page = Math.max(1, Math.floor(Number(page) || 1));
  if (!validCategory(category)) throw new Error("色剧场分类无效");
  if (category === "") {
    // 首页推荐流无分页信息，统一走分类 20 以保证可完整翻页
    return page <= 1 ? "/vodtype/20.html" : "/vodtype/20-" + page + ".html";
  }
  return page <= 1
    ? "/vodtype/" + category + ".html"
    : "/vodtype/" + category + "-" + page + ".html";
}

function catalogPage(page, category) {
  const { body, base } = fetchText(catalogAddress(page, category));
  const items = parseCards(body, base);
  const pages = pageCount(body, text(category) || "20");
  return { items: items, hasMore: page < pages, page: page, totalPage: pages };
}

function search(page, query) {
  page = Math.max(1, Math.floor(Number(page) || 1));
  const keyword = text(query);
  if (!keyword) return { items: [], hasMore: false, page: 1 };
  if (keyword.length > 128) throw new Error("搜索词不能超过 128 个字符");
  const escaped = pathEscape(keyword);
  const path = page <= 1
    ? "/vodsearch/-------------.html?wd=" + escaped
    : "/vodsearch/-------------" + page + ".html?wd=" + escaped;
  const { body, base } = fetchText(path);
  const items = parseCards(body, base);
  return { items: items, hasMore: false, page: page, totalPage: page };
}

function detail(sourceId) {
  if (!numericIdPattern.test(text(sourceId))) throw new Error("色剧场影片 ID 无效");
  const path = "/voddetail/" + sourceId + ".html";
  const { body, base } = fetchText(path);

  let title = "";
  const h = body.match(/<h1[^>]*>([\s\S]{1,400}?)<\/h1>/i);
  if (h) title = stripTags(h[1]);
  if (!title) {
    const t = body.match(/<title[^>]*>([\s\S]{0,240}?)<\/title>/i);
    if (t) title = stripTags(t[1]).replace(/-?\s*色剧场[\s\S]*$/, "").trim();
  }
  if (!title) title = sourceId;

  let cover = "";
  const img = body.match(/<img[^>]+src=["']([^"']*\.(?:jpg|jpeg|png|webp)[^"']*)["'][^>]*>/i);
  if (img) cover = coverAddress(img[1], base);

  let categoryName = "";
  const cat = body.match(/<a[^>]*href=["']\/vodtype\/\d+\.html["'][^>]*>([^<]{1,40})<\/a>/i);
  if (cat) categoryName = stripTags(cat[1]);

  const chapters = [];
  const seen = {};
  const re = /href=["']\/vodplay\/(\d+)-(\d+)-(\d+)\.html["']/gi;
  let match;
  while ((match = re.exec(body)) !== null) {
    if (match[1] !== String(sourceId)) continue;
    const sid = parseInteger(match[2]);
    const nid = parseInteger(match[3]);
    if (!(sid >= 1) || !(nid >= 1)) continue;
    const key = sid + ":" + nid;
    if (seen[key]) continue;
    seen[key] = true;
    chapters.push({
      id: host.chapterId(sourceId, key),
      source: host.source,
      title: "正片",
      name: "正片",
      currentEpisode: nid,
      videoUrl: "/vodplay/" + sourceId + "-" + sid + "-" + nid + ".html",
      pageUrl: base + "/vodplay/" + sourceId + "-" + sid + "-" + nid + ".html",
      referer: base + "/",
    });
  }
  if (chapters.length === 0) {
    chapters.push({
      id: host.chapterId(sourceId, "1:1"),
      source: host.source,
      title: "正片",
      name: "正片",
      currentEpisode: 1,
      videoUrl: "/vodplay/" + sourceId + "-1-1.html",
      pageUrl: base + "/vodplay/" + sourceId + "-1-1.html",
      referer: base + "/",
    });
  }

  const drama = {
    id: host.dramaId(sourceId),
    source: host.source,
    sourceId: sourceId,
    title: truncate(title, 512),
    name: truncate(title, 512),
    cover: cover,
    coverUrl: cover,
    channelName: channel,
    categoryName: categoryName || "色剧场",
    totalEpisode: chapters.length,
    episodeCount: chapters.length,
  };
  return { drama: drama, chapters: chapters };
}

function readPlayerConfig(body) {
  const index = body.indexOf("player_aaaa");
  if (index < 0) throw new Error("色剧场播放器未返回配置");
  const tail = body.slice(index);
  const open = tail.indexOf("{");
  if (open < 0) throw new Error("色剧场播放器配置无效");
  let depth = 0;
  let inString = false;
  let escaped = false;
  let end = -1;
  for (let i = open; i < tail.length && end < 0; i++) {
    const ch = tail.charAt(i);
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) end = i;
    }
  }
  if (end < 0) throw new Error("色剧场播放器配置不完整");
  let config;
  try {
    config = JSON.parse(tail.slice(open, end + 1));
  } catch (error) {
    throw new Error("色剧场播放器配置解析失败：" + error.message);
  }
  return config;
}

function decodeAddress(raw, encrypt) {
  let value = String(raw || "").replace(/\\\//g, "/").replace(/&amp;/gi, "&").trim();
  if (encrypt === 2) {
    try {
      value = host.utf8Decode(host.base64Decode(value));
    } catch (error) {
      throw new Error("色剧场播放地址解码失败");
    }
  }
  return value;
}

// 广告分片路径特征：站方把广告放在 #EXT-X-DISCONTINUITY 之前，
// 目录固定含 /RCP0FQBQ/；正片在标记之后（各视频自己的目录）。
// 过滤时删掉 DISCONTINUITY 之前的广告分片及其 EXTINF，从正片第一段开始。
function stripPlaylistAds(playlist) {
  const lines = String(playlist || "").split(/\r?\n/);
  const start = lines.findIndex((line) => /#EXT-X-DISCONTINUITY/i.test(line));
  if (start < 0) {
    // 没有插播标记：按广告目录特征兜底过滤
    const kept = lines.filter((line) => !/\/RCP0FQBQ\//i.test(line));
    return kept.join("\n");
  }
  // 保留头部标签（#EXTM3U、#EXT-X-VERSION 等），跳过 DISCONTINUITY 之前的广告段
  const header = [];
  for (let i = 0; i < start; i++) {
    const line = lines[i];
    if (line.indexOf("#EXTINF") === 0 || line.indexOf("#EXT-X-KEY") === 0) continue;
    if (line.trim() !== "" && line.charAt(0) !== "#") continue;
    header.push(line);
  }
  const rest = lines.slice(start).filter((line) => !/#EXT-X-DISCONTINUITY/i.test(line));
  return header.concat(rest).join("\n");
}

// 从主列表（master）中解析出子列表（media playlist）的绝对地址
function mediaPlaylistURL(masterText, masterURL) {
  const lines = String(masterText || "").split(/\r?\n/);
  let ref = "";
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (/^#EXT-X-STREAM-INF:/i.test(line)) {
      for (let j = i + 1; j < lines.length; j++) {
        const next = lines[j].trim();
        if (next === "" || next.charAt(0) === "#") continue;
        ref = next;
        break;
      }
      break;
    }
  }
  if (!ref) return masterURL;
  if (/^https?:\/\//i.test(ref)) return ref;
  const parsed = host.parseUrl(masterURL);
  if (!parsed) return masterURL;
  if (ref.charAt(0) === "/") {
    return parsed.scheme + "://" + parsed.host + ref;
  }
  // 相对路径：基于主列表所在目录拼接
  const slash = parsed.path.lastIndexOf("/");
  const dir = slash >= 0 ? parsed.path.slice(0, slash + 1) : "/";
  return parsed.scheme + "://" + parsed.host + dir + ref;
}

function resolveMedia(task) {
  const sourcePrefix = host.source + ":";
  const dramaId = text(task && task.dramaId);
  const sourceId = dramaId.indexOf(sourcePrefix) === 0 ? dramaId.slice(sourcePrefix.length).trim() : "";
  if (!numericIdPattern.test(sourceId)) throw new Error("色剧场播放信息无效，请刷新详情");

  let path = text(task && task.chapter && task.chapter.videoUrl);
  if (!playHrefPattern.test(path)) {
    path = "/vodplay/" + sourceId + "-1-1.html";
  }

  const { body, base } = fetchText(path);
  const config = readPlayerConfig(body);
  const encrypt = config.encrypt === 2 ? 2 : 0;
  const address = decodeAddress(config.url, encrypt);
  if (!/^https?:\/\//i.test(address)) throw new Error("色剧场播放地址无效");

  // 主列表只含清晰度信息，广告在子列表里：先解析子列表地址，再拉取并过滤
  let master;
  try {
    master = host.fetchPlaylist({ url: address, referer: base + "/" });
  } catch (error) {
    throw new Error("色剧场播放列表获取失败：" + String((error && error.message) || error));
  }
  const isMaster = /#EXT-X-STREAM-INF:/i.test(master.playlist);
  let finalURL = master.url || address;
  let playlist = master.playlist;
  if (isMaster) {
    const childURL = mediaPlaylistURL(master.playlist, finalURL);
    try {
      const child = host.fetchPlaylist({ url: childURL, referer: base + "/" });
      playlist = child.playlist;
      finalURL = child.url || childURL;
    } catch (error) {
      throw new Error("色剧场子播放列表获取失败：" + String((error && error.message) || error));
    }
  }
  playlist = stripPlaylistAds(playlist);
  if (!/#EXTM3U/i.test(playlist)) throw new Error("色剧场播放列表无效");
  return {
    url: finalURL,
    playlist: playlist,
    referer: base + "/",
    durationMs: 0,
  };
}

module.exports = {
  validCategory: validCategory,
  categories: categories,
  catalogPage: catalogPage,
  search: search,
  detail: detail,
  resolveMedia: resolveMedia,
};
