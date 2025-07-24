Page({
  onLoad(query){
    this.setData({winner: Number(query.winner)})
  },
  restart(){
    wx.redirectTo({url:'/pages/game/game'});
  },
  backHome(){
    wx.reLaunch({url:'/pages/index/index'});
  }
}) 