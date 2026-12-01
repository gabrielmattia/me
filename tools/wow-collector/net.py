"""Polite, cached HTTP for the collector (Wowhead Forever tooltip API + search).

- Persistent cache in out/cache/<key>.json; a cached entry is never refetched (resumable runs).
  404s are cached as {"_missing": 404} so they are not retried either.
- Per-host rate limit: one request at a time per host, at least MIN_INTERVAL seconds apart
  (WOWHEAD_MIN_INTERVAL, default 1.5s, never below 1.5).
- 429: back off (60s, 120s, 240s) and retry; still 429 -> stop using that host for this run.
- 403: the host blocked us -> stop using it for this run (no workaround: no browser UA, no proxy).
- Honest User-Agent. WOWHEAD_OFFLINE=1 never touches the network (cache only).
"""
import json, os, re, sys, threading, time, urllib.error, urllib.parse, urllib.request

UA = {"User-Agent": "wow-rogue-bis-collector/1.0 (personal, low-rate)"}
HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "out", "cache")
os.makedirs(CACHE, exist_ok=True)
MIN_INTERVAL = max(1.5, float(os.environ.get("WOWHEAD_MIN_INTERVAL", "1.5")))
OFFLINE = os.environ.get("WOWHEAD_OFFLINE") == "1"

_locks: dict = {}
_last: dict = {}
_guard = threading.Lock()
blocked: dict = {}  # host -> reason
stats = {"net": 0, "cache": 0, "missing": 0, "errors": 0}


def _host_lock(host):
    with _guard:
        if host not in _locks:
            _locks[host] = threading.Lock()
            _last[host] = 0.0
        return _locks[host]


def cache_path(key):
    return os.path.join(CACHE, key + ".json")


def cached(key):
    p = cache_path(key)
    if os.path.exists(p):
        try:
            return json.load(open(p))
        except Exception:
            return None
    return None


def get(url, key):
    p = cache_path(key)
    if os.path.exists(p):
        stats["cache"] += 1
        d = json.load(open(p))
        return None if isinstance(d, dict) and d.get("_missing") else d
    host = urllib.parse.urlparse(url).netloc
    if OFFLINE or host in blocked:
        return None
    lock = _host_lock(host)
    backoff = [60, 120, 240]
    attempt = 0
    while True:
        with lock:
            wait = _last[host] + MIN_INTERVAL - time.time()
            if wait > 0:
                time.sleep(wait)
            try:
                stats["net"] += 1
                with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=25) as r:
                    body = r.read().decode()
                _last[host] = time.time()
                d = json.loads(body)
                json.dump(d, open(p, "w"))
                return d
            except urllib.error.HTTPError as e:
                _last[host] = time.time()
                if e.code == 404:
                    stats["missing"] += 1
                    json.dump({"_missing": 404}, open(p, "w"))
                    return None
                if e.code == 403:
                    blocked[host] = "403"
                    print(f"[net] 403 from {host}: blocked, stopping this host", file=sys.stderr, flush=True)
                    return None
                if e.code == 429 and backoff:
                    s = backoff.pop(0)
                    print(f"[net] 429 from {host}; backing off {s}s", file=sys.stderr, flush=True)
                    time.sleep(s)
                    continue
                if e.code == 429:
                    blocked[host] = "429"
                    print(f"[net] 429 persists on {host}: stopping this host", file=sys.stderr, flush=True)
                    return None
                stats["errors"] += 1
            except Exception as e:  # timeouts, bad JSON
                _last[host] = time.time()
                stats["errors"] += 1
                print(f"[net] {type(e).__name__} {url}", file=sys.stderr, flush=True)
        attempt += 1
        if attempt >= 3:
            return None
        time.sleep(2 * attempt)


def search_key(q):
    return "s_" + re.sub(r"\W", "_", q)


def search(q):
    return get("https://www.wowhead.com/forever/search/suggestions-template?q=" + urllib.parse.quote(q), search_key(q))


def tooltip(i):
    return get(f"https://nether.wowhead.com/tooltip/item/{i}?dataEnv=16&locale=0", f"t_{i}")
