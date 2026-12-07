const GameEngine = require('./engine.js');
const Pvp = require('./pvp.js');
const Rank = require('./rank.js');
const Version = require('./version.js');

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
const MAX_LEVEL = GameEngine.MAX_LEVEL || 1000;
const CAMPAIGN_LEVEL_KEY = 'miaozilianzhu_campaign_level';

function getSavedCampaignLevel() {
  try {
    const v = parseInt(wx.getStorageSync(CAMPAIGN_LEVEL_KEY), 10);
    if (v >= 1 && v <= MAX_LEVEL) return v;
  } catch (e) {}
  return 1;
}

function saveCampaignLevel(level) {
  const lv = Math.max(1, Math.min(MAX_LEVEL, level | 0));
  try {
    wx.setStorageSync(CAMPAIGN_LEVEL_KEY, String(lv));
  } catch (e) {}
}

const WIN_TITLES = ['你赢了！', '胜利！', '过关！'];
const WIN_SUBS = ['连珠成功，干得漂亮', '这一局下得很稳', '继续挑战下一关吧'];
const LOSE_TITLES = ['你输了', '惜败', '再来一局？'];
const LOSE_SUBS = ['差一步，下次就能赢', '别灰心，再战一盘', '稳住心态，卷土重来'];

/** 人机通关随机激励语（过关浮层展示） */
const LEVEL_CLEAR_CHEERS = [
  '这一步很精彩，下一关等你来继续证明自己。',
  '黑白之间，你的耐心比胜负更值得称赞。',
  '连胜的不只是棋子，还有越来越稳的心态。',
  '好棋！你离真正的「妙手」又近了一步。',
  '对面已经尽力了，而你更胜一筹。',
  '稳住节奏的人，终会连珠制胜。',
  '这一盘下得漂亮，别低调，你值得这句夸奖。',
  '星落棋盘，胜负已分——今天的主角是你。',
  '每一次落子都算数，你已经走在正确的路上。',
  '难关不过是一关，而你正在一关关跨越。',
  '你的思路很清晰，继续保持这份专注。',
  '棋盘不会说谎，它记住了你的每一步好棋。',
  '再难的对手，也挡不住一颗想赢的心。',
  '连珠成功！请把这份手感带进下一关。',
  '赢得很体面，下一关等你再来一局精彩的。',
  '你用实力说话的样子，真的很好看。',
  '从入门到进阶，这一关就是最好的里程碑。',
  '别停，你的潜力远不止眼前这一盘。',
  '今夜又多了一颗亮起的「连胜之星」。',
  '厉害！连 AI 都想向你请教这一手。'
];

function pickLevelClearCheer() {
  return pick(LEVEL_CLEAR_CHEERS);
}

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
let pvpPausedByMe = false; // 我方切后台导致暂停
let pvpPeerAway = false; // 对方暂离
let pvpResumeBusy = false; // 回前台重连中
let statsRecorded = false;
let rankAnim = null;
let rankRefreshTimers = [];
let rankCard = null;
let openDataContext = null;
let fontsWarmed = false;
let bootPaintTimer = null;
let whatsNewOpen = false;
let whatsNewPayload = null;
let whatsNewEmailHit = null;
let settingsView = 'menu';
let campaignClearCheer = '';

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
    ctx.fillText('开始对弈好友对战排行榜设置规则说明版本信息联系我们返回首页', -9999, -9999);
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
  pvpPausedByMe = false;
  pvpPeerAway = false;
  pvpResumeBusy = false;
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
  pvpPausedByMe = false;
  pvpPeerAway = false;
  pvpResumeBusy = false;
}

function isPvpMode() {
  return !!game.pvp;
}

function isPvpPaused() {
  return !!(pvpPausedByMe || pvpPeerAway);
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
    onControl: (msg) => onPvpControl(msg)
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
  if (pvpBusy || pvpWaiting || !pvpRoomId || pvpResumeBusy) return;
  if (isPvpPaused()) {
    try {
      wx.showToast({
        title: pvpPeerAway ? '对方暂离，对局已暂停' : '对局已暂停',
        icon: 'none'
      });
    } catch (e) {}
    return;
  }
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
  pvpPausedByMe = false;
  pvpPeerAway = false;
  pvpResumeBusy = false;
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
  // 若因邀请进房跳过了版本说明，回到首页时补弹一次
  setTimeout(() => {
    try {
      openWhatsNewIfNeeded();
    } catch (e) {}
  }, 360);
}

function beginRematchGame(roundNo, shouldPush) {
  pvpRematchWaiting = false;
  pvpRematchBusy = false;
  pvpBusy = false;
  pvpWaiting = false;
  pvpPausedByMe = false;
  pvpPeerAway = false;
  pvpResumeBusy = false;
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

function onPvpControl(msg) {
  if (!msg || !pvpRoomId) return;
  const from = Number(msg.from) === 2 ? 2 : 1;
  if (from === pvpMySide) return; // 忽略自己发出的广播回环

  if (msg.t === 'pause') {
    pvpPeerAway = true;
    schedulePaint(true);
    try {
      wx.showToast({ title: '对方暂时离开，对局已暂停', icon: 'none' });
    } catch (e) {}
    return;
  }

  if (msg.t === 'resume') {
    pvpPeerAway = false;
    schedulePaint(true);
    try {
      wx.showToast({ title: '对方已回来，继续对战', icon: 'none' });
    } catch (e) {}
    return;
  }

  onPvpRematchControl(msg);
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

function pausePvpForBackground() {
  if (!isPvpMode() || !pvpRoomId) return;
  if (pvpWaiting || game.gameOver) return;
  if (pvpPausedByMe) return;
  pvpPausedByMe = true;
  try {
    Pvp.notifyPause({ from: pvpMySide, ver: pvpVer }).catch(() => {});
  } catch (e) {}
}

function resumePvpAfterForeground() {
  if (!isPvpMode() || !pvpRoomId) {
    schedulePaint(true);
    return;
  }
  if (pvpResumeBusy) {
    schedulePaint(true);
    return;
  }
  pvpResumeBusy = true;
  const needAnnounce = pvpPausedByMe || pvpPeerAway;

  Pvp.ensureInRoom(pvpRoomId, pvpMySide)
    .then(() => {
      bindPvpRoom(pvpRoomId);
      pvpPausedByMe = false;
      // 推送当前盘面，避免暂离期间状态不一致
      if (!pvpWaiting) {
        pvpVer += 1;
        return Pvp.pushMove(pvpRoomId, {
          boardStr: Pvp.encodeBoard(game.board),
          currentPlayer: game.currentPlayer,
          ver: pvpVer,
          gameOver: game.gameOver,
          winner: game.winner,
          lastMove: game.oppLastMove
        }).catch(() => null);
      }
      return null;
    })
    .then(() => {
      if (needAnnounce && !game.gameOver) {
        return Pvp.notifyResume({ from: pvpMySide, ver: pvpVer }).catch(() => null);
      }
      return null;
    })
    .then(() => {
      pvpResumeBusy = false;
      schedulePaint(true);
      if (needAnnounce && !game.gameOver) {
        try {
          wx.showToast({ title: '已回到对局，继续对战', icon: 'none' });
        } catch (e) {}
      }
    })
    .catch(() => {
      pvpResumeBusy = false;
      schedulePaint(true);
      try {
        wx.showToast({ title: '重连失败，请检查网络后重进', icon: 'none' });
      } catch (e) {}
    });
}

function rematchPvp() {
  if (!pvpRoomId || pvpBusy || pvpWaiting || pvpResumeBusy) {
    try {
      wx.showToast({ title: '请先邀请好友加入', icon: 'none' });
    } catch (e) {}
    return;
  }
  if (isPvpPaused()) {
    try {
      wx.showToast({ title: '对局暂停中，请稍后再试', icon: 'none' });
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
  if (btn.style === 'hit') return;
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
  addButton('settings', left, btnTop + (bh + gap) * 3, bw, bh, '设置', 'alt');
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

function renderRulesBody() {
  drawCoverText('规则说明', W / 2, SAFE_TOP + rpx(70), rpx(44), COLORS.title, rpx(8), null, 'bold');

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
  addButton('backSettings', (W - bw) / 2, H * 0.78, bw, bh, '返回设置');
}

function renderVersionInfo() {
  const payload = Version.getWhatsNewPayload();
  drawCoverText('版本信息', W / 2, SAFE_TOP + rpx(72), rpx(52), COLORS.title, rpx(8), null, 'bold');
  drawText(payload.subtitle, W / 2, SAFE_TOP + rpx(132), rpx(24), '#8D6E63', 'center', UI_FONT, '500');

  const cardX = W * 0.08;
  const cardW = W * 0.84;
  const padX = rpx(40);
  const padY = rpx(36);
  const bodySize = rpx(30);
  const bodyLh = rpx(50);
  const font = `500 ${crispFontSize(bodySize)}px ${UI_FONT}`;
  const textW = cardW - padX * 2;
  const blocks = [];
  let notesH = 0;
  for (let n = 0; n < payload.notes.length; n++) {
    const lines = wrapLines(payload.notes[n], textW, font);
    blocks.push(lines);
    notesH += lines.length * bodyLh;
    if (n < payload.notes.length - 1) notesH += rpx(56);
  }
  const cardH = padY * 2 + notesH;
  const cardY = SAFE_TOP + rpx(176);
  roundRect(cardX, cardY, cardW, cardH, 20);
  ctx.fillStyle = COLORS.card;
  ctx.fill();
  ctx.strokeStyle = COLORS.cardBorder;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  let y = cardY + padY + bodySize * 0.55;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = font;
  ctx.fillStyle = COLORS.btn;
  for (let n = 0; n < blocks.length; n++) {
    const lines = blocks[n];
    for (let li = 0; li < lines.length; li++) {
      ctx.fillText(lines[li], cardX + padX, y);
      y += bodyLh;
    }
    if (n < blocks.length - 1) {
      const lineY = y + rpx(8);
      ctx.strokeStyle = 'rgba(215, 196, 163, 0.95)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cardX + padX, lineY);
      ctx.lineTo(cardX + cardW - padX, lineY);
      ctx.stroke();
      y = lineY + rpx(36);
      ctx.font = font;
      ctx.fillStyle = COLORS.btn;
    }
  }

  const bw = rpx(240);
  const bh = rpx(72);
  addButton('backSettings', (W - bw) / 2, cardY + cardH + rpx(48), bw, bh, '返回设置', 'alt');
}

function splitThankYou(before) {
  const text = String(before || '');
  const i = text.indexOf('。');
  if (i < 0) return { lead: text, rest: '' };
  return { lead: text.slice(0, i + 1), rest: text.slice(i + 1) };
}

function thankYouFont(size) {
  return `bold ${crispFontSize(size)}px ${UI_FONT}`;
}

function thankYouLines(text, maxW, size) {
  return wrapLines(String(text || ''), maxW, thankYouFont(size));
}

/** 仅加粗、用更深的墨色，不加底框。firstMidY 为第一行中线，返回占用高度。 */
function drawThankYouLines(centerX, firstMidY, text, maxW, size, lh) {
  const lines = thankYouLines(text, maxW, size);
  if (!lines.length) return 0;
  ctx.font = thankYouFont(size);
  ctx.fillStyle = COLORS.btn;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], centerX, firstMidY + i * lh);
  }
  return lines.length * lh;
}

function normalizeCreditsLines(lines) {
  if (Array.isArray(lines) && lines.length) return lines.slice();
  if (typeof lines === 'string' && lines) {
    return lines.split(/[｜|]/).map((s) => s.trim()).filter(Boolean);
  }
  return [];
}

function measureCredits(title, lines, maxW, titleSize, bodySize, titleLh, bodyLh) {
  const titleFont = `bold ${crispFontSize(titleSize)}px ${UI_FONT}`;
  const bodyFont = `500 ${crispFontSize(bodySize)}px ${UI_FONT}`;
  const titleLines = title ? wrapLines(title, maxW, titleFont) : [];
  const bodyLines = normalizeCreditsLines(lines);
  ctx.font = bodyFont;
  let bodyW = 0;
  for (let i = 0; i < bodyLines.length; i++) {
    bodyW = Math.max(bodyW, ctx.measureText(bodyLines[i]).width);
  }
  const h = titleLines.length * titleLh
    + (bodyLines.length ? rpx(8) + bodyLines.length * bodyLh : 0);
  return { titleLines, bodyLines, titleFont, bodyFont, bodyW, h };
}

/** 标题居中；名单一人一行、左对齐（整块相对卡片居中）。firstMidY 为标题中线。 */
function drawCreditsBlock(centerX, firstMidY, title, lines, maxW, titleSize, bodySize, titleLh, bodyLh) {
  const m = measureCredits(title, lines, maxW, titleSize, bodySize, titleLh, bodyLh);
  if (!m.h) return 0;
  let y = firstMidY;
  ctx.textBaseline = 'middle';
  ctx.font = m.titleFont;
  ctx.fillStyle = COLORS.btn;
  ctx.textAlign = 'center';
  for (let i = 0; i < m.titleLines.length; i++) {
    ctx.fillText(m.titleLines[i], centerX, y);
    y += titleLh;
  }
  if (m.bodyLines.length) {
    y += rpx(8);
    const left = centerX - Math.min(maxW, m.bodyW) / 2;
    ctx.font = m.bodyFont;
    ctx.fillStyle = COLORS.subtitle;
    ctx.textAlign = 'left';
    for (let i = 0; i < m.bodyLines.length; i++) {
      ctx.fillText(m.bodyLines[i], left, y);
      y += bodyLh;
    }
  }
  return m.h;
}

function renderContact() {
  const payload = Version.getWhatsNewPayload();
  drawCoverText('联系我们', W / 2, SAFE_TOP + rpx(72), rpx(52), COLORS.title, rpx(8), null, 'bold');

  const after = payload.footerAfter || '';
  const email = payload.email || Version.CONTACT_EMAIL;
  const hint = payload.emailHint || '';
  const thank = splitThankYou(payload.footerBefore || '');
  const lead = thank.lead;
  const invite = thank.rest;
  const tail = after.replace(/^，/, '');
  const creditsTitle = payload.creditsTitle || Version.CREDITS_TITLE || '';
  const creditsLines = payload.creditsLines || Version.CREDITS_LINES || [];

  const cardX = W * 0.08;
  const cardW = W * 0.84;
  const bodySize = rpx(30);
  const bodyLh = rpx(52);
  const font = `500 ${crispFontSize(bodySize)}px ${UI_FONT}`;
  const textW = cardW - rpx(72);
  const leadSize = rpx(32);
  const leadLh = rpx(56);
  const leadLines = lead ? thankYouLines(lead, textW, leadSize) : [];
  const inviteLines = invite ? wrapLines(invite, textW, font) : [];
  const tailLines = wrapLines(tail, textW, font);
  const creditsTitleSize = rpx(30);
  const creditsBodySize = rpx(26);
  const creditsTitleLh = rpx(48);
  const creditsBodyLh = rpx(44);
  const credits = measureCredits(
    creditsTitle, creditsLines, textW,
    creditsTitleSize, creditsBodySize, creditsTitleLh, creditsBodyLh
  );
  const blockGap = rpx(36);
  const leadBlockH = leadLines.length * leadLh;
  const textH = leadBlockH
    + (inviteLines.length + 1 + tailLines.length) * bodyLh
    + blockGap * 2
    + (credits.h ? blockGap + credits.h : 0);
  const cardH = textH + rpx(80);
  const cardY = SAFE_TOP + rpx(168);

  roundRect(cardX, cardY, cardW, cardH, 20);
  ctx.fillStyle = COLORS.card;
  ctx.fill();
  ctx.strokeStyle = COLORS.cardBorder;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  let y = cardY + rpx(48) + leadLh * 0.5;
  if (leadLines.length) {
    drawThankYouLines(W / 2, y, lead, textW, leadSize, leadLh);
    y += leadLines.length * leadLh + blockGap - leadLh * 0.5;
  } else {
    y = cardY + rpx(48);
  }
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < inviteLines.length; i++) {
    ctx.fillStyle = COLORS.btn;
    ctx.font = font;
    ctx.fillText(inviteLines[i], W / 2, y);
    y += bodyLh;
  }

  ctx.font = font;
  const emailW = ctx.measureText(email).width;
  const hintW = hint ? ctx.measureText(hint).width : 0;
  const linkGap = rpx(10);
  const linkW = emailW + (hint ? linkGap + hintW : 0);
  let linkX = (W - linkW) / 2;
  ctx.fillStyle = '#2E7D32';
  ctx.textAlign = 'left';
  ctx.fillText(email, linkX, y);
  ctx.strokeStyle = '#2E7D32';
  ctx.lineWidth = Math.max(1, rpx(1.2));
  const underlineY = y + bodyLh * 0.28;
  ctx.beginPath();
  ctx.moveTo(linkX, underlineY);
  ctx.lineTo(linkX + emailW, underlineY);
  ctx.stroke();
  const pad = rpx(6);
  whatsNewEmailHit = {
    x: linkX - pad,
    y: y - bodyLh * 0.5,
    w: emailW + pad * 2,
    h: bodyLh
  };
  if (hint) {
    ctx.fillStyle = '#8D6E63';
    ctx.fillText(hint, linkX + emailW + linkGap, y);
  }
  y += bodyLh + blockGap;

  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.btn;
  ctx.font = font;
  for (let i = 0; i < tailLines.length; i++) {
    ctx.fillText(tailLines[i], W / 2, y);
    y += bodyLh;
  }

  if (credits.h) {
    y += blockGap + creditsTitleLh * 0.5;
    drawCreditsBlock(
      W / 2, y, creditsTitle, creditsLines, textW,
      creditsTitleSize, creditsBodySize, creditsTitleLh, creditsBodyLh
    );
  }

  const bw = rpx(240);
  const bh = rpx(72);
  addButton('backSettings', (W - bw) / 2, cardY + cardH + rpx(48), bw, bh, '返回设置', 'alt');
}

function renderSettings() {
  if (settingsView === 'rules') {
    renderRulesBody();
    return;
  }
  if (settingsView === 'version') {
    renderVersionInfo();
    return;
  }
  if (settingsView === 'contact') {
    renderContact();
    return;
  }
  drawCoverText('设置', W / 2, SAFE_TOP + rpx(78), rpx(64), COLORS.title, rpx(14), null, 'bold');

  const items = [
    { id: 'setRules', label: '规则说明', hint: '黑白对弈' },
    { id: 'setVersion', label: '版本信息', hint: 'V ' + Version.APP_VERSION },
    { id: 'setContact', label: '联系我们', hint: '意见建议' }
  ];
  const cardW = Math.min(W * 0.86, rpx(640));
  const rowH = rpx(116);
  const cardH = rowH * items.length;
  const cardX = (W - cardW) / 2;
  const cardY = SAFE_TOP + rpx(176);

  roundRect(cardX, cardY, cardW, cardH, 20);
  ctx.fillStyle = COLORS.card;
  ctx.fill();
  ctx.strokeStyle = COLORS.cardBorder;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const labelSize = rpx(34);
  const hintSize = rpx(24);
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const rowY = cardY + i * rowH;
    if (i > 0) {
      ctx.strokeStyle = 'rgba(215, 196, 163, 0.9)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cardX + rpx(28), rowY);
      ctx.lineTo(cardX + cardW - rpx(28), rowY);
      ctx.stroke();
    }
    const midY = rowY + rowH / 2;
    drawText(item.label, cardX + rpx(36), midY, labelSize, COLORS.btn, 'left', UI_FONT, 'bold');
    drawText(item.hint, cardX + cardW - rpx(52), midY, hintSize, '#8D6E63', 'right', UI_FONT, '500');
    ctx.fillStyle = '#8D6E63';
    ctx.font = `${crispFontSize(rpx(28))}px ${UI_FONT}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('›', cardX + cardW - rpx(24), midY);
    addButton(item.id, cardX, rowY, cardW, rowH, '', 'hit');
  }

  const bw = rpx(240);
  const bh = rpx(72);
  addButton('backHome', (W - bw) / 2, cardY + cardH + rpx(40), bw, bh, '返回首页', 'alt');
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
    } else if (pvpPeerAway) {
      status = '对方暂时离开';
      sub = `${sideText} · 对局已暂停`;
    } else if (pvpPausedByMe || pvpResumeBusy) {
      status = pvpResumeBusy ? '正在恢复对局…' : '对局已暂停';
      sub = `${sideText} · 回来后自动继续`;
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
    drawText(`${game.level}/${MAX_LEVEL}`, W / 2, y + rpx(36), Math.max(14, Math.round(rpx(26))), COLORS.subtitle, 'center', UI_FONT, '500');
  }
}

/** 绘制通关激励卡片；返回卡片高度 */
function drawCampaignClearCard(centerX, centerY, level, cheer) {
  const padX = rpx(36);
  const cardW = Math.min(W * 0.88, rpx(620));
  const innerW = cardW - padX * 2;
  const cheerSize = rpx(30);
  const cheerLh = rpx(48);
  const cheerFont = `500 ${crispFontSize(cheerSize)}px ${UI_FONT}`;
  const lines = wrapLines(String(cheer || ''), innerW, cheerFont);
  const headerH = rpx(108);
  const cardH = headerH + Math.max(1, lines.length) * cheerLh + rpx(28);
  const cardX = centerX - cardW / 2;
  const cardY = centerY - cardH / 2;

  roundRect(cardX, cardY, cardW, cardH, 22);
  ctx.fillStyle = COLORS.card;
  ctx.fill();
  ctx.strokeStyle = '#A5D6A7';
  ctx.lineWidth = 2;
  ctx.stroke();

  drawCoverText('通关', centerX, cardY + rpx(40), rpx(44), COLORS.win, rpx(6), null, 'bold');
  drawText(`第 ${level} 关 · ${level}/${MAX_LEVEL}`, centerX, cardY + rpx(84), rpx(24), COLORS.subtitle, 'center', UI_FONT, '500');

  const divY = cardY + headerH - rpx(8);
  ctx.strokeStyle = 'rgba(93, 64, 55, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cardX + padX, divY);
  ctx.lineTo(centerX - rpx(24), divY);
  ctx.moveTo(centerX + rpx(24), divY);
  ctx.lineTo(cardX + cardW - padX, divY);
  ctx.stroke();
  drawStone(centerX - rpx(8), divY, rpx(5), 1);
  drawStone(centerX + rpx(8), divY, rpx(5), 2);

  let y = divY + rpx(32);
  ctx.font = cheerFont;
  ctx.fillStyle = COLORS.btn;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], centerX, y);
    y += cheerLh;
  }
  return cardH;
}

function drawCampaignClearOverlay(level, cheer) {
  ctx.fillStyle = 'rgba(42, 26, 20, 0.42)';
  ctx.fillRect(0, 0, W, H);
  const centerY = Math.min(H * 0.42, SAFE_TOP + rpx(320));
  drawCampaignClearCard(W / 2, centerY, level, cheer);
}

function drawResultModal() {
  if (!game.gameOver || !game.gameStarted) return;

  const isWin = isPvpMode() ? game.winner === pvpMySide : game.winner === 1;
  const layout = getBoardLayout();
  const campaignCelebrate = !isPvpMode() && isWin && campaignClearCheer;
  const title = resultTitle || (isWin ? pick(WIN_TITLES) : pick(LOSE_TITLES));
  const sub = resultSub || (isWin ? pick(WIN_SUBS) : pick(LOSE_SUBS));
  resultTitle = title;
  resultSub = sub;

  const cardW = Math.min(W * 0.92, layout.size + 12);
  const pad = rpx(16);
  const bh = rpx(64);
  const cardH = campaignCelebrate ? pad * 2 + bh : layout.btnH;
  const cardX = (W - cardW) / 2;
  const cardY = layout.btnY;

  roundRect(cardX, cardY, cardW, cardH, 18);
  ctx.fillStyle = COLORS.card;
  ctx.fill();
  ctx.strokeStyle = isWin ? '#A5D6A7' : '#EF9A9A';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (!campaignCelebrate) {
    const titleColor = isWin ? COLORS.win : COLORS.lose;
    drawText(title, W / 2, cardY + pad + rpx(22), rpx(36), titleColor, 'center', UI_FONT, 'bold');
    drawText(sub, W / 2, cardY + pad + rpx(54), rpx(24), COLORS.subtitle, 'center', UI_FONT, '500');
  }

  const bw = rpx(210);
  const gap = rpx(18);
  const by = campaignCelebrate ? cardY + pad : cardY + cardH - pad - bh;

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
  } else if (isWin && game.level < MAX_LEVEL) {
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
    const lv = getSavedCampaignLevel();
    game.startLevel(lv);
  }

  drawBoard();

  if (game.gameOver && !isPvpMode() && game.winner === 1 && campaignClearCheer) {
    drawCampaignClearOverlay(game.level, campaignClearCheer);
  }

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

function wrapLines(text, maxWidth, fontSpec) {
  const raw = String(text || '');
  if (!raw) return [];
  ctx.font = fontSpec;
  const lines = [];
  let line = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\n') {
      lines.push(line);
      line = '';
      continue;
    }
    const trial = line + ch;
    if (line && ctx.measureText(trial).width > maxWidth) {
      lines.push(line);
      line = ch;
    } else {
      line = trial;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function openWhatsNewIfNeeded() {
  if (whatsNewOpen) return;
  if (!Version.shouldShowWhatsNew()) return;
  if (isPvpMode() && pvpRoomId) return;
  if (screen !== 'home') return;
  whatsNewPayload = Version.getWhatsNewPayload();
  whatsNewOpen = true;
  schedulePaint(true);
}

function closeWhatsNew() {
  whatsNewOpen = false;
  whatsNewPayload = null;
  whatsNewEmailHit = null;
  try {
    Version.markVersionSeen();
  } catch (e) {}
  schedulePaint(true);
}

let privacyQueue = [];
let privacyDialogOn = false;
let pendingPrivacyId = null;
let clipToken = 0;

function flushPrivacy(eventName) {
  const list = privacyQueue.slice();
  privacyQueue = [];
  privacyDialogOn = false;
  for (let i = 0; i < list.length; i++) {
    try { list[i]({ event: eventName }); } catch (e) {}
  }
}

function showPrivacyDialog() {
  privacyDialogOn = true;
  schedulePaint(true);
}

function drawPrivacyOverlay() {
  const title = '用户隐私保护提示';
  const body = '为方便你复制联系邮箱，需要使用剪切板。请阅读并同意《用户隐私保护指引》后继续。拒绝不影响正常游玩。';
  const link = '查看《用户隐私保护指引》';

  const padX = rpx(36);
  const cardW = Math.min(W * 0.88, rpx(640));
  const innerW = cardW - padX * 2;
  const bodySize = rpx(28);
  const bodyLh = rpx(46);
  const bodyFont = `500 ${crispFontSize(bodySize)}px ${UI_FONT}`;
  const lines = wrapLines(body, innerW, bodyFont);
  const btnH = rpx(68);
  const btnGap = rpx(20);
  const headerH = rpx(108);
  const linkH = rpx(56);
  const padBottom = rpx(28);
  const cardH = headerH + lines.length * bodyLh + rpx(16) + linkH + rpx(20) + btnH + padBottom;
  const cardX = (W - cardW) / 2;
  const cardY = Math.max(SAFE_TOP + rpx(16), (H - cardH) / 2);

  ctx.fillStyle = 'rgba(42, 26, 20, 0.42)';
  ctx.fillRect(0, 0, W, H);

  roundRect(cardX, cardY, cardW, cardH, 22);
  ctx.fillStyle = COLORS.card;
  ctx.fill();
  ctx.strokeStyle = COLORS.cardBorder;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  drawCoverText(title, W / 2, cardY + rpx(48), rpx(36), COLORS.title, rpx(4), null, 'bold');

  const divY = cardY + headerH - rpx(16);
  ctx.strokeStyle = 'rgba(93, 64, 55, 0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cardX + padX, divY);
  ctx.lineTo(W / 2 - rpx(28), divY);
  ctx.moveTo(W / 2 + rpx(28), divY);
  ctx.lineTo(cardX + cardW - padX, divY);
  ctx.stroke();
  drawStone(W / 2 - rpx(10), divY, rpx(6), 1);
  drawStone(W / 2 + rpx(10), divY, rpx(6), 2);

  let y = divY + rpx(36);
  ctx.font = bodyFont;
  ctx.fillStyle = COLORS.btn;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], cardX + padX, y);
    y += bodyLh;
  }

  y += rpx(8);
  ctx.font = `500 ${crispFontSize(rpx(26))}px ${UI_FONT}`;
  const linkW = ctx.measureText(link).width;
  const linkX = (W - linkW) / 2;
  ctx.fillStyle = COLORS.btn;
  ctx.textAlign = 'left';
  ctx.fillText(link, linkX, y);
  ctx.strokeStyle = COLORS.btn;
  ctx.lineWidth = Math.max(1, rpx(1.2));
  ctx.beginPath();
  ctx.moveTo(linkX, y + rpx(14));
  ctx.lineTo(linkX + linkW, y + rpx(14));
  ctx.stroke();
  addButton('privacyContract', linkX - rpx(8), y - rpx(22), linkW + rpx(16), rpx(44), '', 'hit');

  const bw = (innerW - btnGap) / 2;
  const by = cardY + cardH - padBottom - btnH;
  const left = cardX + padX;
  addButton('privacyDeny', left, by, bw, btnH, '拒绝', 'alt');
  addButton('privacyAgree', left + bw + btnGap, by, bw, btnH, '同意');
}

function setupPrivacy() {
  if (typeof wx.onNeedPrivacyAuthorization !== 'function') return;
  wx.onNeedPrivacyAuthorization((resolve) => {
    privacyQueue.push(resolve);
    try { resolve({ event: 'exposureAuthorization' }); } catch (e) {}
    if (!privacyDialogOn) showPrivacyDialog();
  });
}

function copyContactEmail() {
  const email = (whatsNewPayload && whatsNewPayload.email) || Version.CONTACT_EMAIL;
  const token = ++clipToken;
  const toast = (title) => {
    try { wx.showToast({ title: title, icon: 'none', duration: 2500 }); } catch (e) {}
  };
  if (typeof wx.setClipboardData !== 'function') {
    toast('当前环境不支持复制');
    return;
  }
  wx.setClipboardData({
    data: String(email),
    success() {
      if (token !== clipToken) return;
      toast('邮箱已复制');
    },
    fail(err) {
      if (token !== clipToken) return;
      const msg = (err && (err.errMsg || err.message)) || '';
      const errno = err && err.errno;
      if (errno === 112 || /not declared/i.test(msg)) {
        toast('声明未生效');
        return;
      }
      toast('复制失败，请重试');
    }
  });
}

function hitWhatsNewEmail(x, y) {
  const h = whatsNewEmailHit;
  if (!h) return false;
  return x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h;
}

/**
 * 页脚按「前文 + 邮箱 + 后文」排版，邮箱高亮并记录点击区域。
 * 返回占用高度（首行中线到末行中线 + 半行）。
 */
function drawFooterWithEmail(startX, startY, maxX, font, lh, before, email, hint, after) {
  ctx.font = font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const emailW = ctx.measureText(email).width;
  const hintW = ctx.measureText(hint || '').width;
  const pad = rpx(4);
  let x = startX;
  let y = startY;
  whatsNewEmailHit = null;

  function advance(w) {
    if (x > startX && x + w > maxX) {
      x = startX;
      y += lh;
    }
  }

  function drawRun(text, color) {
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const w = ctx.measureText(ch).width;
      advance(w);
      ctx.fillStyle = color;
      ctx.fillText(ch, x, y);
      x += w;
    }
  }

  drawRun(before, COLORS.title);
  // 仅邮箱高亮可点；「（点击复制）」为普通说明文字
  advance(emailW + hintW + pad * 2);
  const emailX = x;
  const emailY = y;
  ctx.fillStyle = '#2E7D32';
  ctx.fillText(email, x, y);
  ctx.strokeStyle = '#2E7D32';
  ctx.lineWidth = Math.max(1, rpx(1.2));
  const underlineY = y + lh * 0.32;
  ctx.beginPath();
  ctx.moveTo(emailX, underlineY);
  ctx.lineTo(emailX + emailW, underlineY);
  ctx.stroke();
  whatsNewEmailHit = {
    x: emailX - pad,
    y: emailY - lh * 0.55,
    w: emailW + pad * 2,
    h: lh * 1.15
  };
  x += emailW;
  if (hint) {
    ctx.fillStyle = COLORS.title;
    ctx.fillText(hint, x, y);
    x += hintW;
  }
  drawRun(after, COLORS.title);
  return y - startY + lh;
}

function drawWhatsNewOverlay() {
  const payload = whatsNewPayload || Version.getWhatsNewPayload();
  const padX = rpx(34);
  const padTop = rpx(28);
  const padBottom = rpx(22);
  const btnH = rpx(64);
  const btnGap = rpx(16);
  const headerH = rpx(92);
  const cardW = Math.min(W * 0.9, rpx(620));
  const innerW = cardW - padX * 2;
  const textW = innerW - rpx(28);
  const maxCardH = H - SAFE_TOP - rpx(32);

  // 先按「理想高度」估卡片，再对中间区域自动缩小字号，保证不遮挡
  let bodySize = rpx(30);
  let bodyLh = rpx(46);
  let blockGap = rpx(14);
  let midGap = rpx(18);

  const measure = (size, lh, gap) => {
    const font = `500 ${crispFontSize(size)}px ${UI_FONT}`;
    const blocks = [];
    let nh = 0;
    for (let i = 0; i < payload.notes.length; i++) {
      const lines = wrapLines(payload.notes[i], textW, font);
      blocks.push({ indexLabel: `${i + 1}`, lines });
      nh += Math.max(1, lines.length) * lh + gap;
    }
    nh = Math.max(nh - gap, lh);
    const thank = splitThankYou(payload.footerBefore || '');
    const leadSize = size;
    const leadLh = lh + rpx(4);
    const leadLines = thank.lead ? thankYouLines(thank.lead, innerW, leadSize) : [];
    const leadH = leadLines.length ? leadLines.length * leadLh + rpx(8) : 0;
    const footerText = (thank.rest || '')
      + (payload.email || '')
      + (payload.emailHint || Version.EMAIL_COPY_HINT || '')
      + (payload.footerAfter || payload.footer || '');
    const fl = wrapLines(footerText, innerW, font);
    const fh = Math.max(1, fl.length) * lh + lh * 0.35;
    const creditsTitle = payload.creditsTitle || Version.CREDITS_TITLE || '';
    const creditsLines = payload.creditsLines || Version.CREDITS_LINES || [];
    const creditsTitleSize = size;
    const creditsBodySize = Math.max(rpx(20), size - rpx(2));
    const creditsTitleLh = lh + rpx(2);
    const creditsBodyLh = lh;
    const credits = measureCredits(
      creditsTitle, creditsLines, innerW,
      creditsTitleSize, creditsBodySize, creditsTitleLh, creditsBodyLh
    );
    const creditsH = credits.h ? rpx(12) + credits.h : 0;
    return {
      font,
      blocks,
      notesH: nh,
      footH: fh,
      leadSize,
      leadLh,
      leadH,
      footerRest: thank.rest,
      lead: thank.lead,
      creditsTitle,
      creditsLines,
      creditsTitleSize,
      creditsBodySize,
      creditsTitleLh,
      creditsBodyLh,
      creditsH,
      contentH: nh + midGap + leadH + fh + creditsH
    };
  };

  let fitted = measure(bodySize, bodyLh, blockGap);
  const frameH = padTop + headerH + rpx(22) + btnGap + btnH + padBottom;
  let cardH = Math.min(maxCardH, frameH + fitted.contentH);
  let midAvail = cardH - frameH;

  let guard = 0;
  while (fitted.contentH > midAvail && bodySize > rpx(20) && guard < 14) {
    bodySize -= rpx(1);
    bodyLh = Math.max(rpx(30), bodySize + rpx(12));
    blockGap = Math.max(rpx(8), blockGap - 1);
    midGap = Math.max(rpx(12), midGap - 1);
    fitted = measure(bodySize, bodyLh, blockGap);
    cardH = Math.min(maxCardH, frameH + fitted.contentH);
    midAvail = cardH - frameH;
    guard += 1;
  }

  // 最终以装下全部文字为准撑开卡片（不超过屏高）
  cardH = Math.min(maxCardH, frameH + fitted.contentH);
  const cardX = (W - cardW) / 2;
  const cardY = Math.max(SAFE_TOP + rpx(8), (H - cardH) / 2);

  const noteBlocks = fitted.blocks;
  const bodyFont = fitted.font;

  ctx.fillStyle = 'rgba(42, 26, 20, 0.42)';
  ctx.fillRect(0, 0, W, H);

  roundRect(cardX, cardY, cardW, cardH, 22);
  ctx.fillStyle = COLORS.card;
  ctx.fill();
  ctx.strokeStyle = COLORS.cardBorder;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  roundRect(cardX, cardY, cardW, cardH, 22);
  ctx.clip();
  const wash = ctx.createRadialGradient(
    cardX + cardW * 0.5,
    cardY + rpx(16),
    rpx(8),
    cardX + cardW * 0.5,
    cardY + rpx(16),
    cardW * 0.55
  );
  wash.addColorStop(0, 'rgba(166, 124, 82, 0.10)');
  wash.addColorStop(1, 'rgba(166, 124, 82, 0)');
  ctx.fillStyle = wash;
  ctx.fillRect(cardX, cardY, cardW, rpx(140));
  ctx.restore();

  drawCoverText(payload.title, W / 2, cardY + padTop + rpx(22), rpx(38), COLORS.title, rpx(8), null, 'bold');
  drawText(payload.subtitle, W / 2, cardY + padTop + rpx(60), rpx(22), COLORS.subtitle, 'center', UI_FONT, '600');

  const divY = cardY + padTop + headerH - rpx(14);
  ctx.strokeStyle = 'rgba(93, 64, 55, 0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cardX + padX, divY);
  ctx.lineTo(W / 2 - rpx(28), divY);
  ctx.moveTo(W / 2 + rpx(28), divY);
  ctx.lineTo(cardX + cardW - padX, divY);
  ctx.stroke();
  drawStone(W / 2 - rpx(10), divY, rpx(6), 1);
  drawStone(W / 2 + rpx(10), divY, rpx(6), 2);

  let y = divY + rpx(24) + bodySize * 0.35;
  ctx.textBaseline = 'middle';

  for (let n = 0; n < noteBlocks.length; n++) {
    const block = noteBlocks[n];
    const bulletX = cardX + padX + rpx(10);
    ctx.beginPath();
    ctx.arc(bulletX, y, rpx(5), 0, Math.PI * 2);
    ctx.fillStyle = n % 2 === 0 ? COLORS.btn : COLORS.btnAlt;
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.font = bodyFont;
    ctx.fillStyle = COLORS.title;
    for (let li = 0; li < block.lines.length; li++) {
      ctx.fillText(block.lines[li], cardX + padX + rpx(28), y + li * bodyLh);
    }
    y += block.lines.length * bodyLh + blockGap;
  }

  const dashY = y - blockGap + midGap * 0.4;
  ctx.strokeStyle = 'rgba(141, 110, 99, 0.35)';
  ctx.lineWidth = 1;
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash([rpx(4), rpx(6)]);
  ctx.beginPath();
  ctx.moveTo(cardX + padX, dashY);
  ctx.lineTo(cardX + cardW - padX, dashY);
  ctx.stroke();
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);

  y = dashY + rpx(20) + fitted.leadSize * 0.45;
  if (fitted.lead) {
    const used = drawThankYouLines(W / 2, y, fitted.lead, innerW, fitted.leadSize, fitted.leadLh);
    y += used + rpx(8);
  }
  y += drawFooterWithEmail(
    cardX + padX,
    y,
    cardX + cardW - padX,
    bodyFont,
    bodyLh,
    fitted.footerRest || '',
    payload.email || Version.CONTACT_EMAIL,
    payload.emailHint || Version.EMAIL_COPY_HINT || '',
    payload.footerAfter || ''
  );
  if (fitted.creditsH) {
    y += rpx(12);
    drawCreditsBlock(
      W / 2, y,
      fitted.creditsTitle, fitted.creditsLines, innerW,
      fitted.creditsTitleSize, fitted.creditsBodySize,
      fitted.creditsTitleLh, fitted.creditsBodyLh
    );
  }

  const bw = rpx(260);
  const bx = (W - bw) / 2;
  const by = cardY + cardH - padBottom - btnH;
  addButton('whatsNewOk', bx, by, bw, btnH, '知道了');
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
    case 'settings':
      renderSettings();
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

  if (privacyDialogOn) {
    buttons = [];
    drawPrivacyOverlay();
  } else if (whatsNewOpen) {
    buttons = [];
    drawWhatsNewOverlay();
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
  if (isWin) {
    campaignClearCheer = pickLevelClearCheer();
    resultTitle = '过关！';
    resultSub = '';
  } else {
    campaignClearCheer = '';
    resultTitle = pick(LOSE_TITLES);
    resultSub = pick(LOSE_SUBS);
  }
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
  if (privacyDialogOn) {
    if (id === 'privacyContract') {
      try {
        if (typeof wx.openPrivacyContract === 'function') wx.openPrivacyContract({});
      } catch (e) {}
    }
    return;
  }
  if (whatsNewOpen && id !== 'whatsNewOk' && id !== 'copyEmail') return;
  switch (id) {
    case 'copyEmail':
      copyContactEmail();
      return;
    case 'whatsNewOk':
      closeWhatsNew();
      return;
    case 'start':
      clearOppTimer();
      clearPvpSession();
      statsRecorded = false;
      screen = 'game';
      resetGameState();
      game.startLevel(getSavedCampaignLevel());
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
    case 'settings':
      clearOppTimer();
      stopRankAnim();
      settingsView = 'menu';
      screen = 'settings';
      break;
    case 'setRules':
      settingsView = 'rules';
      break;
    case 'setVersion':
      settingsView = 'version';
      break;
    case 'setContact':
      settingsView = 'contact';
      break;
    case 'backSettings':
      settingsView = 'menu';
      whatsNewEmailHit = null;
      break;
    case 'backHome':
      stopRankAnim();
      settingsView = 'menu';
      whatsNewEmailHit = null;
      screen = 'home';
      campaignClearCheer = '';
      killGameSession(true);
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
      campaignClearCheer = '';
      invalidateWinCellMap();
      break;
    }
    case 'nextLevel': {
      clearOppTimer();
      statsRecorded = false;
      const next = Math.min(MAX_LEVEL, (game.level || 1) + 1);
      saveCampaignLevel(next);
      game.reset();
      game.startLevel(next);
      resultTitle = '';
      resultSub = '';
      campaignClearCheer = '';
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
  if (privacyDialogOn) return;
  if (whatsNewOpen) {
    const btnId = hitButton(x, y);
    if (btnId === 'whatsNewOk') handleAction(btnId);
    return;
  }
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

let pendingEmailCopy = false;

function onTouchStart(e) {
  if (!e.touches || !e.touches.length) return;
  const x = e.touches[0].clientX;
  const y = e.touches[0].clientY;
  if (privacyDialogOn) {
    pendingEmailCopy = false;
    const id = hitButton(x, y);
    pendingPrivacyId = (id === 'privacyAgree' || id === 'privacyDeny') ? id : null;
    if (id === 'privacyContract') handleAction(id);
    return;
  }
  pendingPrivacyId = null;
  // 剪贴板与隐私同意都只认完整点击（touchend），按下时调用会被微信判失败
  if ((whatsNewOpen || (screen === 'settings' && settingsView === 'contact')) && hitWhatsNewEmail(x, y)) {
    pendingEmailCopy = true;
    return;
  }
  pendingEmailCopy = false;
  handleTouch(x, y);
}

function finishPrivacyTap(id) {
  if (id === 'privacyAgree') {
    clipToken++;
    flushPrivacy('agree');
    copyContactEmail();
    schedulePaint(true);
    return;
  }
  if (id === 'privacyDeny') {
    clipToken++;
    flushPrivacy('disagree');
    schedulePaint(true);
  }
}

function onTouchEnd(e) {
  if (pendingPrivacyId) {
    const id = pendingPrivacyId;
    pendingPrivacyId = null;
    const t = e && e.changedTouches && e.changedTouches[0];
    const hit = t ? hitButton(t.clientX, t.clientY) : id;
    if (hit && hit !== id) return;
    finishPrivacyTap(id);
    return;
  }
  if (!pendingEmailCopy) return;
  pendingEmailCopy = false;
  if (!whatsNewOpen && !(screen === 'settings' && settingsView === 'contact')) return;
  copyContactEmail();
}

function onTouchCancel() {
  pendingEmailCopy = false;
  pendingPrivacyId = null;
}

wx.onTouchStart(onTouchStart);
if (typeof wx.onTouchEnd === 'function') wx.onTouchEnd(onTouchEnd);
if (typeof wx.onTouchCancel === 'function') wx.onTouchCancel(onTouchCancel);

wx.onHide(() => {
  appActive = false;
  clearOppTimer();
  stopRankAnim();
  try {
    Rank.flush();
  } catch (e) {}
  try {
    pausePvpForBackground();
  } catch (e) {}
});

wx.onShow((res) => {
  appActive = true;
  try {
    // 对战中优先恢复房间，避免分享 query 再次触发进房流程
    if (isPvpMode() && pvpRoomId) {
      resumePvpAfterForeground();
      return;
    }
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
  setupPrivacy();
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

  let joinedByInvite = false;
  try {
    const launch = wx.getLaunchOptionsSync && wx.getLaunchOptionsSync();
    if (launch && launch.query) joinedByInvite = !!tryConsumePvpQuery(launch.query);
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

  // 首屏绘制后再弹版本说明，避免挡住启动；邀请进房时延后到回到首页再弹
  setTimeout(() => {
    if (!appActive) return;
    if (joinedByInvite || (isPvpMode() && pvpRoomId)) return;
    try {
      openWhatsNewIfNeeded();
    } catch (e) {}
  }, 480);
}

boot();
