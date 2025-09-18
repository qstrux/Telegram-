-- 插入测试管理员用户（请替换成真实的Telegram ID）
INSERT OR IGNORE INTO employees (telegram_id, telegram_username, name, department, is_admin, is_active) VALUES 
  ('123456789', 'admin_user', '系统管理员', 'IT部门', TRUE, TRUE);

-- 插入测试员工用户
INSERT OR IGNORE INTO employees (telegram_id, telegram_username, name, department, is_admin, is_active) VALUES 
  ('987654321', 'test_user1', '张三', '开发部', FALSE, TRUE),
  ('111222333', 'test_user2', '李四', '设计部', FALSE, TRUE),
  ('444555666', 'test_user3', '王五', '运营部', FALSE, TRUE);

-- 插入一些测试打卡记录
INSERT OR IGNORE INTO attendance_records (employee_id, record_type, recorded_at, notes) VALUES 
  (2, 'clock_in', datetime('now', '-1 day', '+9 hours'), '正常上班'),
  (2, 'clock_out', datetime('now', '-1 day', '+18 hours'), '正常下班'),
  (3, 'clock_in', datetime('now', '-1 day', '+9 hours 15 minutes'), '稍微迟到'),
  (3, 'clock_out', datetime('now', '-1 day', '+17 hours 45 minutes'), '稍微早退');