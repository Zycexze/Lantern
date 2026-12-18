using System;
using System.IO;
class ConfigCheck {
 static void Main(){
  var config=new SshConfig(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),".ssh"));
  config.Read();
  Console.WriteLine("Local config: {0} literal aliases. Warning: {1}", config.names.Count,config.warning.Length>0);
  var test=new SshConfig(Path.Combine(Environment.CurrentDirectory,"tests","fixtures"));
  test.Read();
  if(String.Join(",",test.names)!="one,two,third,other"||test.warning!="")throw new Exception("Unexpected host list");
  Console.WriteLine("PASS literal, include, cycle, wildcard, multiple aliases, duplicate");
 }
}
