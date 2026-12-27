# 构建 Apple 芯片版 MacroScope

在项目根目录运行一次即可生成可解压分发的 macOS 应用。目标是 macOS 11 及以上的 Apple 芯片 Mac。应用内置 CPython、后端依赖、编译后的页面和数据快照，使用者无需安装开发工具。

## 构建

构建机需要标准版 CPython 3.12 或更高版本（含 pip）、Node.js 22.12+（含 npm），并能访问 GitHub Releases、PyPI 和 npm。首次构建会下载依赖。建议使用 Apple 芯片 Mac，构建完成时可以直接验证签名和启动。

| 构建机 | 额外要求 |
| --- | --- |
| Apple 芯片 Mac | 使用原生 arm64 终端和 Python。首次运行 `xcode-select --install` 安装命令行工具，已有工具可用 `xcrun --find clang` 确认。 |
| Linux x86_64（glibc） | 需要 `unzip`。脚本会在临时目录安装 Zig 和下载 rcodesign，用于交叉编译和临时签名。 |

```sh
npm run build:macos
```

如果 `python3` 指向较旧的系统 Python，可直接运行 `python3.12 scripts/macos/build.py`。要另存到指定目录，可运行 `npm run build:macos -- --output "$HOME/Downloads"`。

版本来自 [package.json](../package.json)。例如版本为 `1.0.0` 时，成功后会生成两份文件。

- `releases/MacroScope-1.0.0-macOS-arm64.zip` 包含 `MacroScope.app` 和中文使用说明。
- `releases/MacroScope-1.0.0-macOS-arm64.zip.sha256` 用来校验对应的 ZIP。

构建会在临时目录执行 `npm ci` 和 `npm run build`，不会改动工作区的 `node_modules`、`dist` 或数据库。打包后先解压检查，再替换同名产物。默认输出目录已被 Git 忽略。要保留旧版，请修改版本号或指定另一个输出目录。

## 校验和试运行

只运行来自可信来源的应用。示例假设在项目根目录，版本号为 `1.0.0`。在 Mac 上可按以下方式重验 Linux 生成的包。每次解压到新目录，避免混入旧文件。

```sh
name=MacroScope-1.0.0-macOS-arm64
(cd releases && shasum -a 256 -c "$name.zip.sha256") &&
  check="$(mktemp -d)" &&
  ditto -x -k "releases/$name.zip" "$check" &&
  python3 scripts/macos/verify.py "$check/$name/MacroScope.app"
```

[验证脚本](../scripts/macos/verify.py)在构建时自动运行。它检查应用结构、启动权限、关键资源、原生库的 arm64 架构，并拒绝包内的 SQLite 文件、符号链接和 Python 字节码。

- 在 macOS 上，脚本调用 `codesign --verify --deep --strict`，然后以独立的临时用户目录、数据库和空闲端口启动应用，检查 Cocoa 组件加载、首页与 `/api/dashboard`，最后关闭服务。测试使用 `--no-browser`，不会打开窗口。
- 在 Linux 上，脚本对照 `CodeResources` 校验应用资源的 SHA-256。Apple 签名验证和原生启动测试须在 Mac 上完成。

**签名范围**　构建使用 ad-hoc 临时签名，未使用 Developer ID 或 Apple 公证。校验和可检查传输完整性。经网络下载的应用仍可能被 Gatekeeper 拦截，请核对来源并遵守系统的安全要求。对外发布前应另行完成开发者签名与公证。

**手动验收**　完整解压，拖动 `MacroScope.app` 到“应用程序”，双击打开。检查窗口能显示本机地址，默认浏览器能打开看板，断网时能读取快照。关闭浏览器标签页后，可在应用窗口重新打开看板。按 ⌘Q 退出并确认服务停止。

服务只监听 `127.0.0.1`，默认端口为 `8765`，端口占用时自动换用空闲端口。数据库位于 `~/Library/Application Support/MacroScope/macro.sqlite`，日志位于 `~/Library/Logs/MacroScope/startup.log`。更新应用不会替换数据库。原有源码版数据库需自行备份、迁移，详见[随包说明](../scripts/macos/usage.txt)。

## 维护构建输入

- **版本与前端**　用 `npm version 1.0.1 --no-git-tag-version` 同步更新版本和 `package-lock.json`，将示例版本改为实际版本。新增后端模块或静态资源时，更新 [verify.py](../scripts/macos/verify.py) 的 `BACKEND` 清单或 [build.py](../scripts/macos/build.py) 的前端资源清单。应用图标取自 `public/favicon.svg`。
- **Python 依赖**　修改 [requirements.txt](../requirements.txt) 后，在 Apple 芯片 Mac 上使用 CPython 3.12 和 pip 23+ 运行 `python3.12 scripts/macos/update_lock.py`。构建会检查依赖清单是否与锁文件同步。检查 [requirements.lock](../scripts/macos/requirements.lock) 的版本与 SHA-256 变动，再重新构建。脚本额外锁定时区数据和 Cocoa 窗口依赖。运行时版本清单位于应用的 `Contents/Resources/runtime-versions.txt`。
- **工具和运行时**　图标渲染器、Linux 编译器及其哈希见 [tools.lock](../scripts/macos/tools.lock)。[python-build-standalone](https://github.com/astral-sh/python-build-standalone/releases) 和 [apple-codesign](https://github.com/indygreg/apple-platform-rs/releases) 的发布地址和 SHA-256 记录在构建脚本中。升级时先核对上游发布文件，校验失败时停止构建并查明原因。升级 Python 小版本（如 3.12 到 3.13）还需同步修改动态库名、标准库路径、wheel 目标和 [C 启动器](../scripts/macos/main.c)，再生成依赖锁。
