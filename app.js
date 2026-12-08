// --- 1. RIOT DATA DRAGON PORTRAIT HELPER ---
const DDRAGON_VERSION = "16.10.1";
const DDRAGON_ID_MAP = {
  "Aurelion Sol": "AurelionSol",
  "Bel'Veth": "Belveth",
  "Cho'Gath": "Chogath",
  "Dr. Mundo": "DrMundo",
  "Jarvan IV": "JarvanIV",
  "K'Sante": "KSante",
  "Kai'Sa": "Kaisa",
  "Kha'Zix": "Khazix",
  "Kog'Maw": "KogMaw",
  "LeBlanc": "Leblanc",
  "Lee Sin": "LeeSin",
  "Master Yi": "MasterYi",
  "Miss Fortune": "MissFortune",
  "Nunu & Willump": "Nunu",
  "Rek'Sai": "RekSai",
  "Renata Glasc": "Renata",
  "Tahm Kench": "TahmKench",
  "Twisted Fate": "TwistedFate",
  "Vel'Koz": "Velkoz",
  "Wukong": "MonkeyKing",
  "Xin Zhao": "XinZhao"
};

function getChampIcon(name) {
  const cleanId = DDRAGON_ID_MAP[name] || name.replace(/[^a-zA-Z]/g, "");
  return `https://ddragon.leagueoflegends.com/cdn/${DDRAGON_VERSION}/img/champion/${cleanId}.png`;
}

// --- 2. HEXTECH SOUND SYNTHESIZER (NO AUDIO FILES NEEDED) ---
let soundEnabled = true;
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playTone(freq, type = "sine", duration = 0.15, delay = 0) {
  if (!soundEnabled) return;
  if (audioCtx.state === "suspended") audioCtx.resume();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime + delay);
  gain.gain.setValueAtTime(0.08, audioCtx.currentTime + delay);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + delay + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(audioCtx.currentTime + delay);
  osc.stop(audioCtx.currentTime + delay + duration);
}

// --- 3. GAME STATE & MODES ---
// --- 3. GAME STATE, DAILY LOCK & MODES ---
let currentMode = "daily"; // "daily" | "endless"
let fogOfWar = false;
let targetChamp = null;
let guessedNames = [];
let gameOver = false;
let selectedIndex = -1;

// Load Stats
let stats = JSON.parse(localStorage.getItem("nexusStats")) || { wins: 0, streak: 0 };
document.getElementById("wins-count").textContent = stats.wins;
document.getElementById("streak-count").textContent = stats.streak;

function getDayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getDailyStorageKey(dayKey = getDayKey()) {
  return `nexusDaily_${dayKey}`;
}
function isDailyCompletedToday() {
  const saved = JSON.parse(localStorage.getItem(getDailyStorageKey()));
  return Boolean(saved && saved.completed);
}
let dailyTimerInterval = null;

function getTimeUntilMidnight() {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const diff = Math.max(0, midnight - now);

  const hrs = String(Math.floor(diff / 3600000)).padStart(2, "0");
  const mins = String(Math.floor((diff % 3600000) / 60000)).padStart(2, "0");
  const secs = String(Math.floor((diff % 60000) / 1000)).padStart(2, "0");
  return { formatted: `${hrs}:${mins}:${secs}`, diff };
}

function updateDailyButtonUI() {
  const dailyBtn = document.getElementById("mode-daily");
  const calIcon = document.getElementById("daily-calendar-icon");
  const lockIcon = document.getElementById("daily-lock-icon");
  const label = document.getElementById("daily-btn-label");
  const timerEl = document.getElementById("daily-timer");

  if (isDailyCompletedToday()) {
    dailyBtn.classList.add("locked");
    calIcon.classList.add("hidden");
    lockIcon.classList.remove("hidden");
    label.textContent = "Daily Locked";
    timerEl.classList.remove("hidden");

    const tick = () => {
      const { formatted, diff } = getTimeUntilMidnight();
      timerEl.textContent = formatted;
      if (diff === 0) {
        clearInterval(dailyTimerInterval);
        dailyTimerInterval = null;
        updateDailyButtonUI();
        if (currentMode === "daily") startNewGame("daily");
      }
    };

    tick();
    if (!dailyTimerInterval) {
      dailyTimerInterval = setInterval(tick, 1000);
    }
  } else {
    dailyBtn.classList.remove("locked");
    calIcon.classList.remove("hidden");
    lockIcon.classList.add("hidden");
    label.textContent = "Daily Puzzle";
    timerEl.classList.add("hidden");
    if (dailyTimerInterval) {
      clearInterval(dailyTimerInterval);
      dailyTimerInterval = null;
    }
  }
}
function lockDailyBoard(savedDaily) {
  gameOver = true;
  input.value = "";
  input.disabled = true;
  input.placeholder = "Daily completed! Come back tomorrow or play Endless...";
  suggestions.innerHTML = "";
  document.getElementById("give-up-btn").disabled = true;
  updateDailyButtonUI();
  openResultModal(savedDaily.won, { isAlreadyCompletedToday: true });
}

function getDailyChampion(dayKey = getDayKey()) {
  let hash = 0;
  for (let i = 0; i < dayKey.length; i++) {
    hash = dayKey.charCodeAt(i) + ((hash << 5) - hash);
  }
  return champions[Math.abs(hash) % champions.length];
}

function resetBoardUI() {
  guessedNames = [];
  gameOver = false;
  document.getElementById("guesses-container").innerHTML = "";
  document.getElementById("guess-counter").textContent = "Guesses: 0";
  document.getElementById("hint-display").classList.add("hidden");
  document.getElementById("result-modal").classList.add("hidden");
  input.value = "";
  input.disabled = false;
  input.placeholder = "Search 173 champions...";
  suggestions.innerHTML = "";
  document.getElementById("give-up-btn").disabled = false;

  const itemBtn = document.getElementById("hint-items-btn");
  const regBtn = document.getElementById("hint-region-btn");
  itemBtn.disabled = true;
  itemBtn.textContent = "🔒 Core Items (3 Guesses)";
  regBtn.disabled = true;
  regBtn.textContent = "🔒 Region Clue (5 Guesses)";
}

function startNewGame(mode = currentMode) {
  currentMode = mode;
  resetBoardUI();

  if (mode === "daily") {
    const dayKey = getDayKey();
    targetChamp = getDailyChampion(dayKey);
    const savedDaily = JSON.parse(localStorage.getItem(getDailyStorageKey(dayKey)));

    if (savedDaily) {
      const savedGuesses = savedDaily.guesses || [];
      savedGuesses.forEach(name => {
        const champObj = champions.find(c => c.name === name);
        if (champObj) renderGuessRow(champObj, { silent: true });
      });

      if (savedDaily.completed) {
        lockDailyBoard(savedDaily);
      }
    }
  } else {
    targetChamp = champions[Math.floor(Math.random() * champions.length)];
  }
}

function getDailyChampion() {
  const today = new Date().toDateString();
  let hash = 0;
  for (let i = 0; i < today.length; i++) {
    hash = today.charCodeAt(i) + ((hash << 5) - hash);
  }
  return champions[Math.abs(hash) % champions.length];
}

function startNewGame(mode = currentMode) {
  currentMode = mode;
  guessedNames = [];
  gameOver = false;
  document.getElementById("guesses-container").innerHTML = "";
  document.getElementById("guess-counter").textContent = "Guesses: 0";
  document.getElementById("hint-display").classList.add("hidden");
  document.getElementById("result-modal").classList.add("hidden");
  document.getElementById("champ-input").disabled = false;

  const itemBtn = document.getElementById("hint-items-btn");
  const regBtn = document.getElementById("hint-region-btn");
  itemBtn.disabled = true;
  itemBtn.textContent = "🔒 Core Items (3 Guesses)";
  regBtn.disabled = true;
  regBtn.textContent = "🔒 Region Clue (5 Guesses)";

  targetChamp = mode === "daily"
    ? getDailyChampion()
    : champions[Math.floor(Math.random() * champions.length)];
}

// --- 4. AUTOCOMPLETE & KEYBOARD NAVIGATION ---
const input = document.getElementById("champ-input");
const suggestions = document.getElementById("suggestions");

input.addEventListener("input", () => {
  const val = input.value.trim().toLowerCase();
  suggestions.innerHTML = "";
  selectedIndex = -1;
  if (!val || gameOver) return;

  const matches = champions
    .filter(c => !guessedNames.includes(c.name) && c.name.toLowerCase().includes(val))
    .slice(0, 8);

  matches.forEach((champ) => {
    const li = document.createElement("li");
    li.innerHTML = `<img src="${getChampIcon(champ.name)}" onerror="this.src='https://ddragon.leagueoflegends.com/cdn/16.10.1/img/profileicon/29.png'"> <span>${champ.name}</span>`;
    li.onclick = () => submitGuess(champ);
    suggestions.appendChild(li);
  });
});

input.addEventListener("keydown", (e) => {
  const items = suggestions.querySelectorAll("li");
  if (!items.length) return;

  if (e.key === "ArrowDown") {
    e.preventDefault();
    selectedIndex = (selectedIndex + 1) % items.length;
    updateHighlight(items);
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    selectedIndex = (selectedIndex - 1 + items.length) % items.length;
    updateHighlight(items);
  } else if (e.key === "Enter") {
    e.preventDefault();
    const targetItem = selectedIndex >= 0 ? items[selectedIndex] : items[0];
    if (targetItem) targetItem.click();
  }
});

function updateHighlight(items) {
  items.forEach((item, idx) => item.classList.toggle("highlighted", idx === selectedIndex));
}

// --- 5. GUESS COMPARISON LOGIC ---
function compareArrays(guessArr, targetArr) {
  const isExact = guessArr.length === targetArr.length && guessArr.every(v => targetArr.includes(v));
  if (isExact) return "correct";
  return guessArr.some(v => targetArr.includes(v)) ? "partial" : "wrong";
}

function submitGuess(guess) {
  if (gameOver || guessedNames.includes(guess.name)) return;
  if (currentMode === "daily" && isDailyCompletedToday()) return;

  input.value = "";
  suggestions.innerHTML = "";
  renderGuessRow(guess, { silent: false });

  if (currentMode === "daily") {
    const dayKey = getDayKey();
    const existing = JSON.parse(localStorage.getItem(getDailyStorageKey(dayKey))) || {};
    localStorage.setItem(getDailyStorageKey(dayKey), JSON.stringify({
      ...existing,
      targetName: targetChamp.name,
      guesses: guessedNames,
      completed: Boolean(existing.completed)
    }));
  }

  if (guess.name === targetChamp.name) {
    endGame(true);
  }
}

function renderGuessRow(guess, { silent = false } = {}) {
  guessedNames.push(guess.name);
  const count = guessedNames.length;
  document.getElementById("guess-counter").textContent = `Guesses: ${count}`;

  if (count >= 3) {
    const btn = document.getElementById("hint-items-btn");
    btn.disabled = false;
    btn.textContent = "💡 Reveal Core Build";
    btn.onclick = () => showHint(`⚔️ Core Build: <strong>${targetChamp.coreItems.join(" • ")}</strong>`);
  }
  if (count >= 5) {
    const btn = document.getElementById("hint-region-btn");
    btn.disabled = false;
    btn.textContent = "🗺️ Reveal Region Lore";
    btn.onclick = () => showHint(`🌍 Hails from: <strong>${targetChamp.regions.join(" & ")}</strong> (${targetChamp.species.join("/")})`);
  }

  const row = document.createElement("div");
  row.className = "guess-row";

  const yearArrow = guess.releaseYear === targetChamp.releaseYear ? "" : (guess.releaseYear < targetChamp.releaseYear ? " ▲" : " ▼");

  const cells = [
    { text: guess.name, status: guess.name === targetChamp.name ? "correct" : "wrong", isChamp: true },
    { text: guess.gender, status: guess.gender === targetChamp.gender ? "correct" : "wrong" },
    { text: guess.positions.join(", "), status: compareArrays(guess.positions, targetChamp.positions) },
    { text: guess.species.join(", "), status: compareArrays(guess.species, targetChamp.species) },
    { text: guess.resource, status: guess.resource === targetChamp.resource ? "correct" : "wrong" },
    { text: guess.range, status: guess.range === targetChamp.range ? "correct" : "wrong" },
    { text: guess.regions.join(", "), status: compareArrays(guess.regions, targetChamp.regions) },
    { text: `${guess.releaseYear}${yearArrow}`, status: guess.releaseYear === targetChamp.releaseYear ? "correct" : "wrong" }
  ];

  if (fogOfWar) {
    const exactMatches = cells.slice(1).filter(c => c.status === "correct").length;
    const partialMatches = cells.slice(1).filter(c => c.status === "partial").length;
    const banner = document.createElement("div");
    banner.className = "fog-banner";
    banner.textContent = `🌫️ FOG REPORT: ${exactMatches} Exact Matches • ${partialMatches} Partial Matches`;
    row.appendChild(banner);
  }

  cells.forEach((cell, index) => {
    const div = document.createElement("div");
    if (!silent) {
      playTone(260 + index * 35, "triangle", 0.12, index * 0.08);
    }

    if (cell.isChamp) {
      div.className = "tile champ-tile";
      div.innerHTML = `<img src="${getChampIcon(cell.text)}" onerror="this.src='https://ddragon.leagueoflegends.com/cdn/16.10.1/img/profileicon/29.png'"><span>${cell.text}</span>`;
    } else {
      div.className = `tile ${fogOfWar ? "fog" : cell.status}`;
      div.textContent = cell.text;
    }
    div.style.animationDelay = silent ? "0s" : `${index * 0.08}s`;
    row.appendChild(div);
  });

  document.getElementById("guesses-container").prepend(row);
}

function showHint(html) {
  const box = document.getElementById("hint-display");
  box.innerHTML = html;
  box.classList.remove("hidden");
  playTone(520, "sine", 0.25);
}

// --- 6. VICTORY / SURRENDER & CONFETTI ---
function openResultModal(won, { isAlreadyCompletedToday = false } = {}) {
  document.getElementById("modal-status").textContent = won ? "VICTORY" : "DEFEAT";
  document.getElementById("modal-status").style.color = won ? "#0ac8b9" : "#e74c3c";
  document.getElementById("modal-champ-img").src = getChampIcon(targetChamp.name);
  document.getElementById("modal-champ-name").textContent = targetChamp.name;
  document.getElementById("modal-summary").textContent = isAlreadyCompletedToday
    ? `Already completed today's puzzle (${won ? `solved in ${guessedNames.length}` : "defeated"}). Come back tomorrow or play Endless!`
    : (won
      ? `Decoded in ${guessedNames.length} ${guessedNames.length === 1 ? "guess" : "guesses"}!`
      : `The champion was ${targetChamp.name}.`);
  document.getElementById("result-modal").classList.remove("hidden");
}

function endGame(won) {
  if (gameOver) return;
  gameOver = true;
  input.disabled = true;

  let alreadyRecordedToday = false;
  if (currentMode === "daily") {
    const dayKey = getDayKey();
    const key = getDailyStorageKey(dayKey);
    const saved = JSON.parse(localStorage.getItem(key)) || {};
    alreadyRecordedToday = Boolean(saved.completed);

    localStorage.setItem(key, JSON.stringify({
      targetName: targetChamp.name,
      guesses: guessedNames,
      completed: true,
      won
    }));
  }

  if (!alreadyRecordedToday) {
    if (won) {
      stats.wins++;
      stats.streak++;
      playTone(523.25, "triangle", 0.2, 0.1);
      playTone(659.25, "triangle", 0.2, 0.25);
      playTone(783.99, "triangle", 0.4, 0.4);
      launchConfetti();
    } else {
      stats.streak = 0;
    }

    localStorage.setItem("nexusStats", JSON.stringify(stats));
    updateDailyButtonUI();
    document.getElementById("wins-count").textContent = stats.wins;
    document.getElementById("streak-count").textContent = stats.streak;
  }

  setTimeout(() => {
    openResultModal(won, { isAlreadyCompletedToday: false });
  }, 850);
}

function launchConfetti() {
  const canvas = document.getElementById("confetti-canvas");
  const ctx = canvas.getContext("2d");
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const pieces = Array.from({ length: 90 }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height - canvas.height,
    r: Math.random() * 6 + 4,
    c: Math.random() > 0.5 ? "#c89b3c" : "#0ac8b9",
    vy: Math.random() * 3 + 2
  }));

  let frame = 0;
  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    pieces.forEach(p => {
      p.y += p.vy;
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x, p.y, p.r, p.r);
    });
    if (++frame < 140) requestAnimationFrame(draw);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  draw();
}

// --- 7. BUTTON EVENT LISTENERS ---
document.getElementById("mode-daily").onclick = (e) => {
  document.querySelectorAll(".mode-btn:not(.fog-btn)").forEach(b => b.classList.remove("active"));
  e.target.classList.add("active");
  startNewGame("daily");
};

document.getElementById("mode-endless").onclick = (e) => {
  document.querySelectorAll(".mode-btn:not(.fog-btn)").forEach(b => b.classList.remove("active"));
  e.target.classList.add("active");
  startNewGame("endless");
};

document.getElementById("mode-fog").onclick = (e) => {
  fogOfWar = !fogOfWar;
  e.target.classList.toggle("active", fogOfWar);
  e.target.textContent = `🌫️ Fog of War: ${fogOfWar ? "ON" : "OFF"}`;
};

document.getElementById("sound-toggle").onclick = (e) => {
  soundEnabled = !soundEnabled;
  e.target.textContent = soundEnabled ? "🔊" : "🔇";
};

document.getElementById("give-up-btn").onclick = () => {
  if (gameOver) return;
  if (currentMode === "daily" && isDailyCompletedToday()) return;
  endGame(false);
};

document.getElementById("play-again-btn").onclick = () => {
  document.querySelectorAll(".mode-btn:not(.fog-btn)").forEach(b => b.classList.remove("active"));
  document.getElementById("mode-endless").classList.add("active");
  startNewGame("endless");
};

document.getElementById("share-btn").onclick = () => {
  const text = `Khezoo's  (${currentMode.toUpperCase()})\nDecoded ${targetChamp.name} in ${guessedNames.length} guesses! 🔥 Streak: ${stats.streak}`;
  navigator.clipboard.writeText(text);
  document.getElementById("share-btn").textContent = "✅ Copied!";
  setTimeout(() => document.getElementById("share-btn").textContent = "📋 Share Result", 2000);
};
document.addEventListener("click", (e) => {
  const searchBox = document.getElementById("search-box");
  if (searchBox && !searchBox.contains(e.target)) {
    suggestions.innerHTML = "";
  }
});
updateDailyButtonUI();
// Boot Game
startNewGame("daily");