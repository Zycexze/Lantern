using System;
using System.Text;
using System.IO;
class FakeSsh {
 static void Output(string id,string data){Console.WriteLine(id+" O "+Convert.ToBase64String(Encoding.UTF8.GetBytes(data)));}
 static int Main(string[] args){
  string command=args[args.Length-1],host=args[args.Length-2];
  if(!command.Contains("python3"))return 1;
  if(host=="delayed")System.Threading.Thread.Sleep(900);
  var uploaded=new System.Collections.Generic.HashSet<string>();
  Console.WriteLine("0 READY 1");
  for(string line;(line=Console.ReadLine())!=null;){
   string[] f=line.Split(' ');string id=f[0];
   switch(f[1]){
   case "pulse":
    Console.WriteLine(id+" P "+f[3]);break;
   case "files":{
    var json=new System.Web.Script.Serialization.JavaScriptSerializer();
    var req=json.Deserialize<System.Collections.Generic.Dictionary<string,object>>(Encoding.UTF8.GetString(Convert.FromBase64String(f[2])));
    object response;
    if((string)req["op"]=="selectionHistory"){
      response=new{seq=req["seq"],history=new[]{"earlier","history A","history B","history C"}};
    }else if((string)req["op"]=="list"){
      var list=new System.Collections.Generic.List<object>();
      foreach(var name in new[]{"src","public","tests","docs",".github",".gitignore","README.md","package.json","tsconfig.json","vite.config.ts","開發筆記.md"})
       list.Add(new object[]{name,!name.Contains(".")||name==".github",false,"1"});
      foreach(var item in uploaded)list.Add(new object[]{item,false,false,"upload"});
      response=new{seq=req["seq"],path="/work/web-app",items=list};
    }else if((string)req["op"]=="mkdir"){
      uploaded.Add(((string)req["path"]).Substring("/work/web-app/".Length));
      response=new{seq=req["seq"]};
    }else if((string)req["op"]=="create"){
      var name=(string)req["path"];
      var bytes=Convert.FromBase64String((string)req["data"]);
      if(name.EndsWith("/large.bin")){
       if((bool)req["more"]){
        if(bytes.Length!=524288)return 5;
        response=new{seq=req["seq"],part="upload",stamp="1"};
        Console.WriteLine(id+" F "+Convert.ToBase64String(Encoding.UTF8.GetBytes(json.Serialize(response))));
        break;
       }
       if((int)req["offset"]!=524288||bytes.Length!=3||(string)req["part"]!="upload")return 6;
      }else if(!name.StartsWith("/work/web-app/")||Encoding.UTF8.GetString(bytes)!="hello")return 2;
      uploaded.Add(name.Substring("/work/web-app/".Length));
      response=new{seq=req["seq"],version="upload"};
    }else if((string)req["op"]=="delete"){
      if((string)req["version"]!="upload"||!uploaded.Remove(((string)req["path"]).Substring("/work/web-app/".Length)))return 3;
      response=new{seq=req["seq"]};
    }else if((string)req["op"]=="read"&&((string)req["path"]).EndsWith("/large.bin")){
      byte[] block=(int)req["offset"]==0?new byte[524288]:new byte[]{42,43,44};
      response=new{seq=req["seq"],version="upload",size=524291,data=Convert.ToBase64String(block)};
    }else if((string)req["op"]=="read"){
      var text=Encoding.UTF8.GetBytes("# Web App\n\n## Local development\n\nInstall dependencies and start the development server.\n\n    npm ci\n    npm run dev\n\n## Tests\n\n    npm test\n\n## Production build\n\n    npm run build\n");
      response=new{seq=req["seq"],version="1",size=text.Length,data=Convert.ToBase64String(text)};
    }else response=new{seq=req["seq"],version="2"};
    Console.WriteLine(id+" F "+Convert.ToBase64String(Encoding.UTF8.GetBytes(json.Serialize(response))));
    break;
   }
   case "resize":
    int cols=int.Parse(f[2]),rows=int.Parse(f[3]);
    Output(id,"\x1b[2J\x1b[Hconnected "+host+" process "+System.Diagnostics.Process.GetCurrentProcess().Id+
      "\r\nPTY "+cols+"x"+rows+"\r\n\x1b" + "7\x1b["+rows+";1H\x1b[48;5;28;97m"+
      (" [tmux]  "+host+"  |  "+cols+" x "+rows).PadRight(cols)+"\x1b[0m\x1b"+"8");break;
   case "create":
    Output(id,"LTN_NEW:123_$9_999:END\r\nLTN_CREATED\r\n");
    Console.WriteLine(id+" X 0");break;
   case "scan":
    Output(id,"process "+System.Diagnostics.Process.GetCurrentProcess().Id+"\r\n");
    if(host=="four")Output(id,"LTN:123_$3_333:1:0:data:END\r\nLTN:123_$4_444:1:0:logs:END\r\n");
    Output(id,"LTN:123_$1_111:2:0:api:END\r\nLTN:123_$2_222:1:0:web:END\r\nLTN_DONE\r\n");
    Console.WriteLine(id+" X 0");break;
   case "resume":
    Console.WriteLine(id+" R "+Convert.ToBase64String(Encoding.UTF8.GetBytes("{\"key\":\"122_$8_999\",\"name\":\"fixture\"}")));
    goto case "attach";
   case "shell":
   case "attach":
    if(host=="delayed"){
     Output(id,"initial dimensions "+f[2]+"x"+f[3]+"\r\n");break;
    }
    if(host=="gone"){Console.WriteLine(id+" X 42");break;}
    Output(id,"LTN_READY\r\nconnected "+host+" process "+System.Diagnostics.Process.GetCurrentProcess().Id+"\r\n");break;
   case "input":
    string data=Encoding.UTF8.GetString(Convert.FromBase64String(f[2])).Trim();
    // Consume SGR mouse reports like a mouse-aware program, without echoing them.
    if(data.StartsWith("\x1b[<"))break;
    if(data=="silent-drop")return 255;
    if(data=="drop"){
      Console.Error.WriteLine("ssh: private-test-endpoint: Connection reset by peer");
      return 255;
    }
    if(data=="log")for(int i=0;i<1000;i++)Output(id,"background line "+i+"\r\n");
    Output(id,host+" received "+data+"\r\n");break;
   }
  }
  return 0;
 }
}

