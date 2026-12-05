"""Files on disk: stored once by their sha256 beside the database, swept when nothing uses them;
moved out of the database once; and backups that keep each file once, shared by all of them."""
import hashlib
import io
import os
import sqlite3
import time
import zipfile
from datetime import date

import pytest

import backup
import db
from conftest import H


def upload(client, task, name, data):
    r = client.post(f"/api/tasks/{task}/attachments", data={"file": (io.BytesIO(data), name)},
                    headers=H, content_type="multipart/form-data")
    return r.get_json()["added"][0]


def files_in(directory):
    return sorted(name for _root, _dirs, names in os.walk(directory) for name in names)


def test_files_are_on_disk_once(app, user_client):
    client = user_client("ann")
    t1 = client.post("/api/tasks", json={"title": "a"}, headers=H).get_json()["id"]
    t2 = client.post("/api/tasks", json={"title": "b"}, headers=H).get_json()["id"]
    data = b"%PDF-1.4 the deed"
    f1, f2 = upload(client, t1, "deed.pdf", data), upload(client, t2, "copy.pdf", data)
    files = db.files_dir_for(app.config["DATABASE"])
    sha = hashlib.sha256(data).hexdigest()
    assert files_in(files) == [sha] and open(db.file_path(files, sha), "rb").read() == data
    # Served from there (and in parts, as a PDF viewer asks).
    assert client.get(f"/api/attachments/{f1}").get_data() == data
    r = client.get(f"/api/attachments/{f2}", headers={"Range": "bytes=5-7"})
    assert r.status_code == 206 and r.get_data() == data[5:8]
    # Not in the database any more.
    conn = sqlite3.connect(app.config["DATABASE"])
    assert [c[1] for c in conn.execute("PRAGMA table_info(blobs)")] == ["id", "sha256", "size"]


def test_files_nothing_uses_are_swept(app, user_client):
    client = user_client("ann")
    t = client.post("/api/tasks", json={"title": "a"}, headers=H).get_json()["id"]
    f = upload(client, t, "a.txt", b"hello")
    client.delete(f"/api/attachments/{f}", headers=H)
    conn = db.connect(app.config["DATABASE"])
    missing, stray = db.check_files(conn)
    assert missing == [] and len(stray) == 1
    # Not straight away (something might be being saved with it), but once an hour old.
    assert db.check_files(conn, sweep=True)[1] == stray
    old = time.time() - 2 * db.SWEEP_AFTER
    os.utime(stray[0], (old, old))
    assert db.check_files(conn, sweep=True) == ([], []) and not os.path.exists(stray[0])
    # And one that's named but gone is reported.
    t2 = client.post("/api/tasks", json={"title": "b"}, headers=H).get_json()["id"]
    upload(client, t2, "b.txt", b"world")
    os.remove(db.file_path(db.files_dir(conn), hashlib.sha256(b"world").hexdigest()))
    assert db.check_files(conn)[0] == [hashlib.sha256(b"world").hexdigest()]


def test_files_move_out_of_an_old_database(tmp_path):
    path = str(tmp_path / "old.db")
    db.init_db(path)
    conn = sqlite3.connect(path)
    # As it was: the bytes in blobs.data.
    conn.execute("ALTER TABLE blobs ADD COLUMN data BLOB")
    conn.execute("INSERT INTO users (id, username, password_hash) VALUES (1, 'ann', 'x')")
    conn.execute("INSERT INTO documents (id, user_id, kind, title) VALUES (5, 1, 'task', 't')")
    conn.execute("INSERT INTO task_data (id, state) VALUES (5, 'inbox')")
    data = b"\x89PNG an old picture"
    conn.execute("INSERT INTO blobs (id, sha256, size, data) VALUES (1, ?, ?, ?)", (hashlib.sha256(data).hexdigest(), len(data), data))
    conn.execute("INSERT INTO attachments (user_id, document_id, name, mime, size, blob_id) VALUES (1, 5, 'p.png', 'image/png', ?, 1)",
                 (len(data),))
    conn.commit()
    conn.close()
    db.init_db(path)
    conn = sqlite3.connect(path)
    assert [c[1] for c in conn.execute("PRAGMA table_info(blobs)")] == ["id", "sha256", "size"]
    sha = hashlib.sha256(data).hexdigest()
    assert open(db.file_path(db.files_dir_for(path), sha), "rb").read() == data
    assert conn.execute("PRAGMA integrity_check").fetchone()[0] == "ok"


def test_a_file_that_doesnt_match_isnt_moved(tmp_path):
    path = str(tmp_path / "old.db")
    db.init_db(path)
    conn = sqlite3.connect(path)
    conn.execute("ALTER TABLE blobs ADD COLUMN data BLOB")
    conn.execute("INSERT INTO blobs (id, sha256, size, data) VALUES (1, 'not-its-hash', 1, x'61')")
    conn.commit()
    conn.close()
    with pytest.raises(RuntimeError):
        db.init_db(path)
    assert "data" in [c[1] for c in sqlite3.connect(path).execute("PRAGMA table_info(blobs)")]  # (nothing changed)


def test_backups_keep_each_file_once(app, user_client, tmp_path):
    client = user_client("ann")
    t = client.post("/api/tasks", json={"title": "a"}, headers=H).get_json()["id"]
    upload(client, t, "a.pdf", b"%PDF one")
    out = str(tmp_path / "b")
    # (Wednesday the 2nd: neither a Sunday nor a first of the month, which are kept longer.)
    first, _, missing = backup.run(app.config["DATABASE"], out, today=date(2026, 12, 2))
    assert missing == [] and open(backup.manifest_path(first)).read().split() == [hashlib.sha256(b"%PDF one").hexdigest()]
    shared = db.file_path(os.path.join(out, "files"), hashlib.sha256(b"%PDF one").hexdigest())
    assert os.path.exists(shared)
    upload(client, t, "b.pdf", b"%PDF two")
    backup.run(app.config["DATABASE"], out, today=date(2026, 12, 3))
    assert len(files_in(os.path.join(out, "files"))) == 2  # (the first file, once for both backups)
    # Old backups going take their files with them, once no backup lists them.
    att = client.get("/api/data").get_json()["tasks"][0]["attachments"]
    client.delete(f"/api/attachments/{[f for f in att if f['name'] == 'a.pdf'][0]['id']}", headers=H)
    for day in range(4, 21):  # (a week and more of backups without it)
        backup.run(app.config["DATABASE"], out, today=date(2026, 12, day))
    assert not os.path.exists(first)
    assert hashlib.sha256(b"%PDF one").hexdigest() not in files_in(os.path.join(out, "files"))


def test_restoring_brings_files_back(app, user_client, tmp_path):
    client = user_client("ann")
    t = client.post("/api/tasks", json={"title": "kept"}, headers=H).get_json()["id"]
    f = upload(client, t, "a.pdf", b"%PDF keep me")
    out = str(tmp_path / "b")
    path, _, _ = backup.run(app.config["DATABASE"], out)
    # The file's gone from the data folder (as if lost): restoring brings it back.
    files = db.files_dir_for(app.config["DATABASE"])
    os.remove(db.file_path(files, hashlib.sha256(b"%PDF keep me").hexdigest()))
    safety = backup.restore(app.config["DATABASE"], path, out)
    assert client.get(f"/api/attachments/{f}").get_data() == b"%PDF keep me"
    assert os.path.exists(backup.manifest_path(safety))  # (the state before is restorable too)
    # Without the file anywhere, nothing is restored.
    os.remove(db.file_path(files, hashlib.sha256(b"%PDF keep me").hexdigest()))
    os.remove(db.file_path(os.path.join(out, "files"), hashlib.sha256(b"%PDF keep me").hexdigest()))
    with pytest.raises(backup.BackupError):
        backup.restore(app.config["DATABASE"], path, out)


def test_a_whole_backup_downloaded_and_restored(app, user_client, tmp_path):
    admin = user_client("root", admin=True)
    t = admin.post("/api/tasks", json={"title": "zipped"}, headers=H).get_json()["id"]
    f = upload(admin, t, "z.pdf", b"%PDF zipped")
    r = admin.get("/api/admin/backup")
    assert r.status_code == 200 and r.mimetype == "application/zip"
    z = zipfile.ZipFile(io.BytesIO(r.get_data()))
    assert "entropicide.db" in z.namelist() and any(n.startswith("files/") for n in z.namelist())
    archive = tmp_path / "whole.zip"
    archive.write_bytes(r.get_data())
    files = db.files_dir_for(app.config["DATABASE"])
    os.remove(db.file_path(files, hashlib.sha256(b"%PDF zipped").hexdigest()))
    backup.restore(app.config["DATABASE"], str(archive), str(tmp_path / "b"))
    assert admin.get(f"/api/attachments/{f}").get_data() == b"%PDF zipped"


def test_export_has_documents_and_inventories(app, user_client):
    import json
    client = user_client("ann")
    top = client.post("/api/cabinet/folders", json={"name": "Car"}, headers=H).get_json()["id"]
    sub = client.post("/api/cabinet/folders", json={"name": "Insurance", "parent_id": top}, headers=H).get_json()["id"]
    paper = client.post("/api/papers", json={"title": "Policy", "folders": [sub]}, headers=H).get_json()["id"]
    client.post(f"/api/papers/{paper}/attachments", data={"file": (io.BytesIO(b"%PDF policy"), "policy.pdf")},
                headers=H, content_type="multipart/form-data")
    inv = client.post("/api/inventories", json={"name": "Pantry"}, headers=H).get_json()["id"]
    client.post("/api/locations", json={"inventory_id": inv, "name": "Shelf 1"}, headers=H)
    client.post("/api/items", json={"name": "Rice", "inventory_id": inv}, headers=H)
    z = zipfile.ZipFile(io.BytesIO(client.get("/api/export").get_data()))
    data = json.loads(z.read("data.json"))
    doc = data["documents"][0]
    assert doc["title"] == "Policy" and doc["filed_in"] == ["Car / Insurance"]
    assert z.read(doc["attachments"][0]["file"]) == b"%PDF policy"
    assert doc["attachments"][0]["file"].startswith(f"attachments/document-{paper}/")
    assert {f["path"] for f in data["document_folders"]} == {"Car", "Car / Insurance"}
    assert data["inventories"][0]["name"] == "Pantry" and data["inventories"][0]["places"][0]["name"] == "Shelf 1"
    assert [i["name"] for i in data["items"]] == ["Rice"] and [p["name"] for p in data["products"]] == ["Rice"]


def test_pdfs_open_with_entropicide(app, user_client):
    m = user_client("ann").get("/manifest.webmanifest").get_json()
    assert m["file_handlers"][0]["accept"] == {"application/pdf": [".pdf"]}
    assert "open=pdf" in m["file_handlers"][0]["action"]


def test_only_the_pdf_viewer_may_be_framed(app):
    client = app.test_client()
    viewer = client.get("/static/vendor/pdfjs-viewer/web/viewer.html")
    assert viewer.status_code == 200
    assert viewer.headers["X-Frame-Options"] == "SAMEORIGIN" and "frame-ancestors 'self'" in viewer.headers["Content-Security-Policy"]
    assert client.get("/static/app.css").headers["X-Frame-Options"] == "DENY"
