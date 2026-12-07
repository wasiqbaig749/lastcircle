const sb = deskReady() ? deskClient(true) : null;
const app = document.querySelector("#app");
let message = "";
let busy = false;

function shell(org, inner) {
  return `
    <header class="topbar">
      <div class="brand"><div class="mark">CX</div><div><b>CODEX</b> <span>PRODUCTION</span></div></div>
      <div class="who">${org ? `<span>${esc(org.name)} (PRODUCTION)</span>` : ""}<button id="logout" class="ghost">Logout</button></div>
    </header>
    <main class="wrap">${inner}</main>
    <p class="footer">CODEx PRODUCTION · Tournament media, organized.</p>
  `;
}

function bindLogout() {
  const button = document.querySelector("#logout");
  if (!button) return;
  button.onclick = () => {
    sessionStorage.removeItem("codex_desk_jwt");
    location.hash = "#/";
    renderLogin();
  };
}

function renderLogin() {
  if (!sb) {
    app.innerHTML = `
      <section class="stage">
        <div class="stage-copy">
          <div class="brand"><div class="mark">CX</div><div><b>CODEX</b> <span>PRODUCTION</span></div></div>
          <h1>The desk is not connected.</h1>
        </div>
      </section>
    `;
    return;
  }
  app.innerHTML = `
    <section class="stage">
      <div class="stage-copy">
        <div class="brand"><div class="mark">CX</div><div><b>CODEX</b> <span>PRODUCTION</span></div></div>
        <h1>Every logo. Every face. One desk.</h1>
        <p class="lede">Teams send a logo, photos, and UIDs on one link. You keep the set and download it when you want.</p>
        <div class="stage-points">
          <div><i>1</i><span>A private link for each tournament</span></div>
          <div><i>2</i><span>Logos and player photos stay together</span></div>
          <div><i>3</i><span>Download one team, or the whole room</span></div>
        </div>
      </div>
      <form class="login stack" id="login">
        <p class="kicker">Organizer</p>
        <h1>Sign in</h1>
        <p class="hint">Teams never need an account. This sign-in is only for the desk, not the app.</p>
        <label for="name">Name</label>
        <input id="name" type="text" autocomplete="username" required>
        <label for="password">Password</label>
        <input id="password" type="password" autocomplete="current-password" required>
        <p class="banner">${esc(message)}</p>
        <button class="lime" type="submit">Enter the desk</button>
      </form>
    </section>
  `;
  document.querySelector("#login").onsubmit = async (event) => {
    event.preventDefault();
    message = "";
    const name = document.querySelector("#name").value.trim();
    const password = document.querySelector("#password").value;
    const result = await sb.rpc("production_desk_login", { p_name: name, p_password: password });
    if (result.error || !result.data) {
      message = result.error ? rpcError(result.error) : "Wrong name or password";
      renderLogin();
      return;
    }
    sessionStorage.setItem("codex_desk_jwt", result.data);
    location.hash = "#/";
    await renderDesk();
  };
}

function shareLink(token) {
  const base = (window.CODEX_DESK && window.CODEX_DESK.publicBase) || location.href;
  return new URL(`upload.html?t=${encodeURIComponent(token)}`, base).href;
}

async function renderDesk() {
  app.innerHTML = shell(null, `<p class="lede">Loading the desk…</p>`);
  const result = await sb.rpc("production_my_desk");
  if (result.error) {
    sessionStorage.removeItem("codex_desk_jwt");
    message = rpcError(result.error);
    renderLogin();
    return;
  }
  const desk = result.data;
  const cards = (desk.tournaments || []).map((item) => {
    const open = item.uploads_open && (!item.deadline || new Date(item.deadline) > new Date());
    return `
      <article class="card">
        <div class="status ${open ? "" : "off"}">${open ? "Accepting uploads" : "Uploads closed"}</div>
        <h3>${esc(item.name)}</h3>
        <div class="meta">${item.teams || 0} teams · ${item.photos || 0} player photos · ${formatBytes(item.bytes)}</div>
        <div class="hint" style="margin-top:8px">${esc(formatPkt(item.deadline))}</div>
        <a class="manage" href="#/t/${item.id}">Manage collection <span>→</span></a>
      </article>
    `;
  }).join("");
  app.innerHTML = shell(desk.org, `
    <p class="kicker">ORGANIZER WORKSPACE</p>
    <div class="spread">
      <h1>Your production desk.</h1>
      <span class="pill">MEDIA COLLECTION</span>
    </div>
    <p class="lede">One link for your teams. Every logo, photo and UID in one place.</p>
    <section class="stats">
      <div><b>${desk.stats.tournaments}</b><span>Tournaments</span></div>
      <div><b>${desk.stats.teams}</b><span>Teams received</span></div>
      <div><b>${desk.stats.photos}</b><span>Player photos</span></div>
      <div><b>${formatBytes(desk.stats.bytes)}</b><span>Storage used</span></div>
    </section>
    <hr class="rule">
    <section class="panel">
      <div class="split">
        <div>
          <div class="tag">START A COLLECTION</div>
          <h2>New tournament</h2>
          <p class="hint">Give it a name. Get a shareable upload link instantly.</p>
        </div>
        <form id="create" class="row">
          <input id="tname" maxlength="80" placeholder="e.g. Fall Championship 2026" required>
          <button class="lime" type="submit">+ Create tournament</button>
        </form>
      </div>
      <p class="banner">${esc(message)}</p>
    </section>
    <h2 style="margin-top:28px">Your tournaments</h2>
    <p class="hint">Separate collections. Simple downloads.</p>
    <div class="cards">${cards || `<p class="hint">No tournaments yet.</p>`}</div>
  `);
  bindLogout();
  document.querySelector("#create").onsubmit = async (event) => {
    event.preventDefault();
    message = "";
    const name = document.querySelector("#tname").value.trim();
    const created = await sb.rpc("production_create_tournament", { p_name: name });
    if (created.error) {
      message = rpcError(created.error);
      await renderDesk();
      return;
    }
    location.hash = `#/t/${created.data.id}`;
  };
}

async function signedUrl(path) {
  const result = await sb.storage.from(window.CODEX_DESK.bucket).createSignedUrl(path, 120);
  if (result.error) throw result.error;
  return result.data.signedUrl;
}

async function blobFor(path) {
  const result = await sb.storage.from(window.CODEX_DESK.bucket).download(path);
  if (result.error) throw result.error;
  return result.data;
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function zipTeam(submission) {
  const zip = new JSZip();
  const folder = zip.folder(safeFileName(submission.team_name));
  if (submission.logo_path) {
    const logo = await blobFor(submission.logo_path);
    folder.file(`logo.${fileExt({ name: submission.logo_path })}`, logo);
  }
  for (const player of submission.players || []) {
    const photo = await blobFor(player.path);
    folder.file(`${player.uid}.${fileExt({ name: player.path })}`, photo);
  }
  return zip.generateAsync({ type: "blob" });
}

async function renderTournament(id) {
  app.innerHTML = shell(null, `<p class="lede">Loading the collection…</p>`);
  const result = await sb.rpc("production_collection", { p_id: id });
  if (result.error) {
    message = rpcError(result.error);
    await renderDesk();
    return;
  }
  const item = result.data;
  const link = shareLink(item.token);
  app.innerHTML = shell({ name: item.organizer }, `
    <p class="kicker">ORGANIZER WORKSPACE</p>
    <div class="spread">
      <h1>${esc(item.name)}</h1>
      <span class="pill">MEDIA COLLECTION</span>
    </div>
    <p class="lede">One link for your teams. Every logo, photo and UID in one place.</p>
    <p><a class="back" href="#/">← All tournaments</a></p>
    <section class="panel">
      <div class="tag">TEAM UPLOAD LINK</div>
      <h2>Send this to your teams.</h2>
      <p class="hint">No account needed. Team name and logo required; player photos optional.</p>
      <label>Share link</label>
      <input id="link" readonly value="${esc(link)}">
      <div class="row" style="margin-top:12px">
        <button id="copy" class="lime" type="button">Copy link</button>
        <a class="dark" style="text-decoration:none;padding:12px 18px;border-radius:999px" href="${esc(link)}" target="_blank">Preview upload page</a>
      </div>
    </section>
    <section class="panel" style="margin-top:16px">
      <div class="split">
        <form id="deadline">
          <label for="when">Upload and edit deadline (Pakistan time)</label>
          <div class="row">
            <input id="when" type="datetime-local" value="${esc(toKarachiInput(item.deadline))}">
            <button class="dark" type="submit">Save deadline</button>
          </div>
          <p class="hint">Leave empty to remove the deadline.</p>
        </form>
        <div>
          <div class="tag">STORAGE USED</div>
          <h2>${formatBytes(item.bytes)}</h2>
          <p class="hint">Includes stored images and any files still waiting to be cleaned up.</p>
        </div>
      </div>
    </section>
    <section class="panel" style="margin-top:16px">
      <div class="tag">ALLOTTED ORGANIZATION</div>
      <h2 style="font-size:22px">${esc(item.organizer)} <span class="hint">@${esc(item.handle)}</span></h2>
      <p class="hint">This organization can access this tournament collection from their production desk.</p>
    </section>
    <div class="spread" style="margin:18px 0">
      <div class="status ${item.accepting ? "" : "off"}">${item.accepting ? "Accepting uploads" : "Uploads closed"} · ${(item.submissions || []).length} teams received</div>
      <div class="tools">
        <button id="toggle" class="dark" type="button">${item.uploads_open ? "Close uploads" : "Open uploads"}</button>
        <button id="manual" class="lime" type="button">+ Add team manually</button>
        <button id="all" class="dark" type="button">↓ Download all (ZIP)</button>
      </div>
    </div>
    <form id="manual-form" class="panel hidden stack">
      <h2>Add a team yourself</h2>
      <label>Team name</label>
      <input id="manual-name" maxlength="48">
      <label>Logo</label>
      <input id="manual-logo" type="file" accept="image/*">
      <label>Player photos</label>
      <input id="manual-photos" type="file" accept="image/*" multiple>
      <div id="manual-players"></div>
      <button class="lime" type="submit">Save team</button>
    </form>
    <section class="panel" style="margin-top:16px">
      <div class="split">
        <div>
          <label for="q">Search team or UID</label>
          <input id="q" placeholder="Team name or player UID">
        </div>
        <div>
          <label for="show">Show</label>
          <div class="row">
            <select id="show">
              <option value="all">All submissions</option>
              <option value="photos">With player photos</option>
              <option value="logo">Logo only</option>
            </select>
            <button id="apply" class="dark" type="button">Apply filters</button>
            <button id="reset" class="ghost" type="button">Reset</button>
          </div>
        </div>
      </div>
    </section>
    <p class="banner">${esc(message)}</p>
    <div id="teams" class="team-grid"></div>
  `);
  bindLogout();
  const manualPlayers = [];
  document.querySelector("#copy").onclick = async () => {
    await navigator.clipboard.writeText(link);
    document.querySelector("#copy").textContent = "Copied";
  };
  document.querySelector("#deadline").onsubmit = async (event) => {
    event.preventDefault();
    const when = fromKarachiInput(document.querySelector("#when").value);
    const saved = await sb.rpc("production_set_deadline", { p_id: id, p_deadline: when });
    message = saved.error ? rpcError(saved.error) : "";
    await renderTournament(id);
  };
  document.querySelector("#toggle").onclick = async () => {
    const saved = await sb.rpc("production_set_uploads", { p_id: id, p_open: !item.uploads_open });
    message = saved.error ? rpcError(saved.error) : "";
    await renderTournament(id);
  };
  document.querySelector("#manual").onclick = () => {
    document.querySelector("#manual-form").classList.toggle("hidden");
  };
  document.querySelector("#manual-photos").onchange = (event) => {
    manualPlayers.splice(0, manualPlayers.length, ...[...event.target.files].slice(0, 16).map((file) => ({ file, uid: "" })));
    const box = document.querySelector("#manual-players");
    box.innerHTML = manualPlayers.map((player, index) => `
      <div class="player"><span class="hint">${esc(player.file.name)}</span><input data-muid="${index}" placeholder="Player UID"></div>
    `).join("");
    box.querySelectorAll("[data-muid]").forEach((input) => {
      input.oninput = () => { manualPlayers[Number(input.dataset.muid)].uid = input.value.trim(); };
    });
  };
  document.querySelector("#manual-form").onsubmit = (event) => saveManual(event, id, manualPlayers);
  document.querySelector("#all").onclick = () => downloadAll(item);
  document.querySelector("#apply").onclick = () => paintTeams(item);
  document.querySelector("#reset").onclick = () => {
    document.querySelector("#q").value = "";
    document.querySelector("#show").value = "all";
    paintTeams(item);
  };
  paintTeams(item);
}

function paintTeams(item) {
  const query = (document.querySelector("#q")?.value || "").trim().toLowerCase();
  const show = document.querySelector("#show")?.value || "all";
  const rows = (item.submissions || []).filter((submission) => {
    const photos = submission.players || [];
    if (show === "photos" && photos.length === 0) return false;
    if (show === "logo" && photos.length > 0) return false;
    if (!query) return true;
    return submission.team_name.toLowerCase().includes(query)
      || photos.some((player) => player.uid.toLowerCase().includes(query));
  });
  const box = document.querySelector("#teams");
  box.innerHTML = rows.map((submission) => `
    <article class="panel team" data-id="${submission.id}">
      <div class="team-head">
        <div class="logo-ph" data-logo="${esc(submission.logo_path || "")}">Logo</div>
        <div>
          <h3 style="margin:0">${esc(submission.team_name)}</h3>
          <span class="pill">${submission.source === "organizer" ? "Added by Organizer" : "Uploaded via Link"}</span>
          <div class="hint">${(submission.players || []).length} UIDs · ${(submission.players || []).length} photos</div>
        </div>
      </div>
      <div class="links">
        <button type="button" data-logo-dl="${submission.id}">Download logo</button>
        <button type="button" data-zip="${submission.id}">Download team ZIP</button>
      </div>
      ${(submission.players || []).length ? `<div class="photos" data-photos="${submission.id}"></div>` : `<p class="hint">Logo only — no player photos submitted.</p>`}
      <button class="danger" type="button" data-del="${submission.id}">Delete submission</button>
    </article>
  `).join("") || `<p class="hint">No teams match.</p>`;
  box.querySelectorAll("[data-logo]").forEach(async (slot) => {
    if (!slot.dataset.logo) return;
    try {
      const url = await signedUrl(slot.dataset.logo);
      const img = document.createElement("img");
      img.className = "logo";
      img.alt = "";
      img.src = url;
      slot.replaceWith(img);
    } catch (_) {
      slot.textContent = "Logo";
    }
  });
  box.querySelectorAll("[data-photos]").forEach(async (grid) => {
    const submission = rows.find((row) => row.id === grid.dataset.photos);
    for (const player of submission.players || []) {
      const figure = document.createElement("figure");
      const img = document.createElement("img");
      img.alt = "";
      const caption = document.createElement("figcaption");
      caption.textContent = player.uid;
      figure.append(img, caption);
      grid.append(figure);
      try {
        img.src = await signedUrl(player.path);
      } catch (_) {
        img.alt = "Photo unavailable";
      }
    }
  });
  box.querySelectorAll("[data-logo-dl]").forEach((button) => {
    button.onclick = async () => {
      const submission = rows.find((row) => row.id === button.dataset.logoDl);
      const blob = await blobFor(submission.logo_path);
      downloadBlob(blob, `${safeFileName(submission.team_name)}-logo.${fileExt({ name: submission.logo_path })}`);
    };
  });
  box.querySelectorAll("[data-zip]").forEach((button) => {
    button.onclick = async () => {
      button.disabled = true;
      const submission = rows.find((row) => row.id === button.dataset.zip);
      const blob = await zipTeam(submission);
      downloadBlob(blob, `${safeFileName(submission.team_name)}.zip`);
      button.disabled = false;
    };
  });
  box.querySelectorAll("[data-del]").forEach((button) => {
    button.onclick = () => removeSubmission(item.id, button.dataset.del);
  });
}

async function downloadAll(item) {
  const button = document.querySelector("#all");
  button.disabled = true;
  const zip = new JSZip();
  const root = zip.folder(safeFileName(item.name));
  for (const submission of item.submissions || []) {
    const folder = root.folder(safeFileName(submission.team_name));
    if (submission.logo_path) {
      folder.file(`logo.${fileExt({ name: submission.logo_path })}`, await blobFor(submission.logo_path));
    }
    for (const player of submission.players || []) {
      folder.file(`${player.uid}.${fileExt({ name: player.path })}`, await blobFor(player.path));
    }
  }
  downloadBlob(await zip.generateAsync({ type: "blob" }), `${safeFileName(item.name)}.zip`);
  button.disabled = false;
}

async function removeSubmission(tournamentId, submissionId) {
  if (!confirm("Delete this team submission and its photos?")) return;
  const removed = await sb.rpc("production_delete_submission", { p_id: submissionId });
  if (removed.error) {
    message = rpcError(removed.error);
    await renderTournament(tournamentId);
    return;
  }
  if (removed.data?.length) {
    await sb.storage.from(window.CODEX_DESK.bucket).remove(removed.data);
  }
  message = "";
  await renderTournament(tournamentId);
}

async function saveManual(event, tournamentId, players) {
  event.preventDefault();
  const collection = await sb.rpc("production_collection", { p_id: tournamentId });
  if (collection.error) return;
  const token = collection.data.token;
  const team = document.querySelector("#manual-name").value.trim();
  const logo = document.querySelector("#manual-logo").files?.[0];
  if (!logo || team.length < 2) {
    message = "A manual team needs a name and a logo.";
    await renderTournament(tournamentId);
    return;
  }
  if (players.some((player) => !/^[A-Za-z0-9]{4,20}$/.test(player.uid))) {
    message = "Every photo needs the player's UID.";
    await renderTournament(tournamentId);
    return;
  }
  const begun = await sb.rpc("production_begin_submit", { p_token: token, p_team_name: team });
  if (begun.error) {
    message = rpcError(begun.error);
    await renderTournament(tournamentId);
    return;
  }
  const logoExt = fileExt(logo);
  const logoPath = `${token}/${begun.data}/logo.${logoExt}`;
  const logoUp = await sb.storage.from(window.CODEX_DESK.bucket).upload(logoPath, logo, {
    contentType: contentTypeFor(logoExt),
  });
  if (logoUp.error) {
    message = rpcError(logoUp.error);
    await renderTournament(tournamentId);
    return;
  }
  const savedPlayers = [];
  for (let i = 0; i < players.length; i += 1) {
    const ext = fileExt(players[i].file);
    const path = `${token}/${begun.data}/p${String(i + 1).padStart(2, "0")}.${ext}`;
    const up = await sb.storage.from(window.CODEX_DESK.bucket).upload(path, players[i].file, {
      contentType: contentTypeFor(ext),
    });
    if (up.error) {
      message = rpcError(up.error);
      await renderTournament(tournamentId);
      return;
    }
    savedPlayers.push({ uid: players[i].uid, path });
  }
  const done = await sb.rpc("production_finish_submit", {
    p_token: token,
    p_submission_id: begun.data,
    p_logo_path: logoPath,
    p_players: savedPlayers,
  });
  message = done.error ? rpcError(done.error) : "";
  await renderTournament(tournamentId);
}

async function boot() {
  if (!sb) {
    renderLogin();
    return;
  }
  if (!sessionStorage.getItem("codex_desk_jwt")) {
    renderLogin();
    return;
  }
  const id = (location.hash.match(/^#\/t\/([0-9a-f-]{36})$/i) || [])[1];
  if (id) await renderTournament(id);
  else await renderDesk();
}

window.addEventListener("hashchange", boot);
boot();
