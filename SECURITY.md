# Güvenlik Politikası (Security Policy)

## Desteklenen Sürümler

| Sürüm | Destek Durumu |
| ----- | ------------- |
| 1.0.x | Destekleniyor |

## Güvenlik Açığı Bildirme

Bir güvenlik açığı tespit ederseniz lütfen herkese açık Issue açmak yerine depo sahibiyle doğrudan özel olarak iletişime geçin veya GitHub **Private Vulnerability Reporting** özelliğini kullanın.

Bildiriminizde mümkünse şunları paylaşın:
- Etkilenen sürüm ve işletim sistemi
- Sorunun yeniden üretilme adımları
- Olası etki ve varsa çözüm önerisi

## Güvenlik Notları

- Filli yerel web sunucusunu yalnızca `127.0.0.1` (localhost) arayüzüne bağlar; dış ağa açılmaz.
- Şifre hatırlama seçeneği işaretlendiğinde bağlantı profilleri yerel cihazınızdaki kullanıcı yapılandırma klasöründe saklanır (`%APPDATA%\filli\` / `~/.config/filli/`). Paylaşılan cihazlarda "Şifreyi hatırla" seçeneğini kapalı tutmanız önerilir.
- Uzak PostgreSQL bağlantılarında `require` SSL modunu tercih edin.
