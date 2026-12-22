using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using System.Collections.Generic;

sealed class Workspace {
    readonly string folder,path;
    const DataProtectionScope Scope=DataProtectionScope.CurrentUser;
    static readonly byte[] Purpose=Encoding.UTF8.GetBytes("Lantern workspace v1");
    internal bool Recovered;
    internal Workspace(string dir){folder=dir;path=Path.Combine(dir,"workspace.dat");}
    static string Validate(string text){
        var parser=new JavaScriptSerializer{MaxJsonLength=16777216};
        var data=parser.DeserializeObject(text) as Dictionary<string,object>;
        if(data==null||!data.ContainsKey("hosts")||!(data["hosts"] is object[])||
            !data.ContainsKey("order")||!(data["order"] is object[]))
            throw new InvalidDataException("工作區格式不正確");
        return text;
    }
    static string Read(string name){
        return Validate(Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(name),Purpose,Scope)));
    }
    static void Write(string name,string data,string backup){
        Validate(data);
        WriteBytes(name,Encoding.UTF8.GetBytes(data),backup);
    }
    static void WriteBytes(string name,byte[] data,string backup){
        string tmp=name+"."+Guid.NewGuid().ToString("N")+".tmp";
        try{
            byte[] bytes=ProtectedData.Protect(data,Purpose,Scope);
            using(var file=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                file.Write(bytes,0,bytes.Length);file.Flush(true);
            }
            if(!ProtectedData.Unprotect(File.ReadAllBytes(tmp),Purpose,Scope).SequenceEqual(data))
                throw new InvalidDataException("工作區加密驗證失敗");
            if(File.Exists(name))File.Replace(tmp,name,backup);
            else File.Move(tmp,name);
        }finally{if(File.Exists(tmp))File.Delete(tmp);}
    }
    internal void Save(string data){Write(path,data,path+".bak");}
    static string Legacy(string file){
        string text=File.ReadAllText(file);
        try{return Validate(text);}
        catch(ArgumentException){return null;}
        catch(InvalidOperationException){return null;}
        catch(InvalidDataException){return null;}
    }
    internal string Load(){
        Recovered=false;
        string old=Path.Combine(folder,"workspace.json");
        string backup=path+".bak";
        if(!File.Exists(path)&&!File.Exists(backup)){
            var sources=new[]{old,old+".bak",old+".tmp"}.Where(File.Exists).ToArray();
            if(sources.Length==0)return "";
            string source=sources.FirstOrDefault(file=>Legacy(file)!=null);
            if(source==null)throw new InvalidDataException("舊版工作區與備份無法讀取，已保留原始檔案。");
            Write(path,File.ReadAllText(source),null);
            Recovered=source!=old;
        }
        string text;
        try{text=Read(path);}
        catch(Exception){
            if(!File.Exists(backup))throw;
            text=Read(backup);
            Write(path,text,path+"."+Guid.NewGuid().ToString("N")+".recovery");
            Recovered=true;
        }
        // On migration, preserve every legacy copy before removing its plaintext.
        foreach(string suffix in new[]{".bak",".tmp",""}){
            string src=old+suffix;
            if(!File.Exists(src))continue;
            byte[] bytes=File.ReadAllBytes(src);
            string original=Legacy(src);
            if(original!=text){
                if(original!=null&&suffix==".bak"&&!File.Exists(backup))Write(backup,original,null);
                else WriteBytes(path+"."+Guid.NewGuid().ToString("N")+".recovery",bytes,null);
            }
            if(!File.Exists(backup))Write(backup,text,null);
            if(File.ReadAllBytes(src).SequenceEqual(bytes))File.Delete(src);
        }
        return text;
    }
}
