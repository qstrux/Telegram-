// 报表生成模块 - 支持夜班工作制
import { getCurrentShift } from './nightshift'

// 生成每日报表
export async function generateDailyReport(
  db: D1Database, 
  chatId: string, 
  date: string, 
  lang: string = 'zh'
): Promise<string> {
  try {
    // 获取群组信息
    const groupInfo = await db
      .prepare('SELECT chat_title FROM group_settings WHERE chat_id = ?')
      .bind(chatId)
      .first() as any

    const groupName = groupInfo?.chat_title || '未知群组'

    // 获取当日所有成员记录
    const memberRecords = await db
      .prepare(`
        SELECT DISTINCT
          gm.user_id,
          gm.first_name,
          es.shift_name
        FROM group_members gm
        LEFT JOIN employee_shifts es ON gm.chat_id = es.chat_id 
          AND gm.user_id = es.user_id 
          AND es.assigned_date = ?
        WHERE gm.chat_id = ? AND gm.is_active = TRUE
        ORDER BY gm.first_name
      `)
      .bind(date, chatId)
      .all()

    let report = `📊 考勤日报 - ${groupName}\n`
    report += `📅 日期：${date}\n`
    report += `⏰ 生成时间：${new Date().toLocaleString('zh-CN')}\n\n`

    const summary = {
      total_members: 0,
      present: 0,
      absent: 0,
      late: 0,
      early_leave: 0,
      toilet_overtime: 0
    }

    if (memberRecords.results && memberRecords.results.length > 0) {
      report += `👥 出勤明细：\n\n`

      for (const member of memberRecords.results) {
        const memberData = member as any
        summary.total_members++

        // 获取工作记录
        const workRecords = await db
          .prepare(`
            SELECT * FROM enhanced_attendance_records 
            WHERE chat_id = ? AND user_id = ? AND DATE(recorded_at) = ?
            ORDER BY recorded_at
          `)
          .bind(chatId, memberData.user_id, date)
          .all()

        // 获取厕所使用统计
        const toiletStats = await db
          .prepare(`
            SELECT * FROM toilet_limits 
            WHERE chat_id = ? AND user_id = ? AND date = ?
          `)
          .bind(chatId, memberData.user_id, date)
          .first() as any

        const workStart = workRecords.results?.find((r: any) => 
          r.activity_code === 'work' && r.action_type === 'start'
        )
        const workEnd = workRecords.results?.find((r: any) => 
          r.activity_code === 'work' && r.action_type === 'end'
        )
        const eatRecords = workRecords.results?.filter((r: any) => r.activity_code === 'eat') || []

        // 分析员工状态
        let status = '❌ 缺勤'
        let notes: string[] = []

        if (workStart) {
          summary.present++
          status = '✅ 正常'
          
          const startTime = new Date(workStart.recorded_at)
          const shift = memberData.shift_name || getCurrentShift()
          
          // 检查迟到（简化逻辑，实际应根据班次时间）
          if (shift === '上半场') {
            const expectedStart = new Date(date + 'T20:00:00')
            if (startTime > expectedStart) {
              const lateMinutes = Math.floor((startTime.getTime() - expectedStart.getTime()) / (1000 * 60))
              if (lateMinutes > 15) {
                summary.late++
                notes.push(`迟到${lateMinutes}分钟`)
              }
            }
          }
          
          // 检查早退
          if (workEnd) {
            const endTime = new Date(workEnd.recorded_at)
            if (shift === '上半场') {
              const expectedEnd = new Date(date + 'T03:30:00')
              expectedEnd.setDate(expectedEnd.getDate() + 1) // 跨天
              if (endTime < expectedEnd) {
                const earlyMinutes = Math.floor((expectedEnd.getTime() - endTime.getTime()) / (1000 * 60))
                if (earlyMinutes > 15) {
                  summary.early_leave++
                  notes.push(`早退${earlyMinutes}分钟`)
                }
              }
            }
          }
        } else {
          summary.absent++
        }

        // 厕所使用情况
        const toiletCount = toiletStats?.usage_count || 0
        const toiletDuration = toiletStats?.total_duration_minutes || 0
        const toiletExceeded = toiletStats?.is_exceeded || false

        if (toiletExceeded) {
          summary.toilet_overtime++
          notes.push('厕所超时')
        }

        // 吃饭情况
        const hasEaten = eatRecords.length > 0
        const eatStatus = hasEaten ? '✅' : '❌'

        report += `👤 ${memberData.first_name}\n`
        report += `   🎯 班次：${memberData.shift_name || '未分配'}\n`
        report += `   📊 状态：${status}\n`

        if (workStart) {
          const startTimeStr = new Date(workStart.recorded_at).toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit'
          })
          report += `   🏢 上班：${startTimeStr}\n`
        }

        if (workEnd) {
          const endTimeStr = new Date(workEnd.recorded_at).toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit'
          })
          report += `   🏠 下班：${endTimeStr}\n`
        }

        report += `   🍽️ 吃饭：${eatStatus}   🚽 厕所：${toiletCount}/3次   ⏱️ ${toiletDuration}分钟\n`

        if (notes.length > 0) {
          report += `   📝 备注：${notes.join('，')}\n`
        }
        report += '\n'
      }
    }

    // 添加汇总统计
    report += `📈 出勤统计：\n`
    report += `   👥 总人数：${summary.total_members}人\n`
    report += `   ✅ 出勤：${summary.present}人\n`
    report += `   ❌ 缺勤：${summary.absent}人\n`
    report += `   ⏰ 迟到：${summary.late}人\n`
    report += `   🏃 早退：${summary.early_leave}人\n`
    report += `   🚽 厕所超时：${summary.toilet_overtime}人\n`

    const attendanceRate = summary.total_members > 0 ? 
      ((summary.present / summary.total_members) * 100).toFixed(1) : '0'
    report += `   📊 出勤率：${attendanceRate}%\n`

    return report

  } catch (error) {
    console.error('生成日报错误:', error)
    return '❌ 生成日报失败，请稍后重试'
  }
}

// 生成月度报表
export async function generateMonthlyReport(
  db: D1Database,
  chatId: string,
  year: number,
  month: number,
  lang: string = 'zh'
): Promise<string> {
  try {
    // 获取群组信息
    const groupInfo = await db
      .prepare('SELECT chat_title FROM group_settings WHERE chat_id = ?')
      .bind(chatId)
      .first() as any

    const groupName = groupInfo?.chat_title || '未知群组'

    // 计算月份范围
    const startDate = `${year}-${month.toString().padStart(2, '0')}-01`
    const endDate = new Date(year, month, 0).toISOString().split('T')[0]

    let report = `📊 考勤月报 - ${groupName}\n`
    report += `📅 月份：${year}年${month}月\n`
    report += `⏰ 生成时间：${new Date().toLocaleString('zh-CN')}\n\n`

    // 获取月度成员统计
    const memberStats = await db
      .prepare(`
        SELECT 
          gm.user_id,
          gm.first_name,
          COUNT(DISTINCT CASE WHEN ear.activity_code = 'work' AND ear.action_type = 'start' THEN DATE(ear.recorded_at) END) as work_days,
          COUNT(DISTINCT CASE WHEN tl.is_exceeded = TRUE THEN tl.date END) as toilet_overtime_days,
          AVG(CASE WHEN ear.activity_code = 'work' AND ear.action_type = 'start' THEN 
            CAST(strftime('%s', datetime(ear.recorded_at, '+8 hours')) - strftime('%s', datetime(DATE(ear.recorded_at) || ' 20:00:00', '+8 hours')) AS FLOAT) / 60
            ELSE NULL END
          ) as avg_late_minutes
        FROM group_members gm
        LEFT JOIN enhanced_attendance_records ear ON gm.chat_id = ear.chat_id 
          AND gm.user_id = ear.user_id 
          AND DATE(ear.recorded_at) BETWEEN ? AND ?
        LEFT JOIN toilet_limits tl ON gm.chat_id = tl.chat_id 
          AND gm.user_id = tl.user_id 
          AND tl.date BETWEEN ? AND ?
        WHERE gm.chat_id = ? AND gm.is_active = TRUE
        GROUP BY gm.user_id, gm.first_name
        ORDER BY gm.first_name
      `)
      .bind(startDate, endDate, startDate, endDate, chatId)
      .all()

    // 计算工作日数（简化为30天）
    const totalWorkDays = new Date(year, month, 0).getDate()

    if (memberStats.results && memberStats.results.length > 0) {
      report += `👥 员工月度统计：\n\n`

      for (const member of memberStats.results) {
        const memberData = member as any
        const attendanceRate = ((memberData.work_days / totalWorkDays) * 100).toFixed(1)
        const avgLateMinutes = Math.round(memberData.avg_late_minutes || 0)

        report += `👤 ${memberData.first_name}\n`
        report += `   📅 出勤天数：${memberData.work_days}/${totalWorkDays}天\n`
        report += `   📊 出勤率：${attendanceRate}%\n`
        report += `   ⏰ 平均迟到：${avgLateMinutes}分钟\n`
        report += `   🚽 厕所超时天数：${memberData.toilet_overtime_days}天\n\n`
      }
    }

    // 整体月度统计
    const overallStats = await db
      .prepare(`
        SELECT 
          COUNT(DISTINCT DATE(ear.recorded_at)) as total_work_days,
          COUNT(DISTINCT ear.user_id) as active_employees,
          AVG(CASE WHEN ear.activity_code = 'work' AND ear.action_type = 'start' THEN 1.0 ELSE 0 END) as avg_attendance_rate
        FROM enhanced_attendance_records ear
        WHERE ear.chat_id = ? AND DATE(ear.recorded_at) BETWEEN ? AND ?
      `)
      .bind(chatId, startDate, endDate)
      .first() as any

    report += `📈 月度汇总：\n`
    report += `   📅 有记录工作日：${overallStats?.total_work_days || 0}天\n`
    report += `   👥 活跃员工数：${overallStats?.active_employees || 0}人\n`
    report += `   📊 整体出勤率：${((overallStats?.avg_attendance_rate || 0) * 100).toFixed(1)}%\n`

    return report

  } catch (error) {
    console.error('生成月报错误:', error)
    return '❌ 生成月报失败，请稍后重试'
  }
}

// 导出CSV报表
export async function exportCSVReport(
  db: D1Database,
  chatId: string,
  startDate: string,
  endDate: string
): Promise<string> {
  try {
    // CSV头部
    let csv = '日期,员工姓名,班次,上班时间,下班时间,工作时长(分钟),吃饭状态,厕所次数,厕所总时长(分钟),是否超时,备注\n'

    // 获取日期范围内的所有记录
    const records = await db
      .prepare(`
        SELECT DISTINCT
          DATE(ear.recorded_at) as work_date,
          gm.first_name,
          gm.user_id,
          es.shift_name
        FROM enhanced_attendance_records ear
        JOIN group_members gm ON ear.chat_id = gm.chat_id AND ear.user_id = gm.user_id
        LEFT JOIN employee_shifts es ON gm.chat_id = es.chat_id 
          AND gm.user_id = es.user_id 
          AND es.assigned_date = DATE(ear.recorded_at)
        WHERE ear.chat_id = ? 
          AND DATE(ear.recorded_at) BETWEEN ? AND ?
          AND ear.activity_code = 'work'
        ORDER BY work_date, gm.first_name
      `)
      .bind(chatId, startDate, endDate)
      .all()

    if (records.results) {
      for (const record of records.results) {
        const recordData = record as any
        const date = recordData.work_date
        const userId = recordData.user_id
        const name = recordData.first_name || 'Unknown'
        const shift = recordData.shift_name || '未分配'

        // 获取该员工该日的详细记录
        const dayRecords = await db
          .prepare(`
            SELECT * FROM enhanced_attendance_records
            WHERE chat_id = ? AND user_id = ? AND DATE(recorded_at) = ?
            ORDER BY recorded_at
          `)
          .bind(chatId, userId, date)
          .all()

        // 获取厕所统计
        const toiletStats = await db
          .prepare(`
            SELECT * FROM toilet_limits
            WHERE chat_id = ? AND user_id = ? AND date = ?
          `)
          .bind(chatId, userId, date)
          .first() as any

        // 分析记录
        const workStart = dayRecords.results?.find((r: any) => 
          r.activity_code === 'work' && r.action_type === 'start'
        )
        const workEnd = dayRecords.results?.find((r: any) => 
          r.activity_code === 'work' && r.action_type === 'end'
        )
        const eatRecords = dayRecords.results?.filter((r: any) => r.activity_code === 'eat') || []

        // 计算工作时长
        let workDuration = 0
        if (workStart && workEnd) {
          const startTime = new Date(workStart.recorded_at)
          const endTime = new Date(workEnd.recorded_at)
          workDuration = Math.round((endTime.getTime() - startTime.getTime()) / (1000 * 60))
        }

        // 格式化时间
        const startTimeStr = workStart ? 
          new Date(workStart.recorded_at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : ''
        const endTimeStr = workEnd ? 
          new Date(workEnd.recorded_at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : ''

        // 吃饭状态
        const eatStatus = eatRecords.length > 0 ? '是' : '否'

        // 厕所统计
        const toiletCount = toiletStats?.usage_count || 0
        const toiletDuration = toiletStats?.total_duration_minutes || 0
        const isToiletOvertime = toiletStats?.is_exceeded ? '是' : '否'

        // 备注
        const notes = []
        if (toiletStats?.is_exceeded) {
          notes.push('厕所超时')
        }
        if (workDuration > 540) { // 超过9小时
          notes.push('加班')
        }
        const notesStr = notes.join('，')

        // 添加CSV行（处理逗号转义）
        const csvRow = [
          date,
          name.replace(/,/g, '，'),
          shift.replace(/,/g, '，'),
          startTimeStr,
          endTimeStr,
          workDuration.toString(),
          eatStatus,
          toiletCount.toString(),
          toiletDuration.toString(),
          isToiletOvertime,
          notesStr.replace(/,/g, '，')
        ].join(',')

        csv += csvRow + '\n'
      }
    }

    return csv

  } catch (error) {
    console.error('导出CSV错误:', error)
    throw error
  }
}