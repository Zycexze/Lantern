using System;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Threading;

class Loopback {
    static void Main(string[] argv){
        string address="LanternTest"+Guid.NewGuid().ToString("N");
        var pty=new Pty();
        var pipe=new NamedPipeServerStream(address,PipeDirection.InOut,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous);
        int prompts=0;
        var done=new ManualResetEvent(false);
        Pty.Worker(delegate{
            pipe.WaitForConnection();
            if(!pty.OwnsClient(pipe.SafePipeHandle))return;
            var script=Relay.Command("mux.py");
            using(var init=new BinaryWriter(pipe,Encoding.UTF8,true)){
                init.Write("-T -F none -o StrictHostKeyChecking=yes -o UserKnownHostsFile=bin/loopback_hosts -o PreferredAuthentications=password -p "+argv[0]+" fixture@127.0.0.1"+script);
            }
            var r=new StreamReader(pipe,Encoding.ASCII,false,32768,true);
            var w=new StreamWriter(pipe,Encoding.ASCII,32768,true){AutoFlush=true};
            if(r.ReadLine()!="0 READY 1")return;
            foreach(var line in new[]{"1 scan","2 attach","3 attach","4 attach","5 attach","6 shell"}){
                w.WriteLine(line);
                if(r.ReadLine()!=line.Split(' ')[0]+" OK")return;
            }
            done.Set();
            pipe.Dispose();
        });
        string output="";
        pty.Run(Path.GetFullPath("bin/Transport.exe"),address+" "+System.Diagnostics.Process.GetCurrentProcess().Id,120|(32<<16),delegate(byte[] b,int n){
            output+=Encoding.UTF8.GetString(b,0,n);
            if(output.Contains("password:")){
                output="";prompts++;pty.Write("test-fixture-only\r");
            }
            pty.Ack();
        },delegate(int code,string error){Console.WriteLine("prompts="+prompts+" status="+code+" "+error);});
        if(prompts!=1||!done.WaitOne(1000)){Console.WriteLine(output);Environment.Exit(1);}
    }
}
