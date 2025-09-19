-- 夜班工作制度增强功能
-- 支持跨天班次、厕所次数限制、精确时间管理

-- 班次配置表
CREATE TABLE IF NOT EXISTS shift_schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  shift_name TEXT NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  is_cross_day BOOLEAN DEFAULT FALSE, -- 是否跨天班次
  is_active BOOLEAN DEFAULT TRUE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(chat_id, shift_name)
);

-- 特殊时间窗口表（如吃饭时间）
CREATE TABLE IF NOT EXISTS time_windows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  window_name TEXT NOT NULL,
  activity_code TEXT NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  duration_minutes INTEGER,
  is_active BOOLEAN DEFAULT TRUE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(chat_id, window_name)
);

-- 员工班次分配表
CREATE TABLE IF NOT EXISTS employee_shifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  shift_name TEXT NOT NULL,
  assigned_date DATE NOT NULL,
  is_active BOOLEAN DEFAULT TRUE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(chat_id, user_id, assigned_date)
);

-- 厕所使用限制表
CREATE TABLE IF NOT EXISTS toilet_limits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  date DATE NOT NULL,
  usage_count INTEGER DEFAULT 0,
  total_duration_minutes INTEGER DEFAULT 0,
  max_count INTEGER DEFAULT 3,
  max_duration_per_use INTEGER DEFAULT 15,
  is_exceeded BOOLEAN DEFAULT FALSE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(chat_id, user_id, date)
);

-- 超时警告记录表
CREATE TABLE IF NOT EXISTS timeout_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  activity_code TEXT NOT NULL,
  start_time DATETIME NOT NULL,
  alert_time DATETIME NOT NULL,
  alert_type TEXT CHECK (alert_type IN ('warning', 'timeout', 'auto_end')) NOT NULL,
  is_sent BOOLEAN DEFAULT FALSE,
  duration_minutes INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 实时状态表
CREATE TABLE IF NOT EXISTS real_time_status (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  current_status TEXT NOT NULL, -- working, eating, toilet, resting, off_duty
  activity_code TEXT,
  status_start_time DATETIME NOT NULL,
  shift_name TEXT,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(chat_id, user_id)
);

-- 周期性报表配置表
CREATE TABLE IF NOT EXISTS report_schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  report_type TEXT CHECK (report_type IN ('daily', 'weekly', 'monthly')) NOT NULL,
  schedule_time TIME NOT NULL,
  target_user_ids TEXT, -- JSON数组，为空表示全部
  is_enabled BOOLEAN DEFAULT TRUE,
  last_generated DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 创建索引优化查询
CREATE INDEX IF NOT EXISTS idx_shift_schedules_chat ON shift_schedules(chat_id);
CREATE INDEX IF NOT EXISTS idx_time_windows_chat_activity ON time_windows(chat_id, activity_code);
CREATE INDEX IF NOT EXISTS idx_employee_shifts_chat_user_date ON employee_shifts(chat_id, user_id, assigned_date);
CREATE INDEX IF NOT EXISTS idx_toilet_limits_chat_user_date ON toilet_limits(chat_id, user_id, date);
CREATE INDEX IF NOT EXISTS idx_timeout_alerts_chat_user ON timeout_alerts(chat_id, user_id);
CREATE INDEX IF NOT EXISTS idx_real_time_status_chat ON real_time_status(chat_id);

-- 插入默认班次配置
INSERT OR IGNORE INTO shift_schedules (chat_id, shift_name, start_time, end_time, is_cross_day) VALUES
  ('default', '上半场', '20:00', '03:30', TRUE),
  ('default', '下半场', '05:45', '09:00', FALSE);

-- 插入默认时间窗口
INSERT OR IGNORE INTO time_windows (chat_id, window_name, activity_code, start_time, end_time, duration_minutes) VALUES
  ('default', '吃饭时间', 'eat', '22:30', '22:50', 20),
  ('default', '休息时间', 'rest', '03:30', '05:45', 135);

-- 更新活动类型，添加休息状态
INSERT OR IGNORE INTO activity_types (code, name_zh, name_en, name_vi, emoji, is_system) VALUES
  ('rest', '休息', 'Rest', 'Nghỉ ngơi', '😴', FALSE);

-- 为现有群组活动设置添加厕所限制
INSERT OR IGNORE INTO group_activity_settings (chat_id, activity_code, daily_limit, time_limit_minutes, is_enabled) 
SELECT DISTINCT chat_id, 'wc', 3, 15, TRUE FROM group_settings;

-- 创建触发器：自动更新实时状态
CREATE TRIGGER IF NOT EXISTS update_real_time_status
AFTER INSERT ON enhanced_attendance_records
BEGIN
  INSERT OR REPLACE INTO real_time_status (chat_id, user_id, current_status, activity_code, status_start_time, updated_at)
  VALUES (
    NEW.chat_id,
    NEW.user_id,
    CASE 
      WHEN NEW.activity_code = 'work' AND NEW.action_type = 'start' THEN 'working'
      WHEN NEW.activity_code = 'work' AND NEW.action_type = 'end' THEN 'off_duty'
      WHEN NEW.activity_code = 'eat' AND NEW.action_type = 'start' THEN 'eating'
      WHEN NEW.activity_code = 'wc' AND NEW.action_type = 'start' THEN 'toilet'
      WHEN NEW.activity_code = 'rest' AND NEW.action_type = 'start' THEN 'resting'
      WHEN NEW.action_type = 'end' THEN 'working'
      ELSE 'working'
    END,
    NEW.activity_code,
    NEW.recorded_at,
    CURRENT_TIMESTAMP
  );
END;

-- 创建触发器：自动更新厕所使用统计
CREATE TRIGGER IF NOT EXISTS update_toilet_usage
AFTER INSERT ON enhanced_attendance_records
WHEN NEW.activity_code = 'wc' AND NEW.action_type = 'end' AND NEW.duration_minutes IS NOT NULL
BEGIN
  INSERT OR REPLACE INTO toilet_limits (chat_id, user_id, date, usage_count, total_duration_minutes, updated_at)
  VALUES (
    NEW.chat_id,
    NEW.user_id,
    DATE(NEW.recorded_at),
    COALESCE((SELECT usage_count FROM toilet_limits WHERE chat_id = NEW.chat_id AND user_id = NEW.user_id AND date = DATE(NEW.recorded_at)), 0) + 1,
    COALESCE((SELECT total_duration_minutes FROM toilet_limits WHERE chat_id = NEW.chat_id AND user_id = NEW.user_id AND date = DATE(NEW.recorded_at)), 0) + NEW.duration_minutes,
    CURRENT_TIMESTAMP
  );
END;