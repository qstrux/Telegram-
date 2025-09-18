import { Hono } from 'hono'
import { cors } from 'hono/cors'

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
    }
    chat: {
      id: number
      type: string
    }
    text?: string
    date: number
  }
}

const app = new Hono<{ Bindings: Bindings }>()

// 启用CORS
app.use('/api/*', cors())

// Telegram Webhook处理
app.post('/api/webhook', async (c) => {
  try {
    const update: TelegramUpdate = await c.req.json()
    const { env } = c

    if (!update.message) {
      return c.json({ status: 'ok' })
    }

    const message = update.message
    const userId = message.from.id.toString()
    const username = message.from.username || ''
    const fullName = `${message.from.first_name}${message.from.last_name ? ' ' + message.from.last_name : ''}`
    const chatId = message.chat.id
    const text = message.text || ''

    console.log(`收到消息: ${text} from ${fullName} (${userId})`)

    // 处理不同的命令
    let responseText = ''
    
    if (text === '/start') {
      responseText = await handleStartCommand(env.DB, userId, username, fullName)
    } else if (text === '/上班' || text === '上班') {
      responseText = await handleClockIn(env.DB, userId)
    } else if (text === '/下班' || text === '下班') {
      responseText = await handleClockOut(env.DB, userId)
    } else if (text === '/查询' || text === '查询') {
      responseText = await handleQueryRecords(env.DB, userId)
    } else if (text.startsWith('/添加员工') && await isAdmin(env.DB, userId)) {
      responseText = await handleAddEmployee(env.DB, text)
    } else if (text === '/统计' && await isAdmin(env.DB, userId)) {
      responseText = await handleStatistics(env.DB)
    } else if (text === '/帮助' || text === '/help') {
      responseText = getHelpText(await isAdmin(env.DB, userId))
    } else {
      responseText = '请使用正确的命令。发送 /帮助 查看所有可用命令。'
    }

    // 发送回复消息
    await sendTelegramMessage(env.BOT_TOKEN, chatId, responseText)
    
    return c.json({ status: 'ok' })
  } catch (error) {
    console.error('Webhook处理错误:', error)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// 处理开始命令
async function handleStartCommand(db: D1Database, userId: string, username: string, fullName: string): Promise<string> {
  try {
    // 检查用户是否已存在
    const existingUser = await db
      .prepare('SELECT * FROM employees WHERE telegram_id = ?')
      .bind(userId)
      .first()

    if (existingUser) {
      return `欢迎回来，${existingUser.name}！\n\n你已经在系统中了。使用以下命令进行打卡：\n• 上班 - 打卡上班\n• 下班 - 打卡下班\n• 查询 - 查看今天的打卡记录\n• /帮助 - 查看所有命令`
    }

    // 新用户需要管理员添加
    return `欢迎使用考勤打卡系统！\n\n你还不在员工列表中，请联系管理员将你添加到系统中。\n\n管理员可以使用以下命令添加你：\n/添加员工 ${userId} ${fullName} 部门名称\n\n你的Telegram ID: ${userId}`
  } catch (error) {
    console.error('处理开始命令错误:', error)
    return '系统错误，请稍后再试。'
  }
}

// 处理上班打卡
async function handleClockIn(db: D1Database, userId: string): Promise<string> {
  try {
    // 检查用户是否存在且激活
    const employee = await db
      .prepare('SELECT * FROM employees WHERE telegram_id = ? AND is_active = TRUE')
      .bind(userId)
      .first()

    if (!employee) {
      return '你还没有被添加到系统中或账户已被禁用。请联系管理员。'
    }

    // 检查今天是否已经上班打卡
    const today = new Date().toISOString().split('T')[0]
    const existingClockIn = await db
      .prepare('SELECT * FROM attendance_records WHERE employee_id = ? AND record_type = "clock_in" AND DATE(recorded_at) = ?')
      .bind(employee.id, today)
      .first()

    if (existingClockIn) {
      const clockInTime = new Date(existingClockIn.recorded_at as string).toLocaleTimeString('zh-CN')
      return `你今天已经打过上班卡了！\n上班时间: ${clockInTime}`
    }

    // 记录上班打卡
    const now = new Date().toISOString()
    await db
      .prepare('INSERT INTO attendance_records (employee_id, record_type, recorded_at) VALUES (?, ?, ?)')
      .bind(employee.id, 'clock_in', now)
      .run()

    const clockInTime = new Date().toLocaleTimeString('zh-CN')
    return `✅ 上班打卡成功！\n\n员工: ${employee.name}\n时间: ${clockInTime}\n日期: ${today}`
  } catch (error) {
    console.error('上班打卡错误:', error)
    return '打卡失败，请稍后再试。'
  }
}

// 处理下班打卡
async function handleClockOut(db: D1Database, userId: string): Promise<string> {
  try {
    const employee = await db
      .prepare('SELECT * FROM employees WHERE telegram_id = ? AND is_active = TRUE')
      .bind(userId)
      .first()

    if (!employee) {
      return '你还没有被添加到系统中或账户已被禁用。请联系管理员。'
    }

    const today = new Date().toISOString().split('T')[0]
    
    // 检查今天是否已经上班打卡
    const clockInRecord = await db
      .prepare('SELECT * FROM attendance_records WHERE employee_id = ? AND record_type = "clock_in" AND DATE(recorded_at) = ?')
      .bind(employee.id, today)
      .first()

    if (!clockInRecord) {
      return '请先进行上班打卡！'
    }

    // 检查今天是否已经下班打卡
    const existingClockOut = await db
      .prepare('SELECT * FROM attendance_records WHERE employee_id = ? AND record_type = "clock_out" AND DATE(recorded_at) = ?')
      .bind(employee.id, today)
      .first()

    if (existingClockOut) {
      const clockOutTime = new Date(existingClockOut.recorded_at as string).toLocaleTimeString('zh-CN')
      return `你今天已经打过下班卡了！\n下班时间: ${clockOutTime}`
    }

    // 记录下班打卡
    const now = new Date().toISOString()
    await db
      .prepare('INSERT INTO attendance_records (employee_id, record_type, recorded_at) VALUES (?, ?, ?)')
      .bind(employee.id, 'clock_out', now)
      .run()

    // 计算工作时长
    const clockInTime = new Date(clockInRecord.recorded_at as string)
    const clockOutTime = new Date()
    const workHours = ((clockOutTime.getTime() - clockInTime.getTime()) / (1000 * 60 * 60)).toFixed(1)

    return `✅ 下班打卡成功！\n\n员工: ${employee.name}\n下班时间: ${clockOutTime.toLocaleTimeString('zh-CN')}\n今日工作时长: ${workHours} 小时`
  } catch (error) {
    console.error('下班打卡错误:', error)
    return '打卡失败，请稍后再试。'
  }
}

// 查询打卡记录
async function handleQueryRecords(db: D1Database, userId: string): Promise<string> {
  try {
    const employee = await db
      .prepare('SELECT * FROM employees WHERE telegram_id = ? AND is_active = TRUE')
      .bind(userId)
      .first()

    if (!employee) {
      return '你还没有被添加到系统中或账户已被禁用。'
    }

    const today = new Date().toISOString().split('T')[0]
    
    // 获取今天的打卡记录
    const records = await db
      .prepare('SELECT * FROM attendance_records WHERE employee_id = ? AND DATE(recorded_at) = ? ORDER BY recorded_at')
      .bind(employee.id, today)
      .all()

    if (!records.results || records.results.length === 0) {
      return `📅 ${employee.name} - ${today}\n\n还没有打卡记录。`
    }

    let response = `📅 ${employee.name} - ${today}\n\n`
    
    const clockInRecord = records.results.find((r: any) => r.record_type === 'clock_in')
    const clockOutRecord = records.results.find((r: any) => r.record_type === 'clock_out')

    if (clockInRecord) {
      const time = new Date(clockInRecord.recorded_at as string).toLocaleTimeString('zh-CN')
      response += `🟢 上班: ${time}\n`
    }

    if (clockOutRecord) {
      const time = new Date(clockOutRecord.recorded_at as string).toLocaleTimeString('zh-CN')
      response += `🔴 下班: ${time}\n`
    }

    if (clockInRecord && clockOutRecord) {
      const clockIn = new Date(clockInRecord.recorded_at as string)
      const clockOut = new Date(clockOutRecord.recorded_at as string)
      const workHours = ((clockOut.getTime() - clockIn.getTime()) / (1000 * 60 * 60)).toFixed(1)
      response += `⏱ 工作时长: ${workHours} 小时`
    } else if (clockInRecord && !clockOutRecord) {
      response += `⏱ 状态: 已上班，未下班`
    }

    return response
  } catch (error) {
    console.error('查询记录错误:', error)
    return '查询失败，请稍后再试。'
  }
}

// 检查是否为管理员
async function isAdmin(db: D1Database, userId: string): Promise<boolean> {
  try {
    const employee = await db
      .prepare('SELECT is_admin FROM employees WHERE telegram_id = ? AND is_active = TRUE')
      .bind(userId)
      .first()

    return employee?.is_admin === 1 || false
  } catch {
    return false
  }
}

// 添加员工（管理员功能）
async function handleAddEmployee(db: D1Database, text: string): Promise<string> {
  try {
    // 解析命令: /添加员工 telegram_id 姓名 部门
    const parts = text.split(' ').filter(p => p.trim())
    
    if (parts.length < 4) {
      return '格式错误！正确格式：\n/添加员工 Telegram_ID 姓名 部门\n\n例如：/添加员工 123456789 张三 开发部'
    }

    const telegramId = parts[1]
    const name = parts[2]
    const department = parts[3]

    // 检查用户是否已存在
    const existing = await db
      .prepare('SELECT * FROM employees WHERE telegram_id = ?')
      .bind(telegramId)
      .first()

    if (existing) {
      return `用户已存在：\n姓名: ${existing.name}\n部门: ${existing.department}\n状态: ${existing.is_active ? '激活' : '已禁用'}`
    }

    // 添加新员工
    await db
      .prepare('INSERT INTO employees (telegram_id, name, department, is_admin, is_active) VALUES (?, ?, ?, FALSE, TRUE)')
      .bind(telegramId, name, department)
      .run()

    return `✅ 员工添加成功！\n\nTelegram ID: ${telegramId}\n姓名: ${name}\n部门: ${department}\n\n员工现在可以使用机器人进行打卡了。`
  } catch (error) {
    console.error('添加员工错误:', error)
    return '添加员工失败，请稍后再试。'
  }
}

// 统计信息（管理员功能）
async function handleStatistics(db: D1Database): Promise<string> {
  try {
    const today = new Date().toISOString().split('T')[0]
    
    // 获取总员工数
    const totalEmployees = await db
      .prepare('SELECT COUNT(*) as count FROM employees WHERE is_active = TRUE')
      .first()

    // 获取今日打卡人数
    const todayClockIns = await db
      .prepare('SELECT COUNT(DISTINCT employee_id) as count FROM attendance_records WHERE record_type = "clock_in" AND DATE(recorded_at) = ?')
      .bind(today)
      .first()

    const todayClockOuts = await db
      .prepare('SELECT COUNT(DISTINCT employee_id) as count FROM attendance_records WHERE record_type = "clock_out" AND DATE(recorded_at) = ?')
      .bind(today)
      .first()

    // 获取今日打卡详情
    const todayRecords = await db
      .prepare(`
        SELECT e.name, e.department,
               MAX(CASE WHEN ar.record_type = 'clock_in' THEN ar.recorded_at END) as clock_in,
               MAX(CASE WHEN ar.record_type = 'clock_out' THEN ar.recorded_at END) as clock_out
        FROM employees e
        LEFT JOIN attendance_records ar ON e.id = ar.employee_id AND DATE(ar.recorded_at) = ?
        WHERE e.is_active = TRUE
        GROUP BY e.id, e.name, e.department
        ORDER BY e.name
      `)
      .bind(today)
      .all()

    let response = `📊 考勤统计 - ${today}\n\n`
    response += `👥 总员工数: ${totalEmployees?.count || 0}\n`
    response += `✅ 已上班: ${todayClockIns?.count || 0}\n`
    response += `🏁 已下班: ${todayClockOuts?.count || 0}\n\n`

    response += `📋 详细情况:\n`
    
    if (todayRecords.results && todayRecords.results.length > 0) {
      for (const record of todayRecords.results) {
        const r = record as any
        response += `\n${r.name} (${r.department}):\n`
        
        if (r.clock_in) {
          const clockInTime = new Date(r.clock_in).toLocaleTimeString('zh-CN')
          response += `  🟢 ${clockInTime}`
        } else {
          response += `  ⚪ 未上班`
        }
        
        if (r.clock_out) {
          const clockOutTime = new Date(r.clock_out).toLocaleTimeString('zh-CN')
          response += ` 🔴 ${clockOutTime}`
        } else if (r.clock_in) {
          response += ` ⏳ 未下班`
        }
      }
    }

    return response
  } catch (error) {
    console.error('统计查询错误:', error)
    return '获取统计信息失败，请稍后再试。'
  }
}

// 获取帮助文本
function getHelpText(isAdmin: boolean): string {
  let helpText = `🤖 考勤打卡机器人帮助\n\n📝 基础命令:\n`
  helpText += `• 上班 - 打卡上班\n`
  helpText += `• 下班 - 打卡下班\n`
  helpText += `• 查询 - 查看今日打卡记录\n`
  helpText += `• /帮助 - 显示此帮助信息\n\n`
  
  if (isAdmin) {
    helpText += `👨‍💼 管理员命令:\n`
    helpText += `• /添加员工 ID 姓名 部门 - 添加新员工\n`
    helpText += `• /统计 - 查看考勤统计\n\n`
  }
  
  helpText += `💡 使用提示:\n`
  helpText += `• 每天需要先上班打卡，才能下班打卡\n`
  helpText += `• 每天只能上班和下班各打卡一次\n`
  helpText += `• 查询可以看到当天的完整打卡记录\n`
  
  return helpText
}

// 发送Telegram消息
async function sendTelegramMessage(token: string, chatId: number, text: string): Promise<void> {
  const url = `https://api.telegram.org/bot${token}/sendMessage`
  
  await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      chat_id: chatId,
      text: text,
      parse_mode: 'Markdown'
    })
  })
}

// 健康检查端点
app.get('/api/health', (c) => {
  return c.json({
    status: 'ok',
    service: 'telegram-attendance-bot',
    timestamp: new Date().toISOString()
  })
})

// 根路径显示系统信息
app.get('/', (c) => {
  return c.html(`
    <!DOCTYPE html>
    <html lang="zh-CN">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Telegram考勤打卡机器人</title>
        <script src="https://cdn.tailwindcss.com"></script>
        <link href="https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.4.0/css/all.min.css" rel="stylesheet">
    </head>
    <body class="bg-gray-100 min-h-screen">
        <div class="container mx-auto px-4 py-8">
            <div class="max-w-4xl mx-auto">
                <div class="bg-white rounded-lg shadow-md p-8">
                    <div class="text-center mb-8">
                        <i class="fas fa-robot text-6xl text-blue-500 mb-4"></i>
                        <h1 class="text-4xl font-bold text-gray-800 mb-2">Telegram考勤打卡机器人</h1>
                        <p class="text-xl text-gray-600">企业员工考勤管理系统</p>
                    </div>
                    
                    <div class="grid md:grid-cols-2 gap-8">
                        <div class="bg-blue-50 p-6 rounded-lg">
                            <h2 class="text-2xl font-semibold text-blue-800 mb-4">
                                <i class="fas fa-clock mr-2"></i>主要功能
                            </h2>
                            <ul class="space-y-2 text-gray-700">
                                <li><i class="fas fa-check-circle text-green-500 mr-2"></i>上班下班打卡</li>
                                <li><i class="fas fa-search text-blue-500 mr-2"></i>查询打卡记录</li>
                                <li><i class="fas fa-chart-bar text-purple-500 mr-2"></i>考勤统计报表</li>
                                <li><i class="fas fa-user-plus text-orange-500 mr-2"></i>员工管理功能</li>
                                <li><i class="fas fa-mobile-alt text-red-500 mr-2"></i>Telegram集成</li>
                            </ul>
                        </div>
                        
                        <div class="bg-green-50 p-6 rounded-lg">
                            <h2 class="text-2xl font-semibold text-green-800 mb-4">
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
                    
                    <div class="mt-8 p-6 bg-yellow-50 rounded-lg">
                        <h3 class="text-xl font-semibold text-yellow-800 mb-3">
                            <i class="fas fa-info-circle mr-2"></i>使用说明
                        </h3>
                        <p class="text-gray-700 mb-3">
                            1. 联系管理员将您添加到系统中<br>
                            2. 在Telegram中搜索并启动机器人<br>
                            3. 发送"上班"进行上班打卡<br>
                            4. 发送"下班"进行下班打卡<br>
                            5. 发送"查询"查看当日打卡记录
                        </p>
                        <div class="text-center">
                            <span class="inline-block bg-blue-100 text-blue-800 px-4 py-2 rounded-full font-medium">
                                <i class="fas fa-heartbeat mr-2"></i>系统运行正常
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </body>
    </html>
  `)
})

export default app
