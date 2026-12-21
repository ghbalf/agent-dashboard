#!/usr/bin/env python3
"""Dokumente-API für das Agent-Dashboard (nur Standardbibliothek + markdown).

Liest Markdown-Dokumente unter /home/alf/.openclaw/workspace/projects/ und
/home/alf/Projects/ NUR dann, wenn sie in der Registry (data/documents.json) stehen. Schreibt ausschließlich
die Registry-Datei, niemals ein Dokument.

Endpunkte (nginx leitet /api/docs/ hierher, Präfix wird hier entfernt):
  GET  /list[?removed=1]      Einträge (aktiv bzw. entfernt)
  GET  /doc/<nr>              Metadaten + gerenderter HTML-Inhalt
  GET  /search?q=...          Volltextsuche im Inhalt der registrierten Dokumente
  GET  /candidates?q=...      .md-Dateien unter projects/*, die noch nicht eingetragen sind
  GET  /projects              projects/registry.json (nginx: /registry.json), immer frisch gelesen
  POST /add      {path,title?,project?,date?}
  POST /remove   {nr}
  POST /restore  {nr}
"""
import fcntl
import html
import json
import os
import re
import sys
import tempfile
import threading
from datetime import datetime
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import markdown

WORKSPACE = "/home/alf/.openclaw/workspace"
PROJECTS = os.path.realpath(os.path.join(WORKSPACE, "projects"))
HOME_PROJECTS = os.path.realpath("/home/alf/Projects")
# Erlaubte Projektwurzeln: (realpath, Kürzel für die Anzeige, max. Suchtiefe in Ordnerebenen,
# ob fremde Klone/Venvs/Modelle herausgefiltert werden)
ROOTS = [
    (PROJECTS, "", 8, False),
    (HOME_PROJECTS, "~/Projects", 3, True),
]
OWN_GITHUB_RE = re.compile(r"github\.com[/:]ghbalf/", re.I)
REGISTRY = os.path.join(WORKSPACE, "projects", "dashboard", "data", "documents.json")
LOCKFILE = REGISTRY + ".lock"
PROJECT_REGISTRY = os.path.join(WORKSPACE, "projects", "registry.json")
HOST = os.environ.get("DOCS_API_HOST", "0.0.0.0")
PORT = int(os.environ.get("DOCS_API_PORT", "8092"))
MAX_DOC_BYTES = 2 * 1024 * 1024

# Verzeichnisse, die beim Durchsuchen nie angeboten werden
SKIP_DIRS = {
    "node_modules", ".git", "venv", ".venv", "env", "__pycache__", "site-packages",
    ".pytest_cache", ".tox", ".mypy_cache", "dist", "build", "data", "results",
    "ergebnisse", "output", "outputs", "models", "checkpoints", "_archive",
    "dashboard", "cache", "logs", "tmp",
}
SKIP_DIR_SUFFIX = ("-cache", "_cache", "-venv", "_venv")
# Dateinamen, die nie angeboten/eingetragen werden (TODO, task_*, ...)
SKIP_FILES_RE = re.compile(r"^(todo\.md|task_.*\.md)$", re.I)
# Wohnungstopologie u. ä. nie eintragen
FORBIDDEN_PATH_RE = re.compile(
    r"topolog|(?<![a-z])(rooms?|r(ä|ae)ume)(?![a-z])|fhem[-_ ]?ger(ä|ae)te|mqtt[-_ ]?topics?", re.I)

_write_lock = threading.Lock()


# ───────────────────────── Registry ─────────────────────────

class RegistryError(Exception):
    def __init__(self, msg, status=400):
        super().__init__(msg)
        self.status = status


def _load():
    try:
        with open(REGISTRY, encoding="utf-8") as f:
            data = json.load(f)
    except FileNotFoundError:
        data = {}
    data.setdefault("next_nr", 1)
    data.setdefault("items", [])
    return data


def _save(data):
    d = os.path.dirname(REGISTRY)
    fd, tmp = tempfile.mkstemp(prefix=".documents-", suffix=".tmp", dir=d)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.write("\n")
            f.flush()
            os.fsync(f.fileno())
        os.chmod(tmp, 0o644)
        os.replace(tmp, REGISTRY)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


class _Locked:
    """Prozess- und threadübergreifende Sperre für Lesen-Ändern-Schreiben."""

    def __enter__(self):
        _write_lock.acquire()
        self.fh = open(LOCKFILE, "a")
        fcntl.flock(self.fh, fcntl.LOCK_EX)
        return _load()

    def __exit__(self, *exc):
        fcntl.flock(self.fh, fcntl.LOCK_UN)
        self.fh.close()
        _write_lock.release()


def root_of(real):
    """(root_realpath, label, depth, filter) der Wurzel, unter der real liegt, sonst None."""
    for r in ROOTS:
        if real == r[0] or real.startswith(r[0] + os.sep):
            return r
    return None


def safe_abs(path):
    """Löst einen (relativen, ~- oder absoluten) Pfad auf und prüft alle Regeln.
    Gibt den realpath zurück oder wirft RegistryError."""
    if not path or "\x00" in path:
        raise RegistryError("Pfad fehlt", 400)
    p = os.path.expanduser(path)
    p = p if os.path.isabs(p) else os.path.join(WORKSPACE, p)
    real = os.path.realpath(p)
    root = root_of(real)
    if root is None or real == root[0]:
        raise RegistryError("Pfad liegt nicht unter einer erlaubten Projektwurzel", 403)
    if not real.lower().endswith(".md"):
        raise RegistryError("Nur .md-Dateien sind erlaubt", 400)
    if FORBIDDEN_PATH_RE.search(real) or FORBIDDEN_PATH_RE.search(path):
        raise RegistryError("Diese Datei darf nicht eingetragen werden", 403)
    if not os.path.isfile(real):
        raise RegistryError("Datei nicht gefunden", 404)
    return real


def rel_to_workspace(real):
    """Speicherform des Pfads: relativ zum Workspace für projects/, sonst absolut."""
    if root_of(real)[0] == PROJECTS:
        return os.path.relpath(real, WORKSPACE)
    return real


def root_label(real):
    r = root_of(real)
    return r[1] if r else ""


def project_of(real):
    rel = os.path.relpath(real, root_of(real)[0])
    parts = rel.split(os.sep)
    return parts[0] if len(parts) > 1 else "(projects)"


def first_heading(real):
    try:
        with open(real, encoding="utf-8", errors="replace") as f:
            in_fence = False
            for i, line in enumerate(f):
                if i > 200:
                    break
                if line.lstrip().startswith(("```", "~~~")):
                    in_fence = not in_fence
                if not in_fence:
                    m = re.match(r"^#\s+(.+?)\s*#*\s*$", line)
                    if m:
                        t = re.sub(r"[*_`]", "", m.group(1)).strip()
                        if t:
                            return t[:160]
    except OSError:
        pass
    return None


def default_title(real):
    return first_heading(real) or os.path.splitext(os.path.basename(real))[0]


def file_date(real):
    return datetime.fromtimestamp(os.path.getmtime(real)).strftime("%Y-%m-%d")


def _valid_date(s):
    try:
        datetime.strptime(s, "%Y-%m-%d")
        return True
    except (TypeError, ValueError):
        return False


def decorate(it):
    """Anzeige-Felder ergänzen: root (Kürzel, leer für projects/) und fullpath."""
    e = dict(it)
    p = it["path"]
    full = p if os.path.isabs(p) else os.path.join(WORKSPACE, p)
    e["fullpath"] = os.path.realpath(full)
    r = root_of(e["fullpath"])
    e["root"] = r[1] if r else ""
    return e


def add_document(path, title=None, project=None, date=None):
    """Idempotent. Gibt (eintrag, neu_angelegt) zurück."""
    real = safe_abs(path)
    rel = rel_to_workspace(real)
    with _Locked() as data:
        for it in data["items"]:
            if it["path"] == rel:
                if it.get("removed"):  # erneutes Hinzufügen holt einen entfernten Eintrag zurück
                    it["removed"] = False
                    it.pop("removed_at", None)
                    _save(data)
                return decorate(it), False
        if date and not _valid_date(date):
            raise RegistryError("Datum muss JJJJ-MM-TT sein", 400)
        item = {
            "nr": data["next_nr"],
            "path": rel,
            "title": (title or "").strip()[:200] or default_title(real),
            "project": (project or "").strip()[:80] or project_of(real),
            "date": date or file_date(real),
            "added": datetime.now().strftime("%Y-%m-%d %H:%M"),
            "removed": False,
        }
        data["next_nr"] += 1  # Nr wird nie wiederverwendet (auch nach Entfernen)
        data["items"].append(item)
        _save(data)
        return decorate(item), True


def set_removed(nr, removed):
    with _Locked() as data:
        for it in data["items"]:
            if it["nr"] == nr:
                it["removed"] = bool(removed)
                if removed:
                    it["removed_at"] = datetime.now().strftime("%Y-%m-%d %H:%M")
                else:
                    it.pop("removed_at", None)
                _save(data)
                return decorate(it)
    raise RegistryError("Eintrag nicht gefunden", 404)


def list_items(removed=False):
    out = []
    for it in _load()["items"]:
        if bool(it.get("removed")) != removed:
            continue
        e = decorate(it)
        try:
            e["exists"] = os.path.isfile(safe_abs(it["path"]))
        except RegistryError:
            e["exists"] = False
        out.append(e)
    return out


def get_item(nr):
    for it in _load()["items"]:
        if it["nr"] == nr:
            return it
    raise RegistryError("Eintrag nicht gefunden", 404)


# ───────────────────────── Markdown ─────────────────────────

ALLOWED_TAGS = {
    "p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote",
    "pre", "code", "em", "strong", "del", "table", "thead", "tbody", "tr", "th", "td",
    "a", "span", "div", "sup", "sub", "dl", "dt", "dd", "img",
}
VOID_TAGS = {"br", "hr", "img"}
SAFE_URL_RE = re.compile(r"^(https?://|mailto:|#)", re.I)


class _Sanitizer(HTMLParser):
    """Allowlist-Bereinigung der markdown-Ausgabe (Defense in depth)."""

    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.out = []

    def handle_starttag(self, tag, attrs):
        if tag not in ALLOWED_TAGS:
            return
        a = {k: (v or "") for k, v in attrs}
        keep = []
        if tag == "a":
            href = a.get("href", "")
            if SAFE_URL_RE.match(href.strip()):
                keep.append(("href", href))
                if not href.startswith("#"):
                    keep += [("target", "_blank"), ("rel", "noopener noreferrer")]
        elif tag == "img":
            # Bilder werden nicht nachgeladen; nur Alt-Text anzeigen
            self.out.append("<em>[Bild: %s]</em>" % html.escape(a.get("alt", "")))
            return
        elif tag in ("td", "th"):
            if a.get("align") in ("left", "right", "center"):
                keep.append(("style", "text-align:" + a["align"]))
        elif tag == "code":
            if re.fullmatch(r"language-[\w+-]+", a.get("class", "")):
                keep.append(("class", a["class"]))
        elif tag in ("div", "span"):
            if a.get("class") in ("codehilite", "toc"):
                keep.append(("class", a["class"]))
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6") and re.fullmatch(r"[\w-]+", a.get("id", "")):
            keep.append(("id", a["id"]))
        attr_s = "".join(' %s="%s"' % (k, html.escape(v, quote=True)) for k, v in keep)
        self.out.append("<%s%s>" % (tag, attr_s))

    def handle_endtag(self, tag):
        if tag in ALLOWED_TAGS and tag not in VOID_TAGS:
            self.out.append("</%s>" % tag)

    def handle_data(self, data):
        self.out.append(html.escape(data, quote=False))

    def handle_entityref(self, name):
        self.out.append("&%s;" % name)

    def handle_charref(self, name):
        self.out.append("&#%s;" % name)


def render_markdown(text):
    md = markdown.Markdown(extensions=["tables", "fenced_code", "sane_lists"])
    # Rohes HTML wird nicht interpretiert, sondern als Text angezeigt
    for name in ("html_block",):
        try:
            md.preprocessors.deregister(name)
        except ValueError:
            pass
    for name in ("html", "entity"):
        try:
            md.inlinePatterns.deregister(name)
        except ValueError:
            pass
    raw = md.convert(text)
    s = _Sanitizer()
    s.feed(raw)
    s.close()
    return "".join(s.out)


def read_doc(item):
    real = safe_abs(item["path"])
    if os.path.getsize(real) > MAX_DOC_BYTES:
        raise RegistryError("Dokument ist zu groß für die Anzeige", 413)
    with open(real, encoding="utf-8", errors="replace") as f:
        return f.read()


# ───────────────────────── Kandidaten ─────────────────────────

def _skip_dir(name):
    low = name.lower()
    return name in SKIP_DIRS or name.startswith(".") or name.endswith(SKIP_DIR_SUFFIX) \
        or low.endswith((".save", ".bak")) or "venv" in low \
        or bool(FORBIDDEN_PATH_RE.search(name))


def _foreign_clone(d):
    """True, wenn d ein git-Repo mit Remote ist, der nicht auf github.com/ghbalf zeigt.
    Repos ohne Remote gelten als eigene."""
    cfg = os.path.join(d, ".git", "config")
    if not os.path.isfile(cfg):
        return False
    try:
        with open(cfg, encoding="utf-8", errors="replace") as f:
            urls = re.findall(r"^\s*url\s*=\s*(\S+)", f.read(), re.M)
    except OSError:
        return False
    return bool(urls) and not any(OWN_GITHUB_RE.search(u) for u in urls)


def _not_a_project_dir(d):
    """Venv oder Modellverzeichnis (pyvenv.cfg / *.safetensors)."""
    try:
        names = os.listdir(d)
    except OSError:
        return True
    return "pyvenv.cfg" in names or any(n.endswith((".safetensors", ".gguf")) for n in names)


def candidates(q=""):
    known = {it["path"] for it in _load()["items"]}
    q = q.strip().lower()
    out = []
    for root, label, max_depth, strict in ROOTS:
        for cur, dirs, files in os.walk(root, followlinks=False):
            depth = 0 if cur == root else cur[len(root):].count(os.sep)
            keep = []
            for d in sorted(dirs):
                full = os.path.join(cur, d)
                if _skip_dir(d) or os.path.islink(full) or depth + 1 > max_depth:
                    continue
                if strict and (_foreign_clone(full) or _not_a_project_dir(full)):
                    continue
                keep.append(d)
            dirs[:] = keep
            if depth == 0:
                continue  # lose Dateien direkt unter der Wurzel nicht anbieten
            for fn in sorted(files):
                if not fn.lower().endswith(".md") or SKIP_FILES_RE.match(fn):
                    continue
                full = os.path.join(cur, fn)
                if os.path.islink(full):
                    continue
                try:
                    real = safe_abs(full)
                except RegistryError:
                    continue
                if rel_to_workspace(real) in known:
                    continue
                relp = os.path.relpath(real, root)
                if q and q not in (relp + " " + label).lower():
                    continue
                out.append({
                    "path": rel_to_workspace(real),
                    "relpath": relp,
                    "root": label,
                    "project": project_of(real),
                    "title": default_title(real),
                    "date": file_date(real),
                })
                if len(out) >= 600:
                    break
    out.sort(key=lambda e: e["date"], reverse=True)
    return out


def search_content(q):
    q = q.strip().lower()
    if len(q) < 2:
        return []
    hits = []
    for it in _load()["items"]:
        if it.get("removed"):
            continue
        try:
            text = read_doc(it)
        except (RegistryError, OSError):
            continue
        i = text.lower().find(q)
        if i >= 0:
            a, b = max(0, i - 60), min(len(text), i + len(q) + 80)
            snip = re.sub(r"\s+", " ", text[a:b]).strip()
            hits.append({"nr": it["nr"], "snippet": snip})
    return hits


# ───────────────────────── HTTP ─────────────────────────

class Handler(BaseHTTPRequestHandler):
    server_version = "docs-api/1.0"

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def _send(self, status, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def _route(self, method):
        u = urlparse(self.path)
        path = u.path
        if path.startswith("/api/docs"):
            path = path[len("/api/docs"):]
        path = path.rstrip("/") or "/"
        qs = parse_qs(u.query)
        q1 = lambda k, d="": (qs.get(k) or [d])[0]

        if method == "GET":
            if path == "/list":
                return {"items": list_items(q1("removed") == "1")}
            m = re.fullmatch(r"/doc/(\d+)", path)
            if m:
                it = get_item(int(m.group(1)))
                text = read_doc(it)
                out = decorate(it)
                out["html"] = render_markdown(text)
                out["file"] = os.path.basename(it["path"])
                return out
            if path == "/search":
                return {"hits": search_content(q1("q"))}
            if path == "/projects":
                with open(PROJECT_REGISTRY, encoding="utf-8") as f:
                    return json.load(f)
            if path == "/candidates":
                return {"items": candidates(q1("q"))}
            raise RegistryError("Unbekannter Endpunkt", 404)

        if method == "POST":
            n = int(self.headers.get("Content-Length") or 0)
            if n > 100_000:
                raise RegistryError("Anfrage zu groß", 413)
            try:
                body = json.loads(self.rfile.read(n) or b"{}")
                if not isinstance(body, dict):
                    raise ValueError
            except ValueError:
                raise RegistryError("Ungültiges JSON", 400)
            if path == "/add":
                item, created = add_document(
                    str(body.get("path", "")), body.get("title"), body.get("project"), body.get("date"))
                return {"item": item, "created": created}
            if path in ("/remove", "/restore"):
                try:
                    nr = int(body.get("nr"))
                except (TypeError, ValueError):
                    raise RegistryError("nr fehlt", 400)
                return {"item": set_removed(nr, path == "/remove")}
            raise RegistryError("Unbekannter Endpunkt", 404)

        raise RegistryError("Methode nicht erlaubt", 405)

    def _handle(self, method):
        try:
            self._send(200, self._route(method))
        except RegistryError as e:
            self._send(e.status, {"error": str(e)})
        except Exception as e:  # noqa: BLE001
            sys.stderr.write("Fehler: %r\n" % (e,))
            self._send(500, {"error": "Interner Fehler"})

    def do_GET(self):
        self._handle("GET")

    def do_POST(self):
        self._handle("POST")


def main():
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    print("docs_api läuft auf %s:%d, Registry %s" % (HOST, PORT, REGISTRY), flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
