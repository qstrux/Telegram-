-- 员工表
CREATE TABLE IF NOT EXISTS employees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT UNIQUE NOT NULL,
  telegram_username TEXT,
  name TEXT NOT NULL,
  department TEXT,
  is_admin BOOLEAN DEFAULT FALSE,
  is_active BOOLEAN DEFAULT TRUE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 打卡记录表
CREATE TABLE IF NOT EXISTS attendance_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL,
  record_type TEXT NOT NULL CHECK (record_type IN ('clock_in', 'clock_out')),
  recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  location_text TEXT,
  notes TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
);

-- 工作日设置表
CREATE TABLE IF NOT EXISTS work_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  setting_key TEXT UNIQUE NOT NULL,
  setting_value TEXT NOT NULL,
  description TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 创建索引以优化查询性能
CREATE INDEX IF NOT EXISTS idx_employees_telegram_id ON employees(telegram_id);
CREATE INDEX IF NOT EXISTS idx_employees_is_active ON employees(is_active);
CREATE INDEX IF NOT EXISTS idx_attendance_employee_id ON attendance_records(employee_id);
CREATE INDEX IF NOT EXISTS idx_attendance_recorded_at ON attendance_records(recorded_at);
CREATE INDEX IF NOT EXISTS idx_attendance_type_date ON attendance_records(record_type, DATE(recorded_at));

-- 插入默认设置
INSERT OR IGNORE INTO work_settings (setting_key, setting_value, description) VALUES 
  ('timezone', 'Asia/Shanghai', '系统默认时区'),
  ('work_start_time', '09:00', '标准上班时间'),
  ('work_end_time', '18:00', '标准下班时间'),
  ('late_threshold', '30', '迟到阈值（分钟）'),
  ('early_leave_threshold', '30', '早退阈值（分钟）');