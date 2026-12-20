mod smtc_reader;
mod wasapi_mixer;

use serde::{Deserialize, Serialize};
use smtc_reader::{read_current_media, SmtcMediaSnapshot};
use std::collections::HashMap;
use std::io::{self, BufRead, Write};
use wasapi_mixer::WasapiMixer;

#[derive(Debug, Deserialize)]
#[serde(tag = "cmd", rename_all = "snake_case")]
enum AudioCommand {
    Duck {
        targets: HashMap<String, f32>,
        #[serde(default = "default_duck_ramp_ms", rename = "rampMs")]
        ramp_ms: u64,
    },
    Restore {
        targets: Vec<String>,
        #[serde(default = "default_restore_ramp_ms", rename = "rampMs")]
        ramp_ms: u64,
    },
    RestoreAll {
        #[serde(default = "default_restore_ramp_ms", rename = "rampMs")]
        ramp_ms: u64,
    },
    QuerySmtc,
    Stop,
}

fn default_duck_ramp_ms() -> u64 {
    250
}

fn default_restore_ramp_ms() -> u64 {
    800
}

#[derive(Debug, Serialize)]
#[serde(tag = "event", rename_all = "snake_case")]
enum AudioEvent<'a> {
    Ready {
        v: u32,
        engine: &'static str,
    },
    Applied {
        action: &'static str,
        sessions: usize,
    },
    Smtc {
        media: Option<SmtcMediaSnapshot>,
    },
    Error {
        code: &'static str,
        message: &'a str,
    },
}

fn emit(ev: &AudioEvent<'_>) {
    if let Ok(line) = serde_json::to_string(ev) {
        let stdout = io::stdout();
        let mut handle = stdout.lock();
        let _ = writeln!(handle, "{line}");
        let _ = handle.flush();
    }
}

#[cfg(target_os = "windows")]
fn enable_eco_qos() {
    use std::ffi::c_void;
    use windows::Win32::System::Threading::{
        GetCurrentProcess, ProcessPowerThrottling, SetProcessInformation,
        PROCESS_POWER_THROTTLING_CURRENT_VERSION, PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
        PROCESS_POWER_THROTTLING_STATE,
    };
    let state = PROCESS_POWER_THROTTLING_STATE {
        Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION,
        ControlMask: PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
        StateMask: PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
    };
    unsafe {
        let _ = SetProcessInformation(
            GetCurrentProcess(),
            ProcessPowerThrottling,
            &state as *const _ as *const c_void,
            std::mem::size_of::<PROCESS_POWER_THROTTLING_STATE>() as u32,
        );
    }
}

#[cfg(not(target_os = "windows"))]
fn enable_eco_qos() {}

fn main() {
    enable_eco_qos();
    let mut mixer = WasapiMixer::new();
    emit(&AudioEvent::Ready {
        v: 1,
        engine: "wasapi-zero-openprocess",
    });

    let stdin = io::stdin();
    for line in stdin.lock().lines().map_while(Result::ok) {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        match serde_json::from_str::<AudioCommand>(trimmed) {
            Ok(AudioCommand::Duck { targets, ramp_ms }) => {
                let norm: HashMap<String, f32> = targets
                    .into_iter()
                    .map(|(k, v)| (k.to_ascii_lowercase(), v.clamp(0.0, 1.0)))
                    .collect();
                match mixer.duck_targets(&norm, ramp_ms) {
                    Ok(sessions) => emit(&AudioEvent::Applied {
                        action: "duck",
                        sessions,
                    }),
                    Err(msg) => emit(&AudioEvent::Error {
                        code: "DUCK_FAILED",
                        message: &msg,
                    }),
                }
            }
            Ok(AudioCommand::Restore { targets, ramp_ms }) => {
                match mixer.restore_targets(&targets, ramp_ms) {
                    Ok(sessions) => emit(&AudioEvent::Applied {
                        action: "restore",
                        sessions,
                    }),
                    Err(msg) => emit(&AudioEvent::Error {
                        code: "RESTORE_FAILED",
                        message: &msg,
                    }),
                }
            }
            Ok(AudioCommand::RestoreAll { ramp_ms }) => {
                let sessions = mixer.restore_all(ramp_ms);
                emit(&AudioEvent::Applied {
                    action: "restore_all",
                    sessions,
                });
            }
            Ok(AudioCommand::QuerySmtc) => match read_current_media() {
                Ok(media) => emit(&AudioEvent::Smtc { media }),
                Err(msg) => emit(&AudioEvent::Error {
                    code: "SMTC_FAILED",
                    message: &msg,
                }),
            },
            Ok(AudioCommand::Stop) => {
                let sessions = mixer.restore_all(0);
                emit(&AudioEvent::Applied {
                    action: "stop",
                    sessions,
                });
                break;
            }
            Err(err) => {
                let msg = err.to_string();
                emit(&AudioEvent::Error {
                    code: "INVALID_COMMAND",
                    message: &msg,
                });
            }
        }
    }

    // Dead-man's-switch: EOF on stdin immediately restores all snapshotted volumes.
    let _ = mixer.restore_all(0);
}
