const STORAGE_KEY = 'miaozilianzhu_stats_v1';
const PROFILE_KEY = 'miaozilianzhu_profile_v1';

// 关系链托管 key（免费，非云开发计费）
const CLOUD_KEYS = {
  score: 'score',
  wins: 'wins',
  played: 'played',
  winRate: 'winRate'
};

function defaultStats() {
  return { wins: 0, losses: 0, played: 0 };
}

function loadStats() {
  try {
    const raw = wx.getStorageSync(STORAGE_KEY);
    if (!raw) return defaultStats();
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return {
      wins: Math.max(0, parseInt(obj.wins, 10) || 0),
      losses: Math.max(0, parseInt(obj.losses, 10) || 0),
      played: Math.max(0, parseInt(obj.played, 10) || 0)
    };
  } catch (e) {
    return defaultStats();
  }
}

function saveStats(stats) {
  try {
    wx.setStorageSync(STORAGE_KEY, stats);
  } catch (e) {}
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
  try {
    const raw = wx.getStorageSync(PROFILE_KEY);
    if (!raw) return { nickName: '', avatarUrl: '' };
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return {
      nickName: obj.nickName || '',
      avatarUrl: obj.avatarUrl || ''
    };
  } catch (e) {
    return { nickName: '', avatarUrl: '' };
  }
}

function saveProfile(profile) {
  try {
    wx.setStorageSync(PROFILE_KEY, profile);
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
  const winRate = calcWinRate(stats);
  const score = calcScore(stats);
  try {
    wx.setUserCloudStorage({
      KVDataList: [
        { key: CLOUD_KEYS.score, value: String(score) },
        { key: CLOUD_KEYS.wins, value: String(stats.wins) },
        { key: CLOUD_KEYS.played, value: String(stats.played) },
        { key: CLOUD_KEYS.winRate, value: String(winRate) }
      ]
    });
  } catch (e) {}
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
  syncFriendStorage(loadStats());
}

module.exports = {
  CLOUD_KEYS,
  loadStats,
  recordResult,
  getSummary,
  ensureSynced,
  calcWinRate,
  loadProfile,
  setProfile
};
