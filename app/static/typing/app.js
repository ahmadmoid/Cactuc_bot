
(() => {
  "use strict";

  const tg = window.Telegram?.WebApp;
  if (tg) {
    tg.ready();
    tg.expand();
  }

  const $ = id => document.getElementById(id);
  const initData = tg?.initData || "";

  let code = "";
  let state = null;
  let inviteUrl = "";
  let pollTimer = null;
  let sendTimer = null;
  let lastTyped = "";
  let busy = false;
  let sendingProgress = false;
  let lastError = "";

  const digits = value =>
    String(value ?? 0).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);

  function message(text) {
    if ($("message")) $("message").textContent = text;
    if ($("lobbyHint")) $("lobbyHint").textContent = text;
  }

  function toast(text) {
    message(text);
    if (tg?.showAlert) tg.showAlert(text);
  }

  async function api(path, method = "GET", body = null) {
    const response = await fetch(path, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Init-Data": initData
      },
      body: body === null ? undefined : JSON.stringify(body)
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.detail || "ارتباط با سرور برقرار نشد.");
    }

    return data;
  }

  function showSection(id) {
    ["home", "lobby", "game", "result"].forEach(name => {
      $(name).hidden = name !== id;
    });
  }

  function stopTimers() {
    if (pollTimer) clearInterval(pollTimer);
    if (sendTimer) clearInterval(sendTimer);
    pollTimer = null;
    sendTimer = null;
  }

  function startPolling() {
    stopTimers();
    refresh();
    pollTimer = setInterval(refresh, 1000);
  }

  function renderPlayers(target, players) {
    target.innerHTML = [...players]
      .sort((a, b) => b.progress - a.progress)
      .map((p, index) => `
        <div class="player-row">
          <span>${digits(index + 1)}. ${escapeHTML(p.name)}</span>
          <strong>${digits(p.progress)}٪</strong>
          <small>${p.finished ? "🏁 تمام کرد" :
            digits(p.wpm) + " کلمه در دقیقه"}</small>
        </div>
      `).join("");
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[ch]);
  }

  function render() {
    if (!state) return;

    if (state.phase === "waiting") {
      showSection("lobby");

      $("roomCodeDisplay").textContent = state.code;

      renderPlayers($("players"), state.players);

      $("startBtn").hidden = !(
        state.host && state.players.length >= 2
      );

      $("startBtn").disabled = !(
        state.host && state.players.length >= 2
      );

      message(
        state.players.length < 2
          ? "منتظر ورود دوستان هستیم..."
          : "بازیکنان آماده‌اند؛ میزبان می‌تواند مسابقه را شروع کند."
      );

      return;
    }

    if (state.phase === "playing") {
      showSection("game");

      $("raceText").textContent = state.sentence || "";
      $("typingInput").disabled = false;

      const remaining = Math.max(0, state.remaining || 0);

      $("timer").textContent =
        digits(Math.floor(remaining / 60)) + ":" +
        digits(remaining % 60).padStart(2, "0");

      const me = state.players.find(p => p.is_me);

      if (me) {
        $("progress").textContent = digits(me.progress) + "٪";
        $("wpm").textContent = digits(me.wpm);
        $("accuracy").textContent = digits(me.accuracy) + "٪";
      }

      renderPlayers($("raceResults"), state.players);
      return;
    }

    if (state.phase === "result") {
      showSection("result");
      $("typingInput").disabled = true;

      const sorted = [...state.players].sort(
        (a, b) => (a.place || 99) - (b.place || 99)
      );

      $("finalResults").innerHTML = sorted.map((p, i) => `
        <div class="result-player">
          <strong>
            ${p.place === 1 ? "🏆 " : ""}
            ${digits(i + 1)}. ${escapeHTML(p.name)}
          </strong>
          <span>${digits(p.wpm)} کلمه در دقیقه</span>
          <span>دقت ${digits(p.accuracy)}٪</span>
        </div>
      `).join("");

      stopTimers();
    }
  }

  async function refresh() {
    if (!code) return;

    try {
      const data = await api(`/api/type/rooms/${code}`);
      state = data.state;
      inviteUrl = state.invite_url || inviteUrl;
      lastError = "";
      render();
    } catch (error) {
      if (error.message !== lastError) {
        message(error.message);
        lastError = error.message;
      }
    }
  }

  async function createRoom() {
    if (busy) return;

    if (!initData) {
      toast("مسابقه را از داخل تلگرام باز کن.");
      return;
    }

    busy = true;

    try {
      const data = await api("/api/type/rooms", "POST", {});
      state = data.state;
      code = state.code;
      inviteUrl = data.invite_url || state.invite_url || "";

      render();
      startPolling();
    } catch (error) {
      toast(error.message);
    } finally {
      busy = false;
    }
  }

  async function joinRoom(roomCode) {
    if (busy) return;

    if (!initData) {
      toast("مسابقه را از داخل تلگرام باز کن.");
      return;
    }

    busy = true;

    try {
      const cleanCode = roomCode.trim().toUpperCase();

      const data = await api(
        `/api/type/rooms/${cleanCode}/join`,
        "POST",
        {}
      );

      code = cleanCode;
      state = data.state;
      inviteUrl = state.invite_url || "";

      render();
      startPolling();
    } catch (error) {
      toast(error.message);
    } finally {
      busy = false;
    }
  }

  async function startGame() {
    if (!code || busy) return;

    busy = true;

    try {
      const data = await api(
        `/api/type/rooms/${code}/start`,
        "POST",
        {}
      );

      state = data.state;
      lastTyped = "";
      $("typingInput").value = "";

      render();
      $("typingInput").focus();

      if (!sendTimer) {
        sendTimer = setInterval(sendProgress, 400);
      }
    } catch (error) {
      toast(error.message);
    } finally {
      busy = false;
    }
  }

  async function sendProgress() {
    if (
      !code ||
      !state ||
      state.phase !== "playing" ||
      sendingProgress
    ) return;

    const typed = $("typingInput").value;

    if (typed === lastTyped) return;

    sendingProgress = true;

    try {
      const data = await api(
        `/api/type/rooms/${code}/progress`,
        "POST",
        { typed }
      );

      lastTyped = typed;
      state = data.state;
      render();

    } catch (error) {
      if (!error.message.includes("پایان یافته")) {
        message(error.message);
      }
      refresh();

    } finally {
      sendingProgress = false;
    }
  }

  function inviteFriends() {
    if (!inviteUrl) {
      toast("ابتدا اتاق مسابقه را بساز.");
      return;
    }

    const share =
      "https://t.me/share/url?url=" +
      encodeURIComponent(inviteUrl) +
      "&text=" +
      encodeURIComponent("برای مسابقه تایپ سریع CACTUC بیا! 🚀");

    if (tg?.openTelegramLink) {
      tg.openTelegramLink(share);
    } else {
      window.open(share, "_blank");
    }
  }

  function backHome() {
    stopTimers();
    window.location.href = "/";
  }

  $("createRoom").addEventListener("click", createRoom);

  $("joinRoom").addEventListener("click", () => {
    const value = $("roomCode").value.trim();

    if (!/^[A-F0-9]{6}$/i.test(value)) {
      toast("کد اتاق باید شش رقم یا حرف معتبر باشد.");
      return;
    }

    joinRoom(value);
  });

  $("inviteBtn").addEventListener("click", inviteFriends);
  $("startBtn").addEventListener("click", startGame);
  $("backHome").addEventListener("click", backHome);

  $("typingInput").addEventListener("input", () => {
    sendProgress();
  });

  $("typingInput").addEventListener("paste", () => {
    setTimeout(sendProgress, 50);
  });

  $("typingInput").addEventListener("keydown", event => {
    if (event.key === "Enter") {
      event.preventDefault();
    }
  });

  async function autoJoin() {
    if (!initData) {
      message("برای بازی، مینی‌اپ را از داخل تلگرام باز کن.");
      return;
    }

    const params = new URLSearchParams(location.search);

    let roomCode =
      params.get("room") ||
      tg?.initDataUnsafe?.start_param ||
      "";

    roomCode = roomCode.replace(/^type_/, "");

    if (/^[A-F0-9]{6}$/i.test(roomCode)) {
      await joinRoom(roomCode);
    }
  }

  autoJoin();

  window.addEventListener("pagehide", stopTimers);
})();
