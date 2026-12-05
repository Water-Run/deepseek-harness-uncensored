# 2026.12.05.0 发布事故复盘与固化规则

这份文档记录一次发布里犯下的每一处错误、它为什么会漏过去，以及现在由哪一步拦住它。下次发版前先读这份，不要从头再犯一遍。

## 一句话结论

发布不是「传完文件」，而是「用户装上就能用，且能自己更新」。判断标准有三条：装得上、能对话、能更新。2026.12.05.0 第一次发布时三条里有两条不成立。

## 错误清单

### 1. 发行说明标题自造了一个

- **现象**：标题写成 `DeepSeek Harness Uncensored 2026.12.05.0`，此前每版都是 `DSHU <版本>`。
- **为什么漏掉**：直接照着「产品全称」写，没有回看上一版的 Release 列表。
- **现在的规则**：标题固定 `DSHU <版本>`，由 `scripts/acceptance/verify-release.mjs` 比对。
- **证据**：`PASS release title — DSHU 2026.12.05.0`。

### 2. 资产比上一版多传了两个

- **现象**：多传 `linux-x64-unsigned.tar.gz` 与 `linux-arm64-unsigned.tar.gz`，上一版没有这两个格式。
- **为什么漏掉**：按「构建产出了什么就传什么」，而不是按「上一版发布面是什么」。
- **现在的规则**：资产集合固定为五个安装包 + macOS 更新 ZIP + 两个 blockmap + 四个 `latest*.yml`；脚本逐项比对，多一个少一个都失败。
- **证据**：`PASS asset set — 12 assets`。

### 3. 资产名不是更新器认的名字（更新直接不可用）

- **现象**：上传的是构建名 `deepseek-harness-uncensored-<版本>-win-x64-unsigned.exe`，而更新器按 `DSHU-<版本>-<平台>-<架构>` 选包（`apps/desktop/src/updates/github-release.ts`）。
- **后果**：应用内「检查更新」永远取不到包。
- **为什么漏掉**：手工 `gh release upload`，绕开了仓库自带的 `pnpm --dir apps/desktop run deliver` + `deliver:github`（收集器会把文件名改成 `DSHU-…` 并把 `latest*.yml` 里的 `url` 一起改写）。
- **现在的规则**：发布资产只能由收集器产出；手拼资产视为缺陷。`verify-release.mjs` 按更新器的命名规则逐个核对。
- **证据**：`PASS channel latest.yml — DSHU-2026.12.05.0-win-x64.exe`。

### 4. 正文缺校验表，更新器直接报错

- **现象**：用户侧报 `desktop update: expected one installer checksum list in the release notes`（issue #35 的第二条评论）。
- **原因**：更新器要求正文里**恰好一份** `<!-- dshu-installers-v1 [{name,size,sha256,sha512}…] -->`，手写的说明里没有。
- **现在的规则**：正文由 `deliver:github` 生成；`verify-release.mjs` 校验「只有一份」且每条 size/digest 与实际资产一致。
- **证据**：`PASS checksum table matches assets — 5 receipts`。

### 5. 包里三个插件没有编译产物，装完连会话都发不出去

- **现象**：全新安装后新建会话报 `active Service "sessionController" is unavailable`（issue #41）。
- **原因**：`dsh-session-query-sqlite` 没登记进 `tsconfig.host.json`，从未被任何聚合工程编译；`dsh-uncensored-armor` 与 `dsh-refusal-retry` 的 tsconfig 带 `emitDeclarationOnly`，只出 `.d.ts`。三者 `main` 指向 `lib/index.js`，干净构建后只有 `src/`，宿主导入失败，`sessionQuery` 缺失，`sessionController` 永远 pending。
- **为什么漏掉**：开发树的 `lib/` 里有合并前留下的旧产物，本机构建一直正常；烟测只驱动 Host 与主载荷，没有检查「声明的入口是否存在」，也没有跑过一次真实对话。
- **现在的规则**：打包新增 `runtime:declared-entries`（`apps/desktop/scripts/shipped-entries.ts`），模块落地后逐个核对 `main`/`exports` 声明的入口，缺失即中止并列出包名。
- **证据**：`scripts/acceptance/real-usage.mjs` 在 macOS 与 Windows 上均 `PASS shipped runtime entries — 392 packages, missing 0`。

### 6. 发布前没有在真机上装过、用过

- **现象**：上面第 5 条只要装一次、点一次「新建会话」就能发现，却在发布之后由用户发现。
- **现在的规则**：[真机验收清单](2026-12-06-real-usage-acceptance.md) 与 `scripts/acceptance/real-usage.mjs`。发布前必须在一台真机上跑完：安装 → 启动 → 四模式可选 → 新建会话 → 发一条消息有回复 → 破甲请求不被拒 → 重启后会话接续 → 菜单检查更新命中本版。
- **硬性要求**：模型回复与破甲两项需要 `DEEPSEEK_API_KEY`，没有 key 时脚本报 SKIP；**SKIP 不能当成通过**。

### 7. 提交信息里出现乱码

- **现象**：GitHub 上 2026-12-05 10:39 之前的 8 条提交标题显示为 `���� DSH 0.2.3-alpha.3 …`。
- **原因**：那批提交在写入时就已经是替换字符（提交对象里存的是 `EF BF BD`，不是 GBK 字节），事后无法用转码还原；重组前的原提交仍在本地对象库里，标题完好，可作为重建来源。
- **现在的规则**：提交信息一律用 UTF-8 文件经 `git commit -F` 写入，不把中文塞进 PowerShell 双引号字符串；推送前扫一遍 `git log --format=%s <范围> | grep -P '\xEF\xBF\xBD'`，命中即重写该提交。
- **已修复（2026-12-06）**：八条全部重写，`git log --format=%s | grep -c '锟\|�'` 为 0。其中两条按重组前的同名提交（tree 相同）恢复原标题 —— `版本统一到 2026.12.05.0`、`Office 技能工具名对齐、preset 默认值可选、关于页元数据与依赖分类`；其余六条原始字节已不可还原，按各自 diff 的实际改动重建标题（`合并上游 DSH 0.2.3-alpha.3 内核`、`修复 alpha.3 打包与发布链`、`整理会话日志持久化路径与 TypeScript 工程分层`、`补持久化变更说明与工具 schema 快照`、`补 Windows 沙盒验收脚本并修复旁问会话细节`、`准备 alpha.3 内核候选与发布材料`）。
- **代价**：重写改变了该点之后所有提交的 SHA，文档里的提交引用已同步；`backup-before-msg-rewrite` 分支与 `refs/original/` 保留重写前的历史。

## 发布流程（按顺序执行，跳步即缺陷）

1. `pnpm run build` 通过；`pnpm run verify:dshu-primary-modes` 与 `verify:dshu-product-rows` 通过。
2. 各平台打包：`package:desktop:win:x64:unsigned`、`linux:x64`、`linux:arm64`、`mac:arm64`。打包内部会跑 `runtime:declared-entries`。
3. 每台真机跑 `node scripts/acceptance/real-usage.mjs --app "<安装路径>"`，有 key 时带上 `DEEPSEEK_API_KEY`；出现 FAIL 或本该跑的 SKIP 就停。
4. 收集：`pnpm --dir apps/desktop run deliver -- --version <版本> --out <目录> --artifact … --feed … --auxiliary …`（文件改名与 `latest*.yml` 改写都在这一步）。
5. 暂存：`pnpm --dir apps/desktop run deliver:github -- --from <目录> --out <目录> --notes-file 发布稿/Release-<版本>.md`，得到 `installers/`、`upload-files.txt` 和带校验表的正文。
6. 上传：只上传 `upload-files.txt` 列出的资产；不要手工改名、不要手工加文件。
7. 发布后立刻跑 `node scripts/acceptance/verify-release.mjs --tag v<版本>`，全 PASS 才算发布完成。
8. 把最终哈希回填到 `发布稿/Release-<版本>.md` 与 `.agents/requirements/` 的发布记录里。

## 自动化落点

| 检查 | 位置 | 覆盖的错误 |
| --- | --- | --- |
| 声明入口齐全 | `apps/desktop/scripts/shipped-entries.ts`（打包步骤 `runtime:declared-entries`） | 5 |
| 真机可用性 | `scripts/acceptance/real-usage.mjs` | 5、6 |
| 发行面一致性 | `scripts/acceptance/verify-release.mjs` | 1、2、3、4 |
| 命名与校验表 | `apps/desktop/scripts/collect-release.ts`、`stage-github-release.ts` | 2、3、4 |
