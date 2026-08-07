/**
 * 好友对战同步：使用微信小游戏房间服务（GameServerManager）
 * 不依赖云开发，无额外云费用。
 *
 * 说明：
 * - 开发者工具模拟器通常不可用，请用真机（开发版/体验版均可）
 * - login() 为 Promise；createRoom/joinRoom/broadcast 多为回调
 */
let gsm = null;
let accessInfo = '';
let onStateCb = null;
let onPeerCb = null;
let listenersBound = false;
let lastErr = '';
let loggedIn = false;

let onBroadcastHandler = null;
let onRoomInfoHandler = null;
let onLogoutHandler = null;

const API_TIMEOUT = 12000;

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

function getGsm() {
  if (gsm) return gsm;
  if (typeof wx.getGameServerManager !== 'function') {
    throw new Error('当前微信版本不支持房间对战，请升级微信后用真机重试');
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
      reject(new Error(`${label} 超时。请用真机开发版/体验版测试（模拟器不支持房间服务）。`));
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

function callCallbackApi(method, options) {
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
      fn.call(
        manager,
        Object.assign({}, options || {}, {
          success(res) {
            resolve(res && res.data ? res.data : res);
          },
          fail(err) {
            const msg = (err && (err.errMsg || err.message)) || `${method} 失败`;
            lastErr = msg;
            reject(new Error(msg));
          }
        })
      );
    }),
    method
  );
}

function login() {
  if (loggedIn) return Promise.resolve();
  let manager;
  try {
    manager = getGsm();
  } catch (e) {
    return Promise.reject(e);
  }

  // 文档：login() 返回 Promise，无 success/fail 回调参数
  let ret;
  try {
    ret = manager.login();
  } catch (e) {
    return Promise.reject(e);
  }

  const p =
    ret && typeof ret.then === 'function'
      ? ret
      : new Promise((resolve, reject) => {
          // 兼容旧写法
          try {
            manager.login({
              success: resolve,
              fail: reject
            });
          } catch (e) {
            reject(e);
          }
        });

  return withTimeout(p, 'login').then(() => {
    loggedIn = true;
  });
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

  listenersBound = true;
}

function stopSync() {
  unbindListeners();
  onStateCb = null;
  onPeerCb = null;
  accessInfo = '';
  try {
    if (gsm && typeof gsm.logout === 'function') {
      const ret = gsm.logout();
      if (ret && typeof ret.then === 'function') {
        ret.catch(() => {});
      }
    }
  } catch (e) {}
  loggedIn = false;
}

function startSync(ai, handlers) {
  accessInfo = ai;
  onStateCb = handlers && handlers.onState;
  onPeerCb = handlers && handlers.onPeer;
  bindListeners();
}

function createRoom() {
  return login()
    .then(() =>
      callCallbackApi('createRoom', {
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
      callCallbackApi('joinRoom', {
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
  return callCallbackApi('broadcastInRoom', { msg });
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

function getLastError() {
  return lastErr;
}

function getSetupHint() {
  return '请用手机微信打开「开发版」或「体验版」测试；开发者工具模拟器不支持房间服务。两边需都是真机。';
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
  startSync,
  stopSync,
  getLastError,
  getSetupHint
};
