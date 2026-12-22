using System;
using System.Text;
using System.Threading;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
using System.Collections.Concurrent;
using System.ComponentModel;

sealed class Pty {
    [StructLayout(LayoutKind.Sequential)]
    struct Startup {
        public int cb;
        public IntPtr reserved, desktop, title;
        public int x,y,xs,ys,xc,yc,fill,flags;
        public short show, reserved2;
        public IntPtr pad, input, output, error, attrs;
    }
    struct Info { public IntPtr process,thread; public int pid,tid; }
    const string K="kernel32.dll";
    [StructLayout(LayoutKind.Sequential)]
    struct JobLimits {
        public long processTime,jobTime;
        public uint flags;
        public UIntPtr minimum,maximum;
        public uint active;
        public UIntPtr affinity;
        public uint priority,scheduling;
        public ulong reads,writes,other,readBytes,writeBytes,otherBytes;
        public UIntPtr processMemory,jobMemory,peakProcess,peakJob;
    }
    [DllImport(K,SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr attributes,string name);
    [DllImport(K,SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job,int type,ref JobLimits limits,int size);
    [DllImport(K,SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
    [DllImport(K,SetLastError=true)] static extern uint ResumeThread(IntPtr thread);
    [DllImport(K,SetLastError=true)] static extern bool CreatePipe(out IntPtr read,out IntPtr write,IntPtr sa,int size);
    [DllImport(K)] static extern int CreatePseudoConsole(int size,IntPtr r,IntPtr w,int flags,out IntPtr pc);
    [DllImport(K)] static extern int ResizePseudoConsole(IntPtr pc,int size);
    [DllImport(K)] static extern void ClosePseudoConsole(IntPtr pc);
    [DllImport(K,SetLastError=true)] static extern bool InitializeProcThreadAttributeList(IntPtr a,int n,int flags,ref IntPtr bytes);
    [DllImport(K,SetLastError=true)] static extern bool UpdateProcThreadAttribute(IntPtr a,int flags,IntPtr key,IntPtr val,IntPtr size,IntPtr p,IntPtr q);
    [DllImport(K)] static extern void DeleteProcThreadAttributeList(IntPtr a);
    [DllImport(K,CharSet=CharSet.Unicode,SetLastError=true)] static extern bool CreateProcess(string path,StringBuilder cmd,IntPtr sa,IntPtr ta,bool inherit,int flags,IntPtr env,string cwd,ref Startup s,out Info pi);
    [DllImport(K)] static extern bool CloseHandle(IntPtr h);
    [DllImport(K)] static extern bool TerminateProcess(IntPtr h,int code);
    [DllImport(K)] static extern uint WaitForSingleObject(IntPtr h,uint ms);
    [DllImport(K)] static extern uint GetProcessId(IntPtr process);
    [DllImport(K)] static extern bool GetNamedPipeClientProcessId(SafePipeHandle pipe,out uint pid);
    internal bool OwnsClient(SafePipeHandle pipe){
        uint peer;
        if(!GetNamedPipeClientProcessId(pipe,out peer)||peer==0)return false;
        lock(gate){
            return !stopped && proc!=IntPtr.Zero && GetProcessId(proc)==peer &&
                WaitForSingleObject(proc,0)==258; // WAIT_TIMEOUT means still running.
        }
    }
    [DllImport(K)] static extern bool GetExitCodeProcess(IntPtr h,out uint code);
    readonly object gate=new object();
    readonly BlockingCollection<byte[]> inputs=new BlockingCollection<byte[]>(512);
    readonly Semaphore credits=new Semaphore(8,8);
    IntPtr console,proc;
    volatile bool stopped;
    int size;
    public static void Worker(ThreadStart action) {new Thread(action){IsBackground=true}.Start();}
    static void Check(bool ok){ if(!ok)throw new Win32Exception(); }
    static void Release(ref IntPtr h){if(h!=IntPtr.Zero)CloseHandle(h);h=IntPtr.Zero;}
    static FileStream StreamFor(ref IntPtr h,FileAccess access){
        var handle=new SafeFileHandle(h,true);h=IntPtr.Zero;
        return new FileStream(handle,access,4096,false);
    }
    public void Ack(){try{credits.Release();}catch(SemaphoreFullException){}}
    public volatile string StopReason;
    public void Write(string data){if(!stopped && !inputs.TryAdd(Encoding.UTF8.GetBytes(data))){StopReason="queue";Stop();}}
    public void Resize(int dimensions){
        Interlocked.Exchange(ref size,dimensions);
        Worker(delegate {lock(gate) if(console!=IntPtr.Zero && !stopped)ResizePseudoConsole(console,size);});
    }
    public void Stop(){
        stopped=true;
        Worker(delegate {lock(gate) if(proc!=IntPtr.Zero)TerminateProcess(proc,255);});
    }
    public void Run(string path,string args,int dimensions,Action<byte[],int> send,Action<int,string> done){
        IntPtr job=IntPtr.Zero;
        IntPtr r=IntPtr.Zero,w=IntPtr.Zero,rin=IntPtr.Zero,wout=IntPtr.Zero,list=IntPtr.Zero,bytes=IntPtr.Zero;
        FileStream input=null,output=null;
        bool initialized=false;
        uint code=255;string error="";
        try {
            // Each login owns its process tree, including any SSH proxy children.
            job=CreateJobObject(IntPtr.Zero,null);
            Check(job!=IntPtr.Zero);
            var limits=new JobLimits{flags=0x2000}; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            Check(SetInformationJobObject(job,9,ref limits,Marshal.SizeOf(typeof(JobLimits))));
            Check(CreatePipe(out rin,out w,IntPtr.Zero,0));
            Check(CreatePipe(out r,out wout,IntPtr.Zero,0));
            Marshal.ThrowExceptionForHR(CreatePseudoConsole(dimensions,rin,wout,0,out console));
            Release(ref rin);Release(ref wout);
            InitializeProcThreadAttributeList(IntPtr.Zero,1,0,ref bytes);
            list=Marshal.AllocHGlobal(bytes);
            Check(InitializeProcThreadAttributeList(list,1,0,ref bytes));initialized=true;
            Check(UpdateProcThreadAttribute(list,0,(IntPtr)0x20016,console,(IntPtr)IntPtr.Size,IntPtr.Zero,IntPtr.Zero));
            var si=new Startup{cb=Marshal.SizeOf(typeof(Startup)),attrs=list};
            Info pi;
            lock(gate){
                if(stopped)return;
                Check(CreateProcess(path,new StringBuilder("\""+path+"\" "+args),IntPtr.Zero,IntPtr.Zero,false,0x80000|4,IntPtr.Zero,null,ref si,out pi));
                proc=pi.process;
                try{
                    Check(AssignProcessToJobObject(job,proc));
                    Check(ResumeThread(pi.thread)!=UInt32.MaxValue);
                }catch{TerminateProcess(proc,1);throw;}
                finally{CloseHandle(pi.thread);}
            }
            input=StreamFor(ref w,FileAccess.Write);
            output=StreamFor(ref r,FileAccess.Read);
            Worker(delegate{
                using(input)try{
                    foreach(var data in inputs.GetConsumingEnumerable()){
                        if(stopped)break;
                        input.Write(data,0,data.Length);input.Flush();
                    }
                }catch(IOException){StopReason="pipe";Stop();}
            });
            // Drain concurrently while ClosePseudoConsole emits its last frame.
            Worker(delegate{
                try{
                    byte[] buf=new byte[32768];int n;
                    while((n=output.Read(buf,0,buf.Length))>0){
                        while(!stopped && !credits.WaitOne(100)){}
                        if(!stopped)send(buf,n);
                    }
                }catch(IOException){}finally{output.Dispose();drained.Set();}
            });
            WaitForSingleObject(proc,0xffffffff);
            GetExitCodeProcess(proc,out code);
        }catch(Exception ex){error=ex.Message;}
        finally{
            inputs.CompleteAdding();
            if(initialized)DeleteProcThreadAttributeList(list);
            if(list!=IntPtr.Zero)Marshal.FreeHGlobal(list);
            Release(ref r);Release(ref w);Release(ref rin);Release(ref wout);
            lock(gate){
                Release(ref job);
                Release(ref proc);
                if(console!=IntPtr.Zero)ClosePseudoConsole(console);
                console=IntPtr.Zero;
            }
            if(output!=null)drained.WaitOne();
            stopped=true;
            done((int)code,error);
        }
    }
    readonly ManualResetEvent drained=new ManualResetEvent(false);
}
