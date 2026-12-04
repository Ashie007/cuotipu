# 错题铺 · Git 操作手册（图解版）

> 适用项目：桃花岛 · 逍遥「错题铺」
> 当前版本：**v3.0.0**（2026-12-04）
> 仓库：`github.com/Ashie007/cuotipu`（私有）
> 编写目的：把"改代码 → 提交 → 发版 → 回退"这套动作固化成可照做的流程，避免再出现「改错版本」这类事故。

---

## 一、一页速查

| 我想…… | 命令（Git Bash） |
|---|---|
| 看当前在哪个版本 | `git log --oneline -1` |
| 拉取最新代码 | `git pull` |
| 看改了哪些文件 | `git status` |
| 提交并推送 | `git add -A && git commit -m "说明" && git push` |
| 发新版本 | `git tag v3.1.0 && git push origin --tags` |
| 回退到某版本查看 | `git switch --detach v3.0.0` |
| 退回某版本并丢弃后面改动 | `git reset --hard v3.0.0` |
| 只恢复某个文件 | `git checkout v3.0.0 -- public/app.js` |

> 所有命令都要先进入仓库目录：`cd /f/repos/cuotipu`
> PowerShell 写法：`cd F:\repos\cuotipu`

---

## 二、仓库地图（最重要的一张图）

### 2.1 三个位置，各管一件事

```
┌─────────────────────────────────────────────────────────────┐
│  ① 代码仓库（Git 管理，进 GitHub）                            │
│     F:\repos\cuotipu                                         │
│     ├── server.js          后端                              │
│     ├── public\            前端（app.js / styles.css / lab）  │
│     ├── README.md  VERSIONS.md  docs\                        │
│     └── .git\              ← 版本历史在这里                   │
└──────────────────────────┬──────────────────────────────────┘
                           │  git push / pull（SSH）
                           ▼
┌─────────────────────────────────────────────────────────────┐
│  ② GitHub 远程仓库                                            │
│     git@github.com:Ashie007/cuotipu.git                      │
│     分支 main ＋ 标签 v1.0.0 / v2.0.0 / v3.0.0                │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│  ③ 线上部署源码（不等于仓库！）                                │
│     C:\Users\LENOVO\WorkBuddy\2026-09-07-21-23-23\           │
│         taohuadao-cuotipu                                    │
│     由 WorkBuddy 发布工具上传到云端运行                        │
│     线上地址：cuotipu-21253.app.workbuddy.host                │
└─────────────────────────────────────────────────────────────┘
```

### 2.2 一句话记住它们的关系

> **改代码在 ① 或 ③ 都行，但「进 GitHub」只认 ①；「上线」只认 ③。**

昨天"改错版本"的根因就是把 ③ 的旧副本（25824）当成了 ①。

### 2.3 怎么快速确认自己没站错位置

```bash
# 在哪个目录，就看有没有 .git
cd /f/repos/cuotipu && ls -d .git        # 有 → 这是仓库①，可提交
cd /c/Users/LENOVO/WorkBuddy/2026-09-07-21-23-23/taohuadao-cuotipu && ls -d .git
                                          # 无 → 这是部署源码③，不能提交
```

| 目录 | 有 .git？ | 用途 | 能不能 push |
|---|---|---|---|
| `F:\repos\cuotipu` | ✅ 有 | 代码仓库 | 能 |
| `C:\...\2026-09-07-...\taohuadao-cuotipu` | ❌ 无 | 线上部署源码 | 不能 |

---

## 三、版本时间线

```
v1.0.0                 v2.0.0                      v3.0.0
2026-12-02             2026-12-02                  2026-12-04
   │                      │                           │
   ●──────────────────────●───────────────────────────●  main
   首次入库                补图/旋转/打印勾选            切题/日期/精简/资料库
   （脱敏基线）            ⚠ 误在 25824 迭代             ✅ 以 21253 为准

标签清单：
  v1.0.0                          错题平台 V1.0 基线
  v2.0.0                          错题平台 V2.0（旧地址时代）
  v3.0.0  ← 当前                 错题平台 V3.0（现行线上版本）
  错题平台-V2.0版本-20261202      中文标签（给人看）
  错题平台-V3.0版本-20261204      中文标签（给人看）
```

> 标签是"快照"，不是"分支"。打上标签的那一刻的代码就被永久固定，之后随便改都不影响它。

---

## 四、日常改代码：五步流程

```mermaid
flowchart TD
    A([开始]) --> B["① 拉最新<br/>cd /f/repos/cuotipu<br/>git pull"]
    B --> C["② 改代码<br/>（在部署目录 ③ 改，<br/>或直接在仓库 ① 改）"]
    C --> D["③ 同步到仓库<br/>把改动的文件复制到<br/>F:\repos\cuotipu"]
    D --> E["④ 本地自测<br/>node server.js<br/>浏览器开 localhost:8899"]
    E --> F{测试通过?}
    F -- 否 --> C
    F -- 是 --> G["⑤ 提交推送<br/>git add -A<br/>git commit -m '说明'<br/>git push"]
    G --> H{要发版?}
    H -- 是 --> I["打标签<br/>git tag v3.1.0<br/>git push origin --tags"]
    H -- 否 --> J([结束])
    I --> K["通知 WB 发布到线上"]
    K --> J
```

### 分步说明（含易错点）

**① 拉最新** —— 防冲突的第一道闸

```bash
cd /f/repos/cuotipu
git pull
```

> 如果提示 `Already up to date.` 说明本地已是最新，正常。

**② 改代码** —— 在哪改都行，但记住要同步

推荐直接在 `F:\repos\cuotipu` 改，省掉第③步复制。
若在部署目录改（因为要在那儿跑起来测），就必须做第③步。

**③ 同步到仓库** —— 最容易漏的一步

```powershell
# PowerShell 一条命令搞定（按需增删文件）
$src = "C:\Users\LENOVO\WorkBuddy\2026-09-07-21-23-23\taohuadao-cuotipu"
$dst = "F:\repos\cuotipu"
Copy-Item "$src\server.js"        "$dst\server.js"        -Force
Copy-Item "$src\public\app.js"    "$dst\public\app.js"    -Force
Copy-Item "$src\public\styles.css" "$dst\public\styles.css" -Force
```

**④ 本地自测** —— 别把坏代码推上去

```bash
cd /f/repos/cuotipu
node server.js
# 另开一个终端
# 浏览器访问 http://localhost:8899
```

> 端口被占用？先停掉旧进程，或临时换端口：`PORT=8898 node server.js`

**⑤ 提交推送**

```bash
git add -A
git commit -m "fix: 修好某某问题"
git push
```

> 提交说明建议用前缀：`feat:` 新功能 / `fix:` 修 bug / `docs:` 文档 / `release:` 发版

---

## 五、发一个新版本（打标签）

```mermaid
flowchart LR
    A["代码已提交并<br/>git push"] --> B["git tag v3.1.0"]
    B --> C["git push origin --tags"]
    C --> D["GitHub 上出现<br/>Releases/Tags 记录"]
    D --> E["在 VERSIONS.md<br/>补一行版本记录"]
    E --> F["再提交一次<br/>git commit + push"]
```

### 版本号怎么编

```
v3 . 1 . 0
  │   │   └── 修订号：小修补、文案（不改变行为）
  │   └────── 次版本号：加功能、改交互
  └────────── 主版本号：大改版、数据结构变更
```

| 改动类型 | 示例 | 版本号 |
|---|---|---|
| 修 bug / 调文案 | 修好某按钮点不动 | v3.0.1 |
| 加功能 | 新增"错题导出 Excel" | v3.1.0 |
| 大改版 | 整体重构、换数据模型 | v4.0.0 |

### 完整发版命令

```bash
cd /f/repos/cuotipu
# 1. 确认代码已提交
git status                      # 应显示 nothing to commit

# 2. 打标签（附说明，推荐）
git tag -a v3.1.0 -m "v3.1.0：新增错题导出 Excel"

# 3. 推送标签
git push origin --tags

# 4. 在 VERSIONS.md 补记录后，再提交一次
git add VERSIONS.md
git commit -m "docs(version): 补 v3.1.0 版本记录"
git push
```

> 中文标签（如 `错题平台-V3.1版本-20261210`）可一起打，方便人看；英文 `v3.1.0` 给机器看。

---

## 六、回退：三种场景，别用错

```mermaid
flowchart TD
    Q{我想干什么?}
    Q -->|只看一眼旧版本<br/>不改任何东西| A["git switch --detach v3.0.0<br/>看完 git switch - 回来"]
    Q -->|确认要退回去<br/>丢掉之后所有改动| B["git reset --hard v3.0.0<br/>⚠ 不可恢复"]
    Q -->|只恢复某一个文件| C["git checkout v3.0.0 -- public/app.js"]
    Q -->|已经 push 了<br/>要撤销远程| D["git revert &lt;提交号&gt;<br/>（生成反向提交，安全）"]
```

### 三种方式的区别（务必看清）

| 方式 | 影响本地文件 | 影响远程 | 可恢复 | 用在什么时候 |
|---|---|---|---|---|
| `git switch --detach` | 切换到旧版内容 | 否 | 是（`git switch -`） | 只想看看旧版长什么样 |
| `git checkout v3.0.0 -- 文件` | 只改这一个文件 | 否 | 是（再 checkout 回来） | 某文件改坏了，单独还原 |
| `git reset --hard` | **全部改回旧版** | 否（需再 push） | **否，慎用** | 确定不要新改动 |
| `git revert` | 生成一个新提交抵消旧提交 | 是 | 是 | 已推送到远程、要撤销 |

> **铁律**：已经 `push` 到 GitHub 的提交，不要用 `reset --hard` 硬退再强推，用 `revert`。
> 只有自己本地、没推过的提交，才用 `reset`。

### 回退后别忘了

```bash
# 若是要上线回退后的版本，需重新发布
# 并重启本地服务
powershell -ExecutionPolicy Bypass -File scripts\Register-Autostart.ps1 -Restart
```

---

## 七、常见问题排查

| 现象 | 原因 | 处理 |
|---|---|---|
| `fatal: not a git repository` | 当前目录不是仓库 | `cd /f/repos/cuotipu` 再来 |
| `Permission denied (publickey)` | SSH key 没配好 | 检查 `ssh -T git@github.com`，重新加 key |
| `Updates were rejected` | 远程有你本地没有的提交 | 先 `git pull --rebase`，再 `git push` |
| `CONFLICT (content)` | 同一文件两边都改了 | 打开文件删掉 `<<<<<<<` 标记，保留要的，再 `git add` + `commit` |
| 提交后发现漏了文件 | 忘了 `git add` | 补 `git add 文件` + `git commit --amend`（未 push 时） |
| 提交信息写错 | 手误 | 未 push：`git commit --amend`；已 push：算了，别改历史 |
| 想看某文件改了什么 | — | `git log -p public/app.js` |
| 想撤销还没提交的改动 | — | `git checkout -- 文件名` |
| 仓库太大/很慢 | 历史里有过大文件 | 联系 WB 处理（git filter-repo） |

---

## 八、安全红线（写死在流程里）

### 8.1 绝对不能提交的文件

| 文件 | 里面有什么 | 状态 |
|---|---|---|
| `data.json` | 学生错题、作文、账号密码哈希 | 已被 `.gitignore` 排除 |
| `vlm_config.json` | 火山方舟 API Key | 已排除 |
| `seed.local.json` | 真实账号密码 | 已排除 |
| `pull-online-data.js` 里的明文密码 | 管理员工号密码 | **已改为从 seed.local.json / 环境变量读取** |
| `backup_*/` | 历史数据备份 | 已排除 |
| `manual/` | 操作手册原件（含截图） | 已排除 |

### 8.2 提交前自检三步

```bash
# 第一步：看要提交什么（重点看有没有 data.json / 密钥）
git status

# 第二步：确认敏感文件真的被忽略（有输出=已被忽略）
git check-ignore -v data.json vlm_config.json seed.local.json

# 第三步：确认没有密钥字样溜进来
git diff --cached | grep -iE "password|apiKey|secret|token" | head
```

> 第三步有输出就要停下来看清楚，别直接 `commit`。

### 8.3 如果真误传了密码

1. **立刻改密码**（这是唯一有效的止损）
2. 从仓库移除该文件：`git rm --cached 文件名`
3. 补进 `.gitignore`
4. 历史里仍有残留，需要重写历史（找 WB 用 `git filter-repo`）
5. 私有仓库也要当泄露处理——GitHub 的私有不是绝对安全

---

## 九、命令速查表

### 查看

| 目的 | 命令 |
|---|---|
| 当前提交 | `git log --oneline -1` |
| 最近 10 条 | `git log --oneline -10` |
| 某文件历史 | `git log -p public/app.js` |
| 谁改的某行 | `git blame public/app.js` |
| 所有标签 | `git tag -l` |
| 标签详情 | `git show v3.0.0` |
| 改了什么 | `git diff`（未暂存） / `git diff --cached`（已暂存） |
| 远程地址 | `git remote -v` |

### 提交

| 目的 | 命令 |
|---|---|
| 暂存全部 | `git add -A` |
| 暂存单个 | `git add public/app.js` |
| 提交 | `git commit -m "说明"` |
| 提交并补说明 | `git commit -m "标题" -m "正文"` |
| 推送到远程 | `git push` |
| 推送标签 | `git push origin --tags` |

### 撤销

| 目的 | 命令 |
|---|---|
| 撤销未暂存改动 | `git checkout -- 文件名` |
| 撤销暂存 | `git reset HEAD 文件名` |
| 改最后一次提交信息 | `git commit --amend` |
| 安全撤销已推送提交 | `git revert 提交号` |

---

## 十、一图看懂"改完代码到上线"全链路

```
   改代码                 进仓库                上 GitHub           上线
┌──────────┐      ┌──────────────┐      ┌────────────┐      ┌─────────────┐
│ 部署目录  │ ───► │ F:\repos\    │ ───► │  GitHub    │      │ 21253 线上  │
│ ③ 或仓库①│ 复制 │ cuotipu ①    │ push │  Ashie007  │      │ 云端运行     │
└──────────┘      └──────────────┘      └────────────┘      └─────────────┘
                         │                                        ▲
                         │  git tag v3.x.0                        │
                         ▼                                        │
                  ┌──────────────┐                    ┌───────────────────┐
                  │ 版本快照      │                    │ 由 WB 执行发布     │
                  │（可随时回退）  │                    │ （workbuddy 发布）  │
                  └──────────────┘                    └───────────────────┘

关键：GitHub 上的是"代码"，线上跑的是"代码+数据"。
      data.json 永远不进 GitHub，反向从线上拉（pull-online-data.js）。
```

### 上线前的标准动作（沿用发布纪律）

```bash
cd /f/repos/cuotipu
node pull-online-data.js     # ① 先把线上最新数据拉回本地（防止旧库覆盖新数据）
# ② 确认代码已 push、标签已打
# ③ 让 WB 执行发布到 cuotipu-21253
```

---

## 十一、遇到问题找谁

| 情况 | 找谁 | 说明 |
|---|---|---|
| 代码改坏了想回退 | 自己按第六章操作 | 有标签兜底，不用慌 |
| 推送报错看不懂 | 截图给 WB | 把报错全文发过来 |
| 密码疑似泄露 | **先改密码**，再找 WB | 清理仓库是第二步 |
| 要发新版本上线 | 找 WB | 发布工具只有 WB 能调 |

> 最后一条铁律：**不确定的时候，先 `git status` 看清楚，再动手。**
> Git 几乎不会主动删你的东西，怕的是 `reset --hard` 和 `push --force` 这两条命令。

---

*文档版本：v1.0 ｜ 最后更新：2026-12-04 ｜ 对应代码版本：v3.0.0*
