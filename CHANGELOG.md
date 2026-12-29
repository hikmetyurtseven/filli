# Değişiklik Günlüğü (Changelog)

Bu projedeki önemli değişiklikler bu dosyada belgelenir. Biçim [Keep a Changelog](https://keepachangelog.com/tr/1.1.0/) ve [Semantic Versioning](https://semver.org/) ilkelerine dayanır.

## [1.0.0] - 2026-12-29

### Eklendi
- Rust (`Tokio` + `Axum` + `tokio-postgres` + `native-tls`) tabanlı tek ikili dosya mimarisi
- [`MarkShawn2020/gemiui`](https://github.com/MarkShawn2020/gemiui) tasarım sistemine dayalı modern React + Tailwind + `shadcn/ui` Türkçe arayüz
- Yerel ve uzak PostgreSQL bağlantı yöneticisi (`postgres://` URL çözümleyici, SSL modları, bağlantı testi, ortam etiketleri)
- Görsel veritabanı oluşturma, listeleme, geçiş ve güvenli silme
- SQL yazmadan görsel tablo oluşturma ve şema düzenleyici (sütun, indeks, yabancı anahtar, `TRUNCATE`, `DROP`)
- Elektronik tablo tarzı veri ızgarası: arama, çoklu filtre, sıralama, sayfalama, satır içi düzenleme, `JSON`/`JSONB` editörü
- Transaction tabanlı güvenli bekleyen değişiklikler (**Staged Edits**) ve SQL önizleme
- `Ctrl+Enter` destekli çoklu ifade SQL editörü, şablonlar ve kalıcı sorgu geçmişi
- CSV, JSON ve SQL `INSERT` dışa aktarma; CSV ve JSON içe aktarma
- 4 tema: Koyu (`Dark`), Açık (`Default`), `GitHub`, `Dracula`
- Windows (`windows-release/`) ve Linux (`linux-release/`) paketleri ile GitHub Actions otomatik release iş akışı
