const audio = document.getElementById("audioPlayer");
const fileInput = document.getElementById("fileInput");
const playlistEl = document.getElementById("playlist");
const trackCountEl = document.getElementById("trackCount");
const nowPlayingEl = document.getElementById("nowPlaying");
const timeDisplayEl = document.getElementById("timeDisplay");
const durationDisplayEl = document.getElementById("durationDisplay");
const seekBar = document.getElementById("seekBar");
const volumeBar = document.getElementById("volumeBar");
const volumeValue = document.getElementById("volumeValue");
const playStateEl = document.getElementById("playState");
const playBtn = document.getElementById("playBtn");
const libraryStatusEl = document.getElementById("libraryStatus");

let tracks = [];
let currentIndex = -1;
let objectUrl = null;
let isSeeking = false;

const DB_NAME = "vmusic-library";
const STORE_NAME = "tracks";

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id", autoIncrement: true });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function databaseAction(mode, action) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const store = tx.objectStore(STORE_NAME);
    const request = action(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

const getAllTracks = () => databaseAction("readonly", store => store.getAll());
const addTrackToDB = track => databaseAction("readwrite", store => store.add(track));
const deleteTrackFromDB = id => databaseAction("readwrite", store => store.delete(id));
const clearTracksFromDB = () => databaseAction("readwrite", store => store.clear());

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function safeName(fileName) {
  return fileName.replace(/\.[^/.]+$/, "");
}

function releaseObjectUrl() {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = null;
}

function renderPlaylist() {
  playlistEl.innerHTML = "";
  trackCountEl.textContent = `(${tracks.length})`;

  if (!tracks.length) {
    const empty = document.createElement("li");
    empty.className = "empty-state";
    empty.textContent = "Тук ще се появят добавените от теб песни.";
    playlistEl.appendChild(empty);
    return;
  }

  tracks.forEach((track, index) => {
    const row = document.createElement("li");
    row.className = `track-row${index === currentIndex ? " active" : ""}`;
    row.title = track.name;

    const name = document.createElement("span");
    name.className = "track-name";
    const number = document.createElement("span");
    number.className = "track-index";
    number.textContent = String(index + 1).padStart(2, "0");
    name.append(number, document.createTextNode(track.name));

    const duration = document.createElement("span");
    duration.className = "track-duration";
    duration.textContent = formatTime(track.duration);

    const remove = document.createElement("button");
    remove.className = "remove-track";
    remove.type = "button";
    remove.textContent = "✖";
    remove.title = "Премахни песента";
    remove.setAttribute("aria-label", `Премахни ${track.name}`);
    remove.addEventListener("click", event => {
      event.stopPropagation();
      removeTrack(index);
    });

    row.append(name, duration, remove);
    row.addEventListener("click", () => playTrack(index));
    playlistEl.appendChild(row);
  });
}

async function loadLibrary() {
  try {
    tracks = await getAllTracks();
    renderPlaylist();
    libraryStatusEl.textContent = tracks.length
      ? `Запазени песни: ${tracks.length}`
      : "Библиотеката е готова";
  } catch (error) {
    console.error(error);
    libraryStatusEl.textContent = "Грешка при зареждане на библиотеката";
  }
}

async function addFiles(files) {
  const audioFiles = [...files].filter(file => file.type.startsWith("audio/"));
  if (!audioFiles.length) {
    libraryStatusEl.textContent = "Не са избрани аудио файлове";
    return;
  }

  libraryStatusEl.textContent = "Добавяне на песни…";
  for (const file of audioFiles) {
    const track = {
      name: safeName(file.name),
      fileName: file.name,
      type: file.type,
      blob: file,
      duration: 0,
      addedAt: Date.now()
    };
    try {
      const id = await addTrackToDB(track);
      track.id = id;
      tracks.push(track);
    } catch (error) {
      console.error(error);
      libraryStatusEl.textContent = "Някои файлове не можаха да бъдат запазени";
    }
  }

  renderPlaylist();
  libraryStatusEl.textContent = `Добавени песни: ${audioFiles.length}`;
  if (currentIndex === -1 && tracks.length) {
    nowPlayingEl.textContent = "V-MUSIC — ИЗБЕРИ ПЕСЕН";
  }
}

async function playTrack(index) {
  if (index < 0 || index >= tracks.length) return;
  currentIndex = index;
  const track = tracks[index];
  releaseObjectUrl();
  objectUrl = URL.createObjectURL(track.blob);
  audio.src = objectUrl;
  nowPlayingEl.textContent = track.name;
  playStateEl.textContent = "▶ PLAYING";
  renderPlaylist();

  try {
    await audio.play();
    document.body.classList.add("is-playing");
    playBtn.textContent = "⏸️";
    playBtn.title = "Пауза";
    playBtn.setAttribute("aria-label", "Пауза");
  } catch (error) {
    console.error(error);
    playStateEl.textContent = "▶ READY";
    libraryStatusEl.textContent = "Браузърът не успя да пусне този файл";
  }
}

function togglePlay() {
  if (!tracks.length) {
    libraryStatusEl.textContent = "Първо добави музика към плейлиста";
    return;
  }
  if (currentIndex === -1) {
    playTrack(0);
  } else if (audio.paused) {
    audio.play().then(() => {
      playStateEl.textContent = "▶ PLAYING";
      document.body.classList.add("is-playing");
      playBtn.textContent = "⏸️";
      playBtn.title = "Пауза";
      playBtn.setAttribute("aria-label", "Пауза");
    }).catch(console.error);
  } else {
    audio.pause();
  }
}

function stopPlayback() {
  audio.pause();
  audio.currentTime = 0;
  playStateEl.textContent = "■ STOPPED";
  document.body.classList.remove("is-playing");
  playBtn.textContent = "▶️";
  playBtn.title = "Пусни";
  playBtn.setAttribute("aria-label", "Пусни");
  timeDisplayEl.textContent = "00:00";
  seekBar.value = 0;
}

function nextTrack() {
  if (!tracks.length) return;
  playTrack((currentIndex + 1) % tracks.length);
}

function previousTrack() {
  if (!tracks.length) return;
  if (audio.currentTime > 3) {
    audio.currentTime = 0;
    return;
  }
  playTrack(currentIndex <= 0 ? tracks.length - 1 : currentIndex - 1);
}

async function removeTrack(index) {
  const removed = tracks[index];
  if (!removed) return;

  if (index === currentIndex) {
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    releaseObjectUrl();
    currentIndex = -1;
    nowPlayingEl.textContent = "V-MUSIC — READY TO PLAY";
    playStateEl.textContent = "▶ READY";
    document.body.classList.remove("is-playing");
    playBtn.textContent = "▶️";
  } else if (index < currentIndex) {
    currentIndex -= 1;
  }

  tracks.splice(index, 1);
  await deleteTrackFromDB(removed.id);
  renderPlaylist();
  libraryStatusEl.textContent = `Премахната песен: ${removed.name}`;
}

fileInput.addEventListener("change", async event => {
  await addFiles(event.target.files);
  fileInput.value = "";
});

playBtn.addEventListener("click", togglePlay);
document.getElementById("stopBtn").addEventListener("click", stopPlayback);
document.getElementById("nextBtn").addEventListener("click", nextTrack);
document.getElementById("prevBtn").addEventListener("click", previousTrack);

document.getElementById("clearBtn").addEventListener("click", async () => {
  if (!tracks.length) return;
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
  releaseObjectUrl();
  await clearTracksFromDB();
  tracks = [];
  currentIndex = -1;
  nowPlayingEl.textContent = "V-MUSIC — READY TO PLAY";
  playStateEl.textContent = "▶ READY";
  timeDisplayEl.textContent = "00:00";
  durationDisplayEl.textContent = "00:00";
  seekBar.value = 0;
  playBtn.textContent = "▶️";
  document.body.classList.remove("is-playing");
  renderPlaylist();
  libraryStatusEl.textContent = "Плейлистът е изчистен";
});

volumeBar.addEventListener("input", () => {
  audio.volume = Number(volumeBar.value) / 100;
  volumeValue.textContent = `${volumeBar.value}%`;
  localStorage.setItem("vmusic-volume", volumeBar.value);
});

const savedVolume = localStorage.getItem("vmusic-volume");
if (savedVolume !== null) volumeBar.value = savedVolume;
audio.volume = Number(volumeBar.value) / 100;
volumeValue.textContent = `${volumeBar.value}%`;

audio.addEventListener("play", () => {
  document.body.classList.add("is-playing");
  playStateEl.textContent = "▶ PLAYING";
  playBtn.textContent = "⏸️";
  playBtn.title = "Пауза";
  playBtn.setAttribute("aria-label", "Пауза");
});

audio.addEventListener("pause", () => {
  document.body.classList.remove("is-playing");
  if (audio.ended) return;
  if (audio.currentTime > 0) playStateEl.textContent = "Ⅱ PAUSED";
  playBtn.textContent = "▶️";
  playBtn.title = "Пусни";
  playBtn.setAttribute("aria-label", "Пусни");
});

audio.addEventListener("loadedmetadata", async () => {
  durationDisplayEl.textContent = formatTime(audio.duration);
  if (currentIndex >= 0 && Number.isFinite(audio.duration)) {
    tracks[currentIndex].duration = audio.duration;
    try {
      await databaseAction("readwrite", store => store.put(tracks[currentIndex]));
    } catch (error) { console.error(error); }
    renderPlaylist();
  }
});

audio.addEventListener("timeupdate", () => {
  timeDisplayEl.textContent = formatTime(audio.currentTime);
  if (!isSeeking && Number.isFinite(audio.duration) && audio.duration > 0) {
    seekBar.value = Math.round((audio.currentTime / audio.duration) * 1000);
  }
});

seekBar.addEventListener("input", () => { isSeeking = true; });
seekBar.addEventListener("change", () => {
  if (Number.isFinite(audio.duration) && audio.duration > 0) {
    audio.currentTime = (Number(seekBar.value) / 1000) * audio.duration;
  }
  isSeeking = false;
});

audio.addEventListener("ended", nextTrack);
window.addEventListener("beforeunload", releaseObjectUrl);

loadLibrary();


// Theme switch: remember the user's choice between visits.
const themeToggle = document.getElementById("themeToggle");

function applyTheme(theme) {
  document.body.dataset.theme = theme;
  const isDark = theme === "dark";
  themeToggle.textContent = isDark ? "☀️" : "🌙";
  themeToggle.title = isDark ? "Включи светла тема" : "Включи тъмна тема";
  themeToggle.setAttribute("aria-label", themeToggle.title);
  localStorage.setItem("vmusic-theme", theme);
}

const savedTheme = localStorage.getItem("vmusic-theme") || "light";
applyTheme(savedTheme);

themeToggle.addEventListener("click", () => {
  applyTheme(document.body.dataset.theme === "dark" ? "light" : "dark");
});
