import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { getLanguage, formatMessage } from './languages'
import { 
  startToiletBreak, 
  endToiletBreak, 
  getEmployeeDailyDetails,
  getGroupRealTimeStatus,
  generateShiftSchedule,
  checkTimeoutAlerts,
  getCurrentShift,
  isInMealWindow
} from './nightshift'
import { handleAdminCommands } from './admin-commands'
import { 
  requestLeave,
  returnToWork,
  getCurrentLeavingCount,
  getLiveLeaveStatus
} from './leave-system'
import {
  submitLeaveRequest,
  getPendingLeaveRequests,
  approveLeaveRequest,
  rejectLeaveRequest,
  createLeaveRequestTable
} from './leave-request'
import {
  generateRealtimeStatusReport,
  generateDailyAttendanceReport,
  generateEmployeeStatsReport
} from './report-generator'

// 定义环境绑定类型
type Bindings = {
  DB: D1Database
  BOT_TOKEN: string
  WEBHOOK_SECRET: string
}

// 定义Telegram消息类型
interface TelegramUpdate {
  message?: {
    message_id: number
    from: {
      id: number
      username?: string
      first_name: string
      last_name?: string
      language_code?: string
    }
    chat: {
      id: number
      type: string
      title?: string
    }
    text?: string
    date: number
  }
  my_chat_member?: {
    chat: {
      id: number
      type: string
      title?: string
    }
    from: {
      id: number
      username?: string
      first_name: string
    }
    date: number
    old_chat_member: any
    new_chat_member: any
  }
}

const app = new Hono<{ Bindings: Bindings }>()

// 启用CORS
app.use('/api/*', cors())

// 管理面板和使用指南页面直接返回HTML
app.get('/admin', async (c) => {
  const adminHtml = `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>夜班考勤管理后台</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <link href="https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.4.0/css/all.min.css" rel="stylesheet">
    <script src="https://cdn.jsdelivr.net/npm/axios@1.6.0/dist/axios.min.js"></script>
</head>
<body class="bg-gray-100 min-h-screen">
    <div class="container mx-auto px-4 py-8">
        <div class="bg-white rounded-lg shadow-md p-6 mb-6">
            <div class="text-center">
                <h1 class="text-3xl font-bold text-gray-800 mb-2">
                    <i class="fas fa-moon mr-2 text-blue-500"></i>
                    夜班考勤管理系统
                </h1>
                <p class="text-gray-600">实时监控·数据统计·报表导出</p>
                <div class="mt-4">
                    <span class="bg-green-100 text-green-800 px-4 py-2 rounded-full">
                        <i class="fas fa-heartbeat mr-2"></i>系统运行正常
                    </span>
                </div>
            </div>
        </div>
        
        <div class="grid md:grid-cols-3 gap-6 mb-6">
            <div class="bg-white rounded-lg shadow-md p-6">
                <h2 class="text-xl font-semibold text-gray-800 mb-4">
                    <i class="fas fa-clock mr-2 text-purple-500"></i>班次信息
                </h2>
                <div class="space-y-3">
                    <div class="border-l-4 border-blue-500 pl-3">
                        <div class="font-semibold text-blue-700">上半场</div>
                        <div class="text-sm text-gray-600">20:00 - 03:30 (次日)</div>
                    </div>
                    <div class="border-l-4 border-green-500 pl-3">
                        <div class="font-semibold text-green-700">下半场</div>
                        <div class="text-sm text-gray-600">05:45 - 09:00</div>
                    </div>
                    <div class="border-l-4 border-orange-500 pl-3">
                        <div class="font-semibold text-orange-700">休息时间</div>
                        <div class="text-sm text-gray-600">03:30 - 05:45</div>
                    </div>
                    <div class="border-l-4 border-yellow-500 pl-3">
                        <div class="font-semibold text-yellow-700">用餐窗口</div>
                        <div class="text-sm text-gray-600">22:30 - 22:50</div>
                    </div>
                </div>
            </div>
            
            <div class="bg-white rounded-lg shadow-md p-6">
                <h2 class="text-xl font-semibold text-gray-800 mb-4">
                    <i class="fas fa-cog mr-2 text-orange-500"></i>系统配置
                </h2>
                <div class="space-y-3">
                    <button onclick="initData()" class="w-full bg-green-500 text-white py-2 px-4 rounded hover:bg-green-600">
                        <i class="fas fa-database mr-2"></i>初始化数据
                    </button>
                    <button onclick="exportData()" class="w-full bg-blue-500 text-white py-2 px-4 rounded hover:bg-blue-600">
                        <i class="fas fa-download mr-2"></i>导出报表
                    </button>
                    <div class="text-sm text-gray-600 mt-2">
                        <strong>Webhook URL:</strong><br>
                        <code class="bg-gray-100 px-2 py-1 rounded text-xs">${c.req.url.replace(/\/admin.*/, '')}/api/webhook</code>
                    </div>
                </div>
            </div>
            
            <div class="bg-white rounded-lg shadow-md p-6">
                <h2 class="text-xl font-semibold text-gray-800 mb-4">
                    <i class="fas fa-info mr-2 text-blue-500"></i>使用说明
                </h2>
                <div class="space-y-2 text-sm">
                    <div><strong>员工打卡：</strong>上班、下班、上厕所、去吃饭、回</div>
                    <div><strong>管理员命令：</strong></div>
                    <div class="ml-2">• 查看 @用户名</div>
                    <div class="ml-2">• 全组状态</div>
                    <div class="ml-2">• 分配 用户名 上半场</div>
                    <div class="mt-3">
                        <a href="/guide" class="text-blue-600 hover:underline">查看详细使用指南</a>
                    </div>
                </div>
            </div>
        </div>
        
        <div class="bg-white rounded-lg shadow-md p-6">
            <h2 class="text-xl font-semibold text-gray-800 mb-4">
                <i class="fas fa-chart-bar mr-2 text-green-500"></i>系统状态
            </h2>
            <div id="status-info" class="text-gray-600">
                正在加载系统信息...
            </div>
        </div>
    </div>
    
    <script>
        async function initData() {
            try {
                const response = await axios.post('/api/initialize-data');
                if (response.data.success) {
                    alert('✅ 数据初始化成功！\\n\\n' + 
                          '活动类型: ' + response.data.initialized.activities + '个\\n' +
                          '班次设置: ' + response.data.initialized.shifts + '个\\n' +
                          '时间窗口: ' + response.data.initialized.time_windows + '个');
                } else {
                    alert('❌ 初始化失败: ' + response.data.error);
                }
            } catch (error) {
                alert('❌ 初始化失败: ' + error.message);
            }
        }
        
        function exportData() {
            const today = new Date().toISOString().split('T')[0];
            const url = '/api/reports/csv?chatId=-1001234567890&startDate=' + today + '&endDate=' + today;
            window.open(url, '_blank');
        }
        
        // 加载系统状态
        document.addEventListener('DOMContentLoaded', async function() {
            try {
                const response = await axios.get('/api/health');
                document.getElementById('status-info').innerHTML = 
                    '<div class="grid md:grid-cols-3 gap-4">' +
                    '<div><strong>服务状态:</strong> <span class="text-green-600">✅ ' + response.data.status + '</span></div>' +
                    '<div><strong>服务名称:</strong> ' + response.data.service + '</div>' +
                    '<div><strong>更新时间:</strong> ' + new Date(response.data.timestamp).toLocaleString('zh-CN') + '</div>' +
                    '</div>';
            } catch (error) {
                document.getElementById('status-info').innerHTML = 
                    '<div class="text-red-600">❌ 无法获取系统状态</div>';
            }
        });
    </script>
</body>
</html>
  `
  return c.html(adminHtml)
})

app.get('/guide', async (c) => {
  const guideHtml = `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>夜班考勤系统使用指南</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <link href="https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.4.0/css/all.min.css" rel="stylesheet">
</head>
<body class="bg-gray-50">
    <div class="container mx-auto px-4 py-8 max-w-4xl">
        <div class="bg-white rounded-lg shadow-md p-8">
            <h1 class="text-3xl font-bold text-center mb-8 text-gray-800">
                <i class="fas fa-moon mr-2 text-blue-500"></i>
                夜班考勤系统使用指南
            </h1>

            <div class="mb-8">
                <h2 class="text-2xl font-semibold mb-4 text-gray-700 border-b-2 border-blue-500 pb-2">
                    🚀 Telegram机器人设置
                </h2>
                <div class="bg-blue-50 rounded-lg p-4 mb-4">
                    <div class="grid md:grid-cols-2 gap-4 text-sm">
                        <div>
                            <strong>Webhook URL：</strong>
                            <code class="bg-white px-2 py-1 rounded">${c.req.url.replace(/\/guide.*/, '')}/api/webhook</code>
                        </div>
                        <div>
                            <strong>系统状态：</strong>
                            <span class="text-green-600">✅ 运行正常</span>
                        </div>
                    </div>
                </div>
                <div class="space-y-4">
                    <div class="border-l-4 border-green-500 pl-4">
                        <h3 class="font-semibold text-lg">1. 创建机器人</h3>
                        <p class="text-gray-700">在@BotFather中创建机器人并获取Token</p>
                    </div>
                    <div class="border-l-4 border-blue-500 pl-4">
                        <h3 class="font-semibold text-lg">2. 设置Webhook</h3>
                        <p class="text-gray-700">使用上方的Webhook URL配置机器人</p>
                    </div>
                    <div class="border-l-4 border-purple-500 pl-4">
                        <h3 class="font-semibold text-lg">3. 加入群组</h3>
                        <p class="text-gray-700">邀请机器人加入群组并设为管理员</p>
                    </div>
                </div>
            </div>

            <div class="mb-8">
                <h2 class="text-2xl font-semibold mb-4 text-gray-700 border-b-2 border-orange-500 pb-2">
                    💬 打卡命令大全
                </h2>
                <div class="grid md:grid-cols-2 gap-6">
                    <div>
                        <h3 class="font-semibold text-lg mb-3 text-blue-700">基础打卡</h3>
                        <div class="space-y-2 text-sm">
                            <div class="bg-gray-50 p-2 rounded">
                                <code class="font-mono">上班</code> - 开始工作
                            </div>
                            <div class="bg-gray-50 p-2 rounded">
                                <code class="font-mono">下班</code> - 结束工作
                            </div>
                            <div class="bg-gray-50 p-2 rounded">
                                <code class="font-mono">查询</code> - 查看记录
                            </div>
                        </div>
                    </div>
                    
                    <div>
                        <h3 class="font-semibold text-lg mb-3 text-purple-700">活动打卡</h3>
                        <div class="space-y-2 text-sm">
                            <div class="bg-gray-50 p-2 rounded">
                                <code class="font-mono">去吃饭</code> - 用餐 (22:30-22:50)
                            </div>
                            <div class="bg-gray-50 p-2 rounded">
                                <code class="font-mono">上厕所</code> - 厕所 (限3次/日)
                            </div>
                            <div class="bg-gray-50 p-2 rounded">
                                <code class="font-mono">回</code> - 结束活动
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <div class="mb-8">
                <h2 class="text-2xl font-semibold mb-4 text-gray-700 border-b-2 border-red-500 pb-2">
                    👨‍💼 管理员命令
                </h2>
                <div class="bg-red-50 rounded-lg p-4">
                    <div class="space-y-3">
                        <div>
                            <code class="bg-white px-2 py-1 rounded font-mono">查看 @用户名</code>
                            <span class="ml-3 text-gray-700">查看员工当日详情</span>
                        </div>
                        <div>
                            <code class="bg-white px-2 py-1 rounded font-mono">全组状态</code>
                            <span class="ml-3 text-gray-700">查看所有员工实时状态</span>
                        </div>
                        <div>
                            <code class="bg-white px-2 py-1 rounded font-mono">分配 用户名 上半场</code>
                            <span class="ml-3 text-gray-700">分配员工班次</span>
                        </div>
                    </div>
                </div>
            </div>

            <div class="mb-8">
                <h2 class="text-2xl font-semibold mb-4 text-gray-700 border-b-2 border-indigo-500 pb-2">
                    🌙 夜班制度
                </h2>
                <div class="grid md:grid-cols-2 gap-6">
                    <div class="space-y-4">
                        <div class="border border-blue-300 rounded-lg p-4 bg-blue-50">
                            <h3 class="font-semibold text-blue-800">上半场</h3>
                            <p class="text-blue-700">20:00 - 03:30 (次日)</p>
                        </div>
                        <div class="border border-green-300 rounded-lg p-4 bg-green-50">
                            <h3 class="font-semibold text-green-800">下半场</h3>
                            <p class="text-green-700">05:45 - 09:00</p>
                        </div>
                    </div>
                    <div class="space-y-4">
                        <div class="border border-orange-300 rounded-lg p-4 bg-orange-50">
                            <h3 class="font-semibold text-orange-800">休息时间</h3>
                            <p class="text-orange-700">03:30 - 05:45</p>
                        </div>
                        <div class="border border-yellow-300 rounded-lg p-4 bg-yellow-50">
                            <h3 class="font-semibold text-yellow-800">用餐窗口</h3>
                            <p class="text-yellow-700">22:30 - 22:50</p>
                        </div>
                    </div>
                </div>
            </div>

            <div class="mb-8">
                <h2 class="text-2xl font-semibold mb-4 text-gray-700 border-b-2 border-yellow-500 pb-2">
                    🚽 厕所限制规定
                </h2>
                <div class="bg-yellow-50 rounded-lg p-4 border border-yellow-200">
                    <div class="grid md:grid-cols-3 gap-4 text-center">
                        <div>
                            <i class="fas fa-hashtag text-2xl text-yellow-600 mb-2 block"></i>
                            <div class="font-semibold">每日限制</div>
                            <div class="text-yellow-800">最多3次</div>
                        </div>
                        <div>
                            <i class="fas fa-clock text-2xl text-yellow-600 mb-2 block"></i>
                            <div class="font-semibold">单次时长</div>
                            <div class="text-yellow-800">建议≤15分钟</div>
                        </div>
                        <div>
                            <i class="fas fa-bell text-2xl text-yellow-600 mb-2 block"></i>
                            <div class="font-semibold">超时提醒</div>
                            <div class="text-yellow-800">自动警告</div>
                        </div>
                    </div>
                </div>
            </div>

            <div class="text-center bg-blue-50 rounded-lg p-6">
                <h2 class="text-xl font-semibold mb-2 text-blue-800">
                    <i class="fas fa-headset mr-2"></i>系统管理
                </h2>
                <p class="text-blue-700 mb-4">夜班考勤系统 v2.1 - 专业版</p>
                <div class="flex justify-center space-x-4 text-sm">
                    <a href="/admin" class="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600">
                        <i class="fas fa-cog mr-2"></i>管理后台
                    </a>
                    <a href="/api/health" class="bg-green-500 text-white px-4 py-2 rounded hover:bg-green-600" target="_blank">
                        <i class="fas fa-heartbeat mr-2"></i>系统状态
                    </a>
                </div>
            </div>
        </div>
    </div>
</body>
</html>
  `
  return c.html(guideHtml)
})

// Webhook GET请求处理（用于测试）
app.get('/api/webhook', (c) => {
  return c.json({
    status: 'ready',
    message: 'Telegram Webhook endpoint is ready',
    timestamp: new Date().toISOString()
  })
})

// Telegram Webhook处理
app.post('/api/webhook', async (c) => {
  try {
    const update: TelegramUpdate = await c.req.json()
    const { env } = c

    // 处理群组成员变更（机器人被添加到群组）
    if (update.my_chat_member) {
      await handleChatMemberUpdate(env.DB, update.my_chat_member)
      return c.json({ status: 'ok' })
    }

    if (!update.message) {
      return c.json({ status: 'ok' })
    }

    const message = update.message
    const userId = message.from.id.toString()
    const username = message.from.username || ''
    const fullName = `${message.from.first_name}${message.from.last_name ? ' ' + message.from.last_name : ''}`
    const chatId = message.chat.id.toString()
    const chatType = message.chat.type
    const text = message.text || ''
    const userLang = message.from.language_code || 'zh'

    console.log(`收到消息: ${text} from ${fullName} (${userId}) in ${chatType}`)

    // 私聊处理
    if (chatType === 'private') {
      const responseText = await handlePrivateMessage(env.DB, env.BOT_TOKEN, userId, username, fullName, text, userLang)
      if (responseText) {
        await sendTelegramMessage(env.BOT_TOKEN, parseInt(chatId), responseText)
      }
      return c.json({ status: 'ok' })
    }

    // 群组处理
    if (chatType === 'group' || chatType === 'supergroup') {
      const responseText = await handleGroupMessage(env.DB, env.BOT_TOKEN, chatId, message.chat.title || '', userId, username, fullName, text, userLang)
      if (responseText) {
        await sendTelegramMessage(env.BOT_TOKEN, parseInt(chatId), responseText)
      }
    }
    
    return c.json({ status: 'ok' })
  } catch (error) {
    console.error('Webhook处理错误:', error)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// 处理群组成员变更
async function handleChatMemberUpdate(db: D1Database, memberUpdate: any): Promise<void> {
  const chatId = memberUpdate.chat.id.toString()
  const chatTitle = memberUpdate.chat.title || '未命名群组'
  
  // 初始化群组设置
  await db
    .prepare(`INSERT OR IGNORE INTO group_settings (chat_id, chat_title) VALUES (?, ?)`)
    .bind(chatId, chatTitle)
    .run()
}

// 处理私聊消息
async function handlePrivateMessage(
  db: D1Database, 
  botToken: string,
  userId: string, 
  username: string, 
  fullName: string, 
  text: string, 
  userLang: string
): Promise<string> {
  const lang = getLanguage(userLang.startsWith('zh') ? 'zh' : userLang)
  
  if (text === '/start') {
    const currentShift = await getCurrentShift()
    const shiftInfo = currentShift ? `\n🕐 当前班次：${currentShift.name} (${currentShift.start_time}-${currentShift.end_time})` : ''
    
    return `🌙 *夜班考勤管理系统*

👋 欢迎 ${fullName}！${shiftInfo}

⚡ *快捷打卡* - 直接发送文字：
🏢 \`上班\` - 开始工作
🏠 \`下班\` - 结束工作  
🍽️ \`去吃饭\` - 吃饭打卡 (22:30-22:50)
💺 \`回\` - 回到工作
🚽 \`上厕所\` - 厕所打卡 (限3次/日)
😴 \`休息\` - 休息打卡 (03:30-05:45)

📊 *查询统计*：
• \`状态\` - 今日个人状态
• \`班次\` - 当前班次信息
• \`帮助\` - 使用说明

👑 *管理功能* (管理员)：
• \`查看 用户名\` - 员工详情
• \`群组状态\` - 实时状态
• \`导出数据\` - 统计报表

💡 发送 \`键盘\` 获取快捷按钮界面`
  }
  
  if (text === '/manual_zh') {
    return getManualText('zh')
  }
  
  if (text === '/manual_en') {
    return getManualText('en')
  }
  
  if (text === '/manual_vi') {
    return getManualText('vi')
  }
  
  if (lang.commands.help.some(cmd => text.toLowerCase().includes(cmd.toLowerCase()))) {
    return lang.help.title + '\n\n' + lang.help.basic_commands + '\n\n' + lang.help.punch_methods + '\n\n' + lang.help.examples
  }
  
  return '请在群组中使用机器人进行打卡。私聊仅用于获取帮助信息。\n\n发送 /manual_zh 查看中文使用手册'
}

// 处理群组消息
async function handleGroupMessage(
  db: D1Database,
  botToken: string, 
  chatId: string,
  chatTitle: string,
  userId: string,
  username: string, 
  fullName: string,
  text: string,
  userLang: string
): Promise<string> {
  // 确保群组设置存在
  await initializeGroupIfNeeded(db, chatId, chatTitle)
  
  // 确保用户在群组成员中
  await ensureGroupMember(db, chatId, userId, username, fullName, userLang)
  
  // 获取用户语言偏好
  const member = await db
    .prepare('SELECT language_code FROM group_members WHERE chat_id = ? AND user_id = ?')
    .bind(chatId, userId)
    .first()
  
  const langCode = member?.language_code || (userLang.startsWith('zh') ? 'zh' : userLang)
  const lang = getLanguage(langCode)
  
  // 处理语言切换命令
  if (text === '!en') {
    await db
      .prepare('UPDATE group_members SET language_code = ? WHERE chat_id = ? AND user_id = ?')
      .bind('en', chatId, userId)
      .run()
    return '✅ Language switched to English'
  }
  
  if (text === '!vi') {
    await db
      .prepare('UPDATE group_members SET language_code = ? WHERE chat_id = ? AND user_id = ?')
      .bind('vi', chatId, userId)
      .run()
    return '✅ Đã chuyển sang tiếng Việt'
  }
  
  // 检查管理员权限
  const isAdmin = await isGroupAdmin(db, botToken, chatId, userId)
  
  // 处理夜班管理员命令
  if (isAdmin) {
    const adminResponse = await handleAdminCommands(db, chatId, text, lang)
    if (adminResponse) {
      return adminResponse
    }
  }
  
  // 处理管理员设置命令
  if (isAdmin && text.startsWith('设置')) {
    return await handleAdminSettings(db, chatId, text, lang)
  }
  
  if (isAdmin && text.startsWith('!limit')) {
    return await handleActivityLimitSetting(db, chatId, text, lang)
  }
  
  if (isAdmin && text.startsWith('!time')) {
    return await handleActivityTimeSetting(db, chatId, text, lang)
  }
  
  if (text === '键盘' && isAdmin) {
    await sendKeyboard(botToken, chatId, langCode)
    return ''
  }
  
  // 处理打卡命令
  return await handleAttendanceCommand(db, chatId, userId, text, lang)
}

// 初始化群组设置
async function initializeGroupIfNeeded(db: D1Database, chatId: string, chatTitle: string): Promise<void> {
  const existing = await db
    .prepare('SELECT id FROM group_settings WHERE chat_id = ?')
    .bind(chatId)
    .first()
  
  if (!existing) {
    await db
      .prepare(`INSERT INTO group_settings (chat_id, chat_title) VALUES (?, ?)`)
      .bind(chatId, chatTitle)
      .run()
  }
}

// 确保群组成员存在
async function ensureGroupMember(db: D1Database, chatId: string, userId: string, username: string, fullName: string, userLang: string): Promise<void> {
  const existing = await db
    .prepare('SELECT id FROM group_members WHERE chat_id = ? AND user_id = ?')
    .bind(chatId, userId)
    .first()
  
  if (!existing) {
    await db
      .prepare(`INSERT INTO group_members (chat_id, user_id, username, first_name, language_code) VALUES (?, ?, ?, ?, ?)`)
      .bind(chatId, userId, username, fullName, userLang.startsWith('zh') ? 'zh' : userLang)
      .run()
  } else {
    // 更新最后活跃时间
    await db
      .prepare('UPDATE group_members SET last_seen = CURRENT_TIMESTAMP WHERE chat_id = ? AND user_id = ?')
      .bind(chatId, userId)
      .run()
  }
}

// 检查是否为群组管理员
async function isGroupAdmin(db: D1Database, botToken: string, chatId: string, userId: string): Promise<boolean> {
  try {
    // 检查数据库中的管理员设置
    const member = await db
      .prepare('SELECT is_admin FROM group_members WHERE chat_id = ? AND user_id = ?')
      .bind(chatId, userId)
      .first()
    
    if (member?.is_admin) return true
    
    // 通过Telegram API检查
    const response = await fetch(`https://api.telegram.org/bot${botToken}/getChatMember?chat_id=${chatId}&user_id=${userId}`)
    const data = await response.json()
    
    if (data.ok) {
      const status = data.result.status
      const isAdmin = status === 'administrator' || status === 'creator'
      
      // 更新数据库
      if (isAdmin) {
        await db
          .prepare('UPDATE group_members SET is_admin = TRUE WHERE chat_id = ? AND user_id = ?')
          .bind(chatId, userId)
          .run()
      }
      
      return isAdmin
    }
    
    return false
  } catch (error) {
    console.error('检查管理员权限错误:', error)
    return false
  }
}

// 处理打卡命令
async function handleAttendanceCommand(db: D1Database, chatId: string, userId: string, text: string, lang: any): Promise<string> {
  const lowText = text.toLowerCase()
  
  // 上班打卡
  if (lang.commands.start_work.some((cmd: string) => lowText.includes(cmd.toLowerCase()))) {
    return await handleWorkStart(db, chatId, userId, lang)
  }
  
  // 下班打卡
  if (lang.commands.end_work.some((cmd: string) => lowText.includes(cmd.toLowerCase()))) {
    return await handleWorkEnd(db, chatId, userId, lang)
  }
  
  // 吃饭
  if (lang.commands.eat.some((cmd: string) => lowText.includes(cmd.toLowerCase()))) {
    return await handleActivityStart(db, chatId, userId, 'eat', lang)
  }
  
  // 厕所 - 使用新的离开工位系统
  if (lang.commands.wc.some((cmd: string) => lowText.includes(cmd.toLowerCase()))) {
    return await requestLeave(db, chatId, userId, 'toilet', lang)
  }
  
  // 抽烟 - 使用新的离开工位系统
  if (lang.commands.smoke.some((cmd: string) => lowText.includes(cmd.toLowerCase()))) {
    return await requestLeave(db, chatId, userId, 'smoke', lang)
  }
  
  // 其他
  if (lang.commands.other.some((cmd: string) => lowText.includes(cmd.toLowerCase()))) {
    return await handleActivityStart(db, chatId, userId, 'other', lang)
  }
  
  // 回座 - 使用新的返回工位系统
  if (lang.commands.back.some((cmd: string) => lowText.includes(cmd.toLowerCase()))) {
    // 检查用户当前状态
    const currentStatus = await db
      .prepare('SELECT * FROM real_time_status WHERE chat_id = ? AND user_id = ?')
      .bind(chatId, userId)
      .first() as any
    
    // 如果是离开工位状态，使用新的返回系统
    if (currentStatus && ['toilet', 'smoke', 'other'].includes(currentStatus.current_status)) {
      return await returnToWork(db, chatId, userId, lang)
    }
    
    // 否则使用原有的回座逻辑
    return await handleBackToWork(db, chatId, userId, lang)
  }
  
  // 查询
  if (lang.commands.query.some((cmd: string) => lowText.includes(cmd.toLowerCase()))) {
    return await handleQueryRecords(db, chatId, userId, lang)
  }
  
  // 休息
  if (lang.commands.rest && lang.commands.rest.some((cmd: string) => lowText.includes(cmd.toLowerCase()))) {
    return await handleActivityStart(db, chatId, userId, 'rest', lang)
  }
  
  // 班次信息
  if (lang.commands.shift_info && lang.commands.shift_info.some((cmd: string) => lowText.includes(cmd.toLowerCase()))) {
    return generateShiftSchedule()
  }
  
  // 帮助
  if (lang.commands.help.some((cmd: string) => lowText.includes(cmd.toLowerCase()))) {
    return lang.help.title + '\n\n' + lang.help.basic_commands
  }
  
  // 键盘
  if (text === '键盘' || text === '/keyboard' || lowText.includes('keyboard')) {
    return await generateKeyboardInterface(db, chatId, userId, lang)
  }
  
  // 状态查询
  if (text === '状态' || text === '/status' || lowText.includes('状态')) {
    return await getEmployeeDailyDetails(db, chatId, userId, new Date().toISOString().split('T')[0])
  }
  
  // 管理员功能
  if (text === '后台' || text === '/admin' || text === '管理' || text === '管理员') {
    const isAdmin = await checkAdminPermission(db, chatId, userId)
    if (!isAdmin) {
      return '❌ 您没有管理员权限'
    }
    return `👑 *管理员后台*

📊 *实时数据*：
• \`实时状态\` - 查看所有员工实时状态
• \`离开状态\` - 查看当前离开工位情况
• \`查看 用户名\` - 查看指定员工详细信息

📈 *报表生成*：
• \`考勤表\` - 生成每日考勤报表
• \`考勤表 日期\` - 生成指定日期报表
• \`统计 用户名\` - 生成员工个人统计

📝 *请假管理*：
• \`审批\` - 查看待审批请假申请
• \`批准 申请号\` - 批准请假申请
• \`拒绝 申请号 原因\` - 拒绝请假申请

⚙️ *系统设置*：
• \`设置工作时间 开始时间 结束时间\`
• \`设置限制 活动 次数 时长\`

💡 使用示例：
\`查看 张三\` - 查看张三今日数据
\`考勤表 2024-09-20\` - 指定日期报表
\`批准 123\` - 批准申请单#123`
  }
  
  // 实时状态 (管理员)
  if (text === '实时状态' || text === '/live_status') {
    const isAdmin = await checkAdminPermission(db, chatId, userId)
    if (!isAdmin) {
      return '❌ 您没有管理员权限'
    }
    return await generateRealtimeStatusReport(db, chatId)
  }
  
  // 离开状态 (管理员)
  if (text === '离开状态' || text === '/leave_status') {
    const isAdmin = await checkAdminPermission(db, chatId, userId)
    if (!isAdmin) {
      return '❌ 您没有管理员权限'
    }
    return await getLiveLeaveStatus(db, chatId)
  }
  
  // 考勤表 (管理员)
  if (text.startsWith('考勤表') || text.startsWith('/attendance_sheet')) {
    const isAdmin = await checkAdminPermission(db, chatId, userId)
    if (!isAdmin) {
      return '❌ 您没有管理员权限'
    }
    const parts = text.split(' ')
    const targetDate = parts.length > 1 ? parts[1] : undefined
    return await generateDailyAttendanceReport(db, chatId, targetDate)
  }
  
  // 员工统计 (管理员)  
  if (text.startsWith('统计 ') || text.startsWith('/statistics ')) {
    const isAdmin = await checkAdminPermission(db, chatId, userId)
    if (!isAdmin) {
      return '❌ 您没有管理员权限'
    }
    const parts = text.split(' ')
    if (parts.length < 2) {
      return '❌ 请指定用户名，格式：统计 用户名'
    }
    const targetUser = parts[1]
    // 查找用户ID
    const user = await db
      .prepare('SELECT user_id FROM group_members WHERE chat_id = ? AND first_name = ?')
      .bind(chatId, targetUser)
      .first()
    
    if (!user) {
      return `❌ 未找到用户 "${targetUser}"`
    }
    
    const endDate = new Date().toISOString().split('T')[0]
    const startDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0] // 30天前
    
    return await generateEmployeeStatsReport(db, chatId, user.user_id as string, startDate, endDate)
  }
  
  // 离开工位
  if (text === '离开' || text === '/leave' || text === '离开工位') {
    return await requestLeave(db, chatId, userId, 'other', lang)
  }
  
  // 事假申请
  if (text.startsWith('事假') || text.startsWith('/personal_leave')) {
    const parts = text.split(' ')
    if (parts.length < 3) {
      return `📝 *事假申请格式*

💡 使用方法：
\`事假 日期 原因\` - 半天事假
\`事假 开始日期 结束日期 原因\` - 多天事假

📅 示例：
• \`事假 2024-09-21 家庭事务\`
• \`事假 2024-09-21 2024-09-22 办理证件\`

💡 申请后等待管理员审批`
    }
    
    if (parts.length === 3) {
      // 半天事假
      const date = parts[1]
      const reason = parts[2]
      return await submitLeaveRequest(db, chatId, userId, 'personal', 'half_first', date, reason)
    } else if (parts.length === 4) {
      // 多天事假
      const startDate = parts[1] 
      const endDate = parts[2]
      const reason = parts[3]
      return await submitLeaveRequest(db, chatId, userId, 'personal', 'multiple_days', startDate, reason, endDate)
    }
  }
  
  // 病假申请
  if (text.startsWith('病假') || text.startsWith('/sick_leave')) {
    const parts = text.split(' ')
    if (parts.length < 3) {
      return `🏥 *病假申请格式*

💡 使用方法：
\`病假 日期 原因\` - 半天病假
\`病假 开始日期 结束日期 原因\` - 多天病假

📅 示例：
• \`病假 2024-09-21 感冒发烧\`
• \`病假 2024-09-21 2024-09-23 住院治疗\`

💡 申请后等待管理员审批`
    }
    
    if (parts.length === 3) {
      const date = parts[1]
      const reason = parts[2]
      return await submitLeaveRequest(db, chatId, userId, 'sick', 'half_first', date, reason)
    } else if (parts.length === 4) {
      const startDate = parts[1]
      const endDate = parts[2] 
      const reason = parts[3]
      return await submitLeaveRequest(db, chatId, userId, 'sick', 'multiple_days', startDate, reason, endDate)
    }
  }
  
  // 请假审批 (管理员)
  if (text === '审批' || text === '/approve') {
    const isAdmin = await checkAdminPermission(db, chatId, userId)
    if (!isAdmin) {
      return '❌ 您没有管理员权限'
    }
    return await getPendingLeaveRequests(db, chatId)
  }
  
  // 批准请假 (管理员)
  if (text.startsWith('批准 ') || text.startsWith('/approve_')) {
    const isAdmin = await checkAdminPermission(db, chatId, userId)
    if (!isAdmin) {
      return '❌ 您没有管理员权限'
    }
    
    const requestId = text.startsWith('/approve_') 
      ? parseInt(text.replace('/approve_', ''))
      : parseInt(text.split(' ')[1])
      
    if (isNaN(requestId)) {
      return '❌ 请提供有效的申请单号，格式：批准 123'
    }
    
    return await approveLeaveRequest(db, chatId, userId, requestId)
  }
  
  // 拒绝请假 (管理员)
  if (text.startsWith('拒绝 ') || text.startsWith('/reject_')) {
    const isAdmin = await checkAdminPermission(db, chatId, userId)
    if (!isAdmin) {
      return '❌ 您没有管理员权限'
    }
    
    let requestId: number
    let rejectReason: string
    
    if (text.startsWith('/reject_')) {
      const parts = text.split(' ')
      requestId = parseInt(parts[0].replace('/reject_', ''))
      rejectReason = parts.slice(1).join(' ') || '未提供原因'
    } else {
      const parts = text.split(' ')
      if (parts.length < 3) {
        return '❌ 请提供申请单号和拒绝原因，格式：拒绝 123 原因说明'
      }
      requestId = parseInt(parts[1])
      rejectReason = parts.slice(2).join(' ')
    }
    
    if (isNaN(requestId)) {
      return '❌ 请提供有效的申请单号'
    }
    
    return await rejectLeaveRequest(db, chatId, userId, requestId, rejectReason)
  }
  
  return ''
}

// 生成键盘界面
async function generateKeyboardInterface(db: D1Database, chatId: string, userId: string, lang: any): Promise<string> {
  const currentShift = await getCurrentShift()
  const shiftInfo = currentShift ? `🕐 ${currentShift.name} (${currentShift.start_time}-${currentShift.end_time})` : '⏰ 非工作时间'
  
  // 检查用户当前状态
  const currentStatus = await db
    .prepare('SELECT * FROM real_time_status WHERE chat_id = ? AND user_id = ?')
    .bind(chatId, userId)
    .first() as any
    
  const status = currentStatus?.current_status || 'offline'
  const statusText = {
    'working': '🏢 工作中',
    'eating': '🍽️ 吃饭中', 
    'toilet': '🚽 厕所中',
    'resting': '😴 休息中',
    'offline': '📴 离线'
  }[status] || '📴 离线'
  
  return `⌨️ *快捷键盘界面*

📊 *当前状态*: ${statusText}
${shiftInfo}

🔸 *基础打卡*
🏢 上班    🏠 下班    📊 状态

🔸 *活动打卡*  
🍽️ 去吃饭    🚽 上厕所    💺 回
😴 休息      📱 其他      🚬 抽烟

🔸 *查询统计*
📈 今日    📅 本周    📆 本月
⏰ 班次    ❓ 帮助    ⚙️ 设置

🔸 *管理功能* (管理员专用)
👥 群组状态    📋 员工详情    📊 数据导出
⚙️ 群组设置    🔧 系统配置    📤 报表导出

💡 *使用方法*: 直接发送上方文字即可快速打卡！`
}

// 处理上班打卡
async function handleWorkStart(db: D1Database, chatId: string, userId: string, lang: any): Promise<string> {
  try {
    const today = new Date().toISOString().split('T')[0]
    
    // 获取用户名
    const member = await db
      .prepare('SELECT first_name FROM group_members WHERE chat_id = ? AND user_id = ?')
      .bind(chatId, userId)
      .first()
    const userName = member?.first_name || 'Unknown'
    
    // 检查今天是否已经上班
    const existing = await db
      .prepare('SELECT * FROM enhanced_attendance_records WHERE chat_id = ? AND user_id = ? AND activity_code = "work" AND action_type = "start" AND DATE(recorded_at) = ?')
      .bind(chatId, userId, today)
      .first()
    
    if (existing) {
      const time = new Date(existing.recorded_at as string).toLocaleTimeString()
      return formatMessage(lang.responses.already_started, { name: userName, time })
    }
    
    // 记录上班
    const now = new Date().toISOString()
    await db
      .prepare('INSERT INTO enhanced_attendance_records (chat_id, user_id, activity_code, action_type, recorded_at) VALUES (?, ?, ?, ?, ?)')
      .bind(chatId, userId, 'work', 'start', now)
      .run()
    
    const time = new Date().toLocaleTimeString()
    return formatMessage(lang.responses.work_started, { name: userName, time })
    
  } catch (error) {
    console.error('上班打卡错误:', error)
    return lang.responses.database_error
  }
}

// 处理下班打卡
async function handleWorkEnd(db: D1Database, chatId: string, userId: string, lang: any): Promise<string> {
  try {
    const today = new Date().toISOString().split('T')[0]
    
    // 获取用户名
    const member = await db
      .prepare('SELECT first_name FROM group_members WHERE chat_id = ? AND user_id = ?')
      .bind(chatId, userId)
      .first()
    const userName = member?.first_name || 'Unknown'
    
    // 检查是否已经上班
    const workStart = await db
      .prepare('SELECT * FROM enhanced_attendance_records WHERE chat_id = ? AND user_id = ? AND activity_code = "work" AND action_type = "start" AND DATE(recorded_at) = ?')
      .bind(chatId, userId, today)
      .first()
    
    if (!workStart) {
      return formatMessage(lang.responses.must_start_work_first, { name: userName })
    }
    
    // 检查是否已经下班
    const workEnd = await db
      .prepare('SELECT * FROM enhanced_attendance_records WHERE chat_id = ? AND user_id = ? AND activity_code = "work" AND action_type = "end" AND DATE(recorded_at) = ?')
      .bind(chatId, userId, today)
      .first()
    
    if (workEnd) {
      const time = new Date(workEnd.recorded_at as string).toLocaleTimeString()
      return formatMessage(lang.responses.already_ended, { name: userName, time })
    }
    
    // 记录下班
    const now = new Date().toISOString()
    await db
      .prepare('INSERT INTO enhanced_attendance_records (chat_id, user_id, activity_code, action_type, recorded_at) VALUES (?, ?, ?, ?, ?)')
      .bind(chatId, userId, 'work', 'end', now)
      .run()
    
    // 计算工作时长
    const startTime = new Date(workStart.recorded_at as string)
    const endTime = new Date()
    const duration = Math.round((endTime.getTime() - startTime.getTime()) / (1000 * 60))
    const hours = Math.floor(duration / 60)
    const minutes = duration % 60
    const durationText = hours > 0 ? `${hours}${lang.time.hours}${minutes}${lang.time.minutes}` : `${minutes}${lang.time.minutes}`
    
    const time = endTime.toLocaleTimeString()
    return formatMessage(lang.responses.work_ended, { name: userName, time, duration: durationText })
    
  } catch (error) {
    console.error('下班打卡错误:', error)
    return lang.responses.database_error
  }
}

// 处理活动开始
async function handleActivityStart(db: D1Database, chatId: string, userId: string, activityCode: string, lang: any): Promise<string> {
  try {
    const today = new Date().toISOString().split('T')[0]
    
    // 获取用户名
    const member = await db
      .prepare('SELECT first_name FROM group_members WHERE chat_id = ? AND user_id = ?')
      .bind(chatId, userId)
      .first()
    const userName = member?.first_name || 'Unknown'
    
    // 检查是否已经上班
    const workStart = await db
      .prepare('SELECT * FROM enhanced_attendance_records WHERE chat_id = ? AND user_id = ? AND activity_code = "work" AND action_type = "start" AND DATE(recorded_at) = ?')
      .bind(chatId, userId, today)
      .first()
    
    if (!workStart) {
      return formatMessage(lang.responses.must_start_work_first, { name: userName })
    }
    
    // 检查是否有未结束的活动
    const ongoingActivity = await db
      .prepare(`
        SELECT activity_code FROM enhanced_attendance_records 
        WHERE chat_id = ? AND user_id = ? AND DATE(recorded_at) = ? 
        AND activity_code != 'work'
        AND id NOT IN (
          SELECT r1.id FROM enhanced_attendance_records r1 
          JOIN enhanced_attendance_records r2 ON r1.chat_id = r2.chat_id 
          AND r1.user_id = r2.user_id 
          AND r1.activity_code = r2.activity_code 
          AND r1.action_type = 'start' AND r2.action_type = 'end'
          AND DATE(r1.recorded_at) = DATE(r2.recorded_at)
          WHERE r1.chat_id = ? AND r1.user_id = ? AND DATE(r1.recorded_at) = ?
        )
        ORDER BY recorded_at DESC LIMIT 1
      `)
      .bind(chatId, userId, today, chatId, userId, today)
      .first()
    
    if (ongoingActivity && ongoingActivity.activity_code !== activityCode) {
      // 自动结束之前的活动
      await db
        .prepare('INSERT INTO enhanced_attendance_records (chat_id, user_id, activity_code, action_type, recorded_at) VALUES (?, ?, ?, ?, ?)')
        .bind(chatId, userId, ongoingActivity.activity_code, 'end', new Date().toISOString())
        .run()
    }
    
    // 检查活动次数限制
    const limitCheck = await checkActivityLimits(db, chatId, userId, activityCode, today)
    if (!limitCheck.allowed) {
      return limitCheck.message || formatMessage(lang.responses.limit_exceeded, { 
        activity: lang.activities[activityCode as keyof typeof lang.activities] || activityCode, 
        limit: limitCheck.limit?.toString() || '0' 
      })
    }
    
    // 记录活动开始
    const now = new Date().toISOString()
    await db
      .prepare('INSERT INTO enhanced_attendance_records (chat_id, user_id, activity_code, action_type, recorded_at) VALUES (?, ?, ?, ?, ?)')
      .bind(chatId, userId, activityCode, 'start', now)
      .run()
    
    // 获取活动信息
    const activityInfo = await db
      .prepare('SELECT emoji, name_zh, name_en, name_vi FROM activity_types WHERE code = ?')
      .bind(activityCode)
      .first()
    
    const emoji = activityInfo?.emoji || '📝'
    const activityName = lang.activities[activityCode as keyof typeof lang.activities] || activityCode
    const time = new Date().toLocaleTimeString()
    
    return formatMessage(lang.responses.activity_started, { name: userName, emoji, activity: activityName, time })
    
  } catch (error) {
    console.error('活动开始错误:', error)
    return lang.responses.database_error
  }
}

// 处理回到工作
async function handleBackToWork(db: D1Database, chatId: string, userId: string, lang: any): Promise<string> {
  try {
    const today = new Date().toISOString().split('T')[0]
    
    // 获取用户名
    const member = await db
      .prepare('SELECT first_name FROM group_members WHERE chat_id = ? AND user_id = ?')
      .bind(chatId, userId)
      .first()
    const userName = member?.first_name || 'Unknown'
    
    // 查找未结束的活动
    const ongoingActivity = await db
      .prepare(`
        SELECT r1.*, at.name_zh, at.name_en, at.name_vi 
        FROM enhanced_attendance_records r1 
        LEFT JOIN activity_types at ON r1.activity_code = at.code
        WHERE r1.chat_id = ? AND r1.user_id = ? AND DATE(r1.recorded_at) = ? 
        AND r1.activity_code != 'work' AND r1.action_type = 'start'
        AND r1.id NOT IN (
          SELECT r2.id FROM enhanced_attendance_records r2 
          WHERE r2.chat_id = r1.chat_id AND r2.user_id = r1.user_id 
          AND r2.activity_code = r1.activity_code AND r2.action_type = 'end'
          AND DATE(r2.recorded_at) = DATE(r1.recorded_at)
          AND r2.recorded_at > r1.recorded_at
        )
        ORDER BY r1.recorded_at DESC LIMIT 1
      `)
      .bind(chatId, userId, today)
      .first()
    
    if (!ongoingActivity) {
      return formatMessage(lang.responses.already_back, { name: userName })
    }
    
    // 结束当前活动
    const now = new Date().toISOString()
    const startTime = new Date(ongoingActivity.recorded_at as string)
    const duration = Math.round((new Date().getTime() - startTime.getTime()) / (1000 * 60))
    
    await db
      .prepare('INSERT INTO enhanced_attendance_records (chat_id, user_id, activity_code, action_type, recorded_at, duration_minutes) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(chatId, userId, ongoingActivity.activity_code, 'end', now, duration)
      .run()
    
    const time = new Date().toLocaleTimeString()
    return formatMessage(lang.responses.back_to_work, { name: userName, time })
    
  } catch (error) {
    console.error('回到工作错误:', error)
    return lang.responses.database_error
  }
}

// 查询记录
async function handleQueryRecords(db: D1Database, chatId: string, userId: string, lang: any): Promise<string> {
  try {
    const today = new Date().toISOString().split('T')[0]
    
    // 获取用户信息
    const member = await db
      .prepare('SELECT first_name FROM group_members WHERE chat_id = ? AND user_id = ?')
      .bind(chatId, userId)
      .first()
    
    const name = member?.first_name || 'Unknown'
    
    // 获取今天的记录
    const records = await db
      .prepare(`
        SELECT r.*, at.emoji, at.name_zh, at.name_en, at.name_vi 
        FROM enhanced_attendance_records r 
        LEFT JOIN activity_types at ON r.activity_code = at.code 
        WHERE r.chat_id = ? AND r.user_id = ? AND DATE(r.recorded_at) = ? 
        ORDER BY r.recorded_at
      `)
      .bind(chatId, userId, today)
      .all()
    
    if (!records.results || records.results.length === 0) {
      return formatMessage(lang.responses.query_header, { name, date: today }) + lang.responses.query_no_records
    }
    
    let response = formatMessage(lang.responses.query_header, { name, date: today })
    
    // 分析记录
    const workStart = records.results.find((r: any) => r.activity_code === 'work' && r.action_type === 'start')
    const workEnd = records.results.find((r: any) => r.activity_code === 'work' && r.action_type === 'end')
    
    if (workStart) {
      const time = new Date(workStart.recorded_at as string).toLocaleTimeString()
      response += `🟢 ${lang.activities.work}: ${time}\n`
    }
    
    if (workEnd) {
      const time = new Date(workEnd.recorded_at as string).toLocaleTimeString()
      response += `🔴 ${lang.activities.off_work}: ${time}\n`
      
      if (workStart) {
        const duration = Math.round((new Date(workEnd.recorded_at as string).getTime() - new Date(workStart.recorded_at as string).getTime()) / (1000 * 60))
        const hours = Math.floor(duration / 60)
        const minutes = duration % 60
        const durationText = hours > 0 ? `${hours}${lang.time.hours}${minutes}${lang.time.minutes}` : `${minutes}${lang.time.minutes}`
        response += formatMessage(lang.responses.work_duration, { duration: durationText }) + '\n'
      }
    } else if (workStart) {
      response += `📊 ${lang.responses.current_status.replace('{status}', lang.status.working)}\n`
    }
    
    // 显示其他活动
    const activities = records.results.filter((r: any) => r.activity_code !== 'work')
    const activityGroups: Record<string, any[]> = {}
    
    activities.forEach((activity: any) => {
      if (!activityGroups[activity.activity_code]) {
        activityGroups[activity.activity_code] = []
      }
      activityGroups[activity.activity_code].push(activity)
    })
    
    Object.entries(activityGroups).forEach(([code, acts]) => {
      const activityName = lang.activities[code as keyof typeof lang.activities] || code
      const starts = acts.filter(a => a.action_type === 'start')
      const ends = acts.filter(a => a.action_type === 'end')
      
      response += `\n${activityName}: ${starts.length}次`
      if (starts.length > ends.length) {
        response += ` (进行中)`
      }
    })
    
    return response
    
  } catch (error) {
    console.error('查询记录错误:', error)
    return lang.responses.database_error
  }
}

// 处理管理员设置
async function handleAdminSettings(db: D1Database, chatId: string, text: string, lang: any): Promise<string> {
  try {
    if (text.startsWith('设置上班时间')) {
      const parts = text.split(' ')
      if (parts.length < 2) return lang.responses.invalid_format
      
      const time = parts[1]
      if (!/^\d{2}:\d{2}$/.test(time)) return lang.responses.invalid_format
      
      await db
        .prepare('UPDATE group_settings SET work_start_time = ? WHERE chat_id = ?')
        .bind(time, chatId)
        .run()
      
      return `✅ 上班时间设置为 ${time}`
    }
    
    if (text.startsWith('设置下班时间')) {
      const parts = text.split(' ')
      if (parts.length < 2) return lang.responses.invalid_format
      
      const time = parts[1]
      if (!/^\d{2}:\d{2}$/.test(time)) return lang.responses.invalid_format
      
      await db
        .prepare('UPDATE group_settings SET work_end_time = ? WHERE chat_id = ?')
        .bind(time, chatId)
        .run()
      
      return `✅ 下班时间设置为 ${time}`
    }
    
    if (text.startsWith('设置重置时间点')) {
      const parts = text.split(' ')
      if (parts.length < 2) return lang.responses.invalid_format
      
      const hour = parts[1]
      if (!/^\d{1,2}$/.test(hour) || parseInt(hour) > 23) return lang.responses.invalid_format
      
      await db
        .prepare('UPDATE group_settings SET reset_time = ? WHERE chat_id = ?')
        .bind(hour + ':00', chatId)
        .run()
      
      return `✅ 重置时间点设置为 ${hour}:00`
    }
    
    // 更多设置命令...
    
    return lang.responses.invalid_format
    
  } catch (error) {
    console.error('设置错误:', error)
    return lang.responses.database_error
  }
}

// 检查活动限制
async function checkActivityLimits(db: D1Database, chatId: string, userId: string, activityCode: string, date: string): Promise<{allowed: boolean, message?: string, limit?: number}> {
  try {
    // 获取活动设置
    const setting = await db
      .prepare('SELECT daily_limit, time_limit_minutes FROM group_activity_settings WHERE chat_id = ? AND activity_code = ?')
      .bind(chatId, activityCode)
      .first()
    
    if (!setting) return { allowed: true }
    
    // 检查次数限制
    if (setting.daily_limit) {
      const count = await db
        .prepare('SELECT COUNT(*) as count FROM enhanced_attendance_records WHERE chat_id = ? AND user_id = ? AND activity_code = ? AND action_type = "start" AND DATE(recorded_at) = ?')
        .bind(chatId, userId, activityCode, date)
        .first()
      
      if (count && count.count >= setting.daily_limit) {
        return { allowed: false, limit: setting.daily_limit }
      }
    }
    
    return { allowed: true }
    
  } catch (error) {
    console.error('检查活动限制错误:', error)
    return { allowed: true }
  }
}

// 处理活动限制设置
async function handleActivityLimitSetting(db: D1Database, chatId: string, text: string, lang: any): Promise<string> {
  try {
    const parts = text.split(' ')
    if (parts.length < 3) return lang.responses.invalid_format
    
    const activityCode = parts[1]
    const limit = parseInt(parts[2])
    
    if (isNaN(limit) || limit < 1) return lang.responses.invalid_format
    
    await db
      .prepare(`
        INSERT INTO group_activity_settings (chat_id, activity_code, daily_limit) 
        VALUES (?, ?, ?) 
        ON CONFLICT(chat_id, activity_code) 
        DO UPDATE SET daily_limit = excluded.daily_limit
      `)
      .bind(chatId, activityCode, limit)
      .run()
    
    return `✅ ${activityCode} 每日限制设置为 ${limit} 次`
    
  } catch (error) {
    console.error('设置活动限制错误:', error)
    return lang.responses.database_error
  }
}

// 处理活动时间限制设置
async function handleActivityTimeSetting(db: D1Database, chatId: string, text: string, lang: any): Promise<string> {
  try {
    const parts = text.split(' ')
    if (parts.length < 3) return lang.responses.invalid_format
    
    const activityCode = parts[1]
    const timeLimit = parseInt(parts[2])
    
    if (isNaN(timeLimit) || timeLimit < 1) return lang.responses.invalid_format
    
    await db
      .prepare(`
        INSERT INTO group_activity_settings (chat_id, activity_code, time_limit_minutes) 
        VALUES (?, ?, ?) 
        ON CONFLICT(chat_id, activity_code) 
        DO UPDATE SET time_limit_minutes = excluded.time_limit_minutes
      `)
      .bind(chatId, activityCode, timeLimit)
      .run()
    
    return `✅ ${activityCode} 单次时长限制设置为 ${timeLimit} 分钟`
    
  } catch (error) {
    console.error('设置时间限制错误:', error)
    return lang.responses.database_error
  }
}

// 获取使用手册
function getManualText(language: string): string {
  const lang = getLanguage(language)
  
  return `📖 ${lang.help.title}

${lang.help.basic_commands}

${lang.help.admin_commands || ''}

${lang.help.punch_methods}

${lang.help.settings_help}

${lang.help.examples}`
}

// 发送键盘
async function sendKeyboard(botToken: string, chatId: string, langCode: string): Promise<void> {
  const lang = getLanguage(langCode)
  
  const keyboard = {
    keyboard: [
      [
        { text: lang.activities.work },
        { text: lang.activities.off_work }
      ],
      [
        { text: lang.activities.eat },
        { text: lang.activities.wc },
        { text: lang.activities.smoke }
      ],
      [
        { text: lang.activities.other },
        { text: lang.activities.back }
      ],
      [
        { text: '查询' },
        { text: '帮助' }
      ]
    ],
    resize_keyboard: true,
    one_time_keyboard: false
  }
  
  await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: '🎮 使用以下按钮快速打卡：',
      reply_markup: keyboard
    })
  })
}

// 获取群组成员数量（保留函数供其他功能使用）
async function getGroupMemberCount(botToken: string, chatId: string): Promise<number> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${botToken}/getChatMemberCount?chat_id=${chatId}`)
    const data = await response.json()
    return data.ok ? data.result : 0
  } catch {
    return 0
  }
}

// 离开群组
async function leaveGroup(botToken: string, chatId: string): Promise<void> {
  try {
    await fetch(`https://api.telegram.org/bot${botToken}/leaveChat?chat_id=${chatId}`)
  } catch (error) {
    console.error('离开群组错误:', error)
  }
}

// 发送Telegram消息
async function sendTelegramMessage(token: string, chatId: number, text: string, extra?: any): Promise<void> {
  const url = `https://api.telegram.org/bot${token}/sendMessage`
  
  await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      chat_id: chatId,
      text: text,
      parse_mode: 'HTML',
      ...extra
    })
  })
}

// 健康检查端点
app.get('/api/health', (c) => {
  return c.json({
    status: 'ok',
    service: 'telegram-attendance-bot-enhanced',
    timestamp: new Date().toISOString()
  })
})

// 获取群组统计API
app.get('/api/groups/:chatId/stats', async (c) => {
  const chatId = c.req.param('chatId')
  const { env } = c
  
  try {
    const today = new Date().toISOString().split('T')[0]
    
    // 获取群组基本信息
    const groupInfo = await env.DB
      .prepare('SELECT * FROM group_settings WHERE chat_id = ?')
      .bind(chatId)
      .first()
    
    if (!groupInfo) {
      return c.json({ error: 'Group not found' }, 404)
    }
    
    // 获取成员统计
    const memberCount = await env.DB
      .prepare('SELECT COUNT(*) as count FROM group_members WHERE chat_id = ? AND is_active = TRUE')
      .bind(chatId)
      .first()
    
    // 获取今日打卡统计
    const todayStats = await env.DB
      .prepare(`
        SELECT 
          COUNT(DISTINCT CASE WHEN activity_code = 'work' AND action_type = 'start' THEN user_id END) as work_started,
          COUNT(DISTINCT CASE WHEN activity_code = 'work' AND action_type = 'end' THEN user_id END) as work_ended
        FROM enhanced_attendance_records 
        WHERE chat_id = ? AND DATE(recorded_at) = ?
      `)
      .bind(chatId, today)
      .first()
    
    return c.json({
      group: groupInfo,
      stats: {
        total_members: memberCount?.count || 0,
        today_work_started: todayStats?.work_started || 0,
        today_work_ended: todayStats?.work_ended || 0,
        date: today
      }
    })
    
  } catch (error) {
    console.error('获取统计错误:', error)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// 获取成员每日详细统计
app.get('/api/groups/:chatId/members-day-stats', async (c) => {
  const chatId = c.req.param('chatId')
  const date = c.req.query('date') || new Date().toISOString().split('T')[0]
  const { env } = c
  
  try {
    const members = await env.DB
      .prepare(`
        SELECT 
          gm.user_id,
          gm.first_name,
          MIN(CASE WHEN ear.activity_code = 'work' AND ear.action_type = 'start' THEN ear.recorded_at END) as work_start,
          MAX(CASE WHEN ear.activity_code = 'work' AND ear.action_type = 'end' THEN ear.recorded_at END) as work_end
        FROM group_members gm
        LEFT JOIN enhanced_attendance_records ear ON gm.chat_id = ear.chat_id AND gm.user_id = ear.user_id 
          AND DATE(ear.recorded_at) = ?
        WHERE gm.chat_id = ? AND gm.is_active = TRUE
        GROUP BY gm.user_id, gm.first_name
        ORDER BY gm.first_name
      `)
      .bind(date, chatId)
      .all()

    const result = []
    
    if (members.results) {
      for (const member of members.results) {
        const memberData = member as any
        
        // 计算工作时长
        let workDuration = 0
        if (memberData.work_start && memberData.work_end) {
          const start = new Date(memberData.work_start)
          const end = new Date(memberData.work_end)
          workDuration = Math.round((end.getTime() - start.getTime()) / (1000 * 60))
        }

        // 获取活动统计
        const activities = await env.DB
          .prepare(`
            SELECT activity_code, COUNT(*) as count
            FROM enhanced_attendance_records 
            WHERE chat_id = ? AND user_id = ? AND activity_code != 'work' 
            AND action_type = 'start' AND DATE(recorded_at) = ?
            GROUP BY activity_code
          `)
          .bind(chatId, memberData.user_id, date)
          .all()

        const memberActivities = []
        if (activities.results) {
          for (const activity of activities.results) {
            const activityData = activity as any
            memberActivities.push({
              activity: activityData.activity_code,
              count: activityData.count
            })
          }
        }

        // 确定状态
        let status = 'normal'
        if (!memberData.work_start) {
          status = 'absent'
        } else if (workDuration > 480) {
          status = 'overtime'
        }

        result.push({
          user_id: memberData.user_id,
          name: memberData.first_name || 'Unknown',
          work_start: memberData.work_start,
          work_end: memberData.work_end,
          work_duration: workDuration > 0 ? workDuration : undefined,
          activities: memberActivities,
          status
        })
      }
    }

    return c.json(result)
    
  } catch (error) {
    console.error('获取成员统计错误:', error)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// 获取出勤趋势数据
app.get('/api/groups/:chatId/attendance-trend', async (c) => {
  const chatId = c.req.param('chatId')
  const { env } = c
  
  try {
    const dates = []
    const workStarted = []
    const workEnded = []
    
    // 获取过去7天的数据
    for (let i = 6; i >= 0; i--) {
      const date = new Date()
      date.setDate(date.getDate() - i)
      const dateStr = date.toISOString().split('T')[0]
      
      const stats = await env.DB
        .prepare(`
          SELECT 
            COUNT(DISTINCT CASE WHEN activity_code = 'work' AND action_type = 'start' THEN user_id END) as work_started,
            COUNT(DISTINCT CASE WHEN activity_code = 'work' AND action_type = 'end' THEN user_id END) as work_ended
          FROM enhanced_attendance_records 
          WHERE chat_id = ? AND DATE(recorded_at) = ?
        `)
        .bind(chatId, dateStr)
        .first()
      
      dates.push(date.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' }))
      workStarted.push(stats?.work_started || 0)
      workEnded.push(stats?.work_ended || 0)
    }
    
    return c.json({
      labels: dates,
      workStarted,
      workEnded
    })
    
  } catch (error) {
    console.error('获取趋势数据错误:', error)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// 获取活动统计数据
app.get('/api/groups/:chatId/activity-stats', async (c) => {
  const chatId = c.req.param('chatId')
  const date = c.req.query('date') || new Date().toISOString().split('T')[0]
  const { env } = c
  
  try {
    const activities = await env.DB
      .prepare(`
        SELECT ear.activity_code, at.name_zh, COUNT(*) as count
        FROM enhanced_attendance_records ear
        LEFT JOIN activity_types at ON ear.activity_code = at.code
        WHERE ear.chat_id = ? AND ear.activity_code != 'work' 
        AND ear.action_type = 'start' AND DATE(ear.recorded_at) = ?
        GROUP BY ear.activity_code, at.name_zh
        ORDER BY count DESC
      `)
      .bind(chatId, date)
      .all()
    
    const labels = []
    const values = []
    
    if (activities.results) {
      for (const activity of activities.results) {
        const activityData = activity as any
        labels.push(activityData.name_zh || activityData.activity_code)
        values.push(activityData.count)
      }
    }
    
    return c.json({ labels, values })
    
  } catch (error) {
    console.error('获取活动统计错误:', error)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// 生成报表API
app.get('/api/reports/daily', async (c) => {
  const chatId = c.req.query('chatId')
  const date = c.req.query('date') || new Date().toISOString().split('T')[0]
  const lang = c.req.query('lang') || 'zh'
  const { env } = c
  
  if (!chatId) {
    return c.json({ error: 'Missing chatId parameter' }, 400)
  }
  
  try {
    const { generateDailyReport } = await import('./reports')
    const content = await generateDailyReport(env.DB, chatId as string, date as string, lang as string)
    
    return c.json({ content })
    
  } catch (error) {
    console.error('生成日报错误:', error)
    return c.json({ error: 'Failed to generate daily report' }, 500)
  }
})

app.get('/api/reports/monthly', async (c) => {
  const chatId = c.req.query('chatId')
  const year = parseInt(c.req.query('year') as string) || new Date().getFullYear()
  const month = parseInt(c.req.query('month') as string) || new Date().getMonth() + 1
  const lang = c.req.query('lang') || 'zh'
  const { env } = c
  
  if (!chatId) {
    return c.json({ error: 'Missing chatId parameter' }, 400)
  }
  
  try {
    const { generateMonthlyReport } = await import('./reports')
    const content = await generateMonthlyReport(env.DB, chatId as string, year, month, lang as string)
    
    return c.json({ content })
    
  } catch (error) {
    console.error('生成月报错误:', error)
    return c.json({ error: 'Failed to generate monthly report' }, 500)
  }
})

app.get('/api/reports/csv', async (c) => {
  const chatId = c.req.query('chatId')
  const startDate = c.req.query('startDate') || new Date().toISOString().split('T')[0]
  const endDate = c.req.query('endDate') || new Date().toISOString().split('T')[0]
  const { env } = c
  
  if (!chatId) {
    return c.json({ error: 'Missing chatId parameter' }, 400)
  }
  
  try {
    const { exportCSVReport } = await import('./reports')
    const csv = await exportCSVReport(env.DB, chatId as string, startDate as string, endDate as string)
    
    return c.text(csv, 200, {
      'Content-Type': 'text/csv',
      'Content-Disposition': `attachment; filename="attendance_${chatId}_${startDate}_${endDate}.csv"`
    })
    
  } catch (error) {
    console.error('导出CSV错误:', error)
    return c.json({ error: 'Failed to export CSV' }, 500)
  }
})

// 管理面板页面
app.get('/admin', (c) => {
  return c.redirect('/admin.html')
})

// 初始化基础数据API
app.post('/api/initialize-data', async (c) => {
  try {
    const { env } = c
    
    // 初始化活动类型
    const activities = [
      { code: 'work', name_zh: '工作', name_en: 'Work', name_vi: 'Làm việc', emoji: '🏢' },
      { code: 'eat', name_zh: '用餐', name_en: 'Eat', name_vi: 'Ăn uống', emoji: '🍽️' },
      { code: 'wc', name_zh: '厕所', name_en: 'Restroom', name_vi: 'Nhà vệ sinh', emoji: '🚽' },
      { code: 'smoke', name_zh: '抽烟', name_en: 'Smoke', name_vi: 'Hút thuốc', emoji: '🚬' },
      { code: 'other', name_zh: '其他', name_en: 'Other', name_vi: 'Khác', emoji: '📝' },
      { code: 'rest', name_zh: '休息', name_en: 'Rest', name_vi: 'Nghỉ ngơi', emoji: '😴' }
    ]
    
    for (const activity of activities) {
      await env.DB
        .prepare(`INSERT OR REPLACE INTO activity_types (code, name_zh, name_en, name_vi, emoji) VALUES (?, ?, ?, ?, ?)`)
        .bind(activity.code, activity.name_zh, activity.name_en, activity.name_vi, activity.emoji)
        .run()
    }
    
    // 初始化班次时间表 (使用示例群组ID)
    const defaultChatId = '-1001234567890'
    const shifts = [
      {
        chat_id: defaultChatId,
        name: '上半场',
        start_time: '20:00',
        end_time: '03:30',
        is_cross_day: true
      },
      {
        chat_id: defaultChatId, 
        name: '下半场',
        start_time: '05:45',
        end_time: '09:00',
        is_cross_day: false
      }
    ]
    
    for (const shift of shifts) {
      await env.DB
        .prepare(`INSERT OR REPLACE INTO shift_schedules (chat_id, shift_name, start_time, end_time, is_cross_day, is_active) VALUES (?, ?, ?, ?, ?, ?)`)
        .bind(shift.chat_id, shift.name, shift.start_time, shift.end_time, shift.is_cross_day, true)
        .run()
    }
    
    // 初始化用餐时间窗口
    await env.DB
      .prepare(`INSERT OR REPLACE INTO time_windows (chat_id, window_name, activity_code, start_time, end_time, duration_minutes) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(defaultChatId, '夜班用餐时间', 'eat', '22:30', '22:50', 20)
      .run()
    
    return c.json({ 
      success: true, 
      message: '基础数据初始化完成',
      initialized: {
        activities: activities.length,
        shifts: shifts.length,
        time_windows: 1
      }
    })
    
  } catch (error) {
    console.error('初始化数据错误:', error)
    return c.json({ 
      success: false, 
      error: error.message || '初始化失败'
    }, 500)
  }
})

// 根路径显示系统信息
app.get('/', (c) => {
  return c.html(`
    <!DOCTYPE html>
    <html lang="zh-CN">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Telegram多功能考勤打卡机器人</title>
        <script src="https://cdn.tailwindcss.com"></script>
        <link href="https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.4.0/css/all.min.css" rel="stylesheet">
    </head>
    <body class="bg-gray-100 min-h-screen">
        <div class="container mx-auto px-4 py-8">
            <div class="max-w-6xl mx-auto">
                <div class="bg-white rounded-lg shadow-md p-8">
                    <div class="text-center mb-8">
                        <i class="fas fa-robot text-6xl text-blue-500 mb-4"></i>
                        <h1 class="text-4xl font-bold text-gray-800 mb-2">Telegram多功能考勤打卡机器人</h1>
                        <p class="text-xl text-gray-600">企业级全功能考勤管理系统</p>
                    </div>
                    
                    <div class="grid md:grid-cols-3 gap-8 mb-8">
                        <div class="bg-blue-50 p-6 rounded-lg">
                            <h2 class="text-2xl font-semibold text-blue-800 mb-4">
                                <i class="fas fa-clock mr-2"></i>核心功能
                            </h2>
                            <ul class="space-y-2 text-gray-700">
                                <li><i class="fas fa-check-circle text-green-500 mr-2"></i>多种打卡类型</li>
                                <li><i class="fas fa-users text-blue-500 mr-2"></i>群组管理</li>
                                <li><i class="fas fa-chart-bar text-purple-500 mr-2"></i>统计报表</li>
                                <li><i class="fas fa-cog text-orange-500 mr-2"></i>灵活设置</li>
                                <li><i class="fas fa-globe text-red-500 mr-2"></i>多语言支持</li>
                            </ul>
                        </div>
                        
                        <div class="bg-green-50 p-6 rounded-lg">
                            <h2 class="text-2xl font-semibold text-green-800 mb-4">
                                <i class="fas fa-language mr-2"></i>多语言支持
                            </h2>
                            <ul class="space-y-2 text-gray-700">
                                <li><i class="fas fa-flag text-red-500 mr-2"></i>🇨🇳 简体中文</li>
                                <li><i class="fas fa-flag text-blue-500 mr-2"></i>🇬🇧 English</li>
                                <li><i class="fas fa-flag text-green-500 mr-2"></i>🇻🇳 Tiếng Việt</li>
                                <li><i class="fas fa-flag text-yellow-500 mr-2"></i>🇹🇭 ภาษาไทย (即将支持)</li>
                                <li><i class="fas fa-flag text-purple-500 mr-2"></i>🇮🇩 Bahasa Indonesia (即将支持)</li>
                            </ul>
                        </div>
                        
                        <div class="bg-purple-50 p-6 rounded-lg">
                            <h2 class="text-2xl font-semibold text-purple-800 mb-4">
                                <i class="fas fa-rocket mr-2"></i>技术架构
                            </h2>
                            <ul class="space-y-2 text-gray-700">
                                <li><i class="fas fa-server text-blue-500 mr-2"></i>Hono + TypeScript</li>
                                <li><i class="fas fa-database text-green-500 mr-2"></i>Cloudflare D1 数据库</li>
                                <li><i class="fas fa-cloud text-purple-500 mr-2"></i>Cloudflare Workers</li>
                                <li><i class="fas fa-telegram text-blue-400 mr-2"></i>Telegram Bot API</li>
                                <li><i class="fas fa-globe text-orange-500 mr-2"></i>全球边缘部署</li>
                            </ul>
                        </div>
                    </div>
                    
                    <div class="grid md:grid-cols-2 gap-8 mb-8">
                        <div class="bg-yellow-50 p-6 rounded-lg">
                            <h3 class="text-xl font-semibold text-yellow-800 mb-3">
                                <i class="fas fa-list-check mr-2"></i>打卡类型
                            </h3>
                            <div class="grid grid-cols-2 gap-2 text-gray-700">
                                <div>🏢 上班</div><div>🏠 下班</div>
                                <div>🍽️ 吃饭</div><div>🚽 厕所</div>
                                <div>🚬 抽烟</div><div>📝 其他</div>
                                <div>💺 回座</div><div>📊 查询</div>
                            </div>
                        </div>
                        
                        <div class="bg-red-50 p-6 rounded-lg">
                            <h3 class="text-xl font-semibold text-red-800 mb-3">
                                <i class="fas fa-tools mr-2"></i>管理功能
                            </h3>
                            <ul class="space-y-1 text-gray-700 text-sm">
                                <li>• 工作时间设置</li>
                                <li>• 时区配置</li>
                                <li>• 活动次数限制</li>
                                <li>• 活动时长限制</li>
                                <li>• 自动统计报表</li>
                                <li>• 键盘快捷操作</li>
                            </ul>
                        </div>
                    </div>
                    
                    <div class="bg-gray-50 p-6 rounded-lg mb-8">
                        <h3 class="text-xl font-semibold text-gray-800 mb-3">
                            <i class="fas fa-info-circle mr-2"></i>使用说明
                        </h3>
                        <div class="grid md:grid-cols-2 gap-6">
                            <div>
                                <h4 class="font-medium text-gray-800 mb-2">群组使用：</h4>
                                <ol class="list-decimal list-inside text-gray-700 text-sm space-y-1">
                                    <li>将机器人添加到任何群组</li>
                                    <li>设置机器人为管理员</li>
                                    <li>管理员配置工作时间和规则</li>
                                    <li>员工开始打卡</li>
                                </ol>
                            </div>
                            <div>
                                <h4 class="font-medium text-gray-800 mb-2">打卡方式：</h4>
                                <ol class="list-decimal list-inside text-gray-700 text-sm space-y-1">
                                    <li>直接发送文字（如："上班"）</li>
                                    <li>使用命令（如：/work）</li>
                                    <li>点击键盘按钮（发送"键盘"获取）</li>
                                </ol>
                            </div>
                        </div>
                    </div>
                    
                    <div class="text-center">
                        <div class="inline-flex items-center space-x-4 mb-6">
                            <span class="bg-green-100 text-green-800 px-4 py-2 rounded-full font-medium">
                                <i class="fas fa-heartbeat mr-2"></i>系统运行正常
                            </span>
                            <span class="bg-blue-100 text-blue-800 px-4 py-2 rounded-full font-medium">
                                <i class="fas fa-users mr-2"></i>多群组支持
                            </span>
                            <span class="bg-purple-100 text-purple-800 px-4 py-2 rounded-full font-medium">
                                <i class="fas fa-language mr-2"></i>多语言
                            </span>
                        </div>
                        <div class="space-x-4">
                            <a href="/guide" class="inline-block bg-blue-500 text-white px-6 py-3 rounded-lg hover:bg-blue-600 transition-colors">
                                <i class="fas fa-book mr-2"></i>使用指南
                            </a>
                            <a href="/admin" class="inline-block bg-green-500 text-white px-6 py-3 rounded-lg hover:bg-green-600 transition-colors">
                                <i class="fas fa-cog mr-2"></i>管理后台
                            </a>
                            <a href="/webhook-helper" class="inline-block bg-orange-500 text-white px-6 py-3 rounded-lg hover:bg-orange-600 transition-colors">
                                <i class="fas fa-link mr-2"></i>Webhook 更新
                            </a>
                            <a href="/api/health" class="inline-block bg-purple-500 text-white px-6 py-3 rounded-lg hover:bg-purple-600 transition-colors" target="_blank">
                                <i class="fas fa-heartbeat mr-2"></i>系统状态
                            </a>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </body>
    </html>
  `)
})

// Webhook update helper page
app.get('/webhook-helper', (c) => {
  const currentUrl = 'https://3000-ibjhpgd3kdh2pxf22zf7w-6532622b.e2b.dev/api/webhook'
  
  return c.html(`
    <!DOCTYPE html>
    <html lang="zh">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Telegram Bot Webhook 更新助手</title>
        <script src="https://cdn.tailwindcss.com"></script>
    </head>
    <body class="bg-gray-100 p-8">
        <div class="max-w-2xl mx-auto bg-white rounded-lg shadow-lg p-6">
            <h1 class="text-2xl font-bold text-gray-800 mb-6">🤖 Telegram Bot Webhook 更新助手</h1>
            
            <div class="mb-6 p-4 bg-blue-50 border border-blue-200 rounded">
                <h2 class="font-semibold text-blue-800">当前 Webhook URL:</h2>
                <code class="text-sm bg-gray-100 p-2 rounded block mt-2">${currentUrl}</code>
            </div>

            <div class="mb-6">
                <h2 class="text-lg font-semibold mb-3">方法一：自动更新 (推荐)</h2>
                <div class="mb-4">
                    <label class="block text-sm font-medium mb-2">输入您的 Bot Token:</label>
                    <input type="password" id="botToken" placeholder="请输入bot token" class="w-full p-3 border rounded-lg">
                </div>
                <button onclick="updateWebhook()" class="bg-blue-500 text-white px-6 py-2 rounded-lg hover:bg-blue-600">
                    🔄 自动更新 Webhook
                </button>
                <div id="result" class="mt-4"></div>
            </div>

            <div class="border-t pt-6">
                <h2 class="text-lg font-semibold mb-3">方法二：手动更新</h2>
                <ol class="list-decimal list-inside space-y-2 text-sm">
                    <li>打开 Telegram，找到 @BotFather</li>
                    <li>发送 <code>/setwebhook</code> 命令</li>
                    <li>选择您的机器人</li>
                    <li>输入新的 webhook URL: <code>${currentUrl}</code></li>
                    <li>等待确认消息</li>
                </ol>
            </div>

            <div class="mt-6 p-4 bg-yellow-50 border border-yellow-200 rounded">
                <h3 class="font-semibold text-yellow-800 mb-2">✨ 新功能说明</h3>
                <ul class="text-sm text-yellow-700 space-y-1">
                    <li>• <strong>夜班考勤系统</strong>：支持上半场(20:00-03:30)和下半场(05:45-09:00)</li>
                    <li>• <strong>吃饭时间管理</strong>：22:30-22:50 窗口期，使用"去吃饭"/"回"指令</li>
                    <li>• <strong>厕所次数限制</strong>：每日最多3次，每次最长15分钟，超时自动提醒</li>
                    <li>• <strong>休息期管理</strong>：03:30-05:45自动标记为"休息中"</li>
                    <li>• <strong>管理功能</strong>：查看员工详情、实时群组状态、数据导出</li>
                </ul>
            </div>
        </div>

        <script>
        async function updateWebhook() {
            const token = document.getElementById('botToken').value;
            const resultDiv = document.getElementById('result');
            
            if (!token) {
                resultDiv.innerHTML = '<div class="p-3 bg-red-100 text-red-700 rounded">请输入 Bot Token</div>';
                return;
            }

            resultDiv.innerHTML = '<div class="p-3 bg-blue-100 text-blue-700 rounded">🔄 正在更新 webhook...</div>';
            
            try {
                const response = await fetch('/api/update-webhook', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ token, webhook_url: '${currentUrl}' })
                });
                
                const result = await response.json();
                
                if (result.success) {
                    resultDiv.innerHTML = '<div class="p-3 bg-green-100 text-green-700 rounded">✅ Webhook 更新成功！现在可以测试新功能了。</div>';
                } else {
                    resultDiv.innerHTML = \`<div class="p-3 bg-red-100 text-red-700 rounded">❌ 更新失败: \${result.error}</div>\`;
                }
            } catch (error) {
                resultDiv.innerHTML = \`<div class="p-3 bg-red-100 text-red-700 rounded">❌ 网络错误: \${error.message}</div>\`;
            }
        }
        </script>
    </body>
    </html>
  `)
})

// API endpoint for webhook update
app.post('/api/update-webhook', async (c) => {
  try {
    const { token, webhook_url } = await c.req.json()
    
    if (!token || !webhook_url) {
      return c.json({ success: false, error: 'Token 和 webhook URL 都是必需的' })
    }

    // 调用 Telegram Bot API 更新 webhook
    const response = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        url: webhook_url,
        drop_pending_updates: true  // 清除旧的待处理更新
      })
    })

    const result = await response.json()

    if (result.ok) {
      return c.json({ 
        success: true, 
        message: 'Webhook 更新成功',
        webhook_info: result.result 
      })
    } else {
      return c.json({ 
        success: false, 
        error: result.description || '未知错误' 
      })
    }
  } catch (error) {
    console.error('Webhook更新错误:', error)
    return c.json({ 
      success: false, 
      error: error instanceof Error ? error.message : '服务器错误'
    })
  }
})

export default app
