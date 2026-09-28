console.log("FOCUSTUBE: Content script loaded and executing.");

const PLAYLIST_ID_PATTERN = /(?:PL|LL)[a-zA-Z0-9_-]{32}/;

const sanitizeText = (value: unknown) => {
  if (!value) return "";
  return String(value).replace(/\s+/g, " ").trim();
};

const getPlaylistId = () => {
  try {
    const url = new URL(window.location.href);
    const listId = url.searchParams.get("list");
    if (!listId || !PLAYLIST_ID_PATTERN.test(listId)) return null;
    return listId;
  } catch {
    return null;
  }
};

const getPlaylistTitle = () => {
  const selectors = [
    "ytd-playlist-sidebar-primary-info-renderer h1#title",
    "ytd-playlist-sidebar-primary-info-renderer #title",
    "ytd-playlist-header-renderer h1",
    "#container h1",
  ];

  for (const selector of selectors) {
    const el = document.querySelector(selector);
    if (el && el.textContent) {
      const text = sanitizeText(el.textContent);
      if (text) {
        console.log("Found playlist title with selector:", selector, "Text:", text);
        return text;
      }
    }
    console.log("No playlist title found with selector:", selector);
  }

  return "YouTube Playlist";
};

const getChannelTitle = () => {
  const selectors = [
    // Primary selectors for playlist sidebar/header
    "ytd-playlist-sidebar-primary-info-renderer #channel-name a", // Current playlist view
    "ytd-playlist-header-renderer #channel-name a", // Older/different playlist view
    "ytd-playlist-sidebar-primary-info-renderer #owner-text a", // Alternative for channel name in sidebar

    // More generic selectors that might capture the channel link
    "#byline-container a", // Common selector for channel link
    "ytd-video-owner-renderer #channel-name a", // In case it's on a video page within a playlist
    "yt-formatted-string.ytd-channel-name a", // Another common format for channel names
    "yt-formatted-string.ytd-badge-supported-renderer a", // Sometimes channel name is inside a badge
  ];

  for (const selector of selectors) {
    const el = document.querySelector(selector);
    if (el && el.textContent) {
      const text = sanitizeText(el.textContent);
      if (text) {
        console.log("Found channel title with selector:", selector, "Text:", text);
        return text;
      }
    }
    console.log("No channel title found with selector:", selector);
  }

  return "";
};

const getThumbnail = () => {
  const selectors = [
    // High-res thumbnail from playlist header
    "ytd-playlist-header-renderer #playlist-thumbnails img",
    "ytd-playlist-header-renderer #thumbnail img",

    // Thumbnails from playlist sidebar (might be smaller)
    "ytd-playlist-sidebar-primary-info-renderer #thumbnail img",
    "ytd-playlist-sidebar-primary-info-renderer #img",

    // Generic image tags within known playlist containers
    "ytd-playlist-thumbnail img",
    "#playlist-thumbnails img",
    "ytd-thumbnail img", // More general thumbnail selector
  ];

  for (const selector of selectors) {
    const el = document.querySelector(selector);
    // Check for src attribute or common data-src/data-thumb for lazy loading
    if (el && el.getAttribute) {
      const src = el.getAttribute("src") || el.getAttribute("data-src") || el.getAttribute("data-thumb");
      if (src && src.startsWith("http")) { // Ensure it's a valid URL
        console.log("Found thumbnail with selector:", selector, "Src:", src);
        return src;
      }
    }
    console.log("No thumbnail found with selector:", selector);
  }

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
    url: window.location.href,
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
