import type { CapacitorConfig } from '@capacitor/cli';

// App Android: empacota o build do site (dist/) dentro do APK.
// Nada é carregado de um servidor remoto — o código é sempre o que foi assinado no APK.
const config: CapacitorConfig = {
  appId: 'com.rotaanimada.app',
  appName: 'Rota Animada',
  webDir: 'dist',
  // logs do Capacitor no logcat só em builds de debug
  loggingBehavior: 'debug',
  android: {
    // bloqueia http:// dentro do app (tudo é https)
    allowMixedContent: false,
    // inspeção pelo chrome://inspect: desligada (o padrão liga em builds de debug)
    webContentsDebuggingEnabled: false,
  },
  server: {
    androidScheme: 'https',
    // o WebView só navega dentro do próprio app; links externos abrem no navegador do sistema
    allowNavigation: [],
  },
};

export default config;
