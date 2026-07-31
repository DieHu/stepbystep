const GameEngine = require('./engine.js');

const canvas = wx.createCanvas();
const ctx = canvas.getContext('2d');
const sys = wx.getSystemInfoSync();
const W = sys.windowWidth;
const H = sys.windowHeight;
// 使用整数倍 DPR（优先 2），半像素 DPR 是真机文字发糊的主因
const rawDpr = Number(sys.pixelRatio) || 2;
const DPR = rawDpr >= 2.5 ? 3 : 2;

let SAFE_TOP = Math.max(sys.statusBarHeight || 20, 20) + 12;
try {
  const menu = wx.getMenuButtonBoundingClientRect && wx.getMenuButtonBoundingClientRect();
  if (menu && menu.bottom) {
    SAFE_TOP = Math.max(SAFE_TOP, menu.bottom + 10);
  }
} catch (e) {
  SAFE_TOP = Math.max(sys.statusBarHeight || 20, 20) + 24;
}

canvas.width = Math.floor(W * DPR);
canvas.height = Math.floor(H * DPR);
ctx.imageSmoothingEnabled = false;

const COLORS = {
  bg: '#F7F1E3',
  line: '#5D4037',
  title: '#2A1A14',
  subtitle: '#6D4C41',
  btn: '#5D4037',
  btnAlt: '#8D6E63',
  btnText: '#FAFAFA',
  black: '#1A1A1A',
  white: '#FAFAFA',
  win: '#2E7D32',
  lose: '#C62828',
  card: '#FFFBF3',
  cardBorder: '#D7C4A3',
  wash: '#C9B18A'
};

const UI_FONT = 'sans-serif';

const WIN_TITLES = ['你赢了！', '胜利！', '过关！'];
const WIN_SUBS = ['连珠成功，干得漂亮', '这一局下得很稳', '继续挑战下一关吧'];
const LOSE_TITLES = ['你输了', '惜败', '再来一局？'];
const LOSE_SUBS = ['差一步，下次就能赢', '别灰心，再战一盘', '稳住心态，卷土重来'];

let screen = 'home';
let game = new GameEngine();
let buttons = [];
let boardRect = null;
let oppPending = false;
let oppTimer = null;
let resultTitle = '';
let resultSub = '';
let logoImg = null;
let logoReady = false;
let bgCache = null;
let boardGridCache = null;
let boardGridCacheSize = 0;
let appActive = true;
let winCellMap = null;

try {
  logoImg = wx.createImage();
  logoImg.onload = () => {
    logoReady = true;
    if (appActive && screen === 'home') schedulePaint(true);
  };
  logoImg.onerror = () => {
    logoReady = false;
  };
  logoImg.src = 'images/logo.jpg';
} catch (e) {
  logoReady = false;
}

// 恢复原来的楷体风格
let coverFont = 'KaiTi, STKaiti, STLiti, serif';

function warmupFonts() {
  try {
    ctx.save();
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    // 屏外真实绘制，强制字形栅格化，避免首屏糊字
    ctx.globalAlpha = 0.01;
    ctx.fillStyle = '#000';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `bold ${crispFontSize(rpx(70))}px ${coverFont}`;
    ctx.fillText('妙子连珠', -9999, -9999);
    ctx.font = `bold ${crispFontSize(rpx(36))}px ${coverFont}`;
    ctx.fillText('黑白对弈', -9999, -9999);
    ctx.font = `bold ${crispFontSize(34)}px ${UI_FONT}`;
    ctx.fillText('开始对弈规则说明返回首页', -9999, -9999);
    ctx.globalAlpha = 1;
    ctx.restore();
  } catch (e) {}
}

function clearOppTimer() {
  if (oppTimer != null) {
    clearTimeout(oppTimer);
    oppTimer = null;
  }
  oppPending = false;
}

function invalidateWinCellMap() {
  winCellMap = null;
}

function rebuildWinCellMap() {
  winCellMap = Object.create(null);
  if (!game.winLine) return;
  for (let k = 0; k < game.winLine.length; k++) {
    const [i, j] = game.winLine[k];
    winCellMap[i * 15 + j] = 1;
  }
}

function releaseBoardCaches() {
  boardGridCache = null;
  boardGridCacheSize = 0;
  boardRect = null;
  buttons = [];
  invalidateWinCellMap();
  resultTitle = '';
  resultSub = '';
}

function resetGameState() {
  clearOppTimer();
  game.reset();
  releaseBoardCaches();
}

// 返回首页 / 切后台：停掉对局任务，释放对局相关内存
function killGameSession(keepHomeBg) {
  clearOppTimer();
  game.reset();
  releaseBoardCaches();
  if (!keepHomeBg) {
    bgCache = null;
  }
}

function rpx(r) {
  return r * W / 750;
}

// 对齐到物理像素，避免半像素采样导致发糊
function px(n) {
  return Math.round(Number(n) * DPR) / DPR;
}

function crispFontSize(size) {
  // 字号也按物理像素取整，再换回逻辑像素
  return Math.max(12, Math.round(Number(size) * DPR) / DPR);
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function addButton(id, x, y, w, h, text, style) {
  buttons.push({
    id,
    x: px(x),
    y: px(y),
    w: px(w),
    h: px(h),
    text,
    style: style || 'primary'
  });
}

function roundRect(x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawButton(btn) {
  const fill = btn.style === 'alt' ? COLORS.btnAlt : COLORS.btn;
  roundRect(btn.x, btn.y, btn.w, btn.h, btn.h / 2);
  ctx.fillStyle = fill;
  ctx.fill();

  const fontSize = crispFontSize(Math.max(15, btn.h * 0.4));
  ctx.fillStyle = COLORS.btnText;
  ctx.font = `bold ${fontSize}px ${UI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.fillText(btn.text, px(btn.x + btn.w / 2), px(btn.y + btn.h / 2));
}

function drawText(text, x, y, size, color, align, fontFamily, weight) {
  const fontSize = crispFontSize(size);
  const family = fontFamily || UI_FONT;
  const bold = weight ? `${weight} ` : 'bold ';
  ctx.fillStyle = color;
  ctx.font = `${bold}${fontSize}px ${family}`;
  ctx.textAlign = align || 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillText(text, px(x), px(y));
}

function drawCoverText(text, centerX, y, size, color, letterSpacing, shadow, weight) {
  const fontSize = crispFontSize(size);
  const spacing = Math.round((letterSpacing || 0) * DPR) / DPR;
  const w = weight || 'bold';
  ctx.font = `${w} ${fontSize}px ${coverFont}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;

  let totalWidth = 0;
  for (let i = 0; i < text.length; i++) {
    totalWidth += ctx.measureText(text[i]).width;
    if (i < text.length - 1) totalWidth += spacing;
  }

  let x = px(centerX - totalWidth / 2);
  const yy = px(y);

  // 不用阴影，保证首屏文字锐利
  ctx.fillStyle = color;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    ctx.fillText(ch, x, yy);
    x = px(x + ctx.measureText(ch).width + spacing);
  }
}

function drawStone(cx, cy, r, color) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = color === 1 ? COLORS.black : COLORS.white;
  ctx.fill();
  if (color === 2) {
    ctx.strokeStyle = '#BDBDBD';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
}

function drawChineseBgTo(target) {
  const g = target.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#FBF6EA');
  g.addColorStop(0.45, '#F3EAD8');
  g.addColorStop(1, '#E8DCC6');
  target.fillStyle = g;
  target.fillRect(0, 0, W, H);

  target.save();
  target.globalAlpha = 0.035;
  target.strokeStyle = '#8D6E63';
  target.lineWidth = 1;
  const step = 36;
  for (let x = 0; x < W; x += step) {
    target.beginPath();
    target.moveTo(x, 0);
    target.lineTo(x, H);
    target.stroke();
  }
  for (let y = 0; y < H; y += step) {
    target.beginPath();
    target.moveTo(0, y);
    target.lineTo(W, y);
    target.stroke();
  }
  target.restore();

  const washes = [
    [W * 0.18, H * 0.16, W * 0.36, 0.7],
    [W * 0.86, H * 0.22, W * 0.3, 0.55],
    [W * 0.78, H * 0.82, W * 0.38, 0.6],
    [W * 0.16, H * 0.78, W * 0.28, 0.45]
  ];
  washes.forEach(([cx, cy, radius, alpha]) => {
    for (let i = 6; i >= 1; i--) {
      const t = i / 6;
      target.beginPath();
      target.arc(cx + (i % 2) * 3 - 1, cy + (i % 3) - 1, radius * (0.5 + t * 0.55), 0, Math.PI * 2);
      target.fillStyle = `rgba(166, 124, 82, ${alpha * (0.05 + t * 0.07)})`;
      target.fill();
    }
  });

  const vg = target.createRadialGradient(W / 2, H * 0.42, W * 0.15, W / 2, H * 0.5, W * 0.95);
  vg.addColorStop(0, 'rgba(255,251,240,0)');
  vg.addColorStop(1, 'rgba(140,110,80,0.12)');
  target.fillStyle = vg;
  target.fillRect(0, 0, W, H);
}

function ensureBgCache() {
  if (bgCache) return bgCache;
  try {
    const off = wx.createCanvas();
    off.width = Math.floor(W * DPR);
    off.height = Math.floor(H * DPR);
    const octx = off.getContext('2d');
    octx.scale(DPR, DPR);
    drawChineseBgTo(octx);
    bgCache = off;
  } catch (e) {
    bgCache = null;
  }
  return bgCache;
}

function drawChineseBg() {
  const cache = ensureBgCache();
  if (cache) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(cache, 0, 0, canvas.width, canvas.height);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    return;
  }
  drawChineseBgTo(ctx);
}

function drawGameBg() {
  // 对局页只用纯色底，避免每步重绘水墨背景
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, H);
}

function drawLogoMark(cx, cy, size) {
  const r = size / 2;
  // LOGO 已有水墨边，不再每帧叠画多层晕染
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  if (logoReady && logoImg) {
    ctx.drawImage(logoImg, cx - r, cy - r, size, size);
  } else {
    ctx.fillStyle = '#F7F1E3';
    ctx.fillRect(cx - r, cy - r, size, size);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, r - 0.5, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(93, 64, 55, 0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function renderHome() {
  const logoSize = Math.min(W * 0.5, H * 0.26);
  const logoY = SAFE_TOP + rpx(24) + logoSize / 2;
  drawLogoMark(W / 2, logoY, logoSize);

  const titleY = logoY + logoSize / 2 + rpx(52);
  drawCoverText('妙子连珠', W / 2, titleY, rpx(70), COLORS.title, rpx(10), null, 'bold');

  const subY = titleY + rpx(70);
  drawCoverText('黑白对弈', W / 2, subY, rpx(36), COLORS.subtitle, rpx(10), null, 'bold');

  const divY = subY + rpx(48);
  ctx.strokeStyle = 'rgba(93, 64, 55, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(W * 0.28, divY);
  ctx.lineTo(W * 0.42, divY);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W * 0.58, divY);
  ctx.lineTo(W * 0.72, divY);
  ctx.stroke();
  drawStone(W * 0.46, divY, rpx(8), 1);
  drawStone(W * 0.54, divY, rpx(8), 2);

  const tagY = divY + rpx(44);
  drawText('黑白对弈 · 连珠制胜', W / 2, tagY, rpx(24), '#8D6E63', 'center', UI_FONT, '600');

  const bw = rpx(320);
  const bh = rpx(84);
  const btnTop = Math.min(H * 0.74, tagY + rpx(64));
  addButton('start', (W - bw) / 2, btnTop, bw, bh, '开始对弈');
  addButton('rules', (W - bw) / 2, btnTop + bh + rpx(28), bw, bh, '规则说明', 'alt');
}

function renderRules() {
  drawCoverText('妙子连珠 · 规则', W / 2, SAFE_TOP + rpx(70), rpx(44), COLORS.title, rpx(10), null, 'bold');

  const cardW = W * 0.82;
  const cardH = H * 0.38;
  const cardX = (W - cardW) / 2;
  const cardY = H * 0.28;
  roundRect(cardX, cardY, cardW, cardH, 20);
  ctx.fillStyle = COLORS.card;
  ctx.fill();
  ctx.strokeStyle = COLORS.cardBorder;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const lines = [
    '1. 先手黑棋，后手白棋。',
    '2. 轮流落子，同色连续五格即胜。',
    '3. 棋盘为 15×15 格。',
    '4. 本局你执黑棋先行。'
  ];
  const lineSize = Math.max(17, Math.round(rpx(32)));
  const lineGap = Math.round(rpx(52));
  lines.forEach((line, idx) => {
    drawText(line, W / 2, cardY + rpx(70) + idx * lineGap, lineSize, COLORS.subtitle, 'center', UI_FONT, '500');
  });

  const bw = rpx(320);
  const bh = rpx(84);
  addButton('backHome', (W - bw) / 2, H * 0.78, bw, bh, '返回首页');
}

function getBoardLayout() {
  // 紧凑布局：提示下移贴近棋盘；胜负时底部留出结果条空间
  const statusBlock = rpx(72);
  const gapStatusBoard = rpx(12);
  const gapBoardBtn = rpx(12);
  const btnH = game.gameOver ? rpx(168) : rpx(72);
  const bottomPad = rpx(24);

  const statusTop = SAFE_TOP + rpx(48);
  const boardTop = statusTop + statusBlock + gapStatusBoard;
  const maxBoard = H - boardTop - gapBoardBtn - btnH - bottomPad;
  const size = Math.min(W * 0.9, maxBoard);
  const x = (W - size) / 2;
  const y = boardTop;
  const btnY = y + size + gapBoardBtn;
  return {
    x,
    y,
    size,
    top: boardTop,
    bottom: y + size,
    statusTop,
    btnY,
    btnH
  };
}

function isWinCell(i, j) {
  if (!game.winLine) return false;
  if (!winCellMap) rebuildWinCellMap();
  return !!winCellMap[i * 15 + j];
}

function ensureBoardGridCache(size) {
  const key = Math.round(size);
  if (boardGridCache && boardGridCacheSize === key) return boardGridCache;
  try {
    const pxSize = Math.max(2, Math.floor(size * DPR));
    const off = wx.createCanvas();
    off.width = pxSize;
    off.height = pxSize;
    const octx = off.getContext('2d');
    octx.setTransform(DPR, 0, 0, DPR, 0, 0);
    octx.fillStyle = '#F3EAD8';
    octx.fillRect(0, 0, size, size);
    octx.strokeStyle = COLORS.line;
    octx.lineWidth = 1;
    const grid = size / 15;
    for (let i = 0; i < 15; i++) {
      const yy = grid / 2 + i * grid;
      const xx = grid / 2 + i * grid;
      octx.beginPath();
      octx.moveTo(grid / 2, yy);
      octx.lineTo(size - grid / 2, yy);
      octx.stroke();
      octx.beginPath();
      octx.moveTo(xx, grid / 2);
      octx.lineTo(xx, size - grid / 2);
      octx.stroke();
    }
    boardGridCache = off;
    boardGridCacheSize = key;
  } catch (e) {
    boardGridCache = null;
    boardGridCacheSize = 0;
  }
  return boardGridCache;
}

function drawBoard() {
  const { x, y, size } = getBoardLayout();
  boardRect = { x, y, size };
  const grid = size / 15;

  ctx.fillStyle = '#F3EAD8';
  roundRect(x - 6, y - 6, size + 12, size + 12, 12);
  ctx.fill();
  ctx.strokeStyle = '#D6C4A8';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const gridCache = ensureBoardGridCache(size);
  if (gridCache) {
    ctx.drawImage(gridCache, x, y, size, size);
  } else {
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 1;
    for (let i = 0; i < 15; i++) {
      const yy = y + grid / 2 + i * grid;
      const xx = x + grid / 2 + i * grid;
      ctx.beginPath();
      ctx.moveTo(x + grid / 2, yy);
      ctx.lineTo(x + size - grid / 2, yy);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(xx, y + grid / 2);
      ctx.lineTo(xx, y + size - grid / 2);
      ctx.stroke();
    }
  }

  if (game.gameOver && game.winLine && game.winLine.length >= 2) {
    const line = game.winLine;
    const [si, sj] = line[0];
    const [ei, ej] = line[line.length - 1];
    ctx.beginPath();
    ctx.moveTo(x + grid / 2 + sj * grid, y + grid / 2 + si * grid);
    ctx.lineTo(x + grid / 2 + ej * grid, y + grid / 2 + ei * grid);
    ctx.strokeStyle = 'rgba(255, 160, 0, 0.85)';
    ctx.lineWidth = Math.max(3, grid * 0.2);
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  for (let i = 0; i < 15; i++) {
    for (let j = 0; j < 15; j++) {
      const val = game.board[i][j];
      if (val === 0) continue;
      const cx = x + grid / 2 + j * grid;
      const cy = y + grid / 2 + i * grid;
      const r = grid * 0.4;
      const winCell = isWinCell(i, j);

      if (winCell) {
        ctx.beginPath();
        ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 193, 7, 0.4)';
        ctx.fill();
      }

      drawStone(cx, cy, r, val);

      if (winCell) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = '#FF9800';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else if (game.oppLastMove && game.oppLastMove[0] === i && game.oppLastMove[1] === j && !game.gameOver) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = '#E53935';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }
}

function drawStatusBar() {
  const layout = getBoardLayout();
  const y = layout.statusTop + rpx(18);
  let status;
  if (!game.gameStarted) {
    status = '请选择关卡';
  } else if (game.gameOver) {
    status = game.winner === 1 ? '你赢了' : '你输了';
  } else if (game.currentPlayer === 1) {
    status = '⚫ 轮到黑棋';
  } else {
    status = '⚪ 轮到白棋';
  }

  const statusSize = Math.max(18, Math.round(rpx(34)));
  const statusColor = game.gameOver
    ? (game.winner === 1 ? COLORS.win : COLORS.lose)
    : COLORS.title;
  drawText(status, W / 2, y, statusSize, statusColor, 'center', UI_FONT, 'bold');

  if (game.gameStarted) {
    drawText(`第 ${game.level} 关`, W / 2, y + rpx(36), Math.max(14, Math.round(rpx(26))), COLORS.subtitle, 'center', UI_FONT, '500');
  }
}

function drawResultModal() {
  if (!game.gameOver || !game.gameStarted) return;

  const isWin = game.winner === 1;
  const layout = getBoardLayout();
  const title = resultTitle || (isWin ? pick(WIN_TITLES) : pick(LOSE_TITLES));
  const sub = resultSub || (isWin ? pick(WIN_SUBS) : pick(LOSE_SUBS));
  resultTitle = title;
  resultSub = sub;

  // 结果条放在棋盘下方，不遮挡棋盘
  const cardW = Math.min(W * 0.92, layout.size + 12);
  const cardH = layout.btnH;
  const cardX = (W - cardW) / 2;
  const cardY = layout.btnY;
  const pad = rpx(16);
  const bh = rpx(64);

  roundRect(cardX, cardY, cardW, cardH, 18);
  ctx.fillStyle = COLORS.card;
  ctx.fill();
  ctx.strokeStyle = isWin ? '#A5D6A7' : '#EF9A9A';
  ctx.lineWidth = 2;
  ctx.stroke();

  const titleColor = isWin ? COLORS.win : COLORS.lose;
  drawText(title, W / 2, cardY + pad + rpx(22), rpx(36), titleColor, 'center', UI_FONT, 'bold');
  drawText(sub, W / 2, cardY + pad + rpx(54), rpx(24), COLORS.subtitle, 'center', UI_FONT, '500');

  const bw = rpx(210);
  const gap = rpx(18);
  const by = cardY + cardH - pad - bh;

  if (isWin && game.level < 2) {
    addButton('nextLevel', (W - bw * 2 - gap) / 2, by, bw, bh, '下一关');
    addButton('restart', (W - bw * 2 - gap) / 2 + bw + gap, by, bw, bh, '再来一局', 'alt');
  } else {
    addButton('restart', (W - bw * 2 - gap) / 2, by, bw, bh, '再来一局');
    addButton('backHome', (W - bw * 2 - gap) / 2 + bw + gap, by, bw, bh, '返回首页', 'alt');
  }
}

function renderGame() {
  drawStatusBar();

  if (!game.gameStarted) {
    const layout = getBoardLayout();
    ctx.fillStyle = '#F3EAD8';
    roundRect(layout.x - 6, layout.y - 6, layout.size + 12, layout.size + 12, 12);
    ctx.fill();

    const panelW = Math.min(W * 0.78, layout.size * 0.86);
    const panelH = rpx(300);
    const panelX = (W - panelW) / 2;
    const panelY = layout.y + (layout.size - panelH) / 2;
    roundRect(panelX, panelY, panelW, panelH, 20);
    ctx.fillStyle = COLORS.card;
    ctx.fill();
    ctx.strokeStyle = COLORS.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    drawText('请选择关卡', W / 2, panelY + rpx(64), rpx(34), COLORS.title, 'center', UI_FONT, 'bold');
    const bw = rpx(260);
    const bh = rpx(72);
    addButton('level1', (W - bw) / 2, panelY + rpx(110), bw, bh, '第 1 关');
    addButton('level2', (W - bw) / 2, panelY + rpx(198), bw, bh, '第 2 关', 'alt');

    const backW = rpx(240);
    addButton('backHome', (W - backW) / 2, layout.btnY, backW, layout.btnH, '返回首页', 'alt');
    return;
  }

  drawBoard();

  const layout = getBoardLayout();
  const bw = rpx(240);
  const gap = rpx(20);
  const by = layout.btnY;
  const bh = layout.btnH;

  if (game.gameOver) {
    drawResultModal();
  } else if (game.undoCount > 0) {
    addButton('undo', (W - bw * 2 - gap) / 2, by, bw, bh, `悔棋(${game.undoCount})`);
    addButton('backHome', (W - bw * 2 - gap) / 2 + bw + gap, by, bw, bh, '返回首页', 'alt');
  } else {
    addButton('backHome', (W - bw) / 2, by, bw, bh, '返回首页', 'alt');
  }
}

function render() {
  if (!appActive) return;
  prepareCanvas();
  buttons = [];
  boardRect = null;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;

  if (screen === 'game') {
    drawGameBg();
  } else {
    drawChineseBg();
  }

  switch (screen) {
    case 'home':
      renderHome();
      break;
    case 'rules':
      renderRules();
      break;
    case 'game':
      renderGame();
      break;
    default:
      break;
  }

  buttons.forEach(drawButton);
}

function hitButton(x, y) {
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id;
  }
  return null;
}

function touchToGrid(x, y) {
  if (!boardRect || !game.gameStarted || game.gameOver) return null;
  const { x: bx, y: by, size } = boardRect;
  if (x < bx || x > bx + size || y < by || y > by + size) return null;
  const grid = size / 15;
  const j = Math.floor((x - bx - grid / 2) / grid + 0.5);
  const i = Math.floor((y - by - grid / 2) / grid + 0.5);
  if (i < 0 || i >= 15 || j < 0 || j >= 15) return null;
  return [i, j];
}

function prepareResultCopy() {
  const isWin = game.winner === 1;
  resultTitle = isWin ? pick(WIN_TITLES) : pick(LOSE_TITLES);
  resultSub = isWin ? pick(WIN_SUBS) : pick(LOSE_SUBS);
  rebuildWinCellMap();
}

function handleAction(id) {
  switch (id) {
    case 'start':
      clearOppTimer();
      screen = 'game';
      resetGameState();
      break;
    case 'rules':
      clearOppTimer();
      screen = 'rules';
      break;
    case 'backHome':
      screen = 'home';
      killGameSession(true);
      break;
    case 'level1':
      clearOppTimer();
      game.startLevel(1);
      resultTitle = '';
      resultSub = '';
      invalidateWinCellMap();
      break;
    case 'level2':
      clearOppTimer();
      game.startLevel(2);
      resultTitle = '';
      resultSub = '';
      invalidateWinCellMap();
      break;
    case 'undo':
      if (game.undo()) {
        invalidateWinCellMap();
        render();
      }
      return;
    case 'restart': {
      clearOppTimer();
      const level = game.level || 1;
      game.reset();
      game.startLevel(level);
      resultTitle = '';
      resultSub = '';
      invalidateWinCellMap();
      break;
    }
    case 'nextLevel': {
      clearOppTimer();
      const next = Math.min(2, (game.level || 1) + 1);
      game.reset();
      game.startLevel(next);
      resultTitle = '';
      resultSub = '';
      invalidateWinCellMap();
      break;
    }
    default:
      break;
  }
  render();
}

function handleTouch(x, y) {
  if (!appActive || oppPending) return;
  const btnId = hitButton(x, y);
  if (btnId) {
    handleAction(btnId);
    return;
  }

  if (screen !== 'game' || !game.gameStarted || game.gameOver) return;
  const grid = touchToGrid(x, y);
  if (!grid) return;

  const moved = game.playerMove(grid[0], grid[1]);
  if (!moved) return;
  if (game.gameOver) prepareResultCopy();
  render();

  if (!game.gameOver && game.currentPlayer === 2) {
    clearOppTimer();
    oppPending = true;
    oppTimer = setTimeout(() => {
      oppTimer = null;
      if (!appActive || screen !== 'game' || game.gameOver) {
        oppPending = false;
        return;
      }
      game.opponentMove();
      oppPending = false;
      if (game.gameOver) prepareResultCopy();
      render();
    }, 280);
  }
}

function onTouchStart(e) {
  if (!e.touches || !e.touches.length) return;
  handleTouch(e.touches[0].clientX, e.touches[0].clientY);
}

wx.onTouchStart(onTouchStart);

wx.onHide(() => {
  appActive = false;
  // 切后台：只停掉程序方落子定时任务，避免后台继续算导致发热；保留对局进度
  clearOppTimer();
});

wx.onShow(() => {
  appActive = true;
  schedulePaint(true);
});

// 小游戏退出前释放全部缓存与对局状态
if (typeof wx.onUnload === 'function') {
  wx.onUnload(() => {
    appActive = false;
    killGameSession(false);
  });
}

// 系统内存告警时主动丢掉离屏缓存
if (typeof wx.onMemoryWarning === 'function') {
  wx.onMemoryWarning(() => {
    clearOppTimer();
    bgCache = null;
    boardGridCache = null;
    boardGridCacheSize = 0;
  });
}

function prepareCanvas() {
  const w = Math.floor(W * DPR);
  const h = Math.floor(H * DPR);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    bgCache = null;
    boardGridCache = null;
    boardGridCacheSize = 0;
  }
}

function schedulePaint(force) {
  if (!appActive && !force) return;
  prepareCanvas();
  warmupFonts();
  render();
}

function boot() {
  prepareCanvas();
  try {
    ensureBgCache();
  } catch (e) {}
  warmupFonts();

  // 等两帧后再首绘：保证首页一开始就是清晰字
  const firstPaint = () => {
    if (!appActive) return;
    warmupFonts();
    render();
  };

  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      warmupFonts();
      requestAnimationFrame(firstPaint);
    });
  } else {
    firstPaint();
  }
  setTimeout(firstPaint, 160);
}

boot();
