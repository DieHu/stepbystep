/**
 * 版本号与「新版本首次进入」更新说明
 * 发版时只需改 APP_VERSION，并在 UPDATE_NOTES 中写入对应条目。
 */
const APP_VERSION = '2.4.0';
const SEEN_KEY = 'miaozilianzhu_seen_version';

/** 反馈邮箱：弹窗内高亮，点击复制 */
const CONTACT_EMAIL = 'hudie_edu@163.com';
const EMAIL_COPY_HINT = '（点击复制）';

/** 页脚两段，邮箱单独绘制以便点击复制 */
const FOOTER_BEFORE = '谢谢您玩我们的游戏。若您有任何疑问或建议，欢迎发送邮件到';
const FOOTER_AFTER = '，我们会认真阅读每一封，并且持续进步。';

/** 制作人员：版本更新弹窗与联系我们共用（名单各占一行） */
const CREDITS_TITLE = '✨本游戏制作人员✨';
const CREDITS_LINES = [
  '游戏策划：做一只卡皮巴拉吧',
  '程序开发：U的数码宝贝',
  '游戏测试：以上俩人'
];

/** 所有版本更新说明末尾统一追加（纯文本，供文档拼接） */
const UPDATE_FOOTER = FOOTER_BEFORE + CONTACT_EMAIL + FOOTER_AFTER;

/**
 * 各版本更新要点（不含页脚；展示时自动拼接 UPDATE_FOOTER）
 * key 必须与 APP_VERSION 一致才会在本版本弹出。
 * 注意：文案须经审核通过后再写入。
 */
const UPDATE_NOTES = {
  '2.4.0': [
    '人机关卡扩展至1000关，线性闯关并显示进度（如1/1000），自动接续上次进度。',
    '过关时弹出宣纸风格激励提示，每关随机一句鼓励语。',
    '第1、2关手感不变，后续难度按关号平滑递增。'
  ],
  '2.3.0': [
    '人机关卡难度整体增强：第1、2关手感不变，后续均匀递增。',
    '设置页调整，可查看规则说明、版本信息和联系我们。'
  ],
  '2.2.0': [
    '人机关卡扩展至 10 关，第 1、2 关手感不变，后续难度递增。',
    '增加好友对战切后台时自动暂停，并提醒对方，回来后继续。',
    '新增设置页，可查看规则说明、版本信息和联系我们。'
  ],
  '2.1.0': [
    '人机关卡扩展至 10 关，第 1、2 关手感不变，后续难度递增。',
    '增加好友对战切后台时自动暂停，并提醒对方，回来后继续。'
  ],
  '2.0.0': [
    '人机关卡扩展至 10 关：第 1、2 关手感不变，后续关卡难度依次递增，挑战更丰富。',
    '选关界面升级为双列展示，按钮深浅交错，操作更清晰。',
    '好友对战支持暂离续战：回消息切后台会自动暂停并提醒对方，回来后重连继续对局。',
    '继承再来一盘确认、排行榜与战绩保存、朋友圈分享图标等能力，整体体验更稳定。'
  ]
};

function getSeenVersion() {
  try {
    const v = wx.getStorageSync(SEEN_KEY);
    return v ? String(v) : '';
  } catch (e) {
    return '';
  }
}

function markVersionSeen(version) {
  try {
    wx.setStorageSync(SEEN_KEY, version || APP_VERSION);
  } catch (e) {}
}

function shouldShowWhatsNew() {
  return getSeenVersion() !== APP_VERSION;
}

function getWhatsNewPayload() {
  const notes = UPDATE_NOTES[APP_VERSION];
  return {
    version: APP_VERSION,
    title: '版本更新',
    subtitle: `V ${APP_VERSION}`,
    notes: notes && notes.length ? notes.slice() : [`已更新至 ${APP_VERSION}，欢迎体验。`],
    footer: UPDATE_FOOTER,
    footerBefore: FOOTER_BEFORE,
    footerAfter: FOOTER_AFTER,
    email: CONTACT_EMAIL,
    emailHint: EMAIL_COPY_HINT,
    creditsTitle: CREDITS_TITLE,
    creditsLines: CREDITS_LINES.slice()
  };
}

/** @deprecated 保留兼容；实际由主界面自绘弹窗展示 */
function maybeShowWhatsNew(opts) {
  if (opts && opts.skip) return false;
  return shouldShowWhatsNew();
}

function buildUpdateContent(version) {
  const payload = getWhatsNewPayload();
  const ver = version || APP_VERSION;
  const lines = UPDATE_NOTES[ver] || payload.notes;
  const body = lines.map((t, i) => `${i + 1}. ${t}`).join('\n');
  return `${body}\n\n${UPDATE_FOOTER}`;
}

module.exports = {
  APP_VERSION,
  CONTACT_EMAIL,
  EMAIL_COPY_HINT,
  CREDITS_TITLE,
  CREDITS_LINES,
  UPDATE_FOOTER,
  UPDATE_NOTES,
  buildUpdateContent,
  getWhatsNewPayload,
  shouldShowWhatsNew,
  maybeShowWhatsNew,
  markVersionSeen,
  getSeenVersion
};
