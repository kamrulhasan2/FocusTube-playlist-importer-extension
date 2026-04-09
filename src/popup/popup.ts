type PlaylistPayload = {
  playlistId: string;
  title: string;
  channelTitle: string;
  thumbnail: string;
  url: string;
};

type AuthStatus = {
  ok: boolean;
  loggedIn: boolean;
  webOrigin: string;
};

type ImportResult = {
  ok: boolean;
  alreadyEnrolled?: boolean;
  errorCode?: string;
  status?: number;
};

const mustGet = <T extends HTMLElement>(id: string) => {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing element: ${id}`);
  }
  return el as T;
};

const ui = {
  playlistTitle: mustGet<HTMLHeadingElement>("playlistTitle"),
  playlistChannel: mustGet<HTMLParagraphElement>("playlistChannel"),
  playlistThumb: mustGet<HTMLImageElement>("playlistThumb"),
  thumbFallback: mustGet<HTMLDivElement>("thumbFallback"),
  statusRow: mustGet<HTMLDivElement>("statusRow"),
  statusMessage: mustGet<HTMLParagraphElement>("statusMessage"),
  importButton: mustGet<HTMLButtonElement>("importButton"),
  openButton: mustGet<HTMLButtonElement>("openButton"),
  loginPrompt: mustGet<HTMLDivElement>("loginPrompt"),
  loginButton: mustGet<HTMLButtonElement>("loginButton"),
};

const state: {
  playlist: PlaylistPayload | null;
  loggedIn: boolean;
  webOrigin: string;
} = {
  playlist: null,
  loggedIn: false,
  webOrigin: "",
};

const runtimeMessage = <T>(payload: unknown) =>
  new Promise<T | null>((resolve) => {
    chrome.runtime.sendMessage(payload, (response) => {
      resolve((response ?? null) as T | null);
    });
  });

const sendToTab = <T>(tabId: number, payload: unknown) =>
  new Promise<T | null>((resolve) => {
    chrome.tabs.sendMessage(tabId, payload, (response) => {
      if (chrome.runtime.lastError) {
        resolve(null);
        return;
      }
      resolve((response ?? null) as T | null);
    });
  });

const setStatus = (message: string, tone: "is-loading" | "is-success" | "is-error" | null) => {
  ui.statusMessage.textContent = message;
  ui.statusRow.classList.remove("is-loading", "is-success", "is-error");
  if (tone) ui.statusRow.classList.add(tone);
};

const setLoading = (message: string) => {
  setStatus(message, "is-loading");
};

const setSuccess = (message: string) => {
  setStatus(message, "is-success");
};

const setError = (message: string) => {
  setStatus(message, "is-error");
};

const updatePlaylistCard = () => {
  const playlist = state.playlist;
  if (!playlist) {
    ui.playlistTitle.textContent = "Open a YouTube playlist";
    ui.playlistChannel.textContent = "Waiting for playlist metadata...";
    ui.playlistThumb.classList.remove("is-visible");
    ui.thumbFallback.classList.remove("hidden");
    return;
  }

  ui.playlistTitle.textContent = playlist.title || "Untitled playlist";
  ui.playlistChannel.textContent = playlist.channelTitle || "";
  if (playlist.thumbnail) {
    ui.playlistThumb.src = playlist.thumbnail;
    ui.playlistThumb.classList.add("is-visible");
    ui.thumbFallback.classList.add("hidden");
  } else {
    ui.playlistThumb.classList.remove("is-visible");
    ui.thumbFallback.classList.remove("hidden");
  }
};

const updateAuthUI = () => {
  ui.importButton.disabled = !state.loggedIn || !state.playlist;
  ui.openButton.classList.toggle("hidden", !state.loggedIn);
  if (!state.loggedIn) {
    ui.loginPrompt.classList.add("is-visible");
  } else {
    ui.loginPrompt.classList.remove("is-visible");
  }
};

const getActivePlaylist = async (): Promise<PlaylistPayload | null> => {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (!tab || !tab.id) return null;

  const response = await sendToTab<{ ok: boolean; playlist: PlaylistPayload | null }>(
    tab.id,
    { type: "FOCUSTUBE_GET_PLAYLIST" }
  );
  if (response && response.playlist) {
    return response.playlist;
  }

  const cached = await runtimeMessage<{ ok: boolean; playlist: PlaylistPayload | null }>({
    type: "FOCUSTUBE_GET_LAST_PLAYLIST",
  });
  return cached && cached.playlist ? cached.playlist : null;
};

const getAuthStatus = async () => {
  const response = await runtimeMessage<AuthStatus>({ type: "FOCUSTUBE_GET_AUTH_STATUS" });
  if (response && response.ok) {
    state.loggedIn = response.loggedIn;
    state.webOrigin = response.webOrigin;
  }
};

const handleImport = async () => {
  if (!state.playlist || !state.playlist.url) return;

  setLoading("Importing playlist...");
  ui.importButton.disabled = true;

  const response = await runtimeMessage<ImportResult>({
    type: "FOCUSTUBE_IMPORT_PLAYLIST",
    payload: { url: state.playlist.url },
  });

  if (response && response.ok) {
    if (response.alreadyEnrolled) {
      setSuccess("Already in your library.");
    } else {
      setSuccess("Added to your library.");
    }
    return;
  }

  if (response && response.errorCode === "NOT_AUTHENTICATED") {
    setError("Login to FocusTube first.");
    state.loggedIn = false;
    updateAuthUI();
    return;
  }

  const status = response && response.status;
  if (status === 409) {
    setSuccess("Already in your library.");
    return;
  }

  if (status === 429) {
    setError("YouTube rate limit reached. Try later.");
    return;
  }

  if (status === 404) {
    setError("Playlist not found or is private.");
    return;
  }

  setError("Import failed. Please retry.");
  ui.importButton.disabled = false;
};

const handleOpen = () => {
  if (!state.webOrigin) return;
  chrome.tabs.create({ url: `${state.webOrigin}/library` });
};

const handleLogin = () => {
  if (!state.webOrigin) return;
  chrome.tabs.create({ url: `${state.webOrigin}/login` });
};

const init = async () => {
  setLoading("Detecting playlist...");
  await getAuthStatus();
  state.playlist = await getActivePlaylist();
  updatePlaylistCard();
  updateAuthUI();

  if (!state.playlist) {
    setError("No playlist detected.");
  } else {
    setStatus("Ready to import.", null);
  }
};

ui.importButton.addEventListener("click", handleImport);
ui.openButton.addEventListener("click", handleOpen);
ui.loginButton.addEventListener("click", handleLogin);

init();
