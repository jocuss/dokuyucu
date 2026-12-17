# DOKUYUCU — Ücretsiz Supabase (PostgreSQL) Kurulum Rehberi

DOKUYUCU verilerinizi cihazdan bağımsız olarak otomatik biçimde **Supabase PostgreSQL** veritabanında saklamak için şu 4 adımı izleyin:

## 1. Ücretsiz Supabase Projesi Oluşturun
1. [supabase.com](https://supabase.com) üzerinden ücretsiz hesap açın ve **New Project** deyin.
2. Proje adını `dokuyucu` yazın, güçlü bir veritabanı parolası belirleyin, bölgeyi **Frankfurt / Europe** seçip oluşturun.

## 2. SQL Tablosunu ve Güvenlik Kurallarını Oluşturun
1. Sol menüden **SQL Editor** ekranına girin.
2. [SUPABASE_SCHEMA.sql](./SUPABASE_SCHEMA.sql) dosyasının içindeki tüm SQL kodunu kopyalayıp yapıştırın ve **Run** butonuna tıklayın.
3. Bu işlem `dokuyucu_items` tablosunu ve her kullanıcının sadece kendi verisini görebildiği **RLS (Row Level Security)** kurallarını otomatik oluşturur.

## 3. E-Posta Doğrulama Ayarı (İsteğe Bağlı)
* Aile fertlerini (`sinan@...`, `burak@...`) hızlıca kaydetmek için **Authentication → Providers → Email** altında **"Confirm email"** seçeneğini geçici olarak kapatabilir veya **Authentication → Users → Add user** ile doğrudan kullanıcı oluşturabilirsiniz.

## 4. DOKUYUCU'ya Bağlayın
1. Supabase'de **Project Settings → API** ekranından şu iki bilgiyi kopyalayın:
   * **Project URL** (`https://xxxx.supabase.co`)
   * **anon / public key** (`eyJhbGci...`)
2. DOKUYUCU uygulamasında **Yedekleme & Ayarlar → 🗄️ Supabase (Otomatik SQL Bulut)** kartına bu bilgileri yapıştırıp e-posta/şifrenizle giriş yapın.
3. Bundan sonra eklediğiniz veya güncellediğiniz her kayıt **otomatik olarak PostgreSQL veritabanına** kaydedilir; yeni bir telefondan giriş yaptığınızda tüm verileriniz otomatik gelir.
