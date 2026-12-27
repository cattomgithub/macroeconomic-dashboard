"""Run MacroScope from Contents/Resources/dashboard in an isolated interpreter."""

import argparse
import errno
import logging
from logging.handlers import RotatingFileHandler
import os
from pathlib import Path
import socket
import subprocess
import sys
import threading

HERE = Path(__file__).resolve().parent
DATA = Path.home() / "Library" / "Application Support" / "MacroScope"
LOGS = Path.home() / "Library" / "Logs" / "MacroScope"
HOST = "127.0.0.1"
DEFAULT_PORT = 8765


def options():
    parser = argparse.ArgumentParser(prog="MacroScope", allow_abbrev=False)
    parser.add_argument("--no-browser", action="store_true", help="仅运行本地服务")
    parser.add_argument("--port", type=int, help="指定端口，0 表示自动选择")
    # Finder and Launch Services may add their own arguments.
    args, extra = parser.parse_known_args()
    if args.no_browser and extra:
        parser.error("无法识别的参数 " + " ".join(extra))
    if args.port is not None and not 0 <= args.port <= 65535:
        parser.error("端口范围为 0 到 65535")
    return args


def prepare(cli):
    database = Path(os.environ.get("MACRO_DB") or "macro.sqlite").expanduser()
    database = (DATA / database).resolve()
    bundle = HERE.parents[2]
    for path in (DATA, LOGS, database):
        if bundle.suffix == ".app" and path.resolve().is_relative_to(bundle):
            raise ValueError("数据和日志必须保存在应用包以外的目录。")
    DATA.mkdir(parents=True, exist_ok=True)
    LOGS.mkdir(parents=True, exist_ok=True)
    os.chdir(DATA)
    os.environ["MACRO_DB"] = str(database)
    handlers = [
        RotatingFileHandler(
            LOGS / "startup.log", maxBytes=512_000, backupCount=2, encoding="utf-8"
        )
    ]
    if cli:
        handlers.append(logging.StreamHandler())
    logging.basicConfig(
        handlers=handlers,
        level=logging.WARNING,
        format="%(asctime)s %(levelname)s %(message)s",
    )
    for name in ("dist/index.html", "snapshot.json.gz"):
        if not (HERE / name).is_file():
            raise FileNotFoundError(HERE / name)

    import certifi

    os.environ.setdefault("SSL_CERT_FILE", certifi.where())
    # -I excludes both the working directory and the script directory.
    sys.path.insert(0, str(HERE))


class LocalService:
    def __init__(self, args):
        self.cli = args.no_browser
        self.port = args.port
        self.server = None
        self.url = None
        self.failed = False
        self.stopping = False

    def run(self):
        try:
            import uvicorn
            from app import app

            # Keep the selected socket until the server takes ownership. A
            # separate port probe would race another copy of the application.
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
                sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
                try:
                    sock.bind((HOST, DEFAULT_PORT if self.port is None else self.port))
                except OSError as exc:
                    if self.port is not None or exc.errno != errno.EADDRINUSE:
                        raise
                    sock.bind((HOST, 0))
                port = sock.getsockname()[1]
                self.url = f"http://{HOST}:{port}/"
                config = uvicorn.Config(
                    app,
                    host=HOST,
                    port=port,
                    loop="asyncio",
                    http="h11",
                    ws="none",
                    access_log=False,
                    log_config=None,
                    timeout_graceful_shutdown=4,
                )

                class Server(uvicorn.Server):
                    async def startup(server, sockets=None):
                        await super().startup(sockets=sockets)
                        if self.cli and server.started:
                            print(f"MacroScope  {self.url}  ·  Ctrl+C 停止服务", flush=True)

                self.server = Server(config)
                if self.stopping:
                    return
                self.server.run(sockets=[sock])
                self.failed = not self.server.started or not (self.cli or self.stopping)
        except KeyboardInterrupt:
            self.stopping = True
        except (Exception, SystemExit):
            if not self.stopping:
                self.failed = True
                logging.exception("Local service stopped")

    def stop(self):
        self.stopping = True
        if self.server is not None:
            self.server.should_exit = True


def run_macos(service):
    import AppKit as A
    import objc
    from Foundation import NSObject, NSTimer, NSURL

    class MacroScopeController(NSObject):
        def applicationDidFinishLaunching_(self, notification):
            menu = A.NSMenu.alloc().init()
            root = A.NSMenuItem.alloc().init()
            menu.addItem_(root)
            options = A.NSMenu.alloc().initWithTitle_("MacroScope")
            root.setSubmenu_(options)
            for title, action, key in (
                ("打开看板", "openDashboard:", "o"),
                ("打开数据文件夹", "openData:", ""),
                ("退出 MacroScope", "terminate:", "q"),
            ):
                if key == "q":
                    options.addItem_(A.NSMenuItem.separatorItem())
                item = options.addItemWithTitle_action_keyEquivalent_(title, action, key)
                item.setTarget_(application if key == "q" else self)
            application.setMainMenu_(menu)

            mask = (
                A.NSWindowStyleMaskTitled
                | A.NSWindowStyleMaskClosable
                | A.NSWindowStyleMaskMiniaturizable
            )
            self.window = A.NSWindow.alloc().initWithContentRect_styleMask_backing_defer_(
                ((0, 0), (412, 184)), mask, A.NSBackingStoreBuffered, False
            )
            self.window.setReleasedWhenClosed_(False)
            self.window.setTitle_("MacroScope")
            view = self.window.contentView()
            image = A.NSImageView.alloc().initWithFrame_(((20, 88), (76, 76)))
            image.setImage_(application.applicationIconImage())
            image.setImageScaling_(A.NSImageScaleProportionallyUpOrDown)
            view.addSubview_(image)

            def label(text, y, height, font):
                field = A.NSTextField.labelWithString_(text)
                field.setFont_(font)
                field.setFrame_(((104, y), (294, height)))
                view.addSubview_(field)
                return field

            def button(title, action, target, x, width):
                control = A.NSButton.buttonWithTitle_target_action_(title, target, action)
                control.setFrame_(((x, 20), (width, 34)))
                view.addSubview_(control)
                return control

            label("MacroScope", 128, 29, A.NSFont.boldSystemFontOfSize_(20))
            self.state = label("正在准备本地看板…", 102, 21, A.NSFont.systemFontOfSize_(14))
            self.address = label("", 80, 20, A.NSFont.systemFontOfSize_(13))
            self.address.setTextColor_(A.NSColor.secondaryLabelColor())
            self.address.setSelectable_(True)
            button("退出", "terminate:", application, 16, 76)
            self.files = button("数据文件夹", "openData:", self, 154, 122)
            self.launch = button("打开看板", "openDashboard:", self, 278, 116)
            self.launch.setKeyEquivalent_("\r")
            self.launch.setEnabled_(False)
            self.ready = False
            self.window.center()
            self.window.makeKeyAndOrderFront_(None)
            application.activateIgnoringOtherApps_(True)
            worker.start()
            self.timer = NSTimer.scheduledTimerWithTimeInterval_target_selector_userInfo_repeats_(
                0.35, self, "checkService:", None, True
            )

        @objc.typedSelector(b"v@:@")
        def checkService_(self, timer):
            if service.failed:
                timer.invalidate()
                self.state.setStringValue_("本地服务未启动，请查看启动日志。")
                self.address.setStringValue_("startup.log")
                self.files.setTitle_("打开日志目录")
                self.launch.setEnabled_(False)
                self.ready = False
            elif not self.ready and service.server and service.server.started:
                self.ready = True
                self.launch.setEnabled_(True)
                self.address.setStringValue_(service.url)
                self.state.setStringValue_("看板已启动，仅本机可访问。")
                self.openDashboard_(None)

        @objc.IBAction
        def openDashboard_(self, sender):
            if self.ready:
                url = NSURL.URLWithString_(service.url)
                if not A.NSWorkspace.sharedWorkspace().openURL_(url):
                    self.state.setStringValue_("请复制下方地址到浏览器。")

        @objc.IBAction
        def openData_(self, sender):
            folder = LOGS if service.failed else DATA
            url = NSURL.fileURLWithPath_(str(folder))
            A.NSWorkspace.sharedWorkspace().openURL_(url)

        def applicationShouldHandleReopen_hasVisibleWindows_(self, app, visible):
            self.window.makeKeyAndOrderFront_(None)
            return True

        def applicationShouldTerminateAfterLastWindowClosed_(self, app):
            return True

        def applicationWillTerminate_(self, notification):
            self.timer.invalidate()
            service.stop()
            if worker.is_alive():
                worker.join(timeout=5)

    # Also load the native bindings and register the controller in the
    # packaging smoke test, without creating a window or opening a browser.
    if service.cli:
        service.run()
        return

    worker = threading.Thread(target=service.run, name="MacroScope server", daemon=True)
    with objc.autorelease_pool():
        application = A.NSApplication.sharedApplication()
        application.setActivationPolicy_(A.NSApplicationActivationPolicyRegular)
        controller = MacroScopeController.alloc().init()
        application.setDelegate_(controller)
        application.run()


def main():
    args = options()
    try:
        prepare(args.no_browser)
        service = LocalService(args)
        if sys.platform == "darwin":
            run_macos(service)
        else:
            service.run()
        return int(service.failed)
    except KeyboardInterrupt:
        return 0
    except Exception:
        logging.exception("MacroScope could not start")
        if not args.no_browser and sys.platform == "darwin":
            subprocess.run([
                "/usr/bin/osascript",
                "-e",
                'display alert "MacroScope" message "启动未完成。请检查应用是否完整，'
                '或查看 ~/Library/Logs/MacroScope/startup.log。" as critical',
            ])
        return 1


if __name__ == "__main__":
    sys.exit(main())
