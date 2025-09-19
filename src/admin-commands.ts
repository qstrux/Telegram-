// 管理员命令处理模块 - 夜班工作制
import { getEmployeeDailyDetails, getGroupRealTimeStatus } from './nightshift'
import { formatMessage } from './languages'

// 处理管理员查看员工详情命令
export async function handleEmployeeDetailsCommand(
  db: D1Database, 
  chatId: string, 
  text: string, 
  lang: any
): Promise<string> {
  // 解析命令：查看 @username 或 查看 用户名
  const matches = text.match(/查看\s+[@]?(\w+)(?:\s+(\d{4}-\d{2}-\d{2}))?/)
  if (!matches) {
    return '❌ 命令格式错误\n正确格式：\n• 查看 @用户名\n• 查看 用户名 2025-09-19'
  }

  const username = matches[1]
  const date = matches[2] // 可选日期参数

  // 查找用户
  const user = await db
    .prepare('SELECT * FROM group_members WHERE chat_id = ? AND (username = ? OR first_name LIKE ?)')
    .bind(chatId, username, `%${username}%`)
    .first() as any

  if (!user) {
    return `❌ 未找到用户：${username}`
  }

  // 获取员工详情
  const details = await getEmployeeDailyDetails(db, chatId, user.user_id, date)
  
  return formatEmployeeDetailsMessage(details, user.first_name || username, lang)
}

// 格式化员工详情消息
function formatEmployeeDetailsMessage(details: any, userName: string, lang: any): string {
  const { date, shift, work_records, toilet_usage } = details
  
  let message = `📊 ${userName} - ${date} 考勤详情\n\n`
  message += `🎯 班次：${shift}\n`
  
  // 工作记录
  const workStart = work_records?.find((r: any) => r.activity_code === 'work' && r.action_type === 'start')
  const workEnd = work_records?.find((r: any) => r.activity_code === 'work' && r.action_type === 'end')
  
  if (workStart) {
    const startTime = new Date(workStart.recorded_at).toLocaleTimeString('zh-CN', { 
      hour: '2-digit', 
      minute: '2-digit' 
    })
    message += `🏢 上班时间：${startTime}`
    
    if (workStart.is_late) {
      message += ` (迟到)`
    }
    message += '\n'
  } else {
    message += `🏢 上班时间：未打卡\n`
  }
  
  if (workEnd) {
    const endTime = new Date(workEnd.recorded_at).toLocaleTimeString('zh-CN', { 
      hour: '2-digit', 
      minute: '2-digit' 
    })
    message += `🏠 下班时间：${endTime}`
    
    if (workEnd.is_early) {
      message += ` (早退)`
    }
    message += '\n'
  } else {
    message += `🏠 下班时间：未打卡\n`
  }
  
  // 吃饭记录
  const eatRecords = work_records?.filter((r: any) => r.activity_code === 'eat') || []
  const hasEaten = eatRecords.length > 0
  message += `🍽️ 吃饭：${hasEaten ? '✅' : '❌'}\n`
  
  // 厕所统计
  const toiletCount = toilet_usage.usage_count || 0
  const toiletDuration = toilet_usage.total_duration_minutes || 0
  const isToiletExceeded = toiletCount > 3 || toiletDuration > 45 // 3次×15分钟
  
  message += `🚽 厕所次数：${toiletCount}/3 次\n`
  message += `⏱️ 厕所总时长：${toiletDuration} 分钟\n`
  message += `⚠️ 是否超时：${isToiletExceeded ? '✅ 超时' : '❌'}\n`
  
  // 备注
  if (isToiletExceeded) {
    message += `\n📝 备注：厕所使用超限`
  }
  
  return message
}

// 处理查看全组实时状态命令
export async function handleGroupStatusCommand(
  db: D1Database, 
  chatId: string, 
  lang: any
): Promise<string> {
  const statuses = await getGroupRealTimeStatus(db, chatId)
  
  if (statuses.length === 0) {
    return '📊 当前群组暂无活跃成员'
  }
  
  let message = '📊 群组实时状态\n\n'
  
  // 按状态分组
  const statusGroups = {
    working: statuses.filter(s => s.current_status === 'working'),
    toilet: statuses.filter(s => s.current_status === 'toilet'),
    eating: statuses.filter(s => s.current_status === 'eating'),
    resting: statuses.filter(s => s.current_status === 'resting'),
    off_duty: statuses.filter(s => s.current_status === 'off_duty')
  }
  
  if (statusGroups.working.length > 0) {
    message += `🏢 正在工作 (${statusGroups.working.length}人)：\n`
    statusGroups.working.forEach(s => {
      const duration = getStatusDuration(s.status_start_time)
      message += `  • ${s.name} - ${duration}\n`
    })
    message += '\n'
  }
  
  if (statusGroups.toilet.length > 0) {
    message += `🚽 厕所中 (${statusGroups.toilet.length}人)：\n`
    statusGroups.toilet.forEach(s => {
      const duration = getStatusDuration(s.status_start_time)
      const isOvertime = getStatusMinutes(s.status_start_time) > 15
      message += `  • ${s.name} - ${duration}${isOvertime ? ' ⚠️' : ''}\n`
    })
    message += '\n'
  }
  
  if (statusGroups.eating.length > 0) {
    message += `🍽️ 用餐中 (${statusGroups.eating.length}人)：\n`
    statusGroups.eating.forEach(s => {
      const duration = getStatusDuration(s.status_start_time)
      message += `  • ${s.name} - ${duration}\n`
    })
    message += '\n'
  }
  
  if (statusGroups.resting.length > 0) {
    message += `😴 休息中 (${statusGroups.resting.length}人)：\n`
    statusGroups.resting.forEach(s => {
      const duration = getStatusDuration(s.status_start_time)
      message += `  • ${s.name} - ${duration}\n`
    })
    message += '\n'
  }
  
  if (statusGroups.off_duty.length > 0) {
    message += `🏠 已下班 (${statusGroups.off_duty.length}人)：\n`
    statusGroups.off_duty.forEach(s => {
      const time = new Date(s.status_start_time).toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit'
      })
      message += `  • ${s.name} - ${time}\n`
    })
  }
  
  return message
}

// 计算状态持续时间
function getStatusDuration(startTime: string): string {
  const minutes = getStatusMinutes(startTime)
  
  if (minutes < 60) {
    return `${minutes}分钟`
  } else {
    const hours = Math.floor(minutes / 60)
    const remainingMinutes = minutes % 60
    return `${hours}小时${remainingMinutes}分钟`
  }
}

// 计算状态持续分钟数
function getStatusMinutes(startTime: string): number {
  const start = new Date(startTime)
  const now = new Date()
  return Math.floor((now.getTime() - start.getTime()) / (1000 * 60))
}

// 处理分配班次命令
export async function handleAssignShiftCommand(
  db: D1Database,
  chatId: string,
  text: string,
  lang: any
): Promise<string> {
  // 解析命令：分配 @username 上半场/下半场 [日期]
  const matches = text.match(/分配\s+[@]?(\w+)\s+(上半场|下半场)(?:\s+(\d{4}-\d{2}-\d{2}))?/)
  if (!matches) {
    return '❌ 命令格式错误\n正确格式：\n• 分配 @用户名 上半场\n• 分配 用户名 下半场 2025-09-20'
  }

  const username = matches[1]
  const shiftName = matches[2]
  const date = matches[3] || new Date().toISOString().split('T')[0]

  // 查找用户
  const user = await db
    .prepare('SELECT * FROM group_members WHERE chat_id = ? AND (username = ? OR first_name LIKE ?)')
    .bind(chatId, username, `%${username}%`)
    .first() as any

  if (!user) {
    return `❌ 未找到用户：${username}`
  }

  // 分配班次
  await db
    .prepare('INSERT OR REPLACE INTO employee_shifts (chat_id, user_id, shift_name, assigned_date) VALUES (?, ?, ?, ?)')
    .bind(chatId, user.user_id, shiftName, date)
    .run()

  return `✅ 已为 ${user.first_name || username} 分配 ${shiftName} (${date})`
}

// 处理管理员命令路由
export async function handleAdminCommands(
  db: D1Database,
  chatId: string,
  text: string,
  lang: any
): Promise<string | null> {
  const lowText = text.toLowerCase()

  // 查看员工详情
  if (text.startsWith('查看 ')) {
    return await handleEmployeeDetailsCommand(db, chatId, text, lang)
  }

  // 查看全组状态
  if (lowText.includes('全组状态') || lowText.includes('实时状态') || text === '状态') {
    return await handleGroupStatusCommand(db, chatId, lang)
  }

  // 分配班次
  if (text.startsWith('分配 ')) {
    return await handleAssignShiftCommand(db, chatId, text, lang)
  }

  return null
}