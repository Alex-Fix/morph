/**
 * Python code that runs inside the runtime. It is plain text here so the pure parts of the tool and the engine test
 * can load it without a bundler. The file name "<morph-runner>" lets the page cut these frames out of a traceback.
 */

/** Names the code may not import. The import is refused with the usual "No module named" error plus a note. */
export const BLOCKED_MODULES = ['js', 'pyodide_js', 'pyodide', '_pyodide', '_pyodide_core', 'micropip', 'pyodide_http', 'ctypes', '_ctypes'] as const;

/** `sys.setrecursionlimit` is clamped to this: a higher value overflows the WebAssembly stack, which kills the engine instead of raising RecursionError. */
export const MAX_RECURSION = 5000;

export const RUNNER_FILE = '<morph-runner>';
export const MAIN_FILE = '<main>';

/**
 * The runner. It is one function, `_boot`, whose result is a dict of three functions that only the page's engine holds
 * (they are not in `__main__`, `builtins` or `sys.modules`). Everything the reset needs lives in that function's
 * closure: the real `__import__`, the blocked names, the snapshots. The installed `__import__` is a copy of the guard
 * with an empty globals dict, so `__import__.__globals__` shows nothing of the runner.
 *
 * This is an honest best effort, not a security boundary (see the design note): code can still reach internals with
 * `gc` or `sys._getframe`. What it does promise is that one run cannot change the next: every run restores what
 * the snapshot knows, and a change that cannot be undone (or that looks like tampering) makes the page start a fresh
 * worker (the reset returns True).
 */
export const RUNNER_PY = `
def _boot():
    import ast, builtins, gc, io, json, linecache, os, shutil, sys, traceback, types

    # Builtins used below are bound here, so code that replaces them in \`builtins\` cannot change how a run is reset.
    b = builtins
    list = b.list; dict = b.dict; set = b.set; len = b.len; isinstance = b.isinstance; str = b.str; int = b.int
    object = b.object; frozenset = b.frozenset; tuple = b.tuple
    BaseException = b.BaseException; OSError = b.OSError; SystemExit = b.SystemExit
    ModuleNotFoundError = b.ModuleNotFoundError; Exception = b.Exception
    exec = b.exec; eval = b.eval; compile = b.compile; repr = b.repr; sorted = b.sorted
    ModuleType = types.ModuleType
    FunctionType = types.FunctionType
    getframe = sys._getframe
    settrace = sys.settrace; setprofile = sys.setprofile; getrecursionlimit = sys.getrecursionlimit; gc_enable = gc.enable
    real_import = b.__import__
    real_setrecursionlimit = sys.setrecursionlimit
    dumps = json.dumps
    ast_parse = ast.parse
    fix_missing_locations = ast.fix_missing_locations
    Expression = ast.Expression
    Expr = ast.Expr
    format_exception = traceback.format_exception
    listdir = os.listdir; makedirs = os.makedirs; remove = os.remove; chdir = os.chdir; lstat = os.lstat
    getcwd = os.getcwd; getsize = os.path.getsize; isdir = os.path.isdir; isfile = os.path.isfile
    islink = os.path.islink; join = os.path.join; exists = os.path.exists
    rmtree = shutil.rmtree
    clearcache = linecache.clearcache
    lc_cache = linecache.cache
    environ = os.environ

    blocked = frozenset(${JSON.stringify(BLOCKED_MODULES)})
    MISSING = object()
    HOME = getcwd()
    for folder in ('/data', '/out', '/tmp', HOME):
        makedirs(folder, exist_ok=True)

    def clamped_setrecursionlimit(n):
        if isinstance(n, int) and n > ${MAX_RECURSION}:
            n = ${MAX_RECURSION}
        return real_setrecursionlimit(n)

    sys.setrecursionlimit = clamped_setrecursionlimit

    # What a run starts from. Taken before the guard is installed, after the clamp.
    modules = sys.modules
    modules0 = dict(modules)
    builtins0 = dict(b.__dict__)
    sys0 = dict(sys.__dict__)
    sys_ignore = frozenset(('stdout', 'stderr', 'stdin', 'last_exc', 'last_type', 'last_value', 'last_traceback'))
    restore_mods = (sys, os, os.path, json, json.decoder, json.encoder, io, traceback, linecache, shutil, ast, types)
    flag_mods = frozenset(('sys', 'os', 'posixpath', 'json', 'json.decoder', 'json.encoder', 'io', 'builtins'))
    mod_dicts = [(m, m.__dict__, dict(m.__dict__)) for m in restore_mods]
    path0 = list(sys.path)
    meta_path0 = list(sys.meta_path)
    hooks0 = list(sys.path_hooks)
    env0 = dict(environ)
    recursion0 = getrecursionlimit()
    stdio = [None, None, None]

    def signature(path):
        try:
            st = lstat(path)
        except OSError:
            return None
        return (st.st_size, st.st_mtime_ns) if (st.st_mode & 0o170000) == 0o100000 else 0

    # Folders outside /data, /out and /tmp that the code could write to: the root, /lib and the folders of sys.path.
    roots = []
    for r in ['/', '/lib'] + path0:
        if r and isdir(r) and r not in roots:
            roots.append(r)
    fs0 = {}
    for r in roots:
        fs0[r] = {e: signature(join(r, e)) for e in listdir(r)}

    def guard_source(name, globals=None, locals=None, fromlist=(), level=0):
        # Only imports made by the code itself (module name __main__). Pyodide's own modules import each other freely.
        if not isinstance(name, str):
            return real_import(name, globals, locals, fromlist, level)
        caller = globals if globals is not None else getframe(1).f_globals
        if level == 0 and name.split('.')[0] in blocked and caller.get('__name__') == '__main__':
            raise ModuleNotFoundError("No module named '" + name.split('.')[0] + "' (not available in this sandbox)", name=name)
        return real_import(name, globals, locals, fromlist, level)

    state = [None]

    def new_guard():
        g = FunctionType(guard_source.__code__, {}, '__import__', guard_source.__defaults__, guard_source.__closure__)
        b.__dict__['__import__'] = g
        state[0] = g

    new_guard()

    def wipe(path):
        makedirs(path, exist_ok=True)
        for entry in listdir(path):
            full = join(path, entry)
            try:
                if isdir(full) and not islink(full):
                    rmtree(full, ignore_errors=True)
                else:
                    remove(full)
            except OSError:
                pass

    def restore_dict(d, snap, ignore=()):
        changed = False
        for k in list(d):
            if k not in snap and k not in ignore:
                if not isinstance(d[k], ModuleType):
                    changed = True
                del d[k]
        for k, v in snap.items():
            if k not in ignore and d.get(k, MISSING) is not v:
                d[k] = v
                changed = True
        return changed

    def restore():
        """Puts everything back. Returns True when something was changed that looks like tampering or cannot be undone."""
        tampered = False
        try:
            chdir(HOME)
        except OSError:
            tampered = True
        bd = b.__dict__
        if bd.get('__import__') is not state[0]:
            tampered = True
        if restore_dict(bd, builtins0, ('__import__',)):
            tampered = True
        for mod, d, snap in mod_dicts:
            ignore = sys_ignore if mod is sys else ()
            if restore_dict(d, snap, ignore) and mod.__name__ in flag_mods:
                tampered = True
        for n in flag_mods:
            if modules.get(n, MISSING) is not modules0.get(n, MISSING):
                tampered = True
        for n in list(modules):
            if n not in modules0:
                del modules[n]
        for n, m in modules0.items():
            if modules.get(n, MISSING) is not m:
                modules[n] = m
        if sys.path != path0:
            sys.path[:] = path0
        if sys.meta_path != meta_path0:
            sys.meta_path[:] = meta_path0
            tampered = True
        if sys.path_hooks != hooks0:
            sys.path_hooks[:] = hooks0
            tampered = True
        if dict(environ) != env0:
            environ.clear()
            environ.update(env0)
        settrace(None)
        setprofile(None)
        if getrecursionlimit() != recursion0:
            real_setrecursionlimit(recursion0)
        gc_enable()
        for r in roots:
            known = fs0[r]
            try:
                now = listdir(r)
            except OSError:
                tampered = True
                continue
            for e in now:
                full = join(r, e)
                if e not in known:
                    tampered = True
                    try:
                        if isdir(full) and not islink(full):
                            rmtree(full, ignore_errors=True)
                        else:
                            remove(full)
                    except OSError:
                        pass
                elif known[e] != 0 and signature(full) != known[e]:
                    tampered = True
            for e in known:
                if e not in now:
                    tampered = True
        new_guard()
        clearcache()
        return tampered

    def reset(clean):
        tampered = restore()
        if clean:
            for folder in ('/data', '/out', '/tmp', HOME):
                wipe(folder)
            # The engine has just given this run its own stdin, stdout and stderr: what must be there when it ends.
            stdio[0] = sys.stdin; stdio[1] = sys.stdout; stdio[2] = sys.stderr
        else:
            if stdio[0] is not None and (sys.stdin is not stdio[0] or sys.stdout is not stdio[1] or sys.stderr is not stdio[2]):
                tampered = True
                sys.stdin = stdio[0]; sys.stdout = stdio[1]; sys.stderr = stdio[2]
        return tampered

    def out_files():
        found = []
        for entry in sorted(listdir('/out')):
            full = '/out/' + entry
            if isfile(full) and not islink(full):
                found.append([entry, getsize(full)])
        return dumps(found)

    def run(source, max_value):
        ns = {'__name__': '__main__', '__doc__': None}
        lc_cache['<main>'] = (len(source), None, source.splitlines(True), '<main>')
        try:
            tree = ast_parse(source, '<main>', 'exec')
            last = None
            if tree.body and isinstance(tree.body[-1], Expr):
                last = Expression(tree.body.pop().value)
                fix_missing_locations(last)
            exec(compile(tree, '<main>', 'exec'), ns)
            if last is not None:
                value = eval(compile(last, '<main>', 'eval'), ns)
                if value is not None:
                    try:
                        text = repr(value)
                    except BaseException:
                        text = '<repr() failed>'
                    return dumps(['value', text[:max_value]])
            return dumps(['ok', ''])
        except SystemExit as e:
            code = e.code
            if code is None:
                code = 0
            elif not isinstance(code, int):
                sys.stderr.write(str(code) + '\\n')
                code = 1
            return dumps(['exit', str(code)])
        except BaseException:
            et, ev, tb = sys.exc_info()
            return dumps(['error', ''.join(format_exception(et, ev, tb))])
        finally:
            try:
                sys.stdout.flush()
                sys.stderr.flush()
            except BaseException:
                pass

    return {'reset': reset, 'run': run, 'out_files': out_files}

_fns = _boot()
del _boot
`;
