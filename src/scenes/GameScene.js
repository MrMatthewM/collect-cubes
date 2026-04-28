import Phaser from 'phaser';
import { LEVELS } from '../data/levels.js';

const BOARD_W = 340;
const BOARD_H = 560;
const WALL_T = 20;
const DRAIN_R = 40;       // radius of circular drain
const CORNER_R = 22;      // inner corner rounding radius
const CUBE_SIZE = 13;
const CUBE_HALF = CUBE_SIZE / 2;

export default class GameScene extends Phaser.Scene {
  constructor() {
    super('GameScene');
  }

  init(data) {
    this.levelIndex = data.level ?? 0;
    this.collectedCount = 0;
  }

  create() {
    const { width: W, height: H } = this.scale;
    const levelData = LEVELS[this.levelIndex];

    // Board origin (top-left of interior)
    this.boardX = (W - BOARD_W) / 2 + WALL_T;
    this.boardY = (H - BOARD_H) / 2 + WALL_T;

    // We sub-step the engine manually in update() for better collision resolution
    this.matter.world.autoUpdate = false;
    Phaser.Physics.Matter.Matter.Resolver._slop = 0.01;

    this._buildBoard(W, H);
    this._buildGoal();
    this._buildCubes(levelData.cubes);
    this._buildScoop(levelData.scoop);
    this._buildUI(levelData, W);
    this._setupPointer(W, H);

    this.levelComplete = false;
  }

  // ─── Board walls ───────────────────────────────────────────────────────────

  _buildBoard(W, H) {
    const bx = this.boardX - WALL_T;
    const by = this.boardY - WALL_T;
    const bw = BOARD_W + WALL_T * 2;
    const bh = BOARD_H + WALL_T * 2;
    const M = Phaser.Physics.Matter.Matter;
    const cx = bx + bw / 2;

    // Outer board (wall colour fills everything including corners)
    const bg = this.add.graphics();
    bg.fillStyle(0x0f3460, 1);
    bg.fillRect(bx, by, bw, bh);

    // Interior play area drawn as a rounded rect — this IS the rounded-corner visual.
    // The wall colour shows in the corner arcs, creating natural rounded corners.
    bg.fillStyle(0x16213e, 1);
    bg.fillRoundedRect(this.boardX, this.boardY, BOARD_W, BOARD_H, CORNER_R);

    // Physics walls (straight rectangles — corners handled by circle bumpers)
    this.matter.world.add([
      M.Bodies.rectangle(cx, by + WALL_T / 2, bw, WALL_T, { isStatic: true, label: 'wall' }),            // top
      M.Bodies.rectangle(bx + WALL_T / 2, by + bh / 2, WALL_T, bh, { isStatic: true, label: 'wall' }),  // left
      M.Bodies.rectangle(bx + bw - WALL_T / 2, by + bh / 2, WALL_T, bh, { isStatic: true, label: 'wall' }), // right
    ]);

    // Circle bumpers at each inner corner — radius matches the visual rounding so
    // cubes follow the arc and can't wedge into the corner.
    const cr = CORNER_R;
    [
      { x: this.boardX + cr, y: this.boardY + cr },              // top-left
      { x: this.boardX + BOARD_W - cr, y: this.boardY + cr },    // top-right
      { x: this.boardX + cr, y: this.boardY + BOARD_H - cr },    // bottom-left
      { x: this.boardX + BOARD_W - cr, y: this.boardY + BOARD_H - cr }, // bottom-right
    ].forEach(({ x, y }) => {
      this.matter.world.add(
        M.Bodies.circle(x, y, cr, { isStatic: true, label: 'wall' })
      );
    });
  }

  // ─── Drain ────────────────────────────────────────────────────────────────

  _buildGoal() {
    const M = Phaser.Physics.Matter.Matter;
    const drainX = this.boardX + BOARD_W / 2;
    // Position drain fully inside the play area, touching the bottom wall
    const drainY = this.boardY + BOARD_H - DRAIN_R + 8;

    // Full bottom wall (drain is a sensor above it, not a physical gap)
    const wallY = this.boardY + BOARD_H + WALL_T / 2;
    this.matter.world.add(
      M.Bodies.rectangle(this.boardX + BOARD_W / 2, wallY, BOARD_W, WALL_T, { isStatic: true, label: 'wall' })
    );

    // Drain sensor — circle near the bottom center
    this.goalSensor = M.Bodies.circle(drainX, drainY, DRAIN_R, {
      isStatic: true, isSensor: true, label: 'goal',
    });
    this.matter.world.add(this.goalSensor);

    // Drain visual — store drainX/drainY on this for the glow effect
    this.drainX = drainX;
    this.drainY = drainY;
    const gfx = this.add.graphics();

    // Outer glow ring
    gfx.lineStyle(5, 0x00b4d8, 0.5);
    gfx.strokeCircle(drainX, drainY, DRAIN_R + 5);

    // Drain hole fill (very dark)
    gfx.fillStyle(0x040410, 1);
    gfx.fillCircle(drainX, drainY, DRAIN_R);

    // Middle ring
    gfx.lineStyle(2, 0x00b4d8, 0.5);
    gfx.strokeCircle(drainX, drainY, DRAIN_R * 0.65);

    // Inner ring
    gfx.lineStyle(1, 0x00b4d8, 0.35);
    gfx.strokeCircle(drainX, drainY, DRAIN_R * 0.35);

    // Center dot
    gfx.fillStyle(0x00b4d8, 0.6);
    gfx.fillCircle(drainX, drainY, 4);

    // Collision handler
    this.matter.world.on('collisionstart', (event) => {
      event.pairs.forEach(({ bodyA, bodyB }) => {
        const cube = bodyA.label === 'cube' ? bodyA : bodyB.label === 'cube' ? bodyB : null;
        const goal = bodyA.label === 'goal' ? bodyA : bodyB.label === 'goal' ? bodyB : null;
        if (cube && goal) this._collectCube(cube);
      });
    });
  }

  // ─── Cubes ────────────────────────────────────────────────────────────────

  _buildCubes(positions) {
    const M = Phaser.Physics.Matter.Matter;
    this.cubeMap = new Map(); // body.id -> graphics

    positions.forEach((cube) => {
      const { x, y } = cube;
      const wx = this.boardX + x;
      const wy = this.boardY + y;

      const body = M.Bodies.rectangle(wx, wy, CUBE_SIZE, CUBE_SIZE, {
        label: 'cube',
        frictionAir: 0.18,
        friction: 0.7,
        restitution: 0.05,
        density: 0.003,
      });
      this.matter.world.add(body);

      const color = cube.color ?? 0xff6b6b;
      const gfx = this.add.graphics();
      this._drawCube(gfx, 0, 0, color);
      this.cubeMap.set(body.id, { body, gfx, color });
    });

    this.totalCubes = positions.length;
  }

  _drawCube(gfx, x, y, color = 0xff6b6b) {
    gfx.clear();
    gfx.fillStyle(color, 1);
    gfx.fillRect(x - CUBE_HALF, y - CUBE_HALF, CUBE_SIZE, CUBE_SIZE);
    // subtle top-left highlight for depth without bleed
    gfx.fillStyle(0xffffff, 0.2);
    gfx.fillRect(x - CUBE_HALF + 1, y - CUBE_HALF + 1, CUBE_SIZE - 3, 2);
    gfx.fillRect(x - CUBE_HALF + 1, y - CUBE_HALF + 1, 2, CUBE_SIZE - 3);
  }

  _collectCube(cubeBody) {
    const entry = this.cubeMap.get(cubeBody.id);
    if (!entry) return;

    this.matter.world.remove(cubeBody);
    this.cubeMap.delete(cubeBody.id);

    this._startDrainSwirl(entry.gfx, entry.body.position.x, entry.body.position.y);

    this.collectedCount++;
    this._updateCounter();

    if (this.collectedCount >= this.totalCubes && !this.levelComplete) {
      this.levelComplete = true;
      this.time.delayedCall(800, () => this._showLevelComplete());
    }
  }

  _startDrainSwirl(gfx, startX, startY) {
    const dx = startX - this.drainX;
    const dy = startY - this.drainY;
    const state = {
      radius: Math.sqrt(dx * dx + dy * dy),
      angle: Math.atan2(dy, dx),
      scale: 1,
    };

    this.tweens.add({
      targets: state,
      radius: 0,
      angle: state.angle + Math.PI * 5, // ~2.5 full rotations
      scale: 0,
      duration: 550,
      ease: 'Quad.easeIn',
      onUpdate: () => {
        gfx.setPosition(
          this.drainX + Math.cos(state.angle) * state.radius,
          this.drainY + Math.sin(state.angle) * state.radius
        );
        gfx.setScale(state.scale);
        gfx.setRotation(state.angle + Math.PI / 2);
      },
      onComplete: () => gfx.destroy(),
    });
  }

  // ─── Scoop ────────────────────────────────────────────────────────────────

  _buildScoop({ width: sw, height: sh }) {
    this.scoopW = sw;
    this.scoopH = sh;
    this.scoopT = 10;

    const t = this.scoopT;
    const M = Phaser.Physics.Matter.Matter;
    const { Bodies, Body } = M;

    // Back wall — full width rectangle
    const backWall = Bodies.rectangle(0, -sh / 2 + t / 2, sw, t);

    // Side arms — triangles that taper to a point at the open end.
    // Full thickness (t) where they meet the back wall, zero at the tip.
    // This lets the tip slide between a cube and the board wall like a spatula.
    //
    // Triangle centroid = average of 3 vertices:
    //   left:  x = (-sw/2 + (-sw/2+t) + (-sw/2)) / 3 = -sw/2 + t/3
    //          y = (-sh/2 + -sh/2 + sh/2) / 3 = -sh/6
    const leftArm = Bodies.fromVertices(
      -sw / 2 + t / 3, -sh / 6,
      [
        { x: -sw / 2,     y: -sh / 2 },   // outer-back corner
        { x: -sw / 2 + t, y: -sh / 2 },   // inner-back corner
        { x: -sw / 2,     y:  sh / 2 },   // front tip (point)
      ]
    );

    const rightArm = Bodies.fromVertices(
      sw / 2 - t / 3, -sh / 6,
      [
        { x: sw / 2 - t, y: -sh / 2 },
        { x: sw / 2,     y: -sh / 2 },
        { x: sw / 2,     y:  sh / 2 },
      ]
    );

    const compound = Body.create({
      parts: [backWall, leftArm, rightArm],
      isStatic: false,
      frictionAir: 0.0,
      density: 1000,
      label: 'scoop',
    });

    // Compute centroid of the compound body (area-weighted) so we can offset
    // the visual to match the physics position.
    const aBack = sw * t;
    const aArm  = 0.5 * t * sh;
    const yCentroid = (aBack * (-sh / 2 + t / 2) + 2 * aArm * (-sh / 6)) / (aBack + 2 * aArm);
    this.scoopDrawOffsetY = -yCentroid; // shift drawings to compensate

    const startX = this.boardX + BOARD_W / 2;
    const startY = this.boardY + 30; // start near top, above cube layouts
    Body.setPosition(compound, { x: startX, y: startY });
    Body.setInertia(compound, Infinity); // prevent physics from rotating it; we rotate manually
    this.matter.world.add(compound);
    this.scoopBody = compound;

    this.currentScoopAngle = 0;
    this.targetScoopAngle = 0;

    this.scoopGfx = this.add.graphics();
    this._drawScoop();
  }

  _drawScoop() {
    const gfx = this.scoopGfx;
    const sw = this.scoopW;
    const sh = this.scoopH;
    const t = this.scoopT;

    gfx.clear();

    // Drop shadow
    gfx.fillStyle(0x000000, 0.3);
    gfx.fillRect(-sw / 2 + 2, -sh / 2 + 2, sw, t);
    gfx.fillTriangle(
      -sw / 2 + 2,     -sh / 2 + 2,
      -sw / 2 + t + 2, -sh / 2 + 2,
      -sw / 2 + 2,      sh / 2 + 2
    );
    gfx.fillTriangle(
      sw / 2 - t + 2, -sh / 2 + 2,
      sw / 2 + 2,     -sh / 2 + 2,
      sw / 2 + 2,      sh / 2 + 2
    );

    // Body
    gfx.fillStyle(0x4ecdc4, 1);
    gfx.fillRect(-sw / 2, -sh / 2, sw, t);       // back
    // Left arm: tapers from full thickness at back to a point at the front
    gfx.fillTriangle(
      -sw / 2,     -sh / 2,
      -sw / 2 + t, -sh / 2,
      -sw / 2,      sh / 2
    );
    // Right arm: tapers from full thickness at back to a point at the front
    gfx.fillTriangle(
      sw / 2 - t, -sh / 2,
      sw / 2,     -sh / 2,
      sw / 2,      sh / 2
    );

    // Inner highlight
    gfx.fillStyle(0xffffff, 0.2);
    gfx.fillRect(-sw / 2 + 2, -sh / 2 + 2, sw - 4, t - 4);
  }

  // ─── UI ───────────────────────────────────────────────────────────────────

  _buildUI(levelData, W) {
    const by = this.boardY - WALL_T;

    this.add.text(W / 2, by - 28, levelData.label, {
      fontSize: '16px',
      color: '#888',
      fontFamily: 'monospace',
    }).setOrigin(0.5);

    this.counterText = this.add.text(W / 2, by - 10, '', {
      fontSize: '22px',
      color: '#fff',
      fontFamily: 'monospace',
    }).setOrigin(0.5);

    this._updateCounter();
  }

  _updateCounter() {
    const remaining = this.totalCubes - this.collectedCount;
    this.counterText.setText(`${remaining} cube${remaining !== 1 ? 's' : ''} left`);
  }

  _showLevelComplete() {
    const { width: W, height: H } = this.scale;

    // Overlay
    const overlay = this.add.graphics();
    overlay.fillStyle(0x000000, 0.6);
    overlay.fillRect(0, 0, W, H);

    const panel = this.add.graphics();
    panel.fillStyle(0x16213e, 1);
    panel.fillRoundedRect(W / 2 - 140, H / 2 - 100, 280, 200, 16);
    panel.lineStyle(2, 0x4ecdc4, 1);
    panel.strokeRoundedRect(W / 2 - 140, H / 2 - 100, 280, 200, 16);

    this.add.text(W / 2, H / 2 - 55, 'LEVEL COMPLETE', {
      fontSize: '22px', color: '#4ecdc4', fontFamily: 'monospace',
    }).setOrigin(0.5);

    const hasNext = this.levelIndex + 1 < LEVELS.length;

    const btnLabel = hasNext ? 'NEXT LEVEL' : 'PLAY AGAIN';
    const btn = this.add.text(W / 2, H / 2 + 20, btnLabel, {
      fontSize: '20px', color: '#fff', fontFamily: 'monospace',
      backgroundColor: '#0f3460', padding: { x: 24, y: 12 },
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });

    btn.on('pointerover', () => btn.setStyle({ color: '#4ecdc4' }));
    btn.on('pointerout', () => btn.setStyle({ color: '#fff' }));
    btn.on('pointerdown', () => {
      const next = hasNext ? this.levelIndex + 1 : 0;
      this.scene.restart({ level: next });
    });
  }

  // ─── Input ────────────────────────────────────────────────────────────────

  _setupPointer(W, H) {
    this.targetX = W / 2;
    this.targetY = this.boardY + 30;
    this.lastTargetX = this.targetX;
    this.lastTargetY = this.targetY;

    this.input.on('pointermove', (pointer) => {
      this.targetX = pointer.x;
      this.targetY = pointer.y;
    });

    this.input.on('pointerdown', (pointer) => {
      this.targetX = pointer.x;
      this.targetY = pointer.y;
    });
  }

  // ─── Update ───────────────────────────────────────────────────────────────

  update(time, delta) {
    if (!this.scoopBody) return;

    const { Body, Engine } = Phaser.Physics.Matter.Matter;

    const dt = Math.min(delta, 50);

    // ── Rotation: frame-rate-independent exponential smoothing ──
    const vx = this.targetX - this.lastTargetX;
    const vy = this.targetY - this.lastTargetY;
    if (vx * vx + vy * vy > 4) {
      this.targetScoopAngle = Math.atan2(vy, vx) - Math.PI / 2;
    }
    this.lastTargetX = this.targetX;
    this.lastTargetY = this.targetY;

    const angleDiff = Phaser.Math.Angle.Wrap(this.targetScoopAngle - this.currentScoopAngle);
    // pow(base, dt/16.6) keeps the feel identical at any frame rate
    const angleAlpha = 1 - Math.pow(0.88, dt / 16.6);
    this.currentScoopAngle += angleDiff * angleAlpha;
    Body.setAngle(this.scoopBody, this.currentScoopAngle);

    // ── Position: clamp then set velocity ──
    const margin = Math.max(this.scoopW, this.scoopH) / 2 + 4;
    const tx = Phaser.Math.Clamp(this.targetX, this.boardX + margin, this.boardX + BOARD_W - margin);
    const ty = Phaser.Math.Clamp(this.targetY, this.boardY + margin, this.boardY + BOARD_H - margin);

    const dx = tx - this.scoopBody.position.x;
    const dy = ty - this.scoopBody.position.y;
    // Express max speed as px/s so it scales with frame rate automatically
    const maxStep = 480 * dt / 1000; // 480 px/s
    const dist = Math.sqrt(dx * dx + dy * dy);
    const scale = dist > maxStep ? maxStep / dist : 1;
    const step = { x: dx * scale, y: dy * scale };

    // Matter velocity is px per 16.6 ms. With N substeps each of subDelta ms,
    // total movement = velocity × (N × subDelta / 16.6) = velocity × (dt / 16.6).
    // Dividing by (dt / 16.6) makes movement == step regardless of frame rate,
    // eliminating the 2× overshoot at 30 fps that causes vibration on mobile.
    const SUBSTEPS = 3;
    Body.setVelocity(this.scoopBody, {
      x: step.x / (dt / 16.6),
      y: step.y / (dt / 16.6),
    });

    const subDelta = dt / SUBSTEPS;
    for (let i = 0; i < SUBSTEPS; i++) {
      Engine.update(this.matter.world.engine, subDelta);
    }

    // ── Sync graphics ──
    this.scoopGfx.setPosition(this.scoopBody.position.x, this.scoopBody.position.y);
    this.scoopGfx.setRotation(this.scoopBody.angle);

    this.cubeMap.forEach(({ body, gfx }) => {
      gfx.setPosition(body.position.x, body.position.y);
      gfx.setRotation(body.angle);
    });
  }
}
