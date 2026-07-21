class Gomoku {
  constructor() {
    this.reset();
  }

  reset() {
    this.board = Array.from({ length: 15 }, () => Array(15).fill(0));
    this.currentPlayer = 1;
    this.gameOver = false;
    this.level = 1;
    this.gameStarted = false;
    this.aiLastMove = null;
    this.winner = null;
    this.winLine = null;
    this.undoCount = 3;
    this.history = [];
  }

  startLevel(level) {
    this.level = level;
    this.gameStarted = true;
    this.board = Array.from({ length: 15 }, () => Array(15).fill(0));
    this.currentPlayer = 1;
    this.gameOver = false;
    this.winner = null;
    this.winLine = null;
    this.aiLastMove = null;
    this.history = [];
  }

  playerMove(i, j) {
    if (this.gameOver || !this.gameStarted || this.currentPlayer !== 1) return false;
    if (i < 0 || i >= 15 || j < 0 || j >= 15 || this.board[i][j] !== 0) return false;

    const history = this.history.slice();
    history.push({
      board: this.board.map(row => row.slice()),
      currentPlayer: this.currentPlayer,
      aiLastMove: this.aiLastMove
    });

    const board = this.board.map(row => row.slice());
    board[i][j] = 1;
    this.history = history;
    this.board = board;

    if (this.checkWin(i, j, 1, board)) {
      this.gameOver = true;
      this.winner = 1;
      this.winLine = this.findWinningLine(i, j, 1, board);
      this.currentPlayer = 2;
      return true;
    }

    this.currentPlayer = 2;
    this.gameOver = false;
    return true;
  }

  aiMove() {
    if (this.gameOver) return false;
    const { board, level } = this;
    let move;

    if (level === 1) {
      move = this.findNInRowMove(board, 2, 4);
      if (move) return this.placeAIMove(move, board);
      const fourMoves = this.allFourMoves(board, 1);
      if (fourMoves.length > 0) {
        move = fourMoves[Math.floor(Math.random() * fourMoves.length)];
        if (move) return this.placeAIMove(move, board);
      }
      const threeMoves = this.allThreeMoves(board, 1);
      if (threeMoves.length > 0) {
        move = threeMoves[Math.floor(Math.random() * threeMoves.length)];
        if (move) return this.placeAIMove(move, board);
      }
      move = this.findBestMoveByScore(board);
      if (move) return this.placeAIMove(move, board);
    } else {
      move = this.findNInRowMove(board, 2, 4);
      if (move) return this.placeAIMove(move, board);
      move = this.findNInRowMove(board, 1, 4);
      if (move) return this.placeAIMove(move, board);
      move = this.findBestMoveByScoreSmart(board);
      if (move) return this.placeAIMove(move, board);
      move = this.randomMove(board);
      if (move) return this.placeAIMove(move, board);
    }
    return false;
  }

  placeAIMove(move, board) {
    if (!move || this.gameOver) return false;
    const [i, j] = move;
    const newBoard = board.map(row => row.slice());
    const history = this.history.slice();
    history.push({
      board: this.board.map(row => row.slice()),
      currentPlayer: this.currentPlayer,
      aiLastMove: this.aiLastMove
    });
    newBoard[i][j] = 2;
    this.board = newBoard;
    this.currentPlayer = 1;
    this.gameOver = false;
    this.aiLastMove = [i, j];
    this.history = history;

    if (this.checkWin(i, j, 2, newBoard)) {
      this.gameOver = true;
      this.winner = 2;
      this.winLine = this.findWinningLine(i, j, 2, newBoard);
    }
    return true;
  }

  undo() {
    if (this.undoCount <= 0 || this.history.length < 2) return false;
    const history = this.history.slice();
    history.pop();
    const prev = history.pop();
    if (!prev) return false;
    this.board = prev.board.map(row => row.slice());
    this.currentPlayer = 1;
    this.aiLastMove = prev.aiLastMove;
    this.gameOver = false;
    this.winner = null;
    this.winLine = null;
    this.undoCount -= 1;
    this.history = history;
    return true;
  }

  findNInRowMove(board, player, n) {
    for (let i = 0; i < 15; i++) {
      for (let j = 0; j < 15; j++) {
        if (board[i][j] !== 0) continue;
        board[i][j] = player;
        if (this.countMaxLine(i, j, player, board) >= n + 1) {
          board[i][j] = 0;
          return [i, j];
        }
        board[i][j] = 0;
      }
    }
    return null;
  }

  countMaxLine(i, j, player, board) {
    let max = 1;
    const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
    for (const [dx, dy] of dirs) {
      let cnt = 1;
      for (let d = 1; d < 5; d++) {
        const ni = i + dx * d;
        const nj = j + dy * d;
        if (ni < 0 || ni >= 15 || nj < 0 || nj >= 15 || board[ni][nj] !== player) break;
        cnt++;
      }
      for (let d = 1; d < 5; d++) {
        const ni = i - dx * d;
        const nj = j - dy * d;
        if (ni < 0 || ni >= 15 || nj < 0 || nj >= 15 || board[ni][nj] !== player) break;
        cnt++;
      }
      if (cnt > max) max = cnt;
    }
    return max;
  }

  randomMove(board) {
    const empty = [];
    for (let i = 0; i < 15; i++) {
      for (let j = 0; j < 15; j++) {
        if (board[i][j] === 0) empty.push([i, j]);
      }
    }
    if (empty.length === 0) return null;
    return empty[Math.floor(Math.random() * empty.length)];
  }

  allThreeMoves(board, player) {
    const moves = [];
    const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
    for (let i = 0; i < 15; i++) {
      for (let j = 0; j < 15; j++) {
        if (board[i][j] !== 0) continue;
        for (const [dx, dy] of dirs) {
          let cnt = 1;
          for (let d = 1; d < 3; d++) {
            const ni = i + dx * d;
            const nj = j + dy * d;
            if (ni < 0 || ni >= 15 || nj < 0 || nj >= 15 || board[ni][nj] !== player) break;
            cnt++;
          }
          for (let d = 1; d < 3; d++) {
            const ni = i - dx * d;
            const nj = j - dy * d;
            if (ni < 0 || ni >= 15 || nj < 0 || nj >= 15 || board[ni][nj] !== player) break;
            cnt++;
          }
          if (cnt >= 3) {
            moves.push([i, j]);
            break;
          }
        }
      }
    }
    return moves;
  }

  allFourMoves(board, player) {
    const moves = [];
    const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
    for (let i = 0; i < 15; i++) {
      for (let j = 0; j < 15; j++) {
        if (board[i][j] !== 0) continue;
        for (const [dx, dy] of dirs) {
          let cnt = 1;
          for (let d = 1; d < 4; d++) {
            const ni = i + dx * d;
            const nj = j + dy * d;
            if (ni < 0 || ni >= 15 || nj < 0 || nj >= 15) break;
            if (board[ni][nj] === player) cnt++;
            else break;
          }
          for (let d = 1; d < 4; d++) {
            const ni = i - dx * d;
            const nj = j - dy * d;
            if (ni < 0 || ni >= 15 || nj < 0 || nj >= 15) break;
            if (board[ni][nj] === player) cnt++;
            else break;
          }
          if (cnt >= 4) {
            moves.push([i, j]);
            break;
          }
        }
      }
    }
    return moves;
  }

  findBestMoveByScore(board) {
    let maxScore = -Infinity;
    let bestMoves = [];
    for (let i = 0; i < 15; i++) {
      for (let j = 0; j < 15; j++) {
        if (board[i][j] !== 0) continue;
        board[i][j] = 2;
        const aiScore = this.evaluatePoint(i, j, 2, board);
        board[i][j] = 0;
        board[i][j] = 1;
        const playerScore = this.evaluatePoint(i, j, 1, board);
        board[i][j] = 0;
        const score = aiScore * 1.1 + playerScore;
        if (score > maxScore) {
          maxScore = score;
          bestMoves = [[i, j]];
        } else if (score === maxScore) {
          bestMoves.push([i, j]);
        }
      }
    }
    if (bestMoves.length > 0) return bestMoves[Math.floor(Math.random() * bestMoves.length)];
    return null;
  }

  findBestMoveByScoreSmart(board) {
    let maxScore = -Infinity;
    let bestMoves = [];
    for (let i = 0; i < 15; i++) {
      for (let j = 0; j < 15; j++) {
        if (board[i][j] !== 0) continue;
        board[i][j] = 2;
        const aiScore = this.evaluatePoint(i, j, 2, board);
        board[i][j] = 0;
        board[i][j] = 1;
        const playerScore = this.evaluatePoint(i, j, 1, board);
        board[i][j] = 0;
        let score;
        if (aiScore >= 10000) score = aiScore * 1.5 + playerScore;
        else if (playerScore >= 10000) score = aiScore + playerScore * 1.5;
        else score = aiScore * 1.1 + playerScore * 1.1;
        if (score > maxScore) {
          maxScore = score;
          bestMoves = [[i, j]];
        } else if (score === maxScore) {
          bestMoves.push([i, j]);
        }
      }
    }
    if (bestMoves.length > 0) return bestMoves[Math.floor(Math.random() * bestMoves.length)];
    return null;
  }

  evaluatePoint(i, j, player, board) {
    let score = 0;
    const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
    for (const [dx, dy] of dirs) {
      const line = [];
      for (let d = -4; d <= 4; d++) {
        const ni = i + dx * d;
        const nj = j + dy * d;
        if (ni >= 0 && ni < 15 && nj >= 0 && nj < 15) line.push(board[ni][nj]);
        else line.push(null);
      }
      for (let k = 0; k <= 4; k++) {
        if (line[k] === player && line[k + 1] === player && line[k + 2] === player &&
            line[k + 3] === player && line[k + 4] === player) score += 100000;
      }
      for (let k = 0; k <= 3; k++) {
        if (line[k] === 0 && line[k + 1] === player && line[k + 2] === player &&
            line[k + 3] === player && line[k + 4] === player && line[k + 5] === 0) score += 10000;
      }
      for (let k = 0; k <= 4; k++) {
        if ((line[k] === player && line[k + 1] === player && line[k + 2] === player &&
             line[k + 3] === player && line[k + 4] === 0) ||
            (line[k] === 0 && line[k + 1] === player && line[k + 2] === player &&
             line[k + 3] === player && line[k + 4] === player)) score += 5000;
      }
      for (let k = 0; k <= 4; k++) {
        if (line[k] === 0 && line[k + 1] === player && line[k + 2] === player &&
            line[k + 3] === player && line[k + 4] === 0) score += 1000;
      }
      for (let k = 0; k <= 3; k++) {
        if ((line[k] === player && line[k + 1] === player && line[k + 2] === 0 &&
             line[k + 3] === player && line[k + 4] === 0) ||
            (line[k] === 0 && line[k + 1] === player && line[k + 2] === 0 &&
             line[k + 3] === player && line[k + 4] === player)) score += 500;
      }
      for (let k = 0; k <= 5; k++) {
        if (line[k] === 0 && line[k + 1] === player && line[k + 2] === player &&
            line[k + 3] === 0) score += 100;
      }
    }
    return score;
  }

  checkWin(i, j, player, board) {
    return !!this.findWinningLine(i, j, player, board);
  }

  findWinningLine(i, j, player, board) {
    const b = board || this.board;
    const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
    for (const [dx, dy] of dirs) {
      const cells = [[i, j]];
      for (let d = 1; d < 5; d++) {
        const ni = i + dx * d;
        const nj = j + dy * d;
        if (ni < 0 || ni >= 15 || nj < 0 || nj >= 15 || b[ni][nj] !== player) break;
        cells.push([ni, nj]);
      }
      for (let d = 1; d < 5; d++) {
        const ni = i - dx * d;
        const nj = j - dy * d;
        if (ni < 0 || ni >= 15 || nj < 0 || nj >= 15 || b[ni][nj] !== player) break;
        cells.unshift([ni, nj]);
      }
      if (cells.length >= 5) return cells;
    }
    return null;
  }
}

module.exports = Gomoku;
