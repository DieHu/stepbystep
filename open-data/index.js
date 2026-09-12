/**
 * 开放数据域：同玩好友胜率排行
 * 注意：主域会设置 sharedCanvas 宽高；此处按逻辑像素绘制并 setTransform(dpr)
 */
const sharedCanvas = wx.getSharedCanvas();
const ctx = sharedCanvas.getContext('2d');
const KEYS = ['score', 'wins', 'losses', 'played', 'winRate'];
const STATS_FILE = 'miaozilianzhu_stats_v1.json';

let viewW = 300;
let viewH = 400;
let dpr = 2;
let lastLocalStats = null;

function resize(width, height, pixelRatio) {
  viewW = Math.max(160, Math.floor(Number(width) || viewW));
  viewH = Math.max(160, Math.floor(Number(height) || viewH));
  dpr = Math.max(1, Number(pixelRatio) || dpr || 2);

  const pw = Math.floor(viewW * dpr);
  const ph = Math.floor(viewH * dpr);
  if (sharedCanvas.width !== pw) sharedCanvas.width = pw;
  if (sharedCanvas.height !== ph) sharedCanvas.height = ph;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.textBaseline = 'middle';
}

function clear() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, viewW, viewH);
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

function wrapLines(text, maxWidth, fontSize, bold) {
  const str = String(text || '');
  const font = (bold ? 'bold ' : '') + fontSize + 'px sans-serif';
  ctx.font = font;
  const lines = [];
  let line = '';
  for (let i = 0; i < str.length; i++) {
    const ch = str.charAt(i);
    const next = line + ch;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = ch;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function clipPanel() {
  roundRect(0, 0, viewW, viewH, 16);
  ctx.clip();
}

function drawPanel() {
  ctx.fillStyle = '#FFFBF3';
  roundRect(0, 0, viewW, viewH, 16);
  ctx.fill();
  ctx.strokeStyle = '#D7C4A3';
  ctx.lineWidth = 1.5;
  roundRect(1, 1, viewW - 2, viewH - 2, 16);
  ctx.stroke();
}

function drawMessage(title, detail) {
  clear();
  ctx.save();
  clipPanel();
  drawPanel();

  const pad = 20;
  const maxW = Math.max(80, viewW - pad * 2);
  const titleSize = Math.min(16, Math.floor(viewW / 18));
  const detailSize = Math.min(13, Math.floor(viewW / 22));
  const titleLines = wrapLines(title, maxW, titleSize, true);
  const detailLines = detail ? wrapLines(detail, maxW, detailSize, false) : [];
  const lineH1 = titleSize + 8;
  const lineH2 = detailSize + 7;
  const blockH = titleLines.length * lineH1 + (detailLines.length ? 8 : 0) + detailLines.length * lineH2;
  let y = Math.max(pad + titleSize, (viewH - blockH) / 2);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#5D4037';
  ctx.font = 'bold ' + titleSize + 'px sans-serif';
  titleLines.forEach((line) => {
    ctx.fillText(line, viewW / 2, y, maxW);
    y += lineH1;
  });

  if (detailLines.length) {
    y += 6;
    ctx.fillStyle = '#8D6E63';
    ctx.font = detailSize + 'px sans-serif';
    detailLines.forEach((line) => {
      ctx.fillText(line, viewW / 2, y, maxW);
      y += lineH2;
    });
  }
  ctx.restore();
}

function readKV(kvList, key) {
  if (!kvList || !kvList.length) return '';
  for (let i = 0; i < kvList.length; i++) {
    if (kvList[i].key === key) return kvList[i].value;
  }
  return '';
}

function normalizeStats(obj) {
  const wins = Math.max(0, parseInt(obj && obj.wins, 10) || 0);
  const losses = Math.max(0, parseInt(obj && obj.losses, 10) || 0);
  let played = Math.max(0, parseInt(obj && obj.played, 10) || 0);
  if (played < wins + losses) played = wins + losses;
  return { wins, losses, played };
}

function pickBetter(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  if (b.played !== a.played) return b.played > a.played ? b : a;
  if (b.wins !== a.wins) return b.wins > a.wins ? b : a;
  return a;
}

function statsFromKV(kv) {
  const wins = parseInt(readKV(kv, 'wins'), 10) || 0;
  const played = parseInt(readKV(kv, 'played'), 10) || 0;
  let losses = parseInt(readKV(kv, 'losses'), 10) || 0;
  if (!losses && played >= wins) losses = played - wins;
  if (wins <= 0 && played <= 0) return null;
  return normalizeStats({ wins, losses, played });
}

function writeStatsFile(stats) {
  if (!stats) return;
  try {
    if (!wx.env || !wx.env.USER_DATA_PATH || typeof wx.getFileSystemManager !== 'function') return;
    const path = wx.env.USER_DATA_PATH + '/' + STATS_FILE;
    wx.getFileSystemManager().writeFileSync(path, JSON.stringify(normalizeStats(stats)), 'utf8');
  } catch (e) {}
}

function parseFriend(item) {
  const kv = item.KVDataList || item.kvDataList || [];
  const wins = parseInt(readKV(kv, 'wins'), 10) || 0;
  const played = parseInt(readKV(kv, 'played'), 10) || 0;
  let winRate = parseFloat(readKV(kv, 'winRate'));
  if (!isFinite(winRate)) {
    winRate = played > 0 ? Math.round((wins / played) * 10000) / 100 : 0;
  }
  const score = parseInt(readKV(kv, 'score'), 10) || Math.round(winRate * 10000) + wins;
  return {
    nickname: item.nickname || item.nickName || '微信用户',
    avatarUrl: item.avatarUrl || '',
    wins,
    played,
    winRate,
    score
  };
}

function drawAvatar(url, x, y, size, idx) {
  if (!url) {
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
    ctx.fillStyle = idx % 2 ? '#8D6E63' : '#5D4037';
    ctx.fill();
    return;
  }
  const img = wx.createImage();
  img.onload = () => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(img, x, y, size, size);
    ctx.restore();
  };
  img.src = url;
}

function drawRankList(list) {
  clear();
  ctx.save();
  clipPanel();
  drawPanel();

  const pad = 14;
  let y = pad + 12;
  ctx.fillStyle = '#2A1A14';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('排名', pad, y);
  ctx.fillText('玩家', pad + 46, y);
  ctx.textAlign = 'right';
  ctx.fillText('胜率', viewW - pad, y);

  y += 18;
  ctx.strokeStyle = 'rgba(93,64,55,0.15)';
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(viewW - pad, y);
  ctx.stroke();
  y += 10;

  const rowH = 50;
  const maxRows = Math.max(1, Math.floor((viewH - y - pad) / rowH));

  for (let i = 0; i < Math.min(list.length, maxRows); i++) {
    const item = list[i];
    const rowY = y + i * rowH;
    const cy = rowY + rowH / 2;

    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(201,177,138,0.12)';
      ctx.fillRect(pad, rowY, viewW - pad * 2, rowH - 4);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = i < 3 ? '#C62828' : '#5D4037';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(String(i + 1), pad + 14, cy);

    const avSize = 30;
    const avX = pad + 36;
    drawAvatar(item.avatarUrl, avX, cy - avSize / 2, avSize, i);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#2A1A14';
    ctx.font = 'bold 14px sans-serif';
    let name = String(item.nickname || '微信用户');
    const nameMax = viewW - pad - (avX + avSize + 8) - 64;
    while (ctx.measureText(name).width > nameMax && name.length > 1) {
      name = name.slice(0, -1);
    }
    if (name !== String(item.nickname || '微信用户')) name += '…';
    ctx.fillText(name, avX + avSize + 8, cy - 8, nameMax);

    ctx.fillStyle = '#8D6E63';
    ctx.font = '11px sans-serif';
    ctx.fillText(item.wins + '胜 / ' + item.played + '局', avX + avSize + 8, cy + 10, nameMax);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#2E7D32';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(item.winRate.toFixed(1) + '%', viewW - pad, cy);
  }
  ctx.restore();
}

function persistBestStats(cloudStats) {
  const best = pickBetter(lastLocalStats, cloudStats);
  if (best && (best.played > 0 || best.wins > 0)) {
    writeStatsFile(best);
  }
}

function restoreSelfStats() {
  if (typeof wx.getUserCloudStorage !== 'function') return;
  wx.getUserCloudStorage({
    keyList: KEYS,
    success(res) {
      const stats = statsFromKV((res && res.KVDataList) || []);
      persistBestStats(stats);
    }
  });
}

function loadRank() {
  drawMessage('加载中', '正在读取同玩好友战绩');
  restoreSelfStats();
  if (typeof wx.getFriendCloudStorage !== 'function') {
    drawMessage('暂无法读取排行榜', '请升级微信后在真机重试');
    return;
  }
  wx.getFriendCloudStorage({
    keyList: KEYS,
    success(res) {
      const raw = (res && res.data) || [];
      const list = raw
        .map(parseFriend)
        .filter((x) => x.played > 0 || x.score > 0);
      list.sort((a, b) => {
        if (b.winRate !== a.winRate) return b.winRate - a.winRate;
        if (b.wins !== a.wins) return b.wins - a.wins;
        return b.played - a.played;
      });
      if (!list.length) {
        drawMessage('暂无好友上榜', '先对弈几局，再邀请好友一起玩');
        return;
      }
      drawRankList(list);
    },
    fail() {
      drawMessage('暂时读不到好友榜', '请配置托管数据后重试');
    }
  });
}

wx.onMessage((msg) => {
  if (!msg || !msg.type) return;
  if (msg.localStats) {
    lastLocalStats = normalizeStats(msg.localStats);
  }
  if (msg.type === 'show' || msg.type === 'refresh') {
    resize(msg.width, msg.height, msg.dpr);
    loadRank();
  } else if (msg.type === 'restoreStats') {
    restoreSelfStats();
  } else if (msg.type === 'hide') {
    clear();
  }
});
