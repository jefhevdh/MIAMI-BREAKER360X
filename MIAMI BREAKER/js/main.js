/**
 * MIAMI BREAKER — Bucle principal, dificultades, multiball y Modo Imposible x5
 */
(function (global) {
  "use strict";

  const {
    PALETTE,
    Paddle,
    Ball,
    PowerUp,
    resolveBallBrickCollision,
    EffectsManager,
    getDifficultyConfig,
    getImpossibleWaveHp,
    createLevelFromMap,
    createTopEndlessRow,
    HotlineAudio
  } = global.MiamiBreaker;

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const ui = {
    gameShell: document.getElementById("game-shell"),
    score: document.getElementById("hud-score"),
    high: document.getElementById("hud-high"),
    combo: document.getElementById("hud-combo"),
    level: document.getElementById("hud-level"),
    lives: document.getElementById("hud-lives"),
    trackNow: document.getElementById("track-now"),
    overlay: document.getElementById("game-overlay"),
    kicker: document.getElementById("overlay-kicker"),
    title: document.getElementById("overlay-title"),
    subtitle: document.getElementById("overlay-subtitle"),
    difficultySelector: document.getElementById("difficulty-selector"),
    diffButtons: Array.from(document.querySelectorAll(".diff-btn")),
    btnPrimary: document.getElementById("btn-primary"),
    btnPause: document.getElementById("btn-pause"),
    btnSound: document.getElementById("btn-sound"),
    btnLoadFolders: document.getElementById("btn-load-folders"),
    btnShuffleMusic: document.getElementById("btn-shuffle-music"),
    musicFolderInput: document.getElementById("music-folder-input"),
    musicInput: document.getElementById("music-file-input"),
    btnLeft: document.getElementById("btn-left"),
    btnRight: document.getElementById("btn-right"),
    btnLaunch: document.getElementById("btn-launch")
  };

  const BOARD_WIDTH = canvas.width;
  const BOARD_HEIGHT = canvas.height;
  const HIGH_SCORE_KEY = "miami_breaker_highscore";
  const DIFFICULTY_KEY = "miami_breaker_difficulty";
  const MAX_BALLS = 8;

  const audio = new HotlineAudio();
  audio.onTrackChange = (trackName) => {
    ui.trackNow.textContent = `♪ ${trackName}`;
  };
  audio.onPlaylistsLoaded = () => {
    updateDifficultyUI();
    const mode = getAudioModeForDifficulty();
    if (game.state !== "paused" && audio.hasTracks(mode)) {
      audio.setDistantEffect(game.state === "gameover", true);
      audio.resumeBackgroundMusic();
    }
  };

  function loadStoredValue(key, fallback) {
    try {
      const value = global.localStorage.getItem(key);
      return value !== null ? value : fallback;
    } catch (_err) {
      return fallback;
    }
  }

  function saveStoredValue(key, value) {
    try {
      global.localStorage.setItem(key, String(value));
    } catch (_err) {
      // Ignorar si localStorage no está disponible
    }
  }

  const savedHigh = Number(loadStoredValue(HIGH_SCORE_KEY, "0"));

  const game = {
    state: "menu", // menu | playing | paused | gameover
    difficulty: loadStoredValue(DIFFICULTY_KEY, "normal"),
    score: 0,
    highScore: Number.isFinite(savedHigh) && savedHigh > 0 ? savedHigh : 0,
    combo: 1,
    lives: 3,
    level: 1,
    isInfinite: false,
    isImpossible: false,
    infiniteMeta: null,
    bricksSincePowerUp: 0,
    shakeTime: 0,
    shakeIntensity: 0,
    hitStopTimer: 0,
    lastWallSfx: 0,
    lastBrickSfx: 0,
    gridOffset: 0,
    clock: 0,
    lastTimestamp: 0,
    paddle: new Paddle(BOARD_WIDTH, BOARD_HEIGHT),
    balls: [],
    powerUps: [],
    effects: new EffectsManager(BOARD_WIDTH, BOARD_HEIGHT),
    bricks: []
  };

  const input = {
    left: false,
    right: false
  };

  function getAudioModeForDifficulty() {
    return game.difficulty === "impossible" ? "impossible" : "normal";
  }

  function padNumber(value, digits) {
    return String(value).padStart(digits, "0");
  }

  function syncHighScore() {
    if (game.score > game.highScore) {
      game.highScore = game.score;
      saveStoredValue(HIGH_SCORE_KEY, game.highScore);
    }
  }

  function updateSoundButton() {
    const muted = audio.isMuted();
    ui.btnSound.textContent = muted ? "AUDIO: OFF" : "AUDIO: ON";
    ui.btnSound.classList.toggle("neon-btn--muted", muted);
  }

  function updateDifficultyUI() {
    const diff = getDifficultyConfig(game.difficulty);
    const mode = getAudioModeForDifficulty();
    ui.diffButtons.forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.difficulty === diff.key);
    });
    ui.btnShuffleMusic.textContent = audio.hasTracks(mode)
      ? "REPRODUCCIÓN ALEATORIA DE MÚSICA ▶▶"
      : "REPRODUCCIÓN ALEATORIA DE MÚSICA";
    if (game.state === "menu") {
      ui.subtitle.textContent = `${diff.label}: ${diff.description}. Pulsa START para jugar.`;
    }
  }

  function updateHud() {
    syncHighScore();
    ui.score.textContent = padNumber(game.score, 5);
    ui.high.textContent = padNumber(game.highScore, 5);
    ui.combo.textContent = `x${game.combo}`;
    if (game.isImpossible) {
      ui.level.textContent = "∞";
    } else if (game.isInfinite) {
      ui.level.textContent = "10∞";
    } else {
      ui.level.textContent = padNumber(game.level, 2);
    }
    ui.lives.textContent = game.lives > 0 ? "♥".repeat(game.lives) : "—";
    ui.btnPause.textContent = game.state === "paused" ? "SEGUIR" : "PAUSA";
    updateSoundButton();
    updateDifficultyUI();
  }

  function showOverlay(kicker, title, subtitle, buttonLabel, showDifficulties) {
    ui.kicker.textContent = kicker;
    ui.title.textContent = title;
    ui.subtitle.textContent = subtitle;
    ui.btnPrimary.textContent = buttonLabel;
    ui.difficultySelector.classList.toggle("is-hidden", !showDifficulties);
    ui.overlay.classList.add("is-visible");
  }

  function hideOverlay() {
    ui.overlay.classList.remove("is-visible");
  }

  function triggerShake(intensity, duration) {
    game.shakeIntensity = Math.max(game.shakeIntensity, intensity);
    game.shakeTime = Math.max(game.shakeTime, duration);
  }

  function createStarterBall(ballSpeed, maxBallSpeed) {
    const ball = new Ball(BOARD_WIDTH, BOARD_HEIGHT);
    ball.maxSpeed = maxBallSpeed;
    ball.setBaseSpeed(ballSpeed);
    ball.resetOnPaddle(game.paddle);
    return ball;
  }

  function loadLevel(levelNumber) {
    game.level = levelNumber;
    game.combo = 1;
    game.powerUps = [];

    const levelData = createLevelFromMap(BOARD_WIDTH, levelNumber, game.difficulty);
    game.paddle.width = levelData.paddleWidth;
    game.paddle.speed = levelData.paddleSpeed;
    game.paddle.reset();

    game.isInfinite = levelData.isInfinite;
    game.isImpossible = levelData.isImpossible;
    game.infiniteMeta = levelData.isInfinite
      ? {
          breaksSinceWave: 0,
          waveTimer: 0,
          waveIntervalSeconds: levelData.waveIntervalSeconds,
          waveCount: 0,
          topOffset: levelData.topOffset,
          rowStepY: levelData.rowStepY,
          brickHeight: levelData.brickHeight,
          gap: levelData.gap,
          extraArmorHp: levelData.extraArmorHp,
          ballSpeed: levelData.ballSpeed,
          maxBallSpeed: levelData.maxBallSpeed
        }
      : null;

    game.balls = [createStarterBall(levelData.ballSpeed, levelData.maxBallSpeed)];
    game.bricks = levelData.bricks;

    game.effects.triggerBanner(levelData.name, PALETTE.cyan, 1.35);
    updateHud();
  }

  function startNewGame() {
    const audioMode = getAudioModeForDifficulty();
    audio.unlock();
    audio.setMusicMode(audioMode);
    audio.setDistantEffect(false);
    audio.playStart();
    if (audio.hasTracks(audioMode)) {
      audio.resumeBackgroundMusic();
    }

    game.score = 0;
    game.lives = 3;
    game.bricksSincePowerUp = 0;
    game.shakeTime = 0;
    game.hitStopTimer = 0;
    game.effects.reset();
    loadLevel(1);
    game.state = "playing";
    hideOverlay();

    if (audioMode === "impossible" && !audio.hasTracks("impossible")) {
      game.effects.triggerBanner("CARGA: MODO IMPOSIBLE", PALETTE.yellow, 1.6);
    }

    updateHud();
  }

  function triggerGameOver(customKicker) {
    const diff = getDifficultyConfig(game.difficulty);
    const audioMode = getAudioModeForDifficulty();
    game.state = "gameover";
    // Mantener la música sonando baja y apagada ("a lo lejos") al perder
    audio.setDistantEffect(true);
    if (audio.hasTracks(audioMode)) {
      audio.resumeBackgroundMusic();
    }
    audio.playGameOver();
    syncHighScore();
    showOverlay(
      customKicker || "SEÑAL PERDIDA // GAME OVER",
      "YOU DIED",
      `${diff.label} • Score: ${padNumber(game.score, 5)} • Récord: ${padNumber(game.highScore, 5)}.`,
      "REINTENTAR",
      true
    );
    updateHud();
  }

  function togglePause() {
    if (game.state === "playing") {
      game.state = "paused";
      audio.pauseBackgroundMusic();
      showOverlay(
        "CINTA DETENIDA // PAUSE",
        "PAUSA",
        "Pulsa SEGUIR o ESPACIO para volver al neón.",
        "CONTINUAR",
        false
      );
      updateHud();
    } else if (game.state === "paused") {
      audio.unlock();
      audio.setDistantEffect(false);
      audio.resumeBackgroundMusic();
      game.state = "playing";
      hideOverlay();
      updateHud();
    }
  }

  function handleToggleSound() {
    audio.unlock();
    audio.toggleMute();
    updateSoundButton();
  }

  function openMusicPickerForCurrentMode() {
    if (ui.musicFolderInput && "webkitdirectory" in ui.musicFolderInput) {
      ui.musicFolderInput.click();
    } else {
      ui.musicInput.click();
    }
  }

  function handleShuffleMusicClick() {
    const mode = getAudioModeForDifficulty();
    audio.unlock();
    audio.setMusicMode(mode);

    if (!audio.hasTracks(mode)) {
      openMusicPickerForCurrentMode();
      return;
    }
    const trackName = audio.playRandomTrack(mode);
    if (trackName) {
      game.effects.triggerBanner(`♪ ${trackName.slice(0, 20).toUpperCase()}`, PALETTE.yellow, 1.0);
    }
  }

  function launchBallsIfReady() {
    if (game.state !== "playing") return;
    let launchedAny = false;
    for (let i = 0; i < game.balls.length; i += 1) {
      if (game.balls[i].launch()) {
        launchedAny = true;
        game.effects.spawnExplosion(game.balls[i].x, game.balls[i].y, PALETTE.cyan, 8, 0.6);
      }
    }
    if (launchedAny) {
      audio.playLaunch();
      triggerShake(2.5, 0.08);
    }
  }

  function handlePrimaryAction() {
    if (game.state === "paused") {
      togglePause();
    } else {
      startNewGame();
    }
  }

  function maybeSpawnPowerUp(brick) {
    game.bricksSincePowerUp += 1;
    const dropRate = game.isImpossible ? 0.28 : 0.2;
    const shouldDrop = game.bricksSincePowerUp >= 8 || Math.random() < dropRate;
    if (!shouldDrop) return;

    game.bricksSincePowerUp = 0;
    game.powerUps.push(new PowerUp(brick.centerX, brick.centerY, "multiball"));
  }

  function activateMultiBall() {
    const currentBalls = game.balls.slice();
    const newBalls = [];

    for (let i = 0; i < currentBalls.length; i += 1) {
      if (currentBalls.length + newBalls.length >= MAX_BALLS) break;
      const source = currentBalls[i];
      if (source.stuck) source.launch();
      newBalls.push(source.clone(0.38));
    }

    if (newBalls.length > 0) {
      game.balls = game.balls.concat(newBalls);
    }

    audio.playComboMilestone();
    game.effects.triggerFlash(PALETTE.cyan, 0.18);
    game.effects.spawnExplosion(
      game.paddle.x + game.paddle.width / 2,
      game.paddle.y,
      PALETTE.yellow,
      18,
      1.0
    );
    game.effects.spawnPopup(
      game.paddle.x + game.paddle.width / 2,
      game.paddle.y - 18,
      "MULTIBALL x2!",
      PALETTE.yellow
    );
    triggerShake(4, 0.1);
  }

  /**
   * Empuja las filas hacia abajo y genera una nueva fila arriba en Nivel 10 o Modo Imposible.
   */
  function pushInfiniteWave() {
    if (!game.isInfinite || !game.infiniteMeta) return;
    const meta = game.infiniteMeta;
    meta.breaksSinceWave = 0;
    meta.waveCount += 1;

    const aliveBricks = [];
    for (let i = 0; i < game.bricks.length; i += 1) {
      const b = game.bricks[i];
      if (!b.alive) continue;
      b.shiftDown(meta.rowStepY);
      aliveBricks.push(b);
    }

    const topRow = createTopEndlessRow(
      BOARD_WIDTH,
      meta.waveCount,
      meta.topOffset,
      meta.brickHeight,
      meta.gap,
      meta.extraArmorHp,
      game.isImpossible
    );
    game.bricks = topRow.concat(aliveBricks);

    audio.playTone({
      type: "sawtooth",
      startFreq: 130,
      endFreq: 75,
      duration: 0.16,
      cutoffStart: 900,
      volume: 0.2
    });

    const bannerText = game.isImpossible
      ? `OLEADA x${getImpossibleWaveHp(meta.waveCount)}`
      : `OLEADA #${meta.waveCount}`;
    game.effects.triggerBanner(bannerText, PALETTE.pink, 0.85);
    triggerShake(5, 0.14);

    const dangerY = game.paddle.y - 6;
    const overrun = game.bricks.some((brick) => brick.alive && brick.y + brick.height >= dangerY);
    if (overrun) {
      game.effects.triggerFlash(PALETTE.red, 0.45);
      triggerShake(10, 0.3);
      triggerGameOver("APLASTADO // OVERRUN");
    }
  }

  function registerInfiniteBreak() {
    if (!game.isInfinite || !game.infiniteMeta || game.state !== "playing") return;

    const aliveCount = game.bricks.reduce((acc, b) => (b.alive ? acc + 1 : acc), 0);

    // En Modo Imposible las oleadas suben por temporizador cada 3s (o si se vacía el tablero)
    if (game.isImpossible) {
      if (aliveCount === 0) {
        game.infiniteMeta.waveTimer = 0;
        pushInfiniteWave();
      }
      return;
    }

    game.infiniteMeta.breaksSinceWave += 1;
    if (game.infiniteMeta.breaksSinceWave >= 6 || aliveCount <= 5) {
      pushInfiniteWave();
    }
  }

  function triggerChainExplosion(originBrick) {
    const queue = [originBrick];
    const detonated = new Set([originBrick]);

    audio.playExplosion();
    game.hitStopTimer = Math.max(game.hitStopTimer, 0.032);
    game.effects.triggerFlash(PALETTE.red, 0.25);
    game.effects.triggerBanner("BOOM!", PALETTE.yellow, 0.65);
    triggerShake(9, 0.24);

    while (queue.length > 0) {
      const current = queue.shift();
      game.effects.spawnExplosion(current.centerX, current.centerY, PALETTE.red, 22, 1.35);
      game.effects.spawnExplosion(current.centerX, current.centerY, PALETTE.yellow, 10, 1.0);

      for (let i = 0; i < game.bricks.length; i += 1) {
        const neighbor = game.bricks[i];
        if (!neighbor.alive || detonated.has(neighbor)) continue;

        const isAdjacent =
          Math.abs(neighbor.row - current.row) <= 1 &&
          Math.abs(neighbor.col - current.col) <= 1;

        if (!isAdjacent) continue;

        const result = neighbor.hit();
        if (result.destroyed) {
          const gained = neighbor.points * game.combo;
          game.score += gained;
          game.combo = Math.min(12, game.combo + 1);
          game.effects.spawnPopup(neighbor.centerX, neighbor.centerY, `+${gained}`, PALETTE.yellow);
          maybeSpawnPowerUp(neighbor);

          if (neighbor.type === "explosive") {
            detonated.add(neighbor);
            queue.push(neighbor);
          } else {
            game.effects.spawnExplosion(neighbor.centerX, neighbor.centerY, neighbor.color, 12, 0.9);
          }
        } else if (result.damaged) {
          game.effects.spawnExplosion(neighbor.centerX, neighbor.centerY, neighbor.color, 6, 0.6);
        }
      }
    }
  }

  function handleBrickImpact(brick) {
    const result = brick.hit();

    if (result.destroyed) {
      const gained = brick.points * game.combo;
      game.score += gained;
      game.combo = Math.min(12, game.combo + 1);
      game.effects.addTiltImpulse(0.01);
      game.effects.spawnPopup(
        brick.centerX,
        brick.centerY,
        game.combo >= 3 ? `+${gained} x${game.combo}` : `+${gained}`,
        game.combo >= 4 ? PALETTE.yellow : brick.color
      );
      maybeSpawnPowerUp(brick);

      if (brick.type === "explosive") {
        triggerChainExplosion(brick);
      } else {
        if (game.clock - game.lastBrickSfx > 0.03) {
          audio.playBrickBreak(game.combo);
          game.lastBrickSfx = game.clock;
        }
        game.effects.spawnExplosion(brick.centerX, brick.centerY, brick.color, 16, 1);
        triggerShake(4.5, 0.11);
      }

      if (game.combo > 0 && game.combo % 4 === 0) {
        audio.playComboMilestone();
        game.effects.triggerComboCallout(game.combo);
      }

      registerInfiniteBreak();
    } else if (result.damaged) {
      if (game.clock - game.lastBrickSfx > 0.03) {
        audio.playArmoredHit();
        game.lastBrickSfx = game.clock;
      }
      game.score += 15 * game.combo;
      game.effects.spawnExplosion(brick.centerX, brick.centerY, PALETTE.white, 7, 0.65);
      if (brick.hp <= 12) {
        game.effects.spawnPopup(brick.centerX, brick.centerY, `x${brick.hp}`, PALETTE.cyan);
      }
      triggerShake(2.5, 0.06);
    }

    updateHud();
  }

  /**
   * Actualiza cada pelota usando sub-pasos físicos para evitar túneles a velocidad x5.
   */
  function stepSingleBall(ball, dt) {
    if (ball.stuck) {
      ball.update(dt, game.paddle);
      return "alive";
    }

    const stepDist = Math.hypot(ball.vx * dt, ball.vy * dt);
    const subSteps = Math.max(1, Math.min(24, Math.ceil(stepDist / (ball.radius * 0.6))));
    const subDt = dt / subSteps;

    for (let s = 0; s < subSteps; s += 1) {
      const ballEvent = ball.update(subDt, game.paddle);

      if (ballEvent === "wall") {
        if (game.clock - game.lastWallSfx > 0.04) {
          audio.playWallHit();
          game.lastWallSfx = game.clock;
        }
      } else if (ballEvent === "lost") {
        return "lost";
      }

      if (ball.collideWithPaddle(game.paddle)) {
        game.combo = 1;
        audio.playPaddleHit();
        game.paddle.triggerFlash();
        game.effects.spawnExplosion(ball.x, game.paddle.y, PALETTE.cyan, 8, 0.55);
        triggerShake(2.5, 0.07);
        updateHud();
      }

      for (let b = 0; b < game.bricks.length; b += 1) {
        const brick = game.bricks[b];
        if (resolveBallBrickCollision(ball, brick)) {
          handleBrickImpact(brick);
          if (game.state !== "playing") return "stopped";
          break;
        }
      }
    }

    return "alive";
  }

  function update(dt) {
    game.clock += dt;
    game.gridOffset = (game.gridOffset + 34 * dt) % 40;

    if (game.shakeTime > 0) {
      game.shakeTime = Math.max(0, game.shakeTime - dt);
      if (game.shakeTime === 0) game.shakeIntensity = 0;
    }

    game.effects.update(dt, game.state === "playing");

    if (game.state !== "playing") return;

    if (game.hitStopTimer > 0) {
      game.hitStopTimer = Math.max(0, game.hitStopTimer - dt);
      return;
    }

    const direction = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    game.paddle.update(direction, dt);

    for (let i = 0; i < game.bricks.length; i += 1) {
      game.bricks[i].update(dt);
    }

    // Temporizador cada 3 segundos en Modo Imposible (corre desde que lanzas la pelota)
    const hasActiveBall = game.balls.some((b) => !b.stuck);
    if (game.isImpossible && game.infiniteMeta && hasActiveBall) {
      game.infiniteMeta.waveTimer += dt;
      if (game.infiniteMeta.waveTimer >= game.infiniteMeta.waveIntervalSeconds) {
        game.infiniteMeta.waveTimer -= game.infiniteMeta.waveIntervalSeconds;
        pushInfiniteWave();
        if (game.state !== "playing") return;
      }
    }

    // Actualizar ítems coleccionables (multiball x2)
    for (let i = game.powerUps.length - 1; i >= 0; i -= 1) {
      const item = game.powerUps[i];
      item.update(dt, BOARD_HEIGHT);
      if (item.alive && item.collidesWithPaddle(game.paddle)) {
        item.alive = false;
        activateMultiBall();
      }
      if (!item.alive) {
        game.powerUps.splice(i, 1);
      }
    }

    // Actualizar todas las pelotas activas con sub-stepping
    for (let i = game.balls.length - 1; i >= 0; i -= 1) {
      const ball = game.balls[i];
      const status = stepSingleBall(ball, dt);
      if (status === "stopped") return;
      if (status === "lost") {
        game.effects.spawnExplosion(ball.x, BOARD_HEIGHT - 12, PALETTE.red, 16, 1.0);
        game.balls.splice(i, 1);
      }
    }

    if (game.balls.length === 0) {
      game.lives -= 1;
      game.combo = 1;
      game.powerUps = [];
      game.effects.triggerFlash(PALETTE.red, 0.36);
      triggerShake(8, 0.25);

      if (game.lives <= 0) {
        triggerGameOver();
      } else {
        audio.playLifeLost();
        game.effects.triggerBanner("CUIDADO!", PALETTE.red, 0.85);
        const speedRef = createLevelFromMap(BOARD_WIDTH, game.level, game.difficulty);
        game.balls = [createStarterBall(speedRef.ballSpeed, speedRef.maxBallSpeed)];
      }
      updateHud();
      return;
    }

    if (!game.isInfinite) {
      const remaining = game.bricks.some((brick) => brick.alive);
      if (!remaining) {
        audio.playLevelClear();
        game.effects.triggerFlash(PALETTE.cyan, 0.3);
        loadLevel(game.level + 1);
      }
    }
  }

  function drawBackdrop() {
    const gradient = ctx.createLinearGradient(0, 0, 0, BOARD_HEIGHT);
    gradient.addColorStop(0, "#07010f");
    gradient.addColorStop(0.65, "#160329");
    gradient.addColorStop(1, "#2a063c");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);

    ctx.save();
    ctx.strokeStyle = game.isInfinite ? "rgba(255, 30, 66, 0.2)" : "rgba(255, 0, 127, 0.14)";
    ctx.lineWidth = 1;
    const step = 40;

    for (let x = step; x < BOARD_WIDTH; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, BOARD_HEIGHT);
      ctx.stroke();
    }

    for (let y = game.gridOffset; y < BOARD_HEIGHT; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(BOARD_WIDTH, y);
      ctx.stroke();
    }

    if (game.isInfinite) {
      const dangerY = game.paddle.y - 6;
      const pulse = 0.5 + 0.5 * Math.sin(game.clock * 8);
      ctx.strokeStyle = PALETTE.red;
      ctx.globalAlpha = 0.45 + pulse * 0.45;
      ctx.setLineDash([8, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, dangerY);
      ctx.lineTo(BOARD_WIDTH, dangerY);
      ctx.stroke();
    }
    ctx.restore();
  }

  function render() {
    ctx.save();

    const tilt = game.effects.getCameraTilt(game.state === "playing");
    ctx.translate(BOARD_WIDTH / 2, BOARD_HEIGHT / 2);
    ctx.rotate(tilt);
    if (game.shakeTime > 0) {
      const offsetX = (Math.random() - 0.5) * 2 * game.shakeIntensity;
      const offsetY = (Math.random() - 0.5) * 2 * game.shakeIntensity;
      ctx.translate(offsetX, offsetY);
    }
    ctx.translate(-BOARD_WIDTH / 2, -BOARD_HEIGHT / 2);

    drawBackdrop();

    for (let i = 0; i < game.bricks.length; i += 1) {
      game.bricks[i].draw(ctx, game.clock);
    }

    for (let i = 0; i < game.powerUps.length; i += 1) {
      game.powerUps[i].draw(ctx, game.clock);
    }

    game.paddle.draw(ctx);

    for (let i = 0; i < game.balls.length; i += 1) {
      game.balls[i].draw(ctx);
    }

    game.effects.drawWorldEffects(ctx);

    const hasStuckBall = game.balls.some((b) => b.stuck);
    if (game.state === "playing" && hasStuckBall) {
      ctx.save();
      ctx.fillStyle = PALETTE.yellow;
      ctx.font = 'bold 14px "Consolas", monospace';
      ctx.textAlign = "center";
      ctx.fillText("TOCA O PULSA ESPACIO PARA LANZAR", BOARD_WIDTH / 2, BOARD_HEIGHT - 84);
      ctx.restore();
    }

    ctx.restore();

    game.effects.drawScreenOverlay(ctx);
  }

  function gameLoop(timestamp) {
    if (!game.lastTimestamp) {
      game.lastTimestamp = timestamp;
    }
    const dt = Math.min((timestamp - game.lastTimestamp) / 1000, 0.033);
    game.lastTimestamp = timestamp;

    update(dt);
    render();
    global.requestAnimationFrame(gameLoop);
  }

  function pointerToBoardX(clientX) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return BOARD_WIDTH / 2;
    return ((clientX - rect.left) / rect.width) * BOARD_WIDTH;
  }

  function bindHoldButton(button, keyName) {
    const press = (event) => {
      event.preventDefault();
      audio.unlock();
      input[keyName] = true;
    };
    const release = (event) => {
      event.preventDefault();
      input[keyName] = false;
    };

    button.addEventListener("pointerdown", press);
    button.addEventListener("pointerup", release);
    button.addEventListener("pointerleave", release);
    button.addEventListener("pointercancel", release);
  }

  function selectDifficulty(diffKey) {
    const config = getDifficultyConfig(diffKey);
    game.difficulty = config.key;
    saveStoredValue(DIFFICULTY_KEY, config.key);
    if (game.state === "menu") {
      audio.setDistantEffect(false);
    }
    audio.setMusicMode(getAudioModeForDifficulty());

    if (game.state === "menu") {
      loadLevel(1);
    } else {
      updateDifficultyUI();
    }
  }

  function initDirectGame() {
    const audioMode = getAudioModeForDifficulty();
    audio.setDistantEffect(false, true);
    audio.setMusicMode(audioMode, true);
    game.state = "menu";
    loadLevel(1);
    const diff = getDifficultyConfig(game.difficulty);
    showOverlay(
      "LLAMADA ENTRANTE // 50 BLESSINGS",
      "DO YOU LIKE BREAKING BRICKS?",
      `${diff.label}: ${diff.description}. Pulsa START para jugar.`,
      "PRESIONA START",
      true
    );
  }

  function ensureMusicUnlockedOnInteraction() {
    audio.unlock();
    const mode = getAudioModeForDifficulty();
    if (game.state !== "paused" && audio.hasTracks(mode) && audio.bgmAudio.paused) {
      audio.setDistantEffect(game.state === "gameover", true);
      audio.resumeBackgroundMusic();
    }
  }

  function registerEvents() {
    global.document.addEventListener("pointerdown", ensureMusicUnlockedOnInteraction, { once: true });
    ui.btnPrimary.addEventListener("click", handlePrimaryAction);
    ui.btnPause.addEventListener("click", togglePause);
    ui.btnSound.addEventListener("click", handleToggleSound);
    if (ui.btnLoadFolders) {
      ui.btnLoadFolders.addEventListener("click", () => {
        audio.unlock();
        openMusicPickerForCurrentMode();
      });
    }
    ui.btnShuffleMusic.addEventListener("click", handleShuffleMusicClick);

    ui.diffButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        audio.unlock();
        selectDifficulty(btn.dataset.difficulty);
      });
    });

    if (ui.musicFolderInput) {
      ui.musicFolderInput.addEventListener("change", (event) => {
        const mode = getAudioModeForDifficulty();
        const counts = audio.setTracksFromDirectory(event.target.files, mode);
        if (counts.normal > 0 || counts.impossible > 0) {
          game.effects.triggerBanner(
            `AUDIO: ${counts.normal} NORMAL / ${counts.impossible} IMPOSIBLE`,
            PALETTE.cyan,
            1.4
          );
          updateDifficultyUI();
        } else {
          ui.trackNow.textContent = "♪ NO SE DETECTÓ AUDIO EN CARPETA";
        }
        event.target.value = "";
      });
    }

    ui.musicInput.addEventListener("change", (event) => {
      const mode = getAudioModeForDifficulty();
      const count = audio.setTracksFromFiles(event.target.files, mode);
      if (count > 0) {
        updateDifficultyUI();
      } else {
        ui.trackNow.textContent = "♪ NO SE DETECTÓ AUDIO VÁLIDO";
      }
      event.target.value = "";
    });

    ui.btnLaunch.addEventListener("click", () => {
      audio.unlock();
      launchBallsIfReady();
    });

    bindHoldButton(ui.btnLeft, "left");
    bindHoldButton(ui.btnRight, "right");

    canvas.addEventListener("pointermove", (event) => {
      if (game.state !== "playing") return;
      game.paddle.moveTo(pointerToBoardX(event.clientX));
    });

    canvas.addEventListener("pointerdown", (event) => {
      audio.unlock();
      if (game.state !== "playing") return;
      game.paddle.moveTo(pointerToBoardX(event.clientX));
      launchBallsIfReady();
    });

    global.addEventListener("keydown", (event) => {
      ensureMusicUnlockedOnInteraction();
      if (event.code === "ArrowLeft" || event.code === "KeyA") {
        input.left = true;
      } else if (event.code === "ArrowRight" || event.code === "KeyD") {
        input.right = true;
      } else if (event.code === "Space") {
        event.preventDefault();
        if (game.state === "menu" || game.state === "gameover") {
          startNewGame();
        } else if (game.state === "playing" && game.balls.some((b) => b.stuck)) {
          launchBallsIfReady();
        } else {
          togglePause();
        }
      } else if (event.code === "KeyP") {
        togglePause();
      } else if (event.code === "KeyM") {
        handleToggleSound();
      } else if (event.code === "KeyR" && game.state !== "menu") {
        startNewGame();
      }
    });

    global.addEventListener("keyup", (event) => {
      if (event.code === "ArrowLeft" || event.code === "KeyA") {
        input.left = false;
      } else if (event.code === "ArrowRight" || event.code === "KeyD") {
        input.right = false;
      }
    });

    global.document.addEventListener("visibilitychange", () => {
      if (global.document.hidden && game.state === "playing") {
        togglePause();
      }
    });
  }

  initDirectGame();
  audio.autoLoadLocalFolders();
  registerEvents();
  global.requestAnimationFrame(gameLoop);
})(window);
