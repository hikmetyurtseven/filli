# Filli — Evrensel Modern SQL Yöneticisi (v1.0.5)

[![Rust](https://img.shields.io/badge/backend-Rust-orange?logo=rust)](https://www.rust-lang.org/)
[![React](https://img.shields.io/badge/UI-React%20%2B%20gemiui-2563eb?logo=react)](https://github.com/MarkShawn2020/gemiui)
[![Multi-SQL](https://img.shields.io/badge/SQL-PostgreSQL%20%7C%20MySQL%20%7C%20MariaDB%20%7C%20SQLite%20%7C%20MSSQL%20%7C%20ClickHouse%20%7C%20CockroachDB-10b981)](#desteklenen-sql-dilleri)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

**Filli**, **Rust** arka ucu (`Tokio` + `Axum`) ve [`MarkShawn2020/gemiui`](https://github.com/MarkShawn2020/gemiui) tasarım sistemine dayalı modern React + Tailwind + `shadcn/ui` arayüzü ile geliştirilmiş, **arka planda CMD/konsol penceresi açmayan**, hem **Kurulumlu (Setup / .deb)** hem de **Kurulumsuz (Portable)** seçeneklere sahip çoklu SQL yönetim uygulamasıdır.

---

## Desteklenen SQL Dilleri ve Motorları

1. **PostgreSQL** (`tokio-postgres` + SSL/TLS — Supabase, Neon, Render, AWS RDS uyumlu)
2. **MySQL** (`mysql_async` + SSL/TLS — MySQL 5.7 / 8.0 / 8.4)
3. **MariaDB** (`mysql_async` + SSL/TLS — MariaDB 10.x / 11.x)
4. **SQLite** (`rusqlite` gömülü motor — harici kurulum gerektirmeden tek tıkla `.db` / `.sqlite` / `:memory:`)
5. **Microsoft SQL Server / T-SQL** (`tiberius` TDS 8.0 + SSL/TLS — SQL Server 2016–2025 & Azure SQL)
6. **ClickHouse** (Analitik OLAP SQL)
7. **CockroachDB** (Dağıtık Bulut SQL)

---

## v1.0.5 Öne Çıkan Özellikler — Akıllı SQL Editörü & Güvenlik

- **Kalıcı SQL Taslakları (`fili_data`):** SQL editöründe yazdığınız komutlar artık sayfa geçişlerinde, yenilemelerde ve uygulama yeniden başlatıldığında otomatik olarak korunur (varsayılan şablon kullanıcı kodunun üzerine yazmaz).
- **7 SQL Dili İçin Canlı Hata Ayıklayıcı & Tek Tıkla Otomatik Düzeltme:** PostgreSQL, MySQL, MariaDB, SQLite, MSSQL (T-SQL), ClickHouse ve CockroachDB sözdizimi hatalarını (kapatılmamış tırnak/parantez, yazım hataları, gereksiz virgül, `= NULL`, motor uyumsuzlukları örn. `LIMIT` ↔ `TOP`, `ILIKE` ↔ `LIKE`, `::tip` ↔ `CAST()`, `IFNULL`/`COALESCE`/`ISNULL`, `NOW()`/`GETDATE()`, `AUTO_INCREMENT`/`SERIAL`/`IDENTITY`, `TRUNCATE` SQLite, ClickHouse `ENGINE`) ve çalışma zamanı sunucu hatalarını (yakın tablo/sütun adı önerisi dahil) tespit eder ve tek tıkla düzeltir.
- **Bağlama Duyarlı SQL Yazma Yardımcısı (IntelliSense & Şema Paneli):** `Ctrl+Space` veya yazarken otomatik açılan tamamlama (`tablo.`, `takma_ad.`, canlı sütun/tablo önerileri, motor uyumlu fonksiyonlar, veri tipleri, şablonlar), satır numaralı hata göstergesi, SQL biçimlendirici (`Ctrl+Shift+F`) ve sağda etkileşimli Şema & Söz Dizimi Rehberi.
- **Yerel API Kimlik Doğrulaması & CSRF/DNS-Rebinding Koruması:** Her başlatmada kriptografik oturum anahtarı (`X-Filli-Token` + `HttpOnly; SameSite=Strict` çerez), sıkı `Host` / `Origin` / `Sec-Fetch-Site` doğrulaması ve güvenlik başlıkları (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`).
- **DPAPI Şifre Koruması & Sıkı İzinler:** Windows'ta kayıtlı bağlantı şifreleri `DPAPI` ile şifrelenir (eski düz metin şifreler otomatik yükseltilir); Unix'te `fili_data` `0700`, yapılandırma/günlük dosyaları `0600` izinle korunur.
- **Varsayılan TLS/SSL Sertifika Doğrulaması:** PostgreSQL, MySQL, MariaDB, MSSQL ve ClickHouse sürücülerinde sertifika doğrulaması varsayılan olarak açıktır (isteğe bağlı `allow_invalid_certs` seçeneği).
- **Güvenli SSH Kurulum & Otomatik Güncelleme Doğrulaması:** Uzak SSH kurulum betikleri komut enjeksiyonuna karşı korumalıdır; otomatik güncelleyici `SHA256SUMS.txt` ile zorunlu SHA-256 doğrulaması yapar.
- **SQL Ters Eğik Çizgi (`\`) Kaçış Düzeltmesi:** MySQL, MariaDB ve ClickHouse için motora özgü güvenli string kaçışı (`quote_literal_for`).
- **Gelişmiş Sağ Tık Bağlam Menüsü & Klavye Kısayolları**
  - Bağlantı kartları, veritabanları, tablolar, sütun başlıkları, veri hücreleri ve sorgu geçmişi üzerinde zengin **sağ tık menüleri** (veritabanı/tablo yeniden adlandırma `F2`, silme `Del`, tablo ve satır çoğaltma `Ctrl+D`, hücreyi `NULL` yapma, hücre değerine göre anında filtreleme, satırı `SQL INSERT` veya `JSON` kopyalama vb.).
  - Global kısayollar: `Ctrl+1..6`, `Ctrl+N`, `Ctrl+S`, `Ctrl+Enter`, `Ctrl+F`, `F5`, `Ctrl+/`.
- **Sıfır CMD / Konsol Penceresi**
  - Windows GUI alt sistemi (`windows_subsystem = "windows"`) ve görünmez alt süreç yönetimi sayesinde açılışta veya kullanım sırasında hiçbir siyah CMD penceresi açılmaz.
- **Tek Tıkla Yerel & Uzak (SSH) SQL Kurulum Merkezi**
  - Önce **Yerel Bilgisayara** mı yoksa **Uzak Sunucuya (SSH)** mı kurulacağını seçin.
  - Uzak sunucularda işletim sistemini, dağıtım sürümünü ve paket yöneticisini (`apt`, `dnf`, `yum`, `pacman`, `zypper`, `apk`) otomatik tespit eder ve seçilen SQL motorunu uzaktan kurup Filli bağlantılarına kaydeder.
- **Otomatik Sürüm & Bağımlılık Doğrulama (Sarı Yanıp Sönen Bildirim)**
  - Açılışta sistem bağımlılıklarını ve GitHub üzerindeki en güncel Filli sürümünü otomatik kontrol eder.
  - Eksik bağımlılık veya yeni Filli sürümü varsa **Ayarlar** sekmesi sarı yanıp sönerek uyarır; onayınızla tek tıkla bağımlılıkları veya Filli'yi günceller.
- **12 Modern Tema & Geniş Arayüz Özelleştirme**
  - `Filli Gece`, `Filli Açık`, `Dracula`, `GitHub Açık`, `GitHub Koyu`, `Nord`, `Catppuccin Mocha`, `Tokyo Night`, `Zümrüt Siber`, `Gün Batımı (Rose Pine)`, `Monokai Pro`, `Derin Okyanus`.
  - Özel vurgu rengi (8 renk), yazı boyutu, tablo yoğunluğu, sol/sağ kenar çubuğu, köşe yuvarlaklığı, zebra satırlar ve kod yazı tipi seçimi.
- **`fili_data` Birleşik Kayıt Yapısı**
  - Hem kurulumlu hem kurulumsuz sürümde tüm yapılandırmalar, bağlantılar, sorgu geçmişi, yerel SQLite dosyaları ve uygulama günlükleri `fili_data` (`fili_data/fili_data.json` ve `fili_data/filli.log`) içinde tutulur.

---

## İndirme ve Kurulum Seçenekleri

### Windows (`windows-release/`)
1. **Kurulumlu Sürüm (Önerilen):**
   - [`windows-release/Filli-Setup-1.0.5-x86_64.exe`](windows-release/Filli-Setup-1.0.5-x86_64.exe) sihirbazını çalıştırın. Kurulum sırasında gerekli bağımlılıklar (VC++ Runtime, Edge WebView2, OpenSSH) otomatik doğrulanıp yüklenir, `fili_data` klasörü ve Masaüstü/Başlat kısayolları oluşturulur.
2. **Kurulumsuz (Portable) Sürüm:**
   - [`windows-release/filli-windows-portable-v1.0.5-x86_64.zip`](windows-release/filli-windows-portable-v1.0.5-x86_64.zip) arşivini çıkarın (veya `windows-release/portable/` klasörünü kullanın).
   - İlk kullanımda bağımlılıkları otomatik yüklemek için **`bagimliliklari_yukle.cmd`** dosyasına çift tıklayın (otomatik Yönetici izni ister ve tüm bağımlılıkları kurar), ardından `filli.exe`'yi çalıştırın.

### Linux (`linux-release/`)
1. **Kurulumlu Sürüm (Debian / Ubuntu `.deb`):**
   ```bash
   sudo apt install ./linux-release/filli_1.0.5_amd64.deb
   ```
2. **Kurulumlu Sürüm (Tüm Linux Dağıtımları İçin Otomatik Kurucu):**
   ```bash
   chmod +x linux-release/Filli-Installer-1.0.5-x86_64.sh
   sudo ./linux-release/Filli-Installer-1.0.5-x86_64.sh
   ```
3. **Kurulumsuz (Portable) Sürüm:**
   ```bash
   tar -xzf linux-release/filli-linux-portable-v1.0.5-x86_64.tar.gz
   ./bagimliliklari_yukle.sh
   ./filli
   ```

---

## Kaynaktan Derleme

- **Windows:** `.\build.ps1`
- **Linux / macOS:** `chmod +x build.sh && ./build.sh`

## Teşekkürler ve Lisans

Arayüz tasarımı [`MarkShawn2020/gemiui`](https://github.com/MarkShawn2020/gemiui) projesinden uyarlanmıştır. Bu proje [MIT Lisansı](LICENSE) altında lisanslanmıştır.
