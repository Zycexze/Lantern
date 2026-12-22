using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO.Pipes;
using System.Drawing;

class Guards {
    static readonly Type app=Assembly.LoadFrom(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"Lantern.exe")).GetType("Lantern",true);
    static object Call(string method,params object[] args){
        return app.GetMethod(method,BindingFlags.Static|BindingFlags.NonPublic).Invoke(null,args);
    }
    static string[] Read(string input,int max){
        using(var reader=new StringReader(input))
            return ((IEnumerable<string>)Call("Frames",reader,max)).ToArray();
    }
    static void Verify(string root,Type expectedError){
        var type=app.Assembly.GetType("RuntimeFiles",true);
        using(var guard=(IDisposable)Activator.CreateInstance(type)){
            try{type.GetMethod("Verify").Invoke(guard,new object[]{root});}
            catch(TargetInvocationException ex){
                if(ex.InnerException.GetType()==expectedError)return;
                throw;
            }
            if(expectedError!=null)throw new Exception("Invalid build accepted");
        }
    }
    static void RuntimeChecks(){
        Verify(AppDomain.CurrentDomain.BaseDirectory,null);
        string dir=Path.Combine(Path.GetTempPath(),"LanternCheck-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        string fixture=Path.Combine(dir,"Transport.exe");
        try{
            Verify(dir,typeof(FileNotFoundException));
            File.WriteAllText(fixture,"test fixture");
            Verify(dir,typeof(InvalidDataException));
        }finally{
            File.Delete(fixture);
            Directory.Delete(dir);
        }
        string address="LanternCheck-"+Guid.NewGuid().ToString("N");
        using(var pipe=new NamedPipeServerStream(address,PipeDirection.InOut,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous)){
            var connected=pipe.BeginWaitForConnection(null,null);
            var start=new ProcessStartInfo(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"Transport.exe"),address+" 4294967295 --self-test"){
                CreateNoWindow=true,UseShellExecute=false
            };
            using(var helper=Process.Start(start)){
                if(!connected.AsyncWaitHandle.WaitOne(6000))throw new Exception("Helper did not connect");
                pipe.EndWaitForConnection(connected);
                if(!helper.WaitForExit(4000)||helper.ExitCode!=1)throw new Exception("Expected server identity rejection");
            }
        }
        Console.WriteLine("PASS runtime manifest, missing and changed files, incorrect pipe server");
    }
    static void WorkspaceChecks(){
        string dir=Path.Combine(Path.GetTempPath(),"LanternWorkspace-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        string plain=Path.Combine(dir,"workspace.json"),encrypted=Path.Combine(dir,"workspace.dat");
        const string data="{\"hosts\":[{\"host\":\"private-fixture\"}],\"order\":[]}";
        try{
            File.WriteAllText(plain,data);
            File.WriteAllText(plain+".bak",data.Replace("fixture","backup"));
            var store=new Workspace(dir);
            File.WriteAllText(plain+".tmp","{\"private-fixture");
            if(store.Load()!=data||File.Exists(plain)||File.Exists(plain+".bak"))throw new Exception("Migration failed");
            foreach(string file in Directory.GetFiles(dir))
                if(File.ReadAllText(file).Contains("private-"))throw new Exception("Plaintext workspace");
            store.Save(data.Replace("fixture","updated"));
            if(!store.Load().Contains("updated"))throw new Exception("Encrypted save");
            File.WriteAllText(encrypted,"unreadable");
            if(store.Load()!=data||!store.Recovered)throw new Exception("Encrypted recovery");
            File.Delete(encrypted);
            File.Delete(encrypted+".bak");
            File.WriteAllText(plain,"{");
            File.WriteAllText(plain+".bak",data);
            if(store.Load()!=data||!store.Recovered||File.Exists(plain)||store.Load()!=data)
                throw new Exception("Legacy backup recovery");
            if(!(bool)Call("NeedsConfirmation","a\nb")||(bool)Call("NeedsConfirmation","中文"))throw new Exception("Paste policy");
            if(!(bool)Call("Idle",300000u,0u,5)||(bool)Call("Idle",32u,UInt32.MaxValue-20,5))throw new Exception("Idle policy");
        }finally{
            foreach(string file in Directory.GetFiles(dir))File.Delete(file);
            Directory.Delete(dir);
        }
        Console.WriteLine("PASS DPAPI migration, encrypted backup recovery, idle and paste policies");
    }
    [STAThread] static void Main(){
        var hello=app.Assembly.GetType("Hello",true);
        Console.WriteLine("Hello window API available: "+hello.GetMethod("SupportsWindow",BindingFlags.NonPublic|BindingFlags.Static).Invoke(null,null));
        WorkspaceChecks();
        var monitor=new Rectangle(-1600,-100,1600,900);
        foreach(var point in new[]{new Point(-1599,-90),new Point(-18,790),new Point(-900,50)}){
            var bounds=(Rectangle)Call("FloatBounds",monitor,point,new Size(960,640));
            if(!monitor.Contains(bounds)||!bounds.Contains(point))throw new Exception("Drop bounds");
        }
        RuntimeChecks();
        string block=new string('a',32768);
        if(!Read(block+"\nx\r\ny\n",block.Length).SequenceEqual(new[]{block,"x","y"}))
            throw new Exception("Record boundary");
        foreach(string input in new[]{block+"x\n","incomplete"}){
            try{Read(input,block.Length);throw new Exception("Invalid record accepted");}
            catch(InvalidDataException){}
        }
        foreach(var pair in new Dictionary<string,string>{
            {"notes.md","notes.md"},{"..","download"},{"NUL.txt","_NUL.txt"},
            {"file\u202ename.txt","filename.txt"},{"a/b:c","a_b_c"},{"LPT1.","_LPT1"}}){
            if((string)Call("SuggestedName",pair.Key)!=pair.Value)throw new Exception("Download name");
        }
        Console.WriteLine("PASS bounded relay records, incomplete records, download names");
    }
}
