using System;
using System.IO;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Linq;

// Literal host hints for display only. OpenSSH resolves actual connection settings.
internal sealed class SshConfig {
    readonly string folder;
    readonly HashSet<string> visited=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    readonly HashSet<string> seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    internal readonly List<string> names=new List<string>();
    internal readonly Dictionary<string,Dictionary<string,string>> hints=new Dictionary<string,Dictionary<string,string>>(StringComparer.OrdinalIgnoreCase);
    internal string warning="";
    internal SshConfig(string sshFolder){folder=Path.GetFullPath(sshFolder);}
    internal void Read(){
        string path=Path.Combine(folder,"config");
        if(!File.Exists(path)){warning="找不到 ~/.ssh/config，可手動新增主機。";return;}
        ReadFile(path);
    }
    void ReadFile(string path){
        if(!visited.Add(path))return;
        try{
            if(visited.Count>100||new FileInfo(path).Length>1048576){warning="部分設定檔超過讀取上限。";return;}
            Parse(File.ReadLines(path));
        }catch(Exception){warning="部分 SSH 設定檔無法讀取。";}
    }
    void Include(string spec){
        try{
            spec=spec.Replace('/','\\');
            if(spec.StartsWith(@"~\.ssh\",StringComparison.OrdinalIgnoreCase))spec=spec.Substring(7);
            int slash=spec.LastIndexOf('\\');
            string dir=slash<0?"":spec.Substring(0,slash);
            if(dir==null||spec.StartsWith("\\")||spec.Contains(":")||dir.IndexOfAny(new[]{'*','?'})>=0)throw new IOException();
            string local=Path.GetFullPath(Path.Combine(folder,dir));
            if(!local.Equals(folder,StringComparison.OrdinalIgnoreCase)&&!local.StartsWith(folder+"\\",StringComparison.OrdinalIgnoreCase))throw new IOException();
            foreach(var f in Directory.EnumerateFiles(local,spec.Substring(slash+1)).OrderBy(x=>x).Take(101)){
                if((File.GetAttributes(f)&FileAttributes.ReparsePoint)==0)ReadFile(f);
            }
        }catch(Exception){warning="部分 Include 未載入，可手動輸入別名。";}
    }
    internal void Parse(IEnumerable<string> lines){
        var block=new List<string>();
        foreach(string line in lines){
            var field=Regex.Match(line,@"^\s*(HostName|User|Port|Match)(?:\s*=\s*|\s+)(.*)$",RegexOptions.IgnoreCase);
            if(field.Success){
                string key=field.Groups[1].Value.ToLowerInvariant();
                if(key=="match")block.Clear();
                var value=field.Groups[2].Value.Split('#')[0].Trim().Trim('"');
                if(Regex.IsMatch(value,@"^[a-zA-Z0-9_.:-]+$"))foreach(var alias in block)
                    if(!hints[alias].ContainsKey(key))hints[alias][key]=value;
                continue;
            }
            var match=Regex.Match(line,@"^\s*(Host|Include)(?:\s*=\s*|\s+)(.+)$",RegexOptions.IgnoreCase);
            if(!match.Success)continue;
            block.Clear();
            foreach(Match part in Regex.Matches(match.Groups[2].Value,"\"([^\"]*)\"|([^\\s#]+)|#.*")){
                if(part.Value.StartsWith("#"))break;
                var value=part.Groups[1].Success?part.Groups[1].Value:part.Value;
                if(match.Groups[1].Value.Equals("Include",StringComparison.OrdinalIgnoreCase)){Include(value);continue;}
                if(Regex.IsMatch(value,@"\A[a-zA-Z0-9_][a-zA-Z0-9_.:-]{0,253}\z")){
                    if(seen.Add(value)){names.Add(value);hints[value]=new Dictionary<string,string>();}
                    block.Add(value);
                }
            }
        }
    }
}
