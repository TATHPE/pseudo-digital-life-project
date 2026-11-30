// 壳的全部逻辑（H-6）。**一行业务逻辑都不许在这里** —— 见 desktop/README.md。
//
// 四件事：拉起 sidecar · 持续健康探测（真失败才**只弹报错**，慢就继续等）· 托盘四项 · 退出时杀掉进程树。
// 2026-11-20 用户改：关窗只是**藏进托盘**（sidecar/心跳不停），真退出只有托盘「退出」。
//
// 2026-11-01 用户定：① 只有桌面端，不做浏览器入口；② 崩了只弹报错；
// ③ 「接 API 让 agent 修程序」那条路**不做**。所以这里没有回落浏览器，也没有自修。
//
// 基座来自 dieharders/example-tauri-v2-python-server-sidecar（Apache-2.0），
// 改动：Python → Node；窗口直接指内置面板（/，服务端会自己分流到首启引导）。

// 双击时不要弹控制台窗口：release 用 windows 子系统（GUI），debug 保留控制台方便看日志。
// 缺这一行时，release exe 是 console 程序 —— 双击就开一个黑框（用户看到的就是"又起了个 PowerShell"）。
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod dpapi;
mod sidecar;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::PageLoadEvent,
    Manager, WindowEvent,
};

use sidecar::Sidecar;

/// 起不来时的错误页：把窗口内容换掉，而不是开浏览器。
/// 不用 dialog 插件（为一个错误框加一个依赖不值得）。
/// 壳的日志：GUI 没有控制台，出问题只能靠这个文件
fn shell_note(home: &std::path::Path, msg: &str) {
    use std::io::Write;
    let dir = home.join("logs");
    let _ = std::fs::create_dir_all(&dir);
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(dir.join("shell.log")) {
        let ts = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
        let _ = writeln!(f, "[{}] {}", ts, msg);
    }
}


/// 安装包里自带的运行环境（resources/app 与 resources/node）。
/// 开发态（仓库里跑）没有这两样，就退回「向上找项目根 + 系统 node」。
fn bundled_app_dir(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    let res = app.path().resource_dir().ok()?;
    let p = res.join("app");
    if p.join("src").join("cli").join("jingjing.ts").exists() { Some(p) } else { None }
}

fn bundled_node(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    let res = app.path().resource_dir().ok()?;
    let p = res.join("node").join(if cfg!(windows) { "node.exe" } else { "node" });
    if p.exists() { Some(p) } else { None }
}
/// 项目根的判据：从 exe 向上找 `src/cli/jingjing.ts`。
/// 找不到（真安装之后）就返回 None —— 那时用 app_data_dir。
fn project_root_hint() -> Option<std::path::PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let mut dir = exe.parent()?;
    for _ in 0..8 {
        if dir.join("src").join("cli").join("jingjing.ts").exists() {
            return Some(dir.to_path_buf());
        }
        dir = dir.parent()?;
    }
    None
}

/// 工作区域指针：`%APPDATA%\<identifier>\where.json`（`{"dataRoot":"D:\\..."}`）。
/// 用户可以在设置里改；没有这个文件时，安装态默认给它一个**非 C 盘**的位置。
fn where_file(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    Some(app.path().app_data_dir().ok()?.join("where.json"))
}

/// 默认工作区域：产品名目录，放第一个非系统盘（有 D: 就 D:，否则 AppData）。
/// 名字用**产品名**，不用人格名（鲸鲸只是预置人格，2026-11-06 用户纠正）。
fn default_data_root() -> std::path::PathBuf {
    let name = "Pseudo Digital Life Project";
    for letter in ["D", "E", "F", "G"] {
        let root = std::path::PathBuf::from(format!("{}:\\", letter));
        if root.is_dir() {
            return root.join(name);
        }
    }
    std::path::PathBuf::from(name)
}

fn custom_data_root(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    let raw = std::fs::read_to_string(where_file(app)?).ok()?;
    let v: serde_json::Value = serde_json::from_str(&raw).ok()?;
    let p = v.get("dataRoot")?.as_str()?.trim().to_string();
    if p.is_empty() { return None; }
    let dir = std::path::PathBuf::from(&p);
    if dir.is_dir() { Some(dir) } else { None }
}

/// AppData 下的数据目录（老行为，作兜底）
fn app_data_data(app: &tauri::AppHandle) -> std::path::PathBuf {
    app.path().app_data_dir()
        .map(|d| d.join("data"))
        .unwrap_or_else(|_| std::env::current_dir().unwrap())
}

/// 安装态的数据目录：用户选过 → 用它；没选过 → 自动落到非系统盘，并写 where.json。
fn install_home(app: &tauri::AppHandle) -> std::path::PathBuf {
    if let Some(root) = custom_data_root(app) {
        let d = root.join("data");
        let _ = std::fs::create_dir_all(&d);
        return d;
    }
    let def = default_data_root();
    let on_c = def.to_string_lossy().to_uppercase().starts_with("C:");
    if on_c {
        return app_data_data(app);   // 只有 C 盘的机器别在 C 根造目录
    }
    if let Some(w) = where_file(app) {
        if let Some(dir) = w.parent() { let _ = std::fs::create_dir_all(dir); }
        let json = serde_json::json!({ "dataRoot": def.to_string_lossy() }).to_string();
        let _ = std::fs::write(&w, json);
    }
    let d = def.join("data");
    let _ = std::fs::create_dir_all(&d);
    d
}


fn show_boot_page(app: &tauri::AppHandle, title: &str, err: &str, home: &std::path::Path) {
    let log = home.join("logs").join("serve.log");
    let text = format!(
        "{}\n\n{}\n\n日志：{}\n\n可以试的：\n  1. 确认 node 在 PATH 上（node --version）\n  2. 手动跑一次看报错：node src/cli/jingjing.ts serve 7700\n  3. 数据目录：{}",
        title, err, log.display(), home.display()
    );
    let js = format!(
        "document.body.style.cssText='background:#0b0e0b;color:#e9f0f2;font:13px ui-monospace,Consolas,monospace;padding:36px;white-space:pre-wrap;line-height:1.7';document.body.textContent=\"{}\"",
        js_escape(&text)
    );
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.eval(&js);
    }
}

/// 真失败（子进程已退出）：留一页排障说明。不做浏览器回落，也不做接 API 自修。
fn show_boot_error(app: &tauri::AppHandle, err: &str, home: &std::path::Path) {
    show_boot_page(app, "Pseudo Digital Life Project 没能启动", err, home);
}

/// 只是慢：把预热页那行小字换掉，不判失败、不杀进程。
fn show_boot_waiting(app: &tauri::AppHandle) {
    let js = "var e=document.querySelector('.sub');if(e)e.textContent='首次启动比较慢，还在准备…';";
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.eval(js);
    }
}

/// 把要注入 JS 字符串的文本转义（不做 HTML，只用 textContent）
fn js_escape(s: &str) -> String {
    s.replace('\\', "\\\\").replace('"', "\\\"").replace('\n', "\\n").replace('\r', "")
}

/// 全局只持有一个 sidecar 句柄：退出/托盘都要能杀掉它。
///
/// 另外四个字段是**启动握手**（2026-11-11 修「3–4 秒黑屏」、2026-11-14 修冷启动误判）：
/// 原来探测同步跑在 `setup()` 里，最多阻塞 10 秒（实测 3–4 秒），
/// Tauri 主线程被卡住 → WebView2 根本没机会画 `assets/index.html`；
/// health 一好又立刻 `navigate`，用户看到的就是一段纯黑，预热页等于白写。
/// 现在探测在后台线程**持续**跑（慢就一直等，不设一次性预算），
/// 等**预热页加载完**且**sidecar 就绪**才换页。
struct AppState {
    sidecar: Mutex<Option<Sidecar>>,
    /// 后台线程算好的带令牌地址；None = sidecar 还没好
    pending_url: Mutex<Option<String>>,
    /// 初始预热页是否已加载完（`on_page_load` / Finished）
    first_frame: AtomicBool,
    /// 兜底：`on_page_load` 万一没触发，也不能把用户永远留在预热页
    force_ready: AtomicBool,
    /// 只导航一次（预热页与 sidecar 两条线都会调 maybe_navigate）
    navigated: AtomicBool,
    /// sidecar 已死（BOOT FAIL）。置位后关窗 = 真退出，别留一个点什么都不动的空壳托盘。
    dead: AtomicBool,
}

/// 双条件就绪判定抽成纯函数：单测盯住「不许退回 health 一好就换页」。
fn can_navigate(first_frame: bool, force_ready: bool, has_url: bool, navigated: bool) -> bool {
    !navigated && has_url && (first_frame || force_ready)
}

/// 两个条件都齐了才把窗口从预热页换到面板。任一条线先到都先存着，后到的那条来触发。
fn maybe_navigate(app: &tauri::AppHandle) {
    let st = app.state::<AppState>();
    let Some(url) = st.pending_url.lock().unwrap().clone() else { return; };
    if !can_navigate(
        st.first_frame.load(Ordering::SeqCst),
        st.force_ready.load(Ordering::SeqCst),
        true,
        st.navigated.load(Ordering::SeqCst),
    ) {
        return;
    }
    let Ok(parsed) = url.parse() else { return; };
    // CAS 保证预热页加载事件与后台线程同时到达时只换一次页
    if st.navigated
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return;
    }
    if let Some(w) = app.get_webview_window("main") {
        // 带令牌进来：服务端种 cookie 后一直有效；没令牌的页面请求一律 403
        // （这就是"只有桌面端"的机制 —— 知道端口也打不开）
        let _ = w.navigate(parsed);
    }
}

/// 重启后把面板带回新地址。**不走 `maybe_navigate`**：那条路有一次性 CAS（只准换一次页，
/// 防预热页与后台线程双触发），守护重启必须能再换。
fn navigate_now(app: &tauri::AppHandle, url: &str) {
    let Ok(parsed) = url.parse() else { return; };
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.navigate(parsed);
    }
}

/// 守护线程：**就绪之后仍然看住后端**。
///
/// 为什么必须有（2026-11-23 实测事故）：`Sidecar::start` 只在开机时调一次，起来之后
/// 壳再也不看它。于是任何一种"后端消失"都会把面板留在半死状态：转圈、点击无反应、
/// 用户以为"界面坏了" —— 实际只是没有服务在回答。
/// 真实触发路径有四种，全都发生过：
///   ① `/api/shutdown`（包括壳自己退出时的"体面退出"，以及任何脚本/工具调的那次）；
///   ② node 被任务管理器 / OOM 杀掉；
///   ③ node 崩在 handler 里（进程还在、监听没了）；
///   ④ 端口被别的进程抢走后 bind 失败。
/// 做法：2.5 秒摸一次（子进程 + 端口两个条件），死了就重起、等就绪、把面板带到新地址。
/// 面板会重新加载，但会话是从库里读的 —— 丢的只是"正在输入的那半句"，比灰着强。
fn spawn_watchdog(app: tauri::AppHandle, home: std::path::PathBuf, secrets: Vec<(String, String)>) {
    std::thread::spawn(move || {
        // 重启冷却：node 起不来时（比如配置坏了）不能每 2.5 秒狂起一次
        let mut last = Instant::now() - Duration::from_secs(30);
        // 连续两次判死才动手。理由：`healthy()` 是 300ms 的连接超时，机器在跑
        // 全量测试 / Defender 扫盘时一次探测超时很常见 —— 拿一次抖动去重启，
        // 会把她正在说的那半句连同这一轮的工具链一起打断。多等 2.5 秒换稳定值得。
        let mut strikes = 0u32;
        loop {
            std::thread::sleep(Duration::from_millis(2500));
            let dead = {
                let st = app.state::<AppState>();
                let mut g = match st.sidecar.lock() {
                    Ok(g) => g,
                    Err(_) => continue, // 锁中毒：别的线程 panic 过，下一轮再试，别跟着崩
                };
                match g.as_mut() {
                    Some(s) => !s.alive(),
                    None => true,
                }
            };
            if !dead {
                strikes = 0;
                continue;
            }
            strikes += 1;
            if strikes < 2 || last.elapsed() < Duration::from_secs(15) {
                continue;
            }
            strikes = 0;
            last = Instant::now();
            shell_note(&home, "WATCHDOG: 后端不在了（子进程退出或端口不通），重启 sidecar");
            {
                let st = app.state::<AppState>();
                let mut g = st.sidecar.lock().unwrap();
                if let Some(mut old) = g.take() {
                    old.stop();
                }
                *g = Some(Sidecar::start(&home, &secrets));
            }
            // 等就绪（最多 120 秒：冷启动要扫 node.exe 与 python venv，实测十几秒很常见）
            let started = Instant::now();
            let mut back = false;
            for _ in 0..240 {
                std::thread::sleep(Duration::from_millis(500));
                let ready = {
                    let st = app.state::<AppState>();
                    let mut g = st.sidecar.lock().unwrap();
                    g.as_mut().and_then(|s| s.try_ready())
                };
                if let Some((port, token)) = ready {
                    let url = format!("http://127.0.0.1:{}/?k={}", port, token);
                    shell_note(&home, &format!(
                        "WATCHDOG: 后端回来了 port={} 用了 {}s", port, started.elapsed().as_secs()
                    ));
                    navigate_now(&app, &url);
                    back = true;
                    break;
                }
                // 子进程这次也没起来：交给下一轮（有 15 秒冷却，不会打转）
                let gone = {
                    let st = app.state::<AppState>();
                    let mut g = st.sidecar.lock().unwrap();
                    g.as_mut().map(|s| s.exited()).unwrap_or(true)
                };
                if gone {
                    break;
                }
            }
            if !back {
                shell_note(&home, "WATCHDOG: 这次没起来（看 serve.log），15 秒后再试");
            }
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            // 第二次双击：聚焦已有窗口，不再起一个 sidecar
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .manage(AppState {
            sidecar: Mutex::new(None),
            pending_url: Mutex::new(None),
            first_frame: AtomicBool::new(false),
            force_ready: AtomicBool::new(false),
            navigated: AtomicBool::new(false),
            dead: AtomicBool::new(false),
        })
        .setup(|app| {
            // 数据目录：JJ_HOME 优先（开发/自测用现有库），否则用 AppData 下的独立目录
            // 安装包自带运行环境时，先把它指给 sidecar（node 与项目根都从 resources 来）
            let bundled = bundled_app_dir(app.handle());
            if let Some(root) = &bundled {
                // 开发测试版会显式指定项目根 / node：这时优先用仓库源码，别被包内快照覆盖
                // （见 desktop/DEV.md）。正式安装包不设这两个变量，行为与原来一致。
                if std::env::var_os("JJ_PROJECT_ROOT").is_none() {
                    std::env::set_var("JJ_PROJECT_ROOT", root);
                }
                if std::env::var_os("JJ_NODE").is_none() {
                    if let Some(n) = bundled_node(app.handle()) { std::env::set_var("JJ_NODE", n); }
                }
            }
            // where.json 交给 Node 侧读写（设置里换工作区域）
            if let Some(w) = where_file(app.handle()) { std::env::set_var("JJ_WHERE_FILE", w); }
            let home = match std::env::var("JJ_HOME") {
                Ok(p) => std::path::PathBuf::from(p),
                Err(_) => {
                    if bundled.is_some() {
                        install_home(app.handle())
                    } else if let Some(root) = project_root_hint() {
                        let d = root.join("data");
                        if d.exists() { d } else { app_data_data(app.handle()) }
                    } else {
                        app_data_data(app.handle())
                    }
                }
            };
            // 1) 先把密钥解出来（DPAPI 在壳里做，Node 不用起 PowerShell → 不会再闪黑框）
            let secrets = dpapi::read_all(&home);
            if !secrets.is_empty() {
                shell_note(&home, &format!("解密了 {} 个 provider 的 key", secrets.len()));
            }
            // 2) 启动 + 健康探测放后台线程：setup 立刻返回，WebView2 才有机会画预热页。
            //    「预热页加载完」与「sidecar 就绪」都齐了才换页，见 maybe_navigate。
            //
            // 2026-11-14 修「开机第一次点必弹找不到服务」：
            //   · 句柄**先**托管给 AppState。以前只在成功分支交，失败时 sc 在线程末尾 Drop
            //     → stop() → taskkill，把刚要监听的 node 杀掉，于是第二次点才正常。
            //   · 不再有「12 秒预算一到就判死」。冷开机 Defender 扫 node.exe / venv 里的
            //     Python 进程，十几秒很常见：只区分「慢」和「子进程真退了」，慢就继续等，
            //     一旦就绪自动换页（哪怕已经显示了排障页）。
            let boot_app: tauri::AppHandle = (*app.handle()).clone();
            let boot_home = home.clone();
            std::thread::spawn(move || {
                let st = boot_app.state::<AppState>();
                *st.sidecar.lock().unwrap() = Some(Sidecar::start(&boot_home, &secrets));

                let started = Instant::now();
                let mut slow_notice = false;
                let mut wait_notice = false;
                loop {
                    // ① 就绪：拿到端口 + 令牌 → 拼 URL → 等预热页首帧 → 换页
                    let ready = st.sidecar.lock().unwrap().as_mut().and_then(|s| s.try_ready());
                    if let Some((port, token)) = ready {
                        shell_note(&boot_home, &format!(
                            "ready port={} token_len={} after {}s", port, token.len(), started.elapsed().as_secs()
                        ));
                        *st.pending_url.lock().unwrap() =
                            Some(format!("http://127.0.0.1:{}/?k={}", port, token));
                        // 正常情况下 on_page_load 早就把 first_frame 置位了；
                        // 万一没触发，最多等 500ms 后兜底放行，绝不把用户永远留在预热页。
                        for _ in 0..25 {
                            if st.first_frame.load(Ordering::SeqCst) { break; }
                            std::thread::sleep(Duration::from_millis(20));
                        }
                        if !st.first_frame.load(Ordering::SeqCst) {
                            st.force_ready.store(true, Ordering::SeqCst);
                        }
                        maybe_navigate(&boot_app);
                        // 交接：从这一刻起由守护线程盯着它（就绪之前不盯，否则会把
                        // 「还在启动」误判成「死了」，一路重启把启动过程打断）
                        spawn_watchdog(boot_app.clone(), boot_home.clone(), secrets.clone());
                        return;
                    }
                    // ② 子进程真退了 → 真失败，留排障页（这时关窗=真退出，见 on_window_event）
                    let exited = st.sidecar.lock().unwrap().as_mut().map(|s| s.exited()).unwrap_or(false);
                    if exited {
                        st.dead.store(true, Ordering::SeqCst);
                        let msg = "sidecar 进程已退出（看 data/logs/serve.log 与 shell.log）";
                        shell_note(&boot_home, &format!("BOOT FAIL after {}s: {}", started.elapsed().as_secs(), msg));
                        eprintln!("[shell] sidecar 起不来：{msg}");
                        show_boot_error(&boot_app, msg, &boot_home);
                        return;
                    }
                    // ③ 只是慢：给提示、记日志，但绝不判失败、绝不杀进程
                    let secs = started.elapsed().as_secs();
                    if secs >= 8 && !slow_notice {
                        slow_notice = true;
                        shell_note(&boot_home, "BOOT SLOW 8s: 继续等，不杀 sidecar");
                        show_boot_waiting(&boot_app);
                    }
                    if secs >= 30 && !wait_notice {
                        wait_notice = true;
                        shell_note(&boot_home, "BOOT SLOW 30s: 已显示排障页，继续等就绪后自动进入");
                        show_boot_page(&boot_app, "还在启动，请稍候",
                            "服务仍在后台启动，就绪后会自动进入，不用重开软件。\n若一直停在这里，看 data/logs/serve.log 与 shell.log。",
                            &boot_home);
                    }
                    if secs >= 300 {
                        shell_note(&boot_home, "BOOT TIMEOUT 300s: 停止探测（sidecar 仍在跑：关窗只藏托盘，托盘「退出」才收）");
                        return;
                    }
                    std::thread::sleep(Duration::from_millis(500));
                }
            });

            // 3) 托盘四项
            let toggle = MenuItem::with_id(app, "toggle", "暂停 / 继续心跳", true, None::<&str>)?;
            let open_dir = MenuItem::with_id(app, "open_dir", "打开数据目录", true, None::<&str>)?;
            let export = MenuItem::with_id(app, "export", "导出备份", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&toggle, &open_dir, &export, &quit])?;

            // 托盘动作要跑 CLI：把 home 带进闭包（on_menu_event 要求 'static）
            let tray_home = home.clone();
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(move |app, ev| match ev.id.as_ref() {
                    "toggle" => {
                        // 只调 CLI，不碰数据库（壳不该理解记忆）
                        spawn_cli(&["src/cli/jingjing.ts", "beat", "--toggle"], &tray_home);
                    }
                    "open_dir" => {
                        if let Ok(h) = app.path().app_data_dir() {
                            let _ = tauri_plugin_opener::open_path(h, None::<&str>);
                        }
                    }
                    "export" => {
                        spawn_cli(&["src/cli/jingjing.ts", "export"], &tray_home);
                    }
                    "quit" => {
                        // 退出前先杀 sidecar：否则 Node 会活着，下次启动端口占用
                        if let Some(sc) = app.state::<AppState>().sidecar.lock().unwrap().as_mut() {
                            sc.stop();
                        }
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, ev| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                        let app = tray.app_handle();
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        // 预热页的首帧信号：初始页 Finished 才算画完；换到 127.0.0.1 之后还会触发，
        // 用 host 过滤掉，别把正式面板的加载事件当成首帧。
        .on_page_load(|webview, payload| {
            let is_boot_page =
                !matches!(payload.url().host_str(), Some(h) if h.starts_with("127.0.0.1"));
            if is_boot_page && matches!(payload.event(), PageLoadEvent::Finished) {
                let app = webview.app_handle();
                app.state::<AppState>().first_frame.store(true, Ordering::SeqCst);
                maybe_navigate(app);
            }
        })
        .on_window_event(|window, ev| {
            if let WindowEvent::CloseRequested { api, .. } = ev {
                let app = window.app_handle();
                let st = app.state::<AppState>();
                // sidecar 已死（BOOT FAIL）：关窗就真的退出，别留一个点什么都不动的空壳托盘。
                if st.dead.load(Ordering::SeqCst) {
                    api.prevent_close();
                    if let Some(sc) = st.sidecar.lock().unwrap().as_mut() {
                        sc.stop();
                    }
                    app.exit(0);
                    return;
                }
                // 关窗 = 藏进托盘（2026-11-20 用户改）：她继续活着 —— sidecar、心跳都不停，
                // 真退出只有一条路：托盘菜单「退出」（先礼后兵杀 sidecar）。
                // 原设计是"关窗即杀（不允许窗口关了进程还在偷偷跑）"，与常规软件的关闭习惯相悖，翻案。
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

/// 开发期用 PATH 上的 node；打包后换成随包分发的二进制（见 sidecar.rs 的注释）
pub fn node_bin() -> String {
    std::env::var("JJ_NODE").unwrap_or_else(|_| "node".to_string())
}

/// 托盘动作要跑 CLI：**cwd + JJ_HOME + 不弹控制台**，三件缺一不可。
///
/// 原来这两处是 `Command::new(node_bin()).args([...]).spawn()`，三件全缺：
///   · 没设 cwd —— exe 的 cwd 是 `D:\Apps\PDLP`，相对路径 `src/cli/jingjing.ts` 在那儿
///     不存在，进程根本起不来；而 `let _ =` 把错误吞了，所以"暂停/继续心跳"和
///     "导出备份"点了没反应，也从来没人发现（2026-11-27 查闪窗时顺出来的）；
///   · 没设 JJ_HOME —— 就算起来，也会读错数据目录；
///   · 没加 CREATE_NO_WINDOW —— 起来就先闪一个黑框。
fn spawn_cli(args: &[&str], home: &std::path::Path) {
    let mut c = std::process::Command::new(node_bin());
    c.args(args).env("JJ_HOME", home);
    if let Some(root) = sidecar::find_project_root() {
        c.current_dir(root);
    }
    #[cfg(windows)]
    sidecar::no_window(&mut c);
    match c.spawn() {
        Ok(_) => shell_note(home, &format!("托盘动作: {}", args.join(" "))),
        Err(e) => shell_note(home, &format!("托盘动作起不来（{}）: {}", args.join(" "), e)),
    }
}

fn main() {
    // 宿主兜底：计划任务每 30 分钟调 `jingjing-desktop.exe --tick --home <数据目录>`。
    //
    // 为什么由壳来跑这一趟（2026-11-27）：
    //   任务计划直接指 .bat 时，Windows 为它起一个 cmd 控制台 —— 每 30 分钟闪一次黑框，
    //   而 Task Scheduler 的 "Hidden" 只藏任务列表、不藏窗口。
    //   这个 exe 是 **GUI 子系统**（文件头 `windows_subsystem = "windows"`），启动时
    //   根本不创建控制台，所以它来做"跑一次 tick 就退"最省事，也不用 VBS/PowerShell
    //   这类会被安全策略拦的中间层。
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.iter().any(|a| a == "--tick") {
        std::process::exit(run_tick(&args));
    }
    run();
}

/// `--tick` 用的 node：`JJ_NODE` > 安装目录自带的 `node\node.exe` > PATH。
///
/// 必须优先用自带那个：系统 node 可能是 22，而本项目要 **>= 24**（`node:sqlite`
/// 在 22 还是实验性，warning 会污染输出、行为也可能不对）。正常启动路径由
/// `bundled_app_dir` 设好 `JJ_NODE`，但 `--tick` **不初始化 Tauri**，所以得自己找。
fn tick_node() -> String {
    if let Ok(n) = std::env::var("JJ_NODE") {
        if !n.is_empty() { return n; }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let cand = dir.join("node").join("node.exe");
            if cand.exists() { return cand.to_string_lossy().to_string(); }
        }
    }
    "node".to_string()
}

/// `--tick` 的 home：显式参数 > JJ_HOME > 桌面 where.json；切换工作区域后宿主任务也要跟着走。
fn tick_home(args: &[String]) -> Option<std::path::PathBuf> {
    if let Some(w) = args.windows(2).find(|w| w[0] == "--home") {
        return Some(std::path::PathBuf::from(&w[1]));
    }
    if let Ok(home) = std::env::var("JJ_HOME") {
        if !home.trim().is_empty() { return Some(std::path::PathBuf::from(home)); }
    }
    let appdata = std::env::var_os("APPDATA")?;
    let pointer = std::path::PathBuf::from(appdata).join("life.pseudolife.desktop").join("where.json");
    let raw = std::fs::read_to_string(pointer).ok()?;
    let value: serde_json::Value = serde_json::from_str(&raw).ok()?;
    let root = value.get("dataRoot")?.as_str()?;
    if root.trim().is_empty() { return None; }
    Some(std::path::PathBuf::from(root).join("data"))
}

/// `--tick`：跑一次 standing tick 就退，**不初始化 Tauri**（不建窗口、不建托盘）。
/// 退出码原样带走 —— `1` 表示"有常驻指令被自动停用"，那是给人看的信号，别吞掉。
fn run_tick(args: &[String]) -> i32 {
    let Some(home) = tick_home(args) else {
        // GUI 进程没有 stdout，只能靠 shell.log 留痕
        return 2;
    };
    let mut c = std::process::Command::new(tick_node());
    c.args(["src/cli/jingjing.ts", "standing", "tick"]).env("JJ_HOME", &home);
    if let Some(root) = sidecar::find_project_root() {
        c.current_dir(root);
    } else {
        shell_note(&home, "--tick: 找不到项目根（src/cli/jingjing.ts）");
        return 3;
    }
    #[cfg(windows)]
    sidecar::no_window(&mut c);
    match c.status() {
        Ok(s) => s.code().unwrap_or(1),
        Err(e) => {
            shell_note(&home, &format!("--tick 起不来: {e}"));
            1
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{can_navigate, tick_home};

    /// 守住启动握手：不许退回「health 一好就换页」，也不许没有地址就换页。
    #[test]
    fn navigate_needs_both_signals() {
        assert!(!can_navigate(false, false, true, false), "只有 sidecar 就绪，预热页还没画完");
        assert!(!can_navigate(true, false, false, false), "只有首帧，sidecar 还没好");
        assert!(can_navigate(true, false, true, false), "两个条件齐了才换页");
        assert!(!can_navigate(true, false, true, true), "已经换过页就不许再换");
        assert!(can_navigate(false, true, true, false), "兜底放行：不能永远停在预热页");
        assert!(!can_navigate(false, true, false, false), "兜底也不能没有地址就换页");
    }

    #[test]
    fn tick_home_honors_explicit_argument() {
        let args = vec!["--home".to_string(), "D:/explicit/data".to_string()];
        assert_eq!(tick_home(&args), Some(std::path::PathBuf::from("D:/explicit/data")));
    }
}
