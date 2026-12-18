import base64, os, sys, selectors, struct, fcntl, termios, subprocess, signal, re
import json, time, pathlib, tempfile, shutil, shlex, pwd

home = pathlib.Path.home()
folder = home / '.local' / 'state' / 'lantern'
targets = {}
identity = pwd.getpwuid(os.getuid()).pw_name

# This script is only written on explicit user opt-in. No prompts or tool output are retained.
hook_source = r'''import json, os, sys, re, subprocess, tempfile, time
from pathlib import Path

def main():
    event = json.load(sys.stdin)
    if event.get('agent_id') or event.get('subagent_id'):
        return
    key = os.environ.get('LANTERN_JOB', '')
    if os.environ.get('TMUX_PANE') and os.environ.get('TMUX'):
        key = subprocess.check_output(['tmux','display-message','-p','-t',os.environ['TMUX_PANE'],
            '#{pid}_#{session_id}_#{session_created}_#{pane_id}'],timeout=2).decode().strip()
    if not re.fullmatch(r'\d+_\$\d+_\d+_%\d+|[a-f0-9-]{36}',key):
        return
    sid = event.get('session_id','')
    cwd = event.get('cwd','')
    if not re.fullmatch(r'[a-zA-Z0-9_-]{6,128}',sid) or not os.path.isabs(cwd):
        return
    kind = event['hook_event_name']
    state = {'SessionStart':'idle','UserPromptSubmit':'running','PermissionRequest':'waiting',
             'PostToolUse':'running','Stop':'done','StopFailure':'failed','SessionEnd':'ended'}.get(kind)
    if kind == 'Notification' and event.get('notification_type') in ('permission_prompt','elicitation_dialog'):
        state = 'waiting'
    if not state:
        return
    dest = Path(__file__).parent/(key+'.json')
    try:
        before=json.loads(dest.read_text())
    except (ValueError,OSError):
        before={}
    now=time.time()
    start = before.get('start',now) if before.get('sid')==sid and kind not in ('UserPromptSubmit','SessionStart') else now
    if kind=='SessionEnd' and before.get('sid') not in (None,sid):
        return
    record=dict(tool=sys.argv[1],sid=sid,cwd=cwd,state=state,start=start,at=now)
    with tempfile.NamedTemporaryFile('w',dir=str(dest.parent),delete=False) as out:
        json.dump(record,out)
    os.replace(out.name,str(dest))

try:
    main()
except Exception:
    pass
'''

def atomic(path, text):
    with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=str(path.parent), delete=False) as f:
        f.write(text)
    os.replace(f.name,str(path))

def configure(tool, enable):
    if tool not in ('codex','claude'):
        raise ValueError('Unknown CLI')
    root = pathlib.Path(os.environ.get('CODEX_HOME',home/'.codex')) if tool=='codex' else pathlib.Path(os.environ.get('CLAUDE_CONFIG_DIR',home/'.claude'))
    path = root / ('hooks.json' if tool=='codex' else 'settings.json')
    if not root.is_absolute() or path.is_symlink() or folder.is_symlink():
        raise ValueError('Unsupported configuration path')
    if not path.exists() and not enable:
        return str(path)
    original = path.read_text(encoding='utf-8') if path.exists() else '{}'
    cfg = json.loads(original)
    hooks = cfg.setdefault('hooks',{})
    script = folder / 'events.py'
    command = 'python3 '+shlex.quote(str(script))+' '+tool
    item = {'hooks':[{'type':'command','command':command}]}
    events = ['SessionStart','UserPromptSubmit','PermissionRequest','PostToolUse','Stop']
    if tool=='claude':
        events += ['StopFailure','SessionEnd','Notification']
    for event in events:
        entries = [x for x in hooks.get(event,[]) if x!=item]
        if enable:
            entries.append(item)
        if entries:
            hooks[event]=entries
        else:
            hooks.pop(event,None)
    if enable:
        folder.mkdir(parents=True,mode=0o700,exist_ok=True)
        root.mkdir(parents=True,mode=0o700,exist_ok=True)
        if script.exists() and script.read_text()!=hook_source:
            raise ValueError('Existing events.py differs; check it before replacing')
        atomic(script,hook_source)
    if path.exists():
        atomic(path.with_name(path.name+'.lantern-backup'),original)
    atomic(path,json.dumps(cfg,ensure_ascii=False,indent=2)+'\n')
    return str(path)

def packet(key, kind, obj):
    emit(key,kind,base64.b64encode(json.dumps(obj).encode()).decode())

def counters():
    report={}
    try:
        cpu=list(map(int,pathlib.Path('/proc/stat').read_text().splitlines()[0].split()[1:9]))
        report.update(total=sum(cpu),idle=cpu[3]+cpu[4])
        mem={line.split(':')[0]:int(line.split()[1]) for line in pathlib.Path('/proc/meminfo').read_text().splitlines()}
        report.update(ram=mem['MemTotal'],used=mem['MemTotal']-mem['MemAvailable'])
        net=[line.split(':')[1].split() for line in pathlib.Path('/proc/net/dev').read_text().splitlines()[2:] if line.split(':')[0].strip()!='lo']
        report.update(rx=sum(int(x[0]) for x in net),tx=sum(int(x[8]) for x in net))
    except (ValueError,OSError,KeyError):
        pass
    if shutil.which('nvidia-smi'):
        try:
            vals=subprocess.check_output(['nvidia-smi','--query-gpu=utilization.gpu','--format=csv,noheader,nounits'],stderr=subprocess.DEVNULL,timeout=1).splitlines()
            report['gpu']=round(sum(int(v) for v in vals)/len(vals))
        except Exception:
            pass
    return report

def foreground(root, proc=pathlib.Path('/proc')):
    """Only consider the foreground group on this specific pane's controlling tty."""
    root = str(root)
    if not root.isdecimal():
        return []
    def stat(pid):
        # comm may itself contain spaces or closing parentheses.
        raw=(proc/pid/'stat').read_text(errors='replace').rsplit(') ',1)[1].split()
        return raw[2],raw[4],raw[5],int(raw[19])
    try:
        _,tty,group,_=stat(root)
        if tty=='0' or int(group)<=0:
            return []
        uptime=float((proc/'uptime').read_text().split()[0])
        tick=os.sysconf('SC_CLK_TCK')
    except (OSError,ValueError,IndexError,AttributeError):
        return []
    queue=[root]
    if group!=root:
        queue.append(group)
    seen=set()
    found=[]
    while queue and len(seen)<64:
        pid=queue.pop(0)
        if pid in seen or not pid.isdecimal():
            continue
        seen.add(pid)
        folder=proc/pid
        try:
            pg,device,fg,start=stat(pid)
            if device!=tty or fg!=group or (pid!=root and pg!=group):
                continue
            if pg==group:
                found.append((folder,time.time()-uptime+start/tick))
            children=(folder/'task'/pid/'children').read_text().split()
            queue.extend(children[:64])
        except (OSError,ValueError,IndexError):
            continue
    return found

def process_conversation(processes):
    uuid=r'[a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12}'
    claude=pathlib.Path(os.environ.get('CLAUDE_CONFIG_DIR',home/'.claude'))
    matches={}
    detected=set()
    for path,started in processes:
        pid=path.name
        try:
            cwd=os.readlink(path/'cwd')
            command=(path/'comm').read_text(errors='replace').strip()
        except OSError:
            continue
        # Limit argv to the executable / launcher name. Never persist command lines.
        try:
            with (path/'cmdline').open('rb') as args:
                head=args.read(2048).decode(errors='replace').split('\0')[:2]
        except OSError:
            head=[]
        names=[command]+[os.path.basename(v) for v in head[:1]]
        if any(n in ('node','nodejs','bun') for n in names):
            names.extend(os.path.basename(v) for v in head[1:])
        tool=next((t for t in ('claude','codex') if any(n==t or n==t+'.js' or n.startswith(t+'-') for n in names)),None)
        try:
            registry=claude/'sessions'/(pid+'.json')
            if not registry.is_symlink() and registry.is_file() and registry.stat().st_size<65536:
                item=json.loads(registry.read_text(encoding='utf-8'))
                sid=item.get('sessionId','')
                began=float(item.get('startedAt') or 0)
                if began>1e11:
                    began/=1000
                if (str(item.get('pid'))==pid and (not began or began>=started-2) and registry.stat().st_mtime>=started-2
                        and isinstance(sid,str) and re.fullmatch(uuid,sid)
                        and item.get('kind','interactive')=='interactive'
                        and tool!='codex' and (tool=='claude' or item.get('cwd')==cwd)):
                    actual=item.get('cwd') or cwd
                    if os.path.isabs(actual):
                        matches[('claude',sid)]=dict(tool='claude',sid=sid,cwd=actual,
                            at=registry.stat().st_mtime,start=started,state='active',source='registry')
                        detected.add('claude')
                        continue
        except (OSError,ValueError,TypeError,AttributeError):
            pass
        if not tool:
            continue
        detected.add(tool)
        try:
            for link in (path/'fd').iterdir():
                try:
                    filename=os.readlink(link)
                except OSError:
                    continue
                pattern=(r'/sessions/(?:[^/]+/)*rollout-[^/]+-('+uuid+r')\.jsonl$'
                         if tool=='codex' else r'/projects/[^/]+/('+uuid+r')\.jsonl$')
                match=re.search(pattern,filename)
                if not match:
                    continue
                sid=match.group(1)
                matches[(tool,sid)]=dict(tool=tool,sid=sid,cwd=cwd,at=int(started),
                    start=started,state='active',source='open-file')
        except OSError:
            pass
    if len(matches)==1 and len(detected)==1:
        return next(iter(matches.values())),None
    return None,('ambiguous' if len(matches)>1 or len(detected)>1 else next(iter(detected),None))

def discover(info,target,root):
    known=None
    try:
        known=json.loads((folder/(target+'.json')).read_text())
        if not isinstance(known,dict):
            known=None
    except (OSError,ValueError):
        pass
    procs=foreground(root)
    live,reason=process_conversation(procs)
    if live:
        if known and known.get('sid')==live['sid'] and known.get('tool')==live['tool'] and known.get('at',0)>=live['start']-2:
            info['ai']=known
        else:
            info['ai']=live
        info['detected']=live['tool']
    elif known and (not reason or reason==known.get('tool')) and (not procs or known.get('at',0)>=min(t for _,t in procs)-2):
        info['ai']=known
    else:
        info['detected']=reason or ('none' if procs else 'unavailable')

def sample(metrics, tracking):
    result={'at':time.time(),'user':identity,'sessions':{}}
    if metrics:
        result['stats']=counters()
    panes={}
    if any('$' in target for target in targets.values()):
        try:
            lines=subprocess.check_output(['tmux','list-panes','-a','-F',fmt+' #{window_active}#{pane_active} #{pane_id} #{pane_pid} #{pane_current_path}'],timeout=1,stderr=subprocess.DEVNULL)
            for line in lines.decode(errors='replace').splitlines():
                fields=line.split(' ',4)
                if len(fields)==5 and fields[1]=='11':
                    panes[fields[0]]=fields[2:]
        except Exception:
            pass
    for channel, target in targets.items():
        info={}
        if '$' in target:
            if target not in panes:
                continue
            pane, root, info['cwd']=panes[target]
            target += '_'+pane
        else:
            root=jobs[channel][1]
            try:
                info['cwd']=os.readlink('/proc/%s/cwd'%jobs[channel][1])
            except OSError:
                pass
        if tracking:
            try:
                discover(info,target,root)
            except Exception:
                info['detected']='unavailable'
        result['sessions'][channel]=info
    return result

def file_action(req,key):
    import stat, itertools
    limit=524288
    op=req['op']
    path=req.get('path')
    if not path and op=='list':
        path=sample(False,False)['sessions'].get(key,{}).get('cwd') or str(home)
    if path=='~' or path.startswith('~/'):
        path=str(home)+path[1:]
    if not os.path.isabs(path):
        raise ValueError('請輸入絕對路徑')
    p=pathlib.Path(path)
    if op=='list':
        p=p.resolve(strict=True)
        with os.scandir(p) as rows:
            items=[(e.name,e.is_dir(),e.is_symlink()) for e in itertools.islice(rows,3001)]
        return dict(path=str(p),items=items[:3000],limited=len(items)>3000)
    if op=='mkdir':
        p.mkdir()
        return {}
    def version(s):
        return '%s:%s:%s:%s:%s'%(s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns,s.st_ctime_ns)
    if op=='read':
        if not p.is_file():
            raise ValueError('只支援一般檔案')
        with open(p,'rb',opener=lambda name,flags:os.open(name,flags|getattr(os,'O_NONBLOCK',0))) as f:
            st=os.fstat(f.fileno())
            if not stat.S_ISREG(st.st_mode) or st.st_size>limit:
                raise ValueError('只支援 512 KiB 以內的一般檔案')
            data=f.read(limit+1)
            if len(data)>limit or version(st)!=version(os.fstat(f.fileno())):
                raise ValueError('讀取期間檔案已改變，請重新開啟')
        return dict(data=base64.b64encode(data).decode(),version=version(st),
                    locked=p.is_symlink() or st.st_nlink!=1 or not os.access(p,os.W_OK))
    if op not in ('create','save'):
        raise ValueError('未知操作')
    data=base64.b64decode(req['data'],validate=True)
    if len(data)>limit:
        raise ValueError('檔案超過 512 KiB')
    if op=='save':
        old=p.lstat()
        if version(old)!=req['version']:
            raise ValueError('遠端檔案已變更，未覆寫。請先複製修改內容，再重新開啟。')
        if not stat.S_ISREG(old.st_mode) or old.st_nlink!=1 or not os.access(p,os.W_OK):
            raise ValueError('此檔案僅供讀取')
    fd,tmp=tempfile.mkstemp(dir=str(p.parent))
    try:
        with os.fdopen(fd,'wb') as out:
            out.write(data)
            out.flush()
            if op=='save':
                if hasattr(os,'fchown'):
                    os.fchown(out.fileno(),old.st_uid,old.st_gid)
                os.chmod(tmp,old.st_mode&0o777)
            os.fsync(out.fileno())
        if op=='save':
            if version(p.lstat())!=req['version']:
                raise ValueError('遠端檔案已變更，未覆寫')
            os.replace(tmp,p)
        else:
            os.link(tmp,p)
            os.unlink(tmp)
        return dict(version=version(p.stat()))
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)

def file_worker(key,arg):
    req=json.loads(base64.b64decode(arg))
    seq=req['seq']
    read,write=os.pipe()
    pid=os.fork()
    if pid==0:
        try:
            os.close(read)
            signal.alarm(15)
            try:
                reply=file_action(req,key)
            except Exception as exc:
                reply=dict(error=str(exc))
            payload=memoryview(json.dumps(dict(reply,seq=seq)).encode())
            while payload:
                payload=payload[os.write(write,payload):]
        finally:
            os._exit(0)
    os.close(write)
    poll.register(read,selectors.EVENT_READ,('files',key,bytearray()))

def background_sample(key, flags):
    global monitoring
    if monitoring:
        return
    read,write=os.pipe()
    pid=os.fork()
    if pid==0:
        try:
            os.close(read)
            raw=json.dumps(sample('m' in flags,'a' in flags)).encode()
            while raw:
                raw=raw[os.write(write,raw):]
        finally:
            os._exit(0)
    os.close(write)
    monitoring=True
    poll.register(read,selectors.EVENT_READ,('monitor',key,bytearray()))

def resume_chat(encoded):
    spec=json.loads(base64.b64decode(encoded))
    tool,sid,cwd=spec['tool'],spec['sid'],spec['cwd']
    if spec['user']!=identity or tool not in ('codex','claude') or not re.fullmatch('[a-zA-Z0-9_-]{6,128}',sid):
        raise ValueError('Account or conversation mismatch')
    if not os.path.isabs(cwd) or not os.path.isdir(cwd):
        raise ValueError('Working directory unavailable')
    exe=shutil.which(tool)
    if not exe:
        raise ValueError('CLI not found in SSH PATH')
    name='lantern-'+os.urandom(5).hex()
    cmd=['tmux','new-session','-d','-s',name,'-c',cwd,'-P','-F',fmt,exe,'resume' if tool=='codex' else '--resume',sid]
    target=subprocess.check_output(cmd,timeout=6,stdin=subprocess.DEVNULL).decode().strip()
    return name,target

monitoring=False

poll = selectors.DefaultSelector()
poll.register(0, selectors.EVENT_READ)
jobs = {}
buffers = {}
fmt = '#{pid}_#{session_id}_#{session_created}'
os.environ['TERM'] = 'xterm-256color'

def emit(key, kind, value):
    print(key, kind, value, flush=True)

def data(key, buf):
    emit(key, 'O', base64.b64encode(buf).decode('ascii'))

def finish(key, code):
    targets.pop(key,None)
    if key in jobs:
        fd, pid = jobs.pop(key)
        buffers.pop(key,None)
        poll.unregister(fd)
        os.close(fd)
        try:
            os.kill(pid, signal.SIGHUP)
        except ProcessLookupError:
            pass
    emit(key, 'X', code)

def size(fd, cols, rows):
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', int(rows), int(cols), 0, 0))

def perform(line):
    key, action, *args = line.decode('ascii').split()
    if not key.isdigit():
        return
    try:
        if action=='files' and key in jobs:
            file_worker(key,args[0])
            return
        if action == 'pulse' and key in jobs:
            emit(key,'P',args[1])
            background_sample(key,args[0])
            return
        if action == 'hooks' and key in jobs:
            try:
                packet(key,'H',dict(ok=True,path=configure(args[0],args[1]=='on'),tool=args[0],enabled=args[1]=='on'))
            except Exception as error:
                packet(key,'H',dict(ok=False,error=str(error)))
            return
        if action == 'resume':
            name,target=resume_chat(args[2])
            packet(key,'R',dict(key=target,name=name))
            args[2]=target
            action='attach'
        if action == 'stop':
            finish(key, 0)
        elif action == 'resize' and key in jobs:
            size(jobs[key][0], *args)
        elif action == 'input' and key in jobs:
            buf = buffers[key]
            buf.extend(base64.b64decode(args[0]))
            if len(buf)>4194304:
                raise ValueError('Terminal input queue full')
            poll.modify(jobs[key][0],selectors.EVENT_READ|selectors.EVENT_WRITE,key)
        elif action in ('scan', 'create'):
            if action == 'scan':
                cmd = ['tmux', 'list-sessions', '-F', 'LTN:'+fmt+':#{session_windows}:#{session_attached}:#{session_name}:END']
            else:
                if not re.fullmatch(r'[a-zA-Z0-9_][a-zA-Z0-9_-]{0,47}', args[0]):
                    raise ValueError('Invalid tmux name')
                cmd = ['tmux', 'new-session', '-d', '-s', args[0]]
            result = subprocess.run(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=8)
            data(key, result.stdout.replace(b'\n', b'\r\n'))
            if result.returncode == 0:
                data(key, b'LTN_DONE\r\n' if action == 'scan' else b'LTN_CREATED\r\n')
            finish(key, result.returncode)
        elif action in ('attach','shell'):
            cols, rows = args[:2]
            if action == 'attach':
                target = args[2]
                if not re.fullmatch(r'\d+_\$\d+_\d+', target):
                    raise ValueError('Invalid tmux identity')
                existing = subprocess.run(['tmux','list-sessions','-F',fmt], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=8)
                if target.encode() not in existing.stdout.splitlines():
                    finish(key, 42)
                    return
            targets[key]=target if action=='attach' else args[2]
            if action=='shell' and not re.fullmatch('[0-9a-f-]{36}',args[2]):
                raise ValueError('Invalid shell identifier')
            pid, fd = os.forkpty()
            if pid == 0:
                try:
                    signal.signal(signal.SIGPIPE, signal.SIG_DFL)
                    if action == 'shell':
                        os.environ['LANTERN_JOB']=targets[key]
                        shell = os.environ.get('SHELL') or '/bin/sh'
                        os.execl(shell, '-'+os.path.basename(shell))
                    os.execlp('tmux', 'tmux','attach-session','-t',target.split('_')[1])
                finally:
                    os._exit(1)
            jobs[key] = fd, pid
            buffers[key] = bytearray()
            os.set_blocking(fd,False)
            poll.register(fd, selectors.EVENT_READ, key)
            # Only the parent sets the size, so a late child cannot undo a resize.
            size(fd, cols, rows)
            data(key, b'LTN_READY\r\n')
    except Exception as error:
        if action in ('pulse','hooks','files'):
            return
        data(key,(str(error)+'\r\n').encode())
        finish(key,1)

emit(0,'READY',1)
pending = b''
while True:
    for event, mask in poll.select(2):
        if event.fd == 0:
            chunk = os.read(0,65536)
            if not chunk:
                sys.exit(0)
            pending += chunk
            while b'\n' in pending:
                line, pending = pending.split(b'\n',1)
                if line.strip():
                    perform(line)
        elif isinstance(event.data,tuple):
            kind,channel,buf=event.data
            chunk=os.read(event.fd,65536)
            if chunk:
                buf.extend(chunk)
            else:
                poll.unregister(event.fd)
                os.close(event.fd)
                if kind=='monitor':
                    monitoring=False
                if buf and channel in jobs:
                    emit(channel,'M' if kind=='monitor' else 'F',base64.b64encode(buf).decode())
        elif event.data in jobs:
            if mask & selectors.EVENT_WRITE:
                buf = buffers[event.data]
                try:
                    del buf[:os.write(event.fd,buf)]
                    if not buf:
                        poll.modify(event.fd,selectors.EVENT_READ,event.data)
                except BlockingIOError:
                    pass
                except OSError:
                    finish(event.data,1)
                    continue
            if not mask & selectors.EVENT_READ:
                continue
            try:
                chunk = os.read(event.fd,32768)
            except BlockingIOError:
                continue
            except OSError:
                chunk = b''
            if chunk:
                data(event.data,chunk)
            else:
                finish(event.data,0)
    try:
        while os.waitpid(-1,os.WNOHANG)[0]:
            pass
    except ChildProcessError:
        pass


