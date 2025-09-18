# Telegram考勤打卡机器人

## 项目概述
- **名称**: Telegram考勤打卡机器人
- **目标**: 为企业员工提供便捷的考勤打卡服务，通过Telegram机器人实现上班下班打卡、查询记录、统计管理等功能
- **特性**: 中文界面、实时打卡、数据统计、管理员功能、安全可靠

## 项目URL
- **开发环境**: https://3000-ibjhpgd3kdh2pxf22zf7w-6532622b.e2b.dev
- **健康检查**: https://3000-ibjhpgd3kdh2pxf22zf7w-6532622b.e2b.dev/api/health
- **Webhook端点**: https://3000-ibjhpgd3kdh2pxf22zf7w-6532622b.e2b.dev/api/webhook

## 数据架构
- **数据模型**: 
  - 员工表 (employees): 存储员工基本信息、权限
  - 考勤记录表 (attendance_records): 存储打卡记录
  - 工作设置表 (work_settings): 存储系统配置
- **存储服务**: Cloudflare D1 SQLite数据库
- **数据流程**: Telegram Bot → Webhook → Hono API → D1数据库 → 响应处理

## 功能特性

### 员工功能
- ✅ **上班打卡**: 发送"上班"或"/上班"进行打卡
- ✅ **下班打卡**: 发送"下班"或"/下班"进行打卡  
- ✅ **查询记录**: 发送"查询"或"/查询"查看当日打卡记录
- ✅ **帮助信息**: 发送"/帮助"或"/help"获取使用指南

### 管理员功能  
- ✅ **添加员工**: `/添加员工 Telegram_ID 姓名 部门`
- ✅ **考勤统计**: 发送"/统计"查看当日所有员工考勤情况
- ✅ **权限管理**: 管理员可以添加新员工到系统

### 系统功能
- ✅ **实时响应**: 即时处理并响应用户消息
- ✅ **数据持久化**: 所有打卡记录安全存储在数据库中
- ✅ **工作时长计算**: 自动计算每日工作时间
- ✅ **重复检查**: 防止同一天重复打卡
- ✅ **中文界面**: 完全中文化的操作界面

## 使用指南

### 1. 员工使用流程
1. 联系管理员将您的Telegram ID添加到系统
2. 在Telegram中找到考勤机器人
3. 发送 `/start` 开始使用
4. 每日发送 "上班" 进行上班打卡
5. 下班时发送 "下班" 进行下班打卡
6. 发送 "查询" 查看当日打卡记录

### 2. 管理员使用流程
1. 使用 `/添加员工 ID 姓名 部门` 添加新员工
2. 发送 `/统计` 查看所有员工考勤情况
3. 查看系统健康状态和运行情况

### 3. Telegram Bot设置
1. 创建Telegram Bot（通过@BotFather）
2. 获取Bot Token
3. 设置Webhook URL到 `/api/webhook` 端点
4. 配置环境变量

## 技术架构
- **后端框架**: Hono + TypeScript
- **数据库**: Cloudflare D1 (SQLite)
- **部署平台**: Cloudflare Workers/Pages
- **消息平台**: Telegram Bot API
- **开发工具**: Wrangler CLI, PM2
- **版本控制**: Git

## 部署状态
- **平台**: Cloudflare Pages (准备部署)
- **状态**: ✅ 开发环境运行正常
- **数据库**: ✅ D1数据库已配置和初始化
- **最后更新**: 2025-09-18

## 环境配置

### 必需的环境变量
```bash
BOT_TOKEN=your_telegram_bot_token_here
WEBHOOK_SECRET=your_webhook_secret_here
```

### 数据库配置
```bash
# 本地开发
npm run db:migrate:local  # 应用数据库迁移
npm run db:seed          # 插入测试数据

# 生产环境
npm run db:migrate:prod  # 应用到生产数据库
```

## 开发命令
```bash
# 启动开发环境
npm run build
npm run dev:sandbox

# 数据库管理
npm run db:reset         # 重置本地数据库
npm run db:console:local # 本地数据库控制台

# 部署
npm run deploy:prod      # 部署到生产环境
```

## 下一步开发建议
1. **创建Telegram Bot**: 通过@BotFather创建机器人并获取token
2. **配置Webhook**: 将webhook URL设置为系统的 `/api/webhook` 端点  
3. **生产部署**: 部署到Cloudflare Pages并配置环境变量
4. **功能增强**: 添加迟到早退统计、月度报表等高级功能
5. **通知功能**: 添加上下班提醒、异常情况通知等
6. **数据导出**: 支持导出Excel格式的考勤报表
7. **多语言支持**: 支持英文等其他语言界面