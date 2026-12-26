"""Safe, opt-in Python analysis runner with AST validation, subprocess isolation, and chart capture.

Security notes:
- Code is NEVER executed automatically; users must explicitly click Run and confirm.
- Uses an AST allowlist/blocklist to reject file I/O, network, subprocess, and reflection escapes.
- Executes in a separate child process with a stripped environment, temp working directory,
  strict timeout, and stdout/stderr truncation.
- Captures matplotlib figures automatically using the non-interactive Agg backend.
"""

from __future__ import annotations

import ast
import base64
import json
import os
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

ALLOWED_IMPORTS = {
    "pandas",
    "pd",
    "numpy",
    "np",
    "matplotlib",
    "matplotlib.pyplot",
    "math",
    "statistics",
    "datetime",
    "collections",
    "itertools",
    "re",
    "json",
    "decimal",
}

BLOCKED_CALL_NAMES = {
    "open",
    "exec",
    "eval",
    "compile",
    "__import__",
    "input",
    "breakpoint",
    "globals",
    "locals",
    "vars",
    "dir",
    "getattr",
    "setattr",
    "delattr",
    "exit",
    "quit",
    "help",
}

BLOCKED_ATTR_NAMES = {
    "to_csv",
    "to_excel",
    "to_json",
    "to_sql",
    "to_pickle",
    "to_parquet",
    "to_feather",
    "to_hdf",
    "to_stata",
    "to_xml",
    "to_html",
    "to_clipboard",
    "savefig",
    "system",
    "popen",
    "remove",
    "unlink",
    "rmdir",
    "rename",
    "replace",
    "chmod",
    "chown",
    "__subclasses__",
    "__globals__",
    "__builtins__",
    "__code__",
    "__closure__",
    "__dict__",
    "__class__",
    "__bases__",
    "__mro__",
}

MAX_CODE_CHARS = 25_000
MAX_OUTPUT_CHARS = 32_000
MAX_CHARTS = 3
MAX_MEMORY_MB = 512
EXECUTION_TIMEOUT_SECONDS = 60


class CodeSafetyError(ValueError):
    """Raised when generated code fails static safety checks."""


@dataclass(frozen=True)
class ExecutionResult:
    ok: bool
    stdout: str
    stderr: str
    charts: list[str]  # list of data:image/png;base64,... strings
    duration_ms: int
    error_message: str | None = None


def validate_python_code(code: str) -> None:
    if not code or not code.strip():
        raise CodeSafetyError("There is no code to run.")
    if len(code) > MAX_CODE_CHARS:
        raise CodeSafetyError(f"Code exceeds the {MAX_CODE_CHARS:,}-character safety limit.")

    try:
        tree = ast.parse(code, mode="exec")
    except SyntaxError as exc:
        raise CodeSafetyError(f"Syntax error on line {exc.lineno}: {exc.msg}") from exc

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if alias.name not in ALLOWED_IMPORTS and root not in ALLOWED_IMPORTS:
                    raise CodeSafetyError(
                        f"Blocked import '{alias.name}'. Only data-analysis libraries "
                        "(pandas, numpy, matplotlib, math, statistics, datetime, re, json) are allowed."
                    )

        elif isinstance(node, ast.ImportFrom):
            module = node.module or ""
            root = module.split(".")[0] if module else ""
            if module not in ALLOWED_IMPORTS and root not in ALLOWED_IMPORTS:
                raise CodeSafetyError(
                    f"Blocked import from '{module or '.'}'. Only data-analysis libraries are allowed."
                )

        elif isinstance(node, ast.Name):
            if node.id.startswith("__") and node.id.endswith("__"):
                raise CodeSafetyError(f"Blocked restricted identifier '{node.id}'.")

        elif isinstance(node, ast.Attribute):
            if node.attr.startswith("__") and node.attr.endswith("__"):
                raise CodeSafetyError(f"Blocked restricted attribute '{node.attr}'.")
            if node.attr in BLOCKED_ATTR_NAMES:
                raise CodeSafetyError(
                    f"Blocked method or attribute '.{node.attr}' (file/system access is disabled)."
                )

        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in BLOCKED_CALL_NAMES:
                raise CodeSafetyError(
                    f"Blocked call to '{node.func.id}()' for safety."
                )


_HARNESS_TEMPLATE = r'''
import base64
import io
import json
import sys
import traceback
import contextlib

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

def _main():
    payload = json.loads(sys.stdin.read())
    code = payload["code"]
    dataset_path = payload["dataset_path"]
    dataset_format = payload["dataset_format"]
    original_filename = payload["original_filename"]
    max_charts = int(payload["max_charts"])

    # Load dataset safely once before locking down file and network I/O
    if dataset_format == "csv":
        try:
            _base_df = pd.read_csv(dataset_path, low_memory=False)
        except UnicodeDecodeError:
            _base_df = pd.read_csv(dataset_path, encoding="latin-1", low_memory=False)
    elif dataset_format == "tsv":
        try:
            _base_df = pd.read_csv(dataset_path, sep="\t", low_memory=False)
        except UnicodeDecodeError:
            _base_df = pd.read_csv(dataset_path, sep="\t", encoding="latin-1", low_memory=False)
    elif dataset_format == "json":
        with open(dataset_path, "r", encoding="utf-8", errors="replace") as fh:
            raw = json.load(fh)
        if isinstance(raw, list):
            records = raw
        elif isinstance(raw, dict):
            lists = [v for v in raw.values() if isinstance(v, list)]
            records = lists[0] if len(lists) == 1 else [raw]
        else:
            records = []
        _base_df = pd.json_normalize(records)
    elif dataset_format == "xlsx":
        _base_df = pd.read_excel(dataset_path, engine="openpyxl")
    else:
        raise ValueError(f"Unsupported dataset format: {dataset_format}")

    # Enforce memory limit (POSIX RLIMIT_AS + tracemalloc budget guard)
    try:
        import resource as _resource
        limit_bytes = 512 * 1024 * 1024
        _resource.setrlimit(_resource.RLIMIT_AS, (limit_bytes, limit_bytes))
    except Exception:
        pass

    import tracemalloc as _tracemalloc
    _tracemalloc.start()

    # Block network sockets inside the child process
    import socket as _socket
    def _blocked_network(*args, **kwargs):
        raise PermissionError("Network access is disabled inside the sandbox.")
    _socket.socket = _blocked_network
    _socket.create_connection = _blocked_network

    # Block host file open() after dataset preload
    import builtins as _builtins
    def _blocked_open(*args, **kwargs):
        raise PermissionError("Host file access is disabled inside the sandbox.")
    _builtins.open = _blocked_open

    # Redirect pandas read_* calls referencing the dataset filename back to the in-memory copy
    def _safe_read_csv(*args, **kwargs):
        return _base_df.copy()

    def _safe_read_excel(*args, **kwargs):
        return _base_df.copy()

    def _safe_read_json(*args, **kwargs):
        return _base_df.copy()

    pd.read_csv = _safe_read_csv
    pd.read_excel = _safe_read_excel
    pd.read_json = _safe_read_json

    charts = []

    def _capture_show(*args, **kwargs):
        for num in plt.get_fignums():
            if len(charts) >= max_charts:
                break
            fig = plt.figure(num)
            buf = io.BytesIO()
            fig.savefig(buf, format="png", dpi=130, bbox_inches="tight", facecolor="white")
            buf.seek(0)
            b64 = base64.b64encode(buf.read()).decode("ascii")
            charts.append(f"data:image/png;base64,{b64}")
        plt.close("all")

    plt.show = _capture_show

    # Restricted globals with safe builtins
    safe_builtins = {
        "abs": abs, "all": all, "any": any, "bool": bool, "dict": dict,
        "enumerate": enumerate, "filter": filter, "float": float, "frozenset": frozenset,
        "int": int, "isinstance": isinstance, "issubclass": issubclass, "len": len,
        "list": list, "map": map, "max": max, "min": min, "pow": pow, "print": print,
        "range": range, "repr": repr, "reversed": reversed, "round": round, "set": set,
        "slice": slice, "sorted": sorted, "str": str, "sum": sum, "tuple": tuple,
        "type": type, "zip": zip, "True": True, "False": False, "None": None,
        "Exception": Exception, "ValueError": ValueError, "KeyError": KeyError,
        "TypeError": TypeError, "IndexError": IndexError, "ZeroDivisionError": ZeroDivisionError,
    }

    # Allow only approved imports inside the sandbox
    allowed_import_map = {
        "pandas": pd,
        "numpy": np,
        "matplotlib": matplotlib,
        "matplotlib.pyplot": plt,
    }
    import importlib as _importlib
    for mod_name in ("math", "statistics", "datetime", "collections", "itertools", "re", "json", "decimal"):
        allowed_import_map[mod_name] = _importlib.import_module(mod_name)

    def _safe_import(name, globals=None, locals=None, fromlist=(), level=0):
        root = name.split(".")[0]
        if name in allowed_import_map or root in allowed_import_map:
            return _real_import(name, globals, locals, fromlist, level)
        raise ImportError(f"Import '{name}' is blocked inside the sandbox.")

    _real_import = __import__
    safe_builtins["__import__"] = _safe_import

    namespace = {
        "__builtins__": safe_builtins,
        "__name__": "__main__",
        "pd": pd,
        "np": np,
        "plt": plt,
        "df": _base_df.copy(),
    }

    stdout_buf = io.StringIO()
    stderr_buf = io.StringIO()
    ok = True
    error_message = None

    with contextlib.redirect_stdout(stdout_buf), contextlib.redirect_stderr(stderr_buf):
        try:
            exec(compile(code, "<analysis>", "exec"), namespace)
            _, peak_bytes = _tracemalloc.get_traced_memory()
            if peak_bytes > 512 * 1024 * 1024:
                raise MemoryError("Analysis exceeded the 512 MB memory limit.")
            if plt.get_fignums():
                _capture_show()
        except Exception as exc:
            ok = False
            error_message = f"{exc.__class__.__name__}: {exc}"
            traceback.print_exc(file=stderr_buf)

    result = {
        "ok": ok,
        "stdout": stdout_buf.getvalue(),
        "stderr": stderr_buf.getvalue(),
        "charts": charts,
        "error_message": error_message,
    }
    sys.stdout.write("__LDA_RESULT__" + json.dumps(result))

if __name__ == "__main__":
    _main()
'''


def _truncate(text: str, limit: int = MAX_OUTPUT_CHARS) -> str:
    if len(text) <= limit:
        return text
    return text[:limit] + f"\n\n... (output truncated at {limit:,} characters)"


def run_python_sandboxed(
    *,
    code: str,
    dataset_path: Path,
    dataset_format: str,
    original_filename: str,
) -> ExecutionResult:
    validate_python_code(code)

    started = time.perf_counter()
    payload = json.dumps(
        {
            "code": code,
            "dataset_path": str(dataset_path.resolve()),
            "dataset_format": dataset_format,
            "original_filename": original_filename,
            "max_charts": MAX_CHARTS,
        }
    )

    # Minimal clean environment (do not expose arbitrary host secrets)
    env: dict[str, str] = {
        "PYTHONIOENCODING": "utf-8",
        "MPLBACKEND": "Agg",
    }
    for key in (
        "SYSTEMROOT",
        "WINDIR",
        "PATH",
        "TEMP",
        "TMP",
        "HOME",
        "USERPROFILE",
        "APPDATA",
        "LOCALAPPDATA",
    ):
        if key in os.environ:
            env[key] = os.environ[key]

    with tempfile.TemporaryDirectory(prefix="lda_run_") as tmp_dir:
        try:
            proc = subprocess.run(
                [sys.executable, "-c", _HARNESS_TEMPLATE],
                input=payload,
                text=True,
                capture_output=True,
                timeout=EXECUTION_TIMEOUT_SECONDS,
                cwd=tmp_dir,
                env=env,
                encoding="utf-8",
                errors="replace",
            )
        except subprocess.TimeoutExpired:
            elapsed = int((time.perf_counter() - started) * 1000)
            return ExecutionResult(
                ok=False,
                stdout="",
                stderr="",
                charts=[],
                duration_ms=elapsed,
                error_message=f"Execution timed out after {EXECUTION_TIMEOUT_SECONDS} seconds.",
            )

    elapsed = int((time.perf_counter() - started) * 1000)
    raw_out = proc.stdout or ""
    marker = "__LDA_RESULT__"
    if marker not in raw_out:
        return ExecutionResult(
            ok=False,
            stdout=_truncate(raw_out),
            stderr=_truncate(proc.stderr or ""),
            charts=[],
            duration_ms=elapsed,
            error_message="The code runner stopped unexpectedly. Check the error output below.",
        )

    _, json_part = raw_out.rsplit(marker, 1)
    try:
        parsed: dict[str, Any] = json.loads(json_part)
    except json.JSONDecodeError:
        return ExecutionResult(
            ok=False,
            stdout="",
            stderr=_truncate(proc.stderr or ""),
            charts=[],
            duration_ms=elapsed,
            error_message="Could not read the execution output.",
        )

    return ExecutionResult(
        ok=bool(parsed.get("ok")),
        stdout=_truncate(str(parsed.get("stdout", ""))),
        stderr=_truncate(str(parsed.get("stderr", ""))),
        charts=list(parsed.get("charts") or [])[:MAX_CHARTS],
        duration_ms=elapsed,
        error_message=parsed.get("error_message"),
    )
