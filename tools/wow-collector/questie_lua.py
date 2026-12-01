"""Minimal Lua *data* reader for the QuestieDB sources (no Lua runtime needed).

QuestieDB (GPL-3.0, github.com/Questie/QuestieDB) ships its entity tables and corrections as Lua.
We only read facts from them (ids, names, coordinates, relations), never execute them. This module
evaluates the small subset those files use:

- literals: nil / true / false / numbers (int, float, hex) / strings ('..', "..", [[..]], [==[..]==])
- table constructors ``{a, b, [k] = v, name = v}`` (positional nils become holes, like Lua)
- names resolved through an ``env`` dict (``questKeys.preQuestSingle``, ``zoneIDs.STRATHOLME`` ...)
- ``l10n("text")`` -> "text"; any other call or unknown name -> ``UNRESOLVED``
- unary ``-``/``not``, binary ``+ - * / .. == ~= and or`` and ``(expr)[key]`` indexing

``UNRESOLVED`` propagates through operators so callers can drop a field they cannot evaluate
instead of guessing. Statements are not interpreted: callers locate the table they want with
``find_tables`` (``return {`` inside a function, or ``local name = {``) and evaluate it.
"""
import re

__all__ = ["UNRESOLVED", "LuaReader", "find_tables", "parse_long_string_table", "seq"]


class _Unresolved:
    _inst = None

    def __new__(cls):
        if cls._inst is None:
            cls._inst = super().__new__(cls)
        return cls._inst

    def __repr__(self):
        return "UNRESOLVED"

    def __bool__(self):
        return False


UNRESOLVED = _Unresolved()

_TOKEN = re.compile(
    r"""
    (?P<ws>\s+)
  | (?P<comment>--(?:\[(?P<ceq>=*)\[.*?\](?P=ceq)\]|[^\n]*))
  | (?P<lstr>\[(?P<leq>=*)\[.*?\](?P=leq)\])
  | (?P<str>"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')
  | (?P<num>0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)
  | (?P<name>[A-Za-z_][A-Za-z0-9_]*)
  | (?P<op>\.\.\.|\.\.|==|~=|<=|>=|::|[-+*/%^#<>=(){}\[\];:,.])
    """,
    re.S | re.X,
)

_ESC = {"n": "\n", "t": "\t", "r": "\r", "\\": "\\", '"': '"', "'": "'", "a": "\a", "b": "\b",
        "f": "\f", "v": "\v", "\n": "\n"}


def _unescape(body):
    if "\\" not in body:
        return body
    out, i, n = [], 0, len(body)
    while i < n:
        c = body[i]
        if c != "\\":
            out.append(c)
            i += 1
            continue
        nxt = body[i + 1] if i + 1 < n else ""
        if nxt.isdigit():
            m = re.match(r"\d{1,3}", body[i + 1:])
            out.append(chr(int(m.group(0))))
            i += 1 + len(m.group(0))
        else:
            out.append(_ESC.get(nxt, nxt))
            i += 2
    return "".join(out)


def tokenize(src):
    toks = []
    pos, n = 0, len(src)
    m = _TOKEN.match
    while pos < n:
        mo = m(src, pos)
        if not mo:
            raise SyntaxError(f"bad char {src[pos]!r} at {pos}: {src[pos:pos + 40]!r}")
        kind = mo.lastgroup
        if kind in ("ceq", "leq"):  # nested group names: pick the outer one
            kind = "comment" if mo.group("comment") is not None else "lstr"
        pos = mo.end()
        if kind in ("ws", "comment"):
            continue
        text = mo.group(kind)
        if kind == "lstr":
            eq = len(mo.group("leq") or "")
            body = text[2 + eq:-(2 + eq)]
            if body.startswith("\n"):
                body = body[1:]
            toks.append(("str", body, mo.start()))
        elif kind == "str":
            toks.append(("str", _unescape(text[1:-1]), mo.start()))
        elif kind == "num":
            if text[:2] in ("0x", "0X"):
                v = int(text, 16)
            elif re.fullmatch(r"\d+", text):
                v = int(text)
            else:
                v = float(text)
                if v.is_integer() and "." not in text and "e" not in text.lower():
                    v = int(v)
            toks.append(("num", v, mo.start()))
        elif kind == "name":
            toks.append(("name", text, mo.start()))
        else:
            toks.append(("op", text, mo.start()))
    toks.append(("eof", None, n))
    return toks


_KEYWORDS = {"nil", "true", "false", "and", "or", "not", "function", "end", "local", "return", "if",
             "then", "else", "elseif", "for", "while", "do", "in", "repeat", "until", "break"}
_BINPREC = {"or": 1, "and": 2, "==": 3, "~=": 3, "<": 3, ">": 3, "<=": 3, ">=": 3, "..": 4,
            "+": 5, "-": 5, "*": 6, "/": 6, "%": 6}


class LuaReader:
    """Evaluates expressions over a token list. ``env`` maps root names to python values
    (dicts for namespaces). ``calls`` maps a dotted function name to a python callable."""

    def __init__(self, toks, env=None, calls=None):
        self.t = toks
        self.i = 0
        self.env = env or {}
        self.calls = {"l10n": lambda *a: a[0] if a and isinstance(a[0], str) else UNRESOLVED}
        self.calls.update(calls or {})

    # -- helpers
    def peek(self, k=0):
        return self.t[self.i + k]

    def take(self, val=None):
        tok = self.t[self.i]
        if val is not None and tok[1] != val:
            raise SyntaxError(f"expected {val!r} got {tok[1]!r} at {tok[2]}")
        self.i += 1
        return tok

    def is_op(self, val, k=0):
        tok = self.t[self.i + k]
        return tok[0] == "op" and tok[1] == val

    # -- grammar
    def expr(self, minprec=1):
        left = self.unary()
        while True:
            tok = self.peek()
            op = tok[1] if tok[0] in ("op", "name") else None
            prec = _BINPREC.get(op)
            if prec is None or prec < minprec:
                return left
            self.i += 1
            # '..' is right assoc; others left
            right = self.expr(prec if op == ".." else prec + 1)
            left = _binop(op, left, right)

    def unary(self):
        tok = self.peek()
        if tok[0] == "op" and tok[1] == "-":
            self.i += 1
            v = self.expr(7)
            return -v if isinstance(v, (int, float)) and not isinstance(v, bool) else UNRESOLVED
        if tok[0] == "name" and tok[1] == "not":
            self.i += 1
            v = self.expr(7)
            return UNRESOLVED if v is UNRESOLVED else (v is None or v is False)
        if tok[0] == "op" and tok[1] == "#":
            self.i += 1
            v = self.expr(7)
            return len(seq(v)) if isinstance(v, dict) else (len(v) if isinstance(v, str) else UNRESOLVED)
        return self.suffixed()

    def primary(self):
        kind, val, pos = self.take()
        if kind in ("num", "str"):
            return val, None
        if kind == "op" and val == "{":
            return self.table_body(), None
        if kind == "op" and val == "(":
            v = self.expr()
            self.take(")")
            return v, None
        if kind == "name":
            if val == "nil":
                return None, None
            if val == "true":
                return True, None
            if val == "false":
                return False, None
            if val == "function":
                self.skip_function_body()
                return UNRESOLVED, None
            if val in _KEYWORDS:
                raise SyntaxError(f"unexpected keyword {val} at {pos}")
            return self.env.get(val, UNRESOLVED), val
        raise SyntaxError(f"unexpected token {val!r} at {pos}")

    def suffixed(self):
        v, name = self.primary()
        while True:
            tok = self.peek()
            if tok[0] == "op" and tok[1] == ".":
                self.i += 1
                key = self.take()[1]
                name = f"{name}.{key}" if name else None
                v = v.get(key, UNRESOLVED) if isinstance(v, dict) else UNRESOLVED
            elif tok[0] == "op" and tok[1] == "[":
                self.i += 1
                k = self.expr()
                self.take("]")
                name = None
                v = v.get(k, None) if isinstance(v, dict) and k is not UNRESOLVED else UNRESOLVED
            elif tok[0] == "op" and tok[1] == ":":
                self.i += 1
                meth = self.take()[1]
                args = self.call_args()
                name = None
                v = UNRESOLVED
            elif (tok[0] == "op" and tok[1] in ("(", "{")) or tok[0] == "str":
                args = self.call_args()
                fn = self.calls.get(name) if name else None
                v = fn(*args) if fn else UNRESOLVED
                name = None
            else:
                return v

    def call_args(self):
        tok = self.peek()
        if tok[0] == "str":
            self.i += 1
            return [tok[1]]
        if tok[1] == "{":
            self.i += 1
            return [self.table_body()]
        self.take("(")
        args = []
        if not self.is_op(")"):
            args.append(self.expr())
            while self.is_op(","):
                self.i += 1
                args.append(self.expr())
        self.take(")")
        return args

    def table_body(self):
        """After '{'. Returns dict (positional keys 1..n, holes skipped)."""
        out = {}
        n = 0
        while not self.is_op("}"):
            tok = self.peek()
            if tok[0] == "op" and tok[1] == "[":
                self.i += 1
                k = self.expr()
                self.take("]")
                self.take("=")
                v = self.expr()
                if v is not None and k is not None:
                    out[k] = v
            elif tok[0] == "name" and self.is_op("=", 1) and tok[1] not in _KEYWORDS:
                self.i += 2
                v = self.expr()
                if v is not None:
                    out[tok[1]] = v
            else:
                n += 1
                v = self.expr()
                if v is not None:
                    out[n] = v
            if self.is_op(",") or self.is_op(";"):
                self.i += 1
        self.take("}")
        return out

    def skip_function_body(self):
        depth = 1
        while depth:
            kind, val, _ = self.take()
            if kind == "eof":
                return
            if kind == "name" and val in ("function", "if", "do", "repeat"):
                depth += 1
                if val == "repeat":
                    pass
            elif kind == "name" and val in ("end", "until"):
                depth -= 1
            elif kind == "name" and val in ("for", "while"):
                pass  # their 'do' opens the block


def _binop(op, a, b):
    if op == "and":
        if a is UNRESOLVED:
            return UNRESOLVED
        return b if (a is not None and a is not False) else a
    if op == "or":
        if a is UNRESOLVED:
            return UNRESOLVED
        return a if (a is not None and a is not False) else b
    if a is UNRESOLVED or b is UNRESOLVED:
        return UNRESOLVED
    try:
        if op == "+":
            return a + b
        if op == "-":
            return a - b
        if op == "*":
            return a * b
        if op == "/":
            return a / b
        if op == "%":
            return a % b
        if op == "..":
            return f"{a}{b}"
        if op == "==":
            return a == b
        if op == "~=":
            return a != b
        if op == "<":
            return a < b
        if op == ">":
            return a > b
        if op == "<=":
            return a <= b
        if op == ">=":
            return a >= b
    except TypeError:
        return UNRESOLVED
    return UNRESOLVED


def seq(t):
    """Lua sequence-ish view of a dict table: [t[1], t[2], ...] up to the max int key (holes = None)."""
    if not isinstance(t, dict):
        return []
    ks = [k for k in t if isinstance(k, int) and not isinstance(k, bool) and k > 0]
    if not ks:
        return []
    return [t.get(i) for i in range(1, max(ks) + 1)]


def find_tables(src, env=None):
    """Yield (function_name, local_or_None, value) for every table literal that is either
    ``return {...}`` or ``local <name> = {...}`` / ``<a.b> = {...}`` at statement level.
    ``function_name`` is the enclosing ``function Mod:Name()`` (method part) or None."""
    toks = tokenize(src)
    r = LuaReader(toks, env)
    func = None
    n = len(toks)
    while r.i < n - 1:
        kind, val, _ = toks[r.i]
        if kind == "name" and val == "function":
            # function A:B( / function A.B( / local function f(
            j = r.i + 1
            parts = []
            while toks[j][0] == "name" or (toks[j][0] == "op" and toks[j][1] in (".", ":")):
                if toks[j][0] == "name":
                    parts.append(toks[j][1])
                j += 1
            func = parts[-1] if parts else func
            r.i = j
            continue
        if kind == "name" and val == "return" and toks[r.i + 1][1] == "{":
            r.i += 2
            yield func, None, r.table_body()
            continue
        if kind == "name" and val == "local" and toks[r.i + 1][0] == "name" and toks[r.i + 2][1] == "=" \
                and toks[r.i + 3][1] == "{":
            name = toks[r.i + 1][1]
            r.i += 4
            yield func, name, r.table_body()
            continue
        # dotted assignment: a.b.c = {
        if kind == "name" and val not in _KEYWORDS:
            j = r.i
            parts = [val]
            while toks[j + 1][1] == "." and toks[j + 2][0] == "name":
                parts.append(toks[j + 2][1])
                j += 2
            if toks[j + 1][1] == "=" and toks[j + 2][1] == "{" and len(parts) > 1:
                r.i = j + 3
                yield func, ".".join(parts), r.table_body()
                continue
        r.i += 1


def parse_long_string_table(src, var):
    """Raw DB files: ``QuestieDB.questData = [[return { ... }]]`` -> dict."""
    m = re.search(re.escape(var) + r"\s*=\s*\[(=*)\[", src)
    if not m:
        raise ValueError(f"{var} not found")
    eq = m.group(1)
    end = src.index("]" + eq + "]", m.end())
    body = src[m.end():end]
    toks = tokenize(body)
    r = LuaReader(toks)
    r.take("return")
    r.take("{")
    return r.table_body()
