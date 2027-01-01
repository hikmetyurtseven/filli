<div align="center">

<img src="ui/public/filli.svg" alt="Filli Logo" width="84" height="84" />

# Filli — Modern Evrensel SQL Yöneticisi

**Rust (`Tokio` + `Axum`) yüksek performanslı arka ucu ve modern, yumuşak React arayüzü ile 7 SQL motorunu tek bir masaüstü uygulamasında yönetin.**

<p>
  <a href="README.md"><img src="https://img.shields.io/badge/%F0%9F%87%B9%F0%9F%87%B7%20T%C3%BCrk%C3%A7e-Aktif-2563eb?style=for-the-badge" alt="Türkçe" /></a>
  &nbsp;
  <a href="README.en.md"><img src="https://img.shields.io/badge/%F0%9F%87%AC%F0%9F%87%A7%20English-Switch%20to%20English-1e293b?style=for-the-badge" alt="English" /></a>
</p>

<p>
  <a href="https://github.com/hikmetyurtseven/filli/releases/latest"><img src="https://img.shields.io/badge/s%C3%BCr%C3%BCm-v1.0.7-2563eb?style=flat-square" alt="v1.0.7" /></a>
  <a href="https://www.rust-lang.org/"><img src="https://img.shields.io/badge/Backend-Rust%20(Tokio%20%2B%20Axum)-orange?style=flat-square&logo=rust" alt="Rust" /></a>
  <a href="https://github.com/MarkShawn2020/gemiui"><img src="https://img.shields.io/badge/UI-React%20%2B%20gemiui-3b82f6?style=flat-square&logo=react" alt="React + gemiui" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20Linux-64748b?style=flat-square" alt="Windows & Linux" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/Lisans-MIT-10b981?style=flat-square" alt="MIT License" /></a>
</p>

[Özellikler](#-öne-çıkan-özellikler) • [Desteklenen SQL Motorları](#-desteklenen-sql-motorları) • [Güvenlik Mimarisi](#-güvenlik-mimarisi) • [Kurulum](#-i̇ndirme-ve-kurulum) • [Kısayollar](#%EF%B8%8F-klavye-kısayolları) • [Kaynaktan Derleme](#-kaynaktan-derleme)

</div>

---

## Neden Filli?

**Filli**, ağır JVM/Electron tabanlı veritabanı araçlarına hafif, hızlı ve güvenli bir alternatif olarak tasarlanmıştır. Tek bir yerel **Rust** ikilisi olarak çalışır, Windows'ta arka planda hiçbir siyah CMD/konsol penceresi açmaz ve **tamamen çevrimdışı** çalışan akıllı SQL hata ayıklayıcı + otomatik tamamlama motoru ile günlük veritabanı geliştirme süreçlerini hızlandırır.

---

## ✨ Öne Çıkan Özellikler

### 🧠 Akıllı SQL Editörü (Çevrimdışı, API Anahtarı Gerektirmez)
- **Global Standartlarda Sözdizimi Renklendirme:** `SELECT`, `FROM`, operatörler, fonksiyonlar, veri tipleri, metinler, sayılar ve `--` / `/* */` açıklama satırları için **VS Code Dark+/Light+**, **Atom One**, **GitHub**, **Monokai**, **Dracula** ve **Solarized** paletleri — ayrıca her kategori için Ayarlar'dan tek tek özel renk seçimi.
- **7 SQL Dili İçin Canlı Hata Ayıklayıcı & Tek Tıkla Düzeltme:** Yazım hataları (`SLECT`, `FORM`, `WEHRE`), kapatılmamış tırnak/parantez, gereksiz virgül, `= NULL`, `WHERE`'siz `UPDATE`/`DELETE` uyarısı, motor uyumsuzlukları (`LIMIT` ↔ `TOP`, `` `...` `` ↔ `"..."`/`[...]`, `ILIKE` ↔ `LIKE`, `::tip` ↔ `CAST()`, `IFNULL`/`COALESCE`/`ISNULL`, `NOW()`/`GETDATE()`, `AUTO_INCREMENT`/`SERIAL`/`IDENTITY`, SQLite `TRUNCATE`, ClickHouse `ENGINE`) ve sunucudan dönen tablo/sütun hatalarını tespit edip tek tıkla düzeltir.
- **Bağlama Duyarlı Otomatik Tamamlama (`Ctrl+Space`):** Canlı tablo ve `takma_ad.sütun` önerileri, motor fonksiyonları, veri tipleri, kod şablonları, SQL biçimlendirici (`Ctrl+Shift+F`) ve sağda etkileşimli **Şema & Söz Dizimi Rehberi**.
- **Kalıcı SQL Taslakları:** Editörde yazdığınız sorgular bağlantı+veritabanı bazında otomatik olarak `fili_data` içinde saklanır; sekme değişiminde veya uygulama yeniden başlatıldığında kaybolmaz.
- **Zengin Sağ Tık Bağlam Menüsü:** Çalıştır / Seçiliyi Çalıştır, `EXPLAIN` sorgu planı, Geri Al / Yinele, Kes / Kopyala / Yapıştır, Satır Yorumunu Aç/Kapat (`Ctrl+/`), Büyük/Küçük Harf, Satır Çoğalt, CRUD/JOIN/CTE şablonları, Tüm Hataları Düzelt, `.sql` dışa aktarma, sonuç hücrelerini JSON/CSV/WHERE koşulu olarak kopyalama.

### 🎨 Yumuşak Modern Arayüz, Liquid Glass & Tam Özelleştirme
- **14 Modern Tema:** Akışkan buzlu cam yüzeyli **Liquid Glass (Koyu & Açık)** temaları ile birlikte `Filli Gece`, `Filli Açık`, `Dracula`, `GitHub Açık/Koyu`, `Nord`, `Catppuccin Mocha`, `Tokyo Night`, `Zümrüt Siber`, `Gün Batımı (Rose Pine)`, `Monokai Pro` ve `Derin Okyanus`.
- **Gömülü ve Özel Yazı Tipleri:** Türkçe karakter destekli gömülü **Inter**, **Nunito**, **JetBrains Mono**, **Fira Code** yazı tipleri; sistem fontları (`Segoe UI`, `Consolas`, `Cascadia Code`, `Arial`, `Verdana`, `Georgia`...) ve sisteminizde kurulu herhangi bir özel font adı desteği.
- **Detaylı Arayüz Ayarları:** 8 özel vurgu rengi, köşe yumuşaklığı, yazı boyutu, tablo yoğunluğu, sol/sağ kenar çubuğu, zebra satırlar ve hücre kenarlıkları.

### 🌍 Çoklu Dil Desteği (Türkçe & English)
- Arayüzde ve **Windows/Linux Kurulum Sihirbazı'nda** bayraklı tek tıkla dil seçimi (`🇹🇷 Türkçe` / `🇬🇧 English`).
- Kurulum sihirbazında seçtiğiniz dil doğrudan `fili_data` yapılandırmasına yazılır ve Filli ilk açılışta seçtiğiniz dilde başlar.

### 🚀 Tek Tıkla Yerel & Uzak (SSH) SQL Kurulum Merkezi
- Yerel bilgisayara veya SSH üzerinden uzak Linux sunucularına (OS/dağıtım ve paket yöneticisi `apt`, `dnf`, `yum`, `pacman`, `zypper`, `apk` otomatik tespiti ile) tüm desteklenen SQL motorlarını tek tıkla kurar ve profil olarak kaydeder.

### 🔔 Otomatik Sürüm & Bağımlılık Doğrulaması
- Açılışta çalışma zamanı bağımlılıklarını ve GitHub sürümünü kontrol eder; eksik veya yeni sürüm varsa **Ayarlar** sekmesinde sarı yanıp sönen bildirimle uyarır.

---

## 🗄️ Desteklenen SQL Motorları

| SQL Motoru | Sürücü / Protokol | Varsayılan Port | SSL / TLS Doğrulama | Bulut / Yerel Uyumluluk |
| :--- | :--- | :---: | :---: | :--- |
| **PostgreSQL** | `tokio-postgres` + `native-tls` | `5432` | ✅ Varsayılan açık | Yerel, Supabase, Neon, RDS, Render |
| **MySQL** | `mysql_async` + `native-tls` | `3306` | ✅ Varsayılan açık | MySQL 5.7 / 8.0 / 8.4, PlanetScale |
| **MariaDB** | `mysql_async` + `native-tls` | `3306` | ✅ Varsayılan açık | MariaDB 10.x / 11.x |
| **SQLite** | `rusqlite` (gömülü C motoru) | — | Dosya tabanlı | `.db`, `.sqlite`, `:memory:` |
| **Microsoft SQL Server** | `tiberius` (TDS 8.0 + TLS) | `1433` | ✅ Varsayılan açık | SQL Server 2016–2025, Azure SQL |
| **ClickHouse** | HTTP/HTTPS SQL (`reqwest`) | `8123` | ✅ Varsayılan açık | ClickHouse Cloud & Self-Hosted |
| **CockroachDB** | PostgreSQL kablo protokolü | `26257` | ✅ Varsayılan açık | CockroachDB Cloud & Yerel |

---

## 🔒 Güvenlik Mimarisi

Filli, hassas veritabanı bilgilerinizi korumak için çok katmanlı yerel güvenlik uygular:

- **Yerel API Kimlik Doğrulaması & CSRF Koruması:** Her başlatmada kriptografik 256-bit oturum anahtarı (`X-Filli-Token` + `HttpOnly; SameSite=Strict` çerez) üretilir; `Host`, `Origin` ve `Sec-Fetch-Site` başlıkları sıkı biçimde doğrulanır.
- **DPAPI Şifreli Parola Depolama & Sıkı İzinler:** Windows'ta kayıtlı bağlantı parolaları **Windows DPAPI** (`CryptProtectData`) ile kullanıcıya özel şifrelenir; Linux/Unix'te `fili_data` klasörü `0700`, yapılandırma ve günlük dosyaları `0600` izinle korunur.
- **Varsayılan TLS Sertifika Doğrulaması:** Tüm ağ sürücülerinde sertifika doğrulaması varsayılan olarak açıktır (self-signed sunucular için bağlantı profili bazında isteğe bağlı `allow_invalid_certs` seçeneği bulunur).
- **Zorunlu SHA-256 Güncelleme Doğrulaması:** Otomatik güncelleyici, GitHub Release üzerindeki `SHA256SUMS.txt` dosyasını doğrulamadan hiçbir paketi uygulamaz.
- **Sıfır Harici Telemetri & Sıfır API Anahtarı:** SQL hata ayıklayıcı ve yazma yardımcısı tamamen cihazınızda yerel olarak çalışır; sorgularınız hiçbir üçüncü taraf sunucuya gönderilmez.

---

## 📦 İndirme ve Kurulum

En son hazır sürümleri **[GitHub Releases](https://github.com/hikmetyurtseven/filli/releases/latest)** sayfasından veya depo içindeki `windows-release/` ve `linux-release/` klasörlerinden indirebilirsiniz.

### 🪟 Windows (`windows-release/`)
1. **Kurulumlu Sürüm (Önerilen — Çift Dilli Sihirbaz):**
   - [`windows-release/Filli-Setup-1.0.7-x86_64.exe`](windows-release/Filli-Setup-1.0.7-x86_64.exe) dosyasını çalıştırın.
   - Sağ üstten **🇹🇷 TR** veya **🇬🇧 EN** seçin; kurulum sihirbazı bağımlılıkları (VC++ Runtime, Edge WebView2, OpenSSH) doğrular, `fili_data` klasörünü ve kısayolları oluşturup Filli'yi seçtiğiniz dilde başlatır.
2. **Kurulumsuz (Portable) Sürüm:**
   - [`windows-release/filli-windows-portable-v1.0.7-x86_64.zip`](windows-release/filli-windows-portable-v1.0.7-x86_64.zip) arşivini çıkarın.
   - İlk kullanımda bağımlılıkları yüklemek için `bagimliliklari_yukle.cmd` dosyasını çalıştırın, ardından `filli.exe`'yi açın.

### 🐧 Linux (`linux-release/`)
1. **Debian / Ubuntu (`.deb`):**
   ```bash
   sudo apt install ./linux-release/filli_1.0.7_amd64.deb
   ```
2. **Evrensel Linux Kurucusu (Tüm Dağıtımlar — TR / EN):**
   ```bash
   chmod +x linux-release/Filli-Installer-1.0.7-x86_64.sh
   sudo ./linux-release/Filli-Installer-1.0.7-x86_64.sh --lang tr   # veya --lang en
   ```
3. **Kurulumsuz (Portable):**
   ```bash
   tar -xzf linux-release/filli-linux-portable-v1.0.7-x86_64.tar.gz
   ./bagimliliklari_yukle.sh
   ./filli
   ```

> **Veri Klasörü (`fili_data`):** Hem kurulumlu hem kurulumsuz sürümde tüm bağlantılar, ayarlar, SQL taslakları, yerel SQLite dosyaları ve günlükler `fili_data/` klasöründe tutulur.

---

## ⌨️ Klavye Kısayolları

| Kısayol | İşlev |
| :--- | :--- |
| `Ctrl + 1..6` | Paneller arasında hızlı geçiş |
| `Ctrl + Enter` | SQL editöründe sorguyu veya seçili metni çalıştır |
| `Ctrl + Space` | SQL bağlama duyarlı otomatik tamamlama |
| `Ctrl + Shift + F` | SQL kodunu biçimlendir |
| `Ctrl + /` | SQL editöründe satır yorumunu aç/kapat (diğer sayfalarda kısayol penceresi) |
| `Ctrl + Shift + D` | SQL editöründe aktif satırı çoğalt |
| `Ctrl + N` | Yeni öğe (Bağlantı / Veritabanı / Tablo / Satır) |
| `Ctrl + S` | Tablo düzenlemelerini kaydet (Commit) |
| `Ctrl + F` | Tablo içi hızlı arama |
| `F5` | Aktif listeyi veya veriyi yenile |

---

## 🛠️ Kaynaktan Derleme

**Gereksinimler:** Rust (stable), Node.js 20+, Linux için `build-essential pkg-config libssl-dev`.

```bash
# 1. Arayüzü derle
cd ui && npm install && npm run build && cd ..

# 2. Rust arka ucunu (gömülü UI ile) derle
cargo build --release --bin filli

# (Opsiyonel) Windows Kurulum Sihirbazı:
cargo build --release --bin filli_setup --features windows-installer
```

Veya hazır derleme betiklerini kullanın: Windows için `.\build.ps1`, Linux/macOS için `./build.sh`.

---

## 📄 Lisans ve Teşekkürler

Arayüz tasarım temeli [`MarkShawn2020/gemiui`](https://github.com/MarkShawn2020/gemiui) projesinden uyarlanmıştır. Bu proje **[MIT Lisansı](LICENSE)** ile lisanslanmıştır.
