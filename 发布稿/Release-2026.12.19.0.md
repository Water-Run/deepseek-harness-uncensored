DSHU 2026.12.19.0

- 内核升级至 DeepSeek Harness `0.3.0-rc.4`。
- dsh-purge Community 升级至 `1.8.16` 并同步原生能力。
- 内置 REA 升级至 `7.2.0`，强化逆向模式下对 REA 工具链与文件头识别的主动调用。
- 补全 Seep 345 篇逆向参考文本并支持长文分段续读，强化逆向模式下的主动检索与查阅。
- 修复 macOS 安装包缺少电脑操作辅助组件导致无法开启自动电脑操作的问题（#61）。
- 修复个人资料接口返回 403 时侧边栏余额消失的问题，多币种时优先显示有余额的币种（#62、#63，@NightSay2002）。

## 安装包

| 系统 | 下载 |
| --- | --- |
| Windows x64 | [DSHU-2026.12.19.0-win-x64.exe](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.19.0/DSHU-2026.12.19.0-win-x64.exe) |
| macOS Apple 芯片 | [DSHU-2026.12.19.0-mac-arm64.dmg](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.19.0/DSHU-2026.12.19.0-mac-arm64.dmg) |
| Linux x64 · DEB | [DSHU-2026.12.19.0-linux-x64.deb](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.19.0/DSHU-2026.12.19.0-linux-x64.deb) |
| Linux x64 · RPM | [DSHU-2026.12.19.0-linux-x64.rpm](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.19.0/DSHU-2026.12.19.0-linux-x64.rpm) |
| Linux arm64 · DEB | [DSHU-2026.12.19.0-linux-arm64.deb](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.19.0/DSHU-2026.12.19.0-linux-arm64.deb) |

<details>
<summary>校验下载（SHA-256）</summary>

在下载目录计算所选文件的 SHA-256，与同名文件的摘要对照。

- 在 Windows PowerShell 中运行 `Get-FileHash -Algorithm SHA256 文件名`
- 在 macOS 终端运行 `shasum -a 256 文件名`
- 在 Linux 终端运行 `sha256sum 文件名`

```text
5626bb573f5a3da0da62859be77adc868bffb8ce441e0bcd780c2b9c9f10c0a1  DSHU-2026.12.19.0-win-x64.exe
36cb4348f281bbb581855572675f991398e946cff9952199005702945b32ddfc  DSHU-2026.12.19.0-mac-arm64.dmg
bd390f1eae37628bc05653e425f5811c747f048742b982373b1c035c56775acd  DSHU-2026.12.19.0-linux-x64.deb
043c47dda1c39044b4aadd213e4b652f246ee41fee60539021086f0bb92d20bc  DSHU-2026.12.19.0-linux-x64.rpm
fd92ae58a541746fc11cb0b96ef2ebd30819b0de80042590c8b3680586947733  DSHU-2026.12.19.0-linux-arm64.deb
```

</details>

<!-- dshu-installers-v1 [{"name":"DSHU-2026.12.19.0-win-x64.exe","size":510737498,"sha256":"5626bb573f5a3da0da62859be77adc868bffb8ce441e0bcd780c2b9c9f10c0a1","sha512":"yOz+92ZGHmv2neA2RFvFcYRdsJr8wGIocdXKFMWJrdyHuGqOjSgCh6GPWiDkUa5Ce0YQR50I5AlbXpNeQpmRkA=="},{"name":"DSHU-2026.12.19.0-mac-arm64.dmg","size":438815588,"sha256":"36cb4348f281bbb581855572675f991398e946cff9952199005702945b32ddfc","sha512":"v+V4pNUN8fHRmKdIQwlt8/40ZHsfn43Yncgm23TqBYdRsYwa7NQdb4t44KFoHGqd3VFdHxSXAFCXU3r1NDEHXg=="},{"name":"DSHU-2026.12.19.0-linux-x64.deb","size":500415436,"sha256":"bd390f1eae37628bc05653e425f5811c747f048742b982373b1c035c56775acd","sha512":"5ALeAdF9bVqbAjFRLeCp7fZC6zAn2fRWLYRXHnmRewwA73r1IxnldT97VYvhqwBj1LYzfjg9H9JN3TIA/49BaA=="},{"name":"DSHU-2026.12.19.0-linux-x64.rpm","size":423001249,"sha256":"043c47dda1c39044b4aadd213e4b652f246ee41fee60539021086f0bb92d20bc","sha512":"wcWlDVkAabkgPWGRH/+Vs735YgqSmpGnSWn8qCSaZ8Kz4EX0x97VDKT9idfV50srRmb5gfV2lZMBRf1ZMuDtTw=="},{"name":"DSHU-2026.12.19.0-linux-arm64.deb","size":461720668,"sha256":"fd92ae58a541746fc11cb0b96ef2ebd30819b0de80042590c8b3680586947733","sha512":"4x360G8OHkpscX9TLXITtSj8DM3nAf2OtTtL/5LYwz//fWt2J83pTIN2D8h9RBewyyqM/WmI2xX20UZGdG1qFQ=="}] -->
