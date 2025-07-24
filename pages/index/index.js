// index.js
Page({
  startGame() {
    wx.navigateTo({ url: '/pages/game/game' })
  },
  showRule() {
    wx.navigateTo({ url: '/pages/rule/rule' })
  }
})
