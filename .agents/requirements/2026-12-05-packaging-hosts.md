# 打包设备与连接方式

各平台只能在自己的主机上打包：脚本在 `apps/desktop/scripts/package-target.ts` 里按目标校验主机平台。以下是 2026-12-05 实测可用的连接方式，凭据在各自的 SSH 配置里，本文不记录密钥。

## 拓扑

本机（Windows x64）直接可达的两台 x86_64 Linux 通过 `evader84.picp.io` 的端口隧道暴露：

```
本机 ──(22222)──> evader84.picp.io ──> waterrun@green  192.168.10.40  Rocky Linux 10.2 x86_64   → Linux x64 DEB
本机 ──(26022)──> evader84.picp.io ──> yynicepc@red    192.168.10.57  Debian 13 x86_64          → Linux x64 RPM
```

从 `green` 再跳两台内网机器，它们只监听 127.0.0.1，必须经 `green` 中转：

```
green$ ssh yymacstudio   → macOS（Apple Silicon）              → macOS arm64 DMG
green$ ssh dgxspark      → NVIDIA DGX Spark，aarch64 Linux     → Linux arm64 DEB
```

## 命令

```powershell
ssh -p 22222 waterrun@evader84.picp.io          # Linux x64 DEB 主机
ssh -p 26022 yynicepc@evader84.picp.io          # Linux x64 RPM 主机
ssh -p 22222 waterrun@evader84.picp.io 'ssh yymacstudio "uname -sm"'   # macOS
ssh -p 22222 waterrun@evader84.picp.io 'ssh dgxspark "uname -sm"'      # Linux arm64
```

本机 `~/.ssh/config` 里另有 `remote`（evader84.picp.io:26222，waterrun）与 `prod`（120.26.94.32）；`prod` 只有 Node 22 且没有 pnpm，不适合打包。`green`/`red`/`blue` 这三个 192.168.10.x 地址在本机直连会超时，要经端口隧道。

## 每台主机的打包前提

| 目标 | 主机 | 需要 |
| --- | --- | --- |
| Linux x64 DEB | green | Node ≥24.22.3、pnpm 11.x、`cc`、`musl-gcc`、`tar`、`rpmbuild`（debian 包由打包脚本自带的 7-Zip 生成，不需要 `dpkg-deb`） |
| Linux x64 RPM | red | 同上；`dpkg-deb` 不需要 |
| Linux arm64 DEB | dgxspark | 同 Linux x64 DEB，另需 aarch64 的 `cc`/`musl-gcc` |
| macOS arm64 DMG | yymacstudio | Xcode 命令行工具、Node ≥24.22.3、pnpm 11.x |
| Windows x64 | 本机 | VS 2026 + x64 Spectre 库（`VCToolsVersion=14.52.36629`、`MSVCPreviewEnabled=true`）、Python、NSIS、tar |

## 网络限制（2026-12-05 实测）

- `green` 上的 `git clone https://github.com/...` 与 GitHub HTTPS 大文件下载会断（`OpenSSL SSL_read: SSL_ERROR_SYSCALL`），`nodejs.org` 的 tarball 也拉不下来。可行做法：本机 `git archive`/浅克隆打包后用 `scp` 传过去；Node 与 Python 运行时压缩包在本机下载、校验 SHA-256 后按 `<sha256>` 命名丢进 `apps/desktop/.desktop-build/downloads/`。
- Electron 走镜像可用：`export ELECTRON_MIRROR=https://registry.npmmirror.com/-/binary/electron/`。
- npm registry 直连正常。

## 构建环境变量

工作树若来自 tar 包而非 git 克隆，需要显式提供提交号与脏标记：

```sh
export DSH_CLIENT_COMMIT_HASH=<40 位提交>
export DSH_DESKTOP_BUILD_COMMIT=<40 位提交>
export DSH_DESKTOP_BUILD_DIRTY=0
```

若目录里带 `.git`（浅克隆），打包脚本会自己读 `git rev-parse HEAD`，不需要这些变量。
