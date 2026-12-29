# Filli — Modern PostgreSQL Yöneticisi

[![Rust](https://img.shields.io/badge/backend-Rust-orange?logo=rust)](https://www.rust-lang.org/)
[![React](https://img.shields.io/badge/UI-React%20%2B%20shadcn%2Fui-2563eb?logo=react)](https://github.com/MarkShawn2020/gemiui)
[![PostgreSQL](https://img.shields.io/badge/database-PostgreSQL-336791?logo=postgresql)](https://www.postgresql.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

**Filli**, **Rust** arka ucu (`Tokio` + `Axum` + `tokio-postgres` + `native-tls`) ve [`MarkShawn2020/gemiui`](https://github.com/MarkShawn2020/gemiui) tasarım sistemine dayalı modern React + Tailwind + `shadcn/ui` arayüzü ile geliştirilmiş hızlı, hafif ve kolay kullanımlı bir **PostgreSQL** yönetim uygulamasıdır.

---

## Özellikler

- **Kolay Sunucu Bağlantıları (Yerel & Uzak)**
  - Kayıtlı sunucu profilleri (`Yerel`, `Geliştirme`, `Canlı` ortam etiketleriyle)
  - `postgresql://kullanici:sifre@sunucu:5432/db?sslmode=require` bağlantı URL'sini yapıştırıp tek tıkla otomatik doldurma
  - SSL/TLS desteği (`disable`, `prefer`, `require` — Supabase, Neon, Render, AWS RDS vb. uyumlu)
  - Gecikme süresi (`ms`) ve PostgreSQL sürümü gösteren bağlantı testi
- **Veritabanı Yönetimi**
  - Tüm veritabanlarını boyut, kodlama (`UTF8`), sahip ve aktif bağlantı sayısıyla listeleme
  - Canlı SQL önizlemeli görsel **Yeni Veritabanı Oluştur** sihirbazı
  - Tek tıkla veritabanı değiştirme ve onaylı güvenli silme
- **Tablo Oluşturucu & Şema İnceleyici**
  - SQL yazmadan sütun, veri tipi, `PRIMARY KEY`, `NOT NULL`, `UNIQUE`, `DEFAULT` ve `FOREIGN KEY` tanımlayarak tablo oluşturma
  - Canlı `CREATE TABLE` SQL önizlemesi
  - İndeks, yabancı anahtar, sütun ekleme/silme, yeniden adlandırma, `TRUNCATE` ve `DROP TABLE`
- **Elektronik Tablo Tarzı Veri Düzenleme**
  - Hızlı genel arama (`ILIKE`) ve görsel çoklu filtre oluşturucu
  - Sütun başlığına tıklayarak artan/azalan sıralama ve hızlı sayfalama (`50 / 100 / 250 / 500`)
  - Hücreye çift tıklayarak **satır içi düzenleme (inline editing)**
  - `JSON` / `JSONB` ve uzun metinler için özel düzenleme penceresi (doğrulama ve formatlama)
  - **Güvenli Bekleyen Değişiklikler (Staged Edits)**: Düzenleme ve silmeler önce beklemeye alınır; SQL önizlemesini inceleyip tek bir transaction (`BEGIN ... COMMIT`) içinde kaydedebilir veya tek tıkla geri alabilirsiniz
  - Sütun tiplerine duyarlı **Yeni Satır Ekleme** penceresi
- **SQL Editörü & Geçmiş**
  - `Ctrl+Enter` ile çoklu ifade çalıştırma, hazır SQL şablonları, süre/satır sayısı ve kalıcı sorgu geçmişi
  - Sorgu sonuçlarını `CSV` veya `JSON` olarak kopyalama/indirme
- **İçe / Dışa Aktarma**
  - Tablo verilerini **CSV**, **JSON** veya **SQL INSERT** olarak dışa aktarma
  - **CSV** veya **JSON** yapıştırarak toplu satır ekleme
- **gemiui Tema Sistemi**
  - Daraltılabilir sol kenar çubuğu (`w-64` ↔ `w-16`)
  - 4 çalışan tema: **Koyu (Dark)**, **Açık (Default)**, **GitHub**, **Dracula**

---

## İndirme ve Çalıştırma

Hazır derlenmiş paketler depo içerisindeki release klasörlerinde yer alır:

### Windows (`x86_64`)
[`windows-release/`](windows-release/) klasöründeki `filli.exe` dosyasını (veya `filli-windows-x86_64.zip` arşivini) indirip çalıştırmanız yeterlidir:
```powershell
.\windows-release\filli.exe
```

### Linux (`x86_64`)
[`linux-release/`](linux-release/) klasöründeki `filli-linux-x86_64.tar.gz` arşivini çıkarın ve çalıştırın:
```bash
tar -xzf linux-release/filli-linux-x86_64.tar.gz
chmod +x filli
./filli
```

### Komut Satırı Parametreleri
```bash
filli --port 48000     # Belirli bir yerel portta başlat
filli --no-open        # Otomatik pencere / tarayıcı açma
```

Uygulama açıldığında yerel bir portta (`127.0.0.1`) gömülü Rust sunucusunu başlatır; Windows'ta Edge/Chrome `--app` modunda sade bir masaüstü penceresi, Linux'ta varsayılan tarayıcıyı (`xdg-open`) açar.

---

## Kaynaktan Derleme

### Gereksinimler
- **Rust** (1.75+) ve Cargo
- **Node.js** (18+) ve npm
- **Linux için:** `build-essential`, `pkg-config`, `libssl-dev`

### Windows
```powershell
.\build.ps1
```

### Linux / macOS
```bash
chmod +x build.sh
./build.sh
```

### Manuel Derleme
```bash
cd ui
npm install
npm run build
cd ..
cargo build --release
```

---

## Proje Yapısı

```text
filli/
├── src/                  # Rust arka ucu (Axum, tokio-postgres, native-tls, rust-embed)
├── ui/                   # React + TypeScript + Tailwind + shadcn/ui (gemiui tabanlı)
├── windows-release/      # Hazır Windows x86_64 paketi (.exe, .zip, SHA256SUMS.txt)
├── linux-release/        # Hazır Linux x86_64 paketi (binary, .tar.gz, SHA256SUMS.txt)
├── .github/
│   ├── workflows/        # Otomatik Windows & Linux GitHub Release iş akışı
│   └── ISSUE_TEMPLATE/   # Hata bildirimi ve özellik isteği şablonları
├── build.ps1             # Windows tek komut derleme betiği
├── build.sh              # Linux/macOS tek komut derleme betiği
├── LICENSE               # MIT Lisansı
├── CONTRIBUTING.md       # Katkıda bulunma rehberi
├── SECURITY.md           # Güvenlik politikası
└── CHANGELOG.md          # Sürüm değişiklik günlüğü
```

## Yapılandırma Dosyaları

Bağlantı profilleri, sorgu geçmişi ve tema ayarları yerel cihazınızda saklanır:
- **Windows:** `%APPDATA%\filli\`
- **Linux:** `~/.config/filli/`

---

## Teşekkürler ve Atıf

Arayüz tasarımı ve bileşen yapısı [`MarkShawn2020/gemiui`](https://github.com/MarkShawn2020/gemiui) projesinden uyarlanmıştır.

## Katkıda Bulunma ve Güvenlik

- Katkıda bulunmak için [CONTRIBUTING.md](CONTRIBUTING.md) dosyasını inceleyin.
- Güvenlik açıkları için [SECURITY.md](SECURITY.md) politikasına göz atın.

## Lisans

Bu proje [MIT Lisansı](LICENSE) altında lisanslanmıştır.
