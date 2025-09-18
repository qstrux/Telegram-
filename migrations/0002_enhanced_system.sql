-- 扩展群组设置表
CREATE TABLE IF NOT EXISTS group_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT UNIQUE NOT NULL,
  chat_title TEXT,
  timezone TEXT DEFAULT 'Asia/Shanghai',
  work_start_time TIME,
  work_end_time TIME,
  reset_time TIME DEFAULT '23:00',
  language_code TEXT DEFAULT 'zh',
  is_active BOOLEAN DEFAULT TRUE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 打卡类型定义表
CREATE TABLE IF NOT EXISTS activity_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  name_zh TEXT NOT NULL,
  name_en TEXT NOT NULL,
  name_vi TEXT,
  name_th TEXT,
  name_id TEXT,
  emoji TEXT,
  is_system BOOLEAN DEFAULT FALSE,
  is_active BOOLEAN DEFAULT TRUE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 群组活动设置表
CREATE TABLE IF NOT EXISTS group_activity_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  activity_code TEXT NOT NULL,
  daily_limit INTEGER,
  time_limit_minutes INTEGER,
  is_enabled BOOLEAN DEFAULT TRUE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(chat_id, activity_code)
);

-- 扩展用户表增加群组关联
CREATE TABLE IF NOT EXISTS group_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  username TEXT,
  first_name TEXT,
  last_name TEXT,
  language_code TEXT DEFAULT 'zh',
  is_admin BOOLEAN DEFAULT FALSE,
  is_active BOOLEAN DEFAULT TRUE,
  joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_seen DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(chat_id, user_id)
);

-- 增强的打卡记录表
CREATE TABLE IF NOT EXISTS enhanced_attendance_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  activity_code TEXT NOT NULL,
  action_type TEXT CHECK (action_type IN ('start', 'end')) DEFAULT 'start',
  recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  duration_minutes INTEGER,
  location TEXT,
  notes TEXT,
  is_late BOOLEAN DEFAULT FALSE,
  is_early BOOLEAN DEFAULT FALSE,
  is_overtime BOOLEAN DEFAULT FALSE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 每日统计汇总表
CREATE TABLE IF NOT EXISTS daily_summaries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  date DATE NOT NULL,
  work_start_time DATETIME,
  work_end_time DATETIME,
  total_work_minutes INTEGER DEFAULT 0,
  total_break_minutes INTEGER DEFAULT 0,
  late_minutes INTEGER DEFAULT 0,
  early_leave_minutes INTEGER DEFAULT 0,
  activity_counts TEXT, -- JSON格式存储各活动次数
  status TEXT DEFAULT 'normal', -- normal, late, early, absent, overtime
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(chat_id, user_id, date)
);

-- 系统通知表
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  user_id TEXT,
  notification_type TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  is_sent BOOLEAN DEFAULT FALSE,
  scheduled_at DATETIME,
  sent_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 创建索引
CREATE INDEX IF NOT EXISTS idx_group_settings_chat_id ON group_settings(chat_id);
CREATE INDEX IF NOT EXISTS idx_group_members_chat_user ON group_members(chat_id, user_id);
CREATE INDEX IF NOT EXISTS idx_enhanced_attendance_chat_user_date ON enhanced_attendance_records(chat_id, user_id, DATE(recorded_at));
CREATE INDEX IF NOT EXISTS idx_daily_summaries_chat_date ON daily_summaries(chat_id, date);
CREATE INDEX IF NOT EXISTS idx_notifications_chat_type ON notifications(chat_id, notification_type);

-- 插入默认活动类型
INSERT OR IGNORE INTO activity_types (code, name_zh, name_en, name_vi, name_th, name_id, emoji, is_system) VALUES
  ('work', '上班', 'Start Work', 'Bắt đầu làm việc', 'เริ่มงาน', 'Mulai Kerja', '🏢', TRUE),
  ('off_work', '下班', 'End Work', 'Kết thúc làm việc', 'เลิกงาน', 'Selesai Kerja', '🏠', TRUE),
  ('eat', '吃饭', 'Eat', 'Ăn', 'กิน', 'Makan', '🍽️', FALSE),
  ('wc', '上厕所', 'Restroom', 'Đi vệ sinh', 'ห้องน้ำ', 'Toilet', '🚽', FALSE),
  ('smoke', '抽烟', 'Smoke Break', 'Hút thuốc', 'สูบบุหรี่', 'Merokok', '🚬', FALSE),
  ('other', '其他', 'Other', 'Khác', 'อื่นๆ', 'Lainnya', '📝', FALSE),
  ('back', '回座', 'Back to Work', 'Quay lại làm việc', 'กลับที่นั่ง', 'Kembali Kerja', '💺', FALSE);

-- 插入默认工作设置（更新原有表）
INSERT OR IGNORE INTO work_settings (setting_key, setting_value, description) VALUES 
  ('default_work_start', '09:00', '默认上班时间'),
  ('default_work_end', '18:00', '默认下班时间'),
  ('default_reset_time', '23:00', '默认重置时间'),
  ('supported_timezones', 'Asia/Shanghai,Asia/Dubai,Asia/Bangkok,Asia/Ho_Chi_Minh,Asia/Phnom_Penh,Asia/Manila,America/Sao_Paulo,Asia/Jakarta,Asia/Kolkata', '支持的时区列表'),
  ('min_group_members', '10', '最小群组成员数量'),
  ('max_activity_duration', '120', '单次活动最大时长（分钟）'),
  ('daily_report_enabled', 'true', '启用每日报表'),
  ('monthly_report_enabled', 'true', '启用月度报表');