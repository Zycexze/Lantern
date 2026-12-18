using System;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Threading;

// This helper owns a real console for OpenSSH's interactive login prompts.
// SSH stdin/stdout are separate pipes for the remote PTYs.
class Transport {
    static int Main(string[] args) {
        using(var channel=new NamedPipeClientStream(".",args[0],PipeDirection.InOut,PipeOptions.Asynchronous)){
            channel.Connect(6000);
            using(var reader=new BinaryReader(channel,Encoding.UTF8,true)){
                string path=reader.ReadString();
                string command=reader.ReadString();
                using(var child=Process.Start(new ProcessStartInfo(path,command){
                    UseShellExecute=false,RedirectStandardInput=true,RedirectStandardOutput=true
                })){
                    var input=new Thread(delegate(){
                        try{
                            var sink=child.StandardInput.BaseStream;
                            byte[] buf=new byte[16384];int count;
                            while((count=channel.Read(buf,0,buf.Length))!=0){
                                sink.Write(buf,0,count);sink.Flush();
                            }
                        }
                        catch(IOException){}
                        catch(ObjectDisposedException){}
                        finally{try{if(!child.HasExited)child.Kill();}catch{}}
                    });
                    input.IsBackground=true;input.Start();
                    try{child.StandardOutput.BaseStream.CopyTo(channel);}
                    catch(IOException){try{child.Kill();}catch{}}
                    child.WaitForExit();return child.ExitCode;
                }
            }
        }
    }
}
