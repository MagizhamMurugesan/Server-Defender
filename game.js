(() => {
  'use strict';

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  // HUD elements
  const healthFill = document.getElementById('health-fill');
  const healthText = document.getElementById('health-text');
  const waveText = document.getElementById('wave-text');
  const timeText = document.getElementById('time-text');
  const scoreText = document.getElementById('score-text');
  const protectionText = document.getElementById('protection-text');
  const empText = document.getElementById('emp-text');

  // Resource HUD elements
  const resButtons = {
    firewall: document.getElementById('res-firewall'),
    shield: document.getElementById('res-shield'),
    antivirus: document.getElementById('res-antivirus'),
  };
  const resCounts = {
    firewall: document.getElementById('count-firewall'),
    shield: document.getElementById('count-shield'),
    antivirus: document.getElementById('count-antivirus'),
  };

  // Overlays & buttons
  const startOverlay = document.getElementById('start-overlay');
  const instructionsOverlay = document.getElementById('instructions-overlay');
  const creditsOverlay = document.getElementById('credits-overlay');
  const pauseOverlay = document.getElementById('pause-overlay');
  const gameoverOverlay = document.getElementById('gameover-overlay');
  const gameoverReasonEl = document.getElementById('gameover-reason');
  const victoryOverlay = document.getElementById('victory-overlay');
  const victoryScoreEl = document.getElementById('victory-score');
  const levelcompleteOverlay = document.getElementById('levelcomplete-overlay');
  const levelSummaryEl = document.getElementById('level-summary');
  const finalScoreEl = document.getElementById('final-score');
  const finalWaveEl = document.getElementById('final-wave');

  const startBtn = document.getElementById('start-btn');
  const instructionsBtn = document.getElementById('instructions-btn');
  const creditsBtn = document.getElementById('credits-btn');
  const instructionsBackBtn = document.getElementById('instructions-back-btn');
  const creditsBackBtn = document.getElementById('credits-back-btn');
  const resumeBtn = document.getElementById('resume-btn');
  const restartBtn = document.getElementById('restart-btn');
  const victoryRestartBtn = document.getElementById('victory-restart-btn');
  const nextLevelBtn = document.getElementById('next-level-btn');
  const muteBtn = document.getElementById('mute-btn');

  // Web Audio API Sound Manager
  const Sound = (() => {
    let ctxAudio = null;
    let muted = false;
    let musicInterval = null;
    let step = 0;

    function ensureCtx() {
      if (!ctxAudio) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) ctxAudio = new AudioCtx();
      }
      if (ctxAudio && ctxAudio.state === 'suspended') {
        ctxAudio.resume();
      }
      return ctxAudio;
    }

    function playTone(freq, duration, type = 'sine', vol = 0.12, endFreq = null) {
      if (muted) return;
      const ac = ensureCtx();
      if (!ac) return;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ac.currentTime);
      if (endFreq) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, ac.currentTime + duration);
      }
      gain.gain.setValueAtTime(vol, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + duration);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start();
      osc.stop(ac.currentTime + duration);
    }

    return {
      playClick: () => playTone(620, 0.06, 'triangle', 0.08),
      playSelect: () => playTone(520, 0.1, 'sine', 0.1, 780),
      playProtect: () => {
        playTone(440, 0.12, 'sine', 0.1);
        setTimeout(() => playTone(660, 0.16, 'sine', 0.1), 70);
      },
      playCollision: () => playTone(180, 0.14, 'sawtooth', 0.09, 80),
      playLevelComplete: () => {
        playTone(523, 0.12, 'triangle', 0.12);
        setTimeout(() => playTone(659, 0.12, 'triangle', 0.12), 100);
        setTimeout(() => playTone(784, 0.22, 'triangle', 0.12), 200);
      },
      playGameOver: () => playTone(320, 0.45, 'sawtooth', 0.12, 90),
      startMusic: () => {
        if (musicInterval) return;
        const notes = [110, 110, 146.8, 130.8, 110, 110, 164.8, 146.8];
        musicInterval = setInterval(() => {
          if (!muted && state === 'playing') {
            playTone(notes[step % notes.length], 0.18, 'triangle', 0.035);
            step++;
          }
        }, 280);
      },
      toggleMute: () => {
        muted = !muted;
        muteBtn.textContent = muted ? 'SOUND: OFF' : 'SOUND: ON';
        muteBtn.classList.toggle('empty', muted);
      },
    };
  })();

  const CENTER_X = canvas.width / 2;
  const CENTER_Y = canvas.height / 2;

  // Game state
  let state = 'start'; // 'start' | 'playing' | 'paused' | 'gameover'
  let lastTime = 0;
  let score = 0;
  let wave = 1;
  let waveTimer = 0;
  let spawnTimer = 0;

  // Input state
  const mouse = { x: CENTER_X, y: CENTER_Y - 100, down: false };
  const keys = {};

  // Server Core
  const core = {
    x: CENTER_X,
    y: CENTER_Y,
    radius: 28,
    maxHp: 100,
    hp: 100,
    angle: 0,
    fireCooldown: 0,
    fireRate: 0.14, // seconds between shots
    empCooldown: 0,
    empMaxCooldown: 10,
  };

  // Security resources
  let resources = { firewall: 2, shield: 2, antivirus: 2 };
  let selectedResource = null;

  // Entities
  let servers = [];
  let obstacles = [];
  let hazards = [];
  let resourceSprites = [];
  let projectiles = [];
  let enemies = [];
  let particles = [];
  let shockwaves = [];

  const ENEMY_TYPES = {
    virus: {
      radius: 14,
      speed: 75,
      hp: 20,
      damage: 10,
      score: 10,
      color: '#f43f5e',
    },
    packet: {
      radius: 10,
      speed: 135,
      hp: 10,
      damage: 6,
      score: 15,
      color: '#f59e0b',
    },
    trojan: {
      radius: 22,
      speed: 45,
      hp: 65,
      damage: 20,
      score: 35,
      color: '#a855f7',
    },
  };

  // Level 1 two-step tutorial state
  let level1Step = 1; // 1: protect AUTH-DB, 2: protect WEB-01, 3: complete

  function initServers(level = 1) {
    if (level === 1) {
      level1Step = 1;
      servers = [
        { id: 'AUTH-DB', x: CENTER_X - 200, y: CENTER_Y, radius: 22, hp: 100, maxHp: 100, protected: false },
      ];
      obstacles = [
        { x: CENTER_X - 105, y: CENTER_Y - 70, w: 24, h: 48 },
        { x: CENTER_X + 81, y: CENTER_Y + 22, w: 24, h: 48 },
      ];
      hazards = [];
    } else if (level === 2) {
      servers = [
        { id: 'API-GW', x: CENTER_X - 200, y: CENTER_Y - 90, radius: 22, hp: 100, maxHp: 100, protected: false },
        { id: 'DATA-VAULT', x: CENTER_X + 200, y: CENTER_Y + 90, radius: 22, hp: 100, maxHp: 100, protected: false },
      ];
      obstacles = [
        { x: CENTER_X - 105, y: CENTER_Y - 65, w: 24, h: 48 },
        { x: CENTER_X + 81, y: CENTER_Y + 17, w: 24, h: 48 },
        { x: CENTER_X - 12, y: CENTER_Y - 120, w: 24, h: 36 },
      ];
      hazards = [
        { x: CENTER_X - 120, y: CENTER_Y - 140, w: 18, h: 56, vx: 0, vy: 110, minY: 80, maxY: canvas.height - 136 },
        { x: CENTER_X + 102, y: CENTER_Y + 80, w: 18, h: 56, vx: 0, vy: -110, minY: 80, maxY: canvas.height - 136 },
      ];
    } else {
      servers = [
        { id: 'AUTH-DB', x: CENTER_X - 180, y: CENTER_Y - 120, radius: 22, hp: 100, maxHp: 100, protected: true },
        { id: 'WEB-01', x: CENTER_X + 180, y: CENTER_Y - 120, radius: 22, hp: 100, maxHp: 100, protected: false },
        { id: 'API-GW', x: CENTER_X - 180, y: CENTER_Y + 120, radius: 22, hp: 100, maxHp: 100, protected: false },
        { id: 'DATA-VAULT', x: CENTER_X + 180, y: CENTER_Y + 120, radius: 22, hp: 100, maxHp: 100, protected: true },
      ];
      obstacles = [
        { x: CENTER_X - 95, y: CENTER_Y - 65, w: 24, h: 48 },
        { x: CENTER_X + 71, y: CENTER_Y - 65, w: 24, h: 48 },
        { x: CENTER_X - 95, y: CENTER_Y + 17, w: 24, h: 48 },
        { x: CENTER_X + 71, y: CENTER_Y + 17, w: 24, h: 48 },
      ];
    }
  }

  function resetGame() {
    score = 0;
    wave = 1;
    waveTimer = 0;
    spawnTimer = 1.5;

    core.hp = core.maxHp;
    core.fireCooldown = 0;
    core.empCooldown = 0;

    resources = { firewall: 2, shield: 2, antivirus: 2 };
    selectedResource = null;

    initServers(1);
    resourceSprites = [];
    projectiles = [];
    enemies = [];
    particles = [];
    shockwaves = [];

    updateHud();
  }

  function startGame() {
    Sound.playClick();
    Sound.startMusic();
    resetGame();
    state = 'playing';
    startOverlay.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    gameoverOverlay.classList.add('hidden');
    victoryOverlay.classList.add('hidden');
    levelcompleteOverlay.classList.add('hidden');
    lastTime = performance.now();
  }

  function togglePause() {
    if (state === 'playing') {
      state = 'paused';
      pauseOverlay.classList.remove('hidden');
    } else if (state === 'paused') {
      state = 'playing';
      pauseOverlay.classList.add('hidden');
      lastTime = performance.now();
    }
  }

  function triggerLevelComplete() {
    Sound.playLevelComplete();
    state = 'levelcomplete';
    const protectedCount = servers.filter((s) => s.hp > 0 && s.protected).length;
    const conservedCount = resources.firewall + resources.shield + resources.antivirus;
    const serverBonus = protectedCount * 100;
    const resourceBonus = conservedCount * 50;
    const timeBonus = Math.max(0, Math.ceil(20 - waveTimer)) * 10;
    score += serverBonus + resourceBonus + timeBonus;
    updateHud();

    const titleEl = levelcompleteOverlay.querySelector('h2');
    if (titleEl) titleEl.textContent = `LEVEL ${wave} COMPLETED`;
    nextLevelBtn.textContent = `CONTINUE TO LEVEL ${wave + 1}`;

    levelSummaryEl.innerHTML =
      `Protected Servers Bonus: <strong>+${serverBonus}</strong> (${protectedCount} servers)<br />` +
      `Conserved Resources Bonus: <strong>+${resourceBonus}</strong> (${conservedCount} left)<br />` +
      `Time Bonus: <strong>+${timeBonus}</strong><br />` +
      `Total Score: <strong>${score}</strong>`;
    levelcompleteOverlay.classList.remove('hidden');
  }

  function startNextLevel() {
    wave += 1;
    waveTimer = 0;
    resources = wave === 2
      ? { firewall: 1, shield: 1, antivirus: 1 }
      : { firewall: 2, shield: 2, antivirus: 2 };
    selectedResource = null;
    initServers(wave);
    resourceSprites = [];
    projectiles = [];
    enemies = [];
    levelcompleteOverlay.classList.add('hidden');
    state = 'playing';
    lastTime = performance.now();
    updateHud();
  }

  function triggerVictory() {
    Sound.playLevelComplete();
    state = 'victory';
    victoryScoreEl.textContent = score;
    victoryOverlay.classList.remove('hidden');
  }

  function triggerGameOver(reason = 'Server core health reached zero.') {
    Sound.playGameOver();
    state = 'gameover';
    gameoverReasonEl.textContent = reason;
    finalScoreEl.textContent = score;
    finalWaveEl.textContent = wave;
    gameoverOverlay.classList.remove('hidden');
  }

  function spawnEnemy() {
    const edge = Math.floor(Math.random() * 4);
    let x, y;
    const margin = 30;

    if (edge === 0) {
      x = Math.random() * canvas.width;
      y = -margin;
    } else if (edge === 1) {
      x = canvas.width + margin;
      y = Math.random() * canvas.height;
    } else if (edge === 2) {
      x = Math.random() * canvas.width;
      y = canvas.height + margin;
    } else if (level === 2) {
      servers = [
        { id: 'API-GW', x: CENTER_X - 200, y: CENTER_Y - 90, radius: 22, hp: 100, maxHp: 100, protected: false },
        { id: 'DATA-VAULT', x: CENTER_X + 200, y: CENTER_Y + 90, radius: 22, hp: 100, maxHp: 100, protected: false },
      ];
      obstacles = [
        { x: CENTER_X - 105, y: CENTER_Y - 65, w: 24, h: 48 },
        { x: CENTER_X + 81, y: CENTER_Y + 17, w: 24, h: 48 },
        { x: CENTER_X - 12, y: CENTER_Y - 120, w: 24, h: 36 },
      ];
    } else {
      x = -margin;
      y = Math.random() * canvas.height;
    }

    // Choose enemy type based on wave
    const roll = Math.random();
    let typeKey = 'virus';
    if (wave >= 2 && roll < 0.28) {
      typeKey = 'packet';
    } else if (wave >= 3 && roll > 0.82) {
      typeKey = 'trojan';
    }

    const template = ENEMY_TYPES[typeKey];
    const speedScale = 1 + (wave - 1) * 0.06;

    enemies.push({
      x,
      y,
      radius: template.radius,
      speed: template.speed * speedScale,
      hp: template.hp,
      maxHp: template.hp,
      damage: template.damage,
      score: template.score,
      color: template.color,
      type: typeKey,
    });
  }

  function fireProjectile() {
    const speed = 520;
    const muzzleDist = core.radius + 10;
    const vx = Math.cos(core.angle) * speed;
    const vy = Math.sin(core.angle) * speed;

    projectiles.push({
      x: core.x + Math.cos(core.angle) * muzzleDist,
      y: core.y + Math.sin(core.angle) * muzzleDist,
      vx,
      vy,
      radius: 4,
      damage: 10,
      color: '#38bdf8',
    });
  }

  function triggerEmp() {
    if (core.empCooldown > 0 || state !== 'playing') return;

    core.empCooldown = core.empMaxCooldown;
    shockwaves.push({
      x: core.x,
      y: core.y,
      radius: core.radius,
      maxRadius: 280,
      alpha: 1,
    });

    // Damage or destroy enemies within EMP radius
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      const dist = Math.hypot(e.x - core.x, e.y - core.y);
      if (dist <= 280) {
        e.hp -= 40;
        spawnParticles(e.x, e.y, e.color, 6);
        if (e.hp <= 0) {
          score += e.score;
          spawnParticles(e.x, e.y, e.color, 12);
          enemies.splice(i, 1);
        }
      }
    }
  }

  function spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 140;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: 2 + Math.random() * 2.5,
        color,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
      });
    }
  }

  function updateHud() {
    const hpPct = Math.max(0, Math.round((core.hp / core.maxHp) * 100));
    healthFill.style.width = `${hpPct}%`;
    healthText.textContent = `${hpPct}%`;

    if (hpPct > 50) {
      healthFill.style.background = 'linear-gradient(90deg, #10b981, #34d399)';
    } else if (hpPct > 25) {
      healthFill.style.background = 'linear-gradient(90deg, #d97706, #f59e0b)';
    } else if (level === 2) {
      servers = [
        { id: 'API-GW', x: CENTER_X - 200, y: CENTER_Y - 90, radius: 22, hp: 100, maxHp: 100, protected: false },
        { id: 'DATA-VAULT', x: CENTER_X + 200, y: CENTER_Y + 90, radius: 22, hp: 100, maxHp: 100, protected: false },
      ];
      obstacles = [
        { x: CENTER_X - 105, y: CENTER_Y - 65, w: 24, h: 48 },
        { x: CENTER_X + 81, y: CENTER_Y + 17, w: 24, h: 48 },
        { x: CENTER_X - 12, y: CENTER_Y - 120, w: 24, h: 36 },
      ];
    } else {
      healthFill.style.background = 'linear-gradient(90deg, #e11d48, #f43f5e)';
    }

    waveText.textContent = wave;
    timeText.textContent = `${Math.max(0, Math.ceil(20 - waveTimer))}s`;
    scoreText.textContent = score;

    const aliveServers = servers.filter((s) => s.hp > 0);
    const protectedCount = aliveServers.filter((s) => s.protected).length;
    protectionText.textContent = `${protectedCount}/${aliveServers.length} PROTECTED`;
    protectionText.className =
      protectedCount === aliveServers.length && aliveServers.length > 0
        ? 'hud-value ready'
        : protectedCount > 0
        ? 'hud-value'
        : 'hud-value cooldown';

    if (core.empCooldown <= 0) {
      empText.textContent = 'READY';
      empText.className = 'hud-value ready';
    } else if (level === 2) {
      servers = [
        { id: 'API-GW', x: CENTER_X - 200, y: CENTER_Y - 90, radius: 22, hp: 100, maxHp: 100, protected: false },
        { id: 'DATA-VAULT', x: CENTER_X + 200, y: CENTER_Y + 90, radius: 22, hp: 100, maxHp: 100, protected: false },
      ];
      obstacles = [
        { x: CENTER_X - 105, y: CENTER_Y - 65, w: 24, h: 48 },
        { x: CENTER_X + 81, y: CENTER_Y + 17, w: 24, h: 48 },
        { x: CENTER_X - 12, y: CENTER_Y - 120, w: 24, h: 36 },
      ];
    } else {
      empText.textContent = `${Math.ceil(core.empCooldown)}s`;
      empText.className = 'hud-value cooldown';
    }

    for (const key of ['firewall', 'shield', 'antivirus']) {
      resCounts[key].textContent = resources[key];
      resButtons[key].classList.toggle('active', selectedResource === key);
      resButtons[key].classList.toggle('empty', resources[key] <= 0);
    }
  }

  function selectResource(type) {
    if (resources[type] <= 0) return;
    Sound.playSelect();
    selectedResource = selectedResource === type ? null : type;
    updateHud();
  }

  function circleRectCollide(cx, cy, cr, rect) {
    const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
    const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
    return Math.hypot(cx - closestX, cy - closestY) < cr;
  }

  function assignResourceToServer(server) {
    if (!selectedResource || resources[selectedResource] <= 0 || server.hp <= 0) {
      return false;
    }

    const type = selectedResource;
    resources[type] -= 1;

    const angle = Math.atan2(server.y - core.y, server.x - core.x);
    const speed = 360;
    resourceSprites.push({
      x: core.x,
      y: core.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: 8,
      type,
      targetServer: server,
      color: type === 'firewall' ? '#38bdf8' : type === 'shield' ? '#34d399' : '#a855f7',
    });

    if (resources[type] <= 0) {
      selectedResource = null;
    }
    updateHud();
    return true;
  }

  function update(dt) {
    // Aim turret toward mouse
    core.angle = Math.atan2(mouse.y - core.y, mouse.x - core.x);

    // Cooldowns
    if (core.fireCooldown > 0) core.fireCooldown -= dt;
    if (core.empCooldown > 0) core.empCooldown = Math.max(0, core.empCooldown - dt);

    if (mouse.down && core.fireCooldown <= 0) {
      fireProjectile();
      core.fireCooldown = core.fireRate;
    }

    // Level 1 two-step progression
    if (wave === 1) {
      if (level1Step === 1 && servers[0] && servers[0].protected) {
        level1Step = 2;
        servers.push({
          id: 'WEB-01',
          x: CENTER_X + 200,
          y: CENTER_Y,
          radius: 22,
          hp: 100,
          maxHp: 100,
          protected: false,
        });
      } else if (level1Step === 2 && servers[1] && servers[1].protected) {
        level1Step = 3;
      }
    }

    // Wave progression (every 20s after Level 1 tutorial is complete)
    if (wave > 1 || level1Step === 3) {
      waveTimer += dt;
      if (waveTimer >= 20) {
        const aliveServers = servers.filter((s) => s.hp > 0);
        const allProtected = aliveServers.length > 0 && aliveServers.every((s) => s.protected);

        if (!allProtected) {
          triggerGameOver('Time expired before all servers were protected.');
          return;
        }

        if (wave === 1) {
          triggerLevelComplete();
          return;
        }
        if (wave === 2) {
          triggerVictory();
          return;
        }
        wave += 1;
        waveTimer = 0;
      }
    }

    // Enemy spawning (gentle in Level 1)
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      if (wave > 1 || level1Step >= 2) {
        spawnEnemy();
      }
      const baseInterval = wave === 1 ? 2.4 : Math.max(0.32, 1.4 - (wave - 1) * 0.12);
      spawnTimer = baseInterval * (0.75 + Math.random() * 0.5);
    }

    // Update moving digital hazards
    for (const h of hazards) {
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      if (h.vy !== 0 && (h.y <= h.minY || h.y >= h.maxY)) {
        h.vy *= -1;
        h.y = Math.max(h.minY, Math.min(h.maxY, h.y));
      }
    }

    // Update resource sprites & check collisions with obstacles, hazards, and target server
    for (let i = resourceSprites.length - 1; i >= 0; i--) {
      const rs = resourceSprites[i];
      rs.x += rs.vx * dt;
      rs.y += rs.vy * dt;

      // Static obstacle & dynamic hazard collision -> failed protection attempt (-25 pts)
      let blocked = false;
      for (const obs of [...obstacles, ...hazards]) {
        if (circleRectCollide(rs.x, rs.y, rs.radius, obs)) {
          Sound.playCollision();
          score = Math.max(0, score - 25);
          spawnParticles(rs.x, rs.y, '#f43f5e', 10);
          resourceSprites.splice(i, 1);
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      // Target server collision -> complete allocation & update protection status (+50 pts)
      const s = rs.targetServer;
      if (s.hp > 0 && Math.hypot(rs.x - s.x, rs.y - s.y) <= rs.radius + s.radius) {
        if (rs.type === 'firewall') {
          s.protected = true;
        } else if (rs.type === 'shield') {
          s.protected = true;
          s.hp = Math.min(s.maxHp, s.hp + 40);
        } else if (rs.type === 'antivirus') {
          s.hp = Math.min(s.maxHp, s.hp + 60);
        }
        score += 50;
        Sound.playProtect();
        spawnParticles(s.x, s.y, rs.color, 14);
        resourceSprites.splice(i, 1);
      }
    }

    // Update projectiles
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // Static obstacle collision for projectiles
      let hitObs = false;
      for (const obs of obstacles) {
        if (circleRectCollide(p.x, p.y, p.radius, obs)) {
          spawnParticles(p.x, p.y, '#38bdf8', 3);
          projectiles.splice(i, 1);
          hitObs = true;
          break;
        }
      }
      if (hitObs) continue;

      if (
        p.x < -20 ||
        p.x > canvas.width + 20 ||
        p.y < -20 ||
        p.y > canvas.height + 20
      ) {
        projectiles.splice(i, 1);
      }
    }

    // Update enemies & collisions
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];

      // Target nearest alive satellite server if close, otherwise central core
      let target = core;
      let minDist = Math.hypot(core.x - e.x, core.y - e.y);
      for (const s of servers) {
        if (s.hp <= 0) continue;
        const d = Math.hypot(s.x - e.x, s.y - e.y);
        if (d < minDist) {
          minDist = d;
          target = s;
        }
      }

      const angle = Math.atan2(target.y - e.y, target.x - e.x);
      e.x += Math.cos(angle) * e.speed * dt;
      e.y += Math.sin(angle) * e.speed * dt;

      // Check collision with satellite servers
      let hitServer = false;
      for (const s of servers) {
        if (s.hp <= 0) continue;
        const distToServer = Math.hypot(e.x - s.x, e.y - s.y);
        if (distToServer < e.radius + e.radius) {
          const dmg = s.protected ? Math.ceil(e.damage * 0.5) : e.damage;
          s.hp = Math.max(0, s.hp - dmg);
          spawnParticles(e.x, e.y, e.color, 12);
          enemies.splice(i, 1);
          hitServer = true;
          break;
        }
      }
      if (hitServer) continue;

      // Check collision with core
      const distToCore = Math.hypot(e.x - core.x, e.y - core.y);
      if (distToCore < e.radius + core.radius) {
        core.hp -= e.damage;
        spawnParticles(e.x, e.y, e.color, 14);
        enemies.splice(i, 1);

        if (core.hp <= 0) {
          core.hp = 0;
          updateHud();
          triggerGameOver();
          return;
        }
        continue;
      }

      // Check collision with projectiles
      for (let j = projectiles.length - 1; j >= 0; j--) {
        const p = projectiles[j];
        const dist = Math.hypot(e.x - p.x, e.y - p.y);
        if (dist < e.radius + p.radius) {
          e.hp -= p.damage;
          projectiles.splice(j, 1);
          spawnParticles(p.x, p.y, '#38bdf8', 4);

          if (e.hp <= 0) {
            score += e.score;
            spawnParticles(e.x, e.y, e.color, 12);
            enemies.splice(i, 1);
            break;
          }
        }
      }
    }

    // Update shockwaves
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.radius += 520 * dt;
      sw.alpha = 1 - sw.radius / sw.maxRadius;
      if (sw.radius >= sw.maxRadius) {
        shockwaves.splice(i, 1);
      }
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) {
        particles.splice(i, 1);
      }
    }

    updateHud();
  }

  function drawGrid() {
    // Subtle digital grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.06)';
    ctx.lineWidth = 1;
    const step = 40;

    for (let x = 0; x <= canvas.width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y <= canvas.height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    // Radar / firewall perimeter rings around the core
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.setLineDash([6, 8]);
    [120, 220, 320].forEach((r) => {
      ctx.beginPath();
      ctx.arc(CENTER_X, CENTER_Y, r, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    // Server rack silhouettes on left and right edges
    const now = performance.now() * 0.003;
    const rackPositions = [60, 210, 360, 490];
    rackPositions.forEach((y, idx) => {
      drawServerRack(14, y, idx, now);
      drawServerRack(canvas.width - 42, y, idx + 4, now);
    });
  }

  function drawServerRack(x, y, seed, time) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.lineWidth = 1;
    ctx.fillRect(x, y, 28, 70);
    ctx.strokeRect(x, y, 28, 70);

    // Server blade slots & blinking status LEDs
    for (let row = 0; row < 4; row++) {
      const slotY = y + 10 + row * 15;
      ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
      ctx.fillRect(x + 4, slotY, 20, 8);

      const blink = Math.sin(time + seed * 1.7 + row * 2.3) > 0.2;
      ctx.fillStyle = blink ? 'rgba(56, 189, 248, 0.85)' : 'rgba(56, 189, 248, 0.2)';
      ctx.fillRect(x + 6, slotY + 2, 3, 3);
    }
  }

  function drawCore() {
    ctx.save();
    ctx.translate(core.x, core.y);

    // Outer glow ring
    ctx.beginPath();
    ctx.arc(0, 0, core.radius + 8, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Turret barrel
    ctx.save();
    ctx.rotate(core.angle);
    ctx.fillStyle = '#7dd3fc';
    ctx.fillRect(0, -5, core.radius + 12, 10);
    ctx.restore();

    // Core body
    ctx.beginPath();
    ctx.arc(0, 0, core.radius, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#38bdf8';
    ctx.stroke();

    // Inner core node
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fillStyle = '#38bdf8';
    ctx.fill();

    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawGrid();

    // Shockwaves
    for (const sw of shockwaves) {
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(52, 211, 153, ${Math.max(0, sw.alpha)})`;
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    // Projectiles
    for (const p of projectiles) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
    }

    // Enemies
    for (const e of enemies) {
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
      ctx.fillStyle = e.color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#050811';
      ctx.stroke();

      // Health bar for damaged trojans
      if (e.hp < e.maxHp) {
        const barW = e.radius * 2;
        const barH = 4;
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(e.x - e.radius, e.y - e.radius - 8, barW, barH);
        ctx.fillStyle = '#34d399';
        ctx.fillRect(
          e.x - e.radius,
          e.y - e.radius - 8,
          barW * (e.hp / e.maxHp),
          barH
        );
      }
    }

    // Particles
    for (const pt of particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
      ctx.fillStyle = pt.color;
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    drawCore();
    drawObstacles();
    drawHazards();
    for (const rs of resourceSprites) {
      ctx.beginPath();
      ctx.arc(rs.x, rs.y, rs.radius, 0, Math.PI * 2);
      ctx.fillStyle = rs.color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#e0f2fe';
      ctx.stroke();
    }
    for (const s of servers) {
      drawServerSprite(s);
    }

    // Level 1 on-screen tutorial banner
    if (wave === 1 && state === 'playing') {
      let msg = '';
      if (level1Step === 1) {
        msg = 'STEP 1: Select Firewall [1] and click AUTH-DB to protect it!';
      } else if (level1Step === 2) {
        msg = 'STEP 2: Select Shield [2] and click WEB-01 to fortify it!';
      } else if (level === 2) {
      servers = [
        { id: 'API-GW', x: CENTER_X - 200, y: CENTER_Y - 90, radius: 22, hp: 100, maxHp: 100, protected: false },
        { id: 'DATA-VAULT', x: CENTER_X + 200, y: CENTER_Y + 90, radius: 22, hp: 100, maxHp: 100, protected: false },
      ];
      obstacles = [
        { x: CENTER_X - 105, y: CENTER_Y - 65, w: 24, h: 48 },
        { x: CENTER_X + 81, y: CENTER_Y + 17, w: 24, h: 48 },
        { x: CENTER_X - 12, y: CENTER_Y - 120, w: 24, h: 36 },
      ];
    } else {
        msg = 'GREAT! Defend the servers until Level 2 begins!';
      }
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
      ctx.lineWidth = 1;
      ctx.fillRect(CENTER_X - 250, 16, 500, 32);
      ctx.strokeRect(CENTER_X - 250, 16, 500, 32);
      ctx.font = 'bold 13px "Segoe UI", sans-serif';
      ctx.fillStyle = '#7dd3fc';
      ctx.textAlign = 'center';
      ctx.fillText(msg, CENTER_X, 37);
      ctx.restore();
    }
  }

  function drawObstacles() {
    for (const obs of obstacles) {
      ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
      ctx.strokeRect(obs.x, obs.y, obs.w, obs.h);
    }
  }

  function drawHazards() {
    for (const h of hazards) {
      ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 2;
      ctx.fillRect(h.x, h.y, h.w, h.h);
      ctx.strokeRect(h.x, h.y, h.w, h.h);
    }
  }

  function drawServerSprite(s) {
    const alive = s.hp > 0;
    const hpPct = Math.max(0, s.hp / s.maxHp);

    ctx.save();
    ctx.translate(s.x, s.y);

    // Hover highlight when a security resource is selected
    const isHovered =
      selectedResource &&
      alive &&
      Math.hypot(mouse.x - s.x, mouse.y - s.y) <= s.radius + 10;

    if (isHovered) {
      ctx.beginPath();
      ctx.arc(0, 0, s.radius + 12, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Protection aura: solid cyan/emerald shield vs dashed amber/red exposed ring
    ctx.beginPath();
    ctx.arc(0, 0, s.radius + 7, 0, Math.PI * 2);
    if (!alive) {
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.3)';
      ctx.lineWidth = 1.5;
    } else if (s.protected) {
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.75)';
      ctx.lineWidth = 2.5;
    } else if (level === 2) {
      servers = [
        { id: 'API-GW', x: CENTER_X - 200, y: CENTER_Y - 90, radius: 22, hp: 100, maxHp: 100, protected: false },
        { id: 'DATA-VAULT', x: CENTER_X + 200, y: CENTER_Y + 90, radius: 22, hp: 100, maxHp: 100, protected: false },
      ];
      obstacles = [
        { x: CENTER_X - 105, y: CENTER_Y - 65, w: 24, h: 48 },
        { x: CENTER_X + 81, y: CENTER_Y + 17, w: 24, h: 48 },
        { x: CENTER_X - 12, y: CENTER_Y - 120, w: 24, h: 36 },
      ];
    } else {
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
      ctx.lineWidth = 2;
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Server chassis
    ctx.fillStyle = alive ? '#0f172a' : '#1e293b';
    ctx.strokeStyle = !alive ? '#475569' : s.protected ? '#34d399' : '#f59e0b';
    ctx.lineWidth = 2;
    ctx.fillRect(-16, -18, 32, 36);
    ctx.strokeRect(-16, -18, 32, 36);

    // Server blade lines & status LEDs
    for (let row = 0; row < 3; row++) {
      const ry = -12 + row * 10;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-11, ry, 22, 6);
      ctx.fillStyle = !alive ? '#475569' : s.protected ? '#34d399' : '#f59e0b';
      ctx.fillRect(-9, ry + 1.5, 3, 3);
    }

    // Health bar above server
    const barW = 36;
    const barH = 4;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-barW / 2, -s.radius - 14, barW, barH);
    ctx.fillStyle = hpPct > 0.5 ? '#34d399' : hpPct > 0.25 ? '#f59e0b' : '#f43f5e';
    ctx.fillRect(-barW / 2, -s.radius - 14, barW * hpPct, barH);

    // Server label & protection status below server
    ctx.font = 'bold 10px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = alive ? '#e2e8f0' : '#64748b';
    ctx.fillText(s.id, 0, s.radius + 18);

    ctx.font = 'bold 9px "Segoe UI", sans-serif';
    ctx.fillStyle = !alive ? '#f43f5e' : s.protected ? '#34d399' : '#f59e0b';
    ctx.fillText(!alive ? 'OFFLINE' : s.protected ? 'PROTECTED' : 'EXPOSED', 0, s.radius + 29);

    ctx.restore();
  }

  function gameLoop(timestamp) {
    const dt = Math.min(0.05, (timestamp - lastTime) / 1000);
    lastTime = timestamp;

    if (state === 'playing') {
      update(dt);
    }
    draw();

    requestAnimationFrame(gameLoop);
  }

  // Event listeners
  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    mouse.x = (e.clientX - rect.left) * scaleX;
    mouse.y = (e.clientY - rect.top) * scaleY;
  });

  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;

    if (state === 'playing' && selectedResource) {
      const rect = canvas.getBoundingClientRect();
      const clickX = (e.clientX - rect.left) * (canvas.width / rect.width);
      const clickY = (e.clientY - rect.top) * (canvas.height / rect.height);

      for (const s of servers) {
        if (Math.hypot(clickX - s.x, clickY - s.y) <= s.radius + 10) {
          if (assignResourceToServer(s)) return;
        }
      }
    }

    mouse.down = true;
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) mouse.down = false;
  });

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'Space') {
      e.preventDefault();
      triggerEmp();
    } else if (e.code === 'KeyP' || e.code === 'Escape') {
      togglePause();
    } else if (e.code === 'Digit1') {
      selectResource('firewall');
    } else if (e.code === 'Digit2') {
      selectResource('shield');
    } else if (e.code === 'Digit3') {
      selectResource('antivirus');
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  resButtons.firewall.addEventListener('click', () => selectResource('firewall'));
  resButtons.shield.addEventListener('click', () => selectResource('shield'));
  resButtons.antivirus.addEventListener('click', () => selectResource('antivirus'));

  muteBtn.addEventListener('click', () => Sound.toggleMute());
  startBtn.addEventListener('click', startGame);
  instructionsBtn.addEventListener('click', () => {
    startOverlay.classList.add('hidden');
    instructionsOverlay.classList.remove('hidden');
  });
  creditsBtn.addEventListener('click', () => {
    startOverlay.classList.add('hidden');
    creditsOverlay.classList.remove('hidden');
  });
  instructionsBackBtn.addEventListener('click', () => {
    instructionsOverlay.classList.add('hidden');
    startOverlay.classList.remove('hidden');
  });
  creditsBackBtn.addEventListener('click', () => {
    creditsOverlay.classList.add('hidden');
    startOverlay.classList.remove('hidden');
  });
  resumeBtn.addEventListener('click', togglePause);
  restartBtn.addEventListener('click', startGame);
  victoryRestartBtn.addEventListener('click', startGame);
  nextLevelBtn.addEventListener('click', startNextLevel);

  // Initial render
  lastTime = performance.now();
  requestAnimationFrame(gameLoop);
})();
