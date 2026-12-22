using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Threading.Tasks;
using Windows.Foundation;
using Windows.Security.Credentials.UI;

static class Hello {
    [ComImport,Guid("39E050C3-4E74-441A-8DC0-B81104DF949C"),InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
    interface IVerifier {
        IAsyncOperation<UserConsentVerificationResult> RequestVerificationForWindowAsync(
            IntPtr window,[MarshalAs(UnmanagedType.HString)] string message,ref Guid iid);
    }
    static async Task<T> Wait<T>(IAsyncOperation<T> op){
        try{
            while(op.Status==AsyncStatus.Started)await Task.Delay(100);
            return op.GetResults();
        }finally{op.Close();}
    }
    internal static bool SupportsWindow(){
        try{return WindowsRuntimeMarshal.GetActivationFactory(typeof(UserConsentVerifier)) is IVerifier;}
        catch(Exception){return false;}
    }
    internal static async Task<bool> Verify(IntPtr window){
        if(await Wait(UserConsentVerifier.CheckAvailabilityAsync())!=UserConsentVerifierAvailability.Available)return false;
        var verifier=(IVerifier)WindowsRuntimeMarshal.GetActivationFactory(typeof(UserConsentVerifier));
        Guid iid=typeof(IAsyncOperation<UserConsentVerificationResult>).GUID;
        return await Wait(verifier.RequestVerificationForWindowAsync(window,"驗證身分以使用 Lantern",ref iid))==UserConsentVerificationResult.Verified;
    }
}
