"""Test Linux-independent relay operations with temporary user settings only."""
import os, ast, time, re, json, base64, pathlib, tempfile, shlex, shutil, subprocess, sys
from unittest.mock import patch

source = pathlib.Path('mux.py').read_text(encoding='utf-8-sig')
tree = ast.parse(source)
compile(tree,'mux.py','exec')
for stmt in tree.body:
    if isinstance(stmt,ast.FunctionDef) or (isinstance(stmt,ast.Assign) and getattr(stmt.targets[0],'id','') in ('hook_source','fmt')):
        exec(compile(ast.Module(body=[stmt],type_ignores=[]),'mux.py','exec'))
identity='fixture'
with tempfile.TemporaryDirectory() as tmp:
    home=pathlib.Path(tmp)
    folder=home/'.local'/'state'/'lantern'
    jobs={'4':(0,123)}
    with patch.object(os,'readlink',return_value='/dev/pts/7'),patch.object(subprocess,'check_output') as query:
        query.side_effect=[b'/dev/pts/3 %1 8 1 0\n/dev/pts/7 %5 1500 2 1 4\n',b'one\ntwo\n\n']
        assert file_action({'op':'selectionHistory'},'4')['history']==['one','two','']
        assert query.call_args.args[0]==['tmux','capture-pane','-p','-t','%5','-S','-1004','-E','-5']
        query.side_effect=[b'/dev/pts/7 %5 9 2 0\n']
        assert selection_history('4')['multiple']
    token='aaaa1234-1111-2222-3333-eeeeeeeeeeee'
    targets={'4':token}
    with patch.dict(os.environ,{'CODEX_HOME':str(home/'codex'),'CLAUDE_CONFIG_DIR':str(home/'claude'),'LANTERN_JOB':token,'TMUX':'','TMUX_PANE':''}):
        for tool in ('claude','codex'):
            cfgpath=home/tool/('hooks.json' if tool=='codex' else 'settings.json')
            cfgpath.parent.mkdir()
            other={'hooks':[{'type':'command','command':'true'}]}
            old={'hooks':{'Stop':[other]},'keep':'test'}
            cfgpath.write_text(json.dumps(old))
            configure(tool,True)
            assert json.loads(pathlib.Path(str(cfgpath)+'.lantern-backup').read_text())==old
            configure(tool,True)
            assert len(json.loads(cfgpath.read_text())['hooks']['Stop'])==2
            for event,status in [('SessionStart','idle'),('UserPromptSubmit','running'),('PermissionRequest','waiting'),('PostToolUse','running'),('Stop','done')]:
                obj=dict(hook_event_name=event,cwd=tmp,session_id='test-conversation',prompt='Do not store')
                subprocess.run([sys.executable,str(folder/'events.py'),tool],input=json.dumps(obj),text=True,check=True)
                rec=sample(False,True)['sessions']['4']['ai']
                assert rec['tool']==tool and rec['state']==status and 'prompt' not in rec
            configure(tool,False)
            assert json.loads(cfgpath.read_text())==old
            s=dict(rec,user=identity)
            encode=lambda: base64.b64encode(json.dumps(s).encode())
            with patch.object(shutil,'which',return_value='/usr/bin/'+tool),patch.object(subprocess,'check_output',return_value=b'123_$5_123') as run:
                assert resume_chat(encode())[1]=='123_$5_123'
                assert run.call_args.args[0][-2:]==['resume' if tool=='codex' else '--resume','test-conversation']
                for bad in [{'user':'other'},{'sid':'bad; id'},{'cwd':'./relative'}]:
                    s=dict(rec,user=identity);s.update(bad)
                    try:
                        resume_chat(encode())
                        raise AssertionError('unsafe input accepted')
                    except ValueError:
                        pass
                assert run.call_count==1
    targets={'4':'123_$2_333'}
    (folder/'123_$2_333_%0.json').write_text(json.dumps(rec))
    pane_rows=b'123_$2_333 11 %0 456 1 my work\t/project a\n123_$2_333 10 %1 457 1 my work\t/project b\n123_$7_777 11 %2 789 0 bg\t/tmp'
    with patch.object(shutil,'which',return_value='tmux'),patch.object(subprocess,'check_output',return_value=pane_rows):
        actual=sample(False,True)['sessions']['4']
        assert actual['cwd']=='/project a' and actual['ai']==rec
    targets={'4':token,'5':token+'5'}
    jobs['5']=(0,234)
    with patch.object(shutil,'which',return_value='tmux'),patch.object(subprocess,'check_output',side_effect=[pane_rows,b'/dev/pts/4 123_$2_333\n/dev/pts/40 123_$7_777\n']),patch.object(os,'readlink',side_effect=lambda x:'/dev/pts/4' if str(x)=='/proc/123/fd/0' else '/dev/pts/5'):
        snapshot=sample(False,False)
        assert snapshot['sessions']['4']['attached']['name']=='my work'
        assert snapshot['sessions']['4']['cwd']=='/project a'
        assert snapshot['sessions']['5']['attached'] is None
        assert 'tmux' not in snapshot and 'bg' not in str(snapshot)
    print('PASS manual tmux TTY matching, detached sessions and pane path')
    with patch.object(pathlib.Path,'read_text',side_effect=['cpu 10 11 12 13 14 15 16 17','MemTotal: 100 kB\nMemAvailable: 40 kB','a\nb\nlo:1 2\neth0: 11 0 0 0 0 0 0 0 12']),patch.object(shutil,'which',return_value='nvidia-smi'),patch.object(subprocess,'check_output',return_value=b'35\n75\n'):
        assert counters()==dict(total=108,idle=27,ram=100,used=60,rx=11,tx=12,gpu=55)
print('PASS hook merge, event callbacks, uninstall, tmux pane resolution, CPU/RAM/network/GPU, resume arguments and validation')

with tempfile.TemporaryDirectory() as tmp:
    # Windows runners may expose TEMP through an 8.3 alias. Match the resolved
    # directory returned by the explorer before issuing write requests.
    home=pathlib.Path(tmp).resolve(strict=True)
    tmp=str(home)
    # Temporary files only, including version conflicts and non-ASCII names.
    root=home/'文件 測試'
    def files(op,p,**fields):
        return file_action(dict(op=op,path=str(p),**fields),'4')
    files('mkdir',root)
    p=root/'開發筆記.md'
    payload=base64.b64encode('測試\r\n'.encode()).decode()
    v=files('create',p,data=payload)['version']
    assert files('read',p)['data']==payload
    assert files('list',root)['items'][0][0]==p.name
    try:
        files('create',p,data='')
        raise AssertionError('overwritten')
    except FileExistsError:
        pass
    v=files('save',p,data='YWJj',version=v)['version']
    assert p.read_bytes()==b'abc'
    p.write_bytes(b'changed elsewhere')
    try:
        files('save',p,data='',version=v)
        raise AssertionError('stale save')
    except ValueError:
        assert p.read_bytes()==b'changed elsewhere'
    chunk=512*1024
    big=os.urandom(18*chunk+37)
    def transfer(op,target,version=None):
        part={}
        for start in range(0,len(big),chunk):
            more=start+chunk<len(big)
            part=files(op,target,version=version,offset=start,more=more,
                       data=base64.b64encode(big[start:start+chunk]),**part)
            if more and op=='create':
                assert not target.exists()
        assert target.read_bytes()==big
    transfer('save',p,files('read',p)['version'])
    transfer('create',root/'large.bin')
    out=bytearray()
    current=None
    while len(out)<len(big):
        block=files('read',p,version=current,offset=len(out))
        current=block['version']
        assert block['size']==len(big)
        out.extend(base64.b64decode(block['data']))
    assert out==big
    part=files('create',root/'cancel',data=payload,more=True)
    files('abort',root/'cancel',**part)
    assert not (root/'cancel').exists() and not list(root.glob('*.part'))
    print('PASS 9 MiB+ upload, download, save and cancellation')
    def listed(path):
        return next(row[3] for row in files('list',path.parent)['items'] if row[0]==path.name)
    try:
        files('delete',root,version=listed(root))
        raise AssertionError('deleted nonempty folder')
    except ValueError:
        assert root.exists()
    try:
        files('delete',p,version=v)
        raise AssertionError('stale delete')
    except ValueError:
        assert p.exists()
    files('delete',p,version=listed(p))
    assert not p.exists()
    nested=root/'nested'
    files('mkdir',nested)
    files('mkdir',nested/'empty')
    child=nested/'test'
    files('create',child,data=payload)
    version=listed(root)
    preview=files('previewDelete',root,version=version)
    assert preview['dirs']==2 and preview['files']==2
    child.write_bytes(b'changed')
    try:
        files('delete',root,version=version,token=preview['token'])
        raise AssertionError('deleted changed tree')
    except ValueError:
        assert child.exists()
    preview=files('previewDelete',root,version=version)
    files('delete',root,version=version,token=preview['token'])
    assert not root.exists()
    print('PASS file and folder deletion, stale delete and nonempty folder protection')
    proc=home/'proc'
    proc.mkdir()
    (proc/'uptime').write_text('50 99')
    sessions=home/'.claude'/'sessions'
    sessions.mkdir(parents=True)
    ids=['aaaa1234-1111-2222-3333-eeeeeeeeeeee','bbbb1234-1111-2222-3333-eeeeeeeeeeee']
    for pid,pg,fg in [('31','31','32'),('32','32','32'),('33','33','33')]:
        sub=proc/pid
        (sub/'fd').mkdir(parents=True)
        (sub/'stat').write_text(pid+' (name) S 1 '+pg+' 1 111 '+fg+' '+'0 '*13+'2000')
        (sub/'comm').write_text('claude')
        (sub/'cmdline').write_bytes(b'claude\x00')
        (sessions/(pid+'.json')).write_text(json.dumps(dict(pid=pid,sessionId=ids[int(pid)%2],cwd=tmp,startedAt=time.time()*1000)))
    with patch.dict(os.environ,{'CLAUDE_CONFIG_DIR':str(sessions.parent)}),patch.object(os,'sysconf',create=True,return_value=100),patch.object(os,'readlink',side_effect=lambda path:tmp if path.name=='cwd' else '/home/dev/.codex/sessions/2026/12/18/rollout-date-'+ids[int(path.name)]+'.jsonl'):
        a,b=foreground('31',proc),foreground('33',proc)
        assert process_conversation(a)[0]['sid']==ids[0]
        assert process_conversation(b)[0]['sid']==ids[1]
        assert process_conversation(a+b)==(None,'ambiguous')
        assert process_conversation([(proc/'32',time.time()+60)])==(None,'claude')
        (sub/'comm').write_text('codex')
        (sub/'cmdline').write_bytes(b'codex\x00')
        (sub/'fd'/'1').touch()
        assert process_conversation(b)[0]['sid']==ids[1]
        (sub/'fd'/'0').touch()
        assert process_conversation(b)==(None,'ambiguous')
print('PASS file operations, UTF-8, duplicate, stale save, size, foreground, same cwd, stale pid and multiple IDs')
