Page({
  data: {
    board: Array.from({length: 15}, () => Array(15).fill(0)),
    currentPlayer: 1, // 1=玩家(黑), 2=AI(白)
    gameOver: false,
    level: 1,
    gameStarted: false,
    boardSize: 0, // 新增，记录canvas实际像素宽高
    aiLastMove: null, // 新增，记录AI最后一次落子
    winner: null, // 新增，记录胜利者
    undoCount: 3, // 新增，悔棋次数
    history: [] // 新增，历史记录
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
      gameOver: false,
      winner: null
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
          // AI落子高亮
          if(this.data.aiLastMove && this.data.aiLastMove[0]===i && this.data.aiLastMove[1]===j){
            ctx.setStrokeStyle('#ff2d2d');
            ctx.setLineWidth(3);
            ctx.stroke();
            ctx.setLineWidth(1);
          } else if(this.data.board[i][j]===1){
            ctx.setShadow(2,2,6,'#333');
          } else {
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
    // 记录历史
    const history = this.data.history.slice();
    history.push({board: this.data.board.map(row=>row.slice()), currentPlayer: this.data.currentPlayer, aiLastMove: this.data.aiLastMove});
    board[i][j]=1;
    if(this.checkWin(i,j,1,board)){
      this.setData({board, currentPlayer:2, gameOver:true, winner: 1, history},()=>{
        this.drawBoard();
      });
      return;
    }
    this.setData({board, currentPlayer:2, gameOver: false, history},()=>{
      this.drawBoard();
      setTimeout(()=>{
        if(!this.data.gameOver) this.aiMove();
      }, 400);
    });
  },
  onBoardTap(e) {
    // 兼容真机bindtap事件
    if (!e || !e.detail) return;
    this.onBoardTouch({touches: [{x: e.detail.x, y: e.detail.y}]});
  },
  aiMove() {
    if(this.data.gameOver) return;
    const {board, level} = this.data;
    let move;
    if(level === 4) {
      // 防守玩家四连、三连，AI有五连则进攻，其余评分法
      move = this.findNInRowMove(board, 2, 4);
      if(Array.isArray(move) && move.length === 2) return this.placeAIMove(move, board);
      const fourMoves = this.allFourMoves(board, 1);
      if(Array.isArray(fourMoves) && fourMoves.length > 0) {
        move = fourMoves[Math.floor(Math.random()*fourMoves.length)];
        if(Array.isArray(move) && move.length === 2) return this.placeAIMove(move, board);
      }
      const threeMoves = this.allThreeMoves(board, 1);
      if(Array.isArray(threeMoves) && threeMoves.length > 0) {
        move = threeMoves[Math.floor(Math.random()*threeMoves.length)];
        if(Array.isArray(move) && move.length === 2) return this.placeAIMove(move, board);
      }
      move = this.findBestMoveByScore(board);
      if(Array.isArray(move) && move.length === 2) return this.placeAIMove(move, board);
    } else {
      // 第五关：大师级AI - 多重威胁检测和高级策略
      // 1. 必胜点（AI五连）
      move = this.findNInRowMove(board, 2, 4);
      if(Array.isArray(move) && move.length === 2) return this.placeAIMove(move, board);
      
      // 2. 必防点（玩家五连）
      move = this.findNInRowMove(board, 1, 4);
      if(Array.isArray(move) && move.length === 2) return this.placeAIMove(move, board);
      
      // 3. AI活四进攻
      move = this.findOpenFourMove(board, 2);
      if(Array.isArray(move) && move.length === 2) return this.placeAIMove(move, board);
      
      // 4. 阻止玩家活四
      const playerOpenFour = this.findOpenFourMove(board, 1);
      if(Array.isArray(playerOpenFour) && playerOpenFour.length === 2) return this.placeAIMove(playerOpenFour, board);
      
      // 5. 阻止玩家双三禁手
      move = this.blockDoubleThree(board, 1);
      if(Array.isArray(move) && move.length === 2) return this.placeAIMove(move, board);
      
      // 6. 阻止玩家双四
      move = this.blockDoubleFour(board, 1);
      if(Array.isArray(move) && move.length === 2) return this.placeAIMove(move, board);
      
      // 7. 阻止玩家活三
      move = this.blockOpenThree(board, 1);
      if(Array.isArray(move) && move.length === 2) return this.placeAIMove(move, board);
      
      // 8. 阻止玩家跳三
      move = this.blockJumpThree(board, 1);
      if(Array.isArray(move) && move.length === 2) return this.placeAIMove(move, board);
      
      // 9. 阻止玩家眠三
      move = this.blockSleepThree(board, 1);
      if(Array.isArray(move) && move.length === 2) return this.placeAIMove(move, board);
      
      // 10. AI形成活三
      const aiOpenThree = this.allOpenThreeMoves(board, 2);
      if(Array.isArray(aiOpenThree) && aiOpenThree.length > 0) {
        move = aiOpenThree[Math.floor(Math.random()*aiOpenThree.length)];
        if(Array.isArray(move) && move.length === 2) return this.placeAIMove(move, board);
      }
      
      // 11. 阻止玩家三连
      const playerThreeMoves = this.allThreeMoves(board, 1);
      if(Array.isArray(playerThreeMoves) && playerThreeMoves.length > 0) {
        move = playerThreeMoves[Math.floor(Math.random()*playerThreeMoves.length)];
        if(Array.isArray(move) && move.length === 2) return this.placeAIMove(move, board);
      }
      
      // 12. 高级智能评分法（多重权重）
      move = this.findBestMoveByScoreMaster(board);
      if(Array.isArray(move) && move.length === 2) return this.placeAIMove(move, board);
      
      // 13. 靠近玩家棋子
      move = this.nearBlackMove(board);
      if(Array.isArray(move) && move.length === 2) return this.placeAIMove(move, board);
      
      // 14. 随机落子
      move = this.randomMove(board);
      if(Array.isArray(move) && move.length === 2) return this.placeAIMove(move, board);
    }
  },
  // AI落子并判胜
  placeAIMove(move, board) {
    if(!move) return;
    const [i, j] = move;
    if(this.data.gameOver) return;
    const newBoard = board.map(row=>row.slice());
    // 记录历史
    const history = this.data.history.slice();
    history.push({board: this.data.board.map(row=>row.slice()), currentPlayer: this.data.currentPlayer, aiLastMove: this.data.aiLastMove});
    newBoard[i][j]=2;
    this.setData({board: newBoard, currentPlayer: 1, gameOver: false, aiLastMove: [i, j], history}, ()=>{
      this.drawBoard();
      if(this.checkWin(i,j,2,newBoard)){
        this.setData({gameOver:true, winner: 2});
        return;
      }
    });
  },
  // 找到能让player连N+1的落子点
  findNInRowMove(board, player, n) {
    for(let i=0;i<15;i++){
      for(let j=0;j<15;j++){
        if(board[i][j]!==0) continue;
        board[i][j]=player;
        if(this.countMaxLine(i,j,player,board)>=n+1){
          board[i][j]=0;
          return [i,j];
        }
        board[i][j]=0;
      }
    }
    return null;
  },
  // 找到活四（两端都为空的四连）
  findOpenFourMove(board, player) {
    const dirs = [[1,0],[0,1],[1,1],[1,-1]];
    for(let i=0;i<15;i++){
      for(let j=0;j<15;j++){
        if(board[i][j]!==0) continue;
        for(const [dx,dy] of dirs){
          let cnt=1, open1=false, open2=false;
          // 正向
          for(let d=1;d<4;d++){
            const ni=i+dx*d, nj=j+dy*d;
            if(ni<0||ni>=15||nj<0||nj>=15) break;
            if(board[ni][nj]===player) cnt++;
            else if(board[ni][nj]===0){ open1=true; break; }
            else break;
          }
          // 反向
          for(let d=1;d<4;d++){
            const ni=i-dx*d, nj=j-dy*d;
            if(ni<0||ni>=15||nj<0||nj>=15) break;
            if(board[ni][nj]===player) cnt++;
            else if(board[ni][nj]===0){ open2=true; break; }
            else break;
          }
          if(cnt===4 && open1 && open2){
            return [i,j];
          }
        }
      }
    }
    return null;
  },
  // 统计该点最大连珠数
  countMaxLine(i, j, player, board) {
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
        const ni=i-dx*d, nj=j-dy*d;
        if(ni<0||ni>=15||nj<0||nj>=15||board[ni][nj]!==player) break;
        cnt++;
      }
      if(cnt>max) max=cnt;
    }
    return max;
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
  // 阻止玩家双三禁手
  blockDoubleThree(board, player) {
    for(let i=0;i<15;i++){
      for(let j=0;j<15;j++){
        if(board[i][j]!==0) continue;
        board[i][j]=player;
        let threes = this.countOpenThree(i, j, player, board);
        board[i][j]=0;
        if(threes>=2) return [i,j];
      }
    }
    return null;
  },
  // 阻止玩家冲四
  blockDoubleFour(board, player) {
    for(let i=0;i<15;i++){
      for(let j=0;j<15;j++){
        if(board[i][j]!==0) continue;
        board[i][j]=player;
        let fours = this.countOpenFour(i, j, player, board);
        board[i][j]=0;
        if(fours>=2) return [i,j];
      }
    }
    return null;
  },
  // 阻止玩家形成活三
  blockOpenThree(board, player) {
    for(let i=0;i<15;i++){
      for(let j=0;j<15;j++){
        if(board[i][j]!==0) continue;
        board[i][j]=player;
        let threes = this.countOpenThree(i, j, player, board);
        board[i][j]=0;
        if(threes>=1) return [i,j];
      }
    }
    return null;
  },
  // 阻止玩家形成跳三
  blockJumpThree(board, player) {
    for(let i=0;i<15;i++){
      for(let j=0;j<15;j++){
        if(board[i][j]!==0) continue;
        board[i][j]=player;
        // 检查是否能形成跳三
        const dirs = [[1,0],[0,1],[1,1],[1,-1]];
        for(const [dx,dy] of dirs){
          let line = [];
          for(let d=-4;d<=4;d++){
            const ni=i+dx*d, nj=j+dy*d;
            if(ni>=0&&ni<15&&nj>=0&&nj<15) line.push(board[ni][nj]);
            else line.push(null);
          }
          // 跳三模式：P-P-0-P 或 P-0-P-P
          for(let k=0;k<=4;k++){
            if((line[k]===player&&line[k+1]===player&&line[k+2]===0&&line[k+3]===player)||
               (line[k]===player&&line[k+1]===0&&line[k+2]===player&&line[k+3]===player)){
              board[i][j]=0;
              return [i,j];
            }
          }
        }
        board[i][j]=0;
      }
    }
    return null;
  },
  // 阻止玩家形成眠三
  blockSleepThree(board, player) {
    for(let i=0;i<15;i++){
      for(let j=0;j<15;j++){
        if(board[i][j]!==0) continue;
        board[i][j]=player;
        // 检查是否能形成眠三（一端被阻挡的三连）
        const dirs = [[1,0],[0,1],[1,1],[1,-1]];
        for(const [dx,dy] of dirs){
          let line = [];
          for(let d=-4;d<=4;d++){
            const ni=i+dx*d, nj=j+dy*d;
            if(ni>=0&&ni<15&&nj>=0&&nj<15) line.push(board[ni][nj]);
            else line.push(null);
          }
          // 眠三模式：P-P-P-0 或 0-P-P-P（一端被阻挡）
          for(let k=0;k<=4;k++){
            if((line[k]===player&&line[k+1]===player&&line[k+2]===player&&line[k+3]===0)||
               (line[k]===0&&line[k+1]===player&&line[k+2]===player&&line[k+3]===player)){
              board[i][j]=0;
              return [i,j];
            }
          }
        }
        board[i][j]=0;
      }
    }
    return null;
  },
  // 统计该点形成的活三数
  countOpenThree(i, j, player, board) {
    let count = 0;
    const dirs = [[1,0],[0,1],[1,1],[1,-1]];
    for(const [dx,dy] of dirs){
      let line = [];
      for(let d=-2;d<=2;d++){
        const ni=i+dx*d, nj=j+dy*d;
        if(ni>=0&&ni<15&&nj>=0&&nj<15) line.push(board[ni][nj]);
        else line.push(null);
      }
      // 活三: 0 1 1 1 0
      if(line[0]===0&&line[1]===player&&line[2]===player&&line[3]===player&&line[4]===0) count++;
    }
    return count;
  },
  // 统计该点形成的活四数
  countOpenFour(i, j, player, board) {
    let count = 0;
    const dirs = [[1,0],[0,1],[1,1],[1,-1]];
    for(const [dx,dy] of dirs){
      let line = [];
      for(let d=-2;d<=2;d++){
        const ni=i+dx*d, nj=j+dy*d;
        if(ni>=0&&ni<15&&nj>=0&&nj<15) line.push(board[ni][nj]);
        else line.push(null);
      }
      // 冲四: 1 1 1 1 0 或 0 1 1 1 1
      if(line[0]===player&&line[1]===player&&line[2]===player&&line[3]===player&&line[4]===0) count++;
      if(line[0]===0&&line[1]===player&&line[2]===player&&line[3]===player&&line[4]===player) count++;
    }
    return count;
  },
  // AI优先在黑子周围落子
  nearBlackMove(board) {
    const dirs = [[1,0],[0,1],[1,1],[1,-1],[-1,0],[0,-1],[-1,-1],[-1,1]];
    let candidates = [];
    for(let i=0;i<15;i++){
      for(let j=0;j<15;j++){
        if(board[i][j]!==0) continue;
        for(const [dx,dy] of dirs){
          const ni=i+dx, nj=j+dy;
          if(ni>=0&&ni<15&&nj>=0&&nj<15&&board[ni][nj]===1){
            candidates.push([i,j]);
            break;
          }
        }
      }
    }
    if(candidates.length>0){
      return candidates[Math.floor(Math.random()*candidates.length)];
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
      let cnt = 1;
      // 正向
      for (let d = 1; d < 5; d++) {
        const ni = i + dx * d, nj = j + dy * d;
        if (ni < 0 || ni >= 15 || nj < 0 || nj >= 15 || board[ni][nj] !== player) break;
        cnt++;
      }
      // 反向
      for (let d = 1; d < 5; d++) {
        const ni = i - dx * d, nj = j - dy * d;
        if (ni < 0 || ni >= 15 || nj < 0 || nj >= 15 || board[ni][nj] !== player) break;
        cnt++;
      }
      if (cnt >= 5) return true;
    }
    return false;
  },
  undo() {
    if(this.data.undoCount <= 0 || this.data.history.length < 2) return;
    // 撤销玩家和AI各一步
    const history = this.data.history.slice();
    const last = history.pop(); // AI
    const prev = history.pop(); // 玩家
    if(prev) {
      this.setData({
        board: prev.board.map(row=>row.slice()),
        currentPlayer: 1,
        aiLastMove: prev.aiLastMove,
        gameOver: false,
        winner: null,
        undoCount: this.data.undoCount - 1,
        history
      }, ()=>{this.drawBoard();});
    }
  },
  restart(){
    this.setData({
      board: Array.from({length: 15}, () => Array(15).fill(0)),
      currentPlayer: 1,
      gameOver: false,
      gameStarted: false,
      aiLastMove: null,
      winner: null,
      undoCount: 3,
      history: []
    },()=>{this.getBoardSize();});
  },
  backHome(){
    wx.reLaunch({url:'/pages/index/index'});
  },
  // 找到所有玩家形成活三的点（支持所有方向）
  allOpenThreeMoves(board, player) {
    let moves = [];
    const dirs = [[1,0],[0,1],[1,1],[1,-1]];
    for(let i=0;i<15;i++){
      for(let j=0;j<15;j++){
        if(board[i][j]!==0) continue;
        for(const [dx,dy] of dirs){
          let line = [];
          for(let d=-2;d<=2;d++){
            const ni=i+dx*d, nj=j+dy*d;
            if(ni>=0&&ni<15&&nj>=0&&nj<15) line.push(board[ni][nj]);
            else line.push(null);
          }
          // 活三: 0 1 1 1 0
          if(line[0]===0&&line[1]===player&&line[2]===player&&line[3]===player&&line[4]===0){
            moves.push([i,j]);
            break;
          }
        }
      }
    }
    return moves;
  },
  // 找到所有玩家形成三连的点
  allThreeMoves(board, player) {
    let moves = [];
    const dirs = [[1,0],[0,1],[1,1],[1,-1]];
    for(let i=0;i<15;i++){
      for(let j=0;j<15;j++){
        if(board[i][j]!==0) continue;
        for(const [dx,dy] of dirs){
          let cnt = 1;
          for(let d=1;d<3;d++){
            const ni=i+dx*d, nj=j+dy*d;
            if(ni<0||ni>=15||nj<0||nj>=15||board[ni][nj]!==player) break;
            cnt++;
          }
          for(let d=1;d<3;d++){
            const ni=i-dx*d, nj=j-dy*d;
            if(ni<0||ni>=15||nj<0||nj>=15||board[ni][nj]!==player) break;
            cnt++;
          }
          if(cnt>=3){ moves.push([i,j]); break; }
        }
      }
    }
    return moves;
  },
  // 找到所有无防守三连（两端都未被堵住的三连，包括活三和跳三）
  allUnblockedThreeMoves(board, player) {
    let moves = [];
    const dirs = [[1,0],[0,1],[1,1],[1,-1]];
    for(let i=0;i<15;i++){
      for(let j=0;j<15;j++){
        if(board[i][j]!==0) continue;
        for(const [dx,dy] of dirs){
          // 活三: 0 1 1 1 0
          let line = [];
          for(let d=-2;d<=2;d++){
            const ni=i+dx*d, nj=j+dy*d;
            if(ni>=0&&ni<15&&nj>=0&&nj<15) line.push(board[ni][nj]);
            else line.push(null);
          }
          if(line[0]===0&&line[1]===player&&line[2]===player&&line[3]===player&&line[4]===0){
            moves.push([i,j]);
            break;
          }
          // 跳三: 0 1 1 0 1 0
          let line2 = [];
          for(let d=-3;d<=2;d++){
            const ni=i+dx*d, nj=j+dy*d;
            if(ni>=0&&ni<15&&nj>=0&&nj<15) line2.push(board[ni][nj]);
            else line2.push(null);
          }
          if(line2[0]===0&&line2[1]===player&&line2[2]===player&&line2[3]===0&&line2[4]===player&&line2[5]===0){
            moves.push([i,j]);
            break;
          }
        }
      }
    }
    return moves;
  },
  // 找到所有玩家形成四连的点
  allFourMoves(board, player) {
    let moves = [];
    const dirs = [[1,0],[0,1],[1,1],[1,-1]];
    for(let i=0;i<15;i++){
      for(let j=0;j<15;j++){
        if(board[i][j]!==0) continue;
        for(const [dx,dy] of dirs){
          let cnt = 1;
          // 正向
          for(let d=1;d<4;d++){
            const ni=i+dx*d, nj=j+dy*d;
            if(ni<0||ni>=15||nj<0||nj>=15) break;
            if(board[ni][nj]===player) cnt++;
            else break;
          }
          // 反向
          for(let d=1;d<4;d++){
            const ni=i-dx*d, nj=j-dy*d;
            if(ni<0||ni>=15||nj<0||nj>=15) break;
            if(board[ni][nj]===player) cnt++;
            else break;
          }
          if(cnt>=4){ moves.push([i,j]); break; }
        }
      }
    }
    return moves;
  },
  // 启发式评分法，综合进攻和防守
  findBestMoveByScore(board) {
    let maxScore = -Infinity, bestMoves = [];
    for(let i=0;i<15;i++){
      for(let j=0;j<15;j++){
        if(board[i][j]!==0) continue;
        // AI进攻分
        board[i][j]=2;
        let aiScore = this.evaluatePoint(i,j,2,board);
        board[i][j]=0;
        // 玩家进攻分（AI防守分）
        board[i][j]=1;
        let playerScore = this.evaluatePoint(i,j,1,board);
        board[i][j]=0;
        let score = aiScore*1.1 + playerScore; // AI进攻略高于防守
        if(score > maxScore) {
          maxScore = score;
          bestMoves = [[i,j]];
        } else if(score === maxScore) {
          bestMoves.push([i,j]);
        }
      }
    }
    if(bestMoves.length>0) return bestMoves[Math.floor(Math.random()*bestMoves.length)];
    return null;
  },
  // 智能评分法，动态调整攻防权重
  findBestMoveByScoreSmart(board) {
    let maxScore = -Infinity, bestMoves = [];
    for(let i=0;i<15;i++){
      for(let j=0;j<15;j++){
        if(board[i][j]!==0) continue;
        // AI进攻分
        board[i][j]=2;
        let aiScore = this.evaluatePoint(i,j,2,board);
        board[i][j]=0;
        // 玩家进攻分（AI防守分）
        board[i][j]=1;
        let playerScore = this.evaluatePoint(i,j,1,board);
        board[i][j]=0;
        // 动态权重：如果AI有活四则进攻权重高，否则防守权重高
        let score;
        if(aiScore>=10000) score = aiScore*1.5 + playerScore;
        else if(playerScore>=10000) score = aiScore + playerScore*1.5;
        else score = aiScore*1.1 + playerScore*1.1;
        if(score > maxScore) {
          maxScore = score;
          bestMoves = [[i,j]];
        } else if(score === maxScore) {
          bestMoves.push([i,j]);
        }
      }
    }
    if(bestMoves.length>0) return bestMoves[Math.floor(Math.random()*bestMoves.length)];
    return null;
  },
  // 大师级评分法 - 多重权重和高级策略
  findBestMoveByScoreMaster(board) {
    let maxScore = -Infinity, bestMoves = [];
    for(let i=0;i<15;i++){
      for(let j=0;j<15;j++){
        if(board[i][j]!==0) continue;
        
        // AI进攻分
        board[i][j]=2;
        let aiScore = this.evaluatePoint(i,j,2,board);
        let aiOpenThree = this.countOpenThree(i,j,2,board);
        let aiOpenFour = this.countOpenFour(i,j,2,board);
        board[i][j]=0;
        
        // 玩家进攻分（AI防守分）
        board[i][j]=1;
        let playerScore = this.evaluatePoint(i,j,1,board);
        let playerOpenThree = this.countOpenThree(i,j,1,board);
        let playerOpenFour = this.countOpenFour(i,j,1,board);
        board[i][j]=0;
        
        // 位置权重（中心位置更重要）
        let positionWeight = 1.0;
        let centerDistance = Math.abs(i-7) + Math.abs(j-7);
        if(centerDistance <= 2) positionWeight = 1.3;
        else if(centerDistance <= 4) positionWeight = 1.1;
        else if(centerDistance >= 10) positionWeight = 0.8;
        
        // 威胁权重
        let threatWeight = 1.0;
        if(playerOpenFour > 0) threatWeight = 2.0; // 玩家有活四，必须防守
        else if(playerOpenThree > 0) threatWeight = 1.5; // 玩家有活三，优先防守
        else if(aiOpenFour > 0) threatWeight = 1.8; // AI有活四，优先进攻
        
        // 综合评分
        let score = (aiScore * 1.2 + playerScore * threatWeight) * positionWeight;
        
        // 额外奖励：形成多个威胁
        if(aiOpenThree > 1) score += 2000; // 双活三
        if(aiOpenFour > 1) score += 5000; // 双活四
        if(playerOpenThree > 1) score += 3000; // 阻止双活三
        
        // 连接性奖励
        let connectivity = this.evaluateConnectivity(i, j, board);
        score += connectivity * 100;
        
        if(score > maxScore) {
          maxScore = score;
          bestMoves = [[i,j]];
        } else if(score === maxScore) {
          bestMoves.push([i,j]);
        }
      }
    }
    if(bestMoves.length>0) return bestMoves[Math.floor(Math.random()*bestMoves.length)];
    return null;
  },
  // 单点评分
  evaluatePoint(i, j, player, board) {
    let score = 0;
    const dirs = [[1,0],[0,1],[1,1],[1,-1]];
    for(const [dx,dy] of dirs){
      let line = [];
      for(let d=-4;d<=4;d++){
        const ni=i+dx*d, nj=j+dy*d;
        if(ni>=0&&ni<15&&nj>=0&&nj<15) line.push(board[ni][nj]);
        else line.push(null);
      }
      // 五连
      for(let k=0;k<=4;k++){
        if(line[k]===player&&line[k+1]===player&&line[k+2]===player&&line[k+3]===player&&line[k+4]===player) score+=100000;
      }
      // 活四
      for(let k=0;k<=3;k++){
        if(line[k]===0&&line[k+1]===player&&line[k+2]===player&&line[k+3]===player&&line[k+4]===player&&line[k+5]===0) score+=10000;
      }
      // 冲四
      for(let k=0;k<=4;k++){
        if((line[k]===player&&line[k+1]===player&&line[k+2]===player&&line[k+3]===player&&line[k+4]===0)||
           (line[k]===0&&line[k+1]===player&&line[k+2]===player&&line[k+3]===player&&line[k+4]===player)) score+=5000;
      }
      // 活三
      for(let k=0;k<=4;k++){
        if(line[k]===0&&line[k+1]===player&&line[k+2]===player&&line[k+3]===player&&line[k+4]===0) score+=1000;
      }
      // 跳三
      for(let k=0;k<=3;k++){
        if((line[k]===player&&line[k+1]===player&&line[k+2]===0&&line[k+3]===player&&line[k+4]===0)||
           (line[k]===0&&line[k+1]===player&&line[k+2]===0&&line[k+3]===player&&line[k+4]===player)) score+=500;
      }
      // 活二
      for(let k=0;k<=5;k++){
        if(line[k]===0&&line[k+1]===player&&line[k+2]===player&&line[k+3]===0) score+=100;
      }
    }
    return score;
  },
  // 评估位置的连接性（与现有棋子的连接程度）
  evaluateConnectivity(i, j, board) {
    let connectivity = 0;
    const dirs = [[1,0],[0,1],[1,1],[1,-1],[-1,0],[0,-1],[-1,-1],[-1,1]];
    
    for(const [dx,dy] of dirs){
      const ni = i + dx, nj = j + dy;
      if(ni>=0 && ni<15 && nj>=0 && nj<15 && board[ni][nj] !== 0) {
        connectivity += 1;
        // 检查更远的连接
        const ni2 = i + dx*2, nj2 = j + dy*2;
        if(ni2>=0 && ni2<15 && nj2>=0 && nj2<15 && board[ni2][nj2] !== 0) {
          connectivity += 0.5;
        }
      }
    }
    
    // 检查是否在现有棋子的"势力范围"内
    let inInfluence = false;
    for(let di=-2; di<=2; di++){
      for(let dj=-2; dj<=2; dj++){
        const ni = i + di, nj = j + dj;
        if(ni>=0 && ni<15 && nj>=0 && nj<15 && board[ni][nj] !== 0) {
          inInfluence = true;
          break;
        }
      }
      if(inInfluence) break;
    }
    
    if(inInfluence) connectivity += 2;
    
    return connectivity;
  }
}); 