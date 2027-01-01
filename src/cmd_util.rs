use crate::models::RemoteSshConfig;
use anyhow::{anyhow, Result};
use std::path::PathBuf;
use std::process::{Command as StdCommand, Stdio};
use tokio::io::AsyncWriteExt;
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
        Some(
            combined
                .lines()
                .next()
                .unwrap_or(if crate::i18n::is_en() { "Installed" } else { "Kurulu" })
                .trim()
                .to_string(),
        )
    } else {
        None
    }
}

/// Validate a hostname or IP string to prevent SSH option/command injection.
pub fn validate_ssh_host(raw: &str) -> Result<String> {
    let host = raw.trim();
    if host.is_empty() || host.len() > 255 {
        return Err(anyhow!("{}", tr!("Geçersiz sunucu adresi.", "Invalid server address.")));
    }
    if host.starts_with('-')
        || !host
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':' | '_'))
    {
        return Err(anyhow!("{}", tr!("Sunucu adresi geçersiz karakterler içeriyor.", "Server address contains invalid characters.")));
    }
    Ok(host.to_string())
}

/// Validate an SSH username strictly.
pub fn validate_ssh_user(raw: &str) -> Result<String> {
    let user = if raw.trim().is_empty() {
        "root"
    } else {
        raw.trim()
    };
    if user.starts_with('-')
        || user.len() > 64
        || !user
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
    {
        return Err(anyhow!("{}", tr!("SSH kullanıcı adı geçersiz karakterler içeriyor.", "SSH username contains invalid characters.")));
    }
    Ok(user.to_string())
}

/// Create a temporary invisible askpass script for non-interactive OpenSSH password auth.
/// Safe against ALL shell/cmd metacharacters (`&`, `|`, `^`, `%`, `"`, `'`, Unicode).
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
            // PowerShell prints $env:FILLI_SSH_PASS verbatim without cmd.exe expanding &, |, ^, %, etc.
            std::fs::write(
                &path,
                "@echo off\r\npowershell -NoProfile -NonInteractive -Command \"[Console]::Out.WriteLine($env:FILLI_SSH_PASS)\"\r\n",
            )?;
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

/// Execute a shell script on a remote Linux/Unix server over OpenSSH.
/// The script is delivered over stdin (`sh -s`) or with optional stdin payload so secrets
/// never appear in remote process command lines (`ps`).
pub async fn run_remote_ssh(ssh: &RemoteSshConfig, remote_script: &str) -> Result<(bool, String)> {
    let host = validate_ssh_host(&ssh.host)?;
    let user = validate_ssh_user(&ssh.username)?;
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
            let trimmed = key.trim();
            if !trimmed.is_empty() {
                if trimmed.starts_with('-') {
                    return Err(anyhow!("{}", tr!("Geçersiz SSH anahtar yolu.", "Invalid SSH key path.")));
                }
                cmd.arg("-i").arg(trimmed);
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
    cmd.arg("--");
    cmd.arg("bash -s");
    cmd.stdin(Stdio::piped());
    cmd.stdout(Stdio::piped());
    cmd.stderr(Stdio::piped());

    let mut child = cmd
        .spawn()
        .map_err(|e| anyhow!("{}", tr!("OpenSSH (ssh) çalıştırılamadı: {}", "Failed to launch OpenSSH (ssh): {}", e)))?;

    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(remote_script.as_bytes()).await;
        if !remote_script.ends_with('\n') {
            let _ = stdin.write_all(b"\n").await;
        }
        let _ = stdin.shutdown().await;
    }

    let output = child
        .wait_with_output()
        .await
        .map_err(|e| anyhow!("{}", tr!("OpenSSH çıktısı alınamadı: {}", "Failed to read OpenSSH output: {}", e)))?;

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
