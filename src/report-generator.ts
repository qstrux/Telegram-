// 管理员报表生成系统
import { formatMessage } from './languages'

// 报表类型
export type ReportType = 'daily' | 'weekly' | 'monthly' | 'custom' | 'realtime'

// 报表格式
export type ReportFormat = 'text' | 'csv' | 'excel' | 'json'

// 员工统计数据接口
export interface EmployeeStats {
  user_id: string
  user_name: string
  total_work_days: number
  total_work_hours: number
  total_late_count: number
  total_late_minutes: number
  total_leave_count: number
  total_leave_minutes: number
  total_overtime_count: number
  attendance_rate: number
  punctuality_rate: number
  avg_daily_leaves: number
  avg_leave_duration: number
}

// 生成实时状态报表
export async function generateRealtimeStatusReport(db: D1Database, chatId: string): Promise<string> {
  try {
    const currentTime = new Date()
    const timeStr = currentTime.toLocaleString('zh-CN')
    
    // 获取当前班次信息
    const hour = currentTime.getHours()
    const minute = currentTime.getMinutes()
    const timeInMinutes = hour * 60 + minute
    
    let currentShift = '⏰ 非工作时间'
    if (timeInMinutes >= 20 * 60 || timeInMinutes <= 3 * 60 + 30) {
      currentShift = '🌙 上半场 (20:00-03:30)'
    } else if (timeInMinutes >= 5 * 60 + 45 && timeInMinutes <= 9 * 60) {
      currentShift = '🌅 下半场 (05:45-09:00)'
    } else if (timeInMinutes > 3 * 60 + 30 && timeInMinutes < 5 * 60 + 45) {
      currentShift = '😴 休息时间 (03:30-05:45)'
    }
    
    // 获取所有员工的实时状态
    const statusQuery = await db
      .prepare(`
        SELECT 
          rs.user_id,
          gm.first_name as user_name,
          rs.current_status,
          rs.last_activity,
          rs.last_update,
          rs.leave_type,
          rs.overtime_minutes,
          rs.daily_leave_count
        FROM real_time_status rs
        JOIN group_members gm ON rs.chat_id = gm.chat_id AND rs.user_id = gm.user_id
        WHERE rs.chat_id = ?
        ORDER BY gm.first_name
      `)
      .bind(chatId)
      .all()
    
    const employees = statusQuery.results as any[]
    
    if (employees.length === 0) {
      return `📊 实时状态总览

⏰ 查询时间: ${timeStr}
${currentShift}

👥 暂无员工数据
💡 员工需要先进行打卡操作才能显示状态`
    }
    
    // 统计各状态人数
    const statusCounts = {
      working: 0,
      eating: 0,
      toilet: 0,
      smoking: 0,
      resting: 0,
      offline: 0,
      other: 0
    }
    
    const statusDetails: string[] = []
    const overtimeUsers: string[] = []
    const activeUsers: string[] = []
    
    employees.forEach(emp => {
      const status = emp.current_status || 'offline'
      statusCounts[status as keyof typeof statusCounts] = (statusCounts[status as keyof typeof statusCounts] || 0) + 1
      
      // 状态图标
      const statusIcon = {
        working: '🟢',
        eating: '🍽️',
        toilet: '🚽',
        smoking: '🚬',
        resting: '😴',
        offline: '📴',
        other: '📱'
      }[status] || '❓'
      
      const statusText = {
        working: '工作中',
        eating: '吃饭中',
        toilet: '厕所中',
        smoking: '抽烟中', 
        resting: '休息中',
        offline: '离线',
        other: '其他'
      }[status] || '未知'
      
      let overtimeInfo = ''
      if (emp.overtime_minutes > 0) {
        overtimeInfo = ` (超时${emp.overtime_minutes}分钟)`
        overtimeUsers.push(`   ${emp.user_name}: 超时${emp.overtime_minutes}分钟`)
      }
      
      const lastUpdateTime = emp.last_update ? 
        new Date(emp.last_update).toLocaleTimeString('zh-CN') : '未知'
      
      statusDetails.push(`${statusIcon} ${emp.user_name}: ${statusText}${overtimeInfo}`)
      
      if (status !== 'offline') {
        activeUsers.push(emp.user_name)
      }
    })
    
    // 生成统计信息
    const totalCount = employees.length
    const activeCount = activeUsers.length
    const workingCount = statusCounts.working
    const leavingCount = statusCounts.toilet + statusCounts.smoking + statusCounts.eating + statusCounts.other
    
    let summaryText = `📊 *实时状态总览*

⏰ 查询时间: ${timeStr}
${currentShift}

👥 *人员统计*:
📋 总人数: ${totalCount}人
🟢 在线: ${activeCount}人 (${Math.round(activeCount/totalCount*100)}%)
💼 工作中: ${workingCount}人
🚶‍♂️ 离开工位: ${leavingCount}人
📴 离线: ${statusCounts.offline}人`
    
    if (leavingCount > 0) {
      summaryText += `\n\n🚶‍♂️ *离开工位详情*:
🍽️ 吃饭: ${statusCounts.eating}人
🚽 厕所: ${statusCounts.toilet}人  
🚬 抽烟: ${statusCounts.smoking}人
📱 其他: ${statusCounts.other}人`
    }
    
    if (overtimeUsers.length > 0) {
      summaryText += `\n\n⚠️ *超时提醒* (${overtimeUsers.length}人):
${overtimeUsers.join('\n')}`
    }
    
    summaryText += `\n\n👥 *详细状态*:
${statusDetails.join('\n')}

💡 数据更新时间: ${timeStr}
📱 使用 /live_status 实时刷新`
    
    return summaryText
  } catch (error) {
    console.error('生成实时状态报表错误:', error)
    return '❌ 生成报表失败，请稍后重试'
  }
}

// 生成每日考勤报表
export async function generateDailyAttendanceReport(
  db: D1Database, 
  chatId: string, 
  targetDate?: string
): Promise<string> {
  try {
    const reportDate = targetDate || new Date().toISOString().split('T')[0]
    const dateStr = new Date(reportDate).toLocaleDateString('zh-CN')
    
    // 获取当日考勤数据
    const attendanceQuery = await db
      .prepare(`
        SELECT 
          gm.first_name as user_name,
          gm.user_id,
          das.checkin_time,
          das.checkout_time,
          das.work_minutes,
          das.break_count,
          das.break_minutes,
          das.leave_count,
          das.leave_minutes,
          das.overtime_count,
          das.is_late,
          das.late_minutes,
          das.is_early_leave,
          das.early_leave_minutes,
          lr.leave_type,
          lr.status as leave_status
        FROM group_members gm
        LEFT JOIN daily_attendance_summary das ON gm.chat_id = das.chat_id AND gm.user_id = das.user_id AND das.date = ?
        LEFT JOIN leave_requests lr ON das.leave_request_id = lr.id
        WHERE gm.chat_id = ?
        ORDER BY gm.first_name
      `)
      .bind(reportDate, chatId)
      .all()
    
    const employees = attendanceQuery.results as any[]
    
    if (employees.length === 0) {
      return `📋 每日考勤报表

📅 日期: ${dateStr}
👥 暂无员工数据

💡 请确保员工已加入群组并完成打卡`
    }
    
    // 统计数据
    let totalEmployees = employees.length
    let checkinCount = 0
    let checkoutCount = 0
    let lateCount = 0
    let earlyLeaveCount = 0
    let absentCount = 0
    let leaveCount = 0
    let totalWorkHours = 0
    let totalBreakTime = 0
    
    const detailedRecords: string[] = []
    
    employees.forEach((emp, index) => {
      let status = '📴 未打卡'
      let workTime = '0小时0分钟'
      let remarks = ''
      
      if (emp.leave_status === 'approved') {
        status = '🏥 请假'
        const leaveTypeText = {
          personal: '事假',
          sick: '病假',
          annual: '年假',
          other: '其他假期'
        }[emp.leave_type] || '请假'
        remarks = leaveTypeText
        leaveCount++
      } else if (emp.checkin_time) {
        checkinCount++
        
        if (emp.checkout_time) {
          checkoutCount++
          status = '✅ 正常'
          
          if (emp.is_late) {
            status = '⚠️ 迟到'
            lateCount++
            remarks += `迟到${emp.late_minutes}分钟 `
          }
          
          if (emp.is_early_leave) {
            status = '⚠️ 早退'
            earlyLeaveCount++
            remarks += `早退${emp.early_leave_minutes}分钟 `
          }
          
          const hours = Math.floor((emp.work_minutes || 0) / 60)
          const minutes = (emp.work_minutes || 0) % 60
          workTime = `${hours}小时${minutes}分钟`
          totalWorkHours += emp.work_minutes || 0
        } else {
          status = '❌ 未下班'
        }
        
        if (emp.overtime_count > 0) {
          remarks += `超时${emp.overtime_count}次 `
        }
        
        if (emp.leave_count > 0) {
          remarks += `离开${emp.leave_count}次 `
        }
      } else {
        absentCount++
      }
      
      const checkinTime = emp.checkin_time ? 
        new Date(emp.checkin_time).toLocaleTimeString('zh-CN') : '未打卡'
      const checkoutTime = emp.checkout_time ?
        new Date(emp.checkout_time).toLocaleTimeString('zh-CN') : '未打卡'
      
      detailedRecords.push(
        `${index + 1}. ${emp.user_name}
   ${status} | 工时: ${workTime}
   上班: ${checkinTime} | 下班: ${checkoutTime}${remarks ? `\n   备注: ${remarks.trim()}` : ''}`
      )
      
      totalBreakTime += emp.break_minutes || 0
    })
    
    const attendanceRate = totalEmployees > 0 ? Math.round((checkinCount / totalEmployees) * 100) : 0
    const completionRate = totalEmployees > 0 ? Math.round((checkoutCount / totalEmployees) * 100) : 0
    const punctualityRate = checkinCount > 0 ? Math.round(((checkinCount - lateCount) / checkinCount) * 100) : 0
    
    const avgWorkHours = checkinCount > 0 ? Math.round(totalWorkHours / checkinCount) : 0
    const avgWorkHoursText = `${Math.floor(avgWorkHours / 60)}小时${avgWorkHours % 60}分钟`
    
    return `📋 *每日考勤报表*

📅 日期: ${dateStr}
👥 总人数: ${totalEmployees}人

📊 *出勤统计*:
✅ 上班打卡: ${checkinCount}人 (${attendanceRate}%)
🏠 下班打卡: ${checkoutCount}人 (${completionRate}%)
⚠️ 迟到: ${lateCount}人
🏃‍♂️ 早退: ${earlyLeaveCount}人
❌ 旷工: ${absentCount}人
🏥 请假: ${leaveCount}人

📈 *统计指标*:
📊 出勤率: ${attendanceRate}%
⏰ 准时率: ${punctualityRate}%
💼 平均工时: ${avgWorkHoursText}

👥 *详细记录*:
${detailedRecords.join('\n\n')}

📝 报表生成时间: ${new Date().toLocaleString('zh-CN')}
💡 使用 /attendance_sheet 生成更多报表`
  } catch (error) {
    console.error('生成每日报表错误:', error)
    return '❌ 生成报表失败，请稍后重试'
  }
}

// 生成员工个人统计报表
export async function generateEmployeeStatsReport(
  db: D1Database,
  chatId: string,
  userId: string,
  startDate: string,
  endDate: string
): Promise<string> {
  try {
    // 获取员工基本信息
    const employee = await db
      .prepare('SELECT first_name FROM group_members WHERE chat_id = ? AND user_id = ?')
      .bind(chatId, userId)
      .first()
    
    if (!employee) {
      return '❌ 员工不存在或未加入群组'
    }
    
    const userName = employee.first_name as string
    
    // 获取统计数据
    const statsQuery = await db
      .prepare(`
        SELECT 
          COUNT(DISTINCT date) as work_days,
          SUM(CASE WHEN checkin_time IS NOT NULL THEN 1 ELSE 0 END) as attendance_days,
          SUM(work_minutes) as total_work_minutes,
          SUM(CASE WHEN is_late THEN 1 ELSE 0 END) as late_count,
          SUM(late_minutes) as total_late_minutes,
          SUM(leave_count) as total_leave_count,
          SUM(leave_minutes) as total_leave_minutes,
          SUM(overtime_count) as total_overtime_count,
          AVG(leave_count) as avg_daily_leaves,
          AVG(CASE WHEN leave_count > 0 THEN leave_minutes / leave_count ELSE 0 END) as avg_leave_duration
        FROM daily_attendance_summary
        WHERE chat_id = ? AND user_id = ? AND date BETWEEN ? AND ?
      `)
      .bind(chatId, userId, startDate, endDate)
      .first() as any
    
    // 获取请假记录
    const leaveQuery = await db
      .prepare(`
        SELECT 
          COUNT(*) as total_requests,
          SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) as approved_requests,
          SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) as rejected_requests,
          SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending_requests
        FROM leave_requests
        WHERE chat_id = ? AND user_id = ? AND start_date BETWEEN ? AND ?
      `)
      .bind(chatId, userId, startDate, endDate)
      .first() as any
    
    const workDays = statsQuery?.work_days || 0
    const attendanceDays = statsQuery?.attendance_days || 0
    const totalWorkMinutes = statsQuery?.total_work_minutes || 0
    const lateCount = statsQuery?.late_count || 0
    const totalLateMinutes = statsQuery?.total_late_minutes || 0
    const totalLeaveCount = statsQuery?.total_leave_count || 0
    const totalLeaveMinutes = statsQuery?.total_leave_minutes || 0
    const totalOvertimeCount = statsQuery?.total_overtime_count || 0
    const avgDailyLeaves = statsQuery?.avg_daily_leaves || 0
    const avgLeaveDuration = statsQuery?.avg_leave_duration || 0
    
    const attendanceRate = workDays > 0 ? Math.round((attendanceDays / workDays) * 100) : 0
    const punctualityRate = attendanceDays > 0 ? Math.round(((attendanceDays - lateCount) / attendanceDays) * 100) : 0
    
    const totalWorkHours = Math.floor(totalWorkMinutes / 60)
    const remainingMinutes = totalWorkMinutes % 60
    const avgWorkMinutes = attendanceDays > 0 ? Math.round(totalWorkMinutes / attendanceDays) : 0
    const avgWorkHours = Math.floor(avgWorkMinutes / 60)
    const avgWorkMins = avgWorkMinutes % 60
    
    const totalLeaveRequests = leaveQuery?.total_requests || 0
    const approvedRequests = leaveQuery?.approved_requests || 0
    const rejectedRequests = leaveQuery?.rejected_requests || 0
    const pendingRequests = leaveQuery?.pending_requests || 0
    
    const leaveApprovalRate = totalLeaveRequests > 0 ? Math.round((approvedRequests / totalLeaveRequests) * 100) : 0
    
    return `👨‍💼 *员工统计报表*

👤 员工: ${userName}
📅 统计期间: ${startDate} 至 ${endDate}

📊 *出勤统计*:
📅 工作日数: ${workDays}天
✅ 实际出勤: ${attendanceDays}天
📈 出勤率: ${attendanceRate}%
⏰ 准时率: ${punctualityRate}%

💼 *工时统计*:
🕒 总工时: ${totalWorkHours}小时${remainingMinutes}分钟
📊 平均日工时: ${avgWorkHours}小时${avgWorkMins}分钟

⚠️ *考勤问题*:
🔴 迟到次数: ${lateCount}次
⏱️ 迟到总时长: ${totalLateMinutes}分钟
⚠️ 超时次数: ${totalOvertimeCount}次

🚶‍♂️ *离开工位*:
📊 总离开次数: ${totalLeaveCount}次
⏱️ 总离开时长: ${Math.round(totalLeaveMinutes)}分钟
📈 平均每日离开: ${avgDailyLeaves.toFixed(1)}次
⏰ 平均离开时长: ${Math.round(avgLeaveDuration)}分钟/次

📝 *请假记录*:
📋 申请总数: ${totalLeaveRequests}次
✅ 已批准: ${approvedRequests}次
❌ 已拒绝: ${rejectedRequests}次
⏳ 待审批: ${pendingRequests}次
📊 批准率: ${leaveApprovalRate}%

🏆 *综合评价*:
${getPerformanceRating(attendanceRate, punctualityRate, avgDailyLeaves, totalOvertimeCount)}

📝 报表生成时间: ${new Date().toLocaleString('zh-CN')}`
  } catch (error) {
    console.error('生成员工统计报表错误:', error)
    return '❌ 生成报表失败，请稍后重试'
  }
}

// 获取绩效评级
function getPerformanceRating(
  attendanceRate: number,
  punctualityRate: number, 
  avgDailyLeaves: number,
  overtimeCount: number
): string {
  let score = 0
  
  // 出勤率评分 (40%)
  if (attendanceRate >= 98) score += 40
  else if (attendanceRate >= 95) score += 35
  else if (attendanceRate >= 90) score += 30
  else if (attendanceRate >= 85) score += 25
  else score += attendanceRate * 0.25
  
  // 准时率评分 (30%)
  if (punctualityRate >= 98) score += 30
  else if (punctualityRate >= 95) score += 25
  else if (punctualityRate >= 90) score += 20
  else if (punctualityRate >= 85) score += 15
  else score += punctualityRate * 0.15
  
  // 离开频率评分 (20%)
  if (avgDailyLeaves <= 1.5) score += 20
  else if (avgDailyLeaves <= 2.0) score += 15
  else if (avgDailyLeaves <= 2.5) score += 10
  else if (avgDailyLeaves <= 3.0) score += 5
  else score += 0
  
  // 超时情况评分 (10%)
  if (overtimeCount === 0) score += 10
  else if (overtimeCount <= 2) score += 8
  else if (overtimeCount <= 5) score += 5
  else if (overtimeCount <= 10) score += 2
  else score += 0
  
  if (score >= 90) return '🏆 优秀 - 表现卓越，值得表彰'
  else if (score >= 80) return '🥇 良好 - 表现良好，继续保持'
  else if (score >= 70) return '🥈 合格 - 基本达标，有改进空间'
  else if (score >= 60) return '🥉 待改进 - 需要关注和改进'
  else return '🔴 不合格 - 需要重点关注和帮助'
}