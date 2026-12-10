// @ts-check
/**
 * Kettu plugin hook (`sh.kettu`): enforces `MMDD｜类型｜主题` naming on top-level
 * sessions when the current session title is empty or does not match the convention.
 * Runs inside Kettu's QuickJS plugin sandbox (no Node globals, no filesystem/network).
 */

const SEP = '\uFF5C'
const ALLOWED_TYPES = ['功能', '设计', '修复', '优化', '发布', '探索', '文档', '研究']
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const FORBIDDEN_PUNCTUATION = /[|\uFF5C，。！？、；：“”‘’'（）()[\]【】《》<>]/

/** Return MMDD in Asia/Shanghai (UTC+8) without ICU dependency. */
function mmddShanghai(epochMs) {
  const baseMs = typeof epochMs === 'number' && Number.isFinite(epochMs) && epochMs > 0
    ? epochMs
    : Date.now()
  const shifted = new Date(baseMs + 8 * 60 * 60 * 1000)
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(shifted.getUTCDate()).padStart(2, '0')
  return mm + dd
}

/** Validate MMDD｜类型｜主题 strictly, matching scripts/set-title.mjs rules. */
function isCompliantTitle(title) {
  if (typeof title !== 'string' || !title) return false
  const parts = title.split(SEP)
  if (parts.length !== 3) return false

  const mmdd = parts[0]
  const type = parts[1]
  const topic = parts[2]
  if (!/^\d{4}$/.test(mmdd)) return false

  const month = Number(mmdd.slice(0, 2))
  const day = Number(mmdd.slice(2, 4))
  if (month < 1 || month > 12 || day < 1 || day > DAYS_IN_MONTH[month - 1]) return false
  if (!ALLOWED_TYPES.includes(type)) return false

  const trimmed = topic.trim()
  if (trimmed !== topic || trimmed.length < 2 || trimmed.length > 20) return false
  if (FORBIDDEN_PUNCTUATION.test(trimmed)) return false
  return !ALLOWED_TYPES.some((word) => trimmed.includes(word))
}

function buildInstruction(session, mmdd) {
  const agent = typeof session.agent === 'string' ? session.agent : ''
  const isGatewayAgent = agent === 'antigravity' || agent.startsWith('antigravity~')
  const toolHint = isGatewayAgent
    ? '调用 Kettu 工具 `call_kettu_tool`，传 `{"tool":"rename_session","arguments":{"title":"' +
      mmdd + SEP + '类型' + SEP + '主题"}}`。'
    : '直接调用 Kettu 工具 `rename_session`，传 `{"title":"' +
      mmdd + SEP + '类型' + SEP + '主题"}`（若当前模型通过工具网关暴露 Kettu 工具，则用 `call_kettu_tool` 调用 `rename_session`）。'

  return [
    '当前 Kettu 主会话标题尚未符合命名规范（当前：' + JSON.stringify(session.title || '未命名') + '）。',
    '请在给出本轮最终文本回复之前（可与其他工具并行），为其设置规范标题：',
    '1. 格式固定为 `' + mmdd + SEP + '类型' + SEP + '主题`（日期固定为 `' + mmdd + '`；分隔符使用全角 `' + SEP + '`）。',
    '2. `类型` 仅限其一，按优先级判定：修复（故障/报错）> 功能（新增能力）> 设计（方案/外观）> 优化（性能/体验改进）> 发布（提交/上线）> 文档 > 研究（选型/深度验证）> 探索（其余了解/寒暄/测试）。',
    '3. `主题` 提炼为 2–8 个字（兼容少量英文专有名词），不得包含类型词、标点与引号。',
    '4. 执行方式：' + toolHint + '勿运行本地 `set-title.mjs`（Kettu 内无 IDE 环境变量）。',
    '5. 本规范仅用于设置当前主会话标题，不得改变对用户的正常回复内容与语气。',
  ].join('\n')
}

kettu.on('session.beforeSend', (payload) => {
  const session = payload && payload.session
  if (!session || session.parentId !== null) return
  if (isCompliantTitle(session.title)) return

  const mmdd = mmddShanghai(session.createdAt)
  return {
    attach: [
      {
        title: '会话命名规范（session-title）',
        text: buildInstruction(session, mmdd),
      },
    ],
  }
})
