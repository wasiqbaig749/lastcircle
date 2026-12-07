const sb = deskReady() ? deskClient() : null;
const app = document.querySelector("#app");
const token = new URLSearchParams(location.search).get("t") || "";
const maxPhoto = 8 * 1024 * 1024;
const maxTeam = 60 * 1024 * 1024;

const state = {
  info: null,
  team: "",
  logo: null,
  players: [],
  busy: false,
  message: "",
};

function render() {
  const info = state.info;
  if (!info) {
    app.innerHTML = `<p class="banner">${esc(state.message || "Loading…")}</p>`;
    return;
  }
  const open = info.uploads_open;
  app.innerHTML = `
    <div class="brand" style="margin-top:28px">
      <div class="mark">CX</div>
      <div><b>CODEX</b> <span>PRODUCTION</span></div>
    </div>
    <p class="kicker" style="margin-top:34px">${esc(info.organizer)}</p>
    <h1>Bring your team into the spotlight.</h1>
    <p class="lede">Media for ${esc(info.name)}. A logo is required. Each player photo needs that player's UID, not the file name.</p>
    <div class="steps"><span class="on">1 · Team</span><span class="${state.logo ? "on" : ""}">2 · Players</span><span>3 · Send</span></div>
    <p class="banner">${esc(state.message)}</p>
    <section class="panel step">
      <div class="tag">Required</div>
      <h2>Team logo and name</h2>
      <input id="logo" type="file" accept="image/*" ${open ? "" : "disabled"}>
      <div id="logo-preview"></div>
      <div style="height:14px"></div>
      <label for="team">Team name</label>
      <input id="team" maxlength="48" placeholder="Enter your team name" value="${esc(state.team)}" ${open ? "" : "disabled"}>
    </section>
    <section class="panel step">
      <div class="tag">Optional · up to 16</div>
      <h2>Player photos</h2>
      <p class="hint">8 MB per image. 60 MB for the whole team. JPG, PNG, or WebP.</p>
      <input id="photos" type="file" accept="image/*" multiple ${open ? "" : "disabled"}>
      <div id="player-list"></div>
    </section>
    <div class="row" style="margin-top:16px">
      <button id="send" class="lime" ${open && !state.busy ? "" : "disabled"}>${state.busy ? "Uploading…" : "Submit team"}</button>
      ${open ? "" : `<span class="hint">Uploads are closed${info.deadline ? ` · ${esc(formatPkt(info.deadline))}` : ""}.</span>`}
    </div>
    <p class="footer">Only the organizer of this tournament can open what you send.</p>
  `;
  const teamInput = document.querySelector("#team");
  if (teamInput) teamInput.oninput = () => { state.team = teamInput.value; };
  if (state.logo) {
    const box = document.querySelector("#logo-preview");
    box.innerHTML = `<div class="preview-row"><img alt=""><b>Logo ready</b></div>`;
    box.querySelector("img").src = URL.createObjectURL(state.logo);
  }
  document.querySelector("#logo").onchange = (event) => {
    state.team = document.querySelector("#team").value;
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > maxPhoto) {
      state.message = "Each image must be 8 MB or smaller.";
      render();
      return;
    }
    state.logo = file;
    state.message = "";
    render();
    const box = document.querySelector("#logo-preview");
    box.innerHTML = `<div class="preview-row"><img alt=""><b>Logo ready</b></div>`;
    box.querySelector("img").src = URL.createObjectURL(file);
  };
  document.querySelector("#photos").onchange = (event) => {
    state.team = document.querySelector("#team").value;
    const files = [...(event.target.files || [])].slice(0, 16);
    const tooBig = files.find((file) => file.size > maxPhoto);
    if (tooBig) {
      state.message = "Each image must be 8 MB or smaller.";
      render();
      return;
    }
    state.players = files.map((file) => ({ file, uid: "" }));
    state.message = "";
    render();
    paintPlayers();
  };
  paintPlayers();
  document.querySelector("#send").onclick = submit;
}

function paintPlayers() {
  const list = document.querySelector("#player-list");
  if (!list) return;
  list.innerHTML = state.players.map((player, index) => `
    <div class="player">
      <img alt="" data-img="${index}">
      <input data-uid="${index}" placeholder="Player UID" value="${esc(player.uid)}" maxlength="20">
    </div>
  `).join("");
  list.querySelectorAll("[data-img]").forEach((img) => {
    img.src = URL.createObjectURL(state.players[Number(img.dataset.img)].file);
  });
  list.querySelectorAll("[data-uid]").forEach((input) => {
    input.oninput = () => {
      state.players[Number(input.dataset.uid)].uid = input.value.trim();
    };
  });
}

async function submit() {
  const team = document.querySelector("#team").value.trim();
  state.players.forEach((player, index) => {
    const input = document.querySelector(`[data-uid="${index}"]`);
    if (input) player.uid = input.value.trim();
  });
  if (!state.logo) {
    state.message = "Add the team logo.";
    render();
    return;
  }
  if (team.length < 2) {
    state.message = "Enter the team name.";
    render();
    return;
  }
  if (state.players.some((player) => !/^[A-Za-z0-9]{4,20}$/.test(player.uid))) {
    state.message = "Every photo needs the player's UID. Use letters and numbers only.";
    render();
    return;
  }
  const total = state.logo.size + state.players.reduce((sum, player) => sum + player.file.size, 0);
  if (total > maxTeam) {
    state.message = "This team is over 60 MB. Send smaller photos.";
    render();
    return;
  }
  state.busy = true;
  state.message = "";
  render();
  const begun = await sb.rpc("production_begin_submit", { p_token: token, p_team_name: team });
  if (begun.error) {
    state.busy = false;
    state.message = rpcError(begun.error);
    render();
    return;
  }
  const submissionId = begun.data;
  const logoExt = fileExt(state.logo);
  const logoPath = `${token}/${submissionId}/logo.${logoExt}`;
  const uploaded = await sb.storage.from(window.CODEX_DESK.bucket).upload(logoPath, state.logo, {
    contentType: contentTypeFor(logoExt),
    upsert: false,
  });
  if (uploaded.error) {
    state.busy = false;
    state.message = rpcError(uploaded.error);
    render();
    return;
  }
  const players = [];
  for (let i = 0; i < state.players.length; i += 1) {
    const player = state.players[i];
    const ext = fileExt(player.file);
    const path = `${token}/${submissionId}/p${String(i + 1).padStart(2, "0")}.${ext}`;
    const photo = await sb.storage.from(window.CODEX_DESK.bucket).upload(path, player.file, {
      contentType: contentTypeFor(ext),
      upsert: false,
    });
    if (photo.error) {
      state.busy = false;
      state.message = rpcError(photo.error);
      render();
      return;
    }
    players.push({ uid: player.uid, path });
  }
  const done = await sb.rpc("production_finish_submit", {
    p_token: token,
    p_submission_id: submissionId,
    p_logo_path: logoPath,
    p_players: players,
  });
  state.busy = false;
  if (done.error) {
    state.message = rpcError(done.error);
    render();
    return;
  }
  state.logo = null;
  state.players = [];
  state.message = "";
  app.innerHTML = `
    <div class="brand" style="margin-top:28px"><div class="mark">CX</div><div><b>CODEX</b> <span>PRODUCTION</span></div></div>
    <h1>Team received.</h1>
    <p class="lede">${esc(team)} is in ${esc(state.info.name)}. The organizer can download the logo, the photos, and the UIDs.</p>
  `;
}

async function boot() {
  if (!sb) {
    state.message = "This page is not connected to its own server yet.";
    render();
    return;
  }
  if (!token) {
    state.message = "This link is not active.";
    render();
    return;
  }
  const result = await sb.rpc("production_public_tournament", { p_token: token });
  if (result.error) {
    state.message = rpcError(result.error);
    render();
    return;
  }
  state.info = result.data;
  render();
}

boot();
