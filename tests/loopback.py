import zlib,socket,sys,threading,subprocess,pathlib,base64,shlex
sys.path.insert(0,"vendor/loopback")
import paramiko
key=paramiko.RSAKey.generate(2048)
sock=socket.socket()
sock.bind(('127.0.0.1',0))
port=sock.getsockname()[1]
sock.listen(1)
sock.settimeout(12)
pathlib.Path("bin/loopback_hosts").write_text(f"[127.0.0.1]:{port} ssh-rsa {key.get_base64()}\n")
connected=threading.Event()
class Fixture(paramiko.ServerInterface):
    calls=0
    def get_allowed_auths(self,user):return 'password'
    def check_auth_password(self,user,pw):
        self.calls+=1
        return paramiko.AUTH_SUCCESSFUL if user=='fixture' and pw=='test-fixture-only' else paramiko.AUTH_FAILED
    def check_channel_request(self,kind,channel):return paramiko.OPEN_SUCCEEDED
    def check_channel_exec_request(self,channel,command):
        parts=shlex.split(command.decode())
        assert zlib.decompress(base64.b64decode(parts[-1].split('"')[1]),-15)==pathlib.Path('mux.py').read_bytes()
        connected.set()
        return True
process=subprocess.Popen(['bin/Loopback.exe',str(port)])
transport=paramiko.Transport(sock.accept()[0])
transport.add_server_key(key)
fixture=Fixture()
transport.start_server(server=fixture)
channel=transport.accept(10)
assert channel and connected.wait(4)
channel.settimeout(6)
channel.sendall(b'0 READY 1\n')
stream=channel.makefile('rb')
for i,op in enumerate(['scan']+['attach']*4+['shell'],1):
    assert stream.readline().strip()==f'{i} {op}'.encode()
    channel.sendall(f'{i} OK\n'.encode())
channel.send_exit_status(0)
channel.close()
transport.close()
assert process.wait(6)==0 and fixture.calls==1
print('PASS Windows OpenSSH password prompt x1, relay command, scan, 4 attach requests and shell')
