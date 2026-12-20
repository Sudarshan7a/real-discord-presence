use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ObservedWindowProcess {
    pub exe_name: String,
    pub pid: u32,
    pub window_title: String,
    pub is_focused: bool,
}

#[derive(Debug, Serialize)]
#[serde(tag = "event", rename_all = "snake_case")]
enum WatcherEvent<'a> {
    WindowsSnapshot {
        processes: &'a [ObservedWindowProcess],
    },
}

#[cfg(target_os = "windows")]
mod imp {
    use super::{ObservedWindowProcess, WatcherEvent};
    use std::collections::HashMap;
    use std::io::{self, BufRead, Write};
    use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
    use std::sync::{Arc, OnceLock};
    use std::thread;
    use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, WPARAM};
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    use windows::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK};
    use windows::Win32::UI::WindowsAndMessaging::{
        DispatchMessageW, EnumWindows, GetForegroundWindow, GetMessageW, GetWindowTextW,
        GetWindowThreadProcessId, IsIconic, IsWindowVisible, PostThreadMessageW, SetTimer,
        TranslateMessage, EVENT_SYSTEM_FOREGROUND, MSG, WINEVENT_OUTOFCONTEXT, WM_QUIT, WM_TIMER,
    };
    use windows::core::BOOL;

    static FG_NOTIFY_FLAG: OnceLock<Arc<AtomicBool>> = OnceLock::new();
    static FG_THREAD_ID: AtomicU32 = AtomicU32::new(0);

    unsafe extern "system" fn on_foreground_event(
        _hook: HWINEVENTHOOK,
        _event: u32,
        _hwnd: HWND,
        _id_object: i32,
        _id_child: i32,
        _id_event_thread: u32,
        _dwms_event_time: u32,
    ) {
        if let Some(flag) = FG_NOTIFY_FLAG.get() {
            flag.store(true, Ordering::Release);
        }
    }

    fn snapshot_pid_names() -> HashMap<u32, String> {
        let mut map = HashMap::new();
        unsafe {
            let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
                return map;
            };
            let mut entry = PROCESSENTRY32W {
                dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
                ..Default::default()
            };
            if Process32FirstW(snap, &mut entry).is_ok() {
                loop {
                    let len = entry
                        .szExeFile
                        .iter()
                        .position(|&c| c == 0)
                        .unwrap_or(entry.szExeFile.len());
                    let exe = String::from_utf16_lossy(&entry.szExeFile[..len]);
                    if !exe.is_empty() {
                        map.insert(entry.th32ProcessID, exe);
                    }
                    if Process32NextW(snap, &mut entry).is_err() {
                        break;
                    }
                }
            }
            let _ = CloseHandle(snap);
        }
        map
    }

    struct EnumState {
        fg_pid: u32,
        names: HashMap<u32, String>,
        seen_pids: HashMap<u32, usize>,
        out: Vec<ObservedWindowProcess>,
    }

    unsafe extern "system" fn enum_window_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let state = &mut *(lparam.0 as *mut EnumState);
        if !IsWindowVisible(hwnd).as_bool() {
            return BOOL(1);
        }
        let mut pid = 0_u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 {
            return BOOL(1);
        }
        let mut title_buf = [0_u16; 256];
        let title_len = GetWindowTextW(hwnd, &mut title_buf);
        let title = if title_len > 0 {
            String::from_utf16_lossy(&title_buf[..title_len as usize])
        } else {
            String::new()
        };
        if title.is_empty() && pid != state.fg_pid {
            return BOOL(1);
        }
        let Some(exe_name) = state.names.get(&pid) else {
            return BOOL(1);
        };
        if let Some(&idx) = state.seen_pids.get(&pid) {
            if state.out[idx].window_title.is_empty() && !title.is_empty() {
                state.out[idx].window_title = title;
            }
            return BOOL(1);
        }
        state.seen_pids.insert(pid, state.out.len());
        state.out.push(ObservedWindowProcess {
            exe_name: exe_name.clone(),
            pid,
            window_title: title,
            is_focused: pid == state.fg_pid,
        });
        BOOL(1)
    }

    /// Collects visible top-level window processes without opening any process handles (`OpenProcess`).
    pub fn collect_window_processes() -> Vec<ObservedWindowProcess> {
        let names = snapshot_pid_names();
        let mut fg_pid = 0_u32;
        unsafe {
            let fg_hwnd = GetForegroundWindow();
            if !fg_hwnd.0.is_null() && !IsIconic(fg_hwnd).as_bool() {
                GetWindowThreadProcessId(fg_hwnd, Some(&mut fg_pid));
            }
            let mut state = EnumState {
                fg_pid,
                names,
                seen_pids: HashMap::new(),
                out: Vec::new(),
            };
            let _ = EnumWindows(Some(enum_window_cb), LPARAM(&mut state as *mut _ as isize));
            state.out.sort_by_key(|p| (p.pid, p.exe_name.clone()));
            state.out
        }
    }

    fn emit_snapshot(procs: &[ObservedWindowProcess]) {
        if let Ok(line) = serde_json::to_string(&WatcherEvent::WindowsSnapshot { processes: procs }) {
            let stdout = io::stdout();
            let mut handle = stdout.lock();
            let _ = writeln!(handle, "{line}");
            let _ = handle.flush();
        }
    }

    /// Event-driven foreground watcher (`SetWinEventHook`) + 4s fallback sweep for background launches.
    /// Exits cleanly on `stdin` EOF.
    pub fn run_window_watcher() {
        let dirty = Arc::new(AtomicBool::new(true));
        let _ = FG_NOTIFY_FLAG.set(dirty.clone());
        let tid = unsafe { windows::Win32::System::Threading::GetCurrentThreadId() };
        FG_THREAD_ID.store(tid, Ordering::Release);

        thread::spawn(|| {
            let stdin = io::stdin();
            for line in stdin.lock().lines().map_while(Result::ok) {
                if line.trim() == "stop" {
                    break;
                }
            }
            let target_tid = FG_THREAD_ID.load(Ordering::Acquire);
            if target_tid != 0 {
                unsafe {
                    let _ = PostThreadMessageW(target_tid, WM_QUIT, WPARAM(0), LPARAM(0));
                }
            }
        });

        let mut last_snapshot = collect_window_processes();
        emit_snapshot(&last_snapshot);

        unsafe {
            let hook = SetWinEventHook(
                EVENT_SYSTEM_FOREGROUND,
                EVENT_SYSTEM_FOREGROUND,
                None,
                Some(on_foreground_event),
                0,
                0,
                WINEVENT_OUTOFCONTEXT,
            );
            let timer_id = SetTimer(None, 0, 4000, None);
            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                if msg.message == WM_TIMER || dirty.swap(false, Ordering::AcqRel) {
                    let next = collect_window_processes();
                    if next != last_snapshot {
                        emit_snapshot(&next);
                        last_snapshot = next;
                    }
                }
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
            if timer_id != 0 {
                let _ = windows::Win32::UI::WindowsAndMessaging::KillTimer(None, timer_id);
            }
            if !hook.0.is_null() {
                let _ = UnhookWinEvent(hook);
            }
        }
    }

    /// Event-driven foreground focus monitor used by C4 vision capture to suspend immediately at 0 Hz.
    pub struct ForegroundFocusSignal {
        changed: Arc<AtomicBool>,
        thread_id: Arc<AtomicU32>,
    }

    impl ForegroundFocusSignal {
        pub fn start() -> Self {
            let changed = Arc::new(AtomicBool::new(true));
            let _ = FG_NOTIFY_FLAG.set(changed.clone());
            let thread_id = Arc::new(AtomicU32::new(0));
            let tid_clone = thread_id.clone();
            thread::spawn(move || unsafe {
                let tid = windows::Win32::System::Threading::GetCurrentThreadId();
                tid_clone.store(tid, Ordering::Release);
                let hook = SetWinEventHook(
                    EVENT_SYSTEM_FOREGROUND,
                    EVENT_SYSTEM_FOREGROUND,
                    None,
                    Some(on_foreground_event),
                    0,
                    0,
                    WINEVENT_OUTOFCONTEXT,
                );
                let mut msg = MSG::default();
                while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                    let _ = TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
                if !hook.0.is_null() {
                    let _ = UnhookWinEvent(hook);
                }
            });
            Self { changed, thread_id }
        }

        pub fn take_changed(&self) -> bool {
            self.changed.swap(false, Ordering::AcqRel)
        }
    }

    impl Drop for ForegroundFocusSignal {
        fn drop(&mut self) {
            let tid = self.thread_id.load(Ordering::Acquire);
            if tid != 0 {
                unsafe {
                    let _ = PostThreadMessageW(tid, WM_QUIT, WPARAM(0), LPARAM(0));
                }
            }
        }
    }
}

#[cfg(target_os = "windows")]
pub use imp::{collect_window_processes, run_window_watcher, ForegroundFocusSignal};

#[cfg(not(target_os = "windows"))]
pub fn collect_window_processes() -> Vec<ObservedWindowProcess> {
    Vec::new()
}

#[cfg(not(target_os = "windows"))]
pub fn run_window_watcher() {}

#[cfg(not(target_os = "windows"))]
pub struct ForegroundFocusSignal;

#[cfg(not(target_os = "windows"))]
impl ForegroundFocusSignal {
    pub fn start() -> Self {
        Self
    }
    pub fn take_changed(&self) -> bool {
        true
    }
}
