(function () {
  const ZH = window.ZHIZHA;
  const CAP = ZH.cap;
  const SAVE_KEY = "zhizha-zhuzha";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const board = document.getElementById("board");
  const mosaic = document.getElementById("mosaic");
  const caption = document.getElementById("mosaic-caption");
  const levelLabel = document.getElementById("level-label");
  const movesEl = document.getElementById("moves");
  const undoBtn = document.getElementById("undo");
  const restartBtn = document.getElementById("restart");
  const resetBtn = document.getElementById("reset");
  const muteBtn = document.getElementById("mute");
  const playBtn = document.getElementById("play");
  const start = document.getElementById("start");
  const modal = document.getElementById("modal");
  const modalKicker = document.getElementById("modal-kicker");
  const modalPiece = document.getElementById("modal-piece");
  const modalText = document.getElementById("modal-text");
  const modalNext = document.getElementById("modal-next");
  const finale = document.getElementById("finale");
  const finaleText = document.getElementById("finale-text");
  const finalePhoto = document.getElementById("finale-photo");
  const finaleOpen = document.getElementById("finale-open");
  const finaleRestart = document.getElementById("finale-restart");
  const photoGrid = document.getElementById("photo-grid");
  const photoClose = document.getElementById("photo-close");
  const photoParts = document.getElementById("photo-parts");
  const playArea = document.getElementById("play-area");
  const toastEl = document.getElementById("toast");
  const confirmBox = document.getElementById("confirm");
  const confirmYes = document.getElementById("confirm-yes");
  const confirmNo = document.getElementById("confirm-no");

  const state = {
    opened: [],
    target: null,
    picking: false,
    level: 0,
    tubes: [],
    puzzle: null,
    selected: null,
    undo: [],
    moves: 0,
    busy: false,
    muted: false,
    noteIndex: 0,
    noteIsNew: false,
  };

  let toastTimer = 0;
  let poursFlying = 0;
  let pourSerial = 0;

  function topRun(tube) {
    if (!tube.length) return { color: null, count: 0 };
    const color = tube[tube.length - 1];
    let count = 0;
    for (let i = tube.length - 1; i >= 0 && tube[i] === color; i -= 1) count += 1;
    return { color, count };
  }

  function isDone(tube) {
    return tube.length === CAP && tube.every((color) => color === tube[0]);
  }

  function isSolved(tubes) {
    return tubes.every((tube) => tube.length === 0 || isDone(tube));
  }

  function canPour(from, to) {
    if (from === to) return false;
    const src = state.tubes[from];
    const dst = state.tubes[to];
    const run = topRun(src);
    if (!run.count || isDone(src)) return false;
    if (dst.length >= CAP) return false;
    if (dst.length && dst[dst.length - 1] !== run.color) return false;
    return true;
  }

  function blockReason(from, to) {
    const src = state.tubes[from];
    const dst = state.tubes[to];
    const run = topRun(src);
    if (!run.count) return "Пустая колба";
    if (isDone(src)) return "Эта колба уже собрана";
    if (dst.length >= CAP) return "Нет места";
    if (dst.length && dst[dst.length - 1] !== run.color) return "Сверху другой цвет";
    return "Так не перелить";
  }

  function moveWord(count) {
    const last = count % 10;
    const hundred = count % 100;
    if (last === 1 && hundred !== 11) return "ход";
    if (last >= 2 && last <= 4 && (hundred < 12 || hundred > 14)) return "хода";
    return "ходов";
  }

  function piecePosition(index) {
    return `${(index % 3) * 50}% ${Math.floor(index / 3) * 50}%`;
  }

  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ opened: state.opened, muted: state.muted }));
    } catch (error) {
      /* private mode */
    }
  }

  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}");
      if (Array.isArray(raw.opened)) {
        state.opened = raw.opened.filter((index, place) => (
          Number.isInteger(index) && index >= 0 && index < 9 && raw.opened.indexOf(index) === place
        ));
      } else if (Number.isInteger(raw.cleared)) {
        const count = Math.max(0, Math.min(9, raw.cleared));
        state.opened = Array.from({ length: count }, (_, index) => index);
      }
      state.muted = Boolean(raw.muted);
    } catch (error) {
      state.opened = [];
    }
  }

  function openedCount() {
    return state.opened.length;
  }

  function toast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove("show"), 1400);
  }

  function updateHud() {
    movesEl.textContent = `${state.moves} ${moveWord(state.moves)}`;
    undoBtn.disabled = state.busy || state.picking || poursFlying > 0 || state.undo.length === 0;
    restartBtn.disabled = state.busy || state.picking || poursFlying > 0;
    levelLabel.textContent = openedCount() >= 9 ? "9 / 9" : `${state.level + 1} / 9`;
    playArea.hidden = openedCount() >= 9 && finale.classList.contains("hidden") === false;
  }

  function renderMute() {
    muteBtn.textContent = state.muted ? "🔇" : "🔊";
    muteBtn.setAttribute("aria-label", state.muted ? "Включить звук" : "Выключить звук");
    window.ZHAudio.setMuted(state.muted);
  }

  function renderMosaic(revealIndex) {
    if (mosaic.childElementCount !== 9) {
      mosaic.replaceChildren();
      for (let index = 0; index < 9; index += 1) {
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "cell locked";
        cell.dataset.index = String(index);
        cell.textContent = String(index + 1);
        cell.addEventListener("click", () => onCell(index));
        mosaic.appendChild(cell);
      }
    }
    [...mosaic.children].forEach((cell, index) => {
      const open = state.opened.includes(index);
      const pickable = state.picking && !open;
      const chosen = state.target === index && !open;
      cell.classList.toggle("open", open);
      cell.classList.toggle("locked", !open);
      cell.classList.toggle("pickable", pickable);
      cell.classList.toggle("chosen", chosen);
      cell.textContent = open ? "" : String(index + 1);
      if (open) cell.style.backgroundPosition = piecePosition(index);
      else cell.style.removeProperty("background-position");
      cell.disabled = !open && !pickable;
      if (open) cell.setAttribute("aria-label", `Кусочек ${index + 1}, прочитать`);
      else if (pickable) cell.setAttribute("aria-label", `Выбрать кусочек ${index + 1}`);
      else if (chosen) cell.setAttribute("aria-label", `Кусочек ${index + 1} откроется после уровня`);
      else cell.setAttribute("aria-label", `Кусочек ${index + 1} ещё закрыт`);
      if (index === revealIndex) {
        cell.classList.remove("revealing");
        void cell.offsetWidth;
        cell.classList.add("revealing");
      }
    });
    if (state.picking) caption.textContent = "выбери кусочек";
    else if (openedCount() >= 9) caption.textContent = "открытка собрана";
    else caption.textContent = `открыто ${openedCount()} из 9`;
  }

  function labelFor(index) {
    const tube = state.tubes[index];
    if (!tube.length) return `Колба ${index + 1}, пустая`;
    const names = tube.map((color) => ZH.colors[color].name).join(", ");
    const done = isDone(tube) ? " Собрана." : "";
    return `Колба ${index + 1}. Снизу вверх: ${names}.${done}`;
  }

  function createBottle(index) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "bottle";
    button.dataset.index = String(index);
    button.innerHTML = `
      <span class="vial">
        <span class="mouth"></span>
        <span class="neck"></span>
        <span class="body">
          <span class="slots">
            <span class="slot"></span>
            <span class="slot"></span>
            <span class="slot"></span>
            <span class="slot"></span>
          </span>
          <span class="shine"></span>
        </span>
      </span>`;
    button.addEventListener("click", () => onBottle(index));
    return button;
  }

  function paintAll() {
    [...board.children].forEach((button, index) => {
      const tube = state.tubes[index];
      const slots = button.querySelectorAll(".slot");
      const topIndex = tube.length - 1;
      slots.forEach((slot, slotIndex) => {
        const color = tube[slotIndex];
        if (color) slot.style.setProperty("--c", ZH.colors[color].hex);
        slot.classList.toggle("filled", Boolean(color));
        slot.classList.toggle("top", slotIndex === topIndex && Boolean(color));
        const above = tube[slotIndex + 1];
        slot.classList.toggle("seam", Boolean(color && above && above !== color));
      });
      const done = isDone(tube);
      button.classList.toggle("done", done);
      button.classList.toggle("empty", tube.length === 0);
      button.classList.toggle("selected", state.selected === index);
      button.classList.toggle("target", state.selected != null && canPour(state.selected, index));
      if (done) button.style.setProperty("--glow", ZH.colors[tube[0]].hex);
      button.setAttribute("aria-pressed", state.selected === index ? "true" : "false");
      button.setAttribute("aria-label", labelFor(index));
    });
  }

  function renderBoard(rebuild) {
    if (rebuild || board.childElementCount !== state.tubes.length) {
      board.classList.add("instant");
      board.replaceChildren(...state.tubes.map((_, index) => createBottle(index)));
      paintAll();
      requestAnimationFrame(() => {
        requestAnimationFrame(() => board.classList.remove("instant"));
      });
      return;
    }
    paintAll();
  }

  function emptyTubes(count) {
    return Array.from({ length: count }, () => []);
  }

  function loadLevel(index) {
    state.level = index;
    state.puzzle = null;
    state.tubes = emptyTubes(Math.max(...ZH.levels.map((level) => level.length)));
    state.selected = null;
    state.undo = [];
    state.moves = 0;
    state.busy = false;
    state.target = null;
    state.picking = true;
    finale.classList.add("hidden");
    playArea.hidden = false;
    updateHud();
    renderMosaic();
    renderBoard(true);
  }

  function showPuzzle(index) {
    const puzzle = ZH.levels[index].map((tube) => tube.slice());
    state.puzzle = puzzle;
    state.target = index;
    state.picking = false;
    state.selected = null;
    state.undo = [];
    state.moves = 0;
    state.busy = true;
    state.tubes = emptyTubes(puzzle.length);
    board.classList.add("instant");
    renderBoard(true);
    window.ZHAudio.pop();
    renderMosaic();
    updateHud();
    const fill = () => {
      state.tubes = puzzle.map((tube) => tube.slice());
      board.classList.remove("instant");
      paintAll();
      window.setTimeout(() => {
        state.busy = false;
        updateHud();
      }, reduceMotion ? 0 : 480);
    };
    if (reduceMotion) fill();
    else requestAnimationFrame(() => requestAnimationFrame(fill));
  }

  function burst(button) {
    if (reduceMotion) return;
    for (let i = 0; i < 8; i += 1) {
      const spark = document.createElement("i");
      spark.className = "spark";
      spark.style.setProperty("--a", `${i * 45}deg`);
      button.appendChild(spark);
      spark.addEventListener("animationend", () => spark.remove());
    }
  }

  function spawnDrops(fromEl, toEl, hex, units, duration) {
    if (reduceMotion) return;
    const from = fromEl.querySelector(".mouth").getBoundingClientRect();
    const to = toEl.querySelector(".mouth").getBoundingClientRect();
    const x1 = from.left + from.width / 2;
    const y1 = from.bottom - 2;
    const x2 = to.left + to.width / 2;
    const y2 = to.top + 6;
    const count = units + 2;
    for (let i = 0; i < count; i += 1) {
      const drop = document.createElement("span");
      drop.className = "droplet";
      drop.style.left = `${x1}px`;
      drop.style.top = `${y1}px`;
      drop.style.background = `linear-gradient(${hex}, color-mix(in srgb, ${hex} 70%, white))`;
      document.body.appendChild(drop);
      const dx = x2 - x1;
      const dy = y2 - y1;
      const animation = drop.animate(
        [
          { transform: "translate(-50%, 0) scale(0.45)", opacity: 0.15 },
          { transform: `translate(calc(-50% + ${dx * 0.5}px), ${dy * 0.42 - 16}px) scale(0.95, 1.35)`, opacity: 1, offset: 0.46 },
          { transform: `translate(calc(-50% + ${dx}px), ${dy}px) scale(0.5)`, opacity: 0 },
        ],
        { duration: duration * 0.72, delay: (i / count) * duration * 0.45, easing: "cubic-bezier(.25,.12,.3,1)", fill: "forwards" },
      );
      animation.onfinish = () => drop.remove();
    }
  }

  function finishPour(fromEl, pourId, newly, solvedNow) {
    poursFlying = Math.max(0, poursFlying - 1);
    if (fromEl.dataset.pour === pourId) fromEl.classList.remove("tilt-right", "tilt-left", "pouring");
    newly.forEach((index) => {
      const button = board.children[index];
      if (!button) return;
      button.classList.add("just-done");
      burst(button);
    });
    if (newly.length) window.ZHAudio.complete();
    window.setTimeout(() => {
      newly.forEach((index) => board.children[index]?.classList.remove("just-done"));
      if (solvedNow) winLevel();
      else updateHud();
    }, newly.length ? 460 : 180);
  }

  function doPour(from, to) {
    const run = topRun(state.tubes[from]);
    const amount = Math.min(run.count, CAP - state.tubes[to].length);
    const color = run.color;
    const beforeDone = state.tubes.map(isDone);
    state.undo.push(state.tubes.map((tube) => tube.slice()));
    const chunk = state.tubes[from].splice(state.tubes[from].length - amount, amount);
    state.tubes[to].push(...chunk);
    state.moves += 1;
    state.selected = null;
    const solvedNow = isSolved(state.tubes);
    if (solvedNow) state.busy = true;
    const newly = [];
    state.tubes.forEach((tube, index) => {
      if (isDone(tube) && !beforeDone[index]) newly.push(index);
    });
    poursFlying += 1;
    updateHud();

    const fromEl = board.children[from];
    const toEl = board.children[to];
    const goRight = toEl.getBoundingClientRect().left >= fromEl.getBoundingClientRect().left;
    const pourId = String(++pourSerial);
    fromEl.dataset.pour = pourId;
    fromEl.classList.add("pouring", goRight ? "tilt-right" : "tilt-left");
    const duration = reduceMotion ? 40 : 340 + amount * 120;
    board.style.setProperty("--pour", `${duration}ms`);

    window.setTimeout(() => {
      spawnDrops(fromEl, toEl, ZH.colors[color].hex, amount, duration);
      window.ZHAudio.pour(amount, duration);
      paintAll();
    }, reduceMotion ? 0 : 70);

    window.setTimeout(() => finishPour(fromEl, pourId, newly, solvedNow), duration + (reduceMotion ? 0 : 70));
  }

  function shake(index) {
    const button = board.children[index];
    button.classList.remove("shake");
    void button.offsetWidth;
    button.classList.add("shake");
    window.setTimeout(() => button.classList.remove("shake"), 360);
  }

  function onBottle(index) {
    if (state.busy || openedCount() >= 9 || isSolved(state.tubes)) return;
    if (state.picking) {
      window.ZHAudio.nope();
      toast("Сначала выбери кусочек");
      shake(index);
      return;
    }
    if (state.selected == null) {
      if (!state.tubes[index].length) {
        window.ZHAudio.nope();
        toast("Пустая колба");
        shake(index);
        return;
      }
      if (isDone(state.tubes[index])) {
        window.ZHAudio.tap();
        toast("Уже собрана");
        return;
      }
      state.selected = index;
      window.ZHAudio.tap();
      paintAll();
      return;
    }
    if (state.selected === index) {
      state.selected = null;
      paintAll();
      return;
    }
    if (!canPour(state.selected, index)) {
      window.ZHAudio.nope();
      toast(blockReason(state.selected, index));
      shake(index);
      return;
    }
    doPour(state.selected, index);
  }

  function undo() {
    if (state.busy || state.picking || !state.undo.length) return;
    state.tubes = state.undo.pop();
    state.moves = Math.max(0, state.moves - 1);
    state.selected = null;
    const duration = reduceMotion ? 40 : 260;
    board.style.setProperty("--pour", `${duration}ms`);
    window.ZHAudio.pour(1, duration);
    paintAll();
    updateHud();
  }

  function restart() {
    if (state.busy || state.picking || !state.puzzle) return;
    state.tubes = state.puzzle.map((tube) => tube.slice());
    state.undo = [];
    state.moves = 0;
    state.selected = null;
    updateHud();
    renderBoard(true);
  }

  function openModal(index, isNew, sharp) {
    state.noteIndex = index;
    state.noteIsNew = isNew;
    modalKicker.textContent = `кусочек ${index + 1} из 9`;
    modalPiece.classList.toggle("sharp", Boolean(sharp));
    modalPiece.style.backgroundPosition = piecePosition(index);
    modalText.textContent = ZH.notes[index] || "";
    modalNext.textContent = !isNew ? "Закрыть" : openedCount() >= 9 ? "Смотреть целиком" : "Дальше";
    modal.classList.remove("hidden");
    modalNext.focus();
  }

  function closeModal() {
    modal.classList.add("hidden");
  }

  function onCell(index) {
    if (state.opened.includes(index)) {
      if (state.busy) return;
      openModal(index, false);
      return;
    }
    if (!state.picking) return;
    showPuzzle(index);
  }

  function winLevel() {
    const revealed = state.target;
    if (revealed == null || state.opened.includes(revealed)) return;
    state.opened.push(revealed);
    state.target = null;
    state.picking = false;
    state.busy = true;
    state.selected = null;
    save();
    paintAll();
    renderMosaic(revealed);
    updateHud();
    openModal(revealed, true);
    window.ZHAudio.reveal();
  }

  function showFinale() {
    closeModal();
    photoGrid.classList.add("hidden");
    finaleText.textContent = ZH.finale;
    finalePhoto.src = ZH.photo;
    finale.classList.remove("hidden");
    playArea.hidden = true;
    renderMosaic();
    updateHud();
    launchConfetti();
  }

  let fireworksTimer = 0;
  let fireworksDeadline = 0;
  let fireworksReveal = 0;
  let fireworksLayer = null;

  function revealPiecesAfterSalute() {
    if (finale.classList.contains("hidden")) return;
    if (!confirmBox.classList.contains("hidden")) return;
    if (!photoGrid.classList.contains("hidden")) return;
    openPhotoGrid();
  }

  function stopFireworks() {
    window.clearInterval(fireworksTimer);
    window.clearTimeout(fireworksDeadline);
    window.clearTimeout(fireworksReveal);
    fireworksTimer = 0;
    fireworksDeadline = 0;
    fireworksReveal = 0;
    document.removeEventListener("pointerdown", stopFireworks, true);
    window.ZHAudio.stopFireworks();
    if (!fireworksLayer) return;
    const layer = fireworksLayer;
    fireworksLayer = null;
    window.setTimeout(() => layer.remove(), 1300);
  }

  function addBit(layer, className) {
    const bit = document.createElement("i");
    if (className) bit.className = className;
    bit.addEventListener("animationend", () => bit.remove(), { once: true });
    layer.appendChild(bit);
    return bit;
  }

  function addSalvo(layer) {
    const colors = ["#ef2b3a", "#ff6fae", "#ffd84a", "#67c23a", "#fff6ea", "#7eb6ff", "#ff8a1e"];
    const light = window.matchMedia("(max-width: 720px), (pointer: coarse)").matches;
    const waves = light ? 2 : 3;
    const sparks = light ? 8 : 18;
    const falls = light ? 6 : 16;
    for (let wave = 0; wave < waves; wave += 1) {
      const x = 8 + Math.random() * 84;
      const y = 6 + Math.random() * 52;
      const delay = wave * 0.1;
      for (let i = 0; i < sparks; i += 1) {
        const bit = addBit(layer, "fw");
        const angle = (Math.PI * 2 * i) / sparks;
        const dist = 70 + Math.random() * 90;
        bit.style.left = `${x}%`;
        bit.style.top = `${y}%`;
        bit.style.background = colors[(i + wave) % colors.length];
        bit.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
        bit.style.setProperty("--dy", `${Math.sin(angle) * dist}px`);
        bit.style.animationDelay = `${delay}s`;
        bit.style.animationDuration = `${1.15 + Math.random() * 0.4}s`;
      }
    }
    for (let i = 0; i < falls; i += 1) {
      const bit = addBit(layer);
      bit.style.left = `${Math.random() * 100}%`;
      bit.style.background = colors[i % colors.length];
      bit.style.animationDuration = `${2.2 + Math.random() * 1.2}s`;
      bit.style.animationDelay = `${Math.random() * 0.25}s`;
    }
  }

  function launchConfetti() {
    stopFireworks();
    if (reduceMotion) {
      window.ZHAudio.fireworks();
      fireworksReveal = window.setTimeout(revealPiecesAfterSalute, 900);
      return;
    }
    const layer = document.createElement("div");
    layer.className = "confetti";
    fireworksLayer = layer;
    document.body.appendChild(layer);
    const shoot = () => {
      if (!fireworksLayer) return;
      addSalvo(fireworksLayer);
      window.ZHAudio.fireworks();
    };
    shoot();
    fireworksTimer = window.setInterval(shoot, 1600);
    fireworksDeadline = window.setTimeout(() => {
      stopFireworks();
      fireworksReveal = window.setTimeout(revealPiecesAfterSalute, 700);
    }, 10000);
    document.addEventListener("pointerdown", stopFireworks, true);
  }

  function openPhotoGrid() {
    stopFireworks();
    if (photoParts.childElementCount !== 9) {
      for (let index = 0; index < 9; index += 1) {
        const part = document.createElement("button");
        part.type = "button";
        part.className = "photo-part";
        part.style.backgroundPosition = piecePosition(index);
        part.setAttribute("aria-label", `Кусочек ${index + 1}, прочитать пожелание`);
        part.addEventListener("click", () => {
          window.ZHAudio.pop();
          openModal(index, false, true);
        });
        photoParts.appendChild(part);
      }
    }
    photoGrid.classList.remove("hidden");
    photoClose.focus();
  }

  function resetProgress() {
    confirmBox.classList.remove("hidden");
    confirmNo.focus();
  }

  function closeConfirm() {
    confirmBox.classList.add("hidden");
  }

  function applyReset() {
    closeConfirm();
    state.opened = [];
    state.target = null;
    state.picking = false;
    state.busy = false;
    save();
    stopFireworks();
    closeModal();
    photoGrid.classList.add("hidden");
    finale.classList.add("hidden");
    playBtn.textContent = "Играть";
    start.classList.remove("hidden");
    loadLevel(0);
  }

  function fitPhoto() {
    const image = new Image();
    image.onload = () => {
      const ratio = `${image.naturalWidth} / ${image.naturalHeight}`;
      document.documentElement.style.setProperty("--photo-ratio", ratio);
      document.documentElement.style.setProperty("--photo-w", String(image.naturalWidth));
      document.documentElement.style.setProperty("--photo-h", String(image.naturalHeight));
      const cols = 102;
      const rows = Math.max(1, Math.round(cols * image.naturalHeight / image.naturalWidth));
      const small = document.createElement("canvas");
      small.width = cols;
      small.height = rows;
      const smallCtx = small.getContext("2d", { alpha: false });
      smallCtx.imageSmoothingEnabled = true;
      smallCtx.imageSmoothingQuality = "high";
      smallCtx.drawImage(image, 0, 0, cols, rows);
      const big = document.createElement("canvas");
      big.width = image.naturalWidth;
      big.height = image.naturalHeight;
      const bigCtx = big.getContext("2d", { alpha: false });
      bigCtx.imageSmoothingEnabled = false;
      bigCtx.drawImage(small, 0, 0, big.width, big.height);
      document.documentElement.style.setProperty("--photo-soft", `url("${big.toDataURL("image/jpeg", 0.82)}")`);
    };
    image.src = ZH.photo;
    finalePhoto.src = ZH.photo;
  }

  muteBtn.addEventListener("click", () => {
    window.ZHAudio.unlock();
    state.muted = !state.muted;
    save();
    renderMute();
  });

  undoBtn.addEventListener("click", () => {
    window.ZHAudio.unlock();
    undo();
  });

  restartBtn.addEventListener("click", () => {
    window.ZHAudio.unlock();
    restart();
  });

  resetBtn.addEventListener("click", resetProgress);
  confirmYes.addEventListener("click", applyReset);
  confirmNo.addEventListener("click", closeConfirm);
  confirmBox.addEventListener("click", (event) => {
    if (event.target === confirmBox) closeConfirm();
  });

  finaleOpen.addEventListener("click", openPhotoGrid);
  finaleRestart.addEventListener("click", resetProgress);
  photoClose.addEventListener("click", () => {
    photoGrid.classList.add("hidden");
  });

  playBtn.addEventListener("click", () => {
    window.ZHAudio.unlock();
    start.classList.add("hidden");
    if (openedCount() >= 9) showFinale();
  });

  modalNext.addEventListener("click", () => {
    const isNew = state.noteIsNew;
    closeModal();
    if (!isNew) {
      state.busy = false;
      updateHud();
      return;
    }
    if (openedCount() >= 9) {
      showFinale();
      return;
    }
    loadLevel(openedCount());
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!confirmBox.classList.contains("hidden")) {
      closeConfirm();
      return;
    }
    if (!modal.classList.contains("hidden") && !state.noteIsNew) {
      closeModal();
      state.busy = false;
      updateHud();
      return;
    }
    if (!photoGrid.classList.contains("hidden")) photoGrid.classList.add("hidden");
  });

  const GATE_KEY = "zhizha-zhuzha-gate-2";
  const PASS_HASH = "196adfbb4ae40a99cb825fbf251f692962a52be9080c9095e08b046cc444ede0";
  const gate = document.getElementById("gate");
  const gateForm = document.getElementById("gate-form");
  const gateInput = document.getElementById("gate-input");
  const gateMsg = document.getElementById("gate-msg");

  function boot() {
    const photoUrl = new URL(ZH.photo, window.location.href).href;
    document.documentElement.style.setProperty("--photo", `url("${photoUrl}")`);
    load();
    renderMute();
    fitPhoto();
    if (openedCount() >= 9) {
      playArea.hidden = true;
      levelLabel.textContent = "9 / 9";
      playBtn.textContent = "Открыть открытку";
      renderMosaic();
    } else {
      if (openedCount() > 0) playBtn.textContent = "Продолжить";
      loadLevel(openedCount());
    }
  }

  async function passwordHash(value) {
    const bytes = new TextEncoder().encode(value.trim().toLowerCase());
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  gateForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const digest = await passwordHash(gateInput.value);
    if (digest !== PASS_HASH) {
      gateMsg.textContent = "Неверный пароль";
      gateInput.focus();
      return;
    }
    localStorage.setItem(GATE_KEY, "1");
    gate.classList.add("hidden");
    boot();
  });

  if (localStorage.getItem(GATE_KEY) === "1") {
    gate.classList.add("hidden");
    boot();
  } else {
    gateInput.focus();
  }
})();
