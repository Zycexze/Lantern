using System;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Threading;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
using System.Security.Principal;

// This helper owns a real console for OpenSSH's interactive login prompts.
// SSH stdin/stdout are separate pipes for the remote PTYs.
class Transport {
    [StructLayout(LayoutKind.Sequential)]
    struct Label {public IntPtr sid;public uint attributes;}
    [DllImport("advapi32.dll")]static extern bool OpenProcessToken(IntPtr process,uint access,out IntPtr token);
    [DllImport("advapi32.dll")]static extern bool SetTokenInformation(IntPtr token,int type,ref Label label,int length);
    [DllImport("kernel32.dll")]static extern bool CloseHandle(IntPtr handle);
    // Keep OpenSSH's normal access to the user's keys. Lower only the relay
    // after opening the authorized streams, before consuming remote output.
    static bool RestrictRelay(){
        IntPtr token;
        using(var self=Process.GetCurrentProcess())
            if(!OpenProcessToken(self.Handle,0x80,out token))return false;
        var sid=new SecurityIdentifier("S-1-16-4096");
        var bytes=new byte[sid.BinaryLength];
        sid.GetBinaryForm(bytes,0);
        var pin=GCHandle.Alloc(bytes,GCHandleType.Pinned);
        try{
            var label=new Label{sid=pin.AddrOfPinnedObject(),attributes=0x20};
            return SetTokenInformation(token,25,ref label,Marshal.SizeOf(typeof(Label))+bytes.Length);
        }finally{pin.Free();CloseHandle(token);}
    }
    [DllImport("kernel32.dll")]
    static extern bool GetNamedPipeServerProcessId(SafePipeHandle pipe,out uint pid);
    static int Main(string[] args) {
        uint expected,peer;
        if(args.Length<2||args.Length>3||!UInt32.TryParse(args[1],out expected)||expected==0)return 1;
        if(args.Length==3&&args[2]!="--self-test")return 1;
        string path=args.Length==3?Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"FakeSsh.exe"):
            Path.Combine(Environment.SystemDirectory,"OpenSSH","ssh.exe");
        using(var channel=new NamedPipeClientStream(".",args[0],PipeDirection.InOut,PipeOptions.Asynchronous)){
            channel.Connect(6000);
            if(!GetNamedPipeServerProcessId(channel.SafePipeHandle,out peer)||peer!=expected)return 1;
            using(var reader=new BinaryReader(channel,Encoding.UTF8,true)){
                string command=reader.ReadString();
                using(var child=Process.Start(new ProcessStartInfo(path,command){
                    UseShellExecute=false,RedirectStandardInput=true,RedirectStandardOutput=true
                })){
                    if(!RestrictRelay()){
                        try{child.Kill();}catch(InvalidOperationException){}
                        return 1;
                    }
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
