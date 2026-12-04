/**
 * MIAMI BREAKER — Efectos visuales estilo Hotline Miami
 * Partículas neón, textos flotantes, flash cromático y balanceo de cámara.
 */
(function (global) {
  "use strict";

  const CALLOUT_PHRASES = [
    "NO MERCY!",
    "HOT STREAK!",
    "BRUTAL!",
    "OVERKILL!",
    "NEON FURY!",
    "1989 RAGE!"
  ];

  class EffectsManager {
    constructor(boardWidth, boardHeight) {
      this.boardWidth = boardWidth;
      this.boardHeight = boardHeight;
      this.particles = [];
      this.popups = [];
      this.banner = null;
      this.flashAlpha = 0;
      this.flashColor = "#ff007f";
      this.swayClock = 0;
      this.tiltImpulse = 0;
    }

    reset() {
      this.particles = [];
      this.popups = [];
      this.banner = null;
      this.flashAlpha = 0;
      this.tiltImpulse = 0;
    }

    /**
     * Genera una ráfaga de fragmentos neón desde (x, y).
     */
    spawnExplosion(x, y, color, count, speedScale) {
      const total = count || 16;
      const scale = speedScale || 1;

      for (let i = 0; i < total; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (65 + Math.random() * 210) * scale;
        const life = 0.28 + Math.random() * 0.35;
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 3 + Math.random() * 4.5,
          color: i % 4 === 0 ? "#fdf4ff" : color,
          life,
          maxLife: life,
          rotation: Math.random() * Math.PI,
          vRot: (Math.random() - 0.5) * 10
        });
      }
    }

    /**
     * Crea texto flotante inclinado (puntuación, combo o daño).
     */
    spawnPopup(x, y, text, color) {
      this.popups.push({
        x,
        y,
        vy: -48,
        text,
        color: color || "#fcee0a",
        life: 0.65,
        maxLife: 0.65
      });
    }

    /**
     * Muestra un mensaje breve estilo Hotline Miami sobre el tablero.
     */
    triggerBanner(text, color, duration) {
      this.banner = {
        text,
        color: color || "#fcee0a",
        life: duration || 1.1,
        maxLife: duration || 1.1
      };
    }

    triggerComboCallout(combo) {
      if (combo < 3) return;
      const phrase = CALLOUT_PHRASES[(combo - 3) % CALLOUT_PHRASES.length];
      this.triggerBanner(`${phrase} x${combo}`, "#fcee0a", 0.95);
    }

    triggerFlash(color, alpha) {
      this.flashColor = color || "#ff007f";
      this.flashAlpha = Math.max(this.flashAlpha, alpha || 0.28);
    }

    addTiltImpulse(amount) {
      const sign = Math.random() < 0.5 ? -1 : 1;
      this.tiltImpulse = Math.max(-0.04, Math.min(0.04, this.tiltImpulse + sign * amount));
    }

    update(dt, isPlaying) {
      if (isPlaying) {
        this.swayClock += dt * 1.9;
      }

      // Amortiguación de impulso de cámara y flash
      this.tiltImpulse *= Math.pow(0.05, dt);
      if (Math.abs(this.tiltImpulse) < 0.0005) this.tiltImpulse = 0;

      if (this.flashAlpha > 0) {
        this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.4);
      }

      // Actualizar partículas
      for (let i = this.particles.length - 1; i >= 0; i -= 1) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        p.vx *= Math.pow(0.25, dt);
        p.vy = p.vy * Math.pow(0.25, dt) + 140 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rotation += p.vRot * dt;
      }

      // Actualizar popups
      for (let i = this.popups.length - 1; i >= 0; i -= 1) {
        const pop = this.popups[i];
        pop.life -= dt;
        if (pop.life <= 0) {
          this.popups.splice(i, 1);
          continue;
        }
        pop.y += pop.vy * dt;
      }

      // Actualizar banner central
      if (this.banner) {
        this.banner.life -= dt;
        if (this.banner.life <= 0) {
          this.banner = null;
        }
      }
    }

    /**
     * Devuelve un ángulo sutil en radianes para emular la cámara viva de Hotline Miami.
     */
    getCameraTilt(isPlaying) {
      const sway = isPlaying ? Math.sin(this.swayClock) * 0.008 : 0;
      return sway + this.tiltImpulse;
    }

    drawWorldEffects(ctx) {
      // Partículas
      for (let i = 0; i < this.particles.length; i += 1) {
        const p = this.particles[i];
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
      }

      // Popups flotantes
      for (let i = 0; i < this.popups.length; i += 1) {
        const pop = this.popups[i];
        const alpha = Math.max(0, pop.life / pop.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(pop.x, pop.y);
        ctx.transform(1, 0, -0.18, 1, 0, 0);
        ctx.font = 'bold 14px "Impact", "Arial Black", sans-serif';
        ctx.textAlign = "center";
        ctx.fillStyle = "#090212";
        ctx.fillText(pop.text, 2, 2);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, 0, 0);
        ctx.restore();
      }
    }

    drawScreenOverlay(ctx) {
      // Flash cromático en explosiones / daño
      if (this.flashAlpha > 0) {
        ctx.save();
        ctx.globalAlpha = this.flashAlpha;
        ctx.fillStyle = this.flashColor;
        ctx.fillRect(0, 0, this.boardWidth, this.boardHeight);
        ctx.restore();
      }

      // Banner reactivo estilo arcade
      if (this.banner) {
        const progress = this.banner.life / this.banner.maxLife;
        const alpha = Math.min(1, progress * 2.2);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(this.boardWidth / 2, this.boardHeight * 0.44);
        ctx.rotate(-0.04);

        ctx.fillStyle = "rgba(9, 2, 18, 0.78)";
        ctx.fillRect(-165, -22, 330, 40);
        ctx.strokeStyle = "#ff007f";
        ctx.lineWidth = 2;
        ctx.strokeRect(-165, -22, 330, 40);

        ctx.font = 'bold 22px "Impact", "Arial Black", sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#00f0ff";
        ctx.fillText(this.banner.text, 2, 1);
        ctx.fillStyle = this.banner.color;
        ctx.fillText(this.banner.text, 0, -1);
        ctx.restore();
      }
    }
  }

  global.MiamiBreaker = Object.assign(global.MiamiBreaker || {}, {
    EffectsManager
  });
})(window);
