"""Backups of the database, and of its files.

Each backup is a consistent copy of the database made with SQLite's online backup (safe while
the app is running), checked, then gzipped as entropicide-YYYY-MM-DD.db.gz, with a manifest
beside it (entropicide-YYYY-MM-DD.files) listing the files it needs. The files themselves are
kept once, in files/ in the backups folder (named by their sha256, as in the data folder:
hard-linked from there when it's the same disk, else copied), shared by every backup, so a
backup costs only its database and whatever files are new since the last.

Old backups are thinned out: the last 7 days, the last 4 Sundays and the last 12 firsts of the
month are kept; then any file no remaining backup lists goes. (Backups from before files were on
disk hold their files inside the database, and need nothing else.)
"""
import gzip
import os
import re
import shutil
import sqlite3
import tempfile
import zipfile
from datetime import date

import db

# (todo-…: made before the app was renamed.)
NAME_RE = re.compile(r"(?:entropicide|todo)-(\d{4}-\d{2}-\d{2})\.db\.gz$")
KEEP_DAILY, KEEP_WEEKLY, KEEP_MONTHLY = 7, 4, 12


class BackupError(Exception):
    pass


def default_dir(db_path):
    """ENTROPICIDE_BACKUP_DIR, or a backups folder next to the data folder (/opt/entropicide/backups)."""
    return os.environ.get("ENTROPICIDE_BACKUP_DIR") or os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(db_path))), "backups")


def files_of(conn):
    """The sha256s of the files a database names (none if they're still inside it)."""
    if "data" in {r[1] for r in conn.execute("PRAGMA table_info(blobs)")}:
        return set()
    return {r[0] for r in conn.execute("SELECT sha256 FROM blobs")}


def snapshot(db_path, out):
    """Write a gzipped, checked copy of the database at db_path to the open binary file out.
    Returns the sha256s of the files it names."""
    with tempfile.TemporaryDirectory() as tmp:
        copy = os.path.join(tmp, "entropicide.db")
        src = sqlite3.connect(db_path)
        dst = sqlite3.connect(copy)
        try:
            src.backup(dst)
            result = dst.execute("PRAGMA integrity_check").fetchone()[0]
            shas = files_of(dst)
        finally:
            dst.close()
            src.close()
        if result != "ok":
            raise BackupError(f"the copy failed its integrity check: {result}")
        with open(copy, "rb") as f, gzip.GzipFile(fileobj=out, mode="wb", mtime=0) as gz:
            shutil.copyfileobj(f, gz, 1024 * 1024)
    return shas


def _place(source, target):
    """A file at target, the same as source: a hard link if they're on the same disk, else a copy."""
    os.makedirs(os.path.dirname(target), exist_ok=True)
    try:
        os.link(source, target)
    except FileExistsError:
        pass
    except OSError:
        tmp = f"{target}.{os.getpid()}.tmp"
        shutil.copyfile(source, tmp)
        os.replace(tmp, target)


def keep_files(files_from, files_to, shas):
    """The files (by sha256) in files_to, from files_from, if they aren't there already.
    Returns those that weren't anywhere to be found."""
    missing = []
    for sha in shas:
        target = db.file_path(files_to, sha)
        if os.path.exists(target):
            continue
        source = db.file_path(files_from, sha)
        if os.path.exists(source):
            _place(source, target)
        else:
            missing.append(sha)
    return missing


def manifest_path(backup_path):
    return re.sub(r"\.db\.gz$", ".files", backup_path)


def write_backup(db_path, backup_dir, path):
    """A backup at path (….db.gz): its files kept in backup_dir/files first, then its manifest,
    then the backup itself under its real name, so a backup that's there has all it needs.
    Returns the sha256s of files that weren't to be found."""
    fd, tmp = tempfile.mkstemp(dir=backup_dir, suffix=".partial")
    try:
        with os.fdopen(fd, "wb") as out:
            shas = snapshot(db_path, out)
        os.chmod(tmp, 0o600)
        missing = keep_files(db.files_dir_for(db_path), os.path.join(backup_dir, "files"), shas)
        with open(manifest_path(path) + ".partial", "w") as m:
            m.write("".join(f"{sha}\n" for sha in sorted(shas)))
        os.chmod(manifest_path(path) + ".partial", 0o600)
        os.replace(manifest_path(path) + ".partial", manifest_path(path))
        os.replace(tmp, path)  # never leaves a half-written backup under a real name
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
    return missing


def run(db_path, backup_dir, today=None):
    """Make today's backup (replacing one made earlier today) and thin out old ones. Returns
    (path of the new backup, names of the backups removed, sha256s of files that were missing)."""
    today = today or date.today()
    os.makedirs(backup_dir, mode=0o700, exist_ok=True)
    path = os.path.join(backup_dir, f"entropicide-{today.isoformat()}.db.gz")
    missing = write_backup(db_path, backup_dir, path)
    return path, prune(backup_dir), missing


def backups(backup_dir):
    """[(date, path)] for each backup, newest first."""
    if not os.path.isdir(backup_dir):
        return []
    found = [(date.fromisoformat(m[1]), os.path.join(backup_dir, name))
             for name in os.listdir(backup_dir) if (m := NAME_RE.fullmatch(name))]
    return sorted(found, reverse=True)


def prune(backup_dir):
    found = backups(backup_dir)
    days = sorted({d for d, _ in found}, reverse=True)  # (a day can have an old todo- one too)
    keep = set(days[:KEEP_DAILY])
    keep |= set([d for d in days if d.weekday() == 6][:KEEP_WEEKLY])  # Sundays
    keep |= set([d for d in days if d.day == 1][:KEEP_MONTHLY])
    removed = []
    for d, path in found:
        if d not in keep:
            os.remove(path)
            if os.path.exists(manifest_path(path)):
                os.remove(manifest_path(path))
            removed.append(os.path.basename(path))
    # Files no remaining backup lists (by every manifest there, a before-restore one's too).
    wanted = set()
    for name in os.listdir(backup_dir):
        if name.endswith(".files"):
            with open(os.path.join(backup_dir, name)) as m:
                wanted |= {line.strip() for line in m if line.strip()}
    for root, _dirs, names in os.walk(os.path.join(backup_dir, "files")):
        for name in names:
            if name not in wanted:
                os.remove(os.path.join(root, name))
    return removed


def archive(db_path, out):
    """A whole backup in one file, for keeping on another machine: a zip of the database
    (entropicide.db) and its files (files/…), written to the open binary file out."""
    with tempfile.TemporaryDirectory() as tmp:
        gz = os.path.join(tmp, "entropicide.db.gz")
        with open(gz, "wb") as f:
            shas = snapshot(db_path, f)
        with zipfile.ZipFile(out, "w") as z:
            with gzip.open(gz, "rb") as plain, z.open("entropicide.db", "w", force_zip64=True) as entry:
                shutil.copyfileobj(plain, entry, 1024 * 1024)
            files = db.files_dir_for(db_path)
            for sha in sorted(shas):
                source = db.file_path(files, sha)
                if os.path.exists(source):
                    # (Photos and PDFs are compressed already: stored as they are.)
                    z.write(source, "files/" + os.path.relpath(source, files), compress_type=zipfile.ZIP_STORED)


def restore(db_path, backup_path, backup_dir):
    """Replace the database's contents with a backup's: a .db.gz from backup_dir (its files from
    backup_dir/files), a plain .db, or a whole backup's .zip (archive). Every file it names must
    be found first, or nothing changes. First backs up the current state (as
    entropicide-before-restore-….db.gz in backup_dir), so a restore can itself be undone."""
    files = db.files_dir_for(db_path)
    with tempfile.TemporaryDirectory() as tmp:
        plain = os.path.join(tmp, "restore.db")
        found_in = [os.path.join(backup_dir, "files")]
        if zipfile.is_zipfile(backup_path):
            with zipfile.ZipFile(backup_path) as z:
                names = z.namelist()
                if "entropicide.db" not in names:
                    raise BackupError(f"{backup_path} isn't a backup of Entropicide's (no entropicide.db in it)")
                z.extractall(tmp, [n for n in names if n == "entropicide.db" or n.startswith("files/")])
            os.replace(os.path.join(tmp, "entropicide.db"), plain)
            found_in.insert(0, os.path.join(tmp, "files"))
        else:
            try:
                with gzip.open(backup_path, "rb") as gz, open(plain, "wb") as f:
                    shutil.copyfileobj(gz, f, 1024 * 1024)
            except gzip.BadGzipFile:
                shutil.copyfile(backup_path, plain)  # a plain .db copy will do too
        src = sqlite3.connect(plain)
        try:
            try:
                ok = src.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
            except sqlite3.DatabaseError:
                ok = False
            if not ok:
                raise BackupError(f"{backup_path} is damaged, or isn't a database")
            if not src.execute("SELECT name FROM sqlite_master WHERE name = 'tasks'").fetchone():
                raise BackupError(f"{backup_path} isn't an Entropicide database")
            # Its files in place (or already there) before anything is replaced.
            missing = files_of(src)
            for where in found_in:
                missing = set(keep_files(where, files, missing))
            missing = {sha for sha in missing if not os.path.exists(db.file_path(files, sha))}
            if missing:
                raise BackupError(f"{len(missing)} of the backup's files can't be found (e.g. {sorted(missing)[0]}): nothing was restored")
            safety = os.path.join(backup_dir, "entropicide-before-restore-"
                                  f"{date.today().isoformat()}-{os.getpid()}.db.gz")
            os.makedirs(backup_dir, mode=0o700, exist_ok=True)
            write_backup(db_path, backup_dir, safety)  # (with its files, so it can be restored in turn)
            dst = sqlite3.connect(db_path)
            try:
                src.backup(dst)  # also through SQLite, so open connections see it properly
            finally:
                dst.close()
        finally:
            src.close()
    return safety
