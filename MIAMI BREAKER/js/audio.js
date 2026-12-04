/**
 * MIAMI BREAKER — Motor de Audio Hotline Miami + Reproductores Locales
 * - Efectos de sonido arcade (Web Audio API)
 * - Playlist normal (carpeta "musica") para Fácil / Normal / Difícil
 * - Playlist exclusiva (carpeta "modo imposible") solo para Modo Imposible
 * - Efecto distante ("a lo lejos") al perder (Game Over)
 */
(function (global) {
  "use strict";

  const MUTE_STORAGE_KEY = "miami_breaker_muted";
  const AUDIO_EXT_REGEX = /\.(mp3|wav|ogg|m4a|flac|aac|webm|opus)$/i;

  const DEFAULT_PLAYLISTS = {
    normal: [
      "Baby Hotline - Jack Stauber's Micropop.m4a",
      "drain you - Fried By Fluoride.m4a",
      "edgy - luvwillow (1).m4a",
      "edgy - luvwillow (2).m4a",
      "edgy - luvwillow.m4a",
      "Nope your too late i already died - wifiskeleton, i wanna be a jack-o-lantern.m4a",
      "Roller Mobster - RudolVe.m4a",
      "so bitter - spedup - Stxlkin.m4a",
      "The Love I Lost - Fried By Fluoride.m4a",
      "Turbo Killer - Carpenter Brut.m4a"
    ],
    impossible: [
      "Roller Mobster - RudolVe.m4a",
      "Turbo Killer - Carpenter Brut.m4a"
    ]
  };

  const FOLDER_PATHS = {
    normal: "musica",
    impossible: "modo imposible"
  };

  class HotlineAudio {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.outputNode = null;
      this.noiseBuffer = null;
      this.muted = this.loadMuteState();

      // Dos listas estrictamente separadas: "normal" (musica) y "impossible" (modo imposible)
      this.playlists = {
        normal: [],
        impossible: []
      };
      this.activeMode = "normal";
      this.currentTrackIndex = -1;
      this.currentTrackCorsSafe = false;

      this.bgmAudio = new global.Audio();
      this.bgmAudio.preload = "auto";
      this.bgmVolume = 0.45;
      this.distantVolume = 0.10;
      this.distantMode = false;
      this.bgmAudio.volume = this.muted ? 0 : this.bgmVolume;
      this.bgmAudio.muted = this.muted;
      this.onTrackChange = null;
      this.onPlaylistsLoaded = null;

      // Nodos Web Audio para el efecto distante / apagado ("a lo lejos")
      this.bgmSourceNode = null;
      this.bgmHighpass = null;
      this.bgmLowpass = null;
      this.bgmDryGain = null;
      this.bgmEchoDelay = null;
      this.bgmEchoFeedback = null;
      this.bgmEchoFilter = null;
      this.bgmWetGain = null;
      this.bgmMasterGain = null;

      this.bgmAudio.addEventListener("ended", () => {
        this.playRandomTrack(this.activeMode);
      });

      this.bgmAudio.addEventListener("error", () => {
        const list = this.playlists[this.activeMode];
        if (!list || list.length === 0 || this.currentTrackIndex < 0) return;
        list.splice(this.currentTrackIndex, 1);
        this.currentTrackIndex = -1;
        if (list.length > 0) {
          this.playRandomTrack(this.activeMode);
        } else {
          this.notifyTrackLabel(this.getMissingLabel(this.activeMode));
        }
      });

      this.seedManifestTracks();
    }

    loadMuteState() {
      try {
        return global.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
      } catch (_err) {
        return false;
      }
    }

    saveMuteState() {
      try {
        global.localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? "1" : "0");
      } catch (_err) {
        // Ignorar si localStorage no está disponible
      }
    }

    ensureContext() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {});
        }
        this.ensureBgmAudioGraph();
        return true;
      }

      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return false;

      this.ctx = new AudioCtx();
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      compressor.ratio.setValueAtTime(6, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : 0.75, this.ctx.currentTime);

      compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.outputNode = compressor;

      this.noiseBuffer = this.createNoiseBuffer(1.0);
      this.ensureBgmAudioGraph();
      return true;
    }

    /**
     * Conecta bgmAudio a un grafo Web Audio (pasa-altos + pasa-bajos + eco distante)
     * solo cuando la fuente es CORS-safe (blob: o http/https) para evitar silencios en file://.
     */
    ensureBgmAudioGraph() {
      if (!this.ctx || this.bgmSourceNode || !this.currentTrackCorsSafe) {
        return Boolean(this.bgmSourceNode);
      }

      try {
        const source = this.ctx.createMediaElementSource(this.bgmAudio);

        const highpass = this.ctx.createBiquadFilter();
        highpass.type = "highpass";
        highpass.frequency.setValueAtTime(20, this.ctx.currentTime);

        const lowpass = this.ctx.createBiquadFilter();
        lowpass.type = "lowpass";
        lowpass.frequency.setValueAtTime(20000, this.ctx.currentTime);
        lowpass.Q.setValueAtTime(0.7, this.ctx.currentTime);

        const dryGain = this.ctx.createGain();
        dryGain.gain.setValueAtTime(1.0, this.ctx.currentTime);

        const echoDelay = this.ctx.createDelay(0.5);
        echoDelay.delayTime.setValueAtTime(0.115, this.ctx.currentTime);

        const echoFeedback = this.ctx.createGain();
        echoFeedback.gain.setValueAtTime(0.28, this.ctx.currentTime);

        const echoFilter = this.ctx.createBiquadFilter();
        echoFilter.type = "lowpass";
        echoFilter.frequency.setValueAtTime(620, this.ctx.currentTime);

        const wetGain = this.ctx.createGain();
        wetGain.gain.setValueAtTime(0, this.ctx.currentTime);

        const bgmMaster = this.ctx.createGain();
        bgmMaster.gain.setValueAtTime(this.muted ? 0 : 1.0, this.ctx.currentTime);

        source.connect(highpass);
        highpass.connect(lowpass);

        // Rama directa
        lowpass.connect(dryGain);
        dryGain.connect(bgmMaster);

        // Rama de ambiente distante ("a lo lejos")
        lowpass.connect(echoDelay);
        echoDelay.connect(echoFeedback);
        echoFeedback.connect(echoDelay);
        echoDelay.connect(echoFilter);
        echoFilter.connect(wetGain);
        wetGain.connect(bgmMaster);

        bgmMaster.connect(this.ctx.destination);

        this.bgmSourceNode = source;
        this.bgmHighpass = highpass;
        this.bgmLowpass = lowpass;
        this.bgmDryGain = dryGain;
        this.bgmEchoDelay = echoDelay;
        this.bgmEchoFeedback = echoFeedback;
        this.bgmEchoFilter = echoFilter;
        this.bgmWetGain = wetGain;
        this.bgmMasterGain = bgmMaster;

        this.applyBgmSoundProfile(true);
        return true;
      } catch (_err) {
        return false;
      }
    }

    unlock() {
      this.ensureContext();
    }

    createNoiseBuffer(durationSeconds) {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * durationSeconds);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    isMuted() {
      return this.muted;
    }

    toggleMute() {
      this.muted = !this.muted;
      this.saveMuteState();
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.setValueAtTime(this.muted ? 0 : 0.75, this.ctx.currentTime);
      }
      if (this.ctx && this.bgmMasterGain) {
        this.bgmMasterGain.gain.setValueAtTime(this.muted ? 0 : 1.0, this.ctx.currentTime);
      }
      this.bgmAudio.muted = this.muted;
      this.applyBgmSoundProfile(true);
      return this.muted;
    }

    canPlay() {
      return !this.muted && this.ensureContext();
    }

    /**
     * Activa o desactiva el efecto de música baja y lejana al perder (Game Over).
     */
    setDistantEffect(enabled, immediate) {
      this.distantMode = Boolean(enabled);
      this.applyBgmSoundProfile(Boolean(immediate));
    }

    applyBgmSoundProfile(immediate) {
      const targetVol = this.muted
        ? 0
        : (this.bgmSourceNode
            ? this.bgmVolume
            : (this.distantMode ? this.distantVolume : this.bgmVolume));

      this.bgmAudio.muted = this.muted;
      this.bgmAudio.volume = targetVol;

      if (!this.ctx || !this.bgmSourceNode) return;

      const now = this.ctx.currentTime;
      const timeConst = immediate ? 0.015 : 0.16;

      const hpFreq = this.distantMode ? 240 : 20;
      const lpFreq = this.distantMode ? 430 : 20000;
      const lpQ = this.distantMode ? 1.15 : 0.7;
      const dryVal = this.distantMode ? 0.22 : 1.0;
      const wetVal = this.distantMode ? 0.18 : 0.0;

      this.bgmHighpass.frequency.cancelScheduledValues(now);
      this.bgmLowpass.frequency.cancelScheduledValues(now);
      this.bgmLowpass.Q.cancelScheduledValues(now);
      this.bgmDryGain.gain.cancelScheduledValues(now);
      this.bgmWetGain.gain.cancelScheduledValues(now);

      if (immediate) {
        this.bgmHighpass.frequency.setValueAtTime(hpFreq, now);
        this.bgmLowpass.frequency.setValueAtTime(lpFreq, now);
        this.bgmLowpass.Q.setValueAtTime(lpQ, now);
        this.bgmDryGain.gain.setValueAtTime(dryVal, now);
        this.bgmWetGain.gain.setValueAtTime(wetVal, now);
      } else {
        this.bgmHighpass.frequency.setTargetAtTime(hpFreq, now, timeConst);
        this.bgmLowpass.frequency.setTargetAtTime(lpFreq, now, timeConst);
        this.bgmLowpass.Q.setTargetAtTime(lpQ, now, timeConst);
        this.bgmDryGain.gain.setTargetAtTime(dryVal, now, timeConst);
        this.bgmWetGain.gain.setTargetAtTime(wetVal, now, timeConst);
      }
    }

    // =========================================================================
    // Reproductor de música local por modo (carpeta musica vs modo imposible)
    // =========================================================================

    normalizeMode(mode) {
      return mode === "impossible" ? "impossible" : "normal";
    }

    getMissingLabel(mode) {
      const target = this.normalizeMode(mode || this.activeMode);
      return target === "impossible"
        ? 'CARGA CARPETA "modo imposible"'
        : 'CARGA CARPETA "musica"';
    }

    notifyTrackLabel(label) {
      if (typeof this.onTrackChange === "function") {
        this.onTrackChange(label);
      }
    }

    hasTracks(mode) {
      const target = this.normalizeMode(mode || this.activeMode);
      return this.playlists[target].length > 0;
    }

    isTrackCorsSafe(track) {
      return Boolean(track && (track.isObjectUrl || global.location.protocol !== "file:"));
    }

    buildRelativeTrack(folderPath, fileEntry) {
      const cleanName = String(fileEntry || "").replace(/^\.?\//, "");
      const fileName = cleanName.split("/").pop();
      const basePath = cleanName.includes("/") ? cleanName.slice(0, cleanName.lastIndexOf("/")) : folderPath;
      return {
        name: fileName.replace(/\.[^/.]+$/, ""),
        url: `${encodeURI(basePath)}/${encodeURIComponent(fileName)}`,
        isObjectUrl: false
      };
    }

    seedManifestTracks() {
      const external = global.MiamiBreakerMusicManifest || {};
      const modes = ["normal", "impossible"];
      for (let m = 0; m < modes.length; m += 1) {
        const mode = modes[m];
        const fromDefault = Array.isArray(DEFAULT_PLAYLISTS[mode]) ? DEFAULT_PLAYLISTS[mode] : [];
        const fromExternal = Array.isArray(external[mode]) ? external[mode] : [];
        const combined = fromDefault.concat(fromExternal).filter((f) => AUDIO_EXT_REGEX.test(f));
        if (combined.length > 0) {
          this.playlists[mode] = combined.map((item) =>
            this.buildRelativeTrack(FOLDER_PATHS[mode], item)
          );
        }
      }
    }

    /**
     * Intenta descubrir automáticamente archivos de "musica/" y "modo imposible/"
     * cuando el juego se ejecuta sobre un servidor local (http/https).
     */
    async autoLoadLocalFolders() {
      if (global.location.protocol === "file:" || typeof global.fetch !== "function") {
        return { normal: this.playlists.normal.length, impossible: this.playlists.impossible.length };
      }

      const modes = ["normal", "impossible"];
      for (let i = 0; i < modes.length; i += 1) {
        const mode = modes[i];
        if (this.playlists[mode].length > 0) continue;

        const folder = FOLDER_PATHS[mode];
        let discovered = await this.fetchJsonManifest(`${folder}/playlist.json`, folder);
        if (discovered.length === 0) {
          discovered = await this.fetchDirectoryAudioListing(`${folder}/`, folder);
        }

        if (discovered.length > 0) {
          this.playlists[mode] = discovered;
        }
      }

      if (typeof this.onPlaylistsLoaded === "function") {
        this.onPlaylistsLoaded({
          normal: this.playlists.normal.length,
          impossible: this.playlists.impossible.length
        });
      }

      if (this.hasTracks(this.activeMode) && !this.bgmAudio.src) {
        this.notifyTrackLabel(
          `${this.activeMode === "impossible" ? "IMPOSIBLE" : "MÚSICA"} LISTA (${this.playlists[this.activeMode].length})`
        );
      }

      return { normal: this.playlists.normal.length, impossible: this.playlists.impossible.length };
    }

    async fetchJsonManifest(manifestUrl, folderPath) {
      try {
        const res = await global.fetch(encodeURI(manifestUrl));
        if (!res.ok) return [];
        const data = await res.json();
        const items = Array.isArray(data) ? data : (Array.isArray(data.tracks) ? data.tracks : []);
        return items
          .filter((name) => typeof name === "string" && AUDIO_EXT_REGEX.test(name))
          .map((name) => this.buildRelativeTrack(folderPath, name));
      } catch (_err) {
        return [];
      }
    }

    async fetchDirectoryAudioListing(dirUrl, folderPath) {
      try {
        const res = await global.fetch(encodeURI(dirUrl));
        if (!res.ok) return [];
        const contentType = res.headers.get("content-type") || "";
        if (!contentType.includes("text/html")) return [];

        const html = await res.text();
        const doc = new global.DOMParser().parseFromString(html, "text/html");
        const anchors = Array.from(doc.querySelectorAll("a[href]"));
        const seen = new Set();
        const tracks = [];

        for (let i = 0; i < anchors.length; i += 1) {
          const rawHref = anchors[i].getAttribute("href") || "";
          const cleanHref = rawHref.split("?")[0].split("#")[0];
          if (!AUDIO_EXT_REGEX.test(cleanHref)) continue;

          let decoded = cleanHref;
          try {
            decoded = decodeURIComponent(cleanHref);
          } catch (_e) {
            // Usar sin decodificar si hay caracteres inválidos
          }

          const baseName = decoded.split("/").filter(Boolean).pop();
          if (!baseName || seen.has(baseName)) continue;
          seen.add(baseName);

          tracks.push({
            name: baseName.replace(/\.[^/.]+$/, ""),
            url: encodeURI(`${folderPath}/${baseName}`),
            isObjectUrl: false
          });
        }
        return tracks;
      } catch (_err) {
        return [];
      }
    }

    setMusicMode(mode, shouldAutoPlay = true) {
      const target = this.normalizeMode(mode);
      if (this.activeMode === target) {
        if (this.playlists[target].length === 0) {
          this.notifyTrackLabel(this.getMissingLabel(target));
        } else if (shouldAutoPlay && (!this.bgmAudio.src || this.bgmAudio.paused)) {
          this.resumeBackgroundMusic();
        } else if (!shouldAutoPlay && !this.bgmAudio.src) {
          this.notifyTrackLabel(
            `${target === "impossible" ? "IMPOSIBLE" : "MÚSICA"} LISTA (${this.playlists[target].length})`
          );
        }
        return;
      }

      this.activeMode = target;
      this.currentTrackIndex = -1;
      this.bgmAudio.pause();
      this.bgmAudio.removeAttribute("src");
      this.bgmAudio.load();

      if (this.playlists[target].length > 0) {
        if (shouldAutoPlay) {
          this.playRandomTrack(target);
        } else {
          this.notifyTrackLabel(
            `${target === "impossible" ? "IMPOSIBLE" : "MÚSICA"} LISTA (${this.playlists[target].length})`
          );
        }
      } else {
        this.notifyTrackLabel(this.getMissingLabel(target));
      }
    }

    clearPlaylist(mode) {
      const target = this.normalizeMode(mode);
      const list = this.playlists[target];
      for (let i = 0; i < list.length; i += 1) {
        if (list[i].isObjectUrl) {
          global.URL.revokeObjectURL(list[i].url);
        }
      }
      this.playlists[target] = [];
      if (this.activeMode === target) {
        this.bgmAudio.pause();
        this.bgmAudio.removeAttribute("src");
        this.bgmAudio.load();
        this.currentTrackIndex = -1;
      }
    }

    isValidAudioFile(file) {
      return Boolean(file && (file.type.startsWith("audio/") || AUDIO_EXT_REGEX.test(file.name)));
    }

    toObjectTrack(file) {
      return {
        name: file.name.replace(/\.[^/.]+$/, ""),
        url: global.URL.createObjectURL(file),
        isObjectUrl: true
      };
    }

    setTracksFromFiles(fileList, mode) {
      const target = this.normalizeMode(mode || this.activeMode);
      const validFiles = Array.from(fileList || []).filter((f) => this.isValidAudioFile(f));

      if (validFiles.length === 0) {
        return 0;
      }

      this.clearPlaylist(target);
      this.playlists[target] = validFiles.map((file) => this.toObjectTrack(file));

      if (this.activeMode === target) {
        this.playRandomTrack(target);
      }
      return this.playlists[target].length;
    }

    /**
     * Clasifica archivos cargados desde carpetas ("musica" vs "modo imposible")
     * para asegurar que las pistas de modo imposible jamás suenen en otros modos.
     */
    setTracksFromDirectory(fileList, fallbackMode) {
      const validFiles = Array.from(fileList || []).filter((f) => this.isValidAudioFile(f));
      if (validFiles.length === 0) {
        return { normal: 0, impossible: 0 };
      }

      const normalFiles = [];
      const impossibleFiles = [];
      const fallbackFiles = [];

      for (let i = 0; i < validFiles.length; i += 1) {
        const file = validFiles[i];
        const rel = String(file.webkitRelativePath || "").replace(/\\/g, "/").toLowerCase();

        if (/(^|\/)modo imposible\//.test(rel)) {
          impossibleFiles.push(file);
        } else if (/(^|\/)musica\//.test(rel)) {
          normalFiles.push(file);
        } else {
          fallbackFiles.push(file);
        }
      }

      if (normalFiles.length > 0) {
        this.clearPlaylist("normal");
        this.playlists.normal = normalFiles.map((f) => this.toObjectTrack(f));
      }

      if (impossibleFiles.length > 0) {
        this.clearPlaylist("impossible");
        this.playlists.impossible = impossibleFiles.map((f) => this.toObjectTrack(f));
      }

      // Si el usuario eligió una carpeta con otro nombre, solo carga en el modo actual
      let assignedFallback = { normal: 0, impossible: 0 };
      if (normalFiles.length === 0 && impossibleFiles.length === 0 && fallbackFiles.length > 0) {
        const target = this.normalizeMode(fallbackMode || this.activeMode);
        this.clearPlaylist(target);
        this.playlists[target] = fallbackFiles.map((f) => this.toObjectTrack(f));
        assignedFallback[target] = fallbackFiles.length;
      }

      if (this.hasTracks(this.activeMode)) {
        this.playRandomTrack(this.activeMode);
      } else {
        this.notifyTrackLabel(this.getMissingLabel(this.activeMode));
      }

      return {
        normal: normalFiles.length || assignedFallback.normal,
        impossible: impossibleFiles.length || assignedFallback.impossible
      };
    }

    playRandomTrack(mode) {
      const target = this.normalizeMode(mode || this.activeMode);
      // Bloquear reproducción cruzada entre modos
      if (target !== this.activeMode) return null;

      const list = this.playlists[target];
      if (list.length === 0) return null;

      let nextIndex = Math.floor(Math.random() * list.length);
      if (list.length > 1 && nextIndex === this.currentTrackIndex) {
        nextIndex = (nextIndex + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
      }

      this.currentTrackIndex = nextIndex;
      const track = list[nextIndex];
      this.currentTrackCorsSafe = this.isTrackCorsSafe(track);

      this.bgmAudio.src = track.url;
      this.ensureBgmAudioGraph();
      this.applyBgmSoundProfile(true);
      this.bgmAudio.play().catch(() => {});

      const prefix = target === "impossible" ? "[IMPOSIBLE] " : "";
      this.notifyTrackLabel(`${prefix}${track.name}`);
      return track.name;
    }

    pauseBackgroundMusic() {
      if (!this.bgmAudio.paused) {
        this.bgmAudio.pause();
      }
    }

    resumeBackgroundMusic() {
      const list = this.playlists[this.activeMode];
      if (list.length === 0) {
        this.pauseBackgroundMusic();
        this.notifyTrackLabel(this.getMissingLabel(this.activeMode));
        return;
      }
      this.ensureBgmAudioGraph();
      this.applyBgmSoundProfile(false);
      if (this.bgmAudio.src && this.bgmAudio.paused) {
        this.bgmAudio.play().catch(() => {});
      } else if (!this.bgmAudio.src) {
        this.playRandomTrack(this.activeMode);
      }
    }

    // =========================================================================
    // Efectos de sonido estilo Hotline Miami (Web Audio API)
    // =========================================================================

    playNoiseBurst(options) {
      if (!this.canPlay()) return;
      const now = this.ctx.currentTime;
      const duration = options.duration || 0.15;

      const source = this.ctx.createBufferSource();
      source.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = options.filterType || "lowpass";
      filter.frequency.setValueAtTime(options.startFreq || 1200, now);
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, options.endFreq || 100),
        now + duration
      );
      if (options.q) {
        filter.Q.setValueAtTime(options.q, now);
      }

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(options.volume || 0.3, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.outputNode);

      source.start(now);
      source.stop(now + duration);
    }

    playTone(options) {
      if (!this.canPlay()) return;
      const now = this.ctx.currentTime + (options.delay || 0);
      const duration = options.duration || 0.12;

      const osc = this.ctx.createOscillator();
      osc.type = options.type || "sawtooth";
      osc.frequency.setValueAtTime(options.startFreq || 220, now);
      if (options.endFreq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, options.endFreq), now + duration);
      }

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(options.cutoffStart || 2800, now);
      if (options.cutoffEnd) {
        filter.frequency.exponentialRampToValueAtTime(
          Math.max(60, options.cutoffEnd),
          now + duration
        );
      }

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(options.volume || 0.2, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.outputNode);

      osc.start(now);
      osc.stop(now + duration + 0.01);
    }

    playStart() {
      this.playNoiseBurst({
        duration: 0.08,
        filterType: "bandpass",
        startFreq: 1800,
        endFreq: 500,
        volume: 0.25
      });
      this.playTone({ type: "sawtooth", startFreq: 110, endFreq: 220, duration: 0.18, volume: 0.22 });
      this.playTone({
        type: "sawtooth",
        startFreq: 330,
        endFreq: 440,
        duration: 0.22,
        delay: 0.06,
        volume: 0.18
      });
    }

    playLaunch() {
      this.playTone({
        type: "sawtooth",
        startFreq: 240,
        endFreq: 680,
        duration: 0.14,
        cutoffStart: 3200,
        cutoffEnd: 900,
        volume: 0.2
      });
    }

    playWallHit() {
      this.playTone({
        type: "triangle",
        startFreq: 190,
        endFreq: 85,
        duration: 0.06,
        cutoffStart: 1200,
        volume: 0.16
      });
    }

    playPaddleHit() {
      this.playTone({
        type: "sawtooth",
        startFreq: 310,
        endFreq: 520,
        duration: 0.09,
        cutoffStart: 2400,
        cutoffEnd: 700,
        volume: 0.2
      });
    }

    playBrickBreak(combo) {
      const pitchBoost = Math.min(1.6, 1 + (combo - 1) * 0.06);
      this.playNoiseBurst({
        duration: 0.09,
        filterType: "bandpass",
        startFreq: 1600 * pitchBoost,
        endFreq: 280,
        q: 1.4,
        volume: 0.28
      });
      this.playTone({
        type: "square",
        startFreq: 280 * pitchBoost,
        endFreq: 95,
        duration: 0.09,
        cutoffStart: 2200,
        cutoffEnd: 350,
        volume: 0.18
      });
    }

    playArmoredHit() {
      this.playTone({
        type: "square",
        startFreq: 680,
        endFreq: 460,
        duration: 0.08,
        cutoffStart: 3000,
        volume: 0.17
      });
      this.playTone({
        type: "triangle",
        startFreq: 1020,
        endFreq: 820,
        duration: 0.07,
        volume: 0.14
      });
    }

    playExplosion() {
      this.playNoiseBurst({
        duration: 0.38,
        filterType: "lowpass",
        startFreq: 950,
        endFreq: 65,
        volume: 0.48
      });
      this.playTone({
        type: "sine",
        startFreq: 140,
        endFreq: 28,
        duration: 0.34,
        cutoffStart: 800,
        cutoffEnd: 90,
        volume: 0.42
      });
    }

    playComboMilestone() {
      const notes = [440, 523.25, 659.25, 880];
      for (let i = 0; i < notes.length; i += 1) {
        this.playTone({
          type: "sawtooth",
          startFreq: notes[i],
          duration: 0.11,
          delay: i * 0.045,
          cutoffStart: 3000,
          cutoffEnd: 900,
          volume: 0.13
        });
      }
    }

    playLifeLost() {
      this.playNoiseBurst({
        duration: 0.26,
        filterType: "bandpass",
        startFreq: 900,
        endFreq: 110,
        volume: 0.32
      });
      this.playTone({
        type: "sawtooth",
        startFreq: 320,
        endFreq: 52,
        duration: 0.36,
        cutoffStart: 1800,
        cutoffEnd: 140,
        volume: 0.28
      });
    }

    playLevelClear() {
      const chord = [220, 277.18, 329.63, 440];
      for (let i = 0; i < chord.length; i += 1) {
        this.playTone({
          type: "sawtooth",
          startFreq: chord[i],
          duration: 0.26,
          delay: i * 0.06,
          cutoffStart: 3200,
          cutoffEnd: 1100,
          volume: 0.15
        });
      }
    }

    playGameOver() {
      const notes = [329.63, 261.63, 220, 146.83];
      for (let i = 0; i < notes.length; i += 1) {
        this.playTone({
          type: "sawtooth",
          startFreq: notes[i],
          endFreq: notes[i] * 0.92,
          duration: 0.22,
          delay: i * 0.11,
          cutoffStart: 1500,
          cutoffEnd: 220,
          volume: 0.2
        });
      }
    }
  }

  global.MiamiBreaker = Object.assign(global.MiamiBreaker || {}, {
    HotlineAudio
  });
})(window);
