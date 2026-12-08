package com.qingcheng.physics;

import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.ContentValues;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.net.Uri;
import android.provider.MediaStore;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.util.Base64;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.Locale;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity implements SensorEventListener {
    private WebView web;
    private final Handler main = new Handler(Looper.getMainLooper());
    private ValueCallback<Uri[]> filePathCallback;
    private static final int REQ_FILE = 1001;
    private static final int REQ_NOTIF = 1002;
    private static final int REQ_AUDIO = 1003;
    private static final int REQ_VOICE = 1004;
    private static final int REQ_CAMERA_PERM = 2002;
    private Uri pendingCameraUri = null;
    private ValueCallback<Uri[]> pendingCamCb = null;
    private WebChromeClient.FileChooserParams pendingCamParams = null;
    private static final int MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 响应上限，避免大包打爆内存
    private static final int MAX_FILE_BYTES = 40 * 1024 * 1024;     // 完整备份上限，避免异常大包打爆内存
    private ExecutorService aiPool;
    private volatile boolean destroyed = false;
    private String pendingTab = null;
    private String pendingQid = null;

    // 传感器（加速度 / 线性加速度 / 陀螺仪）
    private SensorManager sensorMgr;
    private boolean sensorActive = false;
    private String sensorMode = "both";
    private long sensorRateMs = 35L;
    private long lastSensorEmit = 0L;
    private float lastAx = 0f, lastAy = 0f, lastAz = 9.8f;
    private float lastGx = 0f, lastGy = 0f, lastGz = 0f;
    private float lastLinZ = 0f;
    private boolean hasLinearAccel = false;

    // 麦克风声学实时频谱监测
    private volatile boolean audioRunning = false;
    private Thread audioThread = null;
    private AudioRecord audioRec = null;

    // TTS 语音播报 & 语音识别目标
    private TextToSpeech tts = null;
    private volatile boolean ttsReady = false;
    private String pendingTtsText = null;
    private float pendingTtsRate = 1.0f;
    private String voiceTargetKey = "";

    /** 原生桥：AI 网络请求、退出、文件保存、剪贴板、传感器、声学监测、语音与小部件。 */
    public class AiBridge {
        /** 用系统 JSON 编码器，避免手写转义漏掉控制字符 / U+2028 等导致 JS 注入 */
        private String jsonStr(String s){ return JSONObject.quote(s == null ? "" : s); }

        private boolean allowedUrl(String url){
            try{
                String p = new URL(url).getProtocol().toLowerCase();
                return p.equals("https"); // 与 Manifest 的默认禁明文策略一致，拒绝 http/file/content/javascript
            }catch(Exception e){ return false; }
        }

        private String err(String msg){
            try{ return new JSONObject().put("__error", msg == null ? "请求失败" : msg).toString(); }
            catch(Exception e){ return "{\"__error\":\"请求失败\"}"; }
        }

        private String doRequest(String url,String key,String model,String body,int timeoutMs){
            if(!allowedUrl(url)) return err("API 地址不合法（仅支持 http/https）");
            HttpURLConnection conn=null;
            try{
                conn=(HttpURLConnection)new URL(url).openConnection();
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(Math.max(3000,timeoutMs));
                conn.setReadTimeout(Math.max(3000,timeoutMs));
                conn.setDoOutput(true);
                conn.setInstanceFollowRedirects(false); // 不跟随重定向，避免 https 被降级到 http 或跨域泄露 Key
                conn.setRequestProperty("Content-Type","application/json; charset=utf-8");
                conn.setRequestProperty("Authorization","Bearer "+(key==null?"":key));
                conn.setRequestProperty("Accept","application/json");
                byte[] out=(body==null?"{}":body).getBytes(StandardCharsets.UTF_8);
                conn.setFixedLengthStreamingMode(out.length);
                OutputStream os=conn.getOutputStream(); os.write(out); os.flush(); os.close();
                int code=conn.getResponseCode();
                if(code>=300&&code<400) return err("API 返回重定向（HTTP "+code+"），请配置最终 HTTPS 接口地址");
                InputStream is=code>=400?conn.getErrorStream():conn.getInputStream();
                if(is==null) return err("HTTP "+code);
                ByteArrayOutputStream bo=new ByteArrayOutputStream();
                byte[] buf=new byte[8192]; int n,total=0;
                while((n=is.read(buf))!=-1){
                    total+=n;
                    if(total>MAX_RESPONSE_BYTES) return err("AI 响应过大（超过 2MB），请调小 max_tokens");
                    bo.write(buf,0,n);
                }
                is.close();
                String raw=new String(bo.toByteArray(),StandardCharsets.UTF_8);
                if(code>=400){
                    String msg=raw.length()>300?raw.substring(0,300):raw;
                    return err("HTTP "+code+"："+msg);
                }
                try{ return new JSONObject().put("__ok",true).put("__text",raw).toString(); }
                catch(Exception e){ return err("结果封装失败"); }
            }catch(Exception e){
                String m=e.getMessage()==null?"网络错误":e.getMessage();
                if(m.length()>200) m=m.substring(0,200);
                return err(m);
            }finally{ if(conn!=null) conn.disconnect(); }
        }

        @JavascriptInterface
        public void requestAsync(String url,String key,String model,String body,int timeoutMs,String cbId){
            if(cbId==null || !cbId.matches("\\d{1,12}")) return;
            if(aiPool==null || aiPool.isShutdown() || destroyed) return;
            final String fUrl=url,fKey=key,fBody=body,fCb=cbId; final int fTimeout=timeoutMs;
            aiPool.execute(() -> {
                final String result=doRequest(fUrl,fKey,model,fBody,fTimeout);
                if(destroyed) return;
                main.post(() -> {
                    if(destroyed || web==null) return;
                    web.evaluateJavascript(
                        "if(window.__aiCallback)window.__aiCallback("+jsonStr(fCb)+","+jsonStr(result)+");",null);
                });
            });
        }

        /** 页面内退出按钮 */
        @JavascriptInterface
        public void exitApp(){ main.post(() -> MainActivity.this.finish()); }

        /** 导出备份：file:// 页面无法触发 blob: 下载，改由原生写入应用文档目录 */
        @JavascriptInterface
        public void saveFile(String name,String content,String cbId){
            if(cbId==null || !cbId.matches("\\d{1,12}")) return;
            final String fName=name,fCb=cbId;
            final String text=content==null?"":content;
            if(text.getBytes(StandardCharsets.UTF_8).length>MAX_FILE_BYTES){
                main.post(()->web.evaluateJavascript("if(window.__nativeFileCallback)window.__nativeFileCallback("+jsonStr(fCb)+",false,"+jsonStr("备份超过 40MB 上限")+");",null));
                return;
            }
            if(aiPool==null || aiPool.isShutdown() || destroyed){
                main.post(()->web.evaluateJavascript("if(window.__nativeFileCallback)window.__nativeFileCallback("+jsonStr(fCb)+",false,"+jsonStr("页面已关闭")+");",null));
                return;
            }
            aiPool.execute(()->{
                String path=""; String error="";
                try{
                    File dir=getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS);
                    if(dir==null) dir=getFilesDir();
                    if(!dir.exists() && !dir.mkdirs()) throw new Exception("无法创建目录");
                    String safe=(fName==null||fName.length()==0)?"backup.json":fName.replaceAll("[^A-Za-z0-9_.\\-\\u4e00-\\u9fa5]","_");
                    File f=new File(dir,safe);
                    if(f.exists()) f=new File(dir,safe.replaceFirst("\\.json$","")+"_"+System.currentTimeMillis()+".json");
                    File tmp=new File(dir,f.getName()+".tmp");
                    FileOutputStream fo=new FileOutputStream(tmp);
                    fo.write(text.getBytes(StandardCharsets.UTF_8)); fo.flush(); fo.close();
                    if(!tmp.renameTo(f)) throw new Exception("无法完成文件写入");
                    path=f.getAbsolutePath();
                }catch(Exception e){ error=e.getMessage()==null?"保存失败":e.getMessage(); }
                final String outPath=path,outErr=error;
                main.post(()->{
                    if(destroyed||web==null) return;
                    web.evaluateJavascript("if(window.__nativeFileCallback)window.__nativeFileCallback("+jsonStr(fCb)+","+(outErr.isEmpty()?"true":"false")+","+jsonStr(outErr.isEmpty()?outPath:outErr)+");",null);
                    if(outErr.isEmpty()) Toast.makeText(MainActivity.this,"备份已保存："+outPath,Toast.LENGTH_LONG).show();
                    else Toast.makeText(MainActivity.this,"保存失败："+outErr,Toast.LENGTH_LONG).show();
                });
            });
        }

        /** 备份码复制：file:// 非安全上下文，navigator.clipboard 不可用 */
        @JavascriptInterface
        public void copyText(String text){
            main.post(() -> {
                try{
                    ClipboardManager cm=(ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
                    cm.setPrimaryClip(ClipData.newPlainText("物理工作台备份",text==null?"":text));
                    Toast.makeText(MainActivity.this,"已复制到剪贴板",Toast.LENGTH_SHORT).show();
                }catch(Exception e){
                    Toast.makeText(MainActivity.this,"复制失败",Toast.LENGTH_SHORT).show();
                }
            });
        }

        /** 自动备份：写入 Documents/auto-backup，只保留最近 4 份 */
        @JavascriptInterface
        public void autoBackup(String name, String content, String cbId){
            if(cbId==null || !cbId.matches("\\d{1,12}")) return;
            final String fName=name,fCb=cbId,text=content==null?"":content;
            if(text.getBytes(StandardCharsets.UTF_8).length>MAX_FILE_BYTES){
                main.post(()->{ if(web!=null) web.evaluateJavascript("if(window.__nativeFileCallback)window.__nativeFileCallback("+jsonStr(fCb)+",false,"+jsonStr("备份超过 40MB 上限")+");",null); });
                return;
            }
            if(aiPool==null || aiPool.isShutdown() || destroyed) return;
            aiPool.execute(()->{
                String path="", error="";
                try{
                    File base=getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS);
                    if(base==null) base=getFilesDir();
                    File dir=new File(base,"auto-backup");
                    if(!dir.exists() && !dir.mkdirs()) throw new Exception("无法创建备份目录");
                    String safe=(fName==null||fName.length()==0)?"auto.json":fName.replaceAll("[^A-Za-z0-9_.\\-\\u4e00-\\u9fa5]","_");
                    File f=new File(dir,safe);
                    File tmp=new File(dir,safe+".tmp");
                    FileOutputStream fo=new FileOutputStream(tmp);
                    fo.write(text.getBytes(StandardCharsets.UTF_8)); fo.flush(); fo.close();
                    if(!tmp.renameTo(f)) throw new Exception("无法写入备份文件");
                    File[] all=dir.listFiles((d,n)->n!=null&&n.endsWith(".json"));
                    if(all!=null && all.length>4){
                        java.util.Arrays.sort(all,(a,b)->Long.compare(b.lastModified(),a.lastModified()));
                        for(int i=4;i<all.length;i++){ try{ all[i].delete(); }catch(Exception ignored){} }
                    }
                    File[] tmps=dir.listFiles((d,n)->n!=null&&n.endsWith(".tmp"));
                    if(tmps!=null) for(File t:tmps){ if(System.currentTimeMillis()-t.lastModified()>86400000) try{ t.delete(); }catch(Exception ignored){} }
                    path=f.getAbsolutePath();
                }catch(Exception e){ error=e.getMessage()==null?"自动备份失败":e.getMessage(); }
                final String outPath=path,outErr=error;
                main.post(()->{
                    if(destroyed||web==null) return;
                    web.evaluateJavascript("if(window.__nativeFileCallback)window.__nativeFileCallback("+jsonStr(fCb)+","+(outErr.isEmpty()?"true":"false")+","+jsonStr(outErr.isEmpty()?outPath:outErr)+");",null);
                });
            });
        }

        /** 周报图片：canvas 导出 base64 PNG，由原生写入相册目录 */
        @JavascriptInterface
        public void saveImage(String name, String base64, String cbId){
            if(cbId==null || !cbId.matches("\\d{1,12}")) return;
            final String fName=name,fCb=cbId,raw=base64==null?"":base64;
            if(aiPool==null || aiPool.isShutdown() || destroyed) return;
            aiPool.execute(()->{
                String path="", error="";
                try{
                    String b64=raw;
                    int comma=b64.indexOf(',');
                    if(comma>=0) b64=b64.substring(comma+1);
                    byte[] data=Base64.decode(b64,Base64.DEFAULT);
                    if(data.length>MAX_FILE_BYTES) throw new Exception("图片过大");
                    File dir=getExternalFilesDir(Environment.DIRECTORY_PICTURES);
                    if(dir==null) dir=getFilesDir();
                    if(!dir.exists() && !dir.mkdirs()) throw new Exception("无法创建图片目录");
                    String safe=(fName==null||fName.length()==0)?"report.png":fName.replaceAll("[^A-Za-z0-9_.\\-\\u4e00-\\u9fa5]","_");
                    if(Build.VERSION.SDK_INT>=29){
                        ContentValues cv=new ContentValues();
                        cv.put(MediaStore.Images.Media.DISPLAY_NAME,safe);
                        cv.put(MediaStore.Images.Media.MIME_TYPE,"image/png");
                        cv.put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/物理工作台");
                        Uri uri=getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,cv);
                        if(uri==null) throw new Exception("无法创建相册条目");
                        OutputStream os=getContentResolver().openOutputStream(uri);
                        if(os==null) throw new Exception("无法写入相册");
                        os.write(data); os.flush(); os.close();
                        path="Pictures/物理工作台/"+safe;
                    }else{
                        File f=new File(dir,safe);
                        FileOutputStream fo=new FileOutputStream(f);
                        fo.write(data); fo.flush(); fo.close();
                        path=f.getAbsolutePath();
                        try{ android.media.MediaScannerConnection.scanFile(MainActivity.this,new String[]{path},null,null); }catch(Exception ignored){}
                    }
                }catch(Exception e){ error=e.getMessage()==null?"保存图片失败":e.getMessage(); }
                final String outPath=path,outErr=error;
                main.post(()->{
                    if(destroyed||web==null) return;
                    web.evaluateJavascript("if(window.__nativeFileCallback)window.__nativeFileCallback("+jsonStr(fCb)+","+(outErr.isEmpty()?"true":"false")+","+jsonStr(outErr.isEmpty()?outPath:outErr)+");",null);
                    Toast.makeText(MainActivity.this,outErr.isEmpty()?"图片已保存":"保存失败："+outErr,Toast.LENGTH_SHORT).show();
                });
            });
        }

        /** 设备信息：用于国产 ROM 的后台限制提示 */
        @JavascriptInterface
        public String deviceInfo(){
            try{
                JSONObject o=new JSONObject();
                o.put("brand",Build.BRAND==null?"":Build.BRAND.toLowerCase());
                o.put("manufacturer",Build.MANUFACTURER==null?"":Build.MANUFACTURER.toLowerCase());
                o.put("model",Build.MODEL==null?"":Build.MODEL);
                o.put("sdk",Build.VERSION.SDK_INT);
                String vn="";
                try{ vn=getPackageManager().getPackageInfo(getPackageName(),0).versionName; }catch(Exception ignored){}
                o.put("appVersion",vn==null?"":vn);
                return o.toString();
            }catch(Exception e){ return "{}"; }
        }

        /** 通知设置页：权限被拒后给用户一个直达入口 */
        @JavascriptInterface
        public boolean openNotificationSettings(){
            try{
                Intent i;
                if(Build.VERSION.SDK_INT>=26){
                    i=new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                    i.putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName());
                }else{
                    i=new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    i.setData(Uri.parse("package:"+getPackageName()));
                }
                startActivity(i);
                return true;
            }catch(Exception e){ return false; }
        }

        /** 跳到系统的自启动 / 电池优化设置 */
        @JavascriptInterface
        public boolean openBatterySettings(){
            try{
                if(Build.VERSION.SDK_INT>=23){
                    try{
                        Intent i=new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                        i.setData(Uri.parse("package:"+getPackageName()));
                        startActivity(i); return true;
                    }catch(Exception ignored){}
                }
                String bm=(Build.MANUFACTURER==null?"":Build.MANUFACTURER.toLowerCase());
                String[][] list;
                if(bm.contains("xiaomi")||bm.contains("redmi")) list=new String[][]{{"com.miui.securitycenter","com.miui.permcenter.autostart.AutoStartManagementActivity"}};
                else if(bm.contains("huawei")) list=new String[][]{{"com.huawei.systemmanager","com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"}};
                else if(bm.contains("honor")) list=new String[][]{{"com.hihonor.systemmanager","com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},{"com.huawei.systemmanager","com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"}};
                else if(bm.contains("oppo")||bm.contains("realme")) list=new String[][]{{"com.coloros.safecenter","com.coloros.safecenter.permission.startup.StartupAppListActivity"},{"com.oppo.safe","com.oppo.safe.permission.startup.StartupAppListActivity"}};
                else if(bm.contains("vivo")||bm.contains("iqoo")) list=new String[][]{{"com.vivo.permissionmanager","com.vivo.permissionmanager.activity.BgStartUpManagerActivity"},{"com.iqoo.secure","com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"}};
                else if(bm.contains("meizu")) list=new String[][]{{"com.meizu.safe","com.meizu.safe.permission.SmartBGActivity"}};
                else list=new String[0][];
                for(String[] x:list){
                    try{
                        Intent i=new Intent();
                        i.setComponent(new ComponentName(x[0],x[1]));
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(i); return true;
                    }catch(Exception ignored){}
                }
                Intent i=new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                i.setData(Uri.parse("package:"+getPackageName()));
                startActivity(i); return true;
            }catch(Exception e){ return false; }
        }

        /** API Key 加密：Android Keystore AES/GCM，页面只保存密文 */
        @JavascriptInterface
        public String encryptSecret(String plain){
            try{
                if(Build.VERSION.SDK_INT<23) return plain==null?"":plain;
                Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
                c.init(Cipher.ENCRYPT_MODE,secretKey());
                byte[] iv=c.getIV(), ct=c.doFinal((plain==null?"":plain).getBytes(StandardCharsets.UTF_8));
                return "v1:"+Base64.encodeToString(iv,Base64.NO_WRAP)+":"+Base64.encodeToString(ct,Base64.NO_WRAP);
            }catch(Exception e){ return plain==null?"":plain; }
        }

        @JavascriptInterface
        public String decryptSecret(String enc){
            try{
                if(enc==null || !enc.startsWith("v1:")) return enc==null?"":enc;
                String[] p=enc.split(":");
                if(p.length!=3) return "";
                Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
                c.init(Cipher.DECRYPT_MODE,secretKey(),new GCMParameterSpec(128,Base64.decode(p[1],Base64.NO_WRAP)));
                return new String(c.doFinal(Base64.decode(p[2],Base64.NO_WRAP)),StandardCharsets.UTF_8);
            }catch(Exception e){ return ""; }
        }

        private SecretKey secretKey() throws Exception{
            KeyStore ks=KeyStore.getInstance("AndroidKeyStore");
            ks.load(null);
            if(!ks.containsAlias("phys_ai_key")){
                KeyGenerator kg=KeyGenerator.getInstance("AES","AndroidKeyStore");
                kg.init(new android.security.keystore.KeyGenParameterSpec.Builder("phys_ai_key",
                        android.security.keystore.KeyProperties.PURPOSE_ENCRYPT|android.security.keystore.KeyProperties.PURPOSE_DECRYPT)
                        .setBlockModes(android.security.keystore.KeyProperties.BLOCK_MODE_GCM)
                        .setEncryptionPaddings(android.security.keystore.KeyProperties.ENCRYPTION_PADDING_NONE)
                        .build());
                kg.generateKey();
            }
            return (SecretKey)ks.getKey("phys_ai_key",null);
        }

        /** 正文字号：90–130 对应 textZoom 90–130，只影响文字大小 */
        @JavascriptInterface
        public boolean setTextZoom(int percent){
            final int p=Math.max(80,Math.min(160,percent));
            try{ getSharedPreferences("phys_prefs",MODE_PRIVATE).edit().putInt("textZoom",p).apply(); }catch(Exception ignored){}
            main.post(() -> {
                try{ if(web!=null) web.getSettings().setTextZoom(p); }catch(Exception ignored){}
            });
            return true;
        }

        /** 把到期错题数写给通知与桌面小部件 */
        @JavascriptInterface
        public void setReminderMeta(int due){
            try{
                getSharedPreferences("phys_prefs",MODE_PRIVATE).edit()
                    .putInt("dueCount",Math.max(0,Math.min(9999,due))).apply();
                PhysWidgetProvider.updateAll(MainActivity.this);
            }catch(Exception ignored){}
        }

        /** 同步学习进度给桌面小部件与通知 */
        @JavascriptInterface
        public void setStudyMeta(int due, int todayCount, int dailyGoal, int streak){
            try{
                getSharedPreferences("phys_prefs",MODE_PRIVATE).edit()
                    .putInt("dueCount",Math.max(0,Math.min(9999,due)))
                    .putInt("todayCount",Math.max(0,Math.min(9999,todayCount)))
                    .putInt("dailyGoal",Math.max(1,Math.min(500,dailyGoal)))
                    .putInt("streak",Math.max(0,Math.min(9999,streak)))
                    .apply();
                PhysWidgetProvider.updateAll(MainActivity.this);
            }catch(Exception ignored){}
        }

        /** 把 1 道到期错题写入 SharedPreferences，供每日提醒在通知栏直接展示并作答 */
        @JavascriptInterface
        public void setReminderQuestion(String json){
            try{
                getSharedPreferences("phys_prefs",MODE_PRIVATE).edit()
                    .putString("dueQuestionJson",json==null?"":json).apply();
            }catch(Exception ignored){}
        }

        /** 读取并清空用户在通知栏直接答过的题，同步进网页版学习记录 */
        @JavascriptInterface
        public String consumeQuickAnswers(){
            try{
                SharedPreferences sp=getSharedPreferences("phys_prefs",MODE_PRIVATE);
                String s=sp.getString("quickAnswersJson","[]");
                if(s!=null && !s.equals("[]")) sp.edit().putString("quickAnswersJson","[]").apply();
                return s==null?"[]":s;
            }catch(Exception e){ return "[]"; }
        }

        /** 每日复习提醒 */
        @JavascriptInterface
        public boolean setDailyReminder(int hour, int minute, boolean on){
            try{
                ReminderReceiver.schedule(MainActivity.this, hour, minute, on);
            }catch(Exception e){ return false; }
            if(on && Build.VERSION.SDK_INT >= 33){
                if(checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED){
                    main.post(() -> {
                        try{ requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, REQ_NOTIF); }catch(Exception ignored){}
                    });
                    return false;
                }
            }
            return true;
        }

        /** 供页面启动时同步通知设置 */
        @JavascriptInterface
        public String reminderStatus(){
            try{
                SharedPreferences sp = getSharedPreferences("phys_prefs", MODE_PRIVATE);
                boolean perm = Build.VERSION.SDK_INT < 33
                        || checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED;
                JSONObject o = new JSONObject();
                o.put("on", sp.getBoolean("reminderOn", false));
                o.put("hour", sp.getInt("reminderHour", 20));
                o.put("minute", sp.getInt("reminderMinute", 0));
                o.put("permission", perm);
                return o.toString();
            }catch(Exception e){ return "{}"; }
        }

        /** 查询设备物理传感器、麦克风、TTS 与语音输入能力 */
        @JavascriptInterface
        public String sensorCaps(){
            try{
                SensorManager sm=(SensorManager)getSystemService(SENSOR_SERVICE);
                PackageManager pm=getPackageManager();
                boolean accel=sm!=null && sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)!=null;
                boolean linear=sm!=null && sm.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION)!=null;
                boolean gyro=sm!=null && sm.getDefaultSensor(Sensor.TYPE_GYROSCOPE)!=null;
                boolean mic=pm!=null && pm.hasSystemFeature(PackageManager.FEATURE_MICROPHONE);
                boolean stt=false;
                try{
                    Intent vi=new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                    stt=pm!=null && vi.resolveActivity(pm)!=null;
                }catch(Exception ignored){}
                JSONObject o=new JSONObject();
                o.put("accel",accel); o.put("linear",linear); o.put("gyro",gyro);
                o.put("mic",mic); o.put("tts",true); o.put("stt",stt);
                return o.toString();
            }catch(Exception e){ return "{}"; }
        }

        /** 开启原生物理传感器流（加速度计 / 线性加速度 / 陀螺仪） */
        @JavascriptInterface
        public boolean startSensor(String mode, int rateMs){
            try{
                sensorMode=(mode==null||mode.isEmpty())?"both":mode;
                sensorRateMs=Math.max(20,Math.min(200,rateMs));
                main.post(() -> registerSensors());
                return true;
            }catch(Exception e){ return false; }
        }

        @JavascriptInterface
        public void stopSensor(){
            main.post(() -> unregisterSensors());
        }

        /** 开启原生麦克风实时声学 FFT 监测 */
        @JavascriptInterface
        public boolean startAudioMonitor(){
            if(Build.VERSION.SDK_INT>=23 && checkSelfPermission("android.permission.RECORD_AUDIO")!=PackageManager.PERMISSION_GRANTED){
                main.post(() -> {
                    try{ requestPermissions(new String[]{"android.permission.RECORD_AUDIO"}, REQ_AUDIO); }catch(Exception ignored){}
                });
                return false;
            }
            startNativeAudioThread();
            return true;
        }

        @JavascriptInterface
        public void stopAudioMonitor(){
            stopNativeAudioThread();
        }

        /** 原生 TTS 语音播报（「听物理」） */
        @JavascriptInterface
        public boolean speakText(String text, float rate){
            final String t=text==null?"":text.trim();
            if(t.isEmpty()) return false;
            final float r=Math.max(0.6f,Math.min(1.8f,rate));
            main.post(() -> speakInternal(t,r));
            return true;
        }

        @JavascriptInterface
        public void stopSpeak(){
            main.post(() -> {
                pendingTtsText=null;
                try{ if(tts!=null) tts.stop(); }catch(Exception ignored){}
            });
        }

        /** 调起系统语音识别，把口述文字回填给网页（费曼反讲 / 解答框） */
        @JavascriptInterface
        public boolean startVoiceInput(String targetKey){
            voiceTargetKey=targetKey==null?"":targetKey;
            try{
                Intent i=new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE,"zh-CN");
                i.putExtra(RecognizerIntent.EXTRA_PROMPT,"请清晰说出物理思路或讲解内容…");
                main.post(() -> {
                    try{ startActivityForResult(i,REQ_VOICE); }
                    catch(Exception e){ Toast.makeText(MainActivity.this,"本机未安装语音输入服务，可直接打字",Toast.LENGTH_SHORT).show(); }
                });
                return true;
            }catch(Exception e){ return false; }
        }

        @JavascriptInterface
        public String info(){ return "native bridge ok"; }
    }

    private void registerSensors(){
        try{
            if(sensorMgr==null) sensorMgr=(SensorManager)getSystemService(SENSOR_SERVICE);
            if(sensorMgr==null) return;
            sensorMgr.unregisterListener(this);
            sensorActive=true;
            lastSensorEmit=0L;
            int delay=SensorManager.SENSOR_DELAY_GAME;
            if("accel".equals(sensorMode) || "both".equals(sensorMode)){
                Sensor acc=sensorMgr.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
                if(acc!=null) sensorMgr.registerListener(this,acc,delay);
                Sensor lin=sensorMgr.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION);
                hasLinearAccel=(lin!=null);
                if(lin!=null) sensorMgr.registerListener(this,lin,delay);
            }
            if("gyro".equals(sensorMode) || "both".equals(sensorMode)){
                Sensor gyr=sensorMgr.getDefaultSensor(Sensor.TYPE_GYROSCOPE);
                if(gyr!=null) sensorMgr.registerListener(this,gyr,delay);
            }
        }catch(Exception ignored){}
    }

    private void unregisterSensors(){
        sensorActive=false;
        try{ if(sensorMgr!=null) sensorMgr.unregisterListener(this); }catch(Exception ignored){}
    }

    @Override
    public void onSensorChanged(SensorEvent ev){
        if(!sensorActive || destroyed || web==null || ev==null || ev.sensor==null) return;
        int type=ev.sensor.getType();
        if(type==Sensor.TYPE_ACCELEROMETER){
            lastAx=ev.values[0]; lastAy=ev.values[1]; lastAz=ev.values[2];
        }else if(type==Sensor.TYPE_LINEAR_ACCELERATION){
            lastLinZ=ev.values[2];
        }else if(type==Sensor.TYPE_GYROSCOPE){
            lastGx=ev.values[0]; lastGy=ev.values[1]; lastGz=ev.values[2];
        }
        long now=System.currentTimeMillis();
        if(now-lastSensorEmit<sensorRateMs) return;
        lastSensorEmit=now;
        final float linZ=hasLinearAccel?lastLinZ:(lastAz-9.8f);
        final String js=String.format(Locale.US,
            "if(window.__sensorSample)window.__sensorSample(%d,%.4f,%.4f,%.4f,%.4f,%.4f,%.4f,%.4f);",
            now,lastAx,lastAy,lastAz,lastGx,lastGy,lastGz,linZ);
        main.post(() -> {
            if(!destroyed && web!=null) web.evaluateJavascript(js,null);
        });
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy){}

    private void startNativeAudioThread(){
        stopNativeAudioThread();
        audioRunning=true;
        audioThread=new Thread(() -> {
            final int sr=16000;
            final int n=2048;
            try{
                int minBuf=AudioRecord.getMinBufferSize(sr,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT);
                int bufSize=Math.max(n*2,minBuf*2);
                audioRec=new AudioRecord(MediaRecorder.AudioSource.MIC,sr,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT,bufSize);
                if(audioRec.getState()!=AudioRecord.STATE_INITIALIZED){
                    stopNativeAudioThread(); return;
                }
                audioRec.startRecording();
                short[] pcm=new short[n];
                double[] re=new double[n];
                double[] im=new double[n];
                while(audioRunning && !destroyed){
                    int read=0;
                    while(read<n && audioRunning && !destroyed){
                        int r=audioRec.read(pcm,read,n-read);
                        if(r<=0) break;
                        read+=r;
                    }
                    if(read<n || !audioRunning || destroyed) break;
                    double sumSq=0.0;
                    for(int i=0;i<n;i++){
                        double v=pcm[i]/32768.0;
                        sumSq+=v*v;
                        double w=0.5*(1.0-Math.cos(2.0*Math.PI*i/(n-1)));
                        re[i]=v*w; im[i]=0.0;
                    }
                    double rms=Math.sqrt(sumSq/n);
                    double db=rms>1e-7?(20.0*Math.log10(rms)):-90.0;
                    fftRadix2(re,im);

                    // 寻峰（60 Hz ~ 4000 Hz）
                    int minBin=(int)Math.ceil(60.0*n/sr);
                    int maxBin=Math.min(n/2-2,(int)Math.floor(4000.0*n/sr));
                    int bestBin=minBin; double bestMag=0.0;
                    double[] mag=new double[n/2];
                    for(int k=1;k<n/2;k++){
                        double m=Math.sqrt(re[k]*re[k]+im[k]*im[k]);
                        mag[k]=m;
                        if(k>=minBin && k<=maxBin && m>bestMag){ bestMag=m; bestBin=k; }
                    }
                    double peakHz=0.0;
                    if(bestMag>0.6 && bestBin>1 && bestBin<n/2-1){
                        double m0=mag[bestBin-1], m1=mag[bestBin], m2=mag[bestBin+1];
                        double denom=(m0-2.0*m1+m2);
                        double delta=Math.abs(denom)>1e-9?0.5*(m0-m2)/denom:0.0;
                        peakHz=(bestBin+Math.max(-0.5,Math.min(0.5,delta)))*sr/n;
                    }
                    // 16 段对数频率能量条 + 64 点时域波形
                    JSONArray bins=new JSONArray();
                    double fLo=60.0, fHi=3600.0;
                    for(int b=0;b<16;b++){
                        double f0=fLo*Math.pow(fHi/fLo,b/16.0);
                        double f1=fLo*Math.pow(fHi/fLo,(b+1)/16.0);
                        int k0=Math.max(1,(int)Math.floor(f0*n/sr));
                        int k1=Math.min(n/2-1,(int)Math.ceil(f1*n/sr));
                        double mx=0.0;
                        for(int k=k0;k<=k1;k++) if(mag[k]>mx) mx=mag[k];
                        bins.put(Math.min(1.0,mx/45.0));
                    }
                    JSONArray wave=new JSONArray();
                    int step=n/64;
                    for(int w=0;w<64;w++) wave.put(Math.round(pcm[w*step]/327.68)/100.0);

                    final String js=String.format(Locale.US,
                        "if(window.__audioSample)window.__audioSample(%.1f,%.1f,%s,%s);",
                        db,peakHz,JSONObject.quote(bins.toString()),JSONObject.quote(wave.toString()));
                    main.post(() -> { if(!destroyed && web!=null) web.evaluateJavascript(js,null); });
                }
            }catch(Exception ignored){
            }finally{
                try{ if(audioRec!=null){ audioRec.stop(); audioRec.release(); } }catch(Exception ignored){}
                audioRec=null;
            }
        },"PhysAudioThread");
        audioThread.start();
    }

    private void stopNativeAudioThread(){
        audioRunning=false;
        try{ if(audioRec!=null){ audioRec.stop(); audioRec.release(); } }catch(Exception ignored){}
        audioRec=null;
        audioThread=null;
    }

    private static void fftRadix2(double[] re, double[] im){
        int n=re.length;
        for(int i=1,j=0;i<n;i++){
            int bit=n>>1;
            for(;(j&bit)!=0;bit>>=1) j^=bit;
            j^=bit;
            if(i<j){
                double tr=re[i]; re[i]=re[j]; re[j]=tr;
                double ti=im[i]; im[i]=im[j]; im[j]=ti;
            }
        }
        for(int len=2;len<=n;len<<=1){
            double ang=-2.0*Math.PI/len;
            double wlenRe=Math.cos(ang), wlenIm=Math.sin(ang);
            for(int i=0;i<n;i+=len){
                double wRe=1.0, wIm=0.0;
                for(int j=0;j<len/2;j++){
                    double uRe=re[i+j], uIm=im[i+j];
                    double vRe=re[i+j+len/2]*wRe - im[i+j+len/2]*wIm;
                    double vIm=re[i+j+len/2]*wIm + im[i+j+len/2]*wRe;
                    re[i+j]=uRe+vRe; im[i+j]=uIm+vIm;
                    re[i+j+len/2]=uRe-vRe; im[i+j+len/2]=uIm-vIm;
                    double nextRe=wRe*wlenRe - wIm*wlenIm;
                    wIm=wRe*wlenIm + wIm*wlenRe;
                    wRe=nextRe;
                }
            }
        }
    }

    private void speakInternal(String text, float rate){
        pendingTtsText=text; pendingTtsRate=rate;
        if(tts==null){
            tts=new TextToSpeech(this, status -> {
                if(status==TextToSpeech.SUCCESS){
                    ttsReady=true;
                    try{
                        int res=tts.setLanguage(Locale.CHINA);
                        if(res==TextToSpeech.LANG_MISSING_DATA || res==TextToSpeech.LANG_NOT_SUPPORTED) tts.setLanguage(Locale.CHINESE);
                        tts.setOnUtteranceProgressListener(new UtteranceProgressListener(){
                            @Override public void onStart(String id){ emitTts("start"); }
                            @Override public void onDone(String id){ emitTts("done"); }
                            @Override public void onError(String id){ emitTts("error"); }
                        });
                    }catch(Exception ignored){}
                    if(pendingTtsText!=null){
                        String t=pendingTtsText; float r=pendingTtsRate; pendingTtsText=null;
                        doSpeakNow(t,r);
                    }
                }else{
                    emitTts("error");
                }
            });
            return;
        }
        if(ttsReady){
            pendingTtsText=null;
            doSpeakNow(text,rate);
        }
    }

    private void doSpeakNow(String text, float rate){
        try{
            tts.setSpeechRate(rate);
            if(Build.VERSION.SDK_INT>=21){
                tts.speak(text,TextToSpeech.QUEUE_FLUSH,null,"phys_tts_1");
            }else{
                java.util.HashMap<String,String> p=new java.util.HashMap<>();
                p.put(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID,"phys_tts_1");
                tts.speak(text,TextToSpeech.QUEUE_FLUSH,p);
            }
        }catch(Exception e){ emitTts("error"); }
    }

    private void emitTts(String state){
        main.post(() -> {
            if(!destroyed && web!=null){
                web.evaluateJavascript("if(window.__ttsState)window.__ttsState("+JSONObject.quote(state)+");",null);
            }
        });
    }

    @Override
    protected void onCreate(Bundle savedInstanceState){
        super.onCreate(savedInstanceState);
        aiPool=Executors.newFixedThreadPool(2);
        try{
            String op=getIntent()==null?null:getIntent().getStringExtra("open");
            if(op!=null && op.matches("mistakes|home|practice|textbook|me|lab")) pendingTab=op;
            String qid=getIntent()==null?null:getIntent().getStringExtra("openQid");
            if(qid!=null && qid.matches("[A-Za-z0-9_-]{1,32}")) pendingQid=qid;
        }catch(Exception ignored){}
        if(Build.VERSION.SDK_INT>=26){
            try{
                NotificationManager nm=(NotificationManager)getSystemService(NOTIFICATION_SERVICE);
                if(nm!=null) nm.createNotificationChannel(new NotificationChannel("phys_daily_reminder","每日复习提醒",NotificationManager.IMPORTANCE_DEFAULT));
            }catch(Exception ignored){}
        }
        web=new WebView(this);
        setContentView(web);

        WebSettings s=web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);          // 加载 file:///android_asset/ 必需
        s.setAllowContentAccess(false);
        if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.JELLY_BEAN){
            s.setAllowFileAccessFromFileURLs(false);      // 收紧：本地页面不能跨 file:// 读取
            s.setAllowUniversalAccessFromFileURLs(false); // 收紧：不能借 XSS 访问任意源/桥
        }
        if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.LOLLIPOP)
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSupportMultipleWindows(false);
        s.setGeolocationEnabled(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setLoadsImagesAutomatically(true);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        try{
            int tz=getSharedPreferences("phys_prefs",MODE_PRIVATE).getInt("textZoom",100);
            s.setTextZoom(Math.max(80,Math.min(160,tz)));
        }catch(Exception ignored){ s.setTextZoom(100); }

        web.addJavascriptInterface(new AiBridge(),"PhysNative");
        web.setBackgroundColor(Color.parseColor("#0d1122"));
        web.setWebViewClient(new WebViewClient(){
            @Override
            public void onPageFinished(WebView v,String url){
                super.onPageFinished(v,url);
                if(pendingQid!=null){
                    final String qid=pendingQid; pendingQid=null; pendingTab=null;
                    try{ v.evaluateJavascript("if(window.App&&App.openReminderQuestion)App.openReminderQuestion("+JSONObject.quote(qid)+");else if(window.App&&App.switchTab)App.switchTab('mistakes')",null); }catch(Exception ignored){}
                }else if(pendingTab!=null){
                    final String tab=pendingTab; pendingTab=null;
                    try{ v.evaluateJavascript("if(window.App&&App.switchTab)App.switchTab('"+tab+"')",null); }catch(Exception ignored){}
                }
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView v,String url){
                return !(url!=null && url.startsWith("file:///android_asset/"));
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override
            public void onPermissionRequest(final PermissionRequest request){
                if(request==null) return;
                main.post(() -> {
                    try{
                        String[] res=request.getResources();
                        java.util.ArrayList<String> okList=new java.util.ArrayList<>();
                        if(res!=null) for(String r:res){
                            if(PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)){
                                if(Build.VERSION.SDK_INT>=23 && checkSelfPermission("android.permission.RECORD_AUDIO")!=PackageManager.PERMISSION_GRANTED){
                                    request.deny();
                                    requestPermissions(new String[]{"android.permission.RECORD_AUDIO"},REQ_AUDIO);
                                    return;
                                }
                                okList.add(r);
                            }else if(PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)){
                                if(Build.VERSION.SDK_INT<23 || checkSelfPermission("android.permission.CAMERA")==PackageManager.PERMISSION_GRANTED){
                                    okList.add(r);
                                }
                            }
                        }
                        if(!okList.isEmpty()) request.grant(okList.toArray(new String[0]));
                        else request.deny();
                    }catch(Exception ignored){}
                });
            }
            @Override
            public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams params){
                if(filePathCallback!=null){ filePathCallback.onReceiveValue(null); filePathCallback=null; }
                if(pendingCamCb!=null){ pendingCamCb.onReceiveValue(null); pendingCamCb=null; pendingCamParams=null; }
                try{
                    String[] accepts=params!=null?params.getAcceptTypes():null;
                    boolean wantJson=false,wantImage=false;
                    if(accepts!=null) for(String a:accepts){
                        if(a==null) continue;
                        String low=a.toLowerCase();
                        if(low.contains("json")||low.contains("text/plain")||low.equals("*/*")) wantJson=true;
                        if(low.contains("image")) wantImage=true;
                    }
                    boolean wantCapture=false;
                    try{ wantCapture=(params!=null && params.isCaptureEnabled()); }catch(Exception ignored){}
                    if(wantImage && !wantJson && wantCapture && Build.VERSION.SDK_INT>=23
                            && checkSelfPermission("android.permission.CAMERA")!=PackageManager.PERMISSION_GRANTED){
                        pendingCamCb=cb;
                        pendingCamParams=params;
                        requestPermissions(new String[]{"android.permission.CAMERA"},REQ_CAMERA_PERM);
                        return true;
                    }
                    launchFileChooserWithCamera(cb,params);
                }catch(Exception e){ filePathCallback=null; return false; }
                return true;
            }
        });
        web.loadUrl("file:///android_asset/index.html");
    }

    private Uri createCameraOutputUri(){
        if(Build.VERSION.SDK_INT<29) return null;
        try{
            ContentValues cv=new ContentValues();
            cv.put(MediaStore.MediaColumns.DISPLAY_NAME,"phys_ans_"+System.currentTimeMillis()+".jpg");
            cv.put(MediaStore.MediaColumns.MIME_TYPE,"image/jpeg");
            cv.put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_PICTURES+"/PhysWorkbench");
            return getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,cv);
        }catch(Exception e){ return null; }
    }

    private void launchFileChooserWithCamera(ValueCallback<Uri[]> cb, WebChromeClient.FileChooserParams params){
        filePathCallback=cb;
        if(pendingCameraUri!=null){
            try{ getContentResolver().delete(pendingCameraUri,null,null); }catch(Exception ignored){}
            pendingCameraUri=null;
        }
        try{
            String[] accepts=params!=null?params.getAcceptTypes():null;
            boolean wantJson=false,wantImage=false;
            if(accepts!=null) for(String a:accepts){
                if(a==null) continue;
                String low=a.toLowerCase();
                if(low.contains("json")||low.contains("text/plain")||low.equals("*/*")) wantJson=true;
                if(low.contains("image")) wantImage=true;
            }
            Intent i=new Intent(Intent.ACTION_GET_CONTENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            if(wantImage && !wantJson) i.setType("image/*");
            else i.setType("*/*");
            try{ if(params!=null && params.getMode()==WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true); }catch(Exception ignored){}
            Intent chooser=Intent.createChooser(i,(wantJson&&!wantImage)?"选择备份文件":(wantImage&&!wantJson?"拍照或选择答题纸":"选择文件"));
            if(wantImage && !wantJson){
                Intent cam=new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                if(Build.VERSION.SDK_INT>=29){
                    pendingCameraUri=createCameraOutputUri();
                    if(pendingCameraUri!=null){
                        cam.putExtra(MediaStore.EXTRA_OUTPUT,pendingCameraUri);
                        cam.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    }
                }
                boolean hasCamPerm=(Build.VERSION.SDK_INT<23 || checkSelfPermission("android.permission.CAMERA")==PackageManager.PERMISSION_GRANTED);
                if(hasCamPerm && (Build.VERSION.SDK_INT<29 || pendingCameraUri!=null)){
                    chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS,new Intent[]{cam});
                }
            }
            startActivityForResult(chooser,REQ_FILE);
        }catch(Exception e){
            try{ if(filePathCallback!=null) filePathCallback.onReceiveValue(null); }catch(Exception ignored){}
            filePathCallback=null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] grants){
        super.onRequestPermissionsResult(req,perms,grants);
        if(req==REQ_AUDIO){
            boolean ok=grants!=null && grants.length>0 && grants[0]==PackageManager.PERMISSION_GRANTED;
            if(!destroyed && web!=null){
                web.evaluateJavascript("if(window.__audioPerm)window.__audioPerm("+(ok?"true":"false")+");",null);
            }
        }else if(req==REQ_CAMERA_PERM){
            ValueCallback<Uri[]> cb=pendingCamCb;
            WebChromeClient.FileChooserParams pr=pendingCamParams;
            pendingCamCb=null; pendingCamParams=null;
            if(cb!=null) launchFileChooserWithCamera(cb,pr);
        }
    }

    @Override
    protected void onActivityResult(int req,int res,Intent data){
        super.onActivityResult(req,res,data);
        if(req==REQ_VOICE){
            if(res==RESULT_OK && data!=null){
                ArrayList<String> list=data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
                String text=(list!=null && !list.isEmpty())?list.get(0):"";
                if(!destroyed && web!=null && !text.isEmpty()){
                    web.evaluateJavascript("if(window.__voiceResult)window.__voiceResult("+JSONObject.quote(voiceTargetKey)+","+JSONObject.quote(text)+");",null);
                }
            }
            return;
        }
        if(req!=REQ_FILE || filePathCallback==null) return;
        Uri[] results=null;
        boolean usedCameraUri=false;
        if(res==RESULT_OK){
            if(data!=null){
                ClipData cd=data.getClipData();
                if(cd!=null && cd.getItemCount()>0){
                    results=new Uri[cd.getItemCount()];
                    for(int k=0;k<cd.getItemCount();k++) results[k]=cd.getItemAt(k).getUri();
                }else{
                    String ds=data.getDataString();
                    if(ds!=null) results=new Uri[]{Uri.parse(ds)};
                }
            }
            if(results==null && pendingCameraUri!=null){
                results=new Uri[]{pendingCameraUri};
                usedCameraUri=true;
            }
        }
        if(!usedCameraUri && pendingCameraUri!=null){
            try{ getContentResolver().delete(pendingCameraUri,null,null); }catch(Exception ignored){}
        }
        pendingCameraUri=null;
        try{ filePathCallback.onReceiveValue(results); }catch(Exception e){}
        filePathCallback=null;
    }

    @Override
    public void onBackPressed(){
        if(web==null || destroyed){ super.onBackPressed(); return; }
        web.evaluateJavascript(
            "(function(){try{return (window.App&&App.onBack)?App.onBack():'none';}catch(e){return 'none';}})()",
            value -> {
                if(value==null || value.contains("exit") || value.contains("none")) finish();
            });
    }

    @Override
    protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        try{
            setIntent(intent);
            if(web!=null){
                web.evaluateJavascript("if(window.App&&App.syncQuickAnswers)App.syncQuickAnswers();",null);
            }
            String qid=intent==null?null:intent.getStringExtra("openQid");
            if(qid!=null && qid.matches("[A-Za-z0-9_-]{1,32}") && web!=null){
                web.evaluateJavascript("if(window.App&&App.openReminderQuestion)App.openReminderQuestion("+JSONObject.quote(qid)+")",null);
                return;
            }
            String op=intent==null?null:intent.getStringExtra("open");
            if(op!=null && op.matches("mistakes|home|practice|textbook|me|lab") && web!=null){
                web.evaluateJavascript("if(window.App&&App.switchTab)App.switchTab('"+op+"')",null);
            }
        }catch(Exception ignored){}
    }

    @Override
    protected void onPause(){
        super.onPause();
        unregisterSensors();
        stopNativeAudioThread();
        if(!destroyed && web!=null){
            try{ web.evaluateJavascript("if(window.__sensorPaused)window.__sensorPaused();",null); }catch(Exception ignored){}
        }
    }

    @Override
    protected void onDestroy(){
        destroyed=true;
        unregisterSensors();
        stopNativeAudioThread();
        try{ if(tts!=null){ tts.stop(); tts.shutdown(); tts=null; } }catch(Exception ignored){}
        if(aiPool!=null){ aiPool.shutdownNow(); aiPool=null; }
        if(filePathCallback!=null){ try{ filePathCallback.onReceiveValue(null); }catch(Exception e){} filePathCallback=null; }
        if(web!=null){ web.stopLoading(); web.destroy(); web=null; }
        super.onDestroy();
    }
}
