class GameEngine {
  constructor() {
    this.reset();
  }

  reset() {
    this.board = Array.from({ length: 15 }, () => Array(15).fill(0));
    this.currentPlayer = 1;
    this.gameOver = false;
    this.level = 1;
    this.gameStarted = false;
    this.oppLastMove = null;
    this.winner = null;
    this.winLine = null;
    this.undoCount = 3;
    this.history = [];
    this.pvp = false;
  }

  startLevel(level) {
    this.level = level;
    this.gameStarted = true;
    this.pvp = false;
    this.board = Array.from({ length: 15 }, () => Array(15).fill(0));
    this.currentPlayer = 1;
    this.gameOver = false;
    this.winner = null;
    this.winLine = null;
    this.oppLastMove = null;
    this.history = [];
    this.undoCount = 3;
  }

  startPvp() {
    this.level = 0;
    this.gameStarted = true;
    this.pvp = true;
    this.board = Array.from({ length: 15 }, () => Array(15).fill(0));
    this.currentPlayer = 1;
    this.gameOver = false;
    this.winner = null;
    this.winLine = null;
    this.oppLastMove = null;
    this.history = [];
    this.undoCount = 0;
  }

  // 好友对战：轮到谁就落谁的子
  placeAt(i, j) {
    if (this.gameOver || !this.gameStarted) return false;
    if (i < 0 || i >= 15 || j < 0 || j >= 15 || this.board[i][j] !== 0) return false;
    const player = this.currentPlayer;
    this.board[i][j] = player;
    this.oppLastMove = [i, j];
    if (this.checkWin(i, j, player, this.board)) {
      this.gameOver = true;
      this.winner = player;
      this.winLine = this.findWinningLine(i, j, player, this.board);
      return true;
    }
    this.currentPlayer = player === 1 ? 2 : 1;
    this.gameOver = false;
    return true;
  }

  importPvpState(state) {
    this.pvp = true;
    this.level = 0;
    this.gameStarted = true;
    this.undoCount = 0;
    this.history = [];
    this.board = state.board.map(row => row.slice());
    this.currentPlayer = state.currentPlayer === 2 ? 2 : 1;
    this.gameOver = !!state.gameOver;
    this.winner = state.winner === 1 || state.winner === 2 ? state.winner : null;
    this.oppLastMove = state.lastMove ? [state.lastMove[0], state.lastMove[1]] : null;
    this.winLine = null;
    if (this.gameOver && this.winner) {
      for (let i = 0; i < 15 && !this.winLine; i++) {
        for (let j = 0; j < 15; j++) {
          if (this.board[i][j] !== this.winner) continue;
          const line = this.findWinningLine(i, j, this.winner, this.board);
          if (line) {
            this.winLine = line;
            break;
          }
        }
      }
    }
  }

  pushHistory() {
    this.history.push({
      board: this.board.map(row => row.slice()),
      currentPlayer: this.currentPlayer,
      oppLastMove: this.oppLastMove
    });
    if (this.history.length > 8) {
      this.history.splice(0, this.history.length - 8);
    }
  }

  // maxCount <= 0 不截断（急所）；>0 时截断以控算力
  getCandidates(board, radius, maxCount) {
    const r = radius == null ? 1 : radius;
    const limit = maxCount == null ? 40 : maxCount;
    const flags = new Uint8Array(225);
    const list = [];
    let hasStone = false;

    for (let i = 0; i < 15; i++) {
      const row = board[i];
      for (let j = 0; j < 15; j++) {
        if (row[j] === 0) continue;
        hasStone = true;
        const i0 = i - r < 0 ? 0 : i - r;
        const i1 = i + r > 14 ? 14 : i + r;
        const j0 = j - r < 0 ? 0 : j - r;
        const j1 = j + r > 14 ? 14 : j + r;
        for (let ni = i0; ni <= i1; ni++) {
          const nrow = board[ni];
          for (let nj = j0; nj <= j1; nj++) {
            if (ni === i && nj === j) continue;
            if (nrow[nj] !== 0) continue;
            const key = ni * 15 + nj;
            if (flags[key]) continue;
            flags[key] = 1;
            list.push([ni, nj]);
          }
        }
      }
    }

    if (!hasStone) return [[7, 7]];
    if (limit > 0 && list.length > limit) {
      list.sort((a, b) => (Math.abs(a[0] - 7) + Math.abs(a[1] - 7)) - (Math.abs(b[0] - 7) + Math.abs(b[1] - 7)));
      list.length = limit;
    }
    return list;
  }

  // 一次方向扫描：连子形态与评分一并计算
  probePoint(i, j, player, board) {
    let openThree = 0;
    let halfFour = 0;
    let openFour = 0;
    let maxLine = 1;
    let evalHard = 0;
    let evalEasy = 0;

    for (let d = 0; d < 4; d++) {
      const dx = d === 0 ? 1 : d === 1 ? 0 : 1;
      const dy = d === 0 ? 0 : d === 1 ? 1 : d === 2 ? 1 : -1;
      let cnt = 1;
      let open = 0;

      let step = 1;
      while (step < 5) {
        const ni = i + dx * step;
        const nj = j + dy * step;
        if (ni < 0 || ni >= 15 || nj < 0 || nj >= 15 || board[ni][nj] !== player) break;
        cnt++;
        step++;
      }
      let ni = i + dx * step;
      let nj = j + dy * step;
      if (ni >= 0 && ni < 15 && nj >= 0 && nj < 15 && board[ni][nj] === 0) open++;

      step = 1;
      while (step < 5) {
        ni = i - dx * step;
        nj = j - dy * step;
        if (ni < 0 || ni >= 15 || nj < 0 || nj >= 15 || board[ni][nj] !== player) break;
        cnt++;
        step++;
      }
      ni = i - dx * step;
      nj = j - dy * step;
      if (ni >= 0 && ni < 15 && nj >= 0 && nj < 15 && board[ni][nj] === 0) open++;

      if (cnt > maxLine) maxLine = cnt;
      if (cnt >= 5) openFour += 2;
      else if (cnt === 4 && open === 2) openFour++;
      else if (cnt === 4 && open === 1) halfFour++;
      else if (cnt === 3 && open === 2) openThree++;

      if (cnt >= 5) {
        evalHard += 100000;
        evalEasy += 100000;
      } else if (cnt === 4) {
        evalHard += open === 2 ? 30000 : (open === 1 ? 12000 : 500);
        evalEasy += open === 2 ? 12000 : (open === 1 ? 4500 : 200);
      } else if (cnt === 3) {
        evalHard += open === 2 ? 4000 : (open === 1 ? 900 : 100);
        evalEasy += open === 2 ? 900 : (open === 1 ? 280 : 40);
      } else if (cnt === 2) {
        evalHard += open === 2 ? 500 : (open === 1 ? 80 : 8);
        evalEasy += open === 2 ? 80 : (open === 1 ? 20 : 2);
      } else if (cnt === 1) {
        evalHard += open === 2 ? 30 : 2;
      }
    }

    const center = (7 - Math.abs(i - 7)) + (7 - Math.abs(j - 7));
    return {
      line: maxLine,
      openThree,
      halfFour,
      openFour,
      evalHard: evalHard + center,
      evalEasy: evalEasy + center
    };
  }

  wouldWin(i, j, player, board) {
    for (let d = 0; d < 4; d++) {
      const dx = d === 0 ? 1 : d === 1 ? 0 : 1;
      const dy = d === 0 ? 0 : d === 1 ? 1 : d === 2 ? 1 : -1;
      let cnt = 1;
      for (let step = 1; step < 5; step++) {
        const ni = i + dx * step;
        const nj = j + dy * step;
        if (ni < 0 || ni >= 15 || nj < 0 || nj >= 15 || board[ni][nj] !== player) break;
        cnt++;
      }
      for (let step = 1; step < 5; step++) {
        const ni = i - dx * step;
        const nj = j - dy * step;
        if (ni < 0 || ni >= 15 || nj < 0 || nj >= 15 || board[ni][nj] !== player) break;
        cnt++;
      }
      if (cnt >= 5) return true;
    }
    return false;
  }

  // 轻量不安全检测：复用急所列表做成五探测
  isUnsafeOppMove(board, i, j, sharedCands) {
    board[i][j] = 2;
    const cands = sharedCands || this.getCandidates(board, 2, 0);
    let unsafe = false;
    for (let c = 0; c < cands.length; c++) {
      const ri = cands[c][0];
      const rj = cands[c][1];
      if (board[ri][rj] !== 0) continue;
      board[ri][rj] = 1;
      const win = this.wouldWin(ri, rj, 1, board);
      board[ri][rj] = 0;
      if (win) {
        unsafe = true;
        break;
      }
    }
    board[i][j] = 0;
    return unsafe;
  }

  pushRanked(list, item, limit) {
    list.push(item);
    list.sort((a, b) => b.score - a.score);
    if (list.length > limit) list.length = limit;
  }

  // 单次遍历完成急所分类；进攻类保留前几名，最优不安全时改用次优
  scanUrgentMoves(board, candidates) {
    const best = {
      win2: null,
      win1: null,
      four2: [],
      four1: null,
      four1Score: -1,
      dual2: [],
      dual1: null,
      dual1Rank: -1,
      three1: null,
      three1Rank: -1,
      three2: []
    };

    for (let c = 0; c < candidates.length; c++) {
      const i = candidates[c][0];
      const j = candidates[c][1];

      board[i][j] = 2;
      const a = this.probePoint(i, j, 2, board);
      board[i][j] = 0;

      if (a.line >= 5 && !best.win2) best.win2 = [i, j];

      if (a.line >= 4 || a.halfFour > 0 || a.openFour > 0) {
        const score = (a.openFour > 0 ? 1000 : 0) + (a.line >= 4 ? 500 : 0) + a.halfFour * 100 + a.line;
        this.pushRanked(best.four2, { move: [i, j], score }, 5);
      }

      let rank2 = -1;
      if (a.line >= 5) rank2 = 500;
      else if (a.openFour >= 1) rank2 = 400;
      else if (a.halfFour >= 2) rank2 = 360;
      else if (a.halfFour >= 1 && a.openThree >= 1) rank2 = 340;
      else if (a.openThree >= 2) rank2 = 300;
      else if (a.halfFour >= 1) rank2 = 250;
      if (rank2 >= 250) this.pushRanked(best.dual2, { move: [i, j], score: rank2 }, 5);

      let t2 = -1;
      if (a.openThree >= 2) t2 = 300;
      else if (a.openThree >= 1) t2 = 200 + a.line;
      else if (a.line >= 3) t2 = 120 + a.line;
      if (t2 >= 200) this.pushRanked(best.three2, { move: [i, j], score: t2 }, 5);

      board[i][j] = 1;
      const p = this.probePoint(i, j, 1, board);
      board[i][j] = 0;

      if (p.line >= 5 && !best.win1) best.win1 = [i, j];

      if (p.line >= 4 || p.halfFour > 0 || p.openFour > 0) {
        const score = (p.openFour > 0 ? 1000 : 0) + (p.line >= 4 ? 500 : 0) + p.halfFour * 100 + p.line;
        if (score > best.four1Score) {
          best.four1Score = score;
          best.four1 = [i, j];
        }
      }

      let rank1 = -1;
      if (p.line >= 5) rank1 = 500;
      else if (p.openFour >= 1) rank1 = 400;
      else if (p.halfFour >= 2) rank1 = 360;
      else if (p.halfFour >= 1 && p.openThree >= 1) rank1 = 340;
      else if (p.openThree >= 2) rank1 = 300;
      else if (p.halfFour >= 1) rank1 = 250;
      if (rank1 > best.dual1Rank) {
        best.dual1Rank = rank1;
        best.dual1 = [i, j];
      }

      let t1 = -1;
      if (p.openThree >= 2) t1 = 200 + p.openThree;
      else if (p.openThree >= 1) t1 = 100 + p.openThree;
      if (t1 > best.three1Rank) {
        best.three1Rank = t1;
        best.three1 = [i, j];
      }
    }

    return best;
  }

  pickSafeMove(board, ranked, sharedCands) {
    for (let k = 0; k < ranked.length; k++) {
      const m = ranked[k].move;
      if (!this.isUnsafeOppMove(board, m[0], m[1], sharedCands)) return m;
    }
    return null;
  }

  playerMove(i, j) {
    if (this.gameOver || !this.gameStarted || this.currentPlayer !== 1) return false;
    if (i < 0 || i >= 15 || j < 0 || j >= 15 || this.board[i][j] !== 0) return false;

    this.pushHistory();
    this.board[i][j] = 1;

    if (this.checkWin(i, j, 1, this.board)) {
      this.gameOver = true;
      this.winner = 1;
      this.winLine = this.findWinningLine(i, j, 1, this.board);
      this.currentPlayer = 2;
      return true;
    }

    this.currentPlayer = 2;
    this.gameOver = false;
    return true;
  }

  opponentMove() {
    if (this.gameOver) return false;
    const board = this.board;
    const level = this.level;

    // 急所只生成一次并单次分类，兼顾效率与对局强度
    const urgent = this.getCandidates(board, 2, 0);
    const found = this.scanUrgentMoves(board, urgent);

    if (found.win2) return this.placeOppMove(found.win2);
    if (found.win1) return this.placeOppMove(found.win1);

    if (level === 1) {
      if (found.four1) return this.placeOppMove(found.four1);
      if (found.three1Rank >= 100) return this.placeOppMove(found.three1);
      const move = this.findBestMoveByScore(board, 1, urgent);
      if (move) return this.placeOppMove(move);
    } else {
      // 做四 → 拦四 → 双线进攻 → 拦对方双线 → 拦活三 → 做活三 → 强评分
      let move = this.pickSafeMove(board, found.four2, urgent);
      if (move) return this.placeOppMove(move);

      if (found.four1) return this.placeOppMove(found.four1);

      move = this.pickSafeMove(board, found.dual2, urgent);
      if (move) return this.placeOppMove(move);

      if (found.dual1Rank >= 250) return this.placeOppMove(found.dual1);

      if (found.three1Rank >= 100) return this.placeOppMove(found.three1);

      move = this.pickSafeMove(board, found.three2, urgent);
      if (move) return this.placeOppMove(move);

      move = this.findBestMoveByScore(board, 2, urgent);
      if (move) return this.placeOppMove(move);
    }

    const fallback = this.randomNearMove(board, urgent);
    if (fallback) return this.placeOppMove(fallback);
    return false;
  }

  placeOppMove(move) {
    if (!move || this.gameOver) return false;
    const i = move[0];
    const j = move[1];
    this.pushHistory();
    this.board[i][j] = 2;
    this.currentPlayer = 1;
    this.gameOver = false;
    this.oppLastMove = [i, j];

    if (this.checkWin(i, j, 2, this.board)) {
      this.gameOver = true;
      this.winner = 2;
      this.winLine = this.findWinningLine(i, j, 2, this.board);
    }
    return true;
  }

  undo() {
    if (this.undoCount <= 0 || this.history.length < 2) return false;
    this.history.pop();
    const prev = this.history.pop();
    if (!prev) return false;
    this.board = prev.board.map(row => row.slice());
    this.currentPlayer = 1;
    this.oppLastMove = prev.oppLastMove;
    this.gameOver = false;
    this.winner = null;
    this.winLine = null;
    this.undoCount -= 1;
    return true;
  }

  randomNearMove(board, candidates) {
    if (candidates && candidates.length) {
      return candidates[Math.floor(Math.random() * candidates.length)];
    }
    for (let i = 0; i < 15; i++) {
      for (let j = 0; j < 15; j++) {
        if (board[i][j] === 0) return [i, j];
      }
    }
    return null;
  }

  pickScoreCandidates(sharedUrgent, hard) {
    const limit = hard ? 56 : 32;
    if (!sharedUrgent || !sharedUrgent.length) {
      return this.getCandidates(this.board, hard ? 2 : 1, limit);
    }
    if (sharedUrgent.length <= limit) return sharedUrgent;
    const sorted = sharedUrgent.slice();
    sorted.sort((a, b) => (Math.abs(a[0] - 7) + Math.abs(a[1] - 7)) - (Math.abs(b[0] - 7) + Math.abs(b[1] - 7)));
    sorted.length = limit;
    return sorted;
  }

  findBestMoveByScore(board, level, sharedUrgent) {
    const hard = level === 2;
    const candidates = this.pickScoreCandidates(sharedUrgent, hard);
    // 按关卡设置攻防评分权重
    const attackW = hard ? 1.7 : 1.05;
    const defendW = hard ? 1.9 : 1.0;
    let best = null;
    let bestScore = -Infinity;

    for (let c = 0; c < candidates.length; c++) {
      const i = candidates[c][0];
      const j = candidates[c][1];

      board[i][j] = 2;
      const a = this.probePoint(i, j, 2, board);
      let oppScore = hard ? a.evalHard : a.evalEasy;
      if (hard) {
        if (a.openFour) oppScore += 50000;
        if (a.halfFour) oppScore += 16000;
        if (a.openThree >= 2) oppScore += 22000;
        else if (a.openThree) oppScore += 6000;
      }
      board[i][j] = 0;

      board[i][j] = 1;
      const p = this.probePoint(i, j, 1, board);
      let playerScore = hard ? p.evalHard : p.evalEasy;
      if (hard) {
        if (p.openFour) playerScore += 55000;
        if (p.halfFour) playerScore += 18000;
        if (p.openThree >= 2) playerScore += 24000;
        else if (p.openThree) playerScore += 7000;
      }
      board[i][j] = 0;

      let score = oppScore * attackW + playerScore * defendW;
      // 对每个候选做不安全惩罚（复用急所列表，避免重复扫描）
      if (hard && this.isUnsafeOppMove(board, i, j, sharedUrgent)) score -= 200000;

      if (score > bestScore) {
        bestScore = score;
        best = [i, j];
      }
    }
    return best;
  }

  checkWin(i, j, player, board) {
    return !!this.findWinningLine(i, j, player, board);
  }

  findWinningLine(i, j, player, board) {
    const b = board || this.board;
    for (let d = 0; d < 4; d++) {
      const dx = d === 0 ? 1 : d === 1 ? 0 : 1;
      const dy = d === 0 ? 0 : d === 1 ? 1 : d === 2 ? 1 : -1;
      const cells = [[i, j]];
      for (let step = 1; step < 5; step++) {
        const ni = i + dx * step;
        const nj = j + dy * step;
        if (ni < 0 || ni >= 15 || nj < 0 || nj >= 15 || b[ni][nj] !== player) break;
        cells.push([ni, nj]);
      }
      for (let step = 1; step < 5; step++) {
        const ni = i - dx * step;
        const nj = j - dy * step;
        if (ni < 0 || ni >= 15 || nj < 0 || nj >= 15 || b[ni][nj] !== player) break;
        cells.unshift([ni, nj]);
      }
      if (cells.length >= 5) return cells;
    }
    return null;
  }
}

module.exports = GameEngine;
