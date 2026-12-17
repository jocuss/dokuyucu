# DOKUYUCU — Mimari, Teknoloji Seçimi ve Veritabanı Tasarımı

## 1. Platform Seçimi ve Gerekçesi

**Seçilen Platform:** **Offline-First Progressive Web App (PWA)** (Sıfır derleme bağımlılıklı ES Modülleri + IndexedDB + Web Crypto API + Service Worker).

### Neden PWA?
1. **Tek Kod Tabanı, Çoklu Platform:** Windows, macOS, Linux, Android ve iOS cihazlarda tek bir kod tabanıyla tarayıcıdan veya ana ekrana kurulmuş bağımsız uygulama (`display: standalone`) olarak çalışır.
2. **%100 Çevrimdışı ve Yerel Kontrol:** Service Worker uygulama kabuğunu önbelleğe alır; tüm kullanıcı verileri cihazdaki **IndexedDB** veritabanında saklanır. Sunucuya bağımlılık yoktur.
3. **Donanım Düzeyinde Tarayıcı Güvenliği:** Modern tarayıcıların yerleşik **Web Crypto API (`SubtleCrypto`)** desteği ile parola kasası ve şifreli yedekler doğrudan cihazda **PBKDF2-HMAC-SHA256** ve **AES-GCM (256-bit)** ile şifrelenir.
4. **Sürdürülebilirlik ve Sıfır Tedarik Zinciri Riski:** Harici npm/CDN paketlerine bağımlı olmadığı için kırılan bağımlılık, güvenlik açığı veya derleme aracı eskimesi yaşanmaz.
5. **Android APK Seçeneği:** Standart Web App Manifest ve Service Worker sayesinde **PWABuilder / Bubblewrap (TWA)** veya **Capacitor** kullanılarak doğrudan imzalı **Android APK** paketine dönüştürülebilir (ayrıntılar için [APK_GUIDE.md](./APK_GUIDE.md)).

---

## 2. Modüler Uygulama Mimarisi

DOKUYUCU, gevşek bağlı (loosely coupled) bir **Çekirdek + Eklenti Modül** mimarisi kullanır:

```
+-------------------------------------------------------------------+
|                        DOKUYUCU ARAYÜZÜ                           |
|  (Sidebar / Mobil Bottom Nav / Tema / Modal / Toast / SVG Charts) |
+-------------------------------------------------------------------+
|                     MODULE REGISTRY & ROUTER                      |
|  dashboard | daily | notes | vault | budget | projects | reports  |
+-------------------------------------------------------------------+
|                          CORE SERVICES                            |
|  eventBus.js  |  db.js (IndexedDB)  |  crypto.js  |  backup.js    |
+-------------------------------------------------------------------+
```

### Yeni Modül Ekleme
Her modül `src/modules/<modul_adi>/index.js` içinde standart bir arayüz dışa aktarır:
- `id`, `title`, `icon`, `group`, `order`
- `mount(container, ctx)` — Modül ekranını render eder
- `unmount()` — Zamanlayıcı/dinleyici temizliği
- `getDashboardWidget(ctx)` *(opsiyonel)* — Ana panele özet kartı sağlar
- `getReportData(ctx, range)` *(opsiyonel)* — Raporlama modülüne veri sağlar

`src/core/moduleRegistry.js` üzerinden kaydedilen her modül otomatik olarak menüye, yönlendiriciye ve raporlama/pano entegrasyonuna dahil olur.

---

## 3. Veritabanı Yapısı (IndexedDB — `dokuyucu_db`, v2)

Tüm nesne depoları (Object Stores) senkronizasyona hazır standart meta alanları içerir:
`id` (UUID), `createdAt` (ISO-8601), `updatedAt` (ISO-8601), `version` (sayı).

| Store Adı | Açıklama | İndeksler | İlişkiler |
|---|---|---|---|
| `tasks` | Yapılacaklar ve hatırlatıcılar | `dueDate`, `status`, `projectId` | `projectId -> projects.id` (opsiyonel) |
| `habits` | Günlük rutinler ve alışkanlıklar | `frequency` | `completions` (tarih dizisi `YYYY-MM-DD`) |
| `notes` | Kişisel ve proje notları (Markdown, kontrol listesi) | `category`, `projectId`, `pinned` | `projectId -> projects.id` (opsiyonel) |
| `note_attachments` | Notlara eklenen yerel görsel ve dosyalar | `noteId` | `noteId -> notes.id` (1-N) |
| `vault_meta` | Kasa tuz (salt), PBKDF2 doğrulama belirteci, kilit ayarları | — | Tek kayıt (`id: 'master'`) |
| `vault_items` | AES-GCM-256 ile şifrelenmiş parola kayıtları (`iv`, `ciphertext`) | `category` | Yalnızca kasa açıkken bellekte çözülür |
| `transactions` | Gelir ve gider kayıtları | `date`, `type`, `category` | Bütçe hedefleri ve raporlarla bağlantılı |
| `budget_goals` | Aylık kategori limitleri ve tasarruf hedefleri | `kind`, `month` | `kind`: `'limit'` veya `'saving'` |
| `projects` | Projeler (durum, son tarih, öncelik) | `status`, `deadline` | `tasks` ve `notes` ile 1-N ilişki |
| `auto_backups` | Otomatik yerel anlık görüntüler (en fazla son 10 adet) | `createdAt` | Tam veritabanı JSON anlık görüntüsü |
| `settings` | Tema, para birimi, otomatik kilit süresi, son yedekleme | — | Anahtar-değer çiftleri |

---

## 4. Güvenlik ve Gizlilik Modeli

1. **Ana Parola Saklanmaz:** Kullanıcının ana parolası hiçbir zaman diske (IndexedDB / localStorage) yazılmaz. İlk kurulumda rastgele 16 bayt `salt` üretilir, **PBKDF2-HMAC-SHA256 (310.000 iterasyon)** ile 256-bit AES-GCM anahtarı türetilir ve yalnızca sabit bir doğrulama metninin (`DOKUYUCU_VAULT_OK`) şifrelenmiş hali `vault_meta` içinde saklanır.
2. **Sıfır Bilgi (Zero-Knowledge) Kasa:** Her parola kaydı (`site`, `username`, `password`, `url`, `notes`) benzersiz 12 bayt `IV` ile AES-GCM-256 kullanılarak şifrelenir. Kasa kilitlendiğinde bellekteki `CryptoKey` referansı sıfırlanır.
3. **Otomatik Kilitleme:** Kullanıcı etkileşimsizliği (varsayılan 5 dakika, ayarlanabilir) veya sekme gizlenmesi durumunda kasa otomatik kilitlenir.
4. **XSS Koruması:** Tüm kullanıcı girdileri DOM'a yazılırken `escapeHtml` ile temizlenir.

---

## 5. Yedekleme, Geri Yükleme ve Senkronizasyon Stratejisi

- **Manuel Tam Yedek:** Tüm depoları içeren `.json` dosyası veya ana parola/özel parola ile AES-GCM şifreli `.dokuyucu` dosyası olarak indirilebilir.
- **CSV Dışa Aktarma:** Bütçe işlemleri ve görevler Excel/Sheets uyumlu UTF-8 BOM'lu `.csv` olarak dışa aktarılabilir.
- **Otomatik Yerel Yedekleme (Snapshot):** Uygulama her açılışta (son yedek 12 saatten eskiyse) ve kritik değişikliklerde `auto_backups` deposuna otomatik anlık görüntü kaydeder; son 10 yedeği saklayarak tek tıkla geri dönüş sağlar.
- **Senkronizasyon Hazırlığı:** Uygulama sunucusuz ve yerel öncelikli çalışır. Gelecekte cihazlar arası senkronizasyon (WebDAV, S3 veya özel E2EE sunucu) eklendiğinde `syncEngine.js` arayüzü ve `updatedAt`/`version` alanları üzerinden çakışma çözümü (Last-Write-Wins veya kullanıcı seçimi) uygulanabilir.
