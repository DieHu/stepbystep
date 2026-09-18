/**
 * 好友对战：微信房间服务（GameServerManager）实时同步
 * 分享只负责邀请进房，双方进房后广播落子。
 */
let gsm = null;
let accessInfo = '';
let onStateCb = null;
let onPeerCb = null;
let onControlCb = null;
let listenersBound = false;
let lastErr = '';
let loggedIn = false;

let onBroadcastHandler = null;
let onRoomInfoHandler = null;
let onLogoutHandler = null;

const API_TIMEOUT = 15000;
const LOGIN_RETRY = 2;

function encodeBoard(board) {
  let s = '';
  for (let i = 0; i < 15; i++) {
    const row = board[i];
    for (let j = 0; j < 15; j++) s += row[j] || 0;
  }
  return s;
}

function decodeBoard(str) {
  const board = Array.from({ length: 15 }, () => Array(15).fill(0));
  if (!str || str.length < 225) return board;
  for (let k = 0; k < 225; k++) {
    const v = str.charCodeAt(k) - 48;
    board[(k / 15) | 0][k % 15] = v === 1 || v === 2 ? v : 0;
  }
  return board;
}

function parseQuery(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  const out = {};
  String(raw).split('&').forEach((pair) => {
    if (!pair) return;
    const i = pair.indexOf('=');
    if (i < 0) {
      out[decodeURIComponent(pair)] = '';
      return;
    }
    out[decodeURIComponent(pair.slice(0, i))] = decodeURIComponent(pair.slice(i + 1));
  });
  return out;
}

function buildInviteQuery(ai) {
  return `pvp=1&ai=${encodeURIComponent(ai)}`;
}

function parseInvite(query) {
  const q = parseQuery(query);
  if (String(q.pvp) !== '1') return null;
  const ai = q.ai || q.rid;
  if (!ai) return null;
  return { accessInfo: String(ai) };
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getGsm() {
  if (gsm) return gsm;
  if (typeof wx.getGameServerManager !== 'function') {
    throw new Error('当前微信版本不支持房间对战，请升级微信后重试');
  }
  gsm = wx.getGameServerManager();
  return gsm;
}

function withTimeout(promise, label) {
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      lastErr = `${label} 超时`;
      reject(new Error(`${label} 超时，请检查网络后重试`));
    }, API_TIMEOUT);

    Promise.resolve(promise).then(
      (v) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const msg = (e && (e.errMsg || e.message)) || `${label} 失败`;
        lastErr = msg;
        reject(e instanceof Error ? e : new Error(msg));
      }
    );
  });
}

function ensureWxLogin() {
  return new Promise((resolve) => {
    if (typeof wx.login !== 'function') {
      resolve();
      return;
    }
    try {
      wx.login({
        timeout: 8000,
        complete() {
          resolve();
        }
      });
    } catch (e) {
      resolve();
    }
  });
}

function forceLogout() {
  return new Promise((resolve) => {
    loggedIn = false;
    if (!gsm || typeof gsm.logout !== 'function') {
      resolve();
      return;
    }
    try {
      const ret = gsm.logout();
      if (ret && typeof ret.then === 'function') {
        ret.then(resolve, resolve);
      }
      setTimeout(resolve, 1200);
    } catch (e) {
      resolve();
    }
  });
}

/** 官方 login() 无参数，仅返回 Promise；勿传 success/fail，否则部分环境会挂起 */
function loginOnce() {
  if (loggedIn) return Promise.resolve();
  let manager;
  try {
    manager = getGsm();
  } catch (e) {
    return Promise.reject(e);
  }

  return withTimeout(Promise.resolve(manager.login()), 'login').then(() => {
    loggedIn = true;
  });
}

function login() {
  if (loggedIn) return Promise.resolve();
  let attempt = 0;

  const run = () => {
    attempt += 1;
    return ensureWxLogin()
      .then(() => loginOnce())
      .catch((err) => {
        loggedIn = false;
        if (attempt >= LOGIN_RETRY) return Promise.reject(err);
        return forceLogout()
          .then(() => delay(300 * attempt))
          .then(run);
      });
  };

  return run();
}

function callApi(method, options) {
  return withTimeout(
    new Promise((resolve, reject) => {
      let manager;
      try {
        manager = getGsm();
      } catch (e) {
        reject(e);
        return;
      }
      const fn = manager[method];
      if (typeof fn !== 'function') {
        reject(new Error(`不支持接口 ${method}`));
        return;
      }

      let settled = false;
      const ok = (res) => {
        if (settled) return;
        settled = true;
        resolve(res && res.data != null ? res.data : res);
      };
      const bad = (err) => {
        if (settled) return;
        settled = true;
        const msg = (err && (err.errMsg || err.message)) || `${method} 失败`;
        lastErr = msg;
        reject(err instanceof Error ? err : new Error(msg));
      };

      try {
        const ret = fn.call(
          manager,
          Object.assign({}, options || {}, {
            success: ok,
            fail: bad
          })
        );
        // 官方多为 Promise；若同时走回调，settled 防重复
        if (ret && typeof ret.then === 'function') {
          ret.then(ok, bad);
        }
      } catch (e) {
        bad(e);
      }
    }),
    method
  );
}

function emptyState() {
  return {
    rid: accessInfo,
    status: 'waiting',
    board: decodeBoard(''),
    currentPlayer: 1,
    ver: 0,
    gameOver: false,
    winner: null,
    lastMove: null
  };
}

function parseMsg(raw) {
  if (!raw) return null;
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (e) {
    return null;
  }
}

function msgToState(msg) {
  if (!msg || msg.t !== 's') return null;
  const lastMove = msg.li >= 0 && msg.lj >= 0 ? [msg.li, msg.lj] : null;
  return {
    rid: accessInfo,
    status: msg.go ? 'finished' : msg.wait ? 'waiting' : 'playing',
    board: decodeBoard(msg.b || ''),
    currentPlayer: msg.cp === 2 ? 2 : 1,
    ver: Math.max(0, msg.v || 0),
    gameOver: !!msg.go,
    winner: msg.w === 1 || msg.w === 2 ? msg.w : null,
    lastMove
  };
}

function buildStateMsg(payload) {
  return JSON.stringify({
    t: 's',
    v: payload.ver,
    cp: payload.currentPlayer,
    go: payload.gameOver ? 1 : 0,
    w: payload.winner || 0,
    wait: payload.waiting ? 1 : 0,
    b: payload.boardStr,
    li: payload.lastMove ? payload.lastMove[0] : -1,
    lj: payload.lastMove ? payload.lastMove[1] : -1
  });
}

function unbindListeners() {
  if (!gsm || !listenersBound) {
    listenersBound = false;
    return;
  }
  try {
    if (onBroadcastHandler && typeof gsm.offBroadcast === 'function') {
      gsm.offBroadcast(onBroadcastHandler);
    } else if (typeof gsm.offBroadcast === 'function') {
      gsm.offBroadcast();
    }
  } catch (e) {}
  try {
    if (onRoomInfoHandler && typeof gsm.offRoomInfoChange === 'function') {
      gsm.offRoomInfoChange(onRoomInfoHandler);
    } else if (typeof gsm.offRoomInfoChange === 'function') {
      gsm.offRoomInfoChange();
    }
  } catch (e) {}
  try {
    if (onLogoutHandler && typeof gsm.offLogout === 'function') {
      gsm.offLogout(onLogoutHandler);
    }
  } catch (e) {}
  onBroadcastHandler = null;
  onRoomInfoHandler = null;
  onLogoutHandler = null;
  listenersBound = false;
}

function bindListeners() {
  const manager = getGsm();
  unbindListeners();

  onBroadcastHandler = (res) => {
    const msg = parseMsg(res && res.msg);
    if (!msg) return;
    if (msg.t === 'join' || msg.t === 'ping') {
      if (typeof onPeerCb === 'function') onPeerCb(msg.t);
      return;
    }
    // 再来一盘：邀请 / 同意 / 拒绝
    if (msg.t === 'rm_req' || msg.t === 'rm_ok' || msg.t === 'rm_no') {
      if (typeof onControlCb === 'function') onControlCb(msg);
      return;
    }
    // 切后台暂停 / 回前台继续
    if (msg.t === 'pause' || msg.t === 'resume') {
      if (typeof onControlCb === 'function') onControlCb(msg);
      return;
    }
    const state = msgToState(msg);
    if (state && typeof onStateCb === 'function') onStateCb(state);
  };

  onRoomInfoHandler = (res) => {
    const info = res || {};
    const members =
      (info.roomInfo && info.roomInfo.memberList) ||
      info.memberList ||
      (info.data && info.data.memberList) ||
      [];
    const count = Array.isArray(members)
      ? members.length
      : info.memberNum || info.maxMemberNumConnected || 0;
    if (count >= 2 && typeof onPeerCb === 'function') {
      onPeerCb('member');
    }
  };

  onLogoutHandler = () => {
    loggedIn = false;
  };

  manager.onBroadcast(onBroadcastHandler);
  manager.onRoomInfoChange(onRoomInfoHandler);
  try {
    if (typeof manager.onLogout === 'function') {
      manager.onLogout(onLogoutHandler);
    }
  } catch (e) {}

  // 游戏服务断线时尽量自动重连（有则接）
  try {
    if (typeof manager.onDisconnect === 'function' && typeof manager.reconnect === 'function') {
      manager.onDisconnect(() => {
        if (!accessInfo) return;
        callApi('reconnect', { accessInfo }).catch(() => {
          loggedIn = false;
        });
      });
    }
  } catch (e) {}

  listenersBound = true;
}

/** 换局软清理：保留登录态，避免反复 logout/login */
function resetSession() {
  unbindListeners();
  onStateCb = null;
  onPeerCb = null;
  onControlCb = null;
  accessInfo = '';
}

function stopSync() {
  resetSession();
  forceLogout();
}

function startSync(ai, handlers) {
  accessInfo = ai;
  onStateCb = handlers && handlers.onState;
  onPeerCb = handlers && handlers.onPeer;
  onControlCb = handlers && handlers.onControl;
  bindListeners();
}

function createRoom() {
  return login()
    .then(() =>
      callApi('createRoom', {
        maxMemberNum: 2,
        startPercent: 0,
        needUserInfo: false,
        gameLastTime: 3600,
        memberExtInfo: '1'
      })
    )
    .then((data) => {
      const ai = (data && data.accessInfo) || (data && data.data && data.data.accessInfo);
      if (!ai) {
        return Promise.reject(new Error('创建房间失败：未返回 accessInfo'));
      }
      accessInfo = ai;
      return {
        rid: ai,
        accessInfo: ai,
        mySide: 1,
        state: emptyState()
      };
    });
}

function joinRoom(ai) {
  return login()
    .then(() =>
      callApi('joinRoom', {
        accessInfo: ai,
        memberExtInfo: '2'
      })
    )
    .then(() => {
      accessInfo = ai;
      return broadcastRaw(JSON.stringify({ t: 'join' })).then(
        () => ({
          rid: ai,
          accessInfo: ai,
          mySide: 2,
          state: Object.assign(emptyState(), { status: 'playing' })
        }),
        () => ({
          rid: ai,
          accessInfo: ai,
          mySide: 2,
          state: Object.assign(emptyState(), { status: 'playing' })
        })
      );
    });
}

function broadcastRaw(msg) {
  return callApi('broadcastInRoom', { msg });
}

function pushMove(rid, payload) {
  return broadcastRaw(
    buildStateMsg({
      ver: payload.ver,
      currentPlayer: payload.currentPlayer,
      gameOver: payload.gameOver,
      winner: payload.winner,
      waiting: false,
      boardStr: payload.boardStr,
      lastMove: payload.lastMove
    })
  );
}

function notifyReady(payload) {
  return broadcastRaw(
    buildStateMsg({
      ver: payload.ver || 0,
      currentPlayer: payload.currentPlayer || 1,
      gameOver: false,
      winner: 0,
      waiting: false,
      boardStr: payload.boardStr || encodeBoard(decodeBoard('')),
      lastMove: null
    })
  );
}

function requestRematch(payload) {
  return broadcastRaw(
    JSON.stringify({
      t: 'rm_req',
      n: payload.n || 1,
      title: payload.title || '不服再战',
      from: payload.from || 1,
      v: payload.ver || 0
    })
  );
}

function respondRematch(payload) {
  return broadcastRaw(
    JSON.stringify({
      t: payload.accept ? 'rm_ok' : 'rm_no',
      n: payload.n || 1,
      from: payload.from || 1,
      v: payload.ver || 0
    })
  );
}

function notifyPause(payload) {
  return broadcastRaw(
    JSON.stringify({
      t: 'pause',
      from: payload.from || 1,
      v: payload.ver || 0
    })
  );
}

function notifyResume(payload) {
  return broadcastRaw(
    JSON.stringify({
      t: 'resume',
      from: payload.from || 1,
      v: payload.ver || 0
    })
  );
}

/**
 * 切回前台后恢复房间连接：重新 login，必要时 reconnect / 再 joinRoom。
 * 不清理本地对局状态，仅恢复通道以便继续广播。
 */
function ensureInRoom(ai, mySide) {
  const target = ai || accessInfo;
  if (!target) return Promise.reject(new Error('房间已失效'));
  accessInfo = target;
  const side = mySide === 2 ? 2 : 1;

  return login()
    .then(() => {
      bindListeners();
      const manager = getGsm();
      if (typeof manager.reconnect === 'function') {
        return callApi('reconnect', { accessInfo: target }).catch(() => null);
      }
      return null;
    })
    .then(() => {
      // 已在房则 getRoomInfo 成功；否则尝试用原执棋身份重新加入
      if (typeof getGsm().getRoomInfo !== 'function') return null;
      return callApi('getRoomInfo', {}).catch(() =>
        callApi('joinRoom', {
          accessInfo: target,
          memberExtInfo: String(side)
        }).catch(() => null)
      );
    })
    .then(() => ({ accessInfo: target }));
}

function getLastError() {
  return lastErr;
}

function getSetupHint() {
  return '请用手机微信打开，并保持网络畅通；双方均需真机。';
}

module.exports = {
  encodeBoard,
  decodeBoard,
  parseQuery,
  buildInviteQuery,
  parseInvite,
  createRoom,
  joinRoom,
  pushMove,
  notifyReady,
  requestRematch,
  respondRematch,
  notifyPause,
  notifyResume,
  ensureInRoom,
  startSync,
  stopSync,
  resetSession,
  getLastError,
  getSetupHint
};
