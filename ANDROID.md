# App Android (APK)

O app é o próprio site empacotado com [Capacitor](https://capacitorjs.com). Requisitos: Node 22+, JDK 21 e Android SDK
(`ANDROID_HOME`).

## APK de teste (debug)

```bash
npm run android:debug
# saída: android/app/build/outputs/apk/debug/app-debug.apk
```

## APK/AAB de produção (assinado)

1. Crie a chave **uma única vez** e guarde fora do repositório (com backup):
   ```bash
   keytool -genkeypair -v -keystore rota-animada-release.jks -alias rota-animada -keyalg RSA -keysize 4096 -validity 10000
   ```
2. Crie `android/keystore.properties` (já está no `.gitignore`):
   ```properties
   storeFile=C:/caminho/seguro/rota-animada-release.jks
   storePassword=...
   keyAlias=rota-animada
   keyPassword=...
   ```
3. No `.env` defina `VITE_SITE_URL` (endereço do site) — no app os links compartilhados apontam para ele.
4. Gere:
   ```bash
   npm run android:release   # APK em android/app/build/outputs/apk/release/
   npm run android:bundle    # AAB para a Play Store
   ```

Antes de cada versão, aumente `versionCode` e `versionName` em `android/app/build.gradle`.

## Diferenças no app

- **Salvar vídeo/imagem** abre o menu de compartilhar do Android (Galeria, WhatsApp, Drive…).
- **Login**: digite o código de 6 dígitos que chega no e-mail (o link do e-mail abre o site, não o app).
