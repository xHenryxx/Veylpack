// Runs outside app\ and waits for the exact parent process to finish saving.
using System;
using System.IO;
using System.Threading;
using System.Diagnostics;
using System.Security.Cryptography;
using Microsoft.Win32;

static class Update {
 static readonly string Root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Veylpack");
 static readonly string Stage=Path.Combine(Root,"updates");
 static readonly string AppDir=Path.Combine(Root,"app");
 static readonly string App=Path.Combine(AppDir,"Veylpack.exe");
 static readonly string Previous=Path.Combine(Root,".previous");
 const string RegistryKey=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Veylpack";
 static bool Managed(string dir){
  return Directory.Exists(dir) && (File.GetAttributes(dir)&FileAttributes.ReparsePoint)==0 &&
   File.Exists(Path.Combine(dir,".veylpack-runtime")) && File.Exists(Path.Combine(dir,"Veylpack.exe"));
 }
 static string Digest(Stream s){
  using(var h=SHA256.Create())return BitConverter.ToString(h.ComputeHash(s)).Replace("-","").ToLowerInvariant();
 }
 static Process Start(string file,string args,string ticket){
  var info=new ProcessStartInfo(file,args);
  info.WorkingDirectory=Path.GetDirectoryName(file);
  info.UseShellExecute=false;
  info.EnvironmentVariables.Remove("VEYLPACK_UPDATE_TICKET");
  if(ticket!=null)info.EnvironmentVariables["VEYLPACK_UPDATE_TICKET"]=ticket;
  return Process.Start(info);
 }
 static int Main(string[] args){
  if(args.Length!=4||!Managed(AppDir)||!String.Equals(Path.GetDirectoryName(typeof(Update).Assembly.Location),Stage,StringComparison.OrdinalIgnoreCase))return 2;
  bool portable=args[2]=="portable";
  string payload=Path.Combine(Stage,portable?"Veylpack.exe":"Veylpack_Setup.exe");
  string launcher=Environment.GetEnvironmentVariable("VEYLPACK_PORTABLE");
  string ticket=Guid.NewGuid().ToString("N");
  string ready=Path.Combine(Stage,ticket+".ready");
  string backup=launcher+"."+ticket+".old";
  bool replaced=false,attempted=false;
  string old=File.ReadAllText(Path.Combine(AppDir,".veylpack-runtime"));
  string oldVersion=Registry.GetValue(@"HKEY_CURRENT_USER\"+RegistryKey,"DisplayVersion","") as string;
  try {
   try {
    using(var parent=Process.GetProcessById(int.Parse(args[0]))){
     if(!parent.WaitForExit(120000))return 3;
    }
   }catch(ArgumentException){}
   Thread.Sleep(650);
   using(var input=File.Open(payload,FileMode.Open,FileAccess.Read,FileShare.Read)){
    if(Digest(input)!=args[1])throw new Exception("Invalid update digest");
    if(portable){
     if(String.IsNullOrEmpty(launcher)||!Path.IsPathRooted(launcher)||launcher.StartsWith(@"\\")||
       Path.GetExtension(launcher).ToLowerInvariant()!=".exe"||launcher.StartsWith(Root+@"\",StringComparison.OrdinalIgnoreCase))
       throw new Exception("Unsupported portable location");
     using(var original=File.OpenRead(launcher))if(Digest(original)!=args[3])throw new Exception("Launcher changed");
     string temp=launcher+"."+ticket+".new";
     File.Copy(payload,temp);
     File.Replace(temp,launcher,backup);
     replaced=true;
    }
    attempted=true;
    using(var setup=Start(payload,"/S /UPDATE",null)){
     setup.WaitForExit();
     if(setup.ExitCode!=0)throw new Exception("Installer failed");
    }
   }
   if(!Managed(Previous)||!Managed(AppDir))throw new Exception("Missing rollback copy");
   using(var next=Start(App,"",ticket)){
    for(int n=0;n<900;n++){
     if(File.Exists(ready)){
      File.Delete(ready);
      try{File.Delete(payload);if(replaced)File.Delete(backup);}catch(IOException){}
      return 0;
     }
     if(next.WaitForExit(100))break;
    }
    if(!next.HasExited){next.Kill();next.WaitForExit();}
   }
   throw new Exception("New version failed to start");
  }catch(Exception e){
   File.WriteAllText(Path.Combine(Stage,"rollback.log"),DateTime.UtcNow.ToString("o")+" "+e.Message);
   if(replaced)File.Replace(backup,launcher,null);
   if(attempted && Managed(Previous) && File.ReadAllText(Path.Combine(Previous,".veylpack-runtime"))==old){
    if(Managed(AppDir))Directory.Move(AppDir,Path.Combine(Root,".failed-"+ticket));
    if(!Directory.Exists(AppDir))Directory.Move(Previous,AppDir);
    if(!portable&&!String.IsNullOrEmpty(oldVersion))Registry.SetValue(@"HKEY_CURRENT_USER\"+RegistryKey,"DisplayVersion",oldVersion);
   }
   File.WriteAllText(Path.Combine(Stage,"rejected"),args[1]);
   if(Managed(AppDir))Start(App,"",null);
   return 1;
  }
 }
}
