using System;
using System.Drawing;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Collections.Generic;
using Microsoft.Win32;

sealed partial class Lantern {
    [StructLayout(LayoutKind.Sequential)]
    struct LastInput {public uint size,tick;}
    [DllImport("user32.dll")]static extern bool GetLastInputInfo(ref LastInput info);
    bool locked,windowsLocked,helloEnabled,verifying,waitingInit,confirmPaste=true;
    int idleMinutes;
    Panel curtain;
    Button unlock;
    Label lockHint;
    static bool Idle(uint now,uint last,int minutes){
        return minutes>0&&unchecked(now-last)>=(uint)minutes*60000;
    }
    void WatchIdle(){
        if(locked||idleMinutes==0||verifying)return;
        var info=new LastInput{size=8};
        if(GetLastInputInfo(ref info)&&Idle(unchecked((uint)Environment.TickCount),info.tick,idleMinutes))LockScreen();
    }
    void SetPolicy(string data){
        if(test||String.IsNullOrEmpty(data))return;
        var state=json.DeserializeObject(data) as Dictionary<string,object>;
        object raw;
        if(state==null||!state.TryGetValue("prefs",out raw))return;
        var prefs=raw as Dictionary<string,object>;
        if(prefs==null)return;
        helloEnabled=prefs.TryGetValue("hello",out raw)&&true.Equals(raw);
        confirmPaste=!prefs.TryGetValue("confirmPaste",out raw)||!false.Equals(raw);
        if(prefs.TryGetValue("idleMinutes",out raw)&&raw is int&&AllowedIdle((int)raw))idleMinutes=(int)raw;
    }
    static bool AllowedIdle(int n){return n==0||n==5||n==15||n==30||n==60;}
    static bool NeedsConfirmation(string text){
        foreach(char c in text)if((Char.IsControl(c)&&c!='\t')||c=='\u2028'||c=='\u2029')return true;
        return false;
    }
    void SetupGuard(){
        curtain=new Panel{Dock=DockStyle.Fill,BackColor=Color.FromArgb(18,18,18),Visible=false};
        unlock=new Button{Text="使用 Windows Hello 解鎖",Width=260,Height=42,FlatStyle=FlatStyle.Flat,ForeColor=Color.FromArgb(255,172,106)};
        lockHint=new Label{TextAlign=ContentAlignment.MiddleCenter,ForeColor=Color.White,Height=80};
        curtain.Controls.AddRange(new Control[]{unlock,lockHint});
        curtain.Resize+=delegate{
            unlock.Location=new Point((curtain.Width-unlock.Width)/2,curtain.Height/2);
            lockHint.SetBounds(0,curtain.Height/2-88,curtain.Width,80);
        };
        unlock.Click+=async delegate{
            if(!locked||verifying||windowsLocked||!helloEnabled)return;
            if(await VerifyUser()&&!windowsLocked&&!closing)Reveal();
        };
        Controls.Add(curtain);
        if(test)return;
        SystemEvents.SessionSwitch+=WindowsSession;
        FormClosed+=delegate{SystemEvents.SessionSwitch-=WindowsSession;};
        if(helloEnabled)LockScreen();
    }
    void WindowsSession(object sender,SessionSwitchEventArgs e){
        UI(delegate{
            if(e.Reason==SessionSwitchReason.SessionLock){
                windowsLocked=true;LockScreen();
            }else if(e.Reason==SessionSwitchReason.SessionUnlock){
                windowsLocked=false;
                if(locked)Reveal();
            }
        });
    }
    void LockScreen(){
        if(locked||curtain==null)return;
        locked=true;
        if(view.CoreWebView2!=null)Post(new{op="locked",value=true});
        view.Visible=false;
        foreach(var child in detached.Values)child.FindForm().Hide();
        alerts.Clear();nextAlert.Stop();alertId=null;
        lockHint.Text="Lantern 已鎖定\n可按 Win + L 鎖定 Windows，再登入以解鎖。";
        unlock.Visible=helloEnabled;
        curtain.Visible=true;curtain.BringToFront();
    }
    void Reveal(){
        locked=false;curtain.Visible=false;view.Visible=true;
        foreach(var child in detached.Values)child.FindForm().Show();
        if(waitingInit){waitingInit=false;InitializeWorkspace();}
        if(view.CoreWebView2!=null)Post(new{op="locked",value=false});
        view.Focus();
    }
    async System.Threading.Tasks.Task<bool> VerifyUser(){
        verifying=true;unlock.Enabled=false;
        try{return Hello.SupportsWindow()&&await Hello.Verify(Handle);}
        catch(Exception){return false;}
        finally{verifying=false;if(!closing)unlock.Enabled=true;}
    }
    async void ChangeHello(){
        if(verifying||locked||test)return;
        bool ok=await VerifyUser();
        if(closing||locked)return;
        if(ok)helloEnabled=!helloEnabled;
        Post(new{op="hello",enabled=helloEnabled,ok=ok});
    }
    void InitializeWorkspace(){
        if(initialState==null)return;
        Post(new{op="init",test=test,restore=resumeTest,data=initialState,recovered=workspace.Recovered});
        initialState=null;
    }
    bool GuardMessage(Msg m){
        if(test&&m.op=="testUnlock"){if(locked)Reveal();return true;}
        if(m.op=="init"){
            if(locked)waitingInit=true;else InitializeWorkspace();
            return true;
        }
        if(locked){
            // Allow background bookkeeping, never user input or new authority.
            switch(m.op){
                case "files":Post(new{op="lockedTransfer",id=m.id});return true;
                case "downloadStart":Post(new{op="downloadAck",cancel=true});return true;
                case "scan":case "create":case "attach":case "shell":case "direct":case "resume":
                    Post(new{op="exit",id=m.id,code=255,data=""});return true;
                case "ack":case "save":case "fileDirty":case "stop":case "unpin":
                case "downloadCancel":case "downloadChunk":case "mirror":case "pulse":return false;
                default:return true;
            }
        }
        switch(m.op){
            case "lock":LockScreen();return true;
            case "hello":ChangeHello();return true;
            case "idle":if(AllowedIdle(m.rows))idleMinutes=m.rows;return true;
            case "confirmPaste":confirmPaste=m.data!="off";return true;
        }
        return false;
    }
}
