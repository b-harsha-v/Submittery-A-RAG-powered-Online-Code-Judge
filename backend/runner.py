# This script runs ONLY in an ephemeral judge container.
import json, os, sys, time, resource, tempfile, subprocess, base64

source, data, limit, memory = json.loads(base64.b64decode(sys.argv[1]))
os.chdir("/tmp")
cmd = [sys.executable, "-I", "-B", "solution.py"]
open("solution.py", "w").write(source)


def execute(args, timeout, stdin=""):
    with tempfile.TemporaryFile() as out, tempfile.TemporaryFile() as err:
        start = time.monotonic()
        try:
            res = subprocess.run(
                args, input=stdin.encode(), stdout=out, stderr=err, timeout=timeout
            )
        except subprocess.TimeoutExpired:
            return dict(
                status="time_limit_exceeded",
                runtime=timeout,
            )
        out.seek(0)
        err.seek(0)
        error = err.read(4096).decode(errors="replace")
        status = "accepted"
        if res.returncode:
            if any(t in error for t in ("SyntaxError", "IndentationError", "TabError")):
                status = "compilation_error"
            elif res.returncode == -9 or any(t in error for t in ("MemoryError",)):
                status = "memory_limit_exceeded"
            else:
                status = "runtime_error"
        return dict(
            status=status,
            stdout=out.read(65536).decode(errors="replace"),
            error=error,
            runtime=time.monotonic() - start,
            memory=resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss,
        )


resource.setrlimit(resource.RLIMIT_FSIZE, (65536, 65536))
resource.setrlimit(resource.RLIMIT_AS, (memory * 1048576, memory * 1048576))
print(json.dumps(execute(cmd, limit, data)))
