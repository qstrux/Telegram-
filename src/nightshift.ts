// 夜班工作制核心业务逻辑
import { formatMessage, getLanguage } from './languages'

export interface ShiftInfo {
  name: string
  start_time: string
  end_time: string
  is_cross_day: boolean
}

export interface ToiletLimit {
  usage_count: number
  total_duration_minutes: number
  max_count: number
  max_duration_per_use: number
  is_exceeded: boolean
}

export interface EmployeeStatus {
  user_id: string
  name: string
  current_status: string
  activity_code?: string
  status_start_time: string
  shift_name?: string
}

// 获取当前班次
export async function getCurrentShift(db: D1Database, chatId: string, currentTime: string): Promise<ShiftInfo | null> {
  const shifts = await db
    .prepare('SELECT * FROM shift_schedules WHERE chat_id = ? AND is_active = TRUE')
    .bind(chatId)
    .all()

  if (!shifts.results) return null

  for (const shift of shifts.results as any[]) {
    if (isTimeInShift(currentTime, shift.start_time, shift.end_time, shift.is_cross_day)) {
      return shift as ShiftInfo
    }
  }
  return null
}

// 判断时间是否在班次内
function isTimeInShift(currentTime: string, startTime: string, endTime: string, isCrossDay: boolean): boolean {
  const current = timeToMinutes(currentTime)
  const start = timeToMinutes(startTime)
  const end = timeToMinutes(endTime)

  if (!isCrossDay) {
    // 普通班次：05:45-09:00
    return current >= start && current <= end
  } else {
    // 跨天班次：20:00-03:30 (次日)
    return current >= start || current <= end
  }
}

// 时间转换为分钟数
function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

// 检查是否在吃饭时间窗口
export async function isInMealWindow(db: D1Database, chatId: string, currentTime: string): Promise<boolean> {
  const window = await db
    .prepare('SELECT * FROM time_windows WHERE chat_id = ? AND activity_code = ? AND is_active = TRUE')
    .bind(chatId, 'eat')
    .first() as any

  if (!window) return false

  const current = timeToMinutes(currentTime)
  const start = timeToMinutes(window.start_time)
  const end = timeToMinutes(window.end_time)

  return current >= start && current <= end
}

// 检查厕所使用限制
export async function checkToiletLimit(db: D1Database, chatId: string, userId: string): Promise<ToiletLimit> {
  const today = new Date().toISOString().split('T')[0]
  
  let limit = await db
    .prepare('SELECT * FROM toilet_limits WHERE chat_id = ? AND user_id = ? AND date = ?')
    .bind(chatId, userId, today)
    .first() as any

  if (!limit) {
    // 创建今日记录
    await db
      .prepare('INSERT OR IGNORE INTO toilet_limits (chat_id, user_id, date) VALUES (?, ?, ?)')
      .bind(chatId, userId, today)
      .run()
    
    limit = {
      usage_count: 0,
      total_duration_minutes: 0,
      max_count: 3,
      max_duration_per_use: 15,
      is_exceeded: false
    }
  }

  return limit as ToiletLimit
}

// 开始厕所打卡
export async function startToiletBreak(db: D1Database, chatId: string, userId: string, lang: any): Promise<string> {
  // 获取用户名
  const member = await db
    .prepare('SELECT first_name FROM group_members WHERE chat_id = ? AND user_id = ?')
    .bind(chatId, userId)
    .first()
  const userName = member?.first_name || 'Unknown'

  const limit = await checkToiletLimit(db, chatId, userId)

  // 检查次数限制
  if (limit.usage_count >= limit.max_count) {
    return formatMessage(lang.responses.toilet_limit_exceeded, {
      name: userName,
      count: limit.usage_count,
      max_count: limit.max_count
    })
  }

  // 检查是否已在厕所
  const current = await db
    .prepare('SELECT * FROM real_time_status WHERE chat_id = ? AND user_id = ?')
    .bind(chatId, userId)
    .first() as any

  if (current?.current_status === 'toilet') {
    return formatMessage(lang.responses.already_in_toilet, { name: userName })
  }

  // 记录开始时间
  await db
    .prepare(`INSERT INTO enhanced_attendance_records 
              (chat_id, user_id, activity_code, action_type, recorded_at) 
              VALUES (?, ?, ?, ?, ?)`)
    .bind(chatId, userId, 'wc', 'start', new Date().toISOString())
    .run()

  // 设置15分钟超时提醒
  const alertTime = new Date(Date.now() + 15 * 60 * 1000).toISOString()
  await db
    .prepare(`INSERT INTO timeout_alerts 
              (chat_id, user_id, activity_code, start_time, alert_time, alert_type) 
              VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(chatId, userId, 'wc', new Date().toISOString(), alertTime, 'warning')
    .run()

  return formatMessage(lang.responses.toilet_started, {
    name: userName,
    remaining: limit.max_count - limit.usage_count - 1,
    max_duration: limit.max_duration_per_use
  })
}

// 结束厕所打卡
export async function endToiletBreak(db: D1Database, chatId: string, userId: string, lang: any): Promise<string> {
  // 获取用户名
  const member = await db
    .prepare('SELECT first_name FROM group_members WHERE chat_id = ? AND user_id = ?')
    .bind(chatId, userId)
    .first()
  const userName = member?.first_name || 'Unknown'

  // 查找开始记录
  const startRecord = await db
    .prepare(`SELECT * FROM enhanced_attendance_records 
              WHERE chat_id = ? AND user_id = ? AND activity_code = ? AND action_type = ?
              ORDER BY recorded_at DESC LIMIT 1`)
    .bind(chatId, userId, 'wc', 'start')
    .first() as any

  if (!startRecord) {
    return formatMessage(lang.responses.toilet_not_started, { name: userName })
  }

  const startTime = new Date(startRecord.recorded_at)
  const endTime = new Date()
  const duration = Math.round((endTime.getTime() - startTime.getTime()) / (1000 * 60))

  // 记录结束时间
  await db
    .prepare(`INSERT INTO enhanced_attendance_records 
              (chat_id, user_id, activity_code, action_type, recorded_at, duration_minutes) 
              VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(chatId, userId, 'wc', 'end', endTime.toISOString(), duration)
    .run()

  // 删除超时警告
  await db
    .prepare('DELETE FROM timeout_alerts WHERE chat_id = ? AND user_id = ? AND activity_code = ?')
    .bind(chatId, userId, 'wc')
    .run()

  let message = formatMessage(lang.responses.toilet_ended, { name: userName, duration })

  // 检查是否超时
  if (duration > 15) {
    message += '\n\n⚠️ ' + formatMessage(lang.responses.toilet_overtime, { 
      name: userName,
      duration, 
      max_duration: 15 
    })
  }

  return message
}

// 获取员工当日打卡详情
export async function getEmployeeDailyDetails(
  db: D1Database, 
  chatId: string, 
  userId: string, 
  date?: string
): Promise<any> {
  const targetDate = date || new Date().toISOString().split('T')[0]

  // 获取工作记录
  const workRecords = await db
    .prepare(`SELECT * FROM enhanced_attendance_records 
              WHERE chat_id = ? AND user_id = ? AND DATE(recorded_at) = ?
              ORDER BY recorded_at`)
    .bind(chatId, userId, targetDate)
    .all()

  // 获取厕所统计
  const toiletLimit = await db
    .prepare('SELECT * FROM toilet_limits WHERE chat_id = ? AND user_id = ? AND date = ?')
    .bind(chatId, userId, targetDate)
    .first()

  // 获取班次信息
  const shift = await db
    .prepare('SELECT shift_name FROM employee_shifts WHERE chat_id = ? AND user_id = ? AND assigned_date = ?')
    .bind(chatId, userId, targetDate)
    .first()

  return {
    date: targetDate,
    shift: shift?.shift_name || '未分配',
    work_records: workRecords.results,
    toilet_usage: toiletLimit || { usage_count: 0, total_duration_minutes: 0 },
    total_records: workRecords.results?.length || 0
  }
}

// 获取全组实时状态
export async function getGroupRealTimeStatus(db: D1Database, chatId: string): Promise<EmployeeStatus[]> {
  const statuses = await db
    .prepare(`SELECT rs.*, gm.first_name, gm.username 
              FROM real_time_status rs
              JOIN group_members gm ON rs.user_id = gm.user_id AND rs.chat_id = gm.chat_id
              WHERE rs.chat_id = ? AND gm.is_active = TRUE
              ORDER BY rs.updated_at DESC`)
    .bind(chatId)
    .all()

  if (!statuses.results) return []

  return statuses.results.map((status: any) => ({
    user_id: status.user_id,
    name: status.first_name || status.username || 'Unknown',
    current_status: status.current_status,
    activity_code: status.activity_code,
    status_start_time: status.status_start_time,
    shift_name: status.shift_name
  }))
}

// 检查超时警告
export async function checkTimeoutAlerts(db: D1Database, botToken: string): Promise<void> {
  const now = new Date().toISOString()

  const alerts = await db
    .prepare(`SELECT ta.*, gm.first_name, gs.chat_title 
              FROM timeout_alerts ta
              JOIN group_members gm ON ta.user_id = gm.user_id AND ta.chat_id = gm.chat_id
              JOIN group_settings gs ON ta.chat_id = gs.chat_id
              WHERE ta.alert_time <= ? AND ta.is_sent = FALSE`)
    .bind(now)
    .all()

  if (!alerts.results) return

  for (const alert of alerts.results as any[]) {
    const duration = Math.round((new Date().getTime() - new Date(alert.start_time).getTime()) / (1000 * 60))
    
    let message = ''
    if (alert.alert_type === 'warning') {
      message = `⚠️ 提醒：${alert.first_name} 上厕所已超过15分钟（${duration}分钟）\n请及时回座，避免影响工作效率。`
    }

    if (message) {
      // 发送提醒到群组
      await sendMessage(botToken, alert.chat_id, message)
      
      // 标记为已发送
      await db
        .prepare('UPDATE timeout_alerts SET is_sent = TRUE, duration_minutes = ? WHERE id = ?')
        .bind(duration, alert.id)
        .run()
    }
  }
}

// 发送消息辅助函数
async function sendMessage(botToken: string, chatId: string, text: string): Promise<void> {
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`
  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text })
  })
}

// 生成班次时间表
export function generateShiftSchedule(): string {
  return `📅 夜班工作制时间表

🌙 上半场：20:00 → 03:30（次日）
   工作时长：7小时30分钟

🌅 下半场：05:45 → 09:00
   工作时长：3小时15分钟

😴 休息时间：03:30 → 05:45
   休息时长：2小时15分钟

🍽️ 吃饭时间：22:30 → 22:50
   就餐窗口：20分钟

🚽 厕所限制：
   • 每天最多3次
   • 每次不超过15分钟
   • 超时自动提醒

使用命令：
• "上班" / "下班" - 工作打卡
• "去吃饭" / "回" - 吃饭打卡
• "上厕所" / "回" - 厕所打卡
• "休息" - 休息状态`
}