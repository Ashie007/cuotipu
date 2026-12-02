# 桃花岛 · 逍遥错题铺

面向家庭场景的错题收集与分析平台，覆盖语文、数学、英语、物理、化学、生物、历史、地理、道德与法治九科。含错题管理、作文评审、举一反三练习、费曼讲解评判、目标与打卡、家长教练室等模块。

## 启动

```bash
node server.js
```

首次运行若数据文件不存在，会用 `seed.local.json` 中的账号初始化空库。端口与数据文件路径见 `server.js` 开头。

## 凭据与本地配置（必读）

仓库内**不存放任何真实凭据、学生数据与个人信息**。首次在本地部署需自行创建以下两个文件，二者均已在 `.gitignore` 中排除：

| 文件 | 用途 | 来源 |
|---|---|---|
| `seed.local.json` | 初始账号（id / username / password / name / role / grade / school） | 复制 `seed.example.json` 后填入真实值 |
| `vlm_config.json` | 视觉识别 API 配置（baseUrl / apiKey / model） | 复制 `vlm_config.example.json` 后填入真实 Key |

`data.json` 为运行时数据库，含真实业务数据，同样不入库。

## 发布纪律

线上为唯一事实源。任何发布前必须先拉取线上最新数据，避免本地旧库覆盖线上：

```bash
node pull-online-data.js
```

该脚本的管理员凭据从 `seed.local.json` 读取（或环境变量 `CUOTIPU_ADMIN_USER` / `CUOTIPU_ADMIN_PWD`），脚本会自动把本地旧 `data.json` 备份到 `backup_pre_deploy_<时间戳>/` 再写入。

## 安全红线

1. 密码、Token、API Key 一律不入库；代码中只允许出现环境变量或本地配置文件的引用。
2. 学生作文原文、成绩、学校等个人信息不入库。
3. 提交前若新增配置文件，先确认其已被 `.gitignore` 覆盖。

## 版本

| 版本 | 日期 | 说明 |
|---|---|---|
| v1 | 2026-12-02 | 首次入库：代码脱敏、凭据外置、建立版本管理基线 |
