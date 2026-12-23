# Poker Equity · 德州扑克胜率与牌局管理

面向 iPhone 的离线 Texas Hold’em 个人练习、模拟牌局和复盘工具。应用在浏览器内运行，所有胜率计算和记录都由当前设备处理。没有登录、服务器数据库、分析追踪、外部运行时 API 或 CDN。

## 功能

- **牌桌**：2–10 人无限注德州扑克，设置 Hero、筹码、BTN、SB/BB、可选 Ante。自动分配位置及行动顺序，支持 Heads-up。
- **下注**：弃牌、过牌、跟注、下注、加注至/增加、全下、快捷下注、撤销重做、筹码修正、全下跑牌、摊牌结算、庄家轮转。
- **底池**：处理短筹码全下、累计不足额加注、主池、边池、未跟注金额返还，以及平局筹码分配。摊牌时每个有资格底池分别结算。
- **快算**：输入玩家人数、Hero 两张手牌、0–5 张公共牌和可选已知对手牌、死牌。无需初始化牌桌。
- **权益**：独赢、平局、失败、权益、当前最佳牌型、计算耗时、近似抽样误差和模拟次数。提供 Hero 可赢底池、跟注最低权益、底池赔率、有效筹码比及按 BB 计量筹码。
- **复盘**：已完成牌局自动归档，按日期筛选、播放行动快照、逐步前进或返回、查看各阶段权益和筹码变化，导出及导入 JSON。
- **设置**：5,000 / 20,000 / 100,000 次模拟，深色或浅色模式，应用新版本确认更新。
- **PWA**：独立图标、主屏幕模式、资源预缓存、离线 Worker、IndexedDB 持久化。

## 固定玩家与旁观记录

1. 在「玩家」中创建昵称和长期备注，也能在开桌页添加。在对应座位选择档案，或在结算前点座位绑定。统计按档案编号关联，换座、改名和轮转不改变归属。临时玩家和旧版未绑定的历史不会按同名自动合并。
2. 逐步记录实际动作。Hero 弃牌后继续记录其余玩家，无需补填 Hero 的底牌。摊牌可录入零张、一张或两张底牌，未知牌留空。手牌不全时为主池、边池分别点选实际赢家，可多选。若其余人都弃牌，结算页能补录赢家自愿亮出的牌。点击座位可以保存本局观察。
3. 在「玩家」展开档案查看净筹码、获池次数、逐局动作、已知牌和笔记。只汇总已结算的牌局，撤销和重新结算按牌局 ID 更新。移出常用名单会保留历史。清空历史会清除统计和本局观察，保留名单与长期备注。不同盲注的净筹码直接相加。
4. 入池率和翻前加注率按有翻前行动的局数计算。3-Bet 分母为面对一次加注且可再加注的机会。持续下注统计翻前最后加注者在翻牌首次行动时能率先下注的机会。样本未满 15 局不贴松紧标签。不亮牌仍计入行动、输赢和机会分母。河牌进攻后已知双牌中的高牌比例仅是诈唬倾向的弱信号，存在选择偏差。备注不参与计算。
5. 数据仅保存在本机。建议在「复盘」中定期导出备份，文件包含昵称、备注和已知底牌。跨设备导入会按编号合并，已有档案保留本机名称和备注。

## 技术架构

| 层 | 实现 |
|---|---|
| UI | React、TypeScript、Tailwind CSS、Lucide React |
| 业务规则 | 独立且可测试的 TypeScript 状态机、座位与底池模块 |
| 胜率 | Web Worker、Monte Carlo、可行时精确枚举 |
| 状态 | Zustand、每次操作的不可变快照、撤销与恢复 |
| 存储 | IndexedDB、版本化 JSON 格式 |
| 构建与离线 | Vite、vite-plugin-pwa、Workbox |
| 测试与发布 | Vitest、TypeScript、GitHub Actions、GitHub Pages |

```text
poker-equity/
├── .github/workflows/deploy.yml    # main 分支自动构建、测试及部署
├── public/icons/                  # PWA PNG 图标
├── scripts/verify-build.mjs         # 生产资源与缓存路径检查
├── src/
│   ├── core/
│   │   ├── cards.ts               # 52 张牌模型及重复检测
│   │   ├── evaluator.ts           # 5–7 张牌最佳五张比较
│   │   ├── equity.ts              # 模拟及精确枚举、子集权益
│   │   ├── game.ts                # 状态、规则、结算、筹码指标
│   │   ├── pots.ts                # 主池、边池、退回计算
│   │   ├── seats.ts               # 玩家位置与轮转
│   │   ├── analysis.ts            # 状态转计算输入及底池权益
│   │   └── *.test.ts              # 确定性算法与规则测试
│   ├── workers/equity.worker.ts   # 可终止的后台线程
│   ├── store/
│   │   ├── app.ts                 # Zustand 状态、历史与撤销恢复
│   │   ├── database.ts            # IndexedDB 存取
│   │   └── database.test.ts       # 恢复与撤销恢复测试
│   ├── components/               # 牌桌、选牌、下注、快算、复盘、设置
│   ├── App.tsx                    # Hash 导航与 PWA 更新
│   ├── main.tsx
│   └── styles.css
├── vite.config.ts                 # GitHub Pages base、PWA Manifest
├── package.json
└── package-lock.json
```

### 算法与赔率

已知牌从完整 52 张牌中扣除。快算、复盘阶段权益和牌桌的随机基准中，未知对手手牌及未发出的公共牌无放回均匀抽样。每次比较牌面等级及踢脚牌，平局时按获胜玩家人数分配权益。

`Equity = (独赢样本数 + 每次平局的 1 / 获胜人数之和) / 样本数`

当所有合法牌分配数不超过 50,000 种时自动穷举，显示“精确枚举”。其他情况按照设置运行随机模拟，并展示权益抽样误差的近似 95% 半宽。各底池的对手子集权益由同一次模拟结果推导。下注动作会触发行为预测重算，随机基准可复用。赔率按 Hero 在当前局面跟注后有资格分享的底池计算，SPR 使用 Hero 与仍在局中的对手最大有效剩余筹码与有资格底池的比率。

牌桌的「行为预测权益」用位置、人数、有效筹码、当前底池、加注轮次、下注尺度和各街当时的牌面给每组合法底牌分配相对权重。固定玩家历史通过向通用频率平滑的方式调整范围。精确枚举按权重乘积累计，模拟按座位逐个排除已用牌并用各座位的剩余概率质量做重要性校正，最后均匀补公共牌。展开对手查看按花色类型合并的 13×13 概率表。没有可用行动时复用随机权益。个人统计排除当前局。模型使用启发式参数，未经真实牌局校准。枚举只保证给定权重下的计算精度，抽样误差不包含模型偏差，权益也不包含未来弃牌。

未知手牌的均匀随机模型不考虑玩家范围、位置倾向、行为信息或未来下注策略，不能作为实际比赛的确定胜率。牌型评估支持皇家同花顺、A2345 顺子、同牌型踢脚、公共牌平局及多人平分。

筹码使用整数单位；如使用小数面额，建议全部按最小筹码面值换算成整数。已无筹码的座位在下一局跳过。多名玩家平分且有余数时，按庄家左侧起顺时针发放余数筹码。无法看到所有对手手牌时，可以选择各底池的实际赢家。

### 牌局操作

1. 进入“牌桌”，选择玩家数、Hero、庄家、盲注、前注及筹码，点击开始牌局。
2. 点击 Hero 手牌和其他玩家座位输入已知牌。重复牌自动置灰。点击选牌位连续录入，清除或替换时保留牌组唯一性。
3. 根据高亮玩家输入实际行动，快捷金额会填写加注输入框，确认后执行。Raise To 是本轮下注总额，Raise By 是相对当前最高下注的增量。
4. 当前下注轮结束后，在桌面中点击相应公共牌位继续。全下时可直接连续录入剩余公共牌。
5. 摊牌时已知所有相关手牌的底池自动比较牌型，其他底池可手动选择取得该池的真实赢家。
6. 结算后查看“复盘”，或点击“下一局”轮转位置、保留本局结余筹码。
7. 操作误录可用撤销/恢复，或点击玩家座位纠正筹码。回放使用真实状态快照。只有已有完整 Hero 手牌且至少一名有效对手的阶段才有可计算权益；后台会补算已经过但前台计算尚未完成的快照。

## 本地开发

推荐 Node.js 22 LTS（也可使用 Node.js 24）和 npm。先在 Mac 的终端进入项目目录。

```bash
cd /path/to/poker-equity
node --version
npm --version
npm install
npm run dev
```

在浏览器打开 [http://localhost:5173/poker-equity/](http://localhost:5173/poker-equity/)。

测试、类型检查、生产构建和子路径验证：

```bash
npm run test
npm run typecheck
npm run build
npm run verify:build
npm run preview
```

生产预览地址 [http://localhost:4173/poker-equity/](http://localhost:4173/poker-equity/)。生产部署仅需 `dist/` 内文件及 HTTPS 静态托管。开发 Vite 服务默认不注册 Service Worker，生产预览在 localhost 安全上下文中会注册。

### Mac 与 iPhone 同一局域网测试

1. Mac 和 iPhone 连接同一个 Wi-Fi。
2. Mac 在终端运行 `npm run dev`，查看 Vite 输出的 Network 地址，例如 `http://192.168.1.10:5173/poker-equity/`。如需查询 Wi-Fi IP，可运行 `ipconfig getifaddr en0`（其他网卡名称按设备而定）。
3. 在 iPhone Safari 输入对应 Network 地址。若无法访问，检查 Mac 防火墙是否允许 Node.js 入站连接、Wi-Fi 是否隔离设备。
4. 使用 2 人和 10 人桌，测试公共牌、下注金额、历史回放与深浅色模式。用 Safari 刷新并确认当前牌局恢复。
5. 普通局域网 HTTP 可验证界面、规则与本地存储。iPhone 的完整 PWA 离线缓存安装应使用下述 GitHub Pages HTTPS 地址。

## GitHub Pages 自动部署（唯一目标平台）

仓库名固定为 **poker-equity**，公开站点的项目路径为：

```text
https://<你的GitHub用户名>.github.io/poker-equity/
```

### 第一次部署

当前项目中已经包含 GitHub Pages 自动化配置。执行下述首次推送前，请确认你愿意将代码公开到自己的仓库。GitHub Free 的 Pages 支持公开仓库；若你已拥有支持私有仓库 Pages 的计划，也可以使用私有仓库，但站点仍可能是公开可访问的。个人数据只存本机，不应放入仓库。

1. 登录 GitHub，进入 [New repository](https://github.com/new)，创建名为 `poker-equity` 的空仓库。免费部署时选择 Public。不要选自动生成 README、.gitignore 或 License，避免首次推送合并冲突。
2. 打开仓库的 **Settings → Pages**。在 **Build and deployment → Source** 选择 **GitHub Actions**。如果仓库尚空导致暂时无法设置，先完成首次推送再设置。
3. 在本地项目中确认没有个人牌局 JSON、密钥、环境文件等内容。以下命令中的 `YOUR_GITHUB_USERNAME` 替换成真实用户名。已有 `origin` 时先确认 `git remote -v`，按需要使用 `git remote set-url origin ...`。

   ```bash
   git status --short
   git remote -v
   git add .
   git diff --cached --stat
   git commit -m "Build Poker Equity PWA"
   git branch -M main
   git remote add origin https://github.com/YOUR_GITHUB_USERNAME/poker-equity.git
   git push -u origin main
   ```

4. 在仓库 **Actions** 查看 “Test and deploy GitHub Pages”。构建任务会进行 `npm ci`、Vitest、TypeScript 类型检查、Vite 构建及 PWA 资源验证。任一命令失败会阻止发布。
5. 如果首次工作流因 Pages 设置未启用而失败，回到 Pages 设置选定 GitHub Actions，再在失败的 workflow 页面选择 Re-run jobs，或从 Actions 的 workflow 页面点击 Run workflow。
6. Actions 的 deploy 任务成功后，进入 **Settings → Pages**，点击部署的站点链接。确认 URL 包含 `/poker-equity/`，并检查 HTTPS 生效。

后续更新只需将经过本地测试的代码提交并推送到 main，自动化会重新构建、验证及发布。仓库的 `.github/workflows/deploy.yml` 不使用第三方部署服务或密钥。

参考 GitHub 官方说明：[配置发布来源](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)、[自动部署网站](https://docs.github.com/en/get-started/start-your-journey/deploying-your-website-automatically)。

### 子路径、Service Worker 与更新

- Vite `base`、Manifest `id/start_url/scope` 均为 `/poker-equity/`。
- HTML 图标地址相对于应用根目录，Worker 由 Vite 生成同一子路径下的哈希文件。
- 页面采用 `#/table`、`#/quick`、`#/history`、`#/settings` 等 Hash 路由，刷新不会请求 GitHub Pages 中不存在的服务器路径。
- Workbox 将 HTML、CSS、JS、Worker、图标等构建产物预缓存。导航回退为 `/poker-equity/index.html`，应用只在其 scope 内工作。
- 应用首次从 HTTPS 网站加载后等待出现“已可离线使用”。新版本会提示“发现新版本”，选择“稍后”可继续当前牌局，点击“更新”后等待 IndexedDB 写入完成，再切换 Service Worker 并刷新页面。

### iPhone Safari 安装

1. 用 Safari 打开 GitHub Pages 提供的 HTTPS 地址。
2. 等待应用首次加载及“已可离线使用”提示。
3. 点 Safari 的分享菜单，在列表中选择“添加到主屏幕”。如果系统显示“作为 Web App 打开”开关，请开启它。
4. 点击“添加”，回到主屏幕点击 Poker Equity 图标。
5. 在安装后的独立窗口联网打开一次，完成该窗口的缓存和数据初始化。iOS 系统版本不同，Safari 标签与主屏幕应用的存储可能相互独立，请以安装后窗口作为主要使用环境。

Apple 官方说明：[将网站添加为 iPhone Web App](https://support.apple.com/en-my/guide/iphone/iphea86e5236/27/ios/27)。

### 离线验证步骤

1. 首次打开 HTTPS 生产地址并等待资源缓存完成。
2. 进入主屏幕应用并创建测试练习牌局，输入 Hero 手牌，等待 20,000 次模拟结果。
3. 结束应用，从控制中心开启飞行模式，关闭 Wi-Fi、蜂窝网络。
4. 从主屏幕重新打开。确认原牌局、手牌、盲注、已录入筹码和历史记录恢复。
5. 修改牌面、执行下注、计算新胜率，完成一局并打开复盘。
6. 重新联网后如出现版本更新提示，可先继续牌局，空闲时点击更新，然后确认历史仍然存在。

## 数据、版本和迁移

当前 schema 为 1；IndexedDB 名称为 `poker-equity`，数据库版本为 1，使用 `local` 对象仓库保存 `app` 键。该快照包括当前牌局、撤销恢复、历史完成牌局、设置和 schema 版本。操作后按顺序执行原子写入，失败会在界面提示。应用只有在数据恢复后才开放交互。

更新静态资源不会删除 IndexedDB。后续如果字段或数据库结构变化，需要提升相应版本，并在 `openDatabase` 的 `onupgradeneeded` 和 Zustand 的 `load` 中添加从旧版本到新版本的无损迁移。先读取已有记录、补齐新字段、验证并写回，再开放交互，保留不认识的数据版本以供兼容版本恢复。发布前测试旧数据升级、当前手牌和历史回放。

导出的历史格式为 `{ "version": 1, "history": [...], "profiles": [...] }`，旧备份缺少 profiles 时按空名单读取。导入合并相同牌局 ID 的记录。用户可在复盘页面导出为文件保留长期备份。主动清除网站数据、卸载应用、系统回收存储或更换域名都会影响本地数据，请使用同一 HTTPS 域名并定期导出所需记录。当前牌局及历史不在项目文件夹中，`.gitignore` 排除默认历史导出文件名、环境配置及构建产物。

## 测试覆盖

核心测试包含牌型排序、A2345、踢脚牌、多人平局、部分已知牌、死牌、重复检测、已知精确枚举结果、种子随机模拟、对手子集权益、Heads-up 盲注和行动顺序、最小加注、短筹码全下及累计重开、边池、未跟注返还、筹码守恒、余数筹码、Ante、庄家轮转、修改公共牌以及 IndexedDB 状态恢复。

### 本地验收记录

- `npm ci` 已在本地完成，锁文件包含 Linux（GitHub Actions）及 macOS 构建所需的 Vite 平台依赖。
- 22 项 Vitest 测试、TypeScript 类型检查、生产构建及 GitHub Pages 路径/缓存资源检查全部通过。
- 使用 390 × 844 的浏览器视口完成 2 人与 10 人牌桌测试、连续选牌、重复牌禁用、权益计算及行动顺序检查。
- 实测双人河牌皇家同花顺 990 种合法对手底牌精确枚举，独赢及权益均为 100%。
- 在浏览器实际收到新版本提示并手动更新后，当前牌局与历史仍可读取。
- 停止本地预览服务器后重新加载已缓存应用，仍可执行 20,000 次胜率模拟、恢复当前牌局、跟注及读取已归档历史。
- 真实 iPhone Safari 的主屏幕安装及飞行模式验收需要在 GitHub Pages HTTPS 首次部署后执行。
