
using System;
using System.IO;
using System.Drawing;
using System.Diagnostics;
using System.Collections.Generic;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;

sealed partial class Lantern {
    NotifyIcon tray;
    bool toTray;
    FormWindowState previousState=FormWindowState.Normal;
    readonly Dictionary<string,WebView2> detached=new Dictionary<string,WebView2>();
    readonly Queue<Tuple<string,string>> alerts=new Queue<Tuple<string,string>>();
    string alertId;
    readonly Timer nextAlert=new Timer{Interval=6000};
    readonly Timer sampleTick=new Timer{Interval=3000};
    string Placement{get{return Path.Combine(home,"window.json");}}
    void ShowMain(){
        Show();
        if(WindowState==FormWindowState.Minimized)WindowState=previousState;
        Activate();view.Focus();
    }
    void SetupDesktop(){
        if(test)return;
        try{
            int[] p=json.Deserialize<int[]>(File.ReadAllText(Placement));
            var bounds=new Rectangle(p[0],p[1],p[2],p[3]);
            var area=Screen.FromRectangle(bounds).WorkingArea;
            if(Rectangle.Intersect(area,bounds).Width>100&&bounds.Top>=area.Top&&bounds.Top<area.Bottom-40){
                StartPosition=FormStartPosition.Manual;Bounds=bounds;
                if(p[4]==1)WindowState=FormWindowState.Maximized;
            }
        }catch(Exception){}
        tray=new NotifyIcon{Icon=Icon,Text="Lantern",Visible=true,ContextMenuStrip=new ContextMenuStrip()};
        tray.ContextMenuStrip.Items.Add("Lantern",null,delegate{ShowMain();});
        tray.ContextMenuStrip.Items.Add("結束 Lantern",null,delegate{Close();});
        tray.MouseClick+=(s,e)=>{if(e.Button==MouseButtons.Left)ShowMain();};
        tray.BalloonTipClicked+=delegate{
            ShowMain();if(alertId!=null)Post(new{op="activate",id=alertId});
            Next();
        };
        nextAlert.Tick+=delegate{Next();};
        sampleTick.Tick+=delegate{if(view.CoreWebView2!=null){WatchIdle();Post(new{op="tick"});}};
        sampleTick.Start();
        Resize+=delegate{
            if(WindowState!=FormWindowState.Minimized)previousState=WindowState;
            else if(toTray)Hide();
        };
    }
    void Next(){
        nextAlert.Stop();alertId=null;
        if(alerts.Count==0)return;
        var a=alerts.Dequeue();alertId=a.Item1;
        tray.ShowBalloonTip(4500,"Lantern",a.Item2,ToolTipIcon.Info);
        nextAlert.Start();
    }
    void CloseDesktop(){
        if(!test){
            var r=WindowState==FormWindowState.Normal?Bounds:RestoreBounds;
            try{File.WriteAllText(Placement,json.Serialize(new[]{r.X,r.Y,r.Width,r.Height,previousState==FormWindowState.Maximized?1:0}));}catch(IOException){}
            sampleTick.Stop();nextAlert.Stop();if(tray!=null){tray.Visible=false;tray.Dispose();}
        }
        foreach(var v in new List<WebView2>(detached.Values))v.FindForm().Close();
    }
    static Rectangle FloatBounds(Rectangle work,Point point,Size size){
        int w=Math.Min(size.Width,work.Width),h=Math.Min(size.Height,work.Height);
        return new Rectangle(Math.Max(work.Left,Math.Min(point.X-w/2,work.Right-w)),
            Math.Max(work.Top,Math.Min(point.Y-18,work.Bottom-h)),w,h);
    }
    async void Float(string id,string title,bool dropped){
        if(detached.ContainsKey(id)){detached[id].FindForm().Activate();return;}
        var child=new Form{Text=title+" · Lantern",Icon=Icon,Width=960,Height=640,MinimumSize=new Size(420,300),BackColor=Color.FromArgb(16,16,16)};
        if(dropped){
            Point point=Control.MousePosition;
            child.StartPosition=FormStartPosition.Manual;
            child.Bounds=FloatBounds(Screen.FromPoint(point).WorkingArea,point,child.Size);
        }
        if(test){child.Opacity=0;child.ShowInTaskbar=false;}
        var browser=new WebView2{Dock=DockStyle.Fill,DefaultBackgroundColor=child.BackColor};
        child.Controls.Add(browser);
        detached.Add(id,browser);
        child.FormClosed+=delegate{detached.Remove(id);Post(new{op="dock",id=id});};
        child.Show();
        try{
            await browser.EnsureCoreWebView2Async(view.CoreWebView2.Environment);
            if(browser.IsDisposed)return;
            var web=browser.CoreWebView2;
            const string url="https://lantern.invalid/float.html";
            ConfigureWebView(web,url);
            web.WebMessageReceived+=(s,e)=>{
                if(!locked&&e.Source==url)Post(new{op="child",id=id,data=e.WebMessageAsJson});
            };
            web.Navigate(url);
        }catch(Exception ex){child.Close();Post(new{op="error",data=ex.Message});}
    }
    bool DesktopMessage(Msg m){
        WebView2 v;
        switch(m.op){
            case "detach":Float(m.id,m.data,m.name=="drop");break;
            case "dock":if(detached.TryGetValue(m.id,out v))v.FindForm().Close();break;
            case "mirror":
                if(detached.TryGetValue(m.id,out v)&&v.CoreWebView2!=null)v.CoreWebView2.PostWebMessageAsString(m.data);break;
            case "url":
                Uri url;
                if(!test&&Uri.TryCreate(m.data,UriKind.Absolute,out url)&&(url.Scheme=="https"||url.Scheme=="http")&&
                   url.Host.Length>0&&url.UserInfo.Length==0&&!url.IsUnc)
                    Process.Start(new ProcessStartInfo(url.AbsoluteUri){UseShellExecute=true});
                break;
            case "tray":toTray=m.data=="yes";break;
            case "alert":
                if(!test){alerts.Enqueue(Tuple.Create(m.id,m.data));if(alertId==null)Next();}
                break;
            default:return false;
        }
        return true;
    }
}
