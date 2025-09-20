// 多语言支持模块

export interface LanguagePack {
  welcome: string
  help: {
    title: string
    basic_commands: string
    admin_commands?: string
    punch_methods: string
    settings_help: string
    examples: string
  }
  commands: {
    start_work: string[]
    end_work: string[]
    eat: string[]
    wc: string[]
    smoke: string[]
    other: string[]
    back: string[]
    query: string[]
    help: string[]
    stats: string[]
  }
  responses: {
    work_started: string
    work_ended: string
    already_started: string
    already_ended: string
    activity_started: string
    activity_ended: string
    must_start_work_first: string
    back_to_work: string
    already_back: string
    query_no_records: string
    query_header: string
    work_duration: string
    current_status: string
    late_warning: string
    early_warning: string
    limit_exceeded: string
    time_exceeded: string
    unauthorized: string
    group_too_small: string
    settings_updated: string
    invalid_format: string
    database_error: string
    toilet_limit_exceeded: string
    already_in_toilet: string
    toilet_started: string
    toilet_ended: string
    toilet_not_started: string
    toilet_overtime: string
    shift_schedule: string
  }
  activities: {
    work: string
    off_work: string
    eat: string
    wc: string
    smoke: string
    other: string
    back: string
    rest: string
    go_eat: string
    go_toilet: string
  }
  status: {
    working: string
    not_working: string
    on_break: string
    eating: string
    in_restroom: string
    smoking: string
    other_activity: string
    resting: string
    in_toilet: string
  }
  time: {
    hours: string
    minutes: string
    seconds: string
  }
}

// 中文语言包
export const zh: LanguagePack = {
  welcome: `🤖 欢迎使用考勤打卡机器人！

本机器人为考勤打卡系统，功能完整且免费使用。
功能：打卡、考勤、签到、报到、报备。

机器人默认可打卡：上班、下班、吃饭、上厕所、抽烟、其他。

私聊机器人可获得详细帮助说明。

⚠️ 重要提醒：
- 机器人需要管理员权限才能正常工作
- 每个群组的设置都是独立的
- 支持多语言和多种打卡方式

发送 /manual_zh 查看中文使用手册`,

  help: {
    title: "🤖 考勤打卡机器人帮助",
    basic_commands: `📝 基础命令：
• 上班 - 开始工作打卡
• 下班 - 结束工作打卡  
• 吃饭 - 开始用餐
• 上厕所 - 去洗手间
• 抽烟 - 休息抽烟
• 其他 - 其他活动
• 回座/回 - 回到工作状态
• 查询 - 查看今日打卡记录
• /帮助 - 显示帮助信息`,
    
    admin_commands: `👨‍💼 管理员命令：
• 设置上班时间 HH:MM - 设置上班时间
• 设置下班时间 HH:MM - 设置下班时间  
• 设置重置时间点 HH - 设置数据重置时间
• 设置某某时区 - 设置时区
• !limit 活动代号 次数 - 限制活动次数
• !time 活动代号 分钟 - 限制活动时长
• 查看上下班时间设置 - 查看当前设置
• 键盘 - 获取打卡按钮`,

    punch_methods: `📱 打卡方式：
1. 文字打卡：直接发送活动名称
2. 命令打卡：使用 /eat、/wc 等命令
3. 按钮打卡：点击键盘按钮`,

    settings_help: `⚙️ 设置说明：
• 时区设置：支持迪拜、泰国、越南、柬埔寨、菲律宾、巴西利亚、印尼、印度时区
• 时间格式：24小时制，如 09:00, 21:30
• 活动代号：eat(吃饭), wc(厕所), smoke(抽烟), other(其他)`,

    examples: `💡 使用示例：
设置上班时间 09:00
设置下班时间 18:00  
设置重置时间点 23
设置迪拜时区
!limit eat 8
!time wc 15`
  },

  commands: {
    start_work: ['上班', '开始工作', '到岗', '工作', '打卡', '/work'],
    end_work: ['下班', '结束工作', '离岗', '下班了', '/off'],
    eat: ['吃饭', '用餐', '去吃饭', '吃饭了', '/eat', '/meal'],
    wc: ['上厕所', '洗手间', '厕所', '去厕所', '厕所了', '/wc', '/toilet'],
    smoke: ['抽烟', '吸烟', '/smoke'],
    other: ['其他', '/other'],
    back: ['回座', '回', '回到工作', '回来', '回来了', '/back'],
    rest: ['休息', '休息中', '睡觉', '/rest'],
    shift_info: ['班次', '时间表', '班次表', '当前班次', '/shift'],
    query: ['查询', '统计', '记录', '状态', '今日状态', '/query', '/status'],
    help: ['帮助', '使用说明', '/help', '/帮助'],
    stats: ['统计', '数据统计', '/stats'],
    keyboard: ['键盘', '快捷键盘', '按钮', '/keyboard'],
    admin: ['管理', '后台', '管理员', '/admin'],
    export: ['导出', '数据导出', '导出数据', '/export']
  },

  responses: {
    work_started: '✅ {name} 上班打卡成功！\n时间: {time}\n状态: 正在工作',
    work_ended: '🏠 {name} 下班打卡成功！\n时间: {time}\n今日工作时长: {duration}',
    already_started: '{name} 今天已经上班打卡了！\n上班时间: {time}',
    already_ended: '{name} 今天已经下班打卡了！\n下班时间: {time}',
    activity_started: '{emoji} {name} {activity}开始\n时间: {time}',
    activity_ended: '✅ {name} {activity}结束\n时间: {time}\n持续时间: {duration}',
    must_start_work_first: '{name} 请先进行上班打卡！',
    back_to_work: '💺 {name} 回到工作状态\n时间: {time}',
    already_back: '{name} 当前已经在工作状态中',
    query_no_records: '今天还没有打卡记录',
    query_header: '📅 {name} - {date}\n\n',
    work_duration: '⏱ 工作时长: {duration}',
    current_status: '📊 当前状态: {status}',
    late_warning: '⚠️ 迟到 {minutes} 分钟',
    early_warning: '⚠️ 早退 {minutes} 分钟',
    limit_exceeded: '❌ 今日{activity}次数已达上限({limit}次)',
    time_exceeded: '⏰ {activity}时间超过限制({limit}分钟)',
    unauthorized: '❌ 您没有管理员权限',
    group_ready: '✅ 群组已准备就绪，可以开始使用机器人',
    settings_updated: '✅ 设置更新成功',
    invalid_format: '❌ 格式错误，请检查命令格式',
    database_error: '❌ 数据库错误，请稍后重试',
    toilet_limit_exceeded: '❌ {name} 今日厕所次数已达上限({count}/{max_count}次)',
    already_in_toilet: '❌ {name} 已经在厕所中，请先发送"回"结束',
    toilet_started: '🚽 {name} 厕所打卡成功！\n剩余次数: {remaining}次\n建议时长: ≤{max_duration}分钟',
    toilet_ended: '💺 {name} 厕所打卡结束，用时{duration}分钟',
    toilet_not_started: '❌ {name} 还没有开始厕所打卡',
    toilet_overtime: '{name} 超时{duration}分钟，建议控制在{max_duration}分钟内',
    shift_schedule: '📅 班次时间表'
  },

  activities: {
    work: '工作',
    off_work: '下班',
    eat: '用餐',
    wc: '洗手间',
    smoke: '抽烟',
    other: '其他活动',
    back: '工作',
    rest: '休息',
    go_eat: '去吃饭',
    go_toilet: '上厕所'
  },

  status: {
    working: '正在工作',
    not_working: '未上班',
    on_break: '休息中',
    eating: '用餐中',
    in_restroom: '洗手间',
    smoking: '抽烟中',
    other_activity: '其他活动中',
    resting: '休息中',
    in_toilet: '厕所中'
  },

  time: {
    hours: '小时',
    minutes: '分钟',  
    seconds: '秒'
  }
}

// 英文语言包
export const en: LanguagePack = {
  welcome: `🤖 Welcome to Attendance Bot!

This is a comprehensive attendance bot system, fully functional and free to use.
Functions: Check-in, attendance, sign-in, reporting.

Default activities: Work, Off-work, Eat, Restroom, Smoke, Other.

Send /manual_en for detailed English manual.

⚠️ Important Notes:
- Bot requires admin privileges to work properly
- Each group has independent settings
- Supports multiple languages and punch methods`,

  help: {
    title: "🤖 Attendance Bot Help",
    basic_commands: `📝 Basic Commands:
• Start Work - Clock in for work
• End Work - Clock out from work
• Eat - Start meal break
• Restroom - Restroom break
• Smoke - Smoke break  
• Other - Other activities
• Back - Return to work
• Query - Check today's records
• /help - Show help`,

    admin_commands: `👨‍💼 Admin Commands:
• Set work start HH:MM - Set work start time
• Set work end HH:MM - Set work end time
• Set reset time HH - Set data reset time
• Set timezone - Set timezone
• !limit activity_code number - Limit activity count
• !time activity_code minutes - Limit activity duration
• View work time settings - View current settings
• Keyboard - Get punch buttons`,

    punch_methods: `📱 Punch Methods:
1. Text: Send activity name directly
2. Commands: Use /eat, /wc commands  
3. Buttons: Click keyboard buttons`,

    settings_help: `⚙️ Settings Help:
• Timezone: Support Dubai, Thailand, Vietnam, Cambodia, Philippines, Brazil, Indonesia, India
• Time format: 24-hour format like 09:00, 21:30
• Activity codes: eat, wc, smoke, other`,

    examples: `💡 Examples:
Set work start 09:00
Set work end 18:00
Set reset time 23
Set Dubai timezone
!limit eat 8
!time wc 15`
  },

  commands: {
    start_work: ['start work', 'clock in', 'work', '/work'],
    end_work: ['end work', 'clock out', 'off work', '/off'],
    eat: ['eat', 'meal', 'lunch', '/eat'],
    wc: ['restroom', 'toilet', 'wc', '/wc'],
    smoke: ['smoke', 'break', '/smoke'],
    other: ['other', '/other'],
    back: ['back', 'return', 'back to work', '/back'],
    query: ['query', 'status', 'records', '/query'],
    help: ['help', '/help'],
    stats: ['stats', 'statistics', '/stats']
  },

  responses: {
    work_started: '✅ Work started successfully!\nTime: {time}\nStatus: Working',
    work_ended: '🏠 Work ended successfully!\nTime: {time}\nToday work duration: {duration}',
    already_started: 'You already clocked in today!\nStart time: {time}',
    already_ended: 'You already clocked out today!\nEnd time: {time}',
    activity_started: '{emoji} {activity} started\nTime: {time}',
    activity_ended: '✅ {activity} ended\nTime: {time}\nDuration: {duration}',
    must_start_work_first: 'Please clock in first!',
    back_to_work: '💺 Back to work\nTime: {time}',
    already_back: 'You are already working',
    query_no_records: 'No records today',
    query_header: '📅 {name} - {date}\n\n',
    work_duration: '⏱ Work duration: {duration}',
    current_status: '📊 Current status: {status}',
    late_warning: '⚠️ Late by {minutes} minutes',
    early_warning: '⚠️ Early leave by {minutes} minutes',
    limit_exceeded: '❌ Daily {activity} limit reached ({limit} times)',
    time_exceeded: '⏰ {activity} time exceeded limit ({limit} minutes)',
    unauthorized: '❌ You are not authorized',
    group_ready: '✅ Group is ready to use the bot',
    settings_updated: '✅ Settings updated successfully',
    invalid_format: '❌ Invalid format, please check command',
    database_error: '❌ Database error, please try again'
  },

  activities: {
    work: 'Work',
    off_work: 'Off Work',
    eat: 'Eating',
    wc: 'Restroom',
    smoke: 'Smoking',
    other: 'Other',
    back: 'Work'
  },

  status: {
    working: 'Working',
    not_working: 'Not Working',
    on_break: 'On Break',
    eating: 'Eating',
    in_restroom: 'In Restroom',
    smoking: 'Smoking',
    other_activity: 'Other Activity'
  },

  time: {
    hours: 'hours',
    minutes: 'minutes',
    seconds: 'seconds'
  }
}

// 越南语语言包
export const vi: LanguagePack = {
  welcome: `🤖 Chào mừng đến với Bot Chấm Công!

Đây là hệ thống bot chấm công toàn diện, đầy đủ chức năng và miễn phí sử dụng.
Chức năng: Chấm công, điểm danh, báo cáo.

Hoạt động mặc định: Làm việc, Tan làm, Ăn, Vệ sinh, Hút thuốc, Khác.

Gửi /manual_vi để xem hướng dẫn tiếng Việt.

⚠️ Lưu ý quan trọng:
- Bot cần quyền quản trị để hoạt động bình thường
- Mỗi nhóm có cài đặt độc lập
- Hỗ trợ đa ngôn ngữ và nhiều phương thức chấm công`,

  help: {
    title: "🤖 Trợ Giúp Bot Chấm Công",
    basic_commands: `📝 Lệnh Cơ Bản:
• Bắt đầu làm việc - Chấm công vào
• Kết thúc làm việc - Chấm công ra
• Ăn - Giờ ăn
• Vệ sinh - Đi vệ sinh  
• Hút thuốc - Giải lao
• Khác - Hoạt động khác
• Quay lại - Quay lại làm việc
• Truy vấn - Xem bản ghi hôm nay
• /help - Hiển thị trợ giúp`,

    admin_commands: `👨‍💼 Lệnh Quản Trị:
• Đặt giờ bắt đầu HH:MM - Đặt giờ vào làm
• Đặt giờ kết thúc HH:MM - Đặt giờ tan làm
• Đặt giờ reset HH - Đặt giờ reset dữ liệu
• Đặt múi giờ - Đặt múi giờ
• !limit mã_hoạt_động số_lần - Giới hạn số lần hoạt động
• !time mã_hoạt_động phút - Giới hạn thời gian hoạt động`,

    punch_methods: `📱 Cách Chấm Công:
1. Văn bản: Gửi tên hoạt động trực tiếp
2. Lệnh: Sử dụng /eat, /wc
3. Nút bấm: Nhấn nút bàn phím`,

    settings_help: `⚙️ Trợ Giúp Cài Đặt:
• Múi giờ: Hỗ trợ Dubai, Thái Lan, Việt Nam, Campuchia, Philippines, Brazil, Indonesia, Ấn Độ
• Định dạng thời gian: 24 giờ như 09:00, 21:30
• Mã hoạt động: eat(ăn), wc(vệ sinh), smoke(hút thuốc), other(khác)`,

    examples: `💡 Ví Dụ:
Đặt giờ bắt đầu 09:00
Đặt giờ kết thúc 18:00
Đặt giờ reset 23
Đặt múi giờ Việt Nam
!limit eat 8
!time wc 15`
  },

  commands: {
    start_work: ['bắt đầu làm việc', 'vào làm', 'làm việc', '/work'],
    end_work: ['kết thúc làm việc', 'tan làm', 'về', '/off'],
    eat: ['ăn', 'ăn cơm', '/eat'],
    wc: ['vệ sinh', 'toilet', '/wc'],
    smoke: ['hút thuốc', 'nghỉ', '/smoke'],
    other: ['khác', '/other'],
    back: ['quay lại', 'trở lại làm việc', '/back'],
    query: ['truy vấn', 'xem', 'kiểm tra', '/query'],
    help: ['trợ giúp', '/help'],
    stats: ['thống kê', '/stats']
  },

  responses: {
    work_started: '✅ Chấm công vào thành công!\nThời gian: {time}\nTrạng thái: Đang làm việc',
    work_ended: '🏠 Chấm công ra thành công!\nThời gian: {time}\nThời gian làm việc hôm nay: {duration}',
    already_started: 'Bạn đã chấm công vào hôm nay!\nGiờ vào: {time}',
    already_ended: 'Bạn đã chấm công ra hôm nay!\nGiờ ra: {time}',
    activity_started: '{emoji} {activity} bắt đầu\nThời gian: {time}',
    activity_ended: '✅ {activity} kết thúc\nThời gian: {time}\nThời lượng: {duration}',
    must_start_work_first: 'Vui lòng chấm công vào trước!',
    back_to_work: '💺 Quay lại làm việc\nThời gian: {time}',
    already_back: 'Bạn đang trong trạng thái làm việc',
    query_no_records: 'Chưa có bản ghi nào hôm nay',
    query_header: '📅 {name} - {date}\n\n',
    work_duration: '⏱ Thời gian làm việc: {duration}',
    current_status: '📊 Trạng thái hiện tại: {status}',
    late_warning: '⚠️ Đi muộn {minutes} phút',
    early_warning: '⚠️ Về sớm {minutes} phút',
    limit_exceeded: '❌ Đã đạt giới hạn {activity} trong ngày ({limit} lần)',
    time_exceeded: '⏰ Thời gian {activity} vượt quá giới hạn ({limit} phút)',
    unauthorized: '❌ Bạn không có quyền',
    group_ready: '✅ Nhóm đã sẵn sàng sử dụng bot',
    settings_updated: '✅ Cập nhật cài đặt thành công',
    invalid_format: '❌ Định dạng không hợp lệ',
    database_error: '❌ Lỗi cơ sở dữ liệu, vui lòng thử lại'
  },

  activities: {
    work: 'Làm việc',
    off_work: 'Tan làm',
    eat: 'Ăn',
    wc: 'Vệ sinh',
    smoke: 'Hút thuốc',
    other: 'Khác',
    back: 'Làm việc'
  },

  status: {
    working: 'Đang làm việc',
    not_working: 'Chưa vào làm',
    on_break: 'Đang nghỉ',
    eating: 'Đang ăn',
    in_restroom: 'Đang vệ sinh',
    smoking: 'Đang hút thuốc',
    other_activity: 'Hoạt động khác'
  },

  time: {
    hours: 'giờ',
    minutes: 'phút',
    seconds: 'giây'
  }
}

// 语言包映射
export const languages: Record<string, LanguagePack> = {
  zh,
  en,
  vi
}

// 获取语言包
export function getLanguage(code: string = 'zh'): LanguagePack {
  return languages[code] || languages.zh
}

// 格式化消息
export function formatMessage(template: string, params: Record<string, string>): string {
  let result = template
  for (const [key, value] of Object.entries(params)) {
    result = result.replace(new RegExp(`\\{${key}\\}`, 'g'), value)
  }
  return result
}