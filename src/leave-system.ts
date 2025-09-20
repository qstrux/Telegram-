// 离开工位管理系统
import { formatMessage } from './languages'

// 离开工位状态类型
export interface LeaveStatus {
  user_id: string
  user_name: string
  leave_time: string
  return_time?: string
  duration_minutes?: number
  leave_type: 'toilet' | 'smoke' | 'other'
  is_overtime: boolean
}

// 检查当前离开工位的人数
export async function getCurrentLeavingCount(db: D1Database, chatId: string): Promise<LeaveStatus[]> {
  const currentLeavers = await db
    .prepare(`
      SELECT 
        r.user_id,
        gm.first_name as user_name,
        r.recorded_at as leave_time,
        r.activity_code as leave_type
      FROM enhanced_attendance_records r
      JOIN group_members gm ON r.chat_id = gm.chat_id AND r.user_id = gm.user_id
      WHERE r.chat_id = ? 
      AND DATE(r.recorded_at) = DATE('now', 'localtime')
      AND r.action_type = 'start'
      AND r.activity_code IN ('toilet', 'smoke', 'other')
      AND r.id NOT IN (
        SELECT r1.id 
        FROM enhanced_attendance_records r1 
        JOIN enhanced_attendance_records r2 
        ON r1.chat_id = r2.chat_id 
        AND r1.user_id = r2.user_id 
        AND r1.activity_code = r2.activity_code
        AND r2.action_type = 'end' 
        AND r2.recorded_at > r1.recorded_at
        WHERE r1.chat_id = ? 
        AND DATE(r1.recorded_at) = DATE('now', 'localtime')
        AND r1.action_type = 'start'
      )
      ORDER BY r.recorded_at DESC
    `)
    .bind(chatId, chatId)
    .all()
  
  return (currentLeavers.results as any[]).map(record => {
    const leaveTime = new Date(record.leave_time)
    const now = new Date()
    const durationMinutes = Math.round((now.getTime() - leaveTime.getTime()) / (1000 * 60))
    
    return {
      user_id: record.user_id,
      user_name: record.user_name,
      leave_time: record.leave_time,
      duration_minutes: durationMinutes,
      leave_type: record.leave_type,
      is_overtime: durationMinutes > 15
    }
  })
}

// 请求离开工位
export async function requestLeave(
  db: D1Database, 
  chatId: string, 
  userId: string, 
  leaveType: 'toilet' | 'smoke' | 'other',
  lang: any
): Promise<string> {
  try {
    // 获取用户名
    const member = await db
      .prepare('SELECT first_name FROM group_members WHERE chat_id = ? AND user_id = ?')
      .bind(chatId, userId)
      .first()
    const userName = member?.first_name || 'Unknown'
    
    // 检查用户是否已经在工作状态
    const workStart = await db
      .prepare(`
        SELECT * FROM enhanced_attendance_records 
        WHERE chat_id = ? AND user_id = ? AND activity_code = 'work' 
        AND action_type = 'start' AND DATE(recorded_at) = DATE('now', 'localtime')
      `)
      .bind(chatId, userId)
      .first()
    
    if (!workStart) {
      return formatMessage('❌ {name} 请先进行上班打卡！', { name: userName })
    }
    
    // 检查用户是否已经离开工位
    const currentUserLeave = await db
      .prepare(`
        SELECT * FROM enhanced_attendance_records 
        WHERE chat_id = ? AND user_id = ? 
        AND DATE(recorded_at) = DATE('now', 'localtime')
        AND action_type = 'start'
        AND activity_code IN ('toilet', 'smoke', 'other')
        AND id NOT IN (
          SELECT r1.id 
          FROM enhanced_attendance_records r1 
          JOIN enhanced_attendance_records r2 
          ON r1.chat_id = r2.chat_id 
          AND r1.user_id = r2.user_id 
          AND r1.activity_code = r2.activity_code
          AND r2.action_type = 'end' 
          AND r2.recorded_at > r1.recorded_at
          WHERE r1.chat_id = ? 
          AND DATE(r1.recorded_at) = DATE('now', 'localtime')
          AND r1.action_type = 'start'
        )
      `)
      .bind(chatId, userId, chatId)
      .first()
    
    if (currentUserLeave) {
      return formatMessage('❌ {name} 您已经离开工位，请先发送 /回来', { name: userName })
    }
    
    // 检查当前离开工位的人数
    const currentLeavers = await getCurrentLeavingCount(db, chatId)
    
    if (currentLeavers.length >= 2) {
      const leaversList = currentLeavers.map(leaver => {
        const duration = Math.round((new Date().getTime() - new Date(leaver.leave_time).getTime()) / (1000 * 60))
        return `   - ${leaver.user_name}: ${new Date(leaver.leave_time).toLocaleTimeString('zh-CN').substring(0, 5)} (已${duration}分钟)`
      }).join('\n')
      
      return `❌ 离开工位失败！

🚫 当前已有2人离开工位
👥 离开人员: ${currentLeavers.map(l => l.user_name).join('、')}
⏰ 离开时间: 
${leaversList}

🔴 指令无效，请等待他人返回后再尝试`
    }
    
    // 记录离开工位
    await db
      .prepare(`
        INSERT INTO enhanced_attendance_records 
        (chat_id, user_id, activity_code, action_type, recorded_at) 
        VALUES (?, ?, ?, 'start', datetime('now', 'localtime'))
      `)
      .bind(chatId, userId, leaveType)
      .run()
    
    // 更新实时状态
    await db
      .prepare(`
        INSERT OR REPLACE INTO real_time_status 
        (chat_id, user_id, current_status, last_activity, last_update)
        VALUES (?, ?, ?, ?, datetime('now', 'localtime'))
      `)
      .bind(chatId, userId, leaveType, `${leaveType}_start`)
      .run()
    
    const leaveTypeText = {
      toilet: '🚽 上厕所',
      smoke: '🚬 抽烟',
      other: '📱 其他事务'
    }[leaveType] || '其他'
    
    const remainingCount = 3 - (currentLeavers.length + 1)
    const currentLeaversText = currentLeavers.length > 0 
      ? `\n👥 当前离开: ${[...currentLeavers.map(l => l.user_name), userName].join('、')}`
      : `\n👥 当前离开: ${userName}`
    
    return `✅ 离开工位登记成功！

👨‍💼 员工: ${userName}
${leaveTypeText}
⏰ 离开时间: ${new Date().toLocaleTimeString('zh-CN')}
⌛ 限时: 15分钟内返回
📊 剩余离开名额: ${remainingCount}/2个${currentLeaversText}

💡 完成后请及时发送 /回来`
  } catch (error) {
    console.error('离开工位错误:', error)
    return '❌ 系统错误，请稍后重试'
  }
}

// 返回工位
export async function returnToWork(
  db: D1Database, 
  chatId: string, 
  userId: string,
  lang: any
): Promise<string> {
  try {
    // 获取用户名
    const member = await db
      .prepare('SELECT first_name FROM group_members WHERE chat_id = ? AND user_id = ?')
      .bind(chatId, userId)
      .first()
    const userName = member?.first_name || 'Unknown'
    
    // 查找用户最近的离开记录
    const leaveRecord = await db
      .prepare(`
        SELECT * FROM enhanced_attendance_records 
        WHERE chat_id = ? AND user_id = ? 
        AND DATE(recorded_at) = DATE('now', 'localtime')
        AND action_type = 'start'
        AND activity_code IN ('toilet', 'smoke', 'other')
        AND id NOT IN (
          SELECT r1.id 
          FROM enhanced_attendance_records r1 
          JOIN enhanced_attendance_records r2 
          ON r1.chat_id = r2.chat_id 
          AND r1.user_id = r2.user_id 
          AND r1.activity_code = r2.activity_code
          AND r2.action_type = 'end' 
          AND r2.recorded_at > r1.recorded_at
          WHERE r1.chat_id = ? 
          AND DATE(r1.recorded_at) = DATE('now', 'localtime')
          AND r1.action_type = 'start'
        )
        ORDER BY recorded_at DESC
        LIMIT 1
      `)
      .bind(chatId, userId, chatId)
      .first() as any
    
    if (!leaveRecord) {
      return formatMessage('❌ {name} 您当前没有离开工位记录', { name: userName })
    }
    
    // 记录返回工位
    await db
      .prepare(`
        INSERT INTO enhanced_attendance_records 
        (chat_id, user_id, activity_code, action_type, recorded_at) 
        VALUES (?, ?, ?, 'end', datetime('now', 'localtime'))
      `)
      .bind(chatId, userId, leaveRecord.activity_code)
      .run()
    
    // 更新实时状态为工作中
    await db
      .prepare(`
        INSERT OR REPLACE INTO real_time_status 
        (chat_id, user_id, current_status, last_activity, last_update)
        VALUES (?, ?, 'working', 'work_continue', datetime('now', 'localtime'))
      `)
      .bind(chatId, userId)
      .run()
    
    // 计算离开时长
    const leaveTime = new Date(leaveRecord.recorded_at)
    const returnTime = new Date()
    const duration = Math.round((returnTime.getTime() - leaveTime.getTime()) / (1000 * 60))
    
    const leaveTypeText = {
      toilet: '🚽 上厕所',
      smoke: '🚬 抽烟',
      other: '📱 其他事务'
    }[leaveRecord.activity_code] || '其他'
    
    const overtimeWarning = duration > 15 
      ? '\n⚠️ 超时提醒: 离开时间超过15分钟，请注意工作纪律'
      : ''
    
    return `✅ 返回工位成功！

👨‍💼 员工: ${userName}
${leaveTypeText} 结束
⏰ 返回时间: ${returnTime.toLocaleTimeString('zh-CN')}
⌛ 离开时长: ${duration}分钟${overtimeWarning}

💼 当前状态: 工作中`
  } catch (error) {
    console.error('返回工位错误:', error)
    return '❌ 系统错误，请稍后重试'
  }
}

// 获取实时离开状态
export async function getLiveLeaveStatus(db: D1Database, chatId: string): Promise<string> {
  try {
    const currentLeavers = await getCurrentLeavingCount(db, chatId)
    const currentTime = new Date().toLocaleTimeString('zh-CN')
    
    if (currentLeavers.length === 0) {
      return `📊 离开工位状态

⏰ 当前时间: ${currentTime}
👥 当前离开人数: 0/2人
🟢 所有员工都在工位`
    }
    
    const leaversList = currentLeavers.map(leaver => {
      const duration = leaver.duration_minutes || 0
      const status = duration > 15 ? '🔴 超时' : '🟢 正常'
      const leaveTypeText = {
        toilet: '🚽 上厕所',
        smoke: '🚬 抽烟',
        other: '📱 其他事务'
      }[leaver.leave_type] || '其他'
      
      return `   ${status} ${leaver.user_name}: ${leaveTypeText}\n      离开时间: ${new Date(leaver.leave_time).toLocaleTimeString('zh-CN')} (已${duration}分钟)`
    }).join('\n')
    
    return `📊 离开工位状态

⏰ 当前时间: ${currentTime}
👥 当前离开人数: ${currentLeavers.length}/2人
📊 剩余名额: ${2 - currentLeavers.length}个

🚶‍♂️ 离开人员详情:
${leaversList}

💡 超过15分钟将标记为超时`
  } catch (error) {
    console.error('获取离开状态错误:', error)
    return '❌ 获取状态失败，请稍后重试'
  }
}