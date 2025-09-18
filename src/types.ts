// Cloudflare环境绑定类型
export interface Bindings {
  DB: D1Database
  BOT_TOKEN: string
  WEBHOOK_SECRET: string
}

// 员工数据类型
export interface Employee {
  id: number
  telegram_id: string
  telegram_username?: string
  name: string
  department: string
  is_admin: boolean
  is_active: boolean
  created_at: string
  updated_at: string
}

// 考勤记录类型
export interface AttendanceRecord {
  id: number
  employee_id: number
  record_type: 'clock_in' | 'clock_out'
  recorded_at: string
  location_text?: string
  notes?: string
  created_at: string
}

// 工作设置类型
export interface WorkSetting {
  id: number
  setting_key: string
  setting_value: string
  description?: string
  created_at: string
  updated_at: string
}

// Telegram相关类型
export interface TelegramUser {
  id: number
  is_bot?: boolean
  first_name: string
  last_name?: string
  username?: string
  language_code?: string
}

export interface TelegramChat {
  id: number
  type: 'private' | 'group' | 'supergroup' | 'channel'
  title?: string
  username?: string
  first_name?: string
  last_name?: string
}

export interface TelegramMessage {
  message_id: number
  from?: TelegramUser
  sender_chat?: TelegramChat
  date: number
  chat: TelegramChat
  text?: string
  entities?: TelegramMessageEntity[]
}

export interface TelegramMessageEntity {
  type: string
  offset: number
  length: number
  url?: string
  user?: TelegramUser
  language?: string
}

export interface TelegramUpdate {
  update_id: number
  message?: TelegramMessage
  edited_message?: TelegramMessage
  channel_post?: TelegramMessage
  edited_channel_post?: TelegramMessage
}

// API响应类型
export interface ApiResponse {
  success: boolean
  message?: string
  data?: any
  error?: string
}

// 打卡统计类型
export interface AttendanceStats {
  total_employees: number
  today_clock_ins: number
  today_clock_outs: number
  employee_records: Array<{
    name: string
    department: string
    clock_in?: string
    clock_out?: string
    work_hours?: number
  }>
}

// 时间相关类型
export interface TimeRange {
  start: string
  end: string
}

export interface WorkDay {
  date: string
  clock_in?: string
  clock_out?: string
  work_hours?: number
  status: 'normal' | 'late' | 'early_leave' | 'absent' | 'incomplete'
}