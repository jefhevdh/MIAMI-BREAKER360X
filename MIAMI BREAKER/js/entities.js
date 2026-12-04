/**
 * MIAMI BREAKER — Entidades del juego, Power-ups y colisiones
 * Sistema de coordenadas lógicas: 480 x 600
 */
(function (global) {
  "use strict";

  const PALETTE = {
    bg: "#07010f",
    pink: "#ff007f",
    cyan: "#00f0ff",
    yellow: "#fcee0a",
    red: "#ff1e42",
    purple: "#b026ff",
    white: "#fdf4ff"
  };

  /**
   * Paleta controlada por el jugador.
   */
  class Paddle {
    constructor(boardWidth, boardHeight) {
      this.boardWidth = boardWidth;
      this.boardHeight = boardHeight;
      this.width = 96;
      this.height = 16;
      this.speed = 480;
      this.flashTimer = 0;
      this.reset();
    }

    reset() {
      this.x = (this.boardWidth - this.width) / 2;
      this.y = this.boardHeight - 42;
      this.flashTimer = 0;
    }

    triggerFlash() {
      this.flashTimer = 0.09;
    }

    update(direction, dt) {
      if (this.flashTimer > 0) {
        this.flashTimer = Math.max(0, this.flashTimer - dt);
      }
      if (direction === 0) return;
      this.x += direction * this.speed * dt;
      this.clamp();
    }

    moveTo(targetCenterX) {
      this.x = targetCenterX - this.width / 2;
      this.clamp();
    }

    clamp() {
      if (this.x < 0) this.x = 0;
      if (this.x + this.width > this.boardWidth) {
        this.x = this.boardWidth - this.width;
      }
    }

    draw(ctx) {
      const isFlashing = this.flashTimer > 0;
      ctx.save();
      ctx.shadowColor = isFlashing ? PALETTE.yellow : PALETTE.cyan;
      ctx.shadowBlur = isFlashing ? 20 : 14;

      ctx.fillStyle = isFlashing ? PALETTE.white : PALETTE.cyan;
      ctx.fillRect(this.x, this.y, this.width, this.height);

      ctx.fillStyle = isFlashing ? PALETTE.yellow : PALETTE.pink;
      ctx.fillRect(this.x + 6, this.y + 4, Math.max(8, this.width - 12), this.height - 8);

      ctx.fillStyle = PALETTE.white;
      ctx.fillRect(this.x + 3, this.y + 1, Math.max(6, this.width - 6), 2);
      ctx.restore();
    }
  }

  /**
   * Pelota arcade con rastro neón, clonación y rebote angular en paleta.
   */
  class Ball {
    constructor(boardWidth, boardHeight) {
      this.boardWidth = boardWidth;
      this.boardHeight = boardHeight;
      this.radius = 8;
      this.baseSpeed = 340;
      this.maxSpeed = 620;
      this.trail = [];
      this.resetOnPaddle(null);
    }

    setBaseSpeed(speed) {
      this.baseSpeed = speed;
      if (this.stuck) {
        this.speed = speed;
      }
    }

    resetOnPaddle(paddle) {
      this.stuck = true;
      this.speed = this.baseSpeed;
      this.vx = 0;
      this.vy = 0;
      this.trail = [];
      if (paddle) {
        this.attachToPaddle(paddle);
      } else {
        this.x = this.boardWidth / 2;
        this.y = this.boardHeight - 52;
      }
    }

    attachToPaddle(paddle) {
      this.x = paddle.x + paddle.width / 2;
      this.y = paddle.y - this.radius - 1;
    }

    launch() {
      if (!this.stuck) return false;
      this.stuck = false;
      const randomSign = Math.random() < 0.5 ? -1 : 1;
      const angle = randomSign * (Math.PI / 9 + Math.random() * 0.14);
      this.vx = Math.sin(angle) * this.speed;
      this.vy = -Math.cos(angle) * this.speed;
      return true;
    }

    /**
     * Crea una copia de esta pelota con trayectoria divergente para multiball.
     */
    clone(angleOffset) {
      const copy = new Ball(this.boardWidth, this.boardHeight);
      copy.stuck = false;
      copy.x = this.x;
      copy.y = this.y;
      copy.baseSpeed = this.baseSpeed;
      copy.maxSpeed = this.maxSpeed;
      copy.speed = this.speed;

      const currentAngle = Math.atan2(this.vy, this.vx);
      const nextAngle = currentAngle + angleOffset;
      copy.vx = Math.cos(nextAngle) * copy.speed;
      copy.vy = Math.sin(nextAngle) * copy.speed;

      // Evitar trayectorias casi horizontales que bloqueen el ritmo
      const minVertical = copy.speed * 0.35;
      if (Math.abs(copy.vy) < minVertical) {
        copy.vy = (copy.vy >= 0 ? 1 : -1) * minVertical;
        const horizontalMag = Math.sqrt(Math.max(1, copy.speed * copy.speed - copy.vy * copy.vy));
        copy.vx = (copy.vx >= 0 ? 1 : -1) * horizontalMag;
      }
      return copy;
    }

    update(dt, paddle) {
      if (this.stuck) {
        this.attachToPaddle(paddle);
        return null;
      }

      this.trail.push({ x: this.x, y: this.y });
      if (this.trail.length > 9) {
        this.trail.shift();
      }

      this.x += this.vx * dt;
      this.y += this.vy * dt;

      let hitEvent = null;

      if (this.x - this.radius <= 0) {
        this.x = this.radius;
        this.vx = Math.abs(this.vx);
        hitEvent = "wall";
      } else if (this.x + this.radius >= this.boardWidth) {
        this.x = this.boardWidth - this.radius;
        this.vx = -Math.abs(this.vx);
        hitEvent = "wall";
      }

      if (this.y - this.radius <= 0) {
        this.y = this.radius;
        this.vy = Math.abs(this.vy);
        hitEvent = "wall";
      }

      if (this.y - this.radius > this.boardHeight) {
        return "lost";
      }

      return hitEvent;
    }

    collideWithPaddle(paddle) {
      if (this.stuck || this.vy <= 0) return false;

      const closestX = Math.max(paddle.x, Math.min(this.x, paddle.x + paddle.width));
      const closestY = Math.max(paddle.y, Math.min(this.y, paddle.y + paddle.height));
      const dx = this.x - closestX;
      const dy = this.y - closestY;

      if (dx * dx + dy * dy > this.radius * this.radius) {
        return false;
      }

      const paddleCenter = paddle.x + paddle.width / 2;
      const hitFactor = Math.max(-1, Math.min(1, (this.x - paddleCenter) / (paddle.width / 2)));
      const maxAngle = (62 * Math.PI) / 180;
      const bounceAngle = hitFactor * maxAngle;

      this.speed = Math.min(this.maxSpeed, this.speed + 6);
      this.vx = Math.sin(bounceAngle) * this.speed;
      this.vy = -Math.cos(bounceAngle) * this.speed;
      this.y = paddle.y - this.radius - 0.5;
      return true;
    }

    draw(ctx) {
      for (let i = 0; i < this.trail.length; i += 1) {
        const point = this.trail[i];
        const alpha = ((i + 1) / this.trail.length) * 0.38;
        const radius = this.radius * ((i + 2) / (this.trail.length + 2));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = PALETTE.pink;
        ctx.beginPath();
        ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.shadowColor = PALETTE.yellow;
      ctx.shadowBlur = 16;
      ctx.fillStyle = PALETTE.yellow;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = PALETTE.white;
      ctx.beginPath();
      ctx.arc(this.x - 2, this.y - 2, this.radius * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /**
   * Ítem coleccionable que cae al destruir ladrillos (duplicador de pelotas x2).
   */
  class PowerUp {
    constructor(x, y, type) {
      this.width = 36;
      this.height = 18;
      this.x = x - this.width / 2;
      this.y = y - this.height / 2;
      this.type = type || "multiball";
      this.vy = 148;
      this.alive = true;
    }

    get centerX() {
      return this.x + this.width / 2;
    }

    get centerY() {
      return this.y + this.height / 2;
    }

    update(dt, boardHeight) {
      this.y += this.vy * dt;
      if (this.y > boardHeight + 10) {
        this.alive = false;
      }
    }

    collidesWithPaddle(paddle) {
      return (
        this.x < paddle.x + paddle.width &&
        this.x + this.width > paddle.x &&
        this.y < paddle.y + paddle.height &&
        this.y + this.height > paddle.y
      );
    }

    draw(ctx, clock) {
      if (!this.alive) return;
      const pulse = 0.78 + 0.22 * Math.sin((clock || 0) * 10);

      ctx.save();
      ctx.shadowColor = PALETTE.cyan;
      ctx.shadowBlur = 14;

      ctx.fillStyle = "#160329";
      ctx.fillRect(this.x, this.y, this.width, this.height);

      ctx.strokeStyle = PALETTE.yellow;
      ctx.globalAlpha = pulse;
      ctx.lineWidth = 2;
      ctx.strokeRect(this.x, this.y, this.width, this.height);

      ctx.globalAlpha = 1;
      ctx.fillStyle = PALETTE.cyan;
      ctx.font = 'bold 12px "Impact", "Arial Black", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("x2", this.centerX, this.centerY + 1);
      ctx.restore();
    }
  }

  /**
   * Ladrillo con soporte de resistencia (blindado), explosivo y desplazamiento vertical.
   */
  class Brick {
    constructor(x, y, width, height, color, points, options) {
      const opts = options || {};
      this.x = x;
      this.y = y;
      this.width = width;
      this.height = height;
      this.color = color;
      this.points = points;
      this.type = opts.type || "standard";
      this.maxHp = opts.hp || 1;
      this.hp = this.maxHp;
      this.showHp = Boolean(opts.showHp) || this.maxHp > 1;
      this.row = opts.row ?? 0;
      this.col = opts.col ?? 0;
      this.alive = true;
      this.hitFlashTimer = 0;
    }

    get centerX() {
      return this.x + this.width / 2;
    }

    get centerY() {
      return this.y + this.height / 2;
    }

    shiftDown(deltaY) {
      this.y += deltaY;
      this.row += 1;
    }

    update(dt) {
      if (this.hitFlashTimer > 0) {
        this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      }
    }

    hit() {
      if (!this.alive) return { destroyed: false, damaged: false };
      this.hp -= 1;
      this.hitFlashTimer = 0.09;
      if (this.hp <= 0) {
        this.alive = false;
        return { destroyed: true, damaged: false };
      }
      return { destroyed: false, damaged: true };
    }

    draw(ctx, clock) {
      if (!this.alive) return;

      const isFlashing = this.hitFlashTimer > 0;
      ctx.save();
      ctx.shadowColor = this.color;
      ctx.shadowBlur = this.type === "explosive" ? 14 : 10;

      if (this.type === "armored") {
        ctx.fillStyle = isFlashing ? PALETTE.white : "#1d0a36";
        ctx.fillRect(this.x, this.y, this.width, this.height);
        ctx.strokeStyle = isFlashing ? PALETTE.yellow : this.color;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(this.x + 1, this.y + 1, this.width - 2, this.height - 2);

        if (this.hp < this.maxHp) {
          ctx.shadowBlur = 0;
          ctx.strokeStyle = PALETTE.pink;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(this.x + 6, this.y + 3);
          ctx.lineTo(this.centerX - 3, this.centerY + 2);
          ctx.lineTo(this.x + 12, this.y + this.height - 3);
          ctx.stroke();
        }
      } else if (this.type === "explosive") {
        const pulse = 0.65 + 0.35 * Math.sin((clock || 0) * 8);
        ctx.fillStyle = isFlashing ? PALETTE.white : this.color;
        ctx.fillRect(this.x, this.y, this.width, this.height);

        ctx.shadowBlur = 0;
        ctx.strokeStyle = PALETTE.yellow;
        ctx.globalAlpha = pulse;
        ctx.lineWidth = 2;
        ctx.strokeRect(this.x + 2, this.y + 2, this.width - 4, this.height - 4);

        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.moveTo(this.centerX - 5, this.centerY - 4);
        ctx.lineTo(this.centerX + 5, this.centerY + 4);
        ctx.moveTo(this.centerX + 5, this.centerY - 4);
        ctx.lineTo(this.centerX - 5, this.centerY + 4);
        ctx.stroke();
      } else {
        ctx.fillStyle = isFlashing ? PALETTE.white : this.color;
        ctx.fillRect(this.x, this.y, this.width, this.height);

        ctx.shadowBlur = 0;
        ctx.fillStyle = "rgba(9, 2, 18, 0.38)";
        ctx.fillRect(this.x + 3, this.y + this.height - 5, this.width - 6, 3);

        ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
        ctx.fillRect(this.x + 2, this.y + 2, this.width - 4, 2);
      }

      // Mostrar durabilidad numérica sobre el ladrillo (ej. x4, x7, x1000)
      if (this.showHp && this.type !== "explosive") {
        const label = `x${this.hp}`;
        const fontSize = this.hp >= 100 ? 10 : 12;
        ctx.shadowBlur = 0;
        ctx.font = `bold ${fontSize}px "Consolas", monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(7, 1, 15, 0.85)";
        ctx.fillText(label, this.centerX + 1, this.centerY + 1);
        ctx.fillStyle = this.type === "armored" ? PALETTE.yellow : PALETTE.white;
        ctx.fillText(label, this.centerX, this.centerY);
      }

      ctx.restore();
    }
  }

  /**
   * Detecta y resuelve la geometría de colisión círculo-rectángulo entre pelota y ladrillo.
   */
  function resolveBallBrickCollision(ball, brick) {
    if (!brick.alive) return false;

    const closestX = Math.max(brick.x, Math.min(ball.x, brick.x + brick.width));
    const closestY = Math.max(brick.y, Math.min(ball.y, brick.y + brick.height));
    const dx = ball.x - closestX;
    const dy = ball.y - closestY;

    if (dx * dx + dy * dy > ball.radius * ball.radius) {
      return false;
    }

    const overlapLeft = ball.x + ball.radius - brick.x;
    const overlapRight = brick.x + brick.width - (ball.x - ball.radius);
    const overlapTop = ball.y + ball.radius - brick.y;
    const overlapBottom = brick.y + brick.height - (ball.y - ball.radius);

    const minOverlapX = Math.min(overlapLeft, overlapRight);
    const minOverlapY = Math.min(overlapTop, overlapBottom);

    if (minOverlapX < minOverlapY) {
      ball.vx = -ball.vx;
      ball.x += overlapLeft < overlapRight ? -minOverlapX : minOverlapX;
    } else {
      ball.vy = -ball.vy;
      ball.y += overlapTop < overlapBottom ? -minOverlapY : minOverlapY;
    }

    return true;
  }

  global.MiamiBreaker = Object.assign(global.MiamiBreaker || {}, {
    PALETTE,
    Paddle,
    Ball,
    PowerUp,
    Brick,
    resolveBallBrickCollision
  });
})(window);
