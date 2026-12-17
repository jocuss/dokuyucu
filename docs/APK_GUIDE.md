# DOKUYUCU — Kurulum ve Android APK Paketleme Rehberi

## 1. Yerel Bilgisayarda Çalıştırma (Windows)

DOKUYUCU sıfır bağımlılıklı bir PWA'dır. Klasördeki dahili PowerShell sunucusu ile hemen çalıştırabilirsiniz:

```powershell
powershell -ExecutionPolicy Bypass -File .\server.ps1
```

Ardından tarayıcıda `http://localhost:8080` adresini açın. Chrome veya Edge adres çubuğundaki **"Yükle" (Install)** simgesine tıklayarak masaüstü uygulaması gibi kurabilirsiniz.

*(Alternatif olarak herhangi bir statik sunucu — örn. `npx serve .` veya `python -m http.server 8080` — kullanılabilir.)*

---

## 2. Mobil Cihaza PWA Olarak Kurma (Önerilen)

1. Uygulamayı HTTPS destekli bir statik barındırıcıya (GitHub Pages, Cloudflare Pages, Netlify veya yerel ağda HTTPS sunucu) yükleyin.
2. **Android (Chrome):** Adres çubuğu menüsünden **"Ana ekrana ekle" / "Uygulamayı yükle"** seçeneğini seçin.
3. **iOS (Safari):** Paylaş simgesine dokunun ve **"Ana Ekrana Ekle"** seçeneğini seçin.

---

## 3. Android APK Olarak Paketleme Seçenekleri

Uygulamayı doğrudan `.apk` dosyası olarak dağıtmak veya yüklemek için iki ana yöntem vardır:

### Yöntem A: PWABuilder / Bubblewrap (Trusted Web Activity - TWA) — En Hafif
- **Avantaj:** ~2 MB boyutunda çok hafif APK, otomatik güncelleme (PWA güncellendiğinde APK güncellenir).
- **Adımlar:**
  1. Uygulamayı HTTPS bir URL'de yayınlayın.
  2. [pwabuilder.com](https://www.pwabuilder.com) adresine URL'yi girin veya CLI ile `@bubblewrap/cli` kullanın:
     ```bash
     npm i -g @bubblewrap/cli
     bubblewrap init --manifest https://sizin-alan-adiniz.com/manifest.json
     bubblewrap build
     ```
  3. Çıktı olarak imzalı `app-release-signed.apk` dosyası üretilir.

### Yöntem B: Capacitor (Tam Çevrimdışı Gömülü APK)
- **Avantaj:** İnternet veya harici sunucu olmadan tüm HTML/CSS/JS varlıklarını APK içine gömer.
- **Adımlar:**
  ```bash
  npm init -y
  npm install @capacitor/core @capacitor/cli @capacitor/android
  npx cap init DOKUYUCU com.dokuyucu.app --web-dir .
  npx cap add android
  npx cap copy android
  npx cap open android
  ```
  Android Studio üzerinden **Build > Build Bundle(s) / APK(s) > Build APK(s)** ile çevrimdışı çalışan `.apk` üretilir.
