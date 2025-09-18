// 报表生成模块

import { getLanguage, formatMessage } from './languages'

export interface AttendanceStats {
  date: string
  total_members: number
  work_started: number
  work_ended: number
  late_count: number
  early_leave_count: number
  absent_count: number
  activities_summary: Record<string, number>
}

export interface MemberDayStats {
  user_id: string
  name: string
  work_start?: string
  work_end?: string
  work_duration?: number
  activities: Array<{
    activity: string
    count: number
    total_duration: number
  }>
  status: 'normal' | 'late' | 'early' | 'absent' | 'overtime'
  late_minutes?: number
  early_leave_minutes?: number
}

// 生成每日统计报表
export async function generateDailyReport(
  db: D1Database,
  chatId: string,
  date: string,
  langCode: string = 'zh'
): Promise<string> {
  const lang = getLanguage(langCode)
  
  try {
    // 获取群组设置
    const groupSettings = await db
      .prepare('SELECT * FROM group_settings WHERE chat_id = ?')
      .bind(chatId)
      .first()

    // 获取所有成员
    const members = await db
      .prepare('SELECT user_id, first_name, last_name FROM group_members WHERE chat_id = ? AND is_active = TRUE')
      .bind(chatId)
      .all()

    if (!members.results || members.results.length === 0) {
      return '❌ 群组中没有活跃成员'
    }

    // 获取当日统计数据
    const stats = await calculateDayStats(db, chatId, date)
    
    let report = `📊 考勤日报 - ${date}\n`
    report += `🏢 群组: ${groupSettings?.chat_title || '未命名群组'}\n\n`
    
    // 总体统计
    report += `📈 总体概况:\n`
    report += `👥 总人数: ${stats.total_members}\n`
    report += `✅ 已上班: ${stats.work_started} (${((stats.work_started / stats.total_members) * 100).toFixed(1)}%)\n`
    report += `🏁 已下班: ${stats.work_ended} (${((stats.work_ended / stats.total_members) * 100).toFixed(1)}%)\n`
    report += `⚠️ 迟到: ${stats.late_count}\n`
    report += `🏃 早退: ${stats.early_leave_count}\n`
    report += `❌ 缺勤: ${stats.absent_count}\n\n`

    // 活动统计
    if (Object.keys(stats.activities_summary).length > 0) {
      report += `🎯 活动统计:\n`
      for (const [activity, count] of Object.entries(stats.activities_summary)) {
        const activityName = getActivityName(activity, langCode)
        report += `${getActivityEmoji(activity)} ${activityName}: ${count}次\n`
      }
      report += '\n'
    }

    // 获取详细成员数据
    const memberStats = await getMemberDayStats(db, chatId, date)
    
    report += `📋 详细考勤:\n`
    for (const member of memberStats) {
      report += `\n👤 ${member.name}:\n`
      
      if (member.work_start) {
        report += `  🟢 上班: ${formatTime(member.work_start)}`
        if (member.late_minutes && member.late_minutes > 0) {
          report += ` (迟到${member.late_minutes}分钟)`
        }
        report += '\n'
      }
      
      if (member.work_end) {
        report += `  🔴 下班: ${formatTime(member.work_end)}`
        if (member.early_leave_minutes && member.early_leave_minutes > 0) {
          report += ` (早退${member.early_leave_minutes}分钟)`
        }
        report += '\n'
      }
      
      if (member.work_duration) {
        const hours = Math.floor(member.work_duration / 60)
        const minutes = member.work_duration % 60
        report += `  ⏱ 工作时长: ${hours}小时${minutes}分钟\n`
      }
      
      // 活动统计
      if (member.activities.length > 0) {
        report += `  📝 活动: `
        const activityTexts = member.activities.map(a => 
          `${getActivityName(a.activity, langCode)}${a.count}次`
        )
        report += activityTexts.join(', ') + '\n'
      }
      
      if (!member.work_start && !member.work_end) {
        report += `  ❌ 缺勤\n`
      }
    }

    return report

  } catch (error) {
    console.error('生成日报错误:', error)
    return '❌ 生成报表失败，请稍后重试'
  }
}

// 生成月度统计报表
export async function generateMonthlyReport(
  db: D1Database,
  chatId: string,
  year: number,
  month: number,
  langCode: string = 'zh'
): Promise<string> {
  const lang = getLanguage(langCode)
  
  try {
    const startDate = `${year}-${month.toString().padStart(2, '0')}-01`
    const endDate = `${year}-${month.toString().padStart(2, '0')}-31`
    
    // 获取群组设置
    const groupSettings = await db
      .prepare('SELECT * FROM group_settings WHERE chat_id = ?')
      .bind(chatId)
      .first()

    // 获取月度统计数据
    const monthlyStats = await db.prepare(`
      SELECT 
        DATE(recorded_at) as date,
        COUNT(DISTINCT CASE WHEN activity_code = 'work' AND action_type = 'start' THEN user_id END) as work_started,
        COUNT(DISTINCT CASE WHEN activity_code = 'work' AND action_type = 'end' THEN user_id END) as work_ended
      FROM enhanced_attendance_records 
      WHERE chat_id = ? AND DATE(recorded_at) BETWEEN ? AND ?
      GROUP BY DATE(recorded_at)
      ORDER BY DATE(recorded_at)
    `).bind(chatId, startDate, endDate).all()

    // 获取成员月度统计
    const memberMonthlyStats = await db.prepare(`
      SELECT 
        gm.user_id,
        gm.first_name,
        COUNT(DISTINCT CASE WHEN ear.activity_code = 'work' AND ear.action_type = 'start' THEN DATE(ear.recorded_at) END) as work_days,
        COUNT(DISTINCT CASE WHEN ear.activity_code = 'work' AND ear.action_type = 'start' AND ear.is_late = TRUE THEN DATE(ear.recorded_at) END) as late_days,
        AVG(
          CASE WHEN ear.activity_code = 'work' AND ear.action_type = 'end' THEN 
            (JULIANDAY(ear.recorded_at) - JULIANDAY(
              (SELECT recorded_at FROM enhanced_attendance_records ear2 
               WHERE ear2.chat_id = ear.chat_id AND ear2.user_id = ear.user_id 
               AND ear2.activity_code = 'work' AND ear2.action_type = 'start'
               AND DATE(ear2.recorded_at) = DATE(ear.recorded_at)
               LIMIT 1)
            )) * 24 * 60
          END
        ) as avg_work_minutes
      FROM group_members gm
      LEFT JOIN enhanced_attendance_records ear ON gm.chat_id = ear.chat_id AND gm.user_id = ear.user_id
        AND DATE(ear.recorded_at) BETWEEN ? AND ?
      WHERE gm.chat_id = ? AND gm.is_active = TRUE
      GROUP BY gm.user_id, gm.first_name
      ORDER BY gm.first_name
    `).bind(startDate, endDate, chatId).all()

    let report = `📊 考勤月报 - ${year}年${month}月\n`
    report += `🏢 群组: ${groupSettings?.chat_title || '未命名群组'}\n\n`

    // 每日统计概览
    if (monthlyStats.results && monthlyStats.results.length > 0) {
      report += `📅 每日考勤概览:\n`
      for (const day of monthlyStats.results) {
        const dayData = day as any
        const date = new Date(dayData.date).getDate()
        report += `${date}日: 上班${dayData.work_started}人 下班${dayData.work_ended}人\n`
      }
      report += '\n'
    }

    // 成员月度统计
    if (memberMonthlyStats.results && memberMonthlyStats.results.length > 0) {
      report += `👥 成员月度统计:\n`
      for (const member of memberMonthlyStats.results) {
        const memberData = member as any
        report += `\n👤 ${memberData.first_name}:\n`
        report += `  📅 出勤天数: ${memberData.work_days || 0}天\n`
        if (memberData.late_days > 0) {
          report += `  ⚠️ 迟到天数: ${memberData.late_days}天\n`
        }
        if (memberData.avg_work_minutes) {
          const avgHours = Math.floor(memberData.avg_work_minutes / 60)
          const avgMinutes = Math.round(memberData.avg_work_minutes % 60)
          report += `  ⏱ 平均工作时长: ${avgHours}小时${avgMinutes}分钟\n`
        }
      }
    }

    return report

  } catch (error) {
    console.error('生成月报错误:', error)
    return '❌ 生成月报失败，请稍后重试'
  }
}

// 计算单日统计
async function calculateDayStats(db: D1Database, chatId: string, date: string): Promise<AttendanceStats> {
  // 获取总成员数
  const totalMembers = await db
    .prepare('SELECT COUNT(*) as count FROM group_members WHERE chat_id = ? AND is_active = TRUE')
    .bind(chatId)
    .first()

  // 获取当日上班人数
  const workStarted = await db
    .prepare('SELECT COUNT(DISTINCT user_id) as count FROM enhanced_attendance_records WHERE chat_id = ? AND activity_code = "work" AND action_type = "start" AND DATE(recorded_at) = ?')
    .bind(chatId, date)
    .first()

  // 获取当日下班人数  
  const workEnded = await db
    .prepare('SELECT COUNT(DISTINCT user_id) as count FROM enhanced_attendance_records WHERE chat_id = ? AND activity_code = "work" AND action_type = "end" AND DATE(recorded_at) = ?')
    .bind(chatId, date)
    .first()

  // 获取迟到人数
  const lateCount = await db
    .prepare('SELECT COUNT(DISTINCT user_id) as count FROM enhanced_attendance_records WHERE chat_id = ? AND activity_code = "work" AND action_type = "start" AND is_late = TRUE AND DATE(recorded_at) = ?')
    .bind(chatId, date)
    .first()

  // 获取早退人数
  const earlyLeaveCount = await db
    .prepare('SELECT COUNT(DISTINCT user_id) as count FROM enhanced_attendance_records WHERE chat_id = ? AND activity_code = "work" AND action_type = "end" AND is_early = TRUE AND DATE(recorded_at) = ?')
    .bind(chatId, date)
    .first()

  // 获取活动统计
  const activities = await db
    .prepare('SELECT activity_code, COUNT(*) as count FROM enhanced_attendance_records WHERE chat_id = ? AND activity_code != "work" AND action_type = "start" AND DATE(recorded_at) = ? GROUP BY activity_code')
    .bind(chatId, date)
    .all()

  const activitiesSummary: Record<string, number> = {}
  if (activities.results) {
    for (const activity of activities.results) {
      const activityData = activity as any
      activitiesSummary[activityData.activity_code] = activityData.count
    }
  }

  const total = totalMembers?.count || 0
  const started = workStarted?.count || 0
  const ended = workEnded?.count || 0

  return {
    date,
    total_members: total,
    work_started: started,
    work_ended: ended,
    late_count: lateCount?.count || 0,
    early_leave_count: earlyLeaveCount?.count || 0,
    absent_count: Math.max(0, total - started),
    activities_summary: activitiesSummary
  }
}

// 获取成员单日详细统计
async function getMemberDayStats(db: D1Database, chatId: string, date: string): Promise<MemberDayStats[]> {
  const members = await db
    .prepare(`
      SELECT 
        gm.user_id,
        gm.first_name,
        MIN(CASE WHEN ear.activity_code = 'work' AND ear.action_type = 'start' THEN ear.recorded_at END) as work_start,
        MAX(CASE WHEN ear.activity_code = 'work' AND ear.action_type = 'end' THEN ear.recorded_at END) as work_end,
        MAX(CASE WHEN ear.activity_code = 'work' AND ear.action_type = 'start' AND ear.is_late = TRUE THEN ear.late_minutes END) as late_minutes,
        MAX(CASE WHEN ear.activity_code = 'work' AND ear.action_type = 'end' AND ear.is_early = TRUE THEN ear.early_leave_minutes END) as early_leave_minutes
      FROM group_members gm
      LEFT JOIN enhanced_attendance_records ear ON gm.chat_id = ear.chat_id AND gm.user_id = ear.user_id 
        AND DATE(ear.recorded_at) = ?
      WHERE gm.chat_id = ? AND gm.is_active = TRUE
      GROUP BY gm.user_id, gm.first_name
      ORDER BY gm.first_name
    `)
    .bind(date, chatId)
    .all()

  const result: MemberDayStats[] = []

  if (members.results) {
    for (const member of members.results) {
      const memberData = member as any
      
      // 获取用户活动统计
      const activities = await db
        .prepare(`
          SELECT activity_code, COUNT(*) as count, 
                 COALESCE(SUM(duration_minutes), 0) as total_duration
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
            count: activityData.count,
            total_duration: activityData.total_duration
          })
        }
      }

      // 计算工作时长
      let workDuration = 0
      if (memberData.work_start && memberData.work_end) {
        const start = new Date(memberData.work_start)
        const end = new Date(memberData.work_end)
        workDuration = Math.round((end.getTime() - start.getTime()) / (1000 * 60))
      }

      // 确定状态
      let status: MemberDayStats['status'] = 'normal'
      if (!memberData.work_start) {
        status = 'absent'
      } else if (memberData.late_minutes > 0) {
        status = 'late'
      } else if (memberData.early_leave_minutes > 0) {
        status = 'early'
      } else if (workDuration > 480) { // 超过8小时
        status = 'overtime'
      }

      result.push({
        user_id: memberData.user_id,
        name: memberData.first_name || 'Unknown',
        work_start: memberData.work_start,
        work_end: memberData.work_end,
        work_duration: workDuration > 0 ? workDuration : undefined,
        activities: memberActivities,
        status,
        late_minutes: memberData.late_minutes || undefined,
        early_leave_minutes: memberData.early_leave_minutes || undefined
      })
    }
  }

  return result
}

// 工具函数
function getActivityName(code: string, langCode: string): string {
  const lang = getLanguage(langCode)
  return lang.activities[code as keyof typeof lang.activities] || code
}

function getActivityEmoji(code: string): string {
  const emojiMap: Record<string, string> = {
    eat: '🍽️',
    wc: '🚽',
    smoke: '🚬',
    other: '📝',
    back: '💺'
  }
  return emojiMap[code] || '📝'
}

function formatTime(dateStr: string): string {
  return new Date(dateStr).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit'
  })
}

// 导出CSV格式报表
export async function exportCSVReport(
  db: D1Database,
  chatId: string,
  startDate: string,
  endDate: string
): Promise<string> {
  try {
    const records = await db.prepare(`
      SELECT 
        gm.first_name as name,
        DATE(ear.recorded_at) as date,
        ear.activity_code,
        ear.action_type,
        ear.recorded_at,
        ear.duration_minutes,
        ear.is_late,
        ear.is_early
      FROM enhanced_attendance_records ear
      JOIN group_members gm ON ear.chat_id = gm.chat_id AND ear.user_id = gm.user_id
      WHERE ear.chat_id = ? AND DATE(ear.recorded_at) BETWEEN ? AND ?
      ORDER BY gm.first_name, ear.recorded_at
    `).bind(chatId, startDate, endDate).all()

    let csv = '姓名,日期,活动,动作,时间,持续时间(分钟),迟到,早退\n'
    
    if (records.results) {
      for (const record of records.results) {
        const r = record as any
        csv += `${r.name},${r.date},${r.activity_code},${r.action_type},${r.recorded_at},${r.duration_minutes || ''},${r.is_late ? '是' : '否'},${r.is_early ? '是' : '否'}\n`
      }
    }

    return csv
  } catch (error) {
    console.error('导出CSV错误:', error)
    throw new Error('导出失败')
  }
}