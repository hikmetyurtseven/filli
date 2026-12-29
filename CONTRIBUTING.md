# Katkıda Bulunma Rehberi (Contributing)

**Filli** projesine katkıda bulunmak istediğiniz için teşekkürler!

## Hata Bildirimi ve Özellik İstekleri

- Hata bildirirken lütfen `.github/ISSUE_TEMPLATE/bug_report.md` şablonunu kullanın.
- Yeni özellik önerilerinde kullanım senaryosunu ve beklenen davranışı kısaca açıklayın.
- Paylaştığınız log ve ekran görüntülerinde **şifre, bağlantı URL'si veya hassas veri** bulunmadığından emin olun.

## Yerel Geliştirme Ortamı

Gereksinimler:
- Rust (1.75+) ve Cargo
- Node.js (18+) ve npm
- Linux'ta derlerken: `build-essential`, `pkg-config`, `libssl-dev`

Kurulum ve derleme:
```bash
# Arayüz bağımlılıklarını kur ve derle
cd ui
npm install
npm run build
cd ..

# Rust çekirdeğini derle
cargo build --release
```

## Pull Request Kuralları

1. Fork alın ve açıklayıcı bir branch açın (`feat/yeni-ozellik`, `fix/hata-duzeltme`).
2. Değişikliklerinizi küçük ve odaklı tutun.
3. Göndermeden önce aşağıdaki kontrollerin geçtiğinden emin olun:
   ```bash
   cd ui && npm run build && cd ..
   cargo build --release
   ```
4. PR açıklamasında yaptığınız değişikliği ve nasıl test ettiğinizi belirtin.

Bu projeye katkı sağlayarak katkılarınızın [MIT Lisansı](LICENSE) altında lisanslanacağını kabul etmiş olursunuz.
