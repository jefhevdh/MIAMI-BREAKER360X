/**
 * MIAMI BREAKER — Dificultades, velocidad x5 en Imposible y oleadas de durabilidad
 */
(function (global) {
  "use strict";

  const DIFFICULTIES = {
    easy: {
      key: "easy",
      label: "FÁCIL",
      description: "Pelota lenta • Barra ancha",
      speedMult: 0.82,
      paddleScale: 1.24,
      paddleSpeed: 480
    },
    normal: {
      key: "normal",
      label: "NORMAL",
      description: "Velocidad estándar • Barra equilibrada",
      speedMult: 1.0,
      paddleScale: 1.0,
      paddleSpeed: 480
    },
    hard: {
      key: "hard",
      label: "DIFÍCIL",
      description: "Pelota rápida • Barra reducida",
      speedMult: 1.24,
      paddleScale: 0.78,
      paddleSpeed: 540
    },
    impossible: {
      key: "impossible",
      label: "IMPOSIBLE",
      description: "Velocidad x5 • Barra mínima • Infinito 3s (x4..x1000)",
      speedMult: 5.0,
      paddleScale: 0.56,
      paddleSpeed: 820
    }
  };

  // Secuencia solicitada: x4, x7, x9 y duplicando hasta x1000
  const IMPOSSIBLE_WAVE_HP = [4, 7, 9, 18, 36, 72, 144, 288, 576, 1000];

  const LEVELS = [
    {
      name: "01 // NO MERCY",
      grid: [
        "PPPPPPPP",
        "YYYYYYYY",
        "CCXCCXCC",
        "PPPPPPPP",
        ".AA..AA."
      ]
    },
    {
      name: "02 // NEON PALMS",
      grid: [
        "..YYYY..",
        ".PPXXPP.",
        "CCCAACCC",
        "PPPPPPPP",
        ".AA..AA.",
        "C.C..C.C"
      ]
    },
    {
      name: "03 // OVERDOSE",
      grid: [
        "AH.PP.HA",
        "P.XCCX.P",
        "Y.AAAA.Y",
        "C.XPPX.C",
        "AA.YY.AA",
        "PPPPPPPP"
      ]
    },
    {
      name: "04 // DEADLINE",
      grid: [
        "HH.YY.HH",
        "PPXCCXPP",
        "AA.PP.AA",
        "CCXYYXCC",
        "HH.AA.HH",
        "Y.P..P.Y",
        "A.C..C.A"
      ]
    },
    {
      name: "05 // 1989 FINALE",
      grid: [
        ".HHHHHH.",
        "HPYXXYPH",
        "HCAAAACH",
        "HXPPPPXH",
        "HYYYYYYH",
        ".AAXXAA.",
        "CC....CC"
      ]
    }
  ];

  const BRICK_SPECS = {
    P: { type: "standard", hp: 1, points: 50, color: "#ff007f" },
    C: { type: "standard", hp: 1, points: 50, color: "#00f0ff" },
    Y: { type: "standard", hp: 1, points: 75, color: "#fcee0a" },
    A: { type: "armored", hp: 2, points: 120, color: "#b026ff" },
    H: { type: "armored", hp: 3, points: 200, color: "#00f0ff" },
    X: { type: "explosive", hp: 1, points: 150, color: "#ff1e42" }
  };

  function getDifficultyConfig(difficultyKey) {
    return DIFFICULTIES[difficultyKey] || DIFFICULTIES.normal;
  }

  function getImpossibleWaveHp(waveIndex) {
    if (waveIndex <= 0) return IMPOSSIBLE_WAVE_HP[0];
    const idx = Math.min(IMPOSSIBLE_WAVE_HP.length - 1, waveIndex);
    return IMPOSSIBLE_WAVE_HP[idx];
  }

  function generateRowString(cols, rowIndex, levelNumber) {
    const armorChance = Math.min(0.42, 0.14 + Math.max(0, levelNumber - 4) * 0.05);
    const heavyChance = Math.min(0.28, 0.06 + Math.max(0, levelNumber - 5) * 0.04);
    const explosiveChance = 0.12;
    const standardCodes = ["P", "C", "Y"];

    const half = Math.ceil(cols / 2);
    const rowChars = new Array(cols);

    for (let c = 0; c < half; c += 1) {
      const roll = Math.random();
      let code;
      if (roll < heavyChance) {
        code = "H";
      } else if (roll < heavyChance + armorChance) {
        code = "A";
      } else if (roll < heavyChance + armorChance + explosiveChance) {
        code = "X";
      } else {
        code = standardCodes[(rowIndex + c + levelNumber) % standardCodes.length];
      }

      rowChars[c] = code;
      rowChars[cols - 1 - c] = code;
    }

    return rowChars.join("");
  }

  function generateImpossibleRowString(waveIndex) {
    const cols = 8;
    const codes = ["A", "H", "A", "H"];
    const rowChars = new Array(cols);
    const half = Math.ceil(cols / 2);

    for (let c = 0; c < half; c += 1) {
      const isExplosive = c === 1 && waveIndex % 4 === 2;
      const code = isExplosive ? "X" : codes[(waveIndex + c) % codes.length];
      rowChars[c] = code;
      rowChars[cols - 1 - c] = code;
    }
    return rowChars.join("");
  }

  function generateProceduralGrid(levelNumber) {
    const cols = 8;
    const rows = levelNumber >= 10 ? 5 : Math.min(8, 5 + Math.floor((levelNumber - 4) / 2));
    const grid = [];
    for (let r = 0; r < rows; r += 1) {
      grid.push(generateRowString(cols, r, levelNumber));
    }
    return grid;
  }

  function getDifficultyParams(levelNumber, difficultyKey) {
    const diff = getDifficultyConfig(difficultyKey);
    const levelSpeedBase = Math.min(640, 340 + (levelNumber - 1) * 32);
    const ballSpeed = Math.round(levelSpeedBase * diff.speedMult);
    const maxBallSpeed = Math.round(ballSpeed + 220 * diff.speedMult);

    const levelPaddleBase = Math.max(66, 98 - (levelNumber - 1) * 3);
    const paddleWidth = Math.max(44, Math.round(levelPaddleBase * diff.paddleScale));
    const extraArmorHp = levelNumber >= 8 ? 1 : 0;

    return {
      ballSpeed,
      maxBallSpeed,
      paddleWidth,
      paddleSpeed: diff.paddleSpeed,
      extraArmorHp,
      difficultyLabel: diff.label
    };
  }

  function getLevelConfig(levelNumber, difficultyKey) {
    if (difficultyKey === "impossible") {
      return {
        name: "IMPOSIBLE // x5 INFINITO",
        grid: [
          generateImpossibleRowString(0),
          generateImpossibleRowString(0),
          generateImpossibleRowString(0)
        ]
      };
    }
    if (levelNumber <= LEVELS.length) {
      return LEVELS[levelNumber - 1];
    }
    if (levelNumber >= 10) {
      return {
        name: "10 // INFINITE OVERDRIVE",
        grid: generateProceduralGrid(10)
      };
    }
    const labelNum = String(levelNumber).padStart(2, "0");
    return {
      name: `${labelNum} // NIGHT RAGE`,
      grid: generateProceduralGrid(levelNumber)
    };
  }

  function createBricksForRow(boardWidth, line, rowIndex, topY, brickHeight, gap, levelNumber, options) {
    const { Brick } = global.MiamiBreaker;
    const opts = options || {};
    const cols = line.length;
    const sidePadding = 20;
    const brickWidth = (boardWidth - sidePadding * 2 - gap * (cols - 1)) / cols;
    const bricks = [];

    for (let col = 0; col < cols; col += 1) {
      const code = line[col];
      const spec = BRICK_SPECS[code];
      if (!spec) continue;

      const x = sidePadding + col * (brickWidth + gap);
      let hp = spec.type === "armored" ? spec.hp + (opts.extraArmorHp || 0) : spec.hp;
      let type = spec.type;
      let showHp = false;

      if (opts.forcedHp && spec.type !== "explosive") {
        hp = opts.forcedHp;
        type = "armored";
        showHp = true;
      }

      bricks.push(
        new Brick(x, topY, brickWidth, brickHeight, spec.color, spec.points + (levelNumber - 1) * 15, {
          type,
          hp,
          showHp,
          row: rowIndex,
          col
        })
      );
    }
    return bricks;
  }

  function createLevelFromMap(boardWidth, levelNumber, difficultyKey) {
    const isImpossible = difficultyKey === "impossible";
    const config = getLevelConfig(levelNumber, difficultyKey);
    const difficulty = getDifficultyParams(levelNumber, difficultyKey);
    const rows = config.grid.length;

    const topOffset = 54;
    const gap = 6;
    const brickHeight = rows >= 8 ? 20 : 22;
    const rowStepY = brickHeight + gap;

    const initialForcedHp = isImpossible ? getImpossibleWaveHp(0) : null;

    let bricks = [];
    for (let row = 0; row < rows; row += 1) {
      const rowY = topOffset + row * rowStepY;
      bricks = bricks.concat(
        createBricksForRow(
          boardWidth,
          config.grid[row],
          row,
          rowY,
          brickHeight,
          gap,
          levelNumber,
          {
            extraArmorHp: difficulty.extraArmorHp,
            forcedHp: initialForcedHp
          }
        )
      );
    }

    return {
      name: config.name,
      isInfinite: isImpossible || levelNumber >= 10,
      isImpossible,
      waveIntervalSeconds: isImpossible ? 3.0 : null,
      topOffset,
      rowStepY,
      brickHeight,
      gap,
      ballSpeed: difficulty.ballSpeed,
      maxBallSpeed: difficulty.maxBallSpeed,
      paddleWidth: difficulty.paddleWidth,
      paddleSpeed: difficulty.paddleSpeed,
      extraArmorHp: difficulty.extraArmorHp,
      bricks
    };
  }

  /**
   * Genera una nueva fila en la parte superior para Nivel 10 o Modo Imposible.
   */
  function createTopEndlessRow(boardWidth, waveIndex, topOffset, brickHeight, gap, extraArmorHp, isImpossible) {
    if (isImpossible) {
      const forcedHp = getImpossibleWaveHp(waveIndex);
      const line = generateImpossibleRowString(waveIndex);
      return createBricksForRow(boardWidth, line, 0, topOffset, brickHeight, gap, 10, {
        forcedHp
      });
    }

    const line = generateRowString(8, waveIndex, 10 + Math.floor(waveIndex / 3));
    return createBricksForRow(boardWidth, line, 0, topOffset, brickHeight, gap, 10, {
      extraArmorHp
    });
  }

  global.MiamiBreaker = Object.assign(global.MiamiBreaker || {}, {
    DIFFICULTIES,
    getDifficultyConfig,
    getImpossibleWaveHp,
    getLevelConfig,
    createLevelFromMap,
    createTopEndlessRow
  });
})(window);
