// main.js - CORRECTED VERSION with Full Background & Visible Calculations
const DESIGN_WIDTH = 1440;
const DESIGN_HEIGHT = 1024;

const config = {
  type: Phaser.AUTO,
  parent: 'game-container',
  width: DESIGN_WIDTH,
  height: DESIGN_HEIGHT,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: DESIGN_WIDTH,
    height: DESIGN_HEIGHT
  },
  backgroundColor: 0xfbdcd2,
  scene: { preload, create, update }
};

window.game = new Phaser.Game(config);

/* ---------------- Game STATE ---------------- */
const STATE = {
  grid: Array(16).fill(null),
  queue: [],
  keepVal: null,
  score: 0,
  best: 0,
  level: 1,
  trashUses: 10,
  undoStack: [],
  hintsOn: true,
  paused: false
};

let UI = {};
let startTime = Date.now();

/* ---------------- Helpers ---------------- */
function rcToIndex(r, c) { 
  return r * 4 + c; 
}

function indexToRC(i) { 
  return { r: Math.floor(i / 4), c: i % 4 }; 
}

function getNeighbors(i) {
  const { r, c } = indexToRC(i);
  const out = [];
  if (r > 0) out.push(rcToIndex(r - 1, c));
  if (r < 3) out.push(rcToIndex(r + 1, c));
  if (c > 0) out.push(rcToIndex(r, c - 1));
  if (c < 3) out.push(rcToIndex(r, c + 1));
  return out;
}

function cloneStateForUndo() {
  return {
    grid: STATE.grid.slice(),
    queue: STATE.queue.slice(),
    keepVal: STATE.keepVal,
    score: STATE.score,
    level: STATE.level,
    trashUses: STATE.trashUses
  };
}

function pushUndo() {
  STATE.undoStack.push(cloneStateForUndo());
  if (STATE.undoStack.length > 10) STATE.undoStack.shift();
}

function popUndo() {
  const s = STATE.undoStack.pop();
  if (!s) return;
  STATE.grid = s.grid;
  STATE.queue = s.queue;
  STATE.keepVal = s.keepVal;
  STATE.score = s.score;
  STATE.level = s.level;
  STATE.trashUses = s.trashUses;
  renderAll(UI.scene);
}

function randomTileValue() {
  const pool = [2, 3, 4, 5, 6, 8, 9, 10, 12, 15, 16, 18, 20, 24, 25, 30, 32];
  return Phaser.Math.RND.pick(pool);
}

/* ---------------- Merge logic ---------------- */
function performMergesStartingAt(cellIdx, placedValue) {
  STATE.grid[cellIdx] = placedValue;
  let changed = true;
  let scoreGain = 0;

  while (changed) {
    changed = false;
    for (let i = 0; i < 16; i++) {
      const v = STATE.grid[i];
      if (v == null) continue;
      for (const n of getNeighbors(i)) {
        const nv = STATE.grid[n];
        if (nv == null) continue;

        if (nv === v) {
          // Show merge animation
          showMergeEffect(UI.scene, i, n, v, nv, 'EQUAL');
          STATE.grid[i] = null;
          STATE.grid[n] = null;
          scoreGain += v + nv;
          changed = true;
          break;
        }

        const larger = Math.max(v, nv);
        const smaller = Math.min(v, nv);
        if (larger % smaller === 0) {
          const quotient = larger / smaller;
          const largerIdx = (v === larger) ? i : n;
          const smallerIdx = (v === larger) ? n : i;

          // Show division animation
          showMergeEffect(UI.scene, largerIdx, smallerIdx, larger, smaller, 'DIVIDE');
          
          scoreGain += smaller;
          STATE.grid[smallerIdx] = null;
          STATE.grid[largerIdx] = (quotient === 1 ? null : quotient);
          changed = true;
          break;
        }
      }
      if (changed) break;
    }
  }

  STATE.score += scoreGain;
  
  // Show score gained popup
  if (scoreGain > 0) {
    showScorePopup(UI.scene, cellIdx, scoreGain);
  }
  
  const newLevel = Math.floor(STATE.score / 10) + 1;
  if (newLevel > STATE.level) {
    STATE.level = newLevel;
    STATE.trashUses += 1;
    showLevelUpEffect(UI.scene);
  }
  if (STATE.score > STATE.best) {
    STATE.best = STATE.score;
    localStorage.setItem('justDivideBest', STATE.best);
  }
}

/* ---------------- Visual Merge Effect ---------------- */
function showMergeEffect(scene, idx1, idx2, val1, val2, type) {
  if (!scene || !UI.gridSlots) return;
  
  const s1 = UI.gridSlots[idx1];
  const s2 = UI.gridSlots[idx2];
  if (!s1 || !s2) return;
  
  // Calculate midpoint
  const midX = (s1.x + s2.x) / 2;
  const midY = (s1.y + s2.y) / 2;
  
  // Create visual feedback with VERY HIGH depth
  const flashCircle = scene.add.circle(midX, midY, 50, 0xffff00, 0.6);
  flashCircle.setDepth(25000);
  
  // Show calculation text
  let calcText = '';
  if (type === 'EQUAL') {
    calcText = `${val1} = ${val2}\n✓ MERGED!`;
  } else {
    const result = Math.max(val1, val2) / Math.min(val1, val2);
    calcText = `${Math.max(val1, val2)} ÷ ${Math.min(val1, val2)}\n= ${result}`;
  }
  
  const feedback = scene.add.text(midX, midY, calcText, {
    fontSize: '24px',
    fontStyle: 'bold',
    color: '#fff',
    backgroundColor: '#000000dd',
    padding: { x: 15, y: 10 },
    align: 'center',
    fontFamily: 'Arial, sans-serif'
  }).setOrigin(0.5).setDepth(25001);
  
  // Animate and destroy
  scene.tweens.add({
    targets: [flashCircle, feedback],
    alpha: 0,
    y: midY - 50,
    duration: 800,
    ease: 'Power2',
    onComplete: () => {
      flashCircle.destroy();
      feedback.destroy();
    }
  });
  
  // Pulse effect on merged cells
  scene.tweens.add({
    targets: flashCircle,
    scale: { from: 0.5, to: 2 },
    duration: 800,
    ease: 'Power2'
  });
}

/* ---------------- Score Popup Effect ---------------- */
function showScorePopup(scene, cellIdx, points) {
  if (!scene || !UI.gridSlots) return;
  
  const slot = UI.gridSlots[cellIdx];
  if (!slot) return;
  
  const scoreText = scene.add.text(slot.x, slot.y - 30, `+${points}`, {
    fontSize: '32px',
    fontStyle: 'bold',
    color: '#ffeb3b',
    stroke: '#000',
    strokeThickness: 3,
    fontFamily: 'Arial, sans-serif'
  }).setOrigin(0.5).setDepth(15000);
  
  scene.tweens.add({
    targets: scoreText,
    y: slot.y - 80,
    alpha: 0,
    duration: 1000,
    ease: 'Power2',
    onComplete: () => scoreText.destroy()
  });
}

/* ---------------- Level Up Effect ---------------- */
function showLevelUpEffect(scene) {
  if (!scene) return;
  
  const levelUpText = scene.add.text(DESIGN_WIDTH / 2, DESIGN_HEIGHT / 2, 'LEVEL UP!', {
    fontSize: '64px',
    fontStyle: 'bold',
    color: '#4caf50',
    stroke: '#fff',
    strokeThickness: 8,
    fontFamily: 'Arial, sans-serif'
  }).setOrigin(0.5).setDepth(20000).setAlpha(0);
  
  scene.tweens.add({
    targets: levelUpText,
    alpha: 1,
    scale: { from: 0.5, to: 1.2 },
    duration: 300,
    yoyo: true,
    hold: 500,
    onComplete: () => levelUpText.destroy()
  });
}

/* ---------------- Preload ---------------- */
function preload() {
  this.load.image('bg', 'assets/Desktop_JustDivide_Game_2.png');
  this.load.image('cat', 'assets/Cat.png');
  this.load.image('levelBadge', 'assets/Levels_and_Score.png');
  this.load.image('placement', 'assets/Placement_Box.png');

  this.load.image('tile_blue', 'assets/blue.png');
  this.load.image('tile_orange', 'assets/orange.png');
  this.load.image('tile_pink', 'assets/pink.png');
  this.load.image('tile_purpule', 'assets/purpule.png');
  this.load.image('tile_red', 'assets/red.png');
}

/* ---------------- Create ---------------- */
function create() {
  const scene = this;
  UI.scene = scene;

  STATE.best = parseInt(localStorage.getItem('justDivideBest') || '0', 10);

  // Background - FULL COVERAGE
  const bg = scene.add.image(DESIGN_WIDTH / 2, DESIGN_HEIGHT / 2, 'bg');
  bg.setOrigin(0.5);
  
  // Calculate scale to cover entire area
  const scaleX = DESIGN_WIDTH / bg.width;
  const scaleY = DESIGN_HEIGHT / bg.height;
  const scale = Math.max(scaleX, scaleY);
  bg.setScale(scale);

  // Title
  scene.add.text(DESIGN_WIDTH / 2, 50, 'JUST DIVIDE', {
    fontSize: '52px',
    fontStyle: 'bold',
    fontFamily: 'Arial, sans-serif',
    color: '#000'
  }).setOrigin(0.5);

  // Timer with hourglass icon
  UI.timerText = scene.add.text(DESIGN_WIDTH / 2, 110, '⏳ 00:00', {
    fontSize: '24px',
    fontFamily: 'Arial, sans-serif',
    color: '#000'
  }).setOrigin(0.5);

  // Subtitle
  scene.add.text(DESIGN_WIDTH / 2, 160, 'DIVIDE WITH THE NUMBERS TO SOLVE THE ROWS AND COLUMNS.', {
    fontSize: '27px',
    color: '#d91656',
    fontStyle: 'bold',
    fontFamily: 'sans-serif',
  }).setOrigin(0.5);

  // Grid container with teal background - CENTERED
  const gridContainerWidth = 450;
  const gridContainerHeight = 550;
  const gridContainerX = 480;
  const gridContainerY = 540;
  
  // Teal rounded background for grid
  UI.gridBackground = scene.add.graphics();
  UI.gridBackground.fillStyle(0x17a2b8, 1);
  UI.gridBackground.fillRoundedRect(
    gridContainerX - gridContainerWidth / 2,
    gridContainerY - gridContainerHeight / 2,
    gridContainerWidth,
    gridContainerHeight,
    25
  );
  UI.gridBackground.lineStyle(6, 0x0d7a8a);
  UI.gridBackground.strokeRoundedRect(
    gridContainerX - gridContainerWidth / 2,
    gridContainerY - gridContainerHeight / 2,
    gridContainerWidth,
    gridContainerHeight,
    25
  );

  // Cat positioned at TOP, peeking over the edge of teal container
  const catX = gridContainerX;
  const catY = gridContainerY - gridContainerHeight / 2 + 5;
  UI.catImage = scene.add.image(catX, catY, 'cat')
    .setOrigin(0.5, 0.8)
    .setDisplaySize(470, 140)
    .setDepth(1000);

  // Level badge (left side, below cat, above first row)
  const levelX = catX - 150;
  const levelY = gridContainerY - gridContainerHeight / 2 + 40;
  UI.levelBadge = scene.add.image(levelX, levelY, 'levelBadge')
    .setDisplaySize(170, 65)
    .setOrigin(0.4)
    .setTint(0xff3333)
    .setDepth(1000);
  UI.levelText = scene.add.text(levelX, levelY, 'LEVEL 1', {
    fontSize: '21px',
    fontStyle: 'bold',
    color: '#fff',
    fontFamily: 'Arial, sans-serif'
  }).setOrigin(0.5).setDepth(1001);

  // Score badge (right side, below cat, above first row)
  const scoreX = catX + 150;
  const scoreY = gridContainerY - gridContainerHeight / 2 + 45;
  UI.scoreBadge = scene.add.image(scoreX, scoreY, 'levelBadge')
    .setDisplaySize(170, 65)
    .setOrigin(0.5)
    .setTint(0xff3333)
    .setDepth(1000);
  UI.scoreText = scene.add.text(scoreX, scoreY, 'SCORE 0', {
    fontSize: '21px',
    fontStyle: 'bold',
    color: '#fff',
    fontFamily: 'Arial, sans-serif',
    align: 'center'
  }).setOrigin(0.5).setDepth(1001);

  // Grid - positioned inside the teal container
  const cell = 90;
  const gap = 12;
  const gridWidth = cell * 4 + gap * 3;
  const gridLeft = gridContainerX - gridWidth / 2 + cell / 2;
  const gridTop = gridContainerY - gridContainerHeight / 2 + 175;

  UI.gridSlots = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const idx = rcToIndex(r, c);
      const x = gridLeft + c * (cell + gap);
      const y = gridTop + r * (cell + gap);

      const slot = scene.add.image(x, y, 'placement')
        .setDisplaySize(cell, cell)
        .setOrigin(0.5)
        .setDepth(100);

      UI.gridSlots[idx] = { x, y, slot, border: null, tileContainer: null, hint: null };
    }
  }

  // RIGHT PANEL - Rounded rectangle background
  const rightX = 1040;
  const rightY = 560;
  const panelWidth = 220;
  const panelHeight = 600;
  const panelRadius = 35;
  
  // Create orange vertical panel with rounded corners
  UI.orangePanel = scene.add.graphics();
  UI.orangePanel.fillStyle(0xf4a460, 1);
  UI.orangePanel.fillRoundedRect(
    rightX - panelWidth / 2,
    rightY - panelHeight / 2,
    panelWidth,
    panelHeight,
    panelRadius
  );
  
  // Add shadow/border effect
  UI.orangePanel.lineStyle(4, 0xd4843f);
  UI.orangePanel.strokeRoundedRect(
    rightX - panelWidth / 2,
    rightY - panelHeight / 2,
    panelWidth,
    panelHeight,
    panelRadius
  );

  // KEEP section (top of orange panel)
  const keepY = rightY - 210;
  
  UI.keepBg = scene.add.image(rightX, keepY, 'placement')
    .setDisplaySize(150, 150)
    .setOrigin(0.5)
    .setTint(0x22c55e);
  
  // scene.add.rectangle(rightX, keepY, 184, 164)
  //   .setStrokeStyle(6, 0xffffff)
  //   .setOrigin(0.5);

  // KEEP label BELOW the box
  scene.add.text(rightX, keepY + 105, 'KEEP', {
    fontSize: '24px',
    fontStyle: 'bold',
    color: '#17a2b8',
    fontFamily: 'Arial, sans-serif'
  }).setOrigin(0.5);

  // Keep value text (shows inside the box when there's a value)
  UI.keepValueText = scene.add.text(rightX, keepY, '', {
    fontSize: '36px',
    fontStyle: 'bold',
    color: '#fff',
    fontFamily: 'Arial, sans-serif'
  }).setOrigin(0.2).setDepth(4000);

  // Queue container - HORIZONTAL WHITE BOX (middle of orange panel)
  const queueY = rightY - 10;
  const queueBgWidth = 350;
  const queueBgHeight = 130;

  // White background with rounded corners
  UI.queueBgRect = scene.add.graphics();
  UI.queueBgRect.fillStyle(0xffffff, 1);
  UI.queueBgRect.fillRoundedRect(
    rightX - queueBgWidth / 2,
    queueY - queueBgHeight / 2,
    queueBgWidth,
    queueBgHeight,
    18
  );
  UI.queueBgRect.lineStyle(6, 0xcccccc);
  UI.queueBgRect.strokeRoundedRect(
    rightX - queueBgWidth / 2,
    queueY - queueBgHeight / 2,
    queueBgWidth,
    queueBgHeight,
    18
  );

  // Queue tile positions - HORIZONTAL (3 tiles side by side)
  const queueTileSize = 95;
  const queueSpacing = 15;
  const totalQueueWidth = queueTileSize * 3 + queueSpacing * 2;
  const queueStartX = rightX - totalQueueWidth / 2 + queueTileSize / 2;
  
  UI.queueTilePositions = [
    { x: queueStartX, y: queueY },
    { x: queueStartX + queueTileSize + queueSpacing, y: queueY },
    { x: queueStartX + (queueTileSize + queueSpacing) * 2, y: queueY }
  ];
  UI.queueTileSize = queueTileSize;

  // TRASH section (bottom of orange panel)
  const trashY = rightY + 240;
  
  // TRASH label ABOVE the box
  UI.trashLabel = scene.add.text(rightX, trashY - 155, 'TRASH', {
    fontSize: '24px',
    fontStyle: 'bold',
    color: '#dc3545',
    fontFamily: 'Arial, sans-serif'
  }).setOrigin(0.5);

  // Trash box with red background
  UI.trashBg = scene.add.image(rightX, trashY - 70, 'placement')
    .setDisplaySize(145, 145)
    .setOrigin(0.5)
    .setTint(0xff6b6b);

  // scene.add.rectangle(rightX, trashY - 70, 149, 149)
  //   .setStrokeStyle(6, 0xffffff)
  //   .setOrigin(0.5);

  // Trash icon using graphics
  UI.trashIcon = scene.add.graphics();
  const trashIconX = rightX;
  const trashIconY = trashY - 70;
  
  // Draw trash can icon
  UI.trashIcon.lineStyle(4, 0xffffff, 1);
  UI.trashIcon.fillStyle(0xffffff, 1);
  
  // Trash can lid
  UI.trashIcon.fillRect(trashIconX - 30, trashIconY - 35, 60, 6);
  
  // Trash can body (trapezoid shape)
  UI.trashIcon.beginPath();
  UI.trashIcon.moveTo(trashIconX - 25, trashIconY - 25);
  UI.trashIcon.lineTo(trashIconX + 25, trashIconY - 25);
  UI.trashIcon.lineTo(trashIconX + 20, trashIconY + 25);
  UI.trashIcon.lineTo(trashIconX - 20, trashIconY + 25);
  UI.trashIcon.closePath();
  UI.trashIcon.strokePath();
  UI.trashIcon.fillPath();
  
  // Vertical red lines inside trash can
  UI.trashIcon.lineStyle(3, 0xff6b6b, 1);
  UI.trashIcon.beginPath();
  UI.trashIcon.moveTo(trashIconX, trashIconY - 20);
  UI.trashIcon.lineTo(trashIconX, trashIconY + 20);
  UI.trashIcon.strokePath();
  
  UI.trashIcon.beginPath();
  UI.trashIcon.moveTo(trashIconX - 12, trashIconY - 18);
  UI.trashIcon.lineTo(trashIconX - 10, trashIconY + 20);
  UI.trashIcon.strokePath();
  
  UI.trashIcon.beginPath();
  UI.trashIcon.moveTo(trashIconX + 12, trashIconY - 18);
  UI.trashIcon.lineTo(trashIconX + 10, trashIconY + 20);
  UI.trashIcon.strokePath();

  // Trash count BELOW the box with more space
  UI.trashCount = scene.add.text(rightX, trashY + 20, 'X10', {
    fontSize: '26px',
    fontStyle: 'bold',
    color: '#dc3545',
    fontFamily: 'Arial, sans-serif'
  }).setOrigin(0.5);

  // Initialize
  STATE.queue = [randomTileValue(), randomTileValue(), randomTileValue()];
  renderQueue(scene);
  renderGridTiles(scene);
  updateUI();

  // Input handlers
  scene.input.off('dragstart');
  scene.input.off('drag');
  scene.input.off('dragend');

  scene.input.on('dragstart', (pointer, sprite) => {
    if (STATE.paused) return;
    pushUndo();
    sprite.setScale(1.2);
    sprite.setDepth(30000); // Bring to very front while dragging
    if (sprite._label) {
      sprite._label.setScale(1.2);
      sprite._label.setDepth(30001);
    }
  });

  scene.input.on('drag', (pointer, sprite, dragX, dragY) => {
    if (STATE.paused) return;
    // Update sprite position to follow pointer
    sprite.x = dragX;
    sprite.y = dragY;
    if (sprite._label) {
      sprite._label.x = dragX;
      sprite._label.y = dragY;
    }
    
    // Highlight valid drop zones
    highlightValidDropZone(scene, dragX, dragY);
  });

  scene.input.on('dragend', (pointer, sprite) => {
    if (STATE.paused) return;
    
    // Clear highlight
    if (UI.dropHighlight) {
      UI.dropHighlight.destroy();
      UI.dropHighlight = null;
    }
    
    sprite.setScale(1);
    sprite.setDepth(3000 + (sprite.queueIndex || 0) * 2);
    if (sprite._label) {
      sprite._label.setScale(1);
      sprite._label.setDepth(3001 + (sprite.queueIndex || 0) * 2);
    }
    
    handleDrop(scene, pointer, sprite);
    
    // Debug log
    console.log('Grid state after drop:', STATE.grid);
    
    disposeQueueObjects();
    renderQueue(scene);
    renderGridTiles(scene);
    updateUI();
    if (isGameOver()) showGameOver(scene);
  });

  // Keyboard
  scene.input.keyboard.on('keydown-Z', () => { 
    if (!STATE.paused) popUndo(); 
  });
  scene.input.keyboard.on('keydown-R', () => { 
    restartGame(scene); 
  });
  scene.input.keyboard.on('keydown-G', () => {
    STATE.hintsOn = !STATE.hintsOn;
    renderGridTiles(scene);
  });

  // DOM buttons
  document.getElementById('pause-btn').onclick = () => {
    STATE.paused = !STATE.paused;
    const pauseBtn = document.getElementById('pause-btn');
    if (STATE.paused) {
      pauseBtn.innerHTML = '<span style="font-size:32px;color:white;">▶</span>';
      startTime = Date.now() - (Date.now() - startTime);
    } else {
      pauseBtn.innerHTML = '<div class="pause-icon"><div class="pause-bar"></div><div class="pause-bar"></div></div>';
    }
  };

  document.getElementById('help-btn').onclick = () => {
    alert('JUST DIVIDE\n\n🎯 Drag numbers to the grid\n🔄 Equal numbers merge and disappear\n➗ Divisible numbers merge (e.g., 12 ÷ 3 = 4)\n🎨 Clear the board to win!\n\n⌨️ Controls:\nZ = Undo\nR = Restart\nG = Toggle hints');
  };

  document.getElementById('fullscreen-btn').onclick = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
    } else {
      document.exitFullscreen();
    }
  };
}

/* ---------------- Render Queue ---------------- */
function disposeQueueObjects() {
  if (!UI.queueObjects) return;
  for (const o of UI.queueObjects) {
    if (!o) continue;
    if (o.sprite && o.sprite.destroy) o.sprite.destroy();
    if (o.label && o.label.destroy) o.label.destroy();
  }
  UI.queueObjects = [];
}

function renderQueue(scene) {
  disposeQueueObjects();

  if (!Array.isArray(STATE.queue) || STATE.queue.length < 3) {
    STATE.queue = [randomTileValue(), randomTileValue(), randomTileValue()];
  }

  UI.queueObjects = [];
  const positions = UI.queueTilePositions;
  const size = UI.queueTileSize;

  const tileKeys = ['tile_pink', 'tile_purpule', 'tile_blue'];

  for (let i = 0; i < 3; i++) {
    const val = STATE.queue[i];
    if (val == null) continue;

    const key = tileKeys[i];
    const x = positions[i].x;
    const y = positions[i].y;

    const sprite = scene.add.image(x, y, key)
      .setDisplaySize(size, size)
      .setOrigin(0.5);
    
    const label = scene.add.text(x, y, String(val), {
      fontSize: '32px',
      fontStyle: 'bold',
      color: '#fff',
      fontFamily: 'Arial, sans-serif'
    }).setOrigin(0.5);

    sprite.setDepth(3000 + i * 2);
    label.setDepth(3001 + i * 2);

    sprite.tileValue = val;
    sprite.queueIndex = i;
    sprite._label = label;

    const hitW = size + 15;
    const hitH = size + 15;
    sprite.setInteractive(
      new Phaser.Geom.Rectangle(-hitW / 2, -hitH / 2, hitW, hitH),
      Phaser.Geom.Rectangle.Contains
    );

    if (i === 0) {
      scene.input.setDraggable(sprite);
    } else {
      sprite.input.enabled = false;
      sprite.setAlpha(0.7);
    }

    UI.queueObjects.push({ sprite, label });
  }
}

/* ---------------- Handle drop ---------------- */
function handleDrop(scene, pointer, obj) {
  // Get drop position - use the dragged sprite's final position instead of pointer
  const dropX = obj.x;
  const dropY = obj.y;
  const val = obj.tileValue;

  console.log('Tile dropped at:', dropX, dropY);
  console.log('Tile value:', val);

  // Check grid slots - find which slot the tile was dropped on
  let droppedOnGrid = false;
  let closestSlot = null;
  let closestDistance = Infinity;

  // Find the closest slot to the drop position
  for (let i = 0; i < 16; i++) {
    const s = UI.gridSlots[i];
    const distance = Phaser.Math.Distance.Between(dropX, dropY, s.x, s.y);
    
    console.log(`Slot ${i} at (${s.x}, ${s.y}), distance: ${distance}`);
    
    if (distance < closestDistance && distance < 60) { // Within 60px radius
      closestDistance = distance;
      closestSlot = i;
    }
  }

  if (closestSlot !== null) {
    console.log('Closest slot:', closestSlot, 'Current value:', STATE.grid[closestSlot]);
    
    if (STATE.grid[closestSlot] == null) {
      // Valid drop - place tile here
      STATE.queue.shift();
      performMergesStartingAt(closestSlot, val);
      STATE.queue.push(randomTileValue());
      droppedOnGrid = true;
      return;
    } else {
      // Slot already occupied
      console.log('Slot occupied! Cannot place here.');
      return;
    }
  }

  // If not dropped on grid, check KEEP
  if (!droppedOnGrid && UI.keepBg) {
    const keepDistance = Phaser.Math.Distance.Between(dropX, dropY, UI.keepBg.x, UI.keepBg.y);
    if (keepDistance < 100) {
      console.log('Dropped on KEEP');
      const top = STATE.queue[0];
      STATE.queue[0] = STATE.keepVal;
      STATE.keepVal = top;
      if (STATE.queue[0] == null) {
        STATE.queue.shift();
        STATE.queue.push(randomTileValue());
      }
      return;
    }
  }

  // Check TRASH
  if (!droppedOnGrid && UI.trashBg) {
    const trashDistance = Phaser.Math.Distance.Between(dropX, dropY, UI.trashBg.x, UI.trashBg.y);
    if (trashDistance < 100) {
      console.log('Dropped on TRASH');
      if (STATE.trashUses > 0) {
        STATE.trashUses -= 1;
        STATE.queue.shift();
        STATE.queue.push(randomTileValue());
      }
      return;
    }
  }

  console.log('Dropped outside valid areas - tile returns to queue');
}

/* ---------------- Highlight Drop Zone ---------------- */
function highlightValidDropZone(scene, dragX, dragY) {
  // Clear previous highlights
  if (UI.dropHighlight) {
    UI.dropHighlight.destroy();
    UI.dropHighlight = null;
  }
  
  // Find closest slot
  let closestSlot = null;
  let closestDistance = Infinity;
  
  for (let i = 0; i < 16; i++) {
    const s = UI.gridSlots[i];
    const distance = Phaser.Math.Distance.Between(dragX, dragY, s.x, s.y);
    
    if (distance < closestDistance && distance < 60) {
      closestDistance = distance;
      closestSlot = i;
    }
  }
  
  if (closestSlot !== null) {
    const s = UI.gridSlots[closestSlot];
    if (STATE.grid[closestSlot] == null) {
      // Valid drop zone - highlight green
      UI.dropHighlight = scene.add.rectangle(s.x, s.y, 85, 85, 0x00ff00, 0.4)
        .setOrigin(0.5)
        .setDepth(400);
    } else {
      // Occupied - show red
      UI.dropHighlight = scene.add.rectangle(s.x, s.y, 85, 85, 0xff0000, 0.4)
        .setOrigin(0.5)
        .setDepth(400);
    }
  }
}

/* ---------------- Render grid ---------------- */
function renderGridTiles(scene) {
  // Clean up existing tiles
  for (let i = 0; i < 16; i++) {
    const s = UI.gridSlots[i];
    if (s.tileContainer) {
      s.tileContainer.destroy();
      s.tileContainer = null;
    }
    if (s.hint) {
      s.hint.destroy();
      s.hint = null;
    }
  }

  // Render new tiles
  for (let i = 0; i < 16; i++) {
    const val = STATE.grid[i];
    const s = UI.gridSlots[i];
    
    if (val != null) {
      const keys = ['tile_blue', 'tile_orange', 'tile_pink', 'tile_purpule', 'tile_red'];
      const key = keys[val % keys.length];
      
      // Create tile image with proper depth
      const img = scene.add.image(s.x, s.y, key)
        .setDisplaySize(80, 80)
        .setOrigin(0.5)
        .setDepth(500);
      
      // Create number text with higher depth
      const txt = scene.add.text(s.x, s.y, String(val), {
        fontSize: '32px',
        fontStyle: 'bold',
        color: '#fff',
        fontFamily: 'Arial, sans-serif',
        stroke: '#000000',
        strokeThickness: 2
      }).setOrigin(0.5)
        .setDepth(501);
      
      // Store both in container for easy cleanup
      s.tileContainer = scene.add.container(0, 0, [img, txt]);
      s.tileContainer.setDepth(500);
      
      // Add spawn animation
      img.setScale(0.3);
      txt.setScale(0.3);
      
      scene.tweens.add({
        targets: [img, txt],
        scale: 1,
        duration: 200,
        ease: 'Back.easeOut'
      });
      
    } else if (STATE.hintsOn && STATE.queue[0] != null) {
      // Show hint for valid merge positions
      const willMerge = getNeighbors(i).some(n => {
        const nv = STATE.grid[n];
        if (!nv) return false;
        if (nv === STATE.queue[0]) return true;
        const big = Math.max(nv, STATE.queue[0]);
        const small = Math.min(nv, STATE.queue[0]);
        return big % small === 0;
      });
      
      if (willMerge) {
        s.hint = scene.add.rectangle(s.x, s.y, 80, 80, 0xffffff, 0.3)
          .setOrigin(0.5)
          .setDepth(200);
        
        // Pulsing hint animation
        scene.tweens.add({
          targets: s.hint,
          alpha: { from: 0.3, to: 0.1 },
          duration: 600,
          yoyo: true,
          repeat: -1
        });
      }
    }
  }
}

/* ---------------- Update UI ---------------- */
function updateUI() {
  if (UI.levelText) UI.levelText.setText(`LEVEL ${STATE.level}`);
  if (UI.scoreText) UI.scoreText.setText(`SCORE ${STATE.score}`);
  if (UI.trashCount) UI.trashCount.setText(`X${STATE.trashUses}`);
  
  // Update KEEP value display
  if (UI.keepValueText) {
    if (STATE.keepVal) {
      UI.keepValueText.setText(String(STATE.keepVal));
    } else {
      UI.keepValueText.setText('');
    }
  }
}

/* ---------------- Game Over & Restart ---------------- */
function restartGame(scene) {
  STATE.grid = Array(16).fill(null);
  STATE.queue = [randomTileValue(), randomTileValue(), randomTileValue()];
  STATE.keepVal = null;
  STATE.score = 0;
  STATE.level = 1;
  STATE.trashUses = 10;
  STATE.undoStack = [];
  STATE.paused = false;
  startTime = Date.now();
  
  const pauseBtn = document.getElementById('pause-btn');
  pauseBtn.innerHTML = '<div class="pause-icon"><div class="pause-bar"></div><div class="pause-bar"></div></div>';
  
  renderAll(scene);
}

function isGameOver() {
  if (STATE.grid.some(v => v == null)) return false;
  for (let i = 0; i < 16; i++) {
    for (const n of getNeighbors(i)) {
      const a = STATE.grid[i];
      const b = STATE.grid[n];
      if (a == null || b == null) return false;
      if (a === b) return false;
      if (Math.max(a, b) % Math.min(a, b) === 0) return false;
    }
  }
  return true;
}

function showGameOver(scene) {
  const overlay = scene.add.rectangle(DESIGN_WIDTH / 2, DESIGN_HEIGHT / 2, 600, 400, 0x000000, 0.85)
    .setOrigin(0.5);
  
  const txt = scene.add.text(DESIGN_WIDTH / 2, DESIGN_HEIGHT / 2 - 50,
    `GAME OVER\n\nFinal Score: ${STATE.score}\nBest Score: ${STATE.best}`, {
      fontSize: '32px',
      color: '#fff',
      align: 'center',
      fontFamily: 'Arial, sans-serif'
    }).setOrigin(0.5);
  
  const btn = scene.add.text(DESIGN_WIDTH / 2, DESIGN_HEIGHT / 2 + 100, 'RESTART (R)', {
    fontSize: '24px',
    backgroundColor: '#28a745',
    color: '#fff',
    fontFamily: 'Arial, sans-serif',
    padding: { x: 30, y: 15 }
  }).setOrigin(0.5).setInteractive();
  
  btn.on('pointerdown', () => {
    overlay.destroy();
    txt.destroy();
    btn.destroy();
    restartGame(scene);
  });
}

function renderAll(scene) {
  renderQueue(scene);
  renderGridTiles(scene);
  updateUI();
}

/* ---------------- Update (timer) ---------------- */
function update() {
  if (STATE.paused) return;
  
  const elapsed = Math.floor((Date.now() - startTime) / 1000);
  const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const ss = String(elapsed % 60).padStart(2, '0');
  
  if (UI.timerText) {
    UI.timerText.setText(`⏳ ${mm}:${ss}`);
  }
}