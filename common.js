function deskReady() {
  return Boolean(window.CODEX_DESK && window.CODEX_DESK.url && window.CODEX_DESK.key);
}

function deskClient(forOrganizer) {
  if (!deskReady()) {
    throw new Error("This desk is not connected to its own server yet.");
  }
  const options = {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  };
  if (forOrganizer) {
    options.global = {
      fetch(input, init) {
        const token = sessionStorage.getItem("codex_desk_jwt");
        if (!token) return fetch(input, init);
        const headers = new Headers(init && init.headers);
        headers.set("Authorization", `Bearer ${token}`);
        return fetch(input, { ...init, headers });
      },
    };
  }
  return window.supabase.createClient(window.CODEX_DESK.url, window.CODEX_DESK.key, options);
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function formatPkt(iso) {
  if (!iso) return "No deadline";
  const text = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
  return `${text} PKT`;
}

function toKarachiInput(iso) {
  if (!iso) return "";
  const text = new Date(iso).toLocaleString("sv-SE", { timeZone: "Asia/Karachi" });
  return text.replace(" ", "T").slice(0, 16);
}

function fromKarachiInput(value) {
  if (!value) return null;
  return new Date(`${value}:00+05:00`).toISOString();
}

function safeFileName(name) {
  const clean = String(name || "Team").replace(/[<>:"/\\|?*]+/g, " ").trim();
  return clean.slice(0, 60) || "Team";
}

function fileExt(file) {
  const fromName = (file.name.split(".").pop() || "").toLowerCase();
  const allowed = ["jpg", "jpeg", "png", "webp", "gif", "avif", "bmp", "tif", "tiff"];
  if (allowed.includes(fromName)) return fromName === "jpeg" ? "jpg" : fromName;
  return "jpg";
}

function contentTypeFor(ext) {
  return {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    gif: "image/gif",
    avif: "image/avif",
    bmp: "image/bmp",
    tif: "image/tiff",
    tiff: "image/tiff",
  }[ext] || "image/jpeg";
}

function rpcError(error) {
  const text = error?.message || "Something went wrong. Try again.";
  return text.replace(/^.*Exception:\s*/i, "");
}
