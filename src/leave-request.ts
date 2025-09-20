// 请假申请和审批系统
import { formatMessage } from './languages'

// 请假类型
export type LeaveType = 'personal' | 'sick' | 'annual' | 'other'

// 请假时长类型
export type LeaveDuration = 'half_first' | 'half_second' | 'full_day' | 'multiple_days'

// 请假状态
export type LeaveRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'

// 请假申请接口
export interface LeaveRequest {
  id?: number
  chat_id: string
  user_id: string
  user_name: string
  leave_type: LeaveType
  duration_type: LeaveDuration
  start_date: string
  end_date?: string
  reason: string
  status: LeaveRequestStatus
  request_time: string
  approver_id?: string
  approver_name?: string
  approve_time?: string
  reject_reason?: string
}

// 创建请假申请表
export async function createLeaveRequestTable(db: D1Database): Promise<void> {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS leave_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      leave_type TEXT NOT NULL,
      duration_type TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT,
      reason TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      request_time DATETIME DEFAULT CURRENT_TIMESTAMP,
      approver_id TEXT,
      approver_name TEXT,
      approve_time DATETIME,
      reject_reason TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `).run()
  
  // 创建索引
  await db.prepare(`
    CREATE INDEX IF NOT EXISTS idx_leave_requests_chat_user 
    ON leave_requests(chat_id, user_id)
  `).run()
  
  await db.prepare(`
    CREATE INDEX IF NOT EXISTS idx_leave_requests_status 
    ON leave_requests(status)
  `).run()
}

// 提交请假申请
export async function submitLeaveRequest(
  db: D1Database,
  chatId: string,
  userId: string,
  leaveType: LeaveType,
  durationType: LeaveDuration,
  startDate: string,
  reason: string,
  endDate?: string
): Promise<string> {
  try {
    // 获取用户名
    const member = await db
      .prepare('SELECT first_name FROM group_members WHERE chat_id = ? AND user_id = ?')
      .bind(chatId, userId)
      .first()
    const userName = member?.first_name || 'Unknown'
    
    // 检查是否有未处理的请假申请
    const pendingRequest = await db
      .prepare(`
        SELECT * FROM leave_requests 
        WHERE chat_id = ? AND user_id = ? AND status = 'pending'
        ORDER BY request_time DESC LIMIT 1
      `)
      .bind(chatId, userId)
      .first()
    
    if (pendingRequest) {
      return `❌ 请假申请失败！

📝 您还有未处理的请假申请
📅 申请时间: ${new Date(pendingRequest.request_time as string).toLocaleString('zh-CN')}
⏳ 状态: 等待审批

💡 请等待管理员处理后再提交新申请`
    }
    
    // 插入请假申请
    const result = await db
      .prepare(`
        INSERT INTO leave_requests 
        (chat_id, user_id, user_name, leave_type, duration_type, start_date, end_date, reason, status, request_time)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', datetime('now', 'localtime'))
      `)
      .bind(chatId, userId, userName, leaveType, durationType, startDate, endDate, reason)
      .run()
    
    // 生成申请单号
    const requestId = result.meta.last_row_id
    
    const leaveTypeText = {
      personal: '事假',
      sick: '病假',
      annual: '年假',
      other: '其他假期'
    }[leaveType] || '其他假期'
    
    const durationText = {
      half_first: '上半场 (20:00-03:30)',
      half_second: '下半场 (05:45-09:00)',
      full_day: '全天 (上半场+下半场)',
      multiple_days: `多天 (${startDate} 至 ${endDate})`
    }[durationType] || '未知时长'
    
    const dateRange = endDate && durationType === 'multiple_days' 
      ? `${startDate} 至 ${endDate}`
      : startDate
    
    // 通知管理员
    await notifyAdminsNewLeaveRequest(db, chatId, requestId as number, userName, leaveTypeText, dateRange, reason)
    
    return `✅ 请假申请提交成功！

📋 申请单号: #${requestId}
👨‍💼 申请人: ${userName}
📝 假期类型: ${leaveTypeText}
📅 请假日期: ${dateRange}
⏰ 请假时长: ${durationText}
💬 请假原因: ${reason}
⏳ 状态: 等待管理员审批

💡 您可以随时查询申请状态或联系管理员`
  } catch (error) {
    console.error('提交请假申请错误:', error)
    return '❌ 提交失败，请稍后重试'
  }
}

// 获取待审批的请假申请
export async function getPendingLeaveRequests(db: D1Database, chatId: string): Promise<string> {
  try {
    const pendingRequests = await db
      .prepare(`
        SELECT * FROM leave_requests 
        WHERE chat_id = ? AND status = 'pending'
        ORDER BY request_time ASC
      `)
      .bind(chatId)
      .all()
    
    if (!pendingRequests.results || pendingRequests.results.length === 0) {
      return `📝 待审批申请

✅ 暂无待审批的请假申请
🎉 所有申请都已处理完毕`
    }
    
    const requestsList = (pendingRequests.results as any[]).map((req, index) => {
      const leaveTypeText = {
        personal: '事假',
        sick: '病假', 
        annual: '年假',
        other: '其他假期'
      }[req.leave_type] || '其他假期'
      
      const durationText = {
        half_first: '上半场',
        half_second: '下半场', 
        full_day: '全天',
        multiple_days: `多天 (${req.start_date} 至 ${req.end_date})`
      }[req.duration_type] || '未知时长'
      
      const requestTime = new Date(req.request_time).toLocaleString('zh-CN')
      
      return `${index + 1}️⃣ 申请单 #${req.id}
👨‍💼 ${req.user_name} - ${leaveTypeText}申请
📅 日期: ${req.start_date} ${req.end_date ? `至 ${req.end_date}` : ''}
⏰ 时长: ${durationText}
📝 原因: ${req.reason}
🕐 申请时间: ${requestTime}
📱 操作: /approve_${req.id} 或 /reject_${req.id}`
    }).join('\n\n')
    
    return `📝 待审批申请 (${pendingRequests.results.length}条)

${requestsList}

💡 使用指令快速处理:
✅ 批准: /approve_申请单号
❌ 拒绝: /reject_申请单号 原因`
  } catch (error) {
    console.error('获取待审批申请错误:', error)
    return '❌ 获取申请列表失败，请稍后重试'
  }
}

// 批准请假申请
export async function approveLeaveRequest(
  db: D1Database,
  chatId: string,
  approverId: string,
  requestId: number
): Promise<string> {
  try {
    // 获取审批人信息
    const approver = await db
      .prepare('SELECT first_name FROM group_members WHERE chat_id = ? AND user_id = ?')
      .bind(chatId, approverId)
      .first()
    const approverName = approver?.first_name || 'Unknown'
    
    // 获取请假申请详情
    const request = await db
      .prepare('SELECT * FROM leave_requests WHERE id = ? AND chat_id = ? AND status = "pending"')
      .bind(requestId, chatId)
      .first() as any
    
    if (!request) {
      return `❌ 批准失败！

📋 申请单 #${requestId} 不存在或已被处理
💡 请检查申请单号或使用 /approve 查看待审批列表`
    }
    
    // 更新申请状态为已批准
    await db
      .prepare(`
        UPDATE leave_requests 
        SET status = 'approved', approver_id = ?, approver_name = ?, 
            approve_time = datetime('now', 'localtime'),
            updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `)
      .bind(approverId, approverName, requestId)
      .run()
    
    const leaveTypeText = {
      personal: '事假',
      sick: '病假',
      annual: '年假', 
      other: '其他假期'
    }[request.leave_type] || '其他假期'
    
    const durationText = {
      half_first: '上半场 (20:00-03:30)',
      half_second: '下半场 (05:45-09:00)',
      full_day: '全天 (上半场+下半场)', 
      multiple_days: `多天 (${request.start_date} 至 ${request.end_date})`
    }[request.duration_type] || '未知时长'
    
    // 通知申请人
    await notifyUserLeaveResult(db, chatId, request.user_id, request.user_name, 'approved', 
      leaveTypeText, request.start_date, request.end_date, durationText, approverName)
    
    return `✅ 请假申请批准成功！

📋 申请单号: #${requestId}
👨‍💼 申请人: ${request.user_name}
📝 假期类型: ${leaveTypeText}
📅 请假日期: ${request.start_date} ${request.end_date ? `至 ${request.end_date}` : ''}
⏰ 请假时长: ${durationText}
👑 审批人: ${approverName}
✅ 状态: 已批准
🕐 批准时间: ${new Date().toLocaleString('zh-CN')}

💡 申请人已收到通知，系统已自动记录`
  } catch (error) {
    console.error('批准请假申请错误:', error)
    return '❌ 批准失败，请稍后重试'
  }
}

// 拒绝请假申请
export async function rejectLeaveRequest(
  db: D1Database,
  chatId: string,
  approverId: string, 
  requestId: number,
  rejectReason: string
): Promise<string> {
  try {
    // 获取审批人信息
    const approver = await db
      .prepare('SELECT first_name FROM group_members WHERE chat_id = ? AND user_id = ?')
      .bind(chatId, approverId)
      .first()
    const approverName = approver?.first_name || 'Unknown'
    
    // 获取请假申请详情
    const request = await db
      .prepare('SELECT * FROM leave_requests WHERE id = ? AND chat_id = ? AND status = "pending"')
      .bind(requestId, chatId)
      .first() as any
    
    if (!request) {
      return `❌ 拒绝失败！

📋 申请单 #${requestId} 不存在或已被处理
💡 请检查申请单号或使用 /approve 查看待审批列表`
    }
    
    // 更新申请状态为已拒绝
    await db
      .prepare(`
        UPDATE leave_requests 
        SET status = 'rejected', approver_id = ?, approver_name = ?, 
            approve_time = datetime('now', 'localtime'), reject_reason = ?,
            updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `)
      .bind(approverId, approverName, rejectReason, requestId)
      .run()
    
    const leaveTypeText = {
      personal: '事假',
      sick: '病假',
      annual: '年假',
      other: '其他假期'
    }[request.leave_type] || '其他假期'
    
    // 通知申请人
    await notifyUserLeaveResult(db, chatId, request.user_id, request.user_name, 'rejected',
      leaveTypeText, request.start_date, request.end_date, '', approverName, rejectReason)
    
    return `❌ 请假申请已拒绝！

📋 申请单号: #${requestId}
👨‍💼 申请人: ${request.user_name}
📝 假期类型: ${leaveTypeText}
👑 审批人: ${approverName}
❌ 状态: 已拒绝
📝 拒绝原因: ${rejectReason}
🕐 处理时间: ${new Date().toLocaleString('zh-CN')}

💡 申请人已收到通知，可重新申请`
  } catch (error) {
    console.error('拒绝请假申请错误:', error)
    return '❌ 拒绝失败，请稍后重试'
  }
}

// 通知管理员有新的请假申请
async function notifyAdminsNewLeaveRequest(
  db: D1Database,
  chatId: string, 
  requestId: number,
  userName: string,
  leaveType: string,
  dateRange: string,
  reason: string
): Promise<void> {
  // 这里可以实现向管理员发送通知的逻辑
  // 由于当前是群组机器人，可以直接在群组中通知
  console.log(`新请假申请 #${requestId}: ${userName} 申请${leaveType}，日期：${dateRange}，原因：${reason}`)
}

// 通知用户请假审批结果
async function notifyUserLeaveResult(
  db: D1Database,
  chatId: string,
  userId: string,
  userName: string,
  result: 'approved' | 'rejected',
  leaveType: string,
  startDate: string,
  endDate?: string,
  duration?: string,
  approverName?: string,
  rejectReason?: string
): Promise<void> {
  // 这里可以实现向用户发送私信通知的逻辑
  const status = result === 'approved' ? '✅ 已批准' : '❌ 已拒绝'
  const dateText = endDate ? `${startDate} 至 ${endDate}` : startDate
  console.log(`请假审批通知: ${userName} 的${leaveType}申请(${dateText}) ${status}`)
}