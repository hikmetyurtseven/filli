use crate::models::RemoteSshConfig;
use anyhow::{anyhow, Result};
use std::path::PathBuf;
use std::process::{Command as StdCommand, Stdio};
use tokio::process::Command as TokioCommand;
use uuid::Uuid;

#[cfg(target_os = "windows")]
pub const CREATE_NO_WINDOW: u32 = 0x08000000;

/// Create a `std::process::Command` that NEVER opens a visible CMD/console window on Windows.
#[allow(unused_mut)]
pub fn std_cmd(program: &str) -> StdCommand {
    let mut cmd = StdCommand::new(program);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// Create a `tokio::process::Command` that NEVER opens a visible CMD/console window on Windows.
#[allow(unused_mut)]
pub fn tokio_cmd(program: &str) -> TokioCommand {
    let mut cmd = TokioCommand::new(program);
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// Check if a command exists on PATH and optionally return its first line of `--version` output.
pub fn probe_binary(program: &str, version_arg: &str) -> Option<String> {
    let out = std_cmd(program)
        .arg(version_arg)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .ok()?;
    let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
    let combined = if !stdout.is_empty() { stdout } else { stderr };
    if out.status.success() || !combined.is_empty() {
        Some(combined.lines().next().unwrap_or("Kurulu").trim().to_string())
    } else {
        None
    }
}

/// Create a temporary invisible askpass script for non-interactive OpenSSH password auth.
struct TempAskPass {
    path: PathBuf,
}

impl TempAskPass {
    fn create() -> Result<Self> {
        let dir = std::env::temp_dir();
        #[cfg(target_os = "windows")]
        let path = dir.join(format!("filli_askpass_{}.cmd", Uuid::new_v4()));
        #[cfg(not(target_os = "windows"))]
        let path = dir.join(format!("filli_askpass_{}.sh", Uuid::new_v4()));

        #[cfg(target_os = "windows")]
        {
            std::fs::write(&path, "@echo off\r\necho %FILLI_SSH_PASS%\r\n")?;
        }
        #[cfg(not(target_os = "windows"))]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::write(&path, "#!/bin/sh\nprintf '%s\\n' \"$FILLI_SSH_PASS\"\n")?;
            let mut perms = std::fs::metadata(&path)?.permissions();
            perms.set_mode(0o700);
            std::fs::set_permissions(&path, perms)?;
        }
        Ok(Self { path })
    }
}

impl Drop for TempAskPass {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.path);
    }
}

/// Execute a shell script on a remote Linux/Unix server over OpenSSH with password or key auth.
pub async fn run_remote_ssh(ssh: &RemoteSshConfig, remote_script: &str) -> Result<(bool, String)> {
    let host = ssh.host.trim();
    if host.is_empty() {
        return Err(anyhow!("SSH sunucu adresi boş olamaz."));
    }
    let user = if ssh.username.trim().is_empty() {
        "root"
    } else {
        ssh.username.trim()
    };
    let port = if ssh.port == 0 { 22 } else { ssh.port };

    let mut cmd = tokio_cmd("ssh");
    cmd.arg("-p")
        .arg(port.to_string())
        .arg("-o")
        .arg("StrictHostKeyChecking=accept-new")
        .arg("-o")
        .arg("ConnectTimeout=12")
        .arg("-o")
        .arg("ServerAliveInterval=15");

    let _askpass_guard = if ssh.auth_type == "key" {
        cmd.arg("-o").arg("BatchMode=yes");
        if let Some(key) = &ssh.private_key_path {
            if !key.trim().is_empty() {
                cmd.arg("-i").arg(key.trim());
            }
        }
        None
    } else {
        let helper = TempAskPass::create()?;
        cmd.arg("-o").arg("PubkeyAuthentication=no");
        cmd.arg("-o").arg("NumberOfPasswordPrompts=1");
        cmd.env("SSH_ASKPASS", &helper.path);
        cmd.env("SSH_ASKPASS_REQUIRE", "force");
        cmd.env("DISPLAY", "filli:0");
        cmd.env("FILLI_SSH_PASS", ssh.password.as_deref().unwrap_or(""));
        Some(helper)
    };

    cmd.arg(format!("{}@{}", user, host));
    cmd.arg(remote_script);
    cmd.stdin(Stdio::null());
    cmd.stdout(Stdio::piped());
    cmd.stderr(Stdio::piped());

    let output = cmd
        .output()
        .await
        .map_err(|e| anyhow!("OpenSSH (ssh) çalıştırılamadı: {}", e))?;

    let mut text = String::from_utf8_lossy(&output.stdout).to_string();
    let err = String::from_utf8_lossy(&output.stderr);
    if !err.trim().is_empty() {
        if !text.is_empty() && !text.ends_with('\n') {
            text.push('\n');
        }
        text.push_str(&err);
    }
    Ok((output.status.success(), text))
}
