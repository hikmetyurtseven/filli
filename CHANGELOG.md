# Değişiklik Günlüğü (Changelog)

## [1.0.7] - 2027-01-02

### Düzeltildi / İyileştirildi
- **Koyu & Liquid Glass Açılır Liste (`<select>`) Düzeltmesi:** Tüm koyu temalar ve Liquid Glass temalarında yazı tipi, tema ve ayar açılır listelerinin beyaz arka plan üzerine görünmez beyaz metinle açılması sorunu `color-scheme: dark` ve opak tema renkli `<option>` stilleriyle tamamen giderildi.
- **SQL Editörü Sağ Paneli Yeniden Boyutlandırılabilir & Gizlenebilir Oldu:** "Şema & Yardım" ve "Geçmiş" yan panelindeki yatay taşma ve kırpılma tamamen giderildi; sol kenardan sürükleyerek yeniden boyutlandırma (`220px–560px`, çift tıkla sıfırlama) ve tek tıkla gizle/aç düğmesi eklendi (genişlik ve açık/kapalı durumu kaydedilir).
- **SQL Otomatik Tamamlama İmleç Takibi:** Yazı öneri (IntelliSense) penceresi artık sabit ortada kalmak yerine aktif satır ve imleç konumunu piksel hassasiyetinde takip eder; ekran kenarlarında veya alt satırlarda akıllıca hizalanır.

## [1.0.6] - 2027-01-01

### Eklendi / İyileştirildi
- **SQL Editörü Sağ Tık Menüsü:** Editör alanı, hata ayıklama bulguları, şema tabloları/sütunları, sonuç tablosu başlıkları/hücreleri ve sorgu geçmişi için kapsamlı sağ tık bağlam menüleri eklendi (Çalıştır / Seçiliyi Çalıştır, `EXPLAIN`, Geri Al / Yinele, Kes / Kopyala / Yapıştır, Satır Yorumunu Aç/Kapat `Ctrl+/`, Büyük/Küçük Harf, Satır Çoğalt, CRUD/JOIN/CTE şablonları, Otomatik Düzelt, `.sql` kaydetme, JSON/CSV/WHERE kopyalama).
- **SQL Sözdizimi Renklendirme & Ayarlardan Renk Özelleştirme:** Anahtar kelimeler, fonksiyonlar, veri tipleri, metinler, sayılar, açıklama satırları (`--` / `/* */`), operatörler, tablo/sütun adları ve noktalama işaretleri için global standart renk paletleri (**VS Code Dark+/Light+**, **Atom One**, **GitHub**, **Monokai**, **Dracula**, **Solarized**) ve her kategori için özel renk seçicileri + canlı önizleme eklendi.
- **Çoklu Dil Desteği (Türkçe & English) + Bayraklı Kurulum Sihirbazı:** Tüm arayüz panelleri, SQL asistanı ve arka uç hata/durum mesajları Türkçe ve İngilizce olarak yerelleştirildi. Windows Kurulum Sihirbazı'na (`Filli-Setup-1.0.6-x86_64.exe`) **🇹🇷 TR / 🇬🇧 EN** bayrak düğmeleri eklendi; seçilen dil kurulum sırasında `fili_data/fili_data.json` içine yazılarak Filli'nin doğrudan o dilde açılması sağlandı. Linux kurucusuna `--lang tr|en` desteği eklendi.
- **Yumuşak Arayüz & Liquid Glass Temaları:** Köşe yuvarlaklıkları, yumuşak geçişler, gölgeler ve kaydırma çubukları modernize edildi; **Liquid Glass (Koyu)** ve **Liquid Glass (Açık)** buzlu cam temaları eklendi (toplam 14 tema).
- **Yazı Tipi Özelleştirme & Kayıt Hatası Düzeltmesi:** Gömülü **Inter**, **Nunito**, **JetBrains Mono**, **Fira Code** ile sistem ve özel yazı tipi seçimi eklendi. Ayarlar değiştirilirken oluşabilen "Kaydedilemedi" dosya kilidi / eşzamanlı yazma hatası, atomik kilitli depolama (`storage.rs`), sıralı kayıt kuyruğu ve `401` otomatik oturum yenileme ile tamamen giderildi.
- **Profesyonel Çift Dilli GitHub Dokümantasyonu:** `README.md` (Türkçe) ve `README.en.md` (English) en üstte dil seçim rozetleriyle yenilendi.

## [1.0.5] - 2027-01-01

### Eklendi / Düzeltildi
- **Kalıcı SQL Editörü Taslakları:** Sayfa değişiminde SQL editörünün varsayılan şablona sıfırlanması sorunu tamamen giderildi. Kullanıcının yazdığı SQL sorgusu anlık olarak React durumuna, `localStorage`'a ve arka uç `fili_data/fili_data.json` (`/api/sql/drafts`) deposuna kaydedilir; sayfa değişiminde, yenilemede ve uygulama yeniden başlatıldığında aynen geri yüklenir.
- **Çoklu SQL Dili Hata Ayıklayıcı & Otomatik Düzeltme (7 Motor):** PostgreSQL, MySQL, MariaDB, SQLite, MSSQL (T-SQL), ClickHouse ve CockroachDB için gerçek zamanlı sözdizimi, yazım hatası, tırnak/parantez dengesi, gereksiz virgül, `= NULL`, `WHERE`'siz `UPDATE`/`DELETE` uyarısı, motor uyumsuzluğu (`LIMIT` ↔ `TOP`, `` `...` `` ↔ `"..."`/`[...]`, `ILIKE` ↔ `LIKE`, `::tip` ↔ `CAST()`, `IFNULL`/`COALESCE`/`ISNULL`, `NOW()`/`GETDATE()`/`CURRENT_TIMESTAMP`, `AUTO_INCREMENT`/`SERIAL`/`IDENTITY`, SQLite `TRUNCATE`, ClickHouse `ENGINE`/`ALTER TABLE DELETE`) ve şema tabanlı tablo/sütun yazım hatası tespiti ile tek tıkla **"Düzelt"** ve **"Tümünü Düzelt"** eklendi.
- **Sunucu Hata Analizi ("Düzelt & Çalıştır"):** Veritabanı sunucusundan dönen eksik tablo/sütun veya sözdizimi hataları canlı şema ile karşılaştırılıp en yakın eşleşme ile tek tıkla düzeltilip yeniden çalıştırılabilir.
- **SQL Yazma Yardımcısı (IntelliSense & Şema Paneli):** Bağlama duyarlı otomatik tamamlama (`Ctrl+Space` veya yazarken otomatik: canlı tablo ve `alias.sutun` önerileri, motor fonksiyonları, veri tipleri ve şablonlar), satır numaralı hata şeridi, SQL biçimlendirici (`Ctrl+Shift+F`), seçili kodu çalıştırma ve sağ tarafta etkileşimli **Şema & Söz Dizimi Rehberi** eklendi.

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
