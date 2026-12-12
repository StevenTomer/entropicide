"""Product classes: products all as good as each other (any brand of baking soda), kept on hand
as one, against each inventory's minimum for the class."""
import io
import json
import sqlite3
import zipfile

import db
from conftest import H, legacy_db, rows


def count(client, inv, **c):
    return client.post("/api/items/count", json={"inventory_id": inv, **c}, headers=H)


def data(client):
    return client.get("/api/data").get_json()


def test_a_class_of_brands(app, user_client):
    ann = user_client("ann")
    inv = ann.post("/api/inventories", json={"name": "Pantry"}, headers=H).get_json()["id"]
    arm = count(ann, inv, code="111", delta=1, name="Baking soda", brand="Arm & Hammer").get_json()["item"]
    store = count(ann, inv, code="222", delta=2, name="Baking soda", brand="Great Value").get_json()["item"]
    # Arm & Hammer was kept at 2 by itself; in the class, that's the class's minimum here.
    ann.patch(f"/api/items/{arm['id']}", json={"keep_at_least": 2, "restock_to": 3}, headers=H)
    c = ann.post("/api/classes", json={"name": "Baking soda", "unit": "boxes", "products": [arm["product_id"]]}, headers=H)
    assert c.status_code == 201
    cls = c.get_json()
    assert (cls["name"], cls["unit"], cls["critical"]) == ("Baking soda", "boxes", False)
    d = data(ann)
    assert d["class_stock"] == [{"class_id": cls["id"], "inventory_id": inv, "keep_at_least": 2, "restock_to": 3, "buy_quantity": None}]
    assert {i["brand"]: i["keep_at_least"] for i in d["items"]} == {"Arm & Hammer": None, "Great Value": None}
    # The store brand joins from its own side (and leaves again).
    assert ann.patch(f"/api/products/{store['product_id']}", json={"class_id": cls["id"]}, headers=H).get_json()["class_id"] == cls["id"]
    assert sorted(p["class_id"] for p in data(ann)["products"]) == [cls["id"]] * 2
    ann.patch(f"/api/products/{store['product_id']}", json={"class_id": None}, headers=H)
    assert sorted(str(p["class_id"]) for p in data(ann)["products"]) == [str(cls["id"]), "None"]
    # The minimum, changed and cleared.
    r = ann.put(f"/api/classes/{cls['id']}/stock", json={"inventory_id": inv, "keep_at_least": 4, "restock_to": ""}, headers=H)
    assert r.get_json() == {"class_id": cls["id"], "inventory_id": inv, "keep_at_least": 4, "restock_to": None}
    assert ann.put(f"/api/classes/{cls['id']}/stock", json={"inventory_id": inv, "keep_at_least": -1}, headers=H).status_code == 400
    ann.put(f"/api/classes/{cls['id']}/stock", json={"inventory_id": inv, "keep_at_least": None, "restock_to": None}, headers=H)
    assert data(ann)["class_stock"] == []
    # Renamed, made critical; deleted, its products stay, in no class.
    assert ann.patch(f"/api/classes/{cls['id']}", json={"name": "Bicarb", "critical": True}, headers=H).get_json()["critical"]
    assert ann.patch(f"/api/classes/{cls['id']}", json={"name": " "}, headers=H).status_code == 400
    ann.put(f"/api/classes/{cls['id']}/stock", json={"inventory_id": inv, "keep_at_least": 1}, headers=H)
    assert ann.delete(f"/api/classes/{cls['id']}", headers=H).status_code == 200
    d = data(ann)
    assert d["product_classes"] == [] and d["class_stock"] == [] and all(p["class_id"] is None for p in d["products"])
    assert rows(app, "SELECT COUNT(*) AS n FROM products") == [{"n": 2}]


def test_classes_are_their_makers(app, user_client):
    ann, bob, cat = (user_client(n) for n in ("ann", "bob", "cat"))
    gid = ann.post("/api/groups", json={"name": "Family"}, headers=H).get_json()["groups"][0]["id"]
    for who, role in (("bob", "editor"), ("cat", "viewer")):
        ann.post(f"/api/groups/{gid}/invites", json={"username": who, "role": role}, headers=H)
    for c in (bob, cat):
        c.post(f"/api/invites/{c.get('/api/groups').get_json()['invites'][0]['id']}/accept", headers=H)
    inv = ann.post("/api/inventories", json={"name": "Pantry", "group_id": gid}, headers=H).get_json()["id"]
    ann.patch(f"/api/inventories/{inv}", json={"group_id": gid}, headers=H)
    soy = count(ann, inv, code="333", delta=1, name="Soy sauce").get_json()["item"]
    cls = ann.post("/api/classes", json={"name": "Soy sauce", "products": [soy["product_id"]]}, headers=H).get_json()
    lone = ann.post("/api/classes", json={"name": "Not in there"}, headers=H).get_json()
    # Bob and Cat see the class of what's in the pantry (not Ann's other one).
    assert [c["name"] for c in data(bob)["product_classes"]] == ["Soy sauce"]
    # Bob may set the pantry's minimum, Cat may not; nobody else's class is reachable.
    assert bob.put(f"/api/classes/{cls['id']}/stock", json={"inventory_id": inv, "keep_at_least": 2}, headers=H).status_code == 200
    assert cat.put(f"/api/classes/{cls['id']}/stock", json={"inventory_id": inv, "keep_at_least": 3}, headers=H).status_code == 403
    assert bob.patch(f"/api/classes/{lone['id']}", json={"name": "Mine"}, headers=H).status_code == 404
    assert bob.delete(f"/api/classes/{cls['id']}", headers=H).status_code == 403
    # Bob's own brand, in the shared pantry, goes in Ann's class (and Ann sees it there); Cat's can't.
    tamari = count(bob, inv, code="444", delta=1, name="Tamari").get_json()["item"]
    assert bob.patch(f"/api/products/{tamari['product_id']}", json={"class_id": cls["id"]}, headers=H).status_code == 200
    assert {p["name"]: p["class_id"] for p in data(ann)["products"]}["Tamari"] == cls["id"]
    assert cat.patch(f"/api/products/{tamari['product_id']}", json={"class_id": None}, headers=H).status_code == 403


def test_export_and_upgrade(app, user_client, tmp_path):
    ann = user_client("ann")
    inv = ann.post("/api/inventories", json={"name": "Pantry"}, headers=H).get_json()["id"]
    p = count(ann, inv, code="111", delta=1, name="Baking soda").get_json()["item"]["product_id"]
    cls = ann.post("/api/classes", json={"name": "Baking soda", "products": [p]}, headers=H).get_json()
    ann.put(f"/api/classes/{cls['id']}/stock", json={"inventory_id": inv, "keep_at_least": 2}, headers=H)
    out = json.loads(zipfile.ZipFile(io.BytesIO(ann.get("/api/export").get_data())).read("data.json"))
    assert [c["name"] for c in out["product_classes"]] == ["Baking soda"]
    assert out["class_stock"][0]["keep_at_least"] == 2 and out["products"][0]["class_id"] == cls["id"]
    # A database from before classes (its products without class_id) gains the column.
    path = str(tmp_path / "old.db")
    legacy_db(path, """CREATE TABLE products (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, name TEXT NOT NULL,
        brand TEXT NOT NULL DEFAULT '', size TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '',
        unit TEXT NOT NULL DEFAULT '', used_up INTEGER NOT NULL DEFAULT 1, critical INTEGER NOT NULL DEFAULT 0,
        url TEXT, image_blob_id INTEGER, image_mime TEXT, created_at TEXT, updated_at TEXT);""")
    db.init_db(path)
    conn = sqlite3.connect(path)
    assert "class_id" in {r[1] for r in conn.execute("PRAGMA table_info(products)")}
    assert conn.execute("PRAGMA integrity_check").fetchone()[0] == "ok"


def test_tags_on_products_and_classes(app, user_client):
    ann = user_client("ann")
    mix = ann.post("/api/products", json={"name": "Pancake mix", "tags": ["Gluten free baking mixes", " "]}, headers=H).get_json()
    assert mix["tags"] == ["Gluten free baking mixes"]
    cls = ann.post("/api/classes", json={"name": "Brownie mix", "tags": ["Gluten free baking mixes", "Sweets"]}, headers=H).get_json()
    assert cls["tags"] == ["Gluten free baking mixes", "Sweets"]
    assert ann.patch(f"/api/classes/{cls['id']}", json={"tags": ["Sweets"]}, headers=H).get_json()["tags"] == ["Sweets"]
    assert ann.patch(f"/api/products/{mix['id']}", json={"tags": "nope"}, headers=H).status_code == 400
    # One set of tags: renaming one onto another (in Settings) merges them, here too.
    tags = {t["name"]: t["id"] for t in data(ann)["tags"]}
    ann.patch(f"/api/tags/{tags['Sweets']}", json={"name": "Gluten free baking mixes"}, headers=H)
    d = data(ann)
    assert [p["tags"] for p in d["products"]] == [["Gluten free baking mixes"]]
    assert [c["tags"] for c in d["product_classes"]] == [["Gluten free baking mixes"]]
    # Deleting the tag takes it off both; and the export has them.
    ann.patch(f"/api/products/{mix['id']}", json={"tags": ["GF"]}, headers=H)
    out = json.loads(zipfile.ZipFile(io.BytesIO(ann.get("/api/export").get_data())).read("data.json"))
    assert out["products"][0]["tags"] == ["GF"] and out["product_classes"][0]["tags"] == ["Gluten free baking mixes"]
    ann.delete(f"/api/tags/{tags['Gluten free baking mixes']}", headers=H)
    assert data(ann)["product_classes"][0]["tags"] == []
    assert rows(app, "SELECT COUNT(*) AS n FROM class_tags") == [{"n": 0}]


def test_how_many_to_buy_can_be_chosen(user_client):
    """On the shopping list, how many to buy of what's low (or a low class) can be other than what
    the minimum works out to; once some are counted in, it's worked out afresh."""
    ann = user_client("ann")
    inv = ann.post("/api/inventories", json={"name": "Pantry"}, headers=H).get_json()["id"]
    soup = count(ann, inv, code="01", delta=1, name="Soup").get_json()["item"]
    ann.patch(f"/api/items/{soup['id']}", json={"keep_at_least": 3}, headers=H)
    assert ann.patch(f"/api/items/{soup['id']}", json={"buy_quantity": 6}, headers=H).get_json()["buy_quantity"] == 6
    count(ann, inv, item_id=soup["id"], delta=-1)  # (using some doesn't change it)
    assert {i["name"]: i["buy_quantity"] for i in data(ann)["items"]}["Soup"] == 6
    count(ann, inv, item_id=soup["id"], delta=2)
    assert {i["name"]: i["buy_quantity"] for i in data(ann)["items"]}["Soup"] is None
    # A class's, in an inventory: set alone (its minimum stays), and forgotten when a brand comes in.
    a = count(ann, inv, code="02", delta=0, name="Baking soda").get_json()["item"]
    cls = ann.post("/api/classes", json={"name": "Baking soda", "products": [a["product_id"]]}, headers=H).get_json()
    ann.put(f"/api/classes/{cls['id']}/stock", json={"inventory_id": inv, "keep_at_least": 2}, headers=H)
    r = ann.put(f"/api/classes/{cls['id']}/stock", json={"inventory_id": inv, "buy_quantity": 4}, headers=H).get_json()
    assert r["buy_quantity"] == 4
    assert data(ann)["class_stock"] == [{"class_id": cls["id"], "inventory_id": inv, "keep_at_least": 2, "restock_to": None, "buy_quantity": 4}]
    count(ann, inv, item_id=a["id"], delta=1)
    assert data(ann)["class_stock"][0]["buy_quantity"] is None
