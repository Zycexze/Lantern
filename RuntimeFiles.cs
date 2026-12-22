using System;
using System.IO;
using System.Collections.Generic;
using System.Security.Cryptography;

// The manifest is a resource of Lantern.exe, never a sidecar supplied at runtime.
sealed class RuntimeFiles:IDisposable {
    readonly List<FileStream> files=new List<FileStream>();
    public void Verify(string root){
        using(var manifest=typeof(RuntimeFiles).Assembly.GetManifestResourceStream("runtime.sha256")){
            if(manifest==null)throw new InvalidDataException("runtime.sha256");
            using(var lines=new StreamReader(manifest))
            using(var sha=SHA256.Create()){
                string line;
                while((line=lines.ReadLine())!=null){
                    if(line.Length<66||line[64]!=' ')throw new InvalidDataException("runtime.sha256");
                    string name=line.Substring(65);
                    string path=Path.Combine(root,name);
                    var f=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read);
                    files.Add(f);
                    string actual=BitConverter.ToString(sha.ComputeHash(f)).Replace("-","");
                    if(actual!=line.Substring(0,64))throw new InvalidDataException(name);
                }
            }
            if(files.Count==0)throw new InvalidDataException("runtime.sha256");
        }
    }
    public void Dispose(){
        foreach(var f in files)f.Dispose();
        files.Clear();
    }
}
