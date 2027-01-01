# Değişiklik Günlüğü (Changelog)

## [1.0.4] - 2027-01-01

### Güvenlik Düzeltmeleri
- **Yerel API Kimlik Doğrulaması & CSRF/DNS-Rebinding Koruması:** `CorsLayer::permissive()` kaldırıldı. Her başlatmada CSPRNG tabanlı oturum anahtarı (`X-Filli-Token` başlığı ve `HttpOnly; SameSite=Strict` `filli_session` çerezi), sıkı `Host` / `Origin` / `Sec-Fetch-Site` doğrulaması, `nosniff` / `DENY` / `no-referrer` güvenlik başlıkları ve `/api/health` uç noktasından yerel dosya yolu bilgisinin kaldırılması eklendi.
- **Uzak SSH Kabuk Enjeksiyonu & Parola Sızıntısı Düzeltmesi:** `initial_database` için sıkı ad doğrulaması (`sanitize_db_name`), `sudo -S -p ''` ve `stdin` üzerinden `bash -s` betik yürütmesi eklendi; komut satırında `echo '<parola>'` kullanımı tamamen kaldırıldı.
- **Windows `TempAskPass` Güvenliği:** `cmd.exe` meta karakter enjeksiyonuna açık `%FILLI_SSH_PASS%` yapısı yerine güvenli PowerShell `[Console]::Out.WriteLine($env:FILLI_SSH_PASS)` betiği kullanıldı; SSH host, kullanıcı adı ve anahtar yolu doğrulaması eklendi.
- **Varsayılan TLS/SSL Sertifika Doğrulaması:** PostgreSQL, MySQL, MariaDB, MSSQL ve ClickHouse sürücülerinde TLS sertifika doğrulaması varsayılan olarak etkinleştirildi; self-signed sunucular için isteğe bağlı `allow_invalid_certs` (varsayılan: `false`) seçeneği eklendi.
- **Zorunlu SHA-256 Güncelleme Doğrulaması:** Otomatik güncelleyici (`perform_self_update`) artık GitHub Release üzerindeki `SHA256SUMS.txt` dosyasını indirip doğrulamadan güncelleme uygulamaz. Windows `apply_update.cmd` betiği ortam değişkenleri kullanacak şekilde sertleştirildi. CI iş akışı tek birleşik `SHA256SUMS.txt` yayınlar.
- **DPAPI Şifre Şifreleme & Sıkı Dosya İzinleri:** Windows'ta bağlantı şifreleri `CryptProtectData` / `CryptUnprotectData` (DPAPI) ile şifrelenir ve eski düz metin şifreler otomatik yükseltilir. Linux/Unix'te `chmod 777` kaldırılarak `fili_data` dizini `0700`, yapılandırma ve günlük dosyaları `0600` izinle korunur. Windows kurucu ve betiklerden geniş `Users` grubu izni kaldırıldı.
- **SQL Literal Ters Eğik Çizgi (`\`) Kaçışı:** MySQL, MariaDB ve ClickHouse için motora özgü `quote_literal_for` kaçış fonksiyonu eklendi ve kullanıcı girdili sorgu/filtre oluşturuculara uygulandı.

## [1.0.3] - 2027-01-01

### Düzeltildi / Eklendi
- **Logo & Simge Desteği:** `filli.svg` üzerinden çoklu çözünürlüklü `filli.ico` (16–256 px) ve `PNG` (`32 / 192 / 512 px`) simgeleri üretildi. Windows ikililerine (`filli.exe`, `Filli-Setup-1.0.3-x86_64.exe`), Masaüstü/Başlat kısayollarına, Chrome/Edge uygulama penceresine (`/favicon.ico` + `manifest.webmanifest`) ve Linux `.deb`/`.sh` hicolor ikon dizinlerine eklendi.
- **Kaldırıcı (`uninstall.cmd`) Düzeltildi:** Eski tırnak kaçış hatası (`\"`) giderildi; boşluklu/Türkçe yollar, OneDrive yönlendirmeli masaüstü kısayolları ve kilitli dosya tutamaçları için güvenilir temizleme eklendi.

## [1.0.2] - 2027-01-01

### Değiştirildi
- Uygulama pencere başlığı `Filli — PostgreSQL Yöneticisi` yerine sade ve çoklu SQL desteğiyle uyumlu **`Filli`** olarak güncellendi.
- Tüm Windows (`Filli-Setup-1.0.2-x86_64.exe`, `filli-windows-portable-v1.0.2-x86_64.zip`) ve Linux (`filli_1.0.2_amd64.deb`, `Filli-Installer-1.0.2-x86_64.sh`, `filli-linux-portable-v1.0.2-x86_64.tar.gz`) paketleri `v1.0.2` olarak yenilendi.

## [1.0.1] - 2027-01-01

### Eklendi
- **Çoklu SQL Motoru Desteği (7 SQL Dili):** PostgreSQL yanı sıra **MySQL**, **MariaDB**, **SQLite** (gömülü sıfır kurulumlu motor), **Microsoft SQL Server (MSSQL / T-SQL)**, **ClickHouse** ve **CockroachDB** desteği eklendi.
- **Zengin Sağ Tık Bağlam Menüleri & Klavye Kısayolları:** Bağlantılar, veritabanları (ad düzenleme `F2`, silme `Del`), tablolar (yeniden adlandırma, çoğaltma, boşaltma, CSV/JSON/SQL dışa aktarma), sütunlar, veri hücreleri (satır çoğaltma, `NULL` yapma, değere göre filtreleme, `SQL INSERT` kopyalama) ve sorgu geçmişi için sağ tık menüleri ile kısayol rehberi (`Ctrl+/`) eklendi.
- **Tek Tıkla Yerel & Uzak (SSH) SQL Kurulum Merkezi:** Yerel bilgisayara veya SSH üzerinden uzak sunucuya (işletim sistemi, sürüm ve paket yöneticisini otomatik tespit ederek) tüm desteklenen SQL dillerini tek tıkla kurma hizmeti eklendi.
- **Otomatik Sürüm & Bağımlılık Kontrolü:** Açılışta sistem bağımlılıklarını ve Filli GitHub sürümünü otomatik doğrulama; eksik veya güncel olmayan durumda **Ayarlar** sekmesinde **sarı yanıp sönen bildirim** ve kullanıcı onayıyla tek tıkla bağımlılık / Filli güncelleme sistemi eklendi.
- **Kurulumlu & Kurulumsuz Paketler:**
  - Windows için grafik arayüzlü kurulum sihirbazı (`Filli-Setup-1.0.1-x86_64.exe`) ve kurulumsuz sürüm için yönetici yetkili `bagimliliklari_yukle.cmd`.
  - Linux için `.deb` paketi (`filli_1.0.1_amd64.deb`), evrensel kurucu (`Filli-Installer-1.0.1-x86_64.sh`) ve `bagimliliklari_yukle.sh`.
- **12 Modern Tema & Arayüz Özelleştirme:** 8 yeni modern tema, özel vurgu rengi seçici, yazı boyutu, tablo yoğunluğu, sol/sağ kenar çubuğu, köşe yuvarlaklığı, zebra satırlar ve kod yazı tipi ayarları eklendi.
- **`fili_data` Birleşik Depolama:** Hem kurulumlu hem kurulumsuz sürümde tüm yapılandırma ve kayıtlar `fili_data/fili_data.json` ve `fili_data/filli.log` yapısına taşındı.

### Düzeltildi / İyileştirildi
- Windows'ta açılışta arka planda görünen siyah CMD/konsol penceresi tamamen kaldırıldı (`windows_subsystem = "windows"` ve `CREATE_NO_WINDOW`).

## [1.0.0] - 2026-12-29

### Eklendi
- İlk sürüm: Rust + `gemiui` tabanlı PostgreSQL yöneticisi, Windows ve Linux derlemeleri.
