"""The Shopping page: lists (shared as journals are), one-offs and products added to them, ⚡."""
import sqlite3

from conftest import H


def data(client):
    return client.get("/api/data").get_json()


def test_one_offs_and_products(user_client):
    ann = user_client("ann")
    lst = data(ann)["shopping_lists"][0]["id"]
    inv = ann.post("/api/inventories", json={"name": "Pantry"}, headers=H).get_json()["id"]
    soup = ann.post("/api/products", json={"name": "Tomato soup", "unit": "cans"}, headers=H).get_json()["id"]
    add = lambda **x: ann.post("/api/shopping", json={"list_id": lst, **x}, headers=H)  # noqa: E731
    gum = add(name=" Gum drops ", critical=True).get_json()
    assert (gum["name"], gum["critical"], gum["product_id"]) == ("Gum drops", True, None)
    e = add(product_id=soup, inventory_id=inv, quantity=6).get_json()
    assert (e["product"]["name"], e["product"]["unit"], e["inventory_id"], e["quantity"]) == ("Tomato soup", "cans", inv, 6)
    assert e["product"]["url"] is None and e["product"]["tags"] == []
    ann.patch(f"/api/products/{soup}", json={"url": "walmart.com/ip/1"}, headers=H)
    assert data(ann)["shopping_entries"][-1]["product"]["url"] == "https://walmart.com/ip/1"  # (its shop link, on the list)
    # A product kept in no inventory (bagels): on the list all the same, going nowhere once bought.
    bagels = ann.post("/api/products", json={"name": "Bagels"}, headers=H).get_json()["id"]
    b = add(product_id=bagels).get_json()
    assert b["inventory_id"] is None
    ann.delete(f"/api/shopping/{b['id']}", headers=H)
    assert add(name="").status_code == 400
    # ⚡ on a product, and on an entry.
    ann.patch(f"/api/products/{soup}", json={"critical": True}, headers=H)
    assert data(ann)["shopping_entries"][1]["product"]["critical"] is True
    assert ann.patch(f"/api/shopping/{gum['id']}", json={"critical": False}, headers=H).get_json()["critical"] is False
    # Bought: off the list.
    assert ann.delete(f"/api/shopping/{gum['id']}", headers=H).status_code == 204
    assert [x["id"] for x in data(ann)["shopping_entries"]] == [e["id"]]


def test_a_shared_list(user_client):
    ann, bob, cat = user_client("ann"), user_client("bob"), user_client("cat")
    gid = ann.post("/api/groups", json={"name": "Family"}, headers=H).get_json()["groups"][0]["id"]
    ann.post(f"/api/groups/{gid}/invites", json={"username": "bob", "role": "editor"}, headers=H)
    bob.post(f"/api/invites/{bob.get('/api/groups').get_json()['invites'][0]['id']}/accept", headers=H)
    lst = data(ann)["shopping_lists"][0]["id"]
    milk = ann.post("/api/shopping", json={"list_id": lst, "name": "Milk"}, headers=H).get_json()["id"]
    assert bob.patch(f"/api/shopping/{milk}", json={"quantity": 2}, headers=H).status_code == 404
    ann.patch(f"/api/shopping-lists/{lst}", json={"group_id": gid}, headers=H)
    assert lst in [x["id"] for x in data(bob)["shopping_lists"]]
    assert bob.patch(f"/api/shopping/{milk}", json={"quantity": 2}, headers=H).get_json()["quantity"] == 2
    assert bob.post("/api/shopping", json={"list_id": lst, "name": "Eggs"}, headers=H).status_code == 201
    assert lst not in [x["id"] for x in data(cat)["shopping_lists"]]
    assert cat.delete(f"/api/shopping/{milk}", headers=H).status_code == 404
    assert bob.delete(f"/api/shopping-lists/{lst}", headers=H).status_code == 403  # (only whoever made it)


def test_old_buy_tasks_go(tmp_path):
    """From before the Shopping page: Buy tasks are trashed, anything else in a Shopping project
    becomes a one-off on the list, and the project goes."""
    import db
    path = str(tmp_path / "old.db")
    db.init_db(path)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    conn.executescript("""
        INSERT INTO users (id, username, password_hash) VALUES (1, 'ann', 'x');
        INSERT INTO documents (id, user_id, kind, title) VALUES (20, 1, 'project', 'Shopping: Pantry'),
            (21, 1, 'task', 'Buy Rice (2 bags)'), (22, 1, 'task', 'Gum drops'), (23, 1, 'task', 'Done already'), (10, 1, 'item', 'Rice');
        INSERT INTO project_data (id, state) VALUES (20, 'next');
        INSERT INTO task_data (id, project_id, state) VALUES (21, 20, 'next'), (22, 20, 'next');
        INSERT INTO task_data (id, project_id, state, completed_at) VALUES (23, 20, 'next', '2026-11-01 10:00:00');
        INSERT INTO inventories (id, user_id, name, shopping_id) VALUES (1, 1, 'Pantry', 20);
        INSERT INTO item_data (id, inventory_id, quantity, keep_at_least, buy_task_id) VALUES (10, 1, 1, 2, 21);
        DELETE FROM shopping_lists;
        PRAGMA user_version = 4;
    """)
    conn.commit()
    conn.close()
    db.init_db(path)
    conn = sqlite3.connect(path)
    trashed = {r[0] for r in conn.execute("SELECT id FROM documents WHERE deleted_at IS NOT NULL")}
    assert trashed == {20, 21, 22}
    assert conn.execute("SELECT name FROM shopping_entries").fetchall() == [("Gum drops",)]
    assert conn.execute("SELECT shopping_id, shopping_list_id IS NOT NULL FROM inventories").fetchone() == (None, 1)
    assert conn.execute("SELECT buy_task_id FROM item_data").fetchone() == (None,)


def test_which_list_an_inventory_uses(user_client):
    ann = user_client("ann")
    first = data(ann)["shopping_lists"][0]["id"]
    inv = ann.post("/api/inventories", json={"name": "Pantry"}, headers=H).get_json()["id"]
    assert data(ann)["inventories"][0]["shopping_list"] == first
    costco = ann.post("/api/shopping-lists", json={"name": "Costco"}, headers=H).get_json()["id"]
    ann.patch(f"/api/inventories/{inv}", json={"shopping_list_id": costco}, headers=H)
    assert data(ann)["inventories"][0]["shopping_list"] == costco
    # Deleting that list: back to the first.
    ann.delete(f"/api/shopping-lists/{costco}", headers=H)
    assert data(ann)["inventories"][0]["shopping_list"] == first
