const STORAGE_KEY = 'miaozilianzhu_stats_v1';
const PROFILE_KEY = 'miaozilianzhu_profile_v1';
const STATS_FILE = 'miaozilianzhu_stats_v1.json';

// 关系链托管 key（免费，非云开发计费）
const CLOUD_KEYS = {
  score: 'score',
  wins: 'wins',
  losses: 'losses',
  played: 'played',
  winRate: 'winRate'
};

let memStats = null;
let memProfile = null;
let restoring = false;

function defaultStats() {
  return { wins: 0, losses: 0, played: 0 };
}

function normalizeStats(obj) {
  if (!obj || typeof obj !== 'object') return defaultStats();
  const wins = Math.max(0, parseInt(obj.wins, 10) || 0);
  const losses = Math.max(0, parseInt(obj.losses, 10) || 0);
  let played = Math.max(0, parseInt(obj.played, 10) || 0);
  if (played < wins + losses) played = wins + losses;
  return { wins, losses, played };
}

function pickBetter(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  if (b.played !== a.played) return b.played > a.played ? b : a;
  if (b.wins !== a.wins) return b.wins > a.wins ? b : a;
  if (b.losses !== a.losses) return b.losses > a.losses ? b : a;
  return a;
}

function statsFilePath() {
  try {
    if (wx.env && wx.env.USER_DATA_PATH) {
      return `${wx.env.USER_DATA_PATH}/${STATS_FILE}`;
    }
  } catch (e) {}
  return '';
}

function readFromStorage() {
  try {
    const raw = wx.getStorageSync(STORAGE_KEY);
    if (raw != null && raw !== '') {
      if (typeof raw === 'string') {
        try {
          const parsed = normalizeStats(JSON.parse(raw));
          if (parsed.played > 0 || parsed.wins > 0 || parsed.losses > 0) return parsed;
        } catch (e) {}
      } else {
        const parsed = normalizeStats(raw);
        if (parsed.played > 0 || parsed.wins > 0 || parsed.losses > 0) return parsed;
      }
    }
  } catch (e) {}

  // 分字段备份（部分机型整包对象写入不稳定）
  try {
    const wins = Math.max(0, parseInt(wx.getStorageSync(`${STORAGE_KEY}_wins`), 10) || 0);
    const losses = Math.max(0, parseInt(wx.getStorageSync(`${STORAGE_KEY}_losses`), 10) || 0);
    const played = Math.max(0, parseInt(wx.getStorageSync(`${STORAGE_KEY}_played`), 10) || 0);
    if (wins > 0 || losses > 0 || played > 0) {
      return normalizeStats({ wins, losses, played });
    }
  } catch (e) {}
  return null;
}

function readFromFile() {
  try {
    const path = statsFilePath();
    if (!path || typeof wx.getFileSystemManager !== 'function') return null;
    const fs = wx.getFileSystemManager();
    const raw = fs.readFileSync(path, 'utf8');
    if (!raw) return null;
    return normalizeStats(typeof raw === 'string' ? JSON.parse(raw) : raw);
  } catch (e) {
    return null;
  }
}

function writeStorage(stats) {
  const payload = JSON.stringify(stats);
  try {
    wx.setStorageSync(STORAGE_KEY, payload);
  } catch (e) {}
  try {
    wx.setStorageSync(`${STORAGE_KEY}_wins`, String(stats.wins));
    wx.setStorageSync(`${STORAGE_KEY}_losses`, String(stats.losses));
    wx.setStorageSync(`${STORAGE_KEY}_played`, String(stats.played));
  } catch (e) {}
  try {
    wx.setStorage({ key: STORAGE_KEY, data: payload });
  } catch (e) {}
}

function writeFile(stats) {
  try {
    const path = statsFilePath();
    if (!path || typeof wx.getFileSystemManager !== 'function') return;
    wx.getFileSystemManager().writeFileSync(path, JSON.stringify(stats), 'utf8');
  } catch (e) {}
}

function loadStats() {
  if (memStats) {
    return {
      wins: memStats.wins,
      losses: memStats.losses,
      played: memStats.played
    };
  }
  const merged = pickBetter(readFromStorage(), readFromFile()) || defaultStats();
  memStats = merged;
  // 双写补齐：避免只存在一处时下次读不到
  if (merged.played > 0 || merged.wins > 0 || merged.losses > 0) {
    writeStorage(merged);
    writeFile(merged);
  }
  return {
    wins: merged.wins,
    losses: merged.losses,
    played: merged.played
  };
}

function saveStats(stats) {
  const normalized = normalizeStats(stats);
  memStats = normalized;
  writeStorage(normalized);
  writeFile(normalized);
  return normalized;
}

function calcWinRate(stats) {
  if (!stats.played) return 0;
  return Math.round((stats.wins / stats.played) * 10000) / 100;
}

function calcScore(stats) {
  const rate = calcWinRate(stats);
  return Math.round(rate * 10000) + Math.min(stats.wins, 9999);
}

function loadProfile() {
  if (memProfile) {
    return {
      nickName: memProfile.nickName || '',
      avatarUrl: memProfile.avatarUrl || ''
    };
  }
  try {
    const raw = wx.getStorageSync(PROFILE_KEY);
    if (!raw) {
      memProfile = { nickName: '', avatarUrl: '' };
      return memProfile;
    }
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    memProfile = {
      nickName: (obj && obj.nickName) || '',
      avatarUrl: (obj && obj.avatarUrl) || ''
    };
    return {
      nickName: memProfile.nickName,
      avatarUrl: memProfile.avatarUrl
    };
  } catch (e) {
    memProfile = { nickName: '', avatarUrl: '' };
    return { nickName: '', avatarUrl: '' };
  }
}

function saveProfile(profile) {
  memProfile = {
    nickName: (profile && profile.nickName) || '',
    avatarUrl: (profile && profile.avatarUrl) || ''
  };
  try {
    wx.setStorageSync(PROFILE_KEY, JSON.stringify(memProfile));
  } catch (e) {}
}

function setProfile(nickName, avatarUrl) {
  const profile = {
    nickName: nickName || '微信用户',
    avatarUrl: avatarUrl || ''
  };
  saveProfile(profile);
  return profile;
}

function getSummary() {
  const stats = loadStats();
  const profile = loadProfile();
  return {
    wins: stats.wins,
    losses: stats.losses,
    played: stats.played,
    winRate: calcWinRate(stats),
    score: calcScore(stats),
    nickName: profile.nickName || '微信用户',
    avatarUrl: profile.avatarUrl || ''
  };
}

function syncFriendStorage(stats) {
  if (typeof wx.setUserCloudStorage !== 'function') return;
  const normalized = normalizeStats(stats);
  // 禁止用空战绩覆盖云端已有数据
  if (normalized.played <= 0 && normalized.wins <= 0) return;

  const winRate = calcWinRate(normalized);
  const score = calcScore(normalized);
  try {
    wx.setUserCloudStorage({
      KVDataList: [
        { key: CLOUD_KEYS.score, value: String(score) },
        { key: CLOUD_KEYS.wins, value: String(normalized.wins) },
        { key: CLOUD_KEYS.losses, value: String(normalized.losses) },
        { key: CLOUD_KEYS.played, value: String(normalized.played) },
        { key: CLOUD_KEYS.winRate, value: String(winRate) }
      ]
    });
  } catch (e) {}
}

function applyRestoredStats(cloudStats) {
  if (!cloudStats) return loadStats();
  const local = loadStats();
  const merged = pickBetter(local, normalizeStats(cloudStats));
  saveStats(merged);
  if (merged.played > 0 || merged.wins > 0) syncFriendStorage(merged);
  return merged;
}

function parseCloudKV(kvList) {
  if (!kvList || !kvList.length) return null;
  const map = {};
  for (let i = 0; i < kvList.length; i++) {
    const item = kvList[i];
    if (item && item.key) map[item.key] = item.value;
  }
  const wins = Math.max(0, parseInt(map.wins, 10) || 0);
  const played = Math.max(0, parseInt(map.played, 10) || 0);
  let losses = Math.max(0, parseInt(map.losses, 10) || 0);
  if (!losses && played >= wins) losses = played - wins;
  if (wins <= 0 && played <= 0 && losses <= 0) return null;
  return normalizeStats({ wins, losses, played });
}

/**
 * 通过开放数据域拉取自己的托管战绩，写回本地（解决本地缓存被清后战绩归零）
 * 开放域不能直接回传主域，故把恢复结果写入共享文件路径供主域读取。
 */
function requestCloudRestore(openDataContext) {
  if (restoring) return;
  restoring = true;
  try {
    if (openDataContext && typeof openDataContext.postMessage === 'function') {
      openDataContext.postMessage({ type: 'restoreStats' });
    }
  } catch (e) {}

  // 轮询文件：开放域若能写入 USER_DATA_PATH，主域可合并恢复
  let tries = 0;
  const timer = setInterval(() => {
    tries += 1;
    const fromFile = readFromFile();
    const local = memStats || readFromStorage() || defaultStats();
    const merged = pickBetter(local, fromFile);
    if (merged && (merged.played > local.played || merged.wins > local.wins)) {
      saveStats(merged);
      syncFriendStorage(merged);
      restoring = false;
      clearInterval(timer);
      return;
    }
    if (tries >= 8) {
      restoring = false;
      clearInterval(timer);
    }
  }, 200);
}

function recordResult(won) {
  const stats = loadStats();
  stats.played += 1;
  if (won) stats.wins += 1;
  else stats.losses += 1;
  saveStats(stats);
  syncFriendStorage(stats);
  return stats;
}

function ensureSynced() {
  const stats = loadStats();
  // 本地为空时不要把云端刷成 0
  if (stats.played > 0 || stats.wins > 0 || stats.losses > 0) {
    syncFriendStorage(stats);
  }
}

function flush() {
  if (memStats) {
    writeStorage(memStats);
    writeFile(memStats);
  }
  if (memProfile) {
    try {
      wx.setStorageSync(PROFILE_KEY, JSON.stringify(memProfile));
    } catch (e) {}
  }
}

/** 强制从磁盘重读（用于开放域恢复文件后刷新） */
function reloadFromDisk() {
  memStats = null;
  return loadStats();
}

module.exports = {
  CLOUD_KEYS,
  loadStats,
  saveStats,
  recordResult,
  getSummary,
  ensureSynced,
  flush,
  reloadFromDisk,
  applyRestoredStats,
  parseCloudKV,
  requestCloudRestore,
  calcWinRate,
  loadProfile,
  setProfile
};
