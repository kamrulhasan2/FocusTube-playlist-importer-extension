console.log("FOCUSTUBE: Content script loaded and executing.");

const sanitizeText = (value: unknown) => {
  if (!value) return "";
  return String(value).replace(/\s+/g, " ").trim();
};

const getPlaylistId = () => {
  try {
    const url = new URL(window.location.href);
    const listId = url.searchParams.get("list");
    if (!listId) return null;
    // Disallow Watch Later ("WL") or History pseudo playlists
    if (listId === "WL" || listId === "HL") return null;
    // Standard playlist IDs are alphanumeric with _ and -, at least 2 chars
    if (!/^[a-zA-Z0-9_-]{2,}$/.test(listId)) return null;
    return listId;
  } catch {
    return null;
  }
};

const getPlaylistTitle = () => {
  const selectors = [
    // Standard playlist page selectors
    "ytd-playlist-sidebar-primary-info-renderer h1#title",
    "ytd-playlist-sidebar-primary-info-renderer #title",
    "ytd-playlist-header-renderer h1",
    "ytd-playlist-header-renderer .title",
    // Watch page with playlist panel selectors:
    "ytd-playlist-panel-renderer #header-description h3 a",
    "ytd-playlist-panel-renderer #header-description h3",
    "ytd-playlist-panel-renderer #header-description .title",
    "ytd-playlist-panel-renderer yt-formatted-string.title",
    "ytd-playlist-panel-renderer #title",
    "ytd-watch-flexy ytd-playlist-panel-renderer #header-description h3",
    "#playlist #header-description h3",
    "#playlist .header h3",
  ];

  for (const selector of selectors) {
    const el = document.querySelector(selector);
    if (el && el.textContent) {
      const text = sanitizeText(el.textContent);
      if (text) {
        return text;
      }
    }
  }

  // If on watch page and playlist panel exists, try finding header
  const panel = document.querySelector("ytd-playlist-panel-renderer");
  if (panel) {
    const headerTitle = panel.querySelector("h3, .title, a[href*='list=']");
    if (headerTitle && headerTitle.textContent) {
      const text = sanitizeText(headerTitle.textContent);
      if (text) return text;
    }
  }

  // Fallback: If document title contains something meaningful
  if (document.title && document.title.includes("- YouTube")) {
    const cleanTitle = document.title.replace("- YouTube", "").trim();
    if (cleanTitle) return cleanTitle;
  }

  return "YouTube Playlist";
};

const getChannelTitle = () => {
  const selectors = [
    // Primary selectors for playlist sidebar/header
    "ytd-playlist-sidebar-primary-info-renderer #channel-name a",
    "ytd-playlist-header-renderer #channel-name a",
    "ytd-playlist-sidebar-primary-info-renderer #owner-text a",
    // Watch page playlist panel publisher/channel
    "ytd-playlist-panel-renderer #publisher-container #channel-name",
    "ytd-playlist-panel-renderer #header-description .publisher",
    "ytd-playlist-panel-renderer #byline-container a",
    "ytd-playlist-panel-renderer #byline",
    // Video page channel link
    "ytd-video-owner-renderer #channel-name a",
    "#byline-container a",
    "yt-formatted-string.ytd-channel-name a",
  ];

  for (const selector of selectors) {
    const el = document.querySelector(selector);
    if (el && el.textContent) {
      const text = sanitizeText(el.textContent);
      if (text) {
        return text;
      }
    }
  }

  return "";
};

const getThumbnail = () => {
  const selectors = [
    // High-res thumbnail from playlist header
    "ytd-playlist-header-renderer #playlist-thumbnails img",
    "ytd-playlist-header-renderer #thumbnail img",
    "ytd-playlist-sidebar-primary-info-renderer #thumbnail img",
    "ytd-playlist-sidebar-primary-info-renderer #img",
    "ytd-playlist-thumbnail img",
    "#playlist-thumbnails img",
    // Watch page playlist video thumbnails
    "ytd-playlist-panel-renderer ytd-playlist-panel-video-renderer img",
    "ytd-thumbnail img",
  ];

  for (const selector of selectors) {
    const el = document.querySelector(selector);
    if (el && el.getAttribute) {
      const src = el.getAttribute("src") || el.getAttribute("data-src") || el.getAttribute("data-thumb");
      if (src && src.startsWith("http")) {
        return src;
      }
    }
  }

  // Fallback: If on a video page (watch?v=...), use YouTube video thumbnail
  try {
    const url = new URL(window.location.href);
    const videoId = url.searchParams.get("v");
    if (videoId) {
      return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    }
  } catch {}

  return "";
};

const buildPlaylistPayload = () => {
  const playlistId = getPlaylistId();
  if (!playlistId) return null;

  return {
    playlistId,
    title: getPlaylistTitle(),
    channelTitle: getChannelTitle(),
    thumbnail: getThumbnail(),
    url: `https://www.youtube.com/playlist?list=${playlistId}`,
  };
};

const notifyBackground = (payload: {
  playlistId: string;
  title: string;
  channelTitle: string;
  thumbnail: string;
  url: string;
} | null) => {
  if (!payload) return;
  chrome.runtime.sendMessage({
    type: "FOCUSTUBE_PLAYLIST_DETECTED",
    payload,
  });
};

const detectAndNotify = () => {
  const payload = buildPlaylistPayload();
  if (payload) {
    notifyBackground(payload);
  } else {
    chrome.runtime.sendMessage({ type: "FOCUSTUBE_CLEAR_BADGE" });
  }
};

let lastUrl = window.location.href;
let detectTimeout: number | null = null;

const scheduleDetect = () => {
  if (detectTimeout) return;
  detectTimeout = window.setTimeout(() => {
    detectTimeout = null;
    detectAndNotify();
  }, 500);
};

const observeUrlChanges = () => {
  setInterval(() => {
    if (window.location.href !== lastUrl) {
      lastUrl = window.location.href;
      scheduleDetect();
    }
  }, 1000);
};

chrome.runtime.onMessage.addListener(
  (
    message: { type?: string },
    sender: chrome.runtime.MessageSender,
    sendResponse: (response?: unknown) => void
  ) => {
  if (message && message.type === "FOCUSTUBE_GET_PLAYLIST") {
    const payload = buildPlaylistPayload();
    sendResponse({ ok: true, playlist: payload });
  }
});

detectAndNotify();
observeUrlChanges();
window.addEventListener("yt-navigate-finish", scheduleDetect);
window.addEventListener("spfdone", scheduleDetect);
window.addEventListener("popstate", scheduleDetect);
