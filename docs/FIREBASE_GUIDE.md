# DOKUYUCU — Ücretsiz Firebase Kurulum ve Güvenlik Kuralları Rehberi

Bu rehber, DOKUYUCU'yu kendi **ücretsiz Firebase (Spark Planı)** projenize bağlamak için gereken kurulum adımlarını ve güvenlik kurallarını içerir.

---

## 1. Ücretsiz Firebase Projesi Oluşturma
1. [console.firebase.google.com](https://console.firebase.google.com) adresine Google hesabınızla giriş yapın.
2. **"Create a project" (Proje oluştur)** butonuna tıklayın.
3. Proje adını `dokuyucu-aile` (veya istediğiniz bir isim) yapın.
4. Google Analytics isteğe bağlıdır (kapatabilirsiniz), **Create project** ile tamamlayın.
5. Proje açıldığında sol üstteki **⚙️ (Project settings)** → **Your apps** bölümünden **Web (`</>`)** simgesine tıklayın, uygulama adını `DOKUYUCU` yazıp **Register app** deyin.
6. Ekranda çıkan `firebaseConfig` nesnesini (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `appId`) kopyalayıp saklayın.

---

## 2. Firebase Authentication (Aile Fertleri Girişi)
1. Sol menüden **Build → Authentication → Get started** deyin.
2. **Sign-in method** sekmesinden **Email/Password** sağlayıcısını **Enable** yapıp kaydedin.
3. **Users** sekmesinden her aile ferdi için hesap oluşturabilirsiniz (ör. `sinan@...`, `burak@...`).

---

## 3. Cloud Firestore Veritabanı ve Güvenlik Kuralları
1. Sol menüden **Build → Firestore Database → Create database** deyin.
2. Konum olarak Avrupa (`europe-west1` veya `europe-west3`) seçin ve **Production mode** ile başlatın.
3. **Rules** sekmesine geçin ve mevcut kuralları aşağıdaki **kullanıcı bazlı izole** kurallarla değiştirip **Publish** deyin:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Her aile ferdi yalnizca kendi UID'si altindaki verilere erisebilir
    match /users/{userId}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

### Önerilen Veri Yolu Yapısı
- `users/{uid}/tasks/{taskId}`
- `users/{uid}/habits/{habitId}`
- `users/{uid}/notes/{noteId}`
- `users/{uid}/vault_meta/master`
- `users/{uid}/vault_items/{itemId}` *(AES-GCM-256 şifreli)*
- `users/{uid}/transactions/{txId}`
- `users/{uid}/budget_goals/{goalId}`
- `users/{uid}/projects/{projectId}`
- `users/{uid}/settings/{key}`

---

## 4. Firebase Storage (Not Ekleri İçin — İsteğe Bağlı)
Notlardaki görsel ve PDF eklerini bulutta saklamak için:
1. Sol menüden **Build → Storage → Get started** deyin.
2. **Rules** sekmesine şu kuralı yapıştırıp **Publish** deyin (kullanıcı izolasyonu + dosya başına maks. 5 MB):

```javascript
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /users/{userId}/attachments/{allPaths=**} {
      allow read, write: if request.auth != null
                         && request.auth.uid == userId
                         && request.resource.size < 5 * 1024 * 1024;
    }
  }
}
```

---

## 5. Firebase Hosting ile Yayınlama (İsteğe Bağlı)
GitHub Pages yerine Firebase Hosting kullanmak isterseniz (Node.js kurulu bilgisayarda):
```bash
npm install -g firebase-tools
firebase login
firebase init hosting
# Public directory olarak "." (nokta) secin, SPA rewrite sorusuna "No" deyin
firebase deploy
```
Yayın sonrası size `https://dokuyucu-aile.web.app` gibi ücretsiz bir HTTPS PWA adresi verilir.
