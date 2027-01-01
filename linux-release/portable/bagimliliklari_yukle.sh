#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ "$(id -u)" -ne 0 ]; then
    echo "[Filli] Yönetici (sudo) yetkisi isteniyor..."
    exec sudo bash "$0" "$@"
fi

echo "==============================================================="
echo "  Filli v1.0.6 - Linux Bağımlılık Yükleyici"
echo "==============================================================="

TARGET_USER="${SUDO_USER:-$USER}"
mkdir -p "$SCRIPT_DIR/fili_data/databases"
chown -R "$TARGET_USER":"$TARGET_USER" "$SCRIPT_DIR/fili_data" 2>/dev/null || true
chmod 700 "$SCRIPT_DIR/fili_data" "$SCRIPT_DIR/fili_data/databases" 2>/dev/null || true
echo "[1/2] fili_data yapılandırma ve kayıt klasörü hazırlandı."

echo "[2/2] Sistem bağımlılıkları (OpenSSL, OpenSSH, cURL, Tar, xdg-utils) yükleniyor..."
if command -v apt-get >/dev/null 2>&1; then
    apt-get update -y
    DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl tar openssh-client xdg-utils openssl
elif command -v dnf >/dev/null 2>&1; then
    dnf install -y ca-certificates curl tar openssh-clients xdg-utils openssl
elif command -v yum >/dev/null 2>&1; then
    yum install -y ca-certificates curl tar openssh-clients xdg-utils openssl
elif command -v pacman >/dev/null 2>&1; then
    pacman -Sy --noconfirm ca-certificates curl tar openssh xdg-utils openssl
elif command -v zypper >/dev/null 2>&1; then
    zypper --non-interactive install ca-certificates curl tar openssh xdg-utils openssl
elif command -v apk >/dev/null 2>&1; then
    apk add --no-cache ca-certificates curl tar openssh-client xdg-utils openssl
else
    echo "Uyarı: Paket yöneticisi otomatik algılanamadı. Lütfen openssl, curl, tar ve ssh paketlerinin kurulu olduğundan emin olun."
fi

chmod +x "$SCRIPT_DIR/filli" 2>/dev/null || true

echo "==============================================================="
echo "  Tüm bağımlılıklar hazır! ./filli komutuyla başlatabilirsiniz."
echo "==============================================================="
