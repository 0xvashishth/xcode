"""
Runtime guard for Python programs executed by xcode.

Usage: python3 -I python_guard.py <workspace_dir> <entry_file> [args...]

Installs an audit hook (PEP 578) that confines file-system access to the
workspace directory (plus the interpreter's own standard library) and blocks
process spawning, then runs the entry file as __main__. This is a best-effort
guardrail, not a substitute for OS-level sandboxing.
"""
import os
import runpy
import sys
import traceback

WORKSPACE = os.path.realpath(sys.argv[1])
ENTRY = os.path.realpath(sys.argv[2])
sys.argv = sys.argv[2:]  # the program sees argv[0] == its own file

_ALLOWED = [
    WORKSPACE,
    sys.base_prefix,
    sys.prefix,
    sys.base_exec_prefix,
    sys.exec_prefix,
    "/usr/lib/python3",
    "/usr/local/lib/python3",
    "/usr/share/zoneinfo",
    "/etc/localtime",
    "/dev/null",
    "/dev/stdin",
    "/dev/stdout",
    "/dev/stderr",
    "/dev/urandom",
    "/dev/random",
    "/dev/tty",
]
_ALLOWED = [os.path.realpath(p) for p in _ALLOWED if p]

_PATH_EVENTS = {
    "open", "os.listdir", "os.scandir", "os.remove", "os.unlink", "os.rename", "os.rmdir",
    "os.mkdir", "os.truncate", "os.chmod", "os.chown", "os.link", "os.symlink", "os.utime",
    "os.walk", "os.fwalk", "glob.glob", "shutil.copyfile", "shutil.copymode", "shutil.copystat",
    "shutil.copytree", "shutil.rmtree", "shutil.move", "shutil.chown", "shutil.unpack_archive",
    "shutil.make_archive", "tempfile.mkstemp", "tempfile.mkdtemp", "sqlite3.connect",
}
_BLOCKED_EVENTS = {
    "subprocess.Popen", "os.system", "os.posix_spawn", "os.exec", "os.fork", "os.forkpty",
    "os.spawn", "os.startfile", "os.kill", "os.killpg", "sys.addaudithook", "os.putenv",
    "os.unsetenv", "os.setuid", "os.setgid", "os.chroot", "socket.bind", "socket.connect",
    "socket.sendto", "socket.sendmsg", "socket.getaddrinfo", "socket.gethostbyname",
}


def _is_allowed(path):
    if isinstance(path, bytes):
        path = os.fsdecode(path)
    if not isinstance(path, str):
        path = os.fspath(path)
    real = os.path.realpath(path)
    for base in _ALLOWED:
        if real == base or real.startswith(base.rstrip("/") + "/"):
            return True
    return False


def _guard(event, args):
    if event in _BLOCKED_EVENTS or event.startswith("ctypes."):
        raise PermissionError(f"xcode sandbox: '{event}' is not allowed")
    if event in _PATH_EVENTS:
        for arg in args:
            if isinstance(arg, int) or arg is None:
                continue
            if isinstance(arg, (str, bytes, os.PathLike)):
                if not _is_allowed(arg):
                    raise PermissionError(
                        f"xcode sandbox: access to '{os.fsdecode(arg) if isinstance(arg, bytes) else arg}' "
                        "is outside your workspace"
                    )


sys.addaudithook(_guard)
sys.path.insert(0, os.path.dirname(ENTRY))
sys.path.insert(1, WORKSPACE)
os.chdir(WORKSPACE)

_GUARD_FILES = {os.path.realpath(__file__), os.path.realpath(runpy.__file__)}


def _is_internal(tb):
    filename = tb.tb_frame.f_code.co_filename
    return filename.startswith("<frozen runpy") or os.path.realpath(filename) in _GUARD_FILES


def _user_frames(tb):
    """Drop the guard's and runpy's own frames so tracebacks start in user code."""
    while tb is not None and _is_internal(tb):
        tb = tb.tb_next
    return tb


if __name__ == "__main__":
    try:
        runpy.run_path(ENTRY, run_name="__main__")
    except SystemExit:
        raise
    except BaseException as exc:  # noqa: BLE001 - re-raised as a clean traceback
        sys.stdout.flush()
        traceback.print_exception(type(exc), exc, _user_frames(exc.__traceback__), file=sys.stderr)
        sys.exit(1)
