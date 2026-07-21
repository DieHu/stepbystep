const Gomoku = require('./gomoku.js');

const canvas = wx.createCanvas();
const ctx = canvas.getContext('2d');
const sys = wx.getSystemInfoSync();
const W = sys.windowWidth;
const H = sys.windowHeight;
const DPR = Math.max(sys.pixelRatio || 2, 2);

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
ctx.scale(DPR, DPR);
ctx.imageSmoothingEnabled = true;
if (ctx.imageSmoothingQuality) ctx.imageSmoothingQuality = 'high';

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
const WIN_SUBS = ['五子连珠，干得漂亮', '这一局下得很稳', '继续挑战下一关吧'];
const LOSE_TITLES = ['你输了', '惜败', '再来一局？'];
const LOSE_SUBS = ['差一步，下次就能赢', '别灰心，再战一盘', '稳住心态，卷土重来'];

let screen = 'home';
let gomoku = new Gomoku();
let buttons = [];
let boardRect = null;
let aiPending = false;
let resultAnim = 0;
let resultTitle = '';
let resultSub = '';
let logoImg = null;
let logoReady = false;

try {
  logoImg = wx.createImage();
  logoImg.onload = () => {
    logoReady = true;
    if (screen === 'home') render();
  };
  logoImg.onerror = () => {
    logoReady = false;
  };
  logoImg.src = 'images/logo.jpg';
} catch (e) {
  logoReady = false;
}

let coverFont = 'KaiTi, STKaiti, STLiti, serif';

function rpx(r) {
  return r * W / 750;
}

function px(n) {
  return Math.round(n);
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

  const fontSize = Math.max(15, Math.round(btn.h * 0.4));
  ctx.fillStyle = COLORS.btnText;
  ctx.font = `bold ${fontSize}px ${UI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(btn.text, px(btn.x + btn.w / 2), px(btn.y + btn.h / 2));
}

function drawText(text, x, y, size, color, align, fontFamily, weight) {
  const fontSize = Math.max(14, Math.round(size));
  const family = fontFamily || UI_FONT;
  const bold = weight ? `${weight} ` : '';
  ctx.fillStyle = color;
  ctx.font = `${bold}${fontSize}px ${family}`;
  ctx.textAlign = align || 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, px(x), px(y));
}

function drawCoverText(text, centerX, y, size, color, letterSpacing, shadow) {
  const fontSize = Math.max(18, Math.round(size));
  const spacing = Math.round(letterSpacing || 0);
  ctx.font = `${fontSize}px ${coverFont}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  if (shadow) {
    ctx.shadowColor = shadow.color;
    ctx.shadowOffsetX = Math.round(shadow.offsetX || 0);
    ctx.shadowOffsetY = Math.round(shadow.offsetY || 0);
    ctx.shadowBlur = Math.round(shadow.blur || 0);
  }

  let totalWidth = 0;
  for (let i = 0; i < text.length; i++) {
    totalWidth += ctx.measureText(text[i]).width;
    if (i < text.length - 1) totalWidth += spacing;
  }

  let x = Math.round(centerX - totalWidth / 2);
  const yy = px(y);
  ctx.fillStyle = color;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    ctx.fillText(ch, x, yy);
    x = Math.round(x + ctx.measureText(ch).width + spacing);
  }

  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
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

function drawInkWash(cx, cy, radius, alpha) {
  ctx.save();
  const steps = 6;
  for (let i = steps; i >= 1; i--) {
    const t = i / steps;
    ctx.beginPath();
    ctx.arc(cx + (i % 2) * 3 - 1, cy + (i % 3) - 1, radius * (0.5 + t * 0.55), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(166, 124, 82, ${alpha * (0.05 + t * 0.07)})`;
    ctx.fill();
  }
  ctx.restore();
}

function drawPaperTexture() {
  ctx.save();
  ctx.globalAlpha = 0.035;
  ctx.strokeStyle = '#8D6E63';
  ctx.lineWidth = 1;
  const step = 28;
  for (let x = 0; x < W; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y < H; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawChineseBg() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#FBF6EA');
  g.addColorStop(0.45, '#F3EAD8');
  g.addColorStop(1, '#E8DCC6');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  drawPaperTexture();
  drawInkWash(W * 0.18, H * 0.16, W * 0.36, 0.7);
  drawInkWash(W * 0.86, H * 0.22, W * 0.3, 0.55);
  drawInkWash(W * 0.78, H * 0.82, W * 0.38, 0.6);
  drawInkWash(W * 0.16, H * 0.78, W * 0.28, 0.45);

  const vg = ctx.createRadialGradient(W / 2, H * 0.42, W * 0.15, W / 2, H * 0.5, W * 0.95);
  vg.addColorStop(0, 'rgba(255,251,240,0)');
  vg.addColorStop(1, 'rgba(140,110,80,0.12)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
}

function drawLogoMark(cx, cy, size) {
  const r = size / 2;
  drawInkWash(cx, cy, r * 1.15, 0.85);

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
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 2;
    ctx.stroke();
    const board = size * 0.55;
    const x = cx - board / 2;
    const y = cy - board / 2;
    const n = 10;
    const grid = board / (n - 1);
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 1;
    for (let i = 0; i < n; i++) {
      ctx.beginPath();
      ctx.moveTo(x, y + i * grid);
      ctx.lineTo(x + board, y + i * grid);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + i * grid, y);
      ctx.lineTo(x + i * grid, y + board);
      ctx.stroke();
    }
    [[4, 4, 1], [5, 5, 2], [5, 4, 2], [4, 5, 1], [6, 5, 2], [5, 6, 1], [6, 6, 2], [4, 6, 2]]
      .forEach(([i, j, c]) => drawStone(x + j * grid, y + i * grid, grid * 0.38, c));
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(93, 64, 55, 0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(166, 124, 82, 0.35)';
  ctx.lineWidth = 4;
  ctx.stroke();
}

function drawHomeAtmosphere() {
  drawChineseBg();
}

function renderHome() {
  const logoSize = Math.min(W * 0.52, H * 0.28);
  const logoY = SAFE_TOP + rpx(20) + logoSize / 2;
  drawLogoMark(W / 2, logoY, logoSize);

  // 标题区拉开间距，避免文字挤在一起
  const titleY = logoY + logoSize / 2 + rpx(56);
  drawCoverText('妙子连珠', W / 2, titleY, rpx(76), COLORS.title, rpx(14), {
    color: 'rgba(62, 39, 35, 0.16)',
    offsetX: 0,
    offsetY: rpx(3),
    blur: rpx(4)
  });

  const subY = titleY + rpx(78);
  drawCoverText('五子棋', W / 2, subY, rpx(40), COLORS.subtitle, rpx(12));

  const divY = subY + rpx(52);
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

  const tagY = divY + rpx(48);
  drawText('黑白对弈 · 连珠制胜', W / 2, tagY, rpx(26), '#8D6E63', 'center', UI_FONT, '500');

  const bw = rpx(320);
  const bh = rpx(84);
  const btnTop = Math.min(H * 0.74, tagY + rpx(70));
  addButton('start', (W - bw) / 2, btnTop, bw, bh, '开始对弈');
  addButton('rules', (W - bw) / 2, btnTop + bh + rpx(28), bw, bh, '规则说明', 'alt');
}

function renderRules() {
  drawCoverText('妙子连珠 · 规则', W / 2, SAFE_TOP + rpx(70), rpx(48), COLORS.title, rpx(6));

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
    '2. 轮流落子，五子连珠即胜。',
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
  const btnH = gomoku.gameOver ? rpx(168) : rpx(72);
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
  if (!gomoku.winLine) return false;
  return gomoku.winLine.some(([wi, wj]) => wi === i && wj === j);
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

  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 1.2;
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

  // 五子连珠高亮连线
  if (gomoku.gameOver && gomoku.winLine && gomoku.winLine.length >= 2) {
    const line = gomoku.winLine;
    const [si, sj] = line[0];
    const [ei, ej] = line[line.length - 1];
    ctx.beginPath();
    ctx.moveTo(x + grid / 2 + sj * grid, y + grid / 2 + si * grid);
    ctx.lineTo(x + grid / 2 + ej * grid, y + grid / 2 + ei * grid);
    ctx.strokeStyle = 'rgba(255, 160, 0, 0.85)';
    ctx.lineWidth = Math.max(4, grid * 0.22);
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  for (let i = 0; i < 15; i++) {
    for (let j = 0; j < 15; j++) {
      const val = gomoku.board[i][j];
      if (val === 0) continue;
      const cx = x + grid / 2 + j * grid;
      const cy = y + grid / 2 + i * grid;
      const r = grid * 0.4;
      const winCell = isWinCell(i, j);

      if (winCell) {
        ctx.beginPath();
        ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 193, 7, 0.45)';
        ctx.fill();
      }

      drawStone(cx, cy, r, val);

      if (winCell) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = '#FF9800';
        ctx.lineWidth = 3;
        ctx.stroke();
        // 中心星点标记
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(2, r * 0.18), 0, Math.PI * 2);
        ctx.fillStyle = '#FFC107';
        ctx.fill();
      } else if (gomoku.aiLastMove && gomoku.aiLastMove[0] === i && gomoku.aiLastMove[1] === j && !gomoku.gameOver) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = '#E53935';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }
  }
}

function drawStatusBar() {
  const layout = getBoardLayout();
  const y = layout.statusTop + rpx(18);
  let status;
  if (!gomoku.gameStarted) {
    status = '请选择关卡';
  } else if (gomoku.gameOver) {
    status = gomoku.winner === 1 ? '你赢了' : '你输了';
  } else if (gomoku.currentPlayer === 1) {
    status = '⚫ 轮到黑棋';
  } else {
    status = '⚪ 轮到白棋';
  }

  const statusSize = Math.max(18, Math.round(rpx(34)));
  const statusColor = gomoku.gameOver
    ? (gomoku.winner === 1 ? COLORS.win : COLORS.lose)
    : COLORS.title;
  drawText(status, W / 2, y, statusSize, statusColor, 'center', UI_FONT, 'bold');

  if (gomoku.gameStarted) {
    drawText(`第 ${gomoku.level} 关`, W / 2, y + rpx(36), Math.max(14, Math.round(rpx(26))), COLORS.subtitle, 'center', UI_FONT, '500');
  }
}

function drawResultModal() {
  if (!gomoku.gameOver || !gomoku.gameStarted) return;

  const isWin = gomoku.winner === 1;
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

  if (isWin && gomoku.level < 2) {
    addButton('nextLevel', (W - bw * 2 - gap) / 2, by, bw, bh, '下一关');
    addButton('restart', (W - bw * 2 - gap) / 2 + bw + gap, by, bw, bh, '再来一局', 'alt');
  } else {
    addButton('restart', (W - bw * 2 - gap) / 2, by, bw, bh, '再来一局');
    addButton('backHome', (W - bw * 2 - gap) / 2 + bw + gap, by, bw, bh, '返回首页', 'alt');
  }
}

function renderGame() {
  drawStatusBar();

  if (!gomoku.gameStarted) {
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

  if (gomoku.gameOver) {
    drawResultModal();
  } else if (gomoku.undoCount > 0) {
    addButton('undo', (W - bw * 2 - gap) / 2, by, bw, bh, `悔棋(${gomoku.undoCount})`);
    addButton('backHome', (W - bw * 2 - gap) / 2 + bw + gap, by, bw, bh, '返回首页', 'alt');
  } else {
    addButton('backHome', (W - bw) / 2, by, bw, bh, '返回首页', 'alt');
  }
}

function render() {
  buttons = [];
  boardRect = null;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawChineseBg();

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
  if (!boardRect || !gomoku.gameStarted || gomoku.gameOver) return null;
  const { x: bx, y: by, size } = boardRect;
  if (x < bx || x > bx + size || y < by || y > by + size) return null;
  const grid = size / 15;
  const j = Math.floor((x - bx - grid / 2) / grid + 0.5);
  const i = Math.floor((y - by - grid / 2) / grid + 0.5);
  if (i < 0 || i >= 15 || j < 0 || j >= 15) return null;
  return [i, j];
}

function prepareResultCopy() {
  const isWin = gomoku.winner === 1;
  resultTitle = isWin ? pick(WIN_TITLES) : pick(LOSE_TITLES);
  resultSub = isWin ? pick(WIN_SUBS) : pick(LOSE_SUBS);
}

function handleAction(id) {
  switch (id) {
    case 'start':
      screen = 'game';
      gomoku.reset();
      resultTitle = '';
      resultSub = '';
      break;
    case 'rules':
      screen = 'rules';
      break;
    case 'backHome':
      screen = 'home';
      gomoku.reset();
      aiPending = false;
      resultTitle = '';
      resultSub = '';
      break;
    case 'level1':
      gomoku.startLevel(1);
      resultTitle = '';
      resultSub = '';
      break;
    case 'level2':
      gomoku.startLevel(2);
      resultTitle = '';
      resultSub = '';
      break;
    case 'undo':
      if (gomoku.undo()) render();
      return;
    case 'restart': {
      const level = gomoku.level || 1;
      gomoku.reset();
      gomoku.startLevel(level);
      resultTitle = '';
      resultSub = '';
      break;
    }
    case 'nextLevel': {
      const next = Math.min(2, (gomoku.level || 1) + 1);
      gomoku.reset();
      gomoku.startLevel(next);
      resultTitle = '';
      resultSub = '';
      break;
    }
    default:
      break;
  }
  render();
}

function handleTouch(x, y) {
  if (aiPending) return;
  const btnId = hitButton(x, y);
  if (btnId) {
    handleAction(btnId);
    return;
  }

  if (screen !== 'game' || !gomoku.gameStarted || gomoku.gameOver) return;
  const grid = touchToGrid(x, y);
  if (!grid) return;

  const moved = gomoku.playerMove(grid[0], grid[1]);
  if (!moved) return;
  if (gomoku.gameOver) prepareResultCopy();
  render();

  if (!gomoku.gameOver && gomoku.currentPlayer === 2) {
    aiPending = true;
    setTimeout(() => {
      gomoku.aiMove();
      aiPending = false;
      if (gomoku.gameOver) prepareResultCopy();
      render();
    }, 400);
  }
}

wx.onTouchStart((e) => {
  if (!e.touches || !e.touches.length) return;
  handleTouch(e.touches[0].clientX, e.touches[0].clientY);
});

render();
