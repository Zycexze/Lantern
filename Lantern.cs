using System;
using System.Linq;
using System.IO;
using System.Text;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;

sealed partial class Lantern:Form {
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h,int msg,IntPtr w,IntPtr l);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd,int attr,ref int value,int size);
    void WindowTheme(bool dark){
        int value=dark?1:0;
        DwmSetWindowAttribute(Handle,20,ref value,4);
        int color=dark?0x101010:0xfafafa;
        DwmSetWindowAttribute(Handle,35,ref color,4);
    }
    readonly WebView2 view=new WebView2{Dock=DockStyle.Fill};
    readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=16777216};
    readonly Dictionary<string,Pty> sessions=new Dictionary<string,Pty>();
    readonly string root=AppDomain.CurrentDomain.BaseDirectory;
    static readonly bool test=Environment.GetCommandLineArgs().Contains("--self-test");
    static readonly string home=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),test?"Lantern.SelfTest":"Lantern");
    readonly Workspace workspace=new Workspace(home);
    string initialState;
    bool savedOnce;
    static readonly bool resumeTest=test&&Environment.GetCommandLineArgs().Contains("--restore-test");
    readonly System.Threading.AutoResetEvent dirty=new System.Threading.AutoResetEvent(false);
    string pending;
    System.Threading.Thread writer;
    void SaveLoop(){
        for(;;){
            dirty.WaitOne();
            if(!closing)System.Threading.Thread.Sleep(80);
            string data=System.Threading.Interlocked.Exchange(ref pending,null);
            if(data!=null)try{
                workspace.Save(data);
                if(!savedOnce){savedOnce=true;UI(delegate{Post(new{op="protected"});});}
            }catch(Exception ex){
                UI(delegate{Post(new{op="error",data=ex.Message});});
            }
            if(closing&&pending==null)return;
        }
    }
    static bool closing;
    #pragma warning disable 0649
    class Msg {
        public string op,id,host,key,data,name;
        public int cols,rows,port;
    }
    [STAThread] static void Main(){
        bool first;
        using(var mutex=new System.Threading.Mutex(true,test?"Local\\LanternTest":"Local\\LanternDesktop",out first)){
            if(!first)return;
            SetProcessDpiAwarenessContext((IntPtr)(-4));
            using(var files=new RuntimeFiles()){
                try{files.Verify(AppDomain.CurrentDomain.BaseDirectory);}
                catch(Exception ex){
                    if(test)Console.Error.WriteLine(ex.Message);
                    else MessageBox.Show("無法驗證 Lantern 的程式檔案，已停止啟動。請從可信來源重新解壓縮完整版本。\n\n"+ex.Message,
                        "Lantern",MessageBoxButtons.OK,MessageBoxIcon.Error);
                    Environment.ExitCode=1;
                    return;
                }
                Application.EnableVisualStyles();
                Application.Run(new Lantern());
            }
        }
    }
    Lantern(){
        Text="Lantern";
        Icon=System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        ShowIcon=true;
        var area=Screen.PrimaryScreen.WorkingArea;
        float scale;
        using(var graphics=System.Drawing.Graphics.FromHwnd(IntPtr.Zero))scale=graphics.DpiX/96f;
        MinimumSize=new System.Drawing.Size(Math.Min(area.Width,(int)(640*scale)),Math.Min(area.Height,(int)(510*scale)));
        Width=Math.Min((int)(area.Width*.91),(int)(1160*scale));
        Height=Math.Min((int)(area.Height*.91),(int)(840*scale));
        StartPosition=FormStartPosition.CenterScreen;
        SetupDesktop();
        if(test){ShowInTaskbar=false;Opacity=0;}
        Controls.Add(view);
        Load+=async delegate{
            try{
                WindowTheme(true);
                view.DefaultBackgroundColor=System.Drawing.Color.FromArgb(20,20,20);
                Directory.CreateDirectory(home);
                initialState=test&&!resumeTest?"":workspace.Load();
                SetPolicy(initialState);
                SetupGuard();
                var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(home,"Browser"));
                await view.EnsureCoreWebView2Async(env);
                view.AllowExternalDrop=true;
                writer=new System.Threading.Thread(SaveLoop){IsBackground=true};
                writer.Start();
                var web=view.CoreWebView2;
                string url="https://lantern.invalid/index.html";
                ConfigureWebView(web,url);
                web.WebMessageReceived+=(s,e)=>{
                    if(e.Source!=url)return;
                    try{Dispatch(json.Deserialize<Msg>(e.WebMessageAsJson));}
                    catch(Exception ex){Post(new {op="error",data=ex.Message});}
                };
                web.Navigate(url);
            }catch(Exception ex){if(test)Report(ex.ToString());else MessageBox.Show(ex.Message,"Lantern");Close();}
        };
        FormClosing+=(sender,ev)=>{
            if(fileDirty && MessageBox.Show(this,"遠端檔案尚未儲存，確定要放棄變更並離開？","Lantern",MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes){ev.Cancel=true;return;}
            CancelDownload();closing=true;dirty.Set();CloseDesktop();
            foreach(var p in sessions.Values)p.Stop();
            foreach(var c in logins.Values.ToArray())c.Shutdown();
            if(writer!=null)writer.Join(1500);
        };
    }
    void ConfigureWebView(CoreWebView2 web,string url){
        web.Settings.AreBrowserAcceleratorKeysEnabled=false;
        web.Settings.AreDefaultContextMenusEnabled=false;
        web.Settings.AreDevToolsEnabled=false;
        web.Settings.IsStatusBarEnabled=false;
        web.Settings.IsZoomControlEnabled=false;
        web.Settings.AreHostObjectsAllowed=false;
        web.Settings.IsPasswordAutosaveEnabled=false;
        web.Settings.IsGeneralAutofillEnabled=false;
        web.SetVirtualHostNameToFolderMapping("lantern.invalid",Path.Combine(root,"ui"),CoreWebView2HostResourceAccessKind.Deny);
        web.NavigationStarting+=(s,e)=>{e.Cancel=e.Uri!=url;};
        web.FrameNavigationStarting+=(s,e)=>{e.Cancel=true;};
        web.NewWindowRequested+=(s,e)=>{e.Handled=true;};
        web.PermissionRequested+=(s,e)=>{e.State=CoreWebView2PermissionState.Deny;};
        web.DownloadStarting+=(s,e)=>{e.Cancel=true;};
    }
    void Report(string data){File.WriteAllText(Path.Combine(root,"test-result.txt"),data);}
    void Post(object value){if(!closing)view.CoreWebView2.PostWebMessageAsJson(json.Serialize(value));}
    void UI(Action action){try{if(!closing)BeginInvoke(action);}catch(InvalidOperationException){}}
    static int Dimensions(Msg m){return Math.Max(20,Math.Min(600,m.cols)) | (Math.Max(5,Math.Min(200,m.rows))<<16);}
    static bool Valid(string value,string pattern){return value!=null && Regex.IsMatch(value,@"\A"+pattern+@"\z");}
    static string Ssh(Msg m){
        if(!Valid(m.host,@"[a-zA-Z0-9_][a-zA-Z0-9_.@:-]{0,253}")||m.port<0||m.port>65535)throw new Exception("Invalid SSH target");
        if(!Valid(m.id,@"[0-9]+"))throw new Exception("Invalid channel");
        if(m.op=="create"&&!Valid(m.name,@"[A-Za-z0-9_][A-Za-z0-9_-]{0,47}"))throw new Exception("Invalid session name");
        if(m.op=="attach"&&!Valid(m.key,@"[0-9]+_\$[0-9]+_[0-9]+"))throw new Exception("Invalid tmux identity");
        var options=" -o ForwardAgent=no -o ClearAllForwardings=yes -o ServerAliveInterval=10 -o ServerAliveCountMax=2 -o ConnectTimeout=10 "+
            (m.port==0?"":"-p "+m.port+" ")+m.host;
        if(m.op=="direct")return "-tt"+options;
        return "-T"+options+relay.Value;
    }
    static readonly Lazy<string> relay=new Lazy<string>(()=>Relay.Command(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"mux.py")));
    bool fileDirty;
    string testClipboard="";
    FileStream download;
    string downloadTemp,downloadPath,downloadChannel;
    bool replaceDownload;
    static string SuggestedName(string name){
        string clean=String.Join("_",(name??"").Split(Path.GetInvalidFileNameChars()));
        clean=Regex.Replace(clean,@"[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]","").Trim().TrimEnd(' ','.');
        if(clean.Length==0||clean.Length>240)return "download";
        if(Regex.IsMatch(clean.Split('.')[0].TrimEnd(),@"\A(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|(?:COM|LPT)[1-9¹²³])\z",
            RegexOptions.IgnoreCase|RegexOptions.CultureInvariant))clean="_"+clean;
        return clean;
    }
    void CancelDownload(){
        try{
            if(download!=null)download.Dispose();
            if(downloadTemp!=null)File.Delete(downloadTemp);
        }catch(IOException){}catch(UnauthorizedAccessException){}
        download=null;downloadTemp=null;downloadChannel=null;
    }
    void Download(Msg m){
        if(m.id==null||(downloadChannel!=null&&downloadChannel!=m.id)){
            if(m.op!="downloadCancel")Post(new{op="downloadAck",error="下載通道不符"});
            return;
        }
        try{
            if(m.op!="downloadCancel"&&!channels.ContainsKey(m.id))throw new IOException("連線已中斷");
            if(m.op=="downloadStart"){
                CancelDownload();
                downloadChannel=m.id;
                if(test)downloadPath=Path.Combine(home,Guid.NewGuid().ToString("N")+".test");
                else using(var dialog=new SaveFileDialog()){
                    dialog.FileName=SuggestedName(m.name);
                    dialog.RestoreDirectory=true;
                    dialog.DereferenceLinks=false;
                    dialog.OverwritePrompt=true;
                    if(dialog.ShowDialog(this)!=DialogResult.OK){
                        CancelDownload();Post(new{op="downloadAck",cancel=true});return;
                    }
                    downloadPath=dialog.FileName;
                }
                if(locked||!channels.ContainsKey(m.id))throw new IOException("下載已中斷");
                replaceDownload=File.Exists(downloadPath);
                var tmp=Path.Combine(Path.GetDirectoryName(downloadPath),".lantern-"+Guid.NewGuid().ToString("N")+".part");
                download=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write,FileShare.None);
                downloadTemp=tmp;
            }else if(m.op=="downloadCancel"){
                CancelDownload();return;
            }else{
                if(download==null)throw new IOException("下載已中斷");
                if(m.data==null||m.data.Length>699052)throw new InvalidDataException("下載區塊過大");
                byte[] bytes=Convert.FromBase64String(m.data);
                if(bytes.Length>524288||(m.name!="last"&&bytes.Length!=524288))throw new InvalidDataException("下載區塊長度異常");
                download.Write(bytes,0,bytes.Length);
                if(m.name=="last"){
                    download.Dispose();download=null;
                    if(replaceDownload)File.Replace(downloadTemp,downloadPath,null);
                    else File.Move(downloadTemp,downloadPath);
                    downloadTemp=null;downloadChannel=null;
                    if(test){
                        var data=File.ReadAllBytes(downloadPath);
                        File.Delete(downloadPath);
                        if(data.Length!=524291||data[524288]!=42)throw new IOException("download mismatch");
                    }
                }
            }
            Post(new{op="downloadAck"});
        }catch(Exception ex){
            CancelDownload();Post(new{op="downloadAck",error=ex.Message});
        }
    }
    void Dispatch(Msg m){
        if(m==null||GuardMessage(m))return;
        if(m.op=="downloadStart"||m.op=="downloadChunk"||m.op=="downloadCancel"){
            Download(m);return;
        }
        if(m.op=="fileDirty"){fileDirty=m.data=="yes";return;}
        if(DesktopMessage(m))return;
        if(m.op=="theme"){WindowTheme(m.data=="dark");return;}
        if(m.op=="unpin"){
            Login conn;
            if(logins.TryGetValue(Endpoint(m),out conn))conn.Unpin();
            return;
        }
        if(m.op=="config"){
            Pty.Worker(delegate{
                var config=new SshConfig(test?home:Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),".ssh"));
                if(test)config.Parse(new[]{"Host dev-api","User dev","HostName 10.0.0.12","Host web-app # inline","HostName 10.0.0.16","User alex","Host * !skip *.dev","host=DEV-API","Host \"build-node\"","HostName build.internal","User runner","Host staging-01","HostName 10.0.1.24","User dev","Host gpu-lab","HostName 10.8.0.25","User ubuntu"});
                else config.Read();
                UI(delegate{Post(new{op="config",names=config.names,hints=config.hints,warning=config.warning});});
            });return;
        }
        if(m.op=="preview"&&test){Preview(m.name);return;}
        if(m.op=="result"&&test){Report(m.data);Close();return;}
        if(m.op=="save"){
            System.Threading.Interlocked.Exchange(ref pending,m.data);
            dirty.Set();
            return;
        }
        if(m.op=="copy"){
            if(test)testClipboard=m.data;
            else if(!String.IsNullOrEmpty(m.data))Clipboard.SetText(m.data);
            return;
        }
        if(m.op=="paste"){
            if(m.id==null||(!channels.ContainsKey(m.id)&&!sessions.ContainsKey(m.id)))return;
            string text=test?testClipboard:Clipboard.GetText();
            if(!test&&confirmPaste&&NeedsConfirmation(text)&&MessageBox.Show(this,
                "剪貼簿包含換行或控制字元，貼上後可能立即執行指令。要繼續嗎？","Lantern · 確認貼上",
                MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
            if(!locked)Post(new{op="paste",id=m.id,data=text});
            return;
        }
        Pty p;
        if(m.op=="scan"||m.op=="attach"||m.op=="create"||m.op=="shell"||m.op=="direct"||m.op=="resume"){
            string args=Ssh(m);
            if(sessions.ContainsKey(m.id)||channels.ContainsKey(m.id))return;
            if(m.op!="direct"){SharedStart(m,args);return;}
            string path=test?Path.Combine(root,"FakeSsh.exe"):Path.Combine(Environment.SystemDirectory,"OpenSSH","ssh.exe");
            p=new Pty();sessions.Add(m.id,p);
            Pty.Worker(delegate{
                p.Run(path,args,Dimensions(m),delegate(byte[] b,int n){
                    string data=Convert.ToBase64String(b,0,n);
                    UI(delegate{Post(new{op="out",id=m.id,data=data});});
                },delegate(int code,string error){
                    UI(delegate{sessions.Remove(m.id);Post(new{op="exit",id=m.id,code=code,data=error,reason=p.StopReason??(String.IsNullOrEmpty(error)?"direct":"local")});});
                });
            });
        }else if(channels.ContainsKey(m.id)){
            var login=channels[m.id];
            if(m.op=="hooks"&&!login.ConfirmHook(m))return;
            if(!locked&&channels.ContainsKey(m.id)&&channels[m.id]==login)login.Dispatch(m);
            else if(locked&&(m.op=="stop"||m.op=="pulse"))login.Dispatch(m);
        }else if(sessions.TryGetValue(m.id,out p)){
            switch(m.op){
                case "ack":p.Ack();break;
                case "input":p.Write(m.data);break;
                case "stop":p.Stop();break;
                case "resize":p.Resize(Dimensions(m));break;
            }
        }
    }
    async void Preview(string name){
        // Earlier screenshots use a fixed 1100x760 client, larger than some CI desktops.
        if(name=="terminal"){
            var area=Screen.FromControl(this).WorkingArea;
            Bounds=new System.Drawing.Rectangle(area.Left+area.Width/10,area.Top+area.Height/10,
                area.Width*8/10,area.Height*8/10);
            await System.Threading.Tasks.Task.Delay(500);
        }
        if(name=="maximized"||name=="restored"){
            WindowState=name=="maximized"?FormWindowState.Maximized:FormWindowState.Normal;
            await System.Threading.Tasks.Task.Delay(500);
            // Check the actual icons Windows uses for this HWND, not just the EXE.
            foreach(int which in new[]{0,1}){
                var handle=SendMessage(Handle,0x007f,(IntPtr)which,IntPtr.Zero);
                if(handle==IntPtr.Zero){Report("Window icon missing");Close();return;}
                using(var bitmap=System.Drawing.Icon.FromHandle(handle).ToBitmap())
                    bitmap.Save(Path.Combine(root,"window-icon"+which+".png"));
            }
        }
        if(name=="narrow"||name=="wide"||name=="filesnarrow"||name=="fileswide"){
            float dpi;
            using(var g=CreateGraphics())dpi=g.DpiX/96f;
            ClientSize=new System.Drawing.Size((int)((name.EndsWith("narrow")?655:1100)*dpi),(int)((name.EndsWith("narrow")?540:760)*dpi));
            await System.Threading.Tasks.Task.Delay(350);
        }
        using(var stream=File.Create(Path.Combine(root,Valid(name,"[a-z]+")?name+".png":"preview.png")))
            await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
        Post(new{op="preview"});
    }
}



