-- 请假申请系统数据表
CREATE TABLE IF NOT EXISTS leave_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  leave_type TEXT NOT NULL, -- 'personal', 'sick', 'annual', 'other'
  duration_type TEXT NOT NULL, -- 'half_first', 'half_second', 'full_day', 'multiple_days'
  start_date TEXT NOT NULL,
  end_date TEXT,
  reason TEXT NOT NULL,
  status TEXT DEFAULT 'pending', -- 'pending', 'approved', 'rejected', 'cancelled'
  request_time DATETIME DEFAULT CURRENT_TIMESTAMP,
  approver_id TEXT,
  approver_name TEXT,
  approve_time DATETIME,
  reject_reason TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 离开工位追踪表 (增强版)
CREATE TABLE IF NOT EXISTS leave_tracking (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  leave_type TEXT NOT NULL, -- 'toilet', 'smoke', 'other'
  leave_time DATETIME NOT NULL,
  return_time DATETIME,
  duration_minutes INTEGER,
  is_overtime BOOLEAN DEFAULT FALSE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 超时警告记录表
CREATE TABLE IF NOT EXISTS overtime_warnings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  activity_type TEXT NOT NULL,
  start_time DATETIME NOT NULL,
  warning_time DATETIME NOT NULL,
  overtime_minutes INTEGER NOT NULL,
  is_resolved BOOLEAN DEFAULT FALSE,
  resolve_time DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 系统通知队列表
CREATE TABLE IF NOT EXISTS notification_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  target_user_id TEXT,
  notification_type TEXT NOT NULL, -- 'overtime_warning', 'shift_change', 'leave_approved', etc.
  message TEXT NOT NULL,
  scheduled_time DATETIME NOT NULL,
  sent_time DATETIME,
  status TEXT DEFAULT 'pending', -- 'pending', 'sent', 'failed'
  retry_count INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 员工考勤统计表 (每日汇总)
CREATE TABLE IF NOT EXISTS daily_attendance_summary (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  date DATE NOT NULL,
  shift_type TEXT, -- 'first_half', 'second_half', 'full_day', 'off'
  checkin_time DATETIME,
  checkout_time DATETIME,
  work_minutes INTEGER DEFAULT 0,
  break_count INTEGER DEFAULT 0,
  break_minutes INTEGER DEFAULT 0,
  leave_count INTEGER DEFAULT 0,
  leave_minutes INTEGER DEFAULT 0,
  overtime_count INTEGER DEFAULT 0,
  is_late BOOLEAN DEFAULT FALSE,
  late_minutes INTEGER DEFAULT 0,
  is_early_leave BOOLEAN DEFAULT FALSE,
  early_leave_minutes INTEGER DEFAULT 0,
  leave_request_id INTEGER,
  notes TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(chat_id, user_id, date),
  FOREIGN KEY (leave_request_id) REFERENCES leave_requests(id)
);

-- 创建索引
CREATE INDEX IF NOT EXISTS idx_leave_requests_chat_user ON leave_requests(chat_id, user_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_status ON leave_requests(status);
CREATE INDEX IF NOT EXISTS idx_leave_requests_date ON leave_requests(start_date);

CREATE INDEX IF NOT EXISTS idx_leave_tracking_chat_user ON leave_tracking(chat_id, user_id);
CREATE INDEX IF NOT EXISTS idx_leave_tracking_time ON leave_tracking(leave_time);

CREATE INDEX IF NOT EXISTS idx_overtime_warnings_chat_user ON overtime_warnings(chat_id, user_id);
CREATE INDEX IF NOT EXISTS idx_overtime_warnings_time ON overtime_warnings(warning_time);

CREATE INDEX IF NOT EXISTS idx_notification_queue_chat ON notification_queue(chat_id);
CREATE INDEX IF NOT EXISTS idx_notification_queue_status ON notification_queue(status);
CREATE INDEX IF NOT EXISTS idx_notification_queue_scheduled ON notification_queue(scheduled_time);

CREATE INDEX IF NOT EXISTS idx_daily_summary_chat_user_date ON daily_attendance_summary(chat_id, user_id, date);
CREATE INDEX IF NOT EXISTS idx_daily_summary_date ON daily_attendance_summary(date);
CREATE INDEX IF NOT EXISTS idx_daily_summary_shift ON daily_attendance_summary(shift_type);

-- 更新实时状态表，增加更多状态类型
-- 添加新的状态字段，如果表已存在
ALTER TABLE real_time_status ADD COLUMN leave_type TEXT DEFAULT NULL;
ALTER TABLE real_time_status ADD COLUMN overtime_minutes INTEGER DEFAULT 0;
ALTER TABLE real_time_status ADD COLUMN daily_leave_count INTEGER DEFAULT 0;

-- 创建触发器：自动更新每日考勤汇总
CREATE TRIGGER IF NOT EXISTS update_daily_summary_on_attendance
AFTER INSERT ON enhanced_attendance_records
BEGIN
  -- 插入或更新每日汇总记录
  INSERT OR REPLACE INTO daily_attendance_summary (
    chat_id, user_id, user_name, date, 
    checkin_time, checkout_time, work_minutes,
    break_count, break_minutes, leave_count, leave_minutes,
    is_late, late_minutes, updated_at
  )
  SELECT 
    NEW.chat_id,
    NEW.user_id,
    (SELECT first_name FROM group_members WHERE chat_id = NEW.chat_id AND user_id = NEW.user_id),
    DATE(NEW.recorded_at),
    
    -- 上班时间
    CASE WHEN NEW.activity_code = 'work' AND NEW.action_type = 'start' THEN NEW.recorded_at
         ELSE (SELECT checkin_time FROM daily_attendance_summary 
               WHERE chat_id = NEW.chat_id AND user_id = NEW.user_id AND date = DATE(NEW.recorded_at))
    END,
    
    -- 下班时间  
    CASE WHEN NEW.activity_code = 'work' AND NEW.action_type = 'end' THEN NEW.recorded_at
         ELSE (SELECT checkout_time FROM daily_attendance_summary 
               WHERE chat_id = NEW.chat_id AND user_id = NEW.user_id AND date = DATE(NEW.recorded_at))
    END,
    
    -- 工作时长计算
    CASE WHEN NEW.activity_code = 'work' AND NEW.action_type = 'end' THEN
      (SELECT CAST((julianday(NEW.recorded_at) - julianday(checkin_time)) * 1440 AS INTEGER)
       FROM daily_attendance_summary 
       WHERE chat_id = NEW.chat_id AND user_id = NEW.user_id AND date = DATE(NEW.recorded_at))
    ELSE 0 END,
    
    -- 其他字段暂时使用默认值，可以通过后续的数据处理逻辑计算
    0, 0, 0, 0, 0, 0,
    datetime('now', 'localtime')
  WHERE EXISTS (SELECT 1 FROM group_members WHERE chat_id = NEW.chat_id AND user_id = NEW.user_id);
END;

-- 创建触发器：自动清理过期通知
CREATE TRIGGER IF NOT EXISTS cleanup_old_notifications
AFTER INSERT ON notification_queue
BEGIN
  DELETE FROM notification_queue 
  WHERE status = 'sent' 
  AND created_at < datetime('now', '-7 days', 'localtime');
END;