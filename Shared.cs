using System;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Collections.Generic;
using System.Collections.Concurrent;
using System.Security.Principal;
using System.Security.AccessControl;
using System.Diagnostics;

sealed partial class Lantern {
    // A limit per relay record, independent of the total file size.
    static IEnumerable<string> Frames(TextReader reader,int limit){
        var block=new char[32768];
        var line=new StringBuilder();
        int n;
        while((n=reader.Read(block,0,block.Length))>0){
            int start=0;
            while(start<n){
                int end=Array.IndexOf(block,'\n',start,n-start);
                int count=(end<0?n:end)-start;
                if(count>limit-line.Length)throw new InvalidDataException();
                line.Append(block,start,count);
                if(end<0)break;
                if(line.Length>0&&line[line.Length-1]=='\r')line.Length--;
                yield return line.ToString();
                if(line.Capacity>131072)line=new StringBuilder();
                else line.Clear();
                start=end+1;
            }
        }
        if(line.Length!=0)throw new InvalidDataException();
    }
    readonly Dictionary<string,Login> logins=new Dictionary<string,Login>();
    readonly Dictionary<string,Login> channels=new Dictionary<string,Login>();
    static string Endpoint(Msg m){return m.host+"|"+m.port;}
    sealed class Login {
        // Only classify the SSH console. Terminal output travels on a separate
        // pipe. Never forward a raw console transcript to diagnostic storage.
        static readonly Regex faults=new Regex(
            @"timeout, server [^\r\n]*? not responding|connection timed out|operation timed out|connection reset by peer|connection reset|connection closed by remote host|closed by remote host|connection closed|received disconnect|broken pipe|connection refused|no route to host|network is unreachable|could not resolve hostname|host key verification failed|permission denied",
            RegexOptions.IgnoreCase|RegexOptions.CultureInvariant);
        string tail="";
        string Failure(){
            var matches=faults.Matches(Regex.Replace(tail,@"\x1B\[[0-?]*[ -/]*[@-~]",""));
            if(matches.Count==0)return "unknown";
            string reason=matches[matches.Count-1].Value.ToLowerInvariant();
            return reason.StartsWith("timeout, server")?"server not responding":reason;
        }
        readonly Lantern app;
        readonly string endpoint;
        readonly Pty tty=new Pty();
        readonly Dictionary<string,string> requests=new Dictionary<string,string>();
        readonly Dictionary<string,string> pendingSizes=new Dictionary<string,string>();
        readonly BlockingCollection<string> outgoing=new BlockingCollection<string>(1024);
        readonly Semaphore credits=new Semaphore(32,32);
        readonly NamedPipeServerStream pipe;
        readonly string address;
        readonly System.Windows.Forms.Timer idle=new System.Windows.Forms.Timer{Interval=90000};
        string owner;
        bool ready,choosing;
        volatile bool closed;
        internal Login(Lantern app,Msg first){
            this.app=app;endpoint=Endpoint(first);owner=first.id;
            address="Lantern-"+Guid.NewGuid().ToString("N");
            var acl=new PipeSecurity();
            acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.NetworkSid,null),PipeAccessRights.FullControl,AccessControlType.Deny));
            acl.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User,PipeAccessRights.FullControl,AccessControlType.Allow));
            pipe=new NamedPipeServerStream(address,PipeDirection.InOut,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous,65536,65536,acl);
            idle.Tick+=delegate{Shutdown();};
        }
        void Send(string line){
            if(!closed&&!outgoing.TryAdd(line))End(255,"","queue");
        }
        internal void Add(Msg m){
            idle.Stop();
            if(m.op=="scan"||m.op=="create")choosing=true;
            var size=Dimensions(m);
            string line=m.id+" "+m.op+" ";
            if(m.op=="attach"||m.op=="shell"||m.op=="resume"){
                string key=m.key;
                if(m.op=="shell"&&!Valid(key,"[0-9a-f-]{36}"))throw new Exception("Invalid shell identifier");
                if(m.op=="resume")key=Convert.ToBase64String(Encoding.UTF8.GetBytes(m.data));
                line+=(size&65535)+" "+(size>>16)+" "+key;
            }
            if(m.op=="create")line+=m.name;
            requests.Add(m.id,line);
            app.channels.Add(m.id,this);
            if(ready)Send(line);
        }
        internal void Start(string args){
            var finished=new ManualResetEvent(false);
            Pty.Worker(delegate{
                try{
                    pipe.WaitForConnection();
                    if(!tty.OwnsClient(pipe.SafePipeHandle)){
                        app.UI(delegate{End(1,"本機通訊程序驗證失敗，已取消連線","local");});
                        return;
                    }
                    using(var init=new BinaryWriter(pipe,Encoding.UTF8,true)){init.Write(args);}
                    Pty.Worker(delegate{
                        try{
                            foreach(var line in outgoing.GetConsumingEnumerable()){
                                var bytes=Encoding.ASCII.GetBytes(line+"\n");
                                pipe.Write(bytes,0,bytes.Length);
                            }
                        }catch(IOException){}catch(ObjectDisposedException){}
                    });
                    using(var reader=new StreamReader(pipe,Encoding.ASCII,false,32768,true)){
                        foreach(string frame in Frames(reader,8*1024*1024)){
                            if(closed)break;
                            var f=frame.Split(new[]{' '},3);
                            if(f.Length!=3||f[0].Length>16||!Valid(f[0],"[0-9]+")||
                               !Valid(f[1],"READY|[OFMPHRX]"))continue;
                            if(f[1]=="O"&&f[2].Length>65536)throw new InvalidDataException();
                            int cost=1+(frame.Length-1)/262144;
                            for(int i=0;i<cost&&!closed;i++)while(!closed&&!credits.WaitOne(100)){}
                            if(closed)break;
                            app.UI(delegate{
                                try{Receive(f);}
                                finally{credits.Release(cost);}
                            });
                        }
                    }
                }catch(InvalidDataException){
                    app.UI(delegate{End(1,"遠端訊息過大或不完整，已停止連線","protocol");});
                }catch(IOException){}catch(ObjectDisposedException){}
                finally{finished.Set();}
            });
            Pty.Worker(delegate{
                int parent;
                using(var current=Process.GetCurrentProcess())parent=current.Id;
                tty.Run(Path.Combine(app.root,"Transport.exe"),address+" "+parent+(test?" --self-test":""),120|(32<<16),
                    delegate(byte[] b,int count){
                        var data=Convert.ToBase64String(b,0,count);
                        var fragment=Encoding.UTF8.GetString(b,0,count);
                        app.UI(delegate{
                            tail+=fragment;
                            if(tail.Length>4096)tail=tail.Substring(tail.Length-4096);
                            if(!closed&&!ready&&owner!=null)app.Post(new{op="out",id=owner,data=data});
                            tty.Ack();
                        });
                    },delegate(int code,string error){
                        finished.WaitOne(1200);
                        app.UI(delegate{End(code==0?255:code,error,tty.StopReason??(!String.IsNullOrEmpty(error)?"local":Failure()),code);});
                    });
            });
        }
        void Receive(string[] f){
            if(closed)return;
            var id=f[0];
            if(id=="0"&&f[1]=="READY"&&!ready){
                ready=true;owner=null;tail="";
                foreach(string request in requests.Values)Send(request);
                foreach(string resize in pendingSizes.Values)Send(resize);
                pendingSizes.Clear();
                return;
            }
            if(!requests.ContainsKey(id)){
                return;
            }
            if(f[1]=="O")app.Post(new{op="out",id=id,data=f[2],shared=true});
            if(f[1]=="F"||f[1]=="M"||f[1]=="P"||f[1]=="H"||f[1]=="R")
                app.Post(new{op="event",id=id,name=f[1],data=f[2]});
            int code;
            if(f[1]=="X"&&Int32.TryParse(f[2],out code)){
                Remove(id);app.Post(new{op="exit",id=id,code=code,data="",reason="channel"});
            }
        }
        void Remove(string id){
            requests.Remove(id);pendingSizes.Remove(id);app.channels.Remove(id);
            if(requests.Count==0&&!choosing)idle.Start();
        }
        internal void Unpin(){
            choosing=false;
            if(requests.Count==0)idle.Start();
        }
        internal bool ConfirmHook(Msg m){
            if(!ready||!Valid(m.data,"(codex|claude) (on|off)"))return false;
            string tool=m.data.StartsWith("claude")?"Claude Code":"Codex";
            string action=m.data.EndsWith("on")?"啟用":"停用";
            string target=endpoint.Replace("|0","").Replace("|",":");
            return System.Windows.Forms.MessageBox.Show(app,
                "要在 "+target+" "+action+" "+tool+" 任務通知嗎？\n這會修改該遠端帳號的工具設定。",
                "Lantern · 遠端設定",System.Windows.Forms.MessageBoxButtons.YesNo,
                System.Windows.Forms.MessageBoxIcon.Question,System.Windows.Forms.MessageBoxDefaultButton.Button2)==System.Windows.Forms.DialogResult.Yes;
        }
        internal void Dispatch(Msg m){
            if(m.op=="files"&&ready&&m.data!=null&&m.data.Length<1100000)
                Send(m.id+" files "+Convert.ToBase64String(Encoding.UTF8.GetBytes(m.data)));
            if(m.op=="pulse"&&ready&&Valid(m.data,"[ma-]{1,2} [0-9]{1,16}"))Send(m.id+" pulse "+m.data);
            if(m.op=="hooks"&&ready&&Valid(m.data,"(codex|claude) (on|off)"))Send(m.id+" hooks "+m.data);
            if(m.op=="stop"){
                if(!ready&&m.id==owner){End(255,"","cancel");return;}
                if(ready)Send(m.id+" stop");
                Remove(m.id);
            }else if(m.op=="input"){
                if(!ready){if(m.id==owner)tty.Write(m.data);return;}
                Send(m.id+" input "+Convert.ToBase64String(Encoding.UTF8.GetBytes(m.data)));
            }else if(m.op=="resize"){
                int size=Dimensions(m);
                string resize=m.id+" resize "+(size&65535)+" "+(size>>16);
                if(ready)Send(resize);else pendingSizes[m.id]=resize;
            }
        }
        internal void End(int code,string error,string reason,int? transportCode=null){
            if(closed)return;
            Shutdown();
            foreach(string id in requests.Keys){
                app.channels.Remove(id);
                app.Post(new{op="exit",id=id,code=code,data=error,reason=reason,transportCode=transportCode,affected=requests.Count});
            }
        }
        internal void Shutdown(){
            if(closed)return;
            closed=true;app.logins.Remove(endpoint);
            idle.Dispose();outgoing.CompleteAdding();pipe.Dispose();tty.Stop();
        }
    }
    void SharedStart(Msg m,string args){
        Login conn;
        bool fresh=!logins.TryGetValue(Endpoint(m),out conn);
        if(fresh){
            conn=new Login(this,m);logins.Add(Endpoint(m),conn);
        }
        conn.Add(m);
        if(fresh)conn.Start(args);
    }
}
