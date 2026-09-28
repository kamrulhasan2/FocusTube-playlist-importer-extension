import { apiRequest } from "../utils/api";
import { getApiBaseUrl, getAuthToken, getWebOrigin } from "../utils/auth";

const SESSION_PLAYLIST_KEY = "focustube_last_playlist";

const sendResponseSafe = (sendResponse: (response?: unknown) => void, payload: unknown) => {
  try {
    sendResponse(payload);
  } catch {
    // Ignore sendResponse errors for closed ports.
  }
};

const setBadge = async (text: string) => {
  try {
    await chrome.action.setBadgeText({ text });
    if (text) {
      await chrome.action.setBadgeBackgroundColor({ color: "#6366f1" });
    }
  } catch {
    // Ignore badge errors in unsupported contexts.
  }
};

chrome.runtime.onInstalled.addListener(() => {
  chrome.action.setBadgeBackgroundColor({ color: "#6366f1" });
});

const normalizePlaylist = (playlist: {
  playlistId?: string;
  title?: string;
  channelTitle?: string;
  thumbnail?: string;
  url?: string;
} | null) => {
  if (!playlist) return null;
  return {
    playlistId: playlist.playlistId,
    title: playlist.title,
    channelTitle: playlist.channelTitle,
    thumbnail: playlist.thumbnail,
    url: playlist.url,
  };
};

const storeDetectedPlaylist = async (
  playlist: {
    playlistId?: string;
    title?: string;
    channelTitle?: string;
    thumbnail?: string;
    url?: string;
  } | null
) => {
  await chrome.storage.session.set({
    [SESSION_PLAYLIST_KEY]: normalizePlaylist(playlist),
  });
};

const getStoredPlaylist = async () => {
  const result = await chrome.storage.session.get([SESSION_PLAYLIST_KEY]);
  return result[SESSION_PLAYLIST_KEY] || null;
};

const handleImport = async (playlistUrl: string | undefined | null) => {
  const auth = await getAuthToken();
  if (!auth.token) {
    return { ok: false, errorCode: "NOT_AUTHENTICATED" };
  }

  const importResponse = await apiRequest<{
    data?: { playlist?: { _id?: string } };
  }>({
    path: "/playlists/import",
    method: "POST",
    body: { url: playlistUrl },
    token: auth.token,
  });

  if (!importResponse.ok) {
    return {
      ok: false,
      errorCode: importResponse.status === 401 ? "NOT_AUTHENTICATED" : "IMPORT_FAILED",
      status: importResponse.status,
      data: importResponse.data,
    };
  }

  const responseData =
    typeof importResponse.data === "object" && importResponse.data
      ? (importResponse.data as any)
      : null;
  const playlistId =
    responseData?.data?.playlist?._id ||
    responseData?.playlist?._id ||
    responseData?.data?._id;

  if (!playlistId) {
    return { ok: false, errorCode: "MISSING_PLAYLIST_ID" };
  }

  const enrollResponse = await apiRequest({
    path: "/library/enroll",
    method: "POST",
    body: { playlist_id: playlistId },
    token: auth.token,
  });

  if (!enrollResponse.ok) {
    if (enrollResponse.status === 409) {
      return { ok: true, alreadyEnrolled: true, playlistId };
    }

    return {
      ok: false,
      errorCode: enrollResponse.status === 401 ? "NOT_AUTHENTICATED" : "ENROLL_FAILED",
      status: enrollResponse.status,
      data: enrollResponse.data,
    };
  }

  return { ok: true, alreadyEnrolled: false, playlistId };
};

chrome.runtime.onMessage.addListener(
  (
    message: { type?: string; payload?: any },
    sender: chrome.runtime.MessageSender,
    sendResponse: (response?: unknown) => void
  ) => {
  if (!message || !message.type) return false;

  if (message.type === "FOCUSTUBE_PLAYLIST_DETECTED") {
    storeDetectedPlaylist(message.payload);
    setBadge("1");
    sendResponseSafe(sendResponse, { ok: true });
    return false;
  }

  if (message.type === "FOCUSTUBE_CLEAR_BADGE") {
    setBadge("");
    sendResponseSafe(sendResponse, { ok: true });
    return false;
  }

  if (message.type === "FOCUSTUBE_GET_AUTH_STATUS") {
    (async () => {
      const auth = await getAuthToken();
      const apiBaseUrl = await getApiBaseUrl();
      const webOrigin = auth.activeOrigin || (await getWebOrigin());
      sendResponseSafe(sendResponse, {
        ok: true,
        loggedIn: Boolean(auth.token),
        apiBaseUrl,
        webOrigin,
      });
    })();
    return true;
  }

  if (message.type === "FOCUSTUBE_GET_LAST_PLAYLIST") {
    (async () => {
      const playlist = await getStoredPlaylist();
      sendResponseSafe(sendResponse, { ok: true, playlist });
    })();
    return true;
  }

  if (message.type === "FOCUSTUBE_IMPORT_PLAYLIST") {
    (async () => {
      const result = await handleImport(message.payload && message.payload.url);
      sendResponseSafe(sendResponse, result);
    })();
    return true;
  }

  return false;
});
