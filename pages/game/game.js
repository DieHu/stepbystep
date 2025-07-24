Page({
  data: {
    board: Array.from({length: 15}, () => Array(15).fill(0)),
    currentPlayer: 1, // 1=玩家(黑), 2=AI(白)
    gameOver: false,
    level: 1,
    gameStarted: false,
    boardSize: 0 // 新增，记录canvas实际像素宽高
  },
  onReady() {
    this.getBoardSize();
  },
  getBoardSize() {
    const query = wx.createSelectorQuery().in(this);
    query.select('.board-canvas').boundingClientRect(rect => {
      if(rect) {
        this.setData({ boardSize: rect.width }, () => {
          this.drawBoard();
        });
      }
    }).exec();
  },
  chooseLevel(e) {
    const level = Number(e.currentTarget.dataset.level);
    this.setData({
      level,
      gameStarted: true,
      board: Array.from({length: 15}, () => Array(15).fill(0)),
      currentPlayer: 1,
      gameOver: false
    }, () => { this.drawBoard(); });
  },
  drawBoard() {
    const size = this.data.boardSize || 700;
    const ctx = wx.createCanvasContext('board', this);
    const grid = size / 15;
    ctx.setFillStyle('#F8F3E6');
    ctx.fillRect(0, 0, size, size);
    ctx.setStrokeStyle('#5D4037');
    for(let i=0;i<15;i++){
      ctx.beginPath();
      ctx.moveTo(grid/2, grid/2 + i*grid);
      ctx.lineTo(size-grid/2, grid/2 + i*grid);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(grid/2 + i*grid, grid/2);
      ctx.lineTo(grid/2 + i*grid, size-grid/2);
      ctx.stroke();
    }
    // 棋子
    for(let i=0;i<15;i++){
      for(let j=0;j<15;j++){
        if(this.data.board[i][j]!==0){
          ctx.beginPath();
          ctx.arc(grid/2 + j*grid, grid/2 + i*grid, grid*0.4, 0, 2*Math.PI);
          ctx.setFillStyle(this.data.board[i][j]===1?'#000':'#FAFAFA');
          ctx.fill();
          if(this.data.board[i][j]===1){
            ctx.setShadow(2,2,6,'#333');
          }else{
            ctx.setStrokeStyle('#ccc');
            ctx.stroke();
          }
        }
      }
    }
    ctx.draw();
  },
  onBoardTouch(e) {
    if(this.data.gameOver || !this.data.gameStarted) return;
    if(this.data.currentPlayer !== 1) return; // 只允许玩家下
    const size = this.data.boardSize || 700;
    const grid = size / 15;
    const x = e.touches[0].x;
    const y = e.touches[0].y;
    const j = Math.floor((x-grid/2)/grid+0.5);
    const i = Math.floor((y-grid/2)/grid+0.5);
    if(i<0||i>=15||j<0||j>=15) return;
    if(this.data.board[i][j]!==0) return;
    if(this.data.gameOver) return; // 再次判断
    const board = this.data.board.map(row=>row.slice());
    board[i][j]=1;
    if(this.checkWin(i,j,1,board)){
      this.setData({board, currentPlayer:2, gameOver:true},()=>{
        this.drawBoard();
        wx.navigateTo({url:`/pages/result/result?winner=1`});
      });
      return;
    }
    this.setData({board, currentPlayer:2, gameOver: false},()=>{
      this.drawBoard();
      setTimeout(()=>{
        if(!this.data.gameOver) this.aiMove();
      }, 400);
    });
  },
  aiMove() {
    if(this.data.gameOver) return;
    const {level, board} = this.data;
    let move;
    if(level === 1) {
      move = this.blockWinMove(board, 1, 4) || this.blockWinMove(board, 1, 3) || this.randomMove(board);
    } else if(level === 2) {
      move = this.blockWinMove(board, 1) || this.randomMove(board);
    } else if(level === 3) {
      move = this.blockWinMove(board, 1) || this.blockWinMove(board, 2) || this.randomMove(board);
    } else if(level === 4) {
      move = this.bestMove(board, 2) || this.blockWinMove(board, 1) || this.randomMove(board);
    } else {
      move = this.bestMove(board, 2) || this.blockWinMove(board, 1) || this.blockWinMove(board, 2) || this.randomMove(board);
    }
    if(!move) return; // 没有可落子点
    const [i, j] = move;
    if(this.data.gameOver) return; // 再次判断
    const newBoard = board.map(row=>row.slice());
    newBoard[i][j]=2;
    this.setData({board: newBoard, currentPlayer: 1, gameOver: false}, ()=>{
      this.drawBoard();
      if(this.checkWin(i,j,2,newBoard)){
        this.setData({gameOver:true},()=>{
          wx.navigateTo({url:`/pages/result/result?winner=2`});
        });
        return;
      }
    });
  },
  randomMove(board) {
    const empty = [];
    for(let i=0;i<15;i++) for(let j=0;j<15;j++) if(board[i][j]===0) empty.push([i,j]);
    if(empty.length===0) return null;
    return empty[Math.floor(Math.random()*empty.length)];
  },
  // blockWinMove支持指定连珠数
  blockWinMove(board, player, needCount) {
    for(let i=0;i<15;i++){
      for(let j=0;j<15;j++){
        if(board[i][j]!==0) continue;
        board[i][j]=player;
        if(needCount) {
          if(this.maxLineCount(i, j, player, board) >= needCount) {
            board[i][j]=0;
            return [i,j];
          }
        } else {
          if(this.checkWin(i,j,player,board)){
            board[i][j]=0;
            return [i,j];
          }
        }
        board[i][j]=0;
      }
    }
    return null;
  },
  // 计算该点最大连珠数
  maxLineCount(i, j, player, board) {
    let max = 1;
    const dirs = [[1,0],[0,1],[1,1],[1,-1]];
    for(const [dx,dy] of dirs){
      let cnt=1;
      for(let d=1;d<5;d++){
        const ni=i+dx*d, nj=j+dy*d;
        if(ni<0||ni>=15||nj<0||nj>=15||board[ni][nj]!==player) break;
        cnt++;
      }
      for(let d=1;d<5;d++){
        const ni=i-d, nj=j-d;
        if(ni<0||ni>=15||nj<0||nj>=15||board[ni][nj]!==player) break;
        cnt++;
      }
      if(cnt>max) max=cnt;
    }
    return max;
  },
  bestMove(board, player) {
    // 简单评分：优先连4、连3、连2
    let maxScore = -1, move = null;
    for(let i=0;i<15;i++){
      for(let j=0;j<15;j++){
        if(board[i][j]!==0) continue;
        let score = 0;
        for(const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]){
          score += this.lineScore(board, i, j, dx, dy, player);
        }
        if(score > maxScore){
          maxScore = score;
          move = [i,j];
        }
      }
    }
    return move;
  },
  lineScore(board, i, j, dx, dy, player) {
    // 统计该点在某方向的最大连珠数
    let cnt = 1;
    for(let d=1;d<5;d++){
      const ni=i+dx*d, nj=j+dy*d;
      if(ni<0||ni>=15||nj<0||nj>=15||board[ni][nj]!==player) break;
      cnt++;
    }
    for(let d=1;d<5;d++){
      const ni=i-d, nj=j-d;
      if(ni<0||ni>=15||nj<0||nj>=15||board[ni][nj]!==player) break;
      cnt++;
    }
    return Math.pow(cnt, 3); // 连得越多分越高
  },
  checkWin(i, j, player, board) {
    board = board || this.data.board;
    const dirs = [[1,0],[0,1],[1,1],[1,-1]];
    for (const [dx, dy] of dirs) {
      let line = [];
      // 收集该方向上连续6个点（当前位置为第2~5格）
      for (let d = -1; d <= 5; d++) {
        const ni = i + dx * d, nj = j + dy * d;
        if (ni >= 0 && ni < 15 && nj >= 0 && nj < 15) {
          line.push(board[ni][nj]);
        } else {
          line.push(null); // 越界
        }
      }
      // 滑动窗口检测恰好5连
      for (let k = 0; k <= line.length - 5; k++) {
        if (
          line[k] !== player &&
          line[k+1] === player &&
          line[k+2] === player &&
          line[k+3] === player &&
          line[k+4] === player &&
          line[k+5] !== player
        ) {
          return true;
        }
      }
    }
    return false;
  },
  restart(){
    this.setData({
      board: Array.from({length: 15}, () => Array(15).fill(0)),
      currentPlayer: 1,
      gameOver: false,
      gameStarted: false
    },()=>{this.getBoardSize();});
  },
  backHome(){
    wx.reLaunch({url:'/pages/index/index'});
  }
}); 