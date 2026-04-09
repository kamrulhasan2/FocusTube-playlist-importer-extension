const PLAYLIST_ID_PATTERN = /^[a-zA-Z0-9_-]{6,}$/;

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
      if (text) return text;
    }
  }

  return "YouTube Playlist";
};

const getChannelTitle = () => {
  const selectors = [
    "ytd-playlist-sidebar-primary-info-renderer #channel-name a",
    "ytd-playlist-header-renderer #channel-name a",
    "ytd-playlist-sidebar-primary-info-renderer #owner-text a",
  ];

  for (const selector of selectors) {
    const el = document.querySelector(selector);
    if (el && el.textContent) {
      const text = sanitizeText(el.textContent);
      if (text) return text;
    }
  }

  return "";
};

const getThumbnail = () => {
  const selectors = [
    "ytd-playlist-thumbnail img",
    "ytd-playlist-sidebar-primary-info-renderer img",
    "ytd-playlist-header-renderer img",
  ];

  for (const selector of selectors) {
    const el = document.querySelector(selector);
    if (el && el.getAttribute) {
      const src = el.getAttribute("src") || el.getAttribute("data-thumb");
      if (src) return src;
    }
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
