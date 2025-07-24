// index.js
Page({
  data: {
    rows: Array.from({length: 15}, (_, i) => i),
    cols: Array.from({length: 15}, (_, i) => i)
  },
  startGame() {
    wx.navigateTo({ url: '/pages/game/game' })
  },
  showRule() {
    wx.navigateTo({ url: '/pages/rule/rule' })
  }
})
