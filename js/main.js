const GameEngine = require('./engine.js');
const Pvp = require('./pvp.js');
const Rank = require('./rank.js');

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

// 好友对战：分享邀请进房，房间内实时同步
let pvpRoomId = '';
let pvpMySide = 1;
let pvpVer = 0;
let pvpWaiting = false;
let pvpBusy = false;
let pvpRematchCount = 0; // 本房间已完成的「再来一盘」次数
let pvpRematchWaiting = false; // 我方已发出邀请，等待对方确认
let pvpRematchBusy = false; // 正在处理确认弹窗，防重复
let statsRecorded = false;
let rankAnim = null;
let rankRefreshTimers = [];
let rankCard = null;
let openDataContext = null;
let fontsWarmed = false;
let bootPaintTimer = null;

try {
  if (typeof wx.getOpenDataContext === 'function') {
    openDataContext = wx.getOpenDataContext();
  }
} catch (e) {
  openDataContext = null;
}

try {
  logoImg = wx.createImage();
  logoImg.onload = () => {
    logoReady = true;
    if (appActive && screen === 'home') schedulePaint(true);
  };
  logoImg.onerror = () => {
    logoReady = false;
  };
  logoImg.src = 'images/logo.png';
} catch (e) {
  logoReady = false;
}

// 恢复原来的楷体风格
let coverFont = 'KaiTi, STKaiti, STLiti, serif';

function warmupFonts() {
  if (fontsWarmed) return;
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
    ctx.fillText('五子棋', -9999, -9999);
    ctx.font = `bold ${crispFontSize(34)}px ${UI_FONT}`;
    ctx.fillText('开始对弈好友对战排行榜规则说明返回首页', -9999, -9999);
    ctx.globalAlpha = 1;
    ctx.restore();
    fontsWarmed = true;
  } catch (e) {}
}

function clearOppTimer() {
  if (oppTimer != null) {
    clearTimeout(oppTimer);
    oppTimer = null;
  }
  oppPending = false;
}

function stopRankAnim() {
  if (rankAnim != null) {
    try {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rankAnim);
    } catch (e) {}
    try {
      clearTimeout(rankAnim);
    } catch (e) {}
    rankAnim = null;
  }
  if (rankRefreshTimers && rankRefreshTimers.length) {
    for (let i = 0; i < rankRefreshTimers.length; i++) {
      try {
        clearTimeout(rankRefreshTimers[i]);
      } catch (e) {}
    }
    rankRefreshTimers = [];
  }
  try {
    if (openDataContext) openDataContext.postMessage({ type: 'hide' });
  } catch (e) {}
}

function releasePaintCaches() {
  bgCache = null;
  boardGridCache = null;
  boardGridCacheSize = 0;
}

function killGameSession(keepHomeBg) {
  clearOppTimer();
  stopRankAnim();
  try {
    Pvp.stopSync();
  } catch (e) {}
  pvpRoomId = '';
  pvpMySide = 1;
  pvpVer = 0;
  pvpWaiting = false;
  pvpBusy = false;
  pvpRematchCount = 0;
  pvpRematchWaiting = false;
  pvpRematchBusy = false;
  game.reset();
  releaseBoardCaches();
  if (!keepHomeBg) {
    bgCache = null;
  }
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

// 返回首页：软清理监听，保留房间服务登录态
function clearPvpSession() {
  try {
    if (typeof Pvp.resetSession === 'function') Pvp.resetSession();
    else Pvp.stopSync();
  } catch (e) {}
  pvpRoomId = '';
  pvpMySide = 1;
  pvpVer = 0;
  pvpWaiting = false;
  pvpBusy = false;
  pvpRematchCount = 0;
  pvpRematchWaiting = false;
  pvpRematchBusy = false;
}

function isPvpMode() {
  return !!game.pvp;
}

function buildPvpShareQuery() {
  if (!pvpRoomId) return '';
  return Pvp.buildInviteQuery(pvpRoomId);
}

function getPvpSharePayload() {
  const title = pvpWaiting
    ? '妙子连珠 · 邀请你好友对战'
    : game.gameOver
      ? (game.winner === pvpMySide ? '我赢了！来妙子连珠再战一局' : '这局惜败，妙子连珠再来一盘')
      : '妙子连珠 · 好友对战进行中';
  return {
    title,
    imageUrl: getShareImageUrl(),
    query: buildPvpShareQuery()
  };
}

function sharePvpNow() {
  if (!pvpRoomId) return;
  try {
    wx.shareAppMessage(getPvpSharePayload());
  } catch (e) {
    try {
      wx.showToast({ title: '请点右上角转发', icon: 'none' });
    } catch (err) {}
  }
}

function applyRemotePvpState(state) {
  if (!state || !pvpRoomId) return;
  if (state.rid && state.rid !== pvpRoomId) return;
  if (state.ver < pvpVer) return;

  const wasWaiting = pvpWaiting;
  const wasGameOver = !!game.gameOver;
  pvpVer = state.ver;
  if (state.status === 'waiting') pvpWaiting = true;
  else pvpWaiting = false;

  game.importPvpState({
    board: state.board,
    currentPlayer: state.currentPlayer,
    gameOver: state.gameOver,
    winner: state.winner,
    lastMove: state.lastMove
  });

  if (state.gameOver) preparePvpResultCopy();
  else {
    resultTitle = '';
    resultSub = '';
    invalidateWinCellMap();
    if (wasGameOver) {
      statsRecorded = false;
      try {
        wx.showToast({ title: '再来一盘，开始对弈', icon: 'none' });
      } catch (e) {}
    }
  }

  if (wasWaiting && !pvpWaiting) {
    try {
      wx.showToast({ title: '好友已加入，开始对弈', icon: 'none' });
    } catch (e) {}
  }

  screen = 'game';
  schedulePaint(true);
}

function onPvpPeerEvent() {
  if (pvpMySide !== 1) return;
  if (!pvpWaiting) return;
  pvpWaiting = false;
  schedulePaint(true);
  try {
    wx.showToast({ title: '好友已加入，开始对弈', icon: 'none' });
  } catch (e) {}
  try {
    Pvp.notifyReady({
      ver: pvpVer,
      currentPlayer: game.currentPlayer,
      boardStr: Pvp.encodeBoard(game.board)
    });
  } catch (e) {}
}

function bindPvpRoom(ai) {
  pvpRoomId = ai;
  Pvp.startSync(ai, {
    onState: (state) => applyRemotePvpState(state),
    onPeer: () => onPvpPeerEvent(),
    onControl: (msg) => onPvpRematchControl(msg)
  });
}

function showPvpSetupError(err) {
  const msg = (err && err.message) || Pvp.getLastError() || '房间服务不可用';
  try {
    wx.showModal({
      title: '无法开启好友对战',
      content: `${msg}\n\n${Pvp.getSetupHint()}`,
      showCancel: false
    });
  } catch (e) {
    try {
      wx.showToast({ title: '好友对战暂不可用', icon: 'none' });
    } catch (err2) {}
  }
}

function startPvpAsHost() {
  clearOppTimer();
  clearPvpSession();
  try {
    wx.showLoading({ title: '创建房间...', mask: true });
  } catch (e) {}

  Pvp.createRoom()
    .then((res) => {
      try {
        wx.hideLoading();
      } catch (e) {}
      pvpMySide = 1;
      pvpVer = (res.state && res.state.ver) || 0;
      pvpWaiting = true;
      statsRecorded = false;
      game.startPvp();
      resultTitle = '';
      resultSub = '';
      invalidateWinCellMap();
      screen = 'game';
      bindPvpRoom(res.accessInfo || res.rid);
      schedulePaint(true);
      try {
        wx.showModal({
          title: '邀请好友对战',
          content: '你执黑棋先手。分享给微信好友，对方进入后即可实时对弈。',
          confirmText: '去邀请',
          cancelText: '稍后',
          success(r) {
            if (r.confirm) sharePvpNow();
          }
        });
      } catch (e) {
        sharePvpNow();
      }
    })
    .catch((err) => {
      try {
        wx.hideLoading();
      } catch (e) {}
      clearPvpSession();
      screen = 'home';
      schedulePaint(true);
      showPvpSetupError(err);
    });
}

function joinPvpByQuery(query) {
  const invite = Pvp.parseInvite(query);
  if (!invite) return false;

  const ai = invite.accessInfo;
  if (pvpRoomId && ai === pvpRoomId && game.pvp) {
    schedulePaint(true);
    return true;
  }

  clearOppTimer();
  clearPvpSession();
  try {
    wx.showLoading({ title: '加入房间...', mask: true });
  } catch (e) {}

  Pvp.joinRoom(ai)
    .then((res) => {
      try {
        wx.hideLoading();
      } catch (e) {}
      pvpMySide = res.mySide;
      pvpVer = (res.state && res.state.ver) || 0;
      pvpWaiting = false;
      statsRecorded = false;
      game.startPvp();
      resultTitle = '';
      resultSub = '';
      invalidateWinCellMap();
      screen = 'game';
      bindPvpRoom(res.accessInfo || res.rid);
      schedulePaint(true);
      try {
        wx.showToast({ title: '你执白棋，已加入对局', icon: 'none' });
      } catch (e) {}
    })
    .catch((err) => {
      try {
        wx.hideLoading();
      } catch (e) {}
      clearPvpSession();
      screen = 'home';
      schedulePaint(true);
      showPvpSetupError(err);
    });
  return true;
}

function tryConsumePvpQuery(query) {
  return joinPvpByQuery(query);
}

function submitPvpMove(i, j) {
  if (pvpBusy || pvpWaiting || !pvpRoomId) return;
  if (game.currentPlayer !== pvpMySide) {
    try {
      wx.showToast({ title: '请等待对方落子', icon: 'none' });
    } catch (e) {}
    return;
  }

  const moved = game.placeAt(i, j);
  if (!moved) return;

  pvpBusy = true;
  pvpVer += 1;
  if (game.gameOver) preparePvpResultCopy();
  schedulePaint(true);

  Pvp.pushMove(pvpRoomId, {
    boardStr: Pvp.encodeBoard(game.board),
    currentPlayer: game.currentPlayer,
    ver: pvpVer,
    gameOver: game.gameOver,
    winner: game.winner,
    lastMove: game.oppLastMove
  })
    .catch(() => {
      try {
        wx.showToast({ title: '同步失败，请检查网络', icon: 'none' });
      } catch (e) {}
    })
    .then(() => {
      pvpBusy = false;
    });
}

/** 同一房间再开一局：邀请方发起，对方确认后才开局 */
const REMATCH_TAUNTS = [
  '再来一盘定输赢',
  '今天谁都不许走',
  '这一盘必须赢回来',
  '棋逢对手，再战一局',
  '输了不算，赢了才算',
  '放马过来',
  '有种就再来',
  '看谁先认输'
];

function rematchTitleByRound(n) {
  if (n === 1) return '不服再战';
  if (n === 2) return '决战到天亮';
  return pick(REMATCH_TAUNTS);
}

function leavePvpToHome(toastText) {
  clearOppTimer();
  pvpRematchWaiting = false;
  pvpRematchBusy = false;
  pvpBusy = false;
  try {
    if (typeof Pvp.resetSession === 'function') Pvp.resetSession();
    else Pvp.stopSync();
  } catch (e) {}
  pvpRoomId = '';
  pvpMySide = 1;
  pvpVer = 0;
  pvpWaiting = false;
  pvpRematchCount = 0;
  game.reset();
  releaseBoardCaches();
  resultTitle = '';
  resultSub = '';
  invalidateWinCellMap();
  screen = 'home';
  schedulePaint(true);
  if (toastText) {
    try {
      wx.showToast({ title: toastText, icon: 'none' });
    } catch (e) {}
  }
}

function beginRematchGame(roundNo, shouldPush) {
  pvpRematchWaiting = false;
  pvpRematchBusy = false;
  pvpBusy = false;
  pvpWaiting = false;
  pvpRematchCount = Math.max(pvpRematchCount, roundNo || pvpRematchCount + 1);
  pvpVer += 1;
  statsRecorded = false;
  game.startPvp();
  resultTitle = '';
  resultSub = '';
  invalidateWinCellMap();
  screen = 'game';
  schedulePaint(true);

  if (shouldPush) {
    Pvp.pushMove(pvpRoomId, {
      boardStr: Pvp.encodeBoard(game.board),
      currentPlayer: 1,
      ver: pvpVer,
      gameOver: false,
      winner: null,
      lastMove: null
    }).catch(() => {});
  }

  try {
    wx.showToast({ title: '再来一盘，开始对弈', icon: 'none' });
  } catch (e) {}
}

function onPvpRematchControl(msg) {
  if (!msg || !pvpRoomId) return;
  const from = Number(msg.from) === 2 ? 2 : 1;
  if (from === pvpMySide) return; // 忽略自己发出的广播回环

  if (msg.t === 'rm_req') {
    if (pvpRematchBusy || pvpRematchWaiting) return;
    pvpRematchBusy = true;
    const roundNo = Math.max(1, parseInt(msg.n, 10) || 1);
    const title = msg.title || rematchTitleByRound(roundNo);
    try {
      wx.showModal({
        title: '再来一盘',
        content: title,
        confirmText: '同意',
        cancelText: '拒绝',
        success(res) {
          if (res.confirm) {
              Pvp.respondRematch({
              accept: true,
              n: roundNo,
              from: pvpMySide,
              ver: pvpVer
            })
              .then(() => beginRematchGame(roundNo, true))
              .catch(() => {
                pvpRematchBusy = false;
                try {
                  wx.showToast({ title: '同步失败，请重试', icon: 'none' });
                } catch (e) {}
              });
          } else {
            Pvp.respondRematch({
              accept: false,
              n: roundNo,
              from: pvpMySide,
              ver: pvpVer
            })
              .catch(() => {})
              .then(() => leavePvpToHome('已拒绝再战'));
          }
        },
        fail() {
          pvpRematchBusy = false;
        }
      });
    } catch (e) {
      pvpRematchBusy = false;
    }
    return;
  }

  if (msg.t === 'rm_ok') {
    if (!pvpRematchWaiting && !game.gameOver) return;
    const roundNo = Math.max(1, parseInt(msg.n, 10) || pvpRematchCount + 1);
    beginRematchGame(roundNo, false);
    return;
  }

  if (msg.t === 'rm_no') {
    leavePvpToHome('对方拒绝再战');
  }
}

function rematchPvp() {
  if (!pvpRoomId || pvpBusy || pvpWaiting) {
    try {
      wx.showToast({ title: '请先邀请好友加入', icon: 'none' });
    } catch (e) {}
    return;
  }
  if (!game.gameOver) {
    try {
      wx.showToast({ title: '对局尚未结束', icon: 'none' });
    } catch (e) {}
    return;
  }
  if (pvpRematchWaiting || pvpRematchBusy) {
    try {
      wx.showToast({ title: '等待对方确认中', icon: 'none' });
    } catch (e) {}
    return;
  }

  const roundNo = pvpRematchCount + 1;
  const title = rematchTitleByRound(roundNo);
  pvpRematchWaiting = true;
  pvpBusy = true;

  Pvp.requestRematch({
    n: roundNo,
    title,
    from: pvpMySide,
    ver: pvpVer
  })
    .then(() => {
      pvpBusy = false;
      try {
        wx.showToast({ title: '已邀请，等待对方确认', icon: 'none' });
      } catch (e) {}
      schedulePaint(true);
    })
    .catch(() => {
      pvpRematchWaiting = false;
      pvpBusy = false;
      try {
        wx.showToast({ title: '邀请失败，请检查网络', icon: 'none' });
      } catch (e) {}
    });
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
  // 封面品牌区：恢复原版字号与疏朗间距
  const logoSize = Math.min(W * 0.5, H * 0.26);
  const logoY = SAFE_TOP + rpx(24) + logoSize / 2;
  drawLogoMark(W / 2, logoY, logoSize);

  const titleY = logoY + logoSize / 2 + rpx(52);
  drawCoverText('妙子连珠', W / 2, titleY, rpx(70), COLORS.title, rpx(10), null, 'bold');

  const subY = titleY + rpx(70);
  drawCoverText('五子棋', W / 2, subY, rpx(36), COLORS.subtitle, rpx(10), null, 'bold');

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

  // 底部四按钮：保持原版按钮宽度；仅在必要时压缩与标语间距，不挤标题区
  const bw = rpx(320);
  const bh = rpx(72);
  const gap = rpx(22);
  const stackH = bh * 4 + gap * 3;
  const bottomPad = rpx(32);
  let btnTop = tagY + rpx(56);
  const maxBtnTop = H - bottomPad - stackH;
  if (btnTop > maxBtnTop) btnTop = Math.max(tagY + rpx(28), maxBtnTop);
  const left = (W - bw) / 2;

  addButton('start', left, btnTop, bw, bh, '开始对弈');
  addButton('pvp', left, btnTop + bh + gap, bw, bh, '好友对战', 'alt');
  addButton('rank', left, btnTop + (bh + gap) * 2, bw, bh, '排行榜', 'alt');
  addButton('rules', left, btnTop + (bh + gap) * 3, bw, bh, '规则说明', 'alt');
}

function openRankBoard() {
  // 先清掉上一轮补帧定时器（不要 post hide，避免刚进入又被清屏）
  if (rankAnim != null) {
    try {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rankAnim);
    } catch (e) {}
    try {
      clearTimeout(rankAnim);
    } catch (e) {}
    rankAnim = null;
  }
  if (rankRefreshTimers && rankRefreshTimers.length) {
    for (let i = 0; i < rankRefreshTimers.length; i++) {
      try {
        clearTimeout(rankRefreshTimers[i]);
      } catch (e) {}
    }
    rankRefreshTimers = [];
  }

  Rank.ensureSynced();
  try {
    Rank.requestCloudRestore(openDataContext);
  } catch (e) {}
  screen = 'rank';
  const cardW = W * 0.86;
  const cardH = Math.min(H * 0.56, rpx(720));
  const cardX = (W - cardW) / 2;
  const cardY = SAFE_TOP + rpx(120);
  rankCard = { x: cardX, y: cardY, w: cardW, h: cardH };

  try {
    if (openDataContext && openDataContext.canvas) {
      // 主域必须先设定 sharedCanvas 物理尺寸，否则开放域文字会错位/溢出
      openDataContext.canvas.width = Math.floor(cardW * DPR);
      openDataContext.canvas.height = Math.floor(cardH * DPR);
      const summary = Rank.getSummary();
      openDataContext.postMessage({
        type: 'show',
        width: cardW,
        height: cardH,
        dpr: DPR,
        localStats: {
          wins: summary.wins,
          losses: summary.losses,
          played: summary.played
        }
      });
    }
  } catch (e) {}

  // 开放域异步绘制：稀疏补帧即可，禁止 60fps 常驻循环（易发热）
  const delays = [0, 120, 360, 900, 1800];
  for (let i = 0; i < delays.length; i++) {
    const t = setTimeout(() => {
      if (screen !== 'rank' || !appActive) return;
      try {
        if (typeof Rank.reloadFromDisk === 'function') Rank.reloadFromDisk();
      } catch (e) {}
      render();
    }, delays[i]);
    rankRefreshTimers.push(t);
  }
}

function renderRank() {
  drawCoverText('排行榜', W / 2, SAFE_TOP + rpx(70), rpx(44), COLORS.title, rpx(8), null, 'bold');

  const card = rankCard || {
    x: (W - W * 0.86) / 2,
    y: SAFE_TOP + rpx(120),
    w: W * 0.86,
    h: Math.min(H * 0.56, rpx(720))
  };

  roundRect(card.x, card.y, card.w, card.h, 18);
  ctx.fillStyle = COLORS.card;
  ctx.fill();
  ctx.strokeStyle = COLORS.cardBorder;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (openDataContext && openDataContext.canvas) {
    try {
      ctx.save();
      roundRect(card.x, card.y, card.w, card.h, 18);
      ctx.clip();
      ctx.drawImage(openDataContext.canvas, card.x, card.y, card.w, card.h);
      ctx.restore();
    } catch (e) {
      drawText('排行榜加载中…', W / 2, card.y + card.h / 2, rpx(28), COLORS.subtitle, 'center', UI_FONT, '500');
    }
  } else {
    drawText('请在真机微信中查看排行榜', W / 2, card.y + card.h / 2, rpx(28), COLORS.subtitle, 'center', UI_FONT, '500');
  }

  const summary = Rank.getSummary();
  drawText(
    `我的战绩：${summary.wins}胜 ${summary.losses}负 · 胜率 ${summary.winRate.toFixed(1)}%`,
    W / 2,
    card.y + card.h + rpx(36),
    rpx(24),
    COLORS.subtitle,
    'center',
    UI_FONT,
    '500'
  );

  const bw = rpx(300);
  const bh = rpx(76);
  addButton('backHome', (W - bw) / 2, Math.min(H - rpx(120), card.y + card.h + rpx(70)), bw, bh, '返回首页');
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
    '3. 棋盘为 15×15 格。'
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
  let sub = '';

  if (isPvpMode()) {
    const sideText = pvpMySide === 1 ? '你执黑棋' : '你执白棋';
    if (pvpWaiting) {
      status = '等待好友加入';
      sub = `${sideText} · 请分享邀请`;
    } else if (game.gameOver) {
      status = game.winner === pvpMySide ? '你赢了' : '你输了';
      sub = sideText;
    } else if (game.currentPlayer === pvpMySide) {
      status = '轮到你落子';
      sub = sideText;
    } else {
      status = '等待对方落子';
      sub = sideText;
    }
  } else if (!game.gameStarted) {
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
    ? ((isPvpMode() ? game.winner === pvpMySide : game.winner === 1) ? COLORS.win : COLORS.lose)
    : COLORS.title;
  drawText(status, W / 2, y, statusSize, statusColor, 'center', UI_FONT, 'bold');

  if (isPvpMode()) {
    drawText(sub, W / 2, y + rpx(36), Math.max(14, Math.round(rpx(26))), COLORS.subtitle, 'center', UI_FONT, '500');
  } else if (game.gameStarted) {
    drawText(`第 ${game.level} 关`, W / 2, y + rpx(36), Math.max(14, Math.round(rpx(26))), COLORS.subtitle, 'center', UI_FONT, '500');
  }
}

function drawResultModal() {
  if (!game.gameOver || !game.gameStarted) return;

  const isWin = isPvpMode() ? game.winner === pvpMySide : game.winner === 1;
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

  if (isPvpMode()) {
    addButton(
      'pvpAgain',
      (W - bw * 2 - gap) / 2,
      by,
      bw,
      bh,
      pvpRematchWaiting ? '等待确认' : '再来一盘'
    );
    addButton('backHome', (W - bw * 2 - gap) / 2 + bw + gap, by, bw, bh, '返回首页', 'alt');
  } else if (isWin && game.level < 2) {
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
  } else if (isPvpMode()) {
    if (pvpWaiting) {
      addButton('pvpShare', (W - bw * 2 - gap) / 2, by, bw, bh, '邀请好友');
      addButton('backHome', (W - bw * 2 - gap) / 2 + bw + gap, by, bw, bh, '返回首页', 'alt');
    } else {
      addButton('backHome', (W - bw) / 2, by, bw, bh, '返回首页', 'alt');
    }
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
    case 'rank':
      renderRank();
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
  if (!statsRecorded) {
    statsRecorded = true;
    Rank.recordResult(isWin);
  }
}

function preparePvpResultCopy() {
  const iWin = game.winner === pvpMySide;
  resultTitle = iWin ? pick(WIN_TITLES) : pick(LOSE_TITLES);
  resultSub = iWin ? pick(WIN_SUBS) : pick(LOSE_SUBS);
  rebuildWinCellMap();
  if (!statsRecorded) {
    statsRecorded = true;
    Rank.recordResult(iWin);
  }
}

function handleAction(id) {
  switch (id) {
    case 'start':
      clearOppTimer();
      clearPvpSession();
      statsRecorded = false;
      screen = 'game';
      resetGameState();
      break;
    case 'pvp':
      statsRecorded = false;
      startPvpAsHost();
      return;
    case 'pvpShare':
      sharePvpNow();
      return;
    case 'pvpAgain':
      rematchPvp();
      return;
    case 'rank':
      clearOppTimer();
      openRankBoard();
      return;
    case 'rules':
      clearOppTimer();
      stopRankAnim();
      screen = 'rules';
      break;
    case 'backHome':
      stopRankAnim();
      screen = 'home';
      killGameSession(true);
      break;
    case 'level1':
      clearOppTimer();
      statsRecorded = false;
      game.startLevel(1);
      resultTitle = '';
      resultSub = '';
      invalidateWinCellMap();
      break;
    case 'level2':
      clearOppTimer();
      statsRecorded = false;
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
      statsRecorded = false;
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
      statsRecorded = false;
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
  if (isPvpMode() && pvpBusy) return;
  const btnId = hitButton(x, y);
  if (btnId) {
    handleAction(btnId);
    return;
  }

  if (screen !== 'game' || !game.gameStarted || game.gameOver) return;
  const grid = touchToGrid(x, y);
  if (!grid) return;

  if (isPvpMode()) {
    if (pvpWaiting) {
      try {
        wx.showToast({ title: '请先邀请好友加入', icon: 'none' });
      } catch (e) {}
      return;
    }
    submitPvpMove(grid[0], grid[1]);
    return;
  }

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
      // 下一帧再算招，避免与触控同帧抢主线程
      const runOpp = () => {
        if (!appActive || screen !== 'game' || game.gameOver) {
          oppPending = false;
          return;
        }
        try {
          game.opponentMove();
        } catch (e) {}
        oppPending = false;
        if (game.gameOver) prepareResultCopy();
        if (appActive) render();
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(runOpp);
      else runOpp();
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
  clearOppTimer();
  stopRankAnim();
  try {
    Rank.flush();
  } catch (e) {}
});

wx.onShow((res) => {
  appActive = true;
  try {
    if (res && res.query && tryConsumePvpQuery(res.query)) {
      schedulePaint(true);
      return;
    }
  } catch (e) {}
  if (screen === 'rank') openRankBoard();
  else schedulePaint(true);
});

// 小游戏退出前释放全部缓存与对局状态
if (typeof wx.onUnload === 'function') {
  wx.onUnload(() => {
    appActive = false;
    try {
      Rank.flush();
    } catch (e) {}
    if (bootPaintTimer != null) {
      clearTimeout(bootPaintTimer);
      bootPaintTimer = null;
    }
    killGameSession(false);
    releasePaintCaches();
  });
}

// 系统内存告警时主动丢掉离屏缓存
if (typeof wx.onMemoryWarning === 'function') {
  wx.onMemoryWarning(() => {
    clearOppTimer();
    stopRankAnim();
    releasePaintCaches();
  });
}

function prepareCanvas() {
  const w = Math.floor(W * DPR);
  const h = Math.floor(H * DPR);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    releasePaintCaches();
  }
}

function schedulePaint(force) {
  if (!appActive && !force) return;
  prepareCanvas();
  if (!fontsWarmed) warmupFonts();
  render();
}

// 分享缩略图：单独小图，避免超大 logo 导致部分机型朋友圈不显示图标
const SHARE_IMAGE = 'images/share.jpg';
let shareImageUrl = SHARE_IMAGE;

function getShareImageUrl() {
  return shareImageUrl || SHARE_IMAGE;
}

function prepareShareImage() {
  // 将包内分享图落到本地临时路径，提升 iOS 朋友圈缩略图兼容性
  try {
    if (typeof wx.getFileSystemManager !== 'function') return;
    const fsm = wx.getFileSystemManager();
    const dest = `${wx.env.USER_DATA_PATH}/share_thumb.jpg`;
    const copyDone = () => {
      try {
        fsm.accessSync(dest);
        shareImageUrl = dest;
      } catch (e) {}
    };
    try {
      if (typeof fsm.copyFile === 'function') {
        fsm.copyFile({
          srcPath: SHARE_IMAGE,
          destPath: dest,
          success: copyDone,
          fail: () => {
            try {
              fsm.copyFileSync(SHARE_IMAGE, dest);
              copyDone();
            } catch (e2) {}
          }
        });
        return;
      }
      if (typeof fsm.copyFileSync === 'function') {
        fsm.copyFileSync(SHARE_IMAGE, dest);
        copyDone();
      }
    } catch (e) {}
  } catch (e) {}
}

function setupShare() {
  // 小游戏默认关闭分享；不调用 showShareMenu / onShare* 时，菜单会显示「当前页面不可转发/分享」
  prepareShareImage();
  try {
    if (typeof wx.showShareMenu === 'function') {
      wx.showShareMenu({
        withShareTicket: true,
        menus: ['shareAppMessage', 'shareTimeline']
      });
    }
  } catch (e) {}

  const sharePayload = () => {
    if (isPvpMode() && pvpRoomId) return getPvpSharePayload();
    return {
      title: '妙子连珠 · 五子棋',
      imageUrl: getShareImageUrl(),
      query: ''
    };
  };

  try {
    if (typeof wx.onShareAppMessage === 'function') {
      wx.onShareAppMessage(sharePayload);
    }
  } catch (e) {}

  try {
    if (typeof wx.onShareTimeline === 'function') {
      wx.onShareTimeline(() => ({
        title: '妙子连珠 · 五子棋',
        imageUrl: getShareImageUrl(),
        query: isPvpMode() ? buildPvpShareQuery() : ''
      }));
    }
  } catch (e) {}
}

function boot() {
  prepareCanvas();
  try {
    ensureBgCache();
  } catch (e) {}
  warmupFonts();
  setupShare();
  try {
    Rank.ensureSynced();
  } catch (e) {}
  try {
    Rank.requestCloudRestore(openDataContext);
  } catch (e) {}

  try {
    const launch = wx.getLaunchOptionsSync && wx.getLaunchOptionsSync();
    if (launch && launch.query) tryConsumePvpQuery(launch.query);
  } catch (e) {}

  // 等两帧后再首绘：保证首页一开始就是清晰字
  const firstPaint = () => {
    if (!appActive) return;
    render();
  };

  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      requestAnimationFrame(firstPaint);
    });
  } else {
    firstPaint();
  }
  bootPaintTimer = setTimeout(firstPaint, 160);
}

boot();
