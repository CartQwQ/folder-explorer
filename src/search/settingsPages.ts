// Windows Settings pages the search window offers (opened with ShellExecute, e.g. "ms-settings:display").
// Names and keywords in all languages match, whatever the UI language; the active one is shown.

import { language } from "../i18n";

/** `uri` "" is Folder Explorer's own Settings window (its language row sits on the first page). */
export type SettingsPage = { en: string; tr: string; zh: string; keywords: string[]; uri: string };

export const pageName = (p: SettingsPage) => {
  const l = language();
  return l === "tr" ? p.tr : l === "zh" ? p.zh : p.en;
};

export const SETTINGS_PAGES: SettingsPage[] = [
  { en: "Language", tr: "Dil", zh: "语言", keywords: ["english", "turkish", "chinese", "ingilizce", "türkçe", "中文", "简体中文"], uri: "" },
  { en: "Bluetooth & devices", tr: "Bluetooth ve cihazlar", zh: "蓝牙和其他设备", keywords: ["devices", "headphones", "pair", "speaker", "cihaz", "kulaklık", "eşleştir", "hoparlör", "设备", "耳机", "配对", "扬声器"], uri: "ms-settings:bluetooth" },
  { en: "Display", tr: "Ekran", zh: "屏幕", keywords: ["resolution", "brightness", "monitor", "scale", "hdr", "refresh rate", "çözünürlük", "parlaklık", "monitör", "ölçek", "yenileme hızı", "显示", "分辨率", "亮度", "显示器", "缩放", "刷新率"], uri: "ms-settings:display" },
  { en: "Sound", tr: "Ses", zh: "声音", keywords: ["speaker", "headphones", "output", "input", "volume", "audio", "hoparlör", "kulaklık", "çıkış", "giriş", "扬声器", "耳机", "输出", "输入", "音量", "音频"], uri: "ms-settings:sound" },
  { en: "Volume mixer", tr: "Ses karıştırıcı", zh: "音量合成器", keywords: ["volume", "mixer", "app volume", "ses düzeyi", "mikser", "uygulama sesi", "音量", "合成器", "应用音量"], uri: "ms-settings:apps-volume" },
  { en: "Wi-Fi", tr: "Wi-Fi", zh: "WLAN", keywords: ["wifi", "wireless", "network", "internet", "kablosuz", "ağ", "无线", "网络"], uri: "ms-settings:network-wifi" },
  { en: "Network & internet", tr: "Ağ ve internet", zh: "网络和 Internet", keywords: ["ethernet", "connection", "ağ", "bağlantı", "以太网", "连接", "网络"], uri: "ms-settings:network-status" },
  { en: "VPN", tr: "VPN", zh: "VPN", keywords: ["virtual private network", "sanal özel ağ", "虚拟专用网络"], uri: "ms-settings:network-vpn" },
  { en: "Proxy", tr: "Ara sunucu (proxy)", zh: "代理", keywords: ["ara sunucu", "代理服务器"], uri: "ms-settings:network-proxy" },
  { en: "Mobile hotspot", tr: "Mobil etkin nokta", zh: "移动热点", keywords: ["hotspot", "tethering", "sharing", "etkin nokta", "paylaşım", "热点", "网络共享"], uri: "ms-settings:network-mobilehotspot" },
  { en: "Airplane mode", tr: "Uçak modu", zh: "飞行模式", keywords: ["airplane", "flight mode", "uçak", "飞行"], uri: "ms-settings:network-airplanemode" },
  { en: "Windows Update", tr: "Windows Update", zh: "Windows 更新", keywords: ["update", "updates", "patch", "güncelleme", "güncelle", "yama", "更新", "补丁"], uri: "ms-settings:windowsupdate" },
  { en: "Installed apps", tr: "Yüklü uygulamalar", zh: "安装的应用", keywords: ["apps", "programs", "uninstall", "installed", "remove", "uygulamalar", "program", "kaldır", "yüklü", "sil", "应用", "程序", "卸载", "已安装"], uri: "ms-settings:appsfeatures" },
  { en: "Default apps", tr: "Varsayılan uygulamalar", zh: "默认应用", keywords: ["default", "browser", "file type", "open with", "varsayılan", "tarayıcı", "dosya türü", "ile aç", "默认", "浏览器", "文件类型", "打开方式"], uri: "ms-settings:defaultapps" },
  { en: "Startup apps", tr: "Başlangıç uygulamaları", zh: "启动", keywords: ["startup", "boot", "başlangıç", "açılışta", "开机启动", "启动应用"], uri: "ms-settings:startupapps" },
  { en: "Storage", tr: "Depolama", zh: "存储", keywords: ["disk", "space", "clean up", "storage sense", "depolama", "alan", "temizle", "depolama algısı", "磁盘", "空间", "清理", "存储感知"], uri: "ms-settings:storagesense" },
  { en: "Notifications", tr: "Bildirimler", zh: "通知", keywords: ["notification", "alerts", "bildirim", "uyarı", "通知", "提醒"], uri: "ms-settings:notifications" },
  { en: "Focus", tr: "Odak ve rahatsız etmeyin", zh: "勿扰模式", keywords: ["do not disturb", "quiet hours", "odak", "rahatsız etmeyin", "sessiz saatler", "专注", "专注时段", "免打扰"], uri: "ms-settings:quiethours" },
  { en: "Power & battery", tr: "Güç ve pil", zh: "电源和电池", keywords: ["power", "battery", "sleep", "energy", "güç", "pil", "uyku", "batarya", "enerji", "电源", "电池", "睡眠", "能耗"], uri: "ms-settings:powersleep" },
  { en: "Battery saver", tr: "Pil tasarrufu", zh: "节能模式", keywords: ["battery", "energy saver", "batarya", "enerji tasarrufu", "电池", "省电", "节能"], uri: "ms-settings:batterysaver" },
  { en: "Mouse", tr: "Fare", zh: "鼠标", keywords: ["cursor", "pointer", "click", "fare", "imleç", "tıklama", "光标", "指针", "点击"], uri: "ms-settings:mousetouchpad" },
  { en: "Touchpad", tr: "Dokunmatik yüzey", zh: "触摸板", keywords: ["gestures", "dokunmatik", "hareketler", "手势", "触控板"], uri: "ms-settings:devices-touchpad" },
  { en: "Typing", tr: "Yazma ve klavye", zh: "输入", keywords: ["keyboard", "autocorrect", "klavye", "yazma", "otomatik düzelt", "键盘", "输入法", "自动更正"], uri: "ms-settings:typing" },
  { en: "Language & region", tr: "Dil ve bölge", zh: "语言和区域", keywords: ["language", "region", "keyboard layout", "dil", "bölge", "klavye düzeni", "türkçe", "语言", "区域", "键盘布局", "中文"], uri: "ms-settings:regionlanguage" },
  { en: "Date & time", tr: "Tarih ve saat", zh: "日期和时间", keywords: ["date", "time", "time zone", "clock", "tarih", "saat", "saat dilimi", "zaman", "日期", "时间", "时区", "时钟"], uri: "ms-settings:dateandtime" },
  { en: "Privacy & security", tr: "Gizlilik ve güvenlik", zh: "隐私和安全性", keywords: ["privacy", "security", "permissions", "gizlilik", "güvenlik", "izinler", "隐私", "安全", "权限"], uri: "ms-settings:privacy" },
  { en: "Windows Security", tr: "Windows Güvenliği", zh: "Windows 安全中心", keywords: ["virus", "defender", "firewall", "antivirus", "virüs", "güvenlik duvarı", "antivirüs", "病毒", "防火墙", "杀毒", "安全"], uri: "ms-settings:windowsdefender" },
  { en: "Camera", tr: "Kamera", zh: "相机", keywords: ["webcam", "摄像头"], uri: "ms-settings:camera" },
  { en: "Microphone", tr: "Mikrofon izinleri", zh: "麦克风", keywords: ["mic", "mikrofon", "话筒", "录音"], uri: "ms-settings:privacy-microphone" },
  { en: "Location", tr: "Konum", zh: "位置", keywords: ["gps", "定位"], uri: "ms-settings:privacy-location" },
  { en: "Personalization", tr: "Kişiselleştirme", zh: "个性化", keywords: ["personalize", "appearance", "theme", "kişiselleştir", "görünüm", "tema", "外观", "主题"], uri: "ms-settings:personalization" },
  { en: "Background", tr: "Arka plan", zh: "背景", keywords: ["wallpaper", "duvar kağıdı", "壁纸"], uri: "ms-settings:personalization-background" },
  { en: "Colors", tr: "Renkler", zh: "颜色", keywords: ["color", "accent color", "dark mode", "light mode", "renk", "vurgu rengi", "koyu mod", "açık mod", "karanlık", "主题色", "深色模式", "浅色模式"], uri: "ms-settings:colors" },
  { en: "Themes", tr: "Temalar", zh: "主题", keywords: ["theme", "cursor", "desktop icons", "tema", "imleç", "masaüstü simgeleri", "光标", "桌面图标"], uri: "ms-settings:themes" },
  { en: "Lock screen", tr: "Kilit ekranı", zh: "锁屏界面", keywords: ["kilit ekranı", "锁屏"], uri: "ms-settings:lockscreen" },
  { en: "Start", tr: "Başlat", zh: "开始", keywords: ["start menu", "başlat", "start menüsü", "开始菜单"], uri: "ms-settings:personalization-start" },
  { en: "Taskbar", tr: "Görev çubuğu", zh: "任务栏", keywords: ["görev çubuğu"], uri: "ms-settings:taskbar" },
  { en: "Fonts", tr: "Yazı tipleri", zh: "字体", keywords: ["font", "yazı tipi"], uri: "ms-settings:fonts" },
  { en: "Graphics", tr: "Grafik ayarları", zh: "显示卡", keywords: ["gpu", "graphics card", "performance", "grafik", "ekran kartı", "performans", "显卡", "图形", "性能"], uri: "ms-settings:display-advancedgraphics" },
  { en: "Night light", tr: "Gece ışığı", zh: "夜间模式", keywords: ["blue light", "gece ışığı", "mavi ışık", "护眼", "蓝光"], uri: "ms-settings:nightlight" },
  { en: "Multitasking", tr: "Çoklu görev", zh: "多任务处理", keywords: ["snap", "virtual desktop", "çoklu görev", "pencere yasla", "sanal masaüstü", "贴靠", "虚拟桌面"], uri: "ms-settings:multitasking" },
  { en: "Clipboard", tr: "Pano", zh: "剪贴板", keywords: ["copy", "history", "pano", "kopyala", "geçmiş", "复制", "历史记录"], uri: "ms-settings:clipboard" },
  { en: "Printers & scanners", tr: "Yazıcılar ve tarayıcılar", zh: "打印机和扫描仪", keywords: ["printer", "scanner", "yazıcı", "tarayıcı", "打印机", "扫描仪"], uri: "ms-settings:printers" },
  { en: "Your info", tr: "Hesap bilgileriniz", zh: "你的信息", keywords: ["account", "accounts", "profile", "microsoft account", "hesap", "hesaplar", "profil", "microsoft hesabı", "账户", "微软账户", "个人资料"], uri: "ms-settings:yourinfo" },
  { en: "Sign-in options", tr: "Oturum açma seçenekleri", zh: "登录选项", keywords: ["sign in", "password", "pin", "windows hello", "oturum açma", "parola", "şifre", "登录", "密码"], uri: "ms-settings:signinoptions" },
  { en: "Windows Backup", tr: "Windows yedekleme", zh: "Windows 备份", keywords: ["backup", "onedrive", "yedekleme", "yedek", "备份"], uri: "ms-settings:backup" },
  { en: "Game Mode", tr: "Oyun modu", zh: "游戏模式", keywords: ["game mode", "gaming", "oyun modu", "oyun", "游戏"], uri: "ms-settings:gaming-gamemode" },
  { en: "Xbox Game Bar", tr: "Xbox Game Bar", zh: "Game Bar", keywords: ["xbox", "game bar", "recording", "capture", "oyun çubuğu", "kayıt", "录屏", "录制", "游戏栏"], uri: "ms-settings:gaming-gamebar" },
  { en: "Accessibility", tr: "Erişilebilirlik", zh: "辅助功能", keywords: ["text size", "magnifier", "narrator", "screen reader", "erişilebilirlik", "metin boyutu", "büyüteç", "ekran okuyucu", "文本大小", "放大镜", "讲述人", "无障碍"], uri: "ms-settings:easeofaccess" },
  { en: "Remote Desktop", tr: "Uzak Masaüstü", zh: "远程桌面", keywords: ["remote desktop", "rdp", "uzak masaüstü", "远程"], uri: "ms-settings:remotedesktop" },
  { en: "Recovery", tr: "Kurtarma", zh: "恢复", keywords: ["reset", "restore", "kurtarma", "sıfırla", "geri yükle", "重置", "还原"], uri: "ms-settings:recovery" },
  { en: "Activation", tr: "Etkinleştirme", zh: "激活", keywords: ["license", "product key", "etkinleştirme", "lisans", "ürün anahtarı", "许可证", "产品密钥"], uri: "ms-settings:activation" },
  { en: "Troubleshoot", tr: "Sorun giderme", zh: "疑难解答", keywords: ["fix", "repair", "sorun giderme", "onar", "修复", "故障排除"], uri: "ms-settings:troubleshoot" },
  { en: "For developers", tr: "Geliştiriciler için", zh: "开发者选项", keywords: ["developer", "sudo", "geliştirici", "开发者"], uri: "ms-settings:developers" },
  { en: "About", tr: "Sistem hakkında", zh: "系统信息", keywords: ["system", "pc name", "specs", "version", "ram", "processor", "cpu", "hakkında", "sistem", "bilgisayar adı", "özellikler", "sürüm", "işlemci", "关于", "系统", "电脑名称", "规格", "版本", "内存", "处理器"], uri: "ms-settings:about" },
];
